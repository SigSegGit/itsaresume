// A real Chromium driven over its own protocol (CDP), no dependency: Node's
// WebSocket and a browser already on the machine. Contexts are separate
// people (no shared cookie). BROWSER_REQUIRED=1 (the CI's Linux) turns a
// missing browser into a failure; elsewhere the tests are skipped.

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertMayOpen, onWindows, refusal } from './local-browser.js';

// Chromium (or Edge) first: a branded Chrome no longer loads an unpacked add-on from the command line.
const NAMES = ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable'];
export const CHROMIUM = (process.platform === 'win32' ? undefined : process.env.CHROMIUM)
  ?? (process.platform === 'win32'
    ? onWindows(['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'])
    : NAMES.find((name) => spawnSync(name, ['--version']).status === 0));
export const hasOpenssl = spawnSync('openssl', ['version']).status === 0;
export const required = process.env.BROWSER_REQUIRED === '1';
/** The reason to skip, or false: never a silent skip where the CI must run it. */
export const skip = required ? false
  : refusal() ?? (process.platform !== 'win32' ? 'only where BROWSER_REQUIRED=1 (the sabotage runs the suite hundreds of times)'
    : CHROMIUM && hasOpenssl ? false : 'needs Chromium and openssl');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll until `probe` gives something; the last error, or `what`, once `ms` is over. */
export async function until(probe, what, ms = 15_000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try {
      const got = await probe();
      if (got) return got;
      last = undefined;
    } catch (error) {
      last = error;
    }
    if (Date.now() > end) throw new Error(`never seen in ${ms / 1000} s: ${what}${last ? ` (${last.message})` : ''}`);
    await sleep(50);
  }
}

export async function openBrowser(t, { args = [] } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'itsacv-browser-'));
  assertMayOpen();
  const child = spawn(CHROMIUM, ['--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--ignore-certificate-errors', '--remote-debugging-port=0', `--user-data-dir=${profile}`, ...args, 'about:blank'], { stdio: 'ignore' });
  let socket;
  const waiting = new Map();
  t.after(async () => {
    // Its socket's end, not the child's: Edge hands over to another process
    // at once, which would outlive the test and hold its output open.
    if (socket?.readyState === 1) {
      const gone = new Promise((resolve) => socket.addEventListener('close', resolve, { once: true }));
      socket.send(JSON.stringify({ id: 0, method: 'Browser.close' }));
      await Promise.race([gone, sleep(10_000)]);
    }
    child.kill();
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch { /* Windows frees the profile late: it is a temporary folder */ }
  });
  // The file it writes, not its stderr: Edge says nothing there on Windows.
  const [port, path] = await until(() => existsSync(join(profile, 'DevToolsActivePort')) && readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').trim().split('\n'), 'the browser started', 30_000);
  const address = `ws://127.0.0.1:${port}${path}`;
  socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let last = 0;
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    const call = waiting.get(id);
    if (!call) return;
    waiting.delete(id);
    if (error) call.reject(new Error(`${call.method}: ${error.message}`));
    else call.resolve(result);
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    last += 1;
    waiting.set(last, { method, resolve, reject });
    socket.send(JSON.stringify({ id: last, method, params, ...(sessionId ? { sessionId } : {}) }));
  });

  async function attach(targetId, size) {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const ask = (method, params) => send(method, params, sessionId);
    // A French reader, whatever the machine speaks (the CI's says English).
    await ask('Page.enable');
    if (size) await ask('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 2, mobile: true });
    await ask('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(Navigator.prototype, 'languages', { get: () => ['fr-FR', 'fr'] })" });
    /** An expression's value, awaited; an exception in the page is one here. */
    const see = async (expression) => {
      const { result, exceptionDetails } = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const $ = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
    return {
      see,
      before: async (source) => {
        await ask('Page.addScriptToEvaluateOnNewDocument', { source });
      },
      until: (expression, ms) => until(() => see(expression), expression, ms),
      go: async (url) => {
        const { errorText } = await ask('Page.navigate', { url });
        if (errorText) throw new Error(`${url}: ${errorText}`);
        await until(() => see('document.readyState === "complete" && location.href !== "about:blank"'), `${url} loaded`);
      },
      reload: async () => {
        await see('window.before = true');
        await ask('Page.reload');
        await until(() => see('!window.before && document.readyState === "complete"'), 'the page reloaded');
      },
      text: (selector = 'body') => see(`${$(selector)}?.innerText ?? ""`),
      click: (selector) => see(`(() => { const node = ${$(selector)}; if (!node) throw new Error('nothing at ' + ${JSON.stringify(selector)}); if (node.disabled) throw new Error('disabled: ' + ${JSON.stringify(selector)}); node.click(); return true; })()`),
      /** Type a value in, as a person does: input while typing, change on leaving. */
      fill: (selector, value) => see(`(() => { const node = ${$(selector)}; node.value = ${JSON.stringify(value)}; for (const type of ['input', 'change']) node.dispatchEvent(new Event(type, { bubbles: true })); return node.value; })()`),
      files: async (selector, paths) => {
        const { root } = await ask('DOM.getDocument');
        const { nodeId } = await ask('DOM.querySelector', { nodeId: root.nodeId, selector });
        await ask('DOM.setFileInputFiles', { nodeId, files: paths });
      },
    };
  }

  return {
    send,
    /** A new person: a context of its own, its page at `url`; `size`, a phone's screen. */
    person: async (url, size) => {
      const { browserContextId } = await send('Target.createBrowserContext');
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const page = await attach(targetId, size);
      await page.go(url);
      return page;
    },
    /** A tab of the browser's own profile, where the add-ons live; `first`, a script run before the page's own. */
    tab: async (url, first) => {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const page = await attach(targetId);
      if (first) await page.before(first);
      await page.go(url);
      return page;
    },
  };
}

/**
 * An https front before a local server, as Caddy is: the public host's name
 * kept, the client's address added. The browser reaches it by that name
 * (`args`), with a certificate made for the test.
 */
export async function httpsFront(t, { host, port, pages = {} }) {
  const dir = mkdtempSync(join(tmpdir(), 'itsacv-tls-'));
  const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  // Its own configuration: the machine's may point nowhere (seen: an installer's OPENSSL_CONF).
  const conf = join(dir, 'openssl.cnf');
  writeFileSync(conf, `[req]\nprompt = no\ndistinguished_name = dn\n[dn]\nCN = ${host}\n`);
  execFileSync('openssl', ['req', '-config', conf, '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '1', '-keyout', key, '-out', cert], { stdio: 'ignore', env: { ...process.env, OPENSSL_CONF: conf } });
  const front = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (incoming, outgoing) => {
    const name = String(incoming.headers.host).split(':')[0];
    if (name !== host) return outgoing.writeHead(pages[name] ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' }).end(pages[name] ?? '');
    const onward = request({ host: '127.0.0.1', port, method: incoming.method, path: incoming.url, headers: { ...incoming.headers, 'x-forwarded-for': '203.0.113.7' } }, (answer) => {
      outgoing.writeHead(answer.statusCode, answer.headers);
      answer.pipe(outgoing);
    });
    onward.on('error', () => outgoing.destroy());
    return incoming.pipe(onward);
  });
  await new Promise((resolve) => front.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    front.closeAllConnections();
    front.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const at = `127.0.0.1:${front.address().port}`;
  return { origin: `https://${host}`, args: [`--host-resolver-rules=${[host, ...Object.keys(pages)].map((name) => `MAP ${name} ${at}`).join(',')}`] };
}
