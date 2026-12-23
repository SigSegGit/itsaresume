# -*- coding: utf-8 -*-
"""Break one behaviour, watch the test that guards it go red, restore the file.

Why this exists
---------------

Every fallback and error test in this project must be *sabotage-verified*
(docs/HANDOVER.md, section 1): cancel the behaviour, watch its test fail,
restore. A test that passes whether or not the behaviour exists is decoration.

Done by hand, this goes wrong in two known ways, both inherited from the
ITSaNAS project where they cost real time:

* **Restoring by editing.** An edit-back can fail on its own (ambiguous
  anchor) and leave a half-restored file that looks like a working one. Here
  the file is restored by *copying* a byte-for-byte backup, whatever happens.
* **A stale cargo artefact.** If the restored file's mtime is not newer than
  the last build, cargo may reuse the sabotaged binary and the next "green"
  is a lie. Every write here is followed by an explicit touch.

Two more guards are specific to this script:

* **Baseline first.** The command must be green before any sabotage. A test
  that was already red would otherwise "verify" every sabotage.
* **Named victims.** Each defence lists the tests expected to go red. Turning
  some *other* test red says nothing about the defence, so it does not count.
* **A sabotage that does not compile is a broken plan**, not a verification,
  unless the defence is declared ``"compile_time": true`` (a guarantee the
  type system enforces, where refusing to build *is* the proof).

Usage
-----

    python scripts/sabotage.py                      # every scripts/sabotage/*.json
    python scripts/sabotage.py scripts/sabotage/router-billing.json

A plan file::

    {
      "command": ["cargo", "test", "-p", "itsaresume-router", "--no-fail-fast"],
      "defences": {
        "Other stops the request": {
          "file": "crates/itsaresume-router/src/router.rs",
          "live": "if !error.allows_fallback() {",
          "dead": "if false {",
          "expect": ["other_error_stops_without_trying_the_next_backend"]
        }
      }
    }

Exit status is 0 only if the baseline was green, every defence turned each of
its named tests red, and the tree is green again after the last restore.
"""

import glob
import io
import json
import os
import shutil
import re
import subprocess
import sys
import tempfile


def repo_root():
    return os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))


def touch(path):
    """Make cargo see the file as changed. See the module docstring."""
    os.utime(path, None)


def red_tests(output):
    """Names cargo printed as failed, from lines like ``test a::b ... FAILED``."""
    names = set()
    for line in output.splitlines():
        line = line.strip()
        if line.startswith('test ') and line.endswith('FAILED'):
            names.add(line.split()[1])
    return sorted(names)


def matches(expected, red):
    """A red test name matches an expectation by full path or by last segment."""
    return any(name == expected or name.endswith('::' + expected) for name in red)


def why_red(output, tail=15):
    """Why a run is red: the failed tests' names and their own output.

    cargo prints each failed test's captured output in a ``---- name stdout
    ----`` block on *stdout*, and its summary on *stderr*. ``run`` puts
    stdout first, so the last lines alone show the summary and never the
    panic (issue #3). With no such block (a build error), the tail says why.
    """
    lines = output.splitlines()
    blocks, inside = [], False
    for line in lines:
        if line.startswith('---- ') and line.rstrip().endswith(' ----'):
            inside = True
        elif line.startswith('failures:') or line.startswith('test result:'):
            inside = False
        if inside:
            blocks.append(line)
    red = red_tests(output)
    head = 'red: ' + (', '.join(red) if red else 'no test reported red')
    return '\n'.join([head] + blocks + lines[-tail:])


def run(command, root):
    completed = subprocess.run(command, cwd=root, capture_output=True, text=True,
                               encoding='utf-8', errors='replace')
    return completed.returncode, completed.stdout + completed.stderr


