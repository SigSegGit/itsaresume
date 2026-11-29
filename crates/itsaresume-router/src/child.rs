//! The child process of a CLI backend (`claude`, `gemini`): its private
//! working directory, its private files, and one run of it with the prompt on
//! stdin, killed past its timeout.

use crate::backend::BackendError;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitStatus};
use std::sync::atomic::{AtomicU64, Ordering};
use std::thread;
use std::time::Duration;
use wait_timeout::ChildExt;

/// What one run of a CLI left: its exit status, then what it printed on
/// stdout (empty when stdout went to a file) and on stderr.
pub(crate) struct Ran {
    pub(crate) status: ExitStatus,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
}

/// Start `command` (its stdin, stdout and stderr already set up, stdin
/// piped), write `prompt` on its stdin and wait at most `timeout`. Past it the
/// child is killed and reaped, and the request is `Unreachable`; a missing
/// program is `Unreachable` too, any other failure to start stops it.
/// Writing and reading happen on threads: a large prompt and a large answer
/// would otherwise deadlock on full pipes.
pub(crate) fn run(
    command: &mut Command,
    label: &str,
    program: &Path,
    prompt: String,
    timeout: Duration,
) -> Result<Ran, BackendError> {
    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Err(BackendError::Unreachable(format!(
                "{label} CLI not found at {}: {error}",
                program.display()
            )));
        }
        Err(error) => {
            return Err(BackendError::Other(format!(
                "cannot start {}: {error}",
                program.display()
            )));
        }
    };
    let stdin = child.stdin.take();
    let writer = thread::spawn(move || {
        if let Some(mut stdin) = stdin {
            let _ = stdin.write_all(prompt.as_bytes());
        }
    });
    let stdout = drain(child.stdout.take());
    let stderr = drain(child.stderr.take());
    let status = match child.wait_timeout(timeout) {
        Ok(Some(status)) => status,
        Ok(None) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(BackendError::Unreachable(format!(
                "{label} did not answer within {} s and was killed",
                timeout.as_secs_f32()
            )));
        }
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            return Err(BackendError::Other(format!(
                "cannot wait for {label}: {error}"
            )));
        }
    };
    let _ = writer.join();
    Ok(Ran {
        status,
        stdout: stdout.join().unwrap_or_default(),
        stderr: stderr.join().unwrap_or_default(),
    })
}

/// Tells apart the system prompt files of one process's concurrent requests.
static SYSTEM_FILES: AtomicU64 = AtomicU64::new(0);

/// Create `workdir` if missing, then make sure it is fit to hold the system
/// prompt file and to start `claude` in.
///
/// On Unix: a directory, not a link, that no other user can write into, left
/// 0700 (a 0755 one of ours is tightened; `chmod` fails on someone else's).
/// On Windows the temp directory is per user: a directory, not a link.
pub(crate) fn private_workdir(workdir: &Path) -> Result<(), BackendError> {
    let refuse = |why: String| {
        BackendError::Other(format!(
            "the claude working directory {} {why}",
            workdir.display()
        ))
    };
    #[cfg(unix)]
    let created = {
        use std::os::unix::fs::DirBuilderExt;
        if let Some(parent) = workdir.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|error| refuse(format!("cannot be created: {error}")))?;
        }
        std::fs::DirBuilder::new().mode(0o700).create(workdir)
    };
    #[cfg(not(unix))]
    let created = std::fs::create_dir_all(workdir);
    if let Err(error) = created {
        if error.kind() != std::io::ErrorKind::AlreadyExists {
            return Err(refuse(format!("cannot be created: {error}")));
        }
    }
    let metadata = std::fs::symlink_metadata(workdir)
        .map_err(|error| refuse(format!("cannot be read: {error}")))?;
    // Not followed: a link's own metadata is never a directory's.
    if !metadata.is_dir() {
        return Err(refuse("is not a plain directory (a link or a file)".into()));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = metadata.permissions().mode() & 0o777;
        if mode & 0o022 != 0 {
            return Err(refuse(format!(
                "is writable by other users (mode {mode:o}); remove it or chmod 700"
            )));
        }
        if mode != 0o700 {
            std::fs::set_permissions(workdir, std::fs::Permissions::from_mode(0o700))
                .map_err(|error| refuse(format!("cannot be made private: {error}")))?;
        }
    }
    Ok(())
}

/// The system prompt of one request, in a file of the working directory that
/// only its owner can read (0600 on Unix; on Windows the default working
/// directory is in the user's own temp folder). Deleted on drop; a crash
/// mid-request leaves it behind (docs/HANDOVER.md §9).
pub(crate) struct SystemFile {
    pub(crate) path: PathBuf,
}

impl SystemFile {
    pub(crate) fn write(workdir: &Path, system: &str) -> Result<Self, BackendError> {
        let (file, mut handle) = Self::create(workdir, "system")?;
        handle.write_all(system.as_bytes()).map_err(|error| {
            BackendError::Other(format!(
                "cannot write the system prompt file {}: {error}",
                file.path.display()
            ))
        })?;
        Ok(file)
    }

    /// A new private file in `workdir` (removed on drop) and its handle.
    pub(crate) fn create(
        workdir: &Path,
        stem: &str,
    ) -> Result<(Self, std::fs::File), BackendError> {
        // A name taken (a run before a restart with the same pid, 8.56) is
        // skipped, never reopened nor removed: it may not be ours.
        let mut tries = 0;
        loop {
            let name = format!(
                "{stem}-{}-{}.txt",
                std::process::id(),
                SYSTEM_FILES.fetch_add(1, Ordering::Relaxed)
            );
            // Absolute: the child runs in `workdir`, so a relative path would be
            // resolved twice.
            let path = std::path::absolute(workdir.join(name)).map_err(|error| {
                BackendError::Other(format!(
                    "cannot resolve the claude working directory: {error}"
                ))
            })?;
            let mut options = std::fs::OpenOptions::new();
            // A new file: never one someone put there first.
            options.write(true).create_new(true);
            #[cfg(unix)]
            std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
            match options.open(&path) {
                // Ours from here on, so removed on drop even if a write fails.
                Ok(handle) => return Ok((Self { path }, handle)),
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists && tries < 64 => {
                    tries += 1;
                }
                Err(error) => {
                    return Err(BackendError::Other(format!(
                        "cannot create {}: {error}",
                        path.display()
                    )));
                }
            }
        }
    }
}

impl Drop for SystemFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Read a pipe to the end on its own thread.
pub(crate) fn drain(pipe: Option<impl Read + Send + 'static>) -> thread::JoinHandle<String> {
    thread::spawn(move || {
        let mut text = String::new();
        if let Some(mut pipe) = pipe {
            let _ = pipe.read_to_string(&mut text);
        }
        text
    })
}