def narrowed(command, expect, root):
    """The command limited to the test files that hold the named tests.

    A sabotage is judged only by its named tests (``matches``), so running
    the other files proves nothing and cost most of the CI's time (2026-10-05:
    the cv plans ran the whole suite 570 times, about 50 minutes). A name
    found in no file keeps the whole command: never narrower than sure.
    """
    if not expect:
        return command
    if command[:2] == ['node', '--test']:
        sources = {}
        for path in sorted(glob.glob(os.path.join(root, 'test', '**', '*.test.js'), recursive=True)):
            with io.open(path, encoding='utf-8') as handle:
                sources[os.path.relpath(path, root).replace(os.sep, '/')] = handle.read()
        files = set()
        for name in expect:
            spellings = {name, name.replace("'", "\\'")}
            found = [path for path, text in sources.items()
                     if any(("'%s'" % s) in text or ('"%s"' % s) in text or ('`%s`' % s) in text
                            for s in spellings)]
            if not found:
                return command
            files.update(found)
        return command + sorted(files)
    if command[:2] == ['cargo', 'test']:
        targets = set()
        for name in expect:
            short = name.split('::')[-1]
            needle = 'fn %s(' % short
            hits = set()
            for path in glob.glob(os.path.join(root, 'crates', '*', 'tests', '*.rs')):
                with io.open(path, encoding='utf-8') as handle:
                    if needle in handle.read():
                        hits.add(('--test', os.path.splitext(os.path.basename(path))[0]))
            for path in glob.glob(os.path.join(root, 'crates', '*', 'src', '**', '*.rs'), recursive=True):
                with io.open(path, encoding='utf-8') as handle:
                    if needle in handle.read():
                        hits.add(('--lib',))
            if not hits:
                return command
            targets.update(hits)
        extra = []
        for target in sorted(targets):
            extra.extend(target)
        return command + extra
    return command


def verify(defence, command, root):
    """Return (verdict, detail). verdict is 'ok' or 'fail'."""
    path = os.path.join(root, defence['file'])
    live, dead = defence['live'], defence['dead']
    expect = defence.get('expect', [])
    compile_time = defence.get('compile_time', False)

    if not expect and not compile_time:
        return 'fail', 'no "expect" list: name the tests this sabotage must turn red'

    with io.open(path, encoding='utf-8', newline='') as handle:
        pristine = handle.read()

    found = pristine.count(live)
    if found != 1:
        return 'fail', ('the anchor appears %d times in %s; an ambiguous anchor is '
                        'how a restore silently fails' % (found, defence['file']))

    handle, backup = tempfile.mkstemp(suffix='.pristine')
    os.close(handle)
    shutil.copyfile(path, backup)
    try:
        with io.open(path, 'w', encoding='utf-8', newline='') as out:
            out.write(pristine.replace(live, dead))
        touch(path)
        code, output = run(narrowed(command, expect, root), root)
    finally:
        # Whatever happened -- a failed build, a crash, Ctrl-C -- the file goes
        # back byte for byte, then is touched so cargo rebuilds it.
        shutil.copyfile(backup, path)
        os.unlink(backup)
        touch(path)

    red = red_tests(output)
    if compile_time:
        if code != 0 and not red and 'error' in output:
            return 'ok', 'the build refused the sabotage (compile-time guarantee)'
        return 'fail', 'declared compile_time, but the sabotaged tree built'

    if not red and code != 0:
        tail = '\n'.join(output.strip().splitlines()[-8:])
        return 'fail', 'the sabotaged tree did not build; the plan is broken:\n' + tail

    missing = [e for e in expect if not matches(e, red)]
    if missing:
        return 'fail', ('stayed green: %s (red were: %s)'
                        % (', '.join(missing), ', '.join(red) or 'none'))
    return 'ok', 'red: ' + ', '.join(red)


def touched(plans, base, root):
    """SABOTAGE_BASE=<sha>: the plans with only the defences the changes since
    then can have blunted: their own text, their file, or a file holding one of
    the tests they expect. For the pre-push hook, minutes and not the hour that
    had it skipped (2026-12-23); the CI still runs the plans whole."""
    def git(*args):
        done = subprocess.run(['git'] + list(args), cwd=root, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        return done.stdout.decode('utf-8', 'replace') if done.returncode == 0 else None
    names = git('diff', '--name-only', '--relative', base)
    if names is None:
        raise SystemExit('REFUSED: SABOTAGE_BASE=%s is no commit here' % base)
    changed = set(names.split('\n')) - {''}
    texts = []
    for name in changed:
        if 'test' in name and os.path.isfile(os.path.join(root, name)):
            with io.open(os.path.join(root, name), encoding='utf-8', errors='replace') as handle:
                texts.append(handle.read())
    kept = []
    for path, plan in plans:
        relative = os.path.relpath(path, root).replace(os.sep, '/')
        before = json.loads(git('show', '%s:./%s' % (base, relative)) or '{}').get('defences', {})
        plan['defences'] = {name: defence for name, defence in plan['defences'].items()
                            if before.get(name) != defence or defence['file'] in changed
                            or any(test.replace("'", "\\'") in text or test in text for test in defence['expect'] for text in texts)}
        kept.append((path, plan))
    return kept


def main():
    root = repo_root()
    # --shard I/N (or SABOTAGE_SHARD=I/N): only the defences whose rank, over
    # the plans given, is I modulo N; the CI runs N shards side by side
    # (2026-11-23: one cv-sabotage job took 22-24 minutes).
    args = sys.argv[1:]
    shard = os.environ.get('SABOTAGE_SHARD', '')
    if '--shard' in args:
        at = args.index('--shard')
        shard = args[at + 1] if at + 1 < len(args) else ''
        del args[at:at + 2]
    index, count = 0, 1
    if shard:
        match = re.match(r'^(\d+)/(\d+)$', shard)
        if not match or int(match.group(2)) < 1 or int(match.group(1)) >= int(match.group(2)):
            print('REFUSED: --shard takes I/N with 0 <= I < N, not %r' % shard)
            return 2
        index, count = int(match.group(1)), int(match.group(2))
    paths = args or sorted(glob.glob(os.path.join(root, 'scripts', 'sabotage', '*.json')))

    plans = []
    for plan_path in paths:
        with io.open(plan_path, encoding='utf-8') as handle:
            plans.append((plan_path, json.load(handle)))

    if os.environ.get('SABOTAGE_BASE'):
        plans = touched(plans, os.environ['SABOTAGE_BASE'], root)

    rank = 0
    for _, plan in plans:
        mine = {}
        for name, defence in plan['defences'].items():
            if rank % count == index:
                mine[name] = defence
            rank += 1
        plan['defences'] = mine
    total = sum(len(plan['defences']) for _, plan in plans)
    if total == 0:
        print('0 defences declared: nothing is sabotage-verified yet.')
        return 0

    failures = 0
    checked = set()
    skipped = 0
    for plan_path, plan in plans:
        command = plan['command']
        print('== %s' % os.path.relpath(plan_path, root))

        # Found the first day: `cargo test` stops at the first test binary
        # that fails, so a sabotage that reddens tests/journal.rs never runs
        # tests/router.rs at all. The named-victims check caught it; this
        # makes it impossible to write the plan that way again.
        if command[:2] == ['cargo', 'test'] and '--no-fail-fast' not in command:
            print('REFUSED: a cargo test command without --no-fail-fast hides every')
            print('test binary after the first red one.')
            return 1

        if not plan['defences']:
            continue
        if tuple(command) in checked:
            code, output = 0, ''
        else:
            checked.add(tuple(command))
            code, output = run(command, root)
        if code != 0:
            print('BASELINE RED -- the tree fails before any sabotage, so no')
            print('sabotage can prove anything. Fix the tree first.')
            print(why_red(output))
            return 1

        for name, defence in plan['defences'].items():
            # Tests under #[cfg(unix)] cannot go red on Windows: such a
            # defence is skipped there, loudly, and counted as unverified
            # here (the Linux CI job, or WSL, verifies it).
            if defence.get('unix_only') and os.name == 'nt':
                print('SKIP %s' % name)
                print('       unix_only: verify it under Linux (CI, or WSL)')
                skipped += 1
                continue
            verdict, detail = verify(defence, command, root)
            print('%-4s %s' % ('ok' if verdict == 'ok' else 'FAIL', name))
            for line in detail.splitlines():
                print('       ' + line)
            if verdict != 'ok':
                failures += 1

    # The tree after every restore, once per command (each plan restores its
    # files byte for byte; a restore gone wrong shows here).
    for command in sorted(checked):
        code, output = run(list(command), root)
        if code != 0:
            print('AFTER RESTORE THE TREE IS RED -- a restore went wrong.')
            print(why_red(output))
            return 1

    print('')
    if failures:
        print('%d of %d defence(s) are NOT verified by any test.' % (failures, total))
        return 1
    if skipped:
        print('%d unix_only defence(s) skipped on Windows: NOT verified here.' % skipped)
    print('%d defence(s) verified: each turned its named tests red, every file was' % (total - skipped))
    print('restored from a byte-for-byte copy, and the tree is green again.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
