//! Starting a program and watching it: without a shell, with the prompt on standard input,
//! in a folder of its own and with only the environment it is given. It is stopped with
//! every process it started when it goes quiet or runs too long, when its output is too
//! large, when whoever waits for it goes away, and when the server stops.
//!
//! Threads read the program's output, so this needs no process support from the async
//! runtime.

use std::{
    collections::HashMap,
    ffi::OsString,
    io::{BufRead, BufReader, Read, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use tokio::sync::mpsc;

/// The limits of one run.
#[derive(Clone, Copy, Debug)]
pub(super) struct Limits {
    /// How long the program may go without writing a line.
    pub idle: Duration,
    /// How long it may run in all.
    pub total: Duration,
    /// How much it may write to standard output.
    pub output_bytes: usize,
}

/// How a run ended without finishing.
#[derive(Debug)]
pub(super) enum Stopped {
    /// The program couldn't be started.
    NotStarted(std::io::Error),
    TimedOut,
    /// It wrote more than it may.
    TooMuchOutput,
    /// The server stopped it, as when it shuts down.
    Cancelled,
    /// What read its output asked for it to be stopped.
    Refused,
}

/// How a run finished.
#[derive(Debug)]
pub(super) struct Finished {
    /// `None` when the program was ended by a signal.
    pub code: Option<i32>,
    /// The start of what it wrote to standard error.
    pub stderr: String,
}

/// What the reader of a run's lines decides.
pub(super) enum Flow {
    Continue,
    /// Stop the program now, and discard what it said.
    Stop,
}

/// The programs running now, so that they can all be stopped at once.
#[derive(Debug, Default)]
pub(super) struct Running {
    next: AtomicU64,
    processes: Mutex<HashMap<u64, Arc<Process>>>,
}

impl Running {
    /// Stops every program running now, with what each started.
    pub fn stop_all(&self) {
        let processes: Vec<Arc<Process>> = self
            .processes
            .lock()
            .expect("the list isn't poisoned")
            .values()
            .cloned()
            .collect();
        for process in processes {
            process.cancelled.store(true, Ordering::SeqCst);
            process.stop();
        }
    }

    /// How many programs are running now.
    pub fn count(&self) -> usize {
        self.processes
            .lock()
            .expect("the list isn't poisoned")
            .len()
    }
}

#[derive(Debug)]
struct Process {
    pid: u32,
    child: Mutex<Child>,
    exited: AtomicBool,
    cancelled: AtomicBool,
}

impl Process {
    /// Stops the program and every process it started. Their group, on Unix, is stopped
    /// even after the program itself has ended, so nothing it left behind keeps running.
    fn stop(&self) {
        let exited = self.exited.load(Ordering::SeqCst);
        if cfg!(unix) || !exited {
            kill_tree(self.pid);
        }
        if !exited {
            // In case the tree couldn't be stopped: at least the program itself.
            let _ = self.child.lock().expect("the child isn't poisoned").kill();
        }
    }
}

/// Takes the program off the list when the run ends, and stops it if it is still going,
/// as when whoever waited for it went away.
struct Guard<'a> {
    running: &'a Running,
    id: u64,
    process: Arc<Process>,
}

impl Drop for Guard<'_> {
    fn drop(&mut self) {
        self.process.stop();
        self.running
            .processes
            .lock()
            .expect("the list isn't poisoned")
            .remove(&self.id);
    }
}

/// What the threads report.
enum Report {
    Line(Vec<u8>),
    /// Standard output ended.
    End,
    /// A line was longer than all the output may be.
    TooLong,
    Exited(Option<i32>),
}

/// How much of standard error is kept, for the message.
const STDERR_BYTES: usize = 16 * 1024;

/// How long the output may stay open after the program ended, as when something it
/// started still holds it.
const AFTER_EXIT: Duration = Duration::from_secs(2);

/// Runs `program` with `arguments` in `folder` with only `environment`, writes `input`
/// to it, and gives each line it writes to `on_line`.
#[allow(clippy::too_many_arguments)]
pub(super) async fn run(
    running: &Running,
    program: &Path,
    arguments: &[String],
    environment: &[(OsString, OsString)],
    folder: &Path,
    input: String,
    limits: Limits,
    on_line: &mut (dyn FnMut(&str) -> Flow + Send),
) -> Result<Finished, Stopped> {
    let mut command = Command::new(program);
    command
        .args(arguments)
        .current_dir(folder)
        .env_clear()
        .envs(environment.iter().map(|(name, value)| (name, value)))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // Its own group, so that it can be stopped with everything it starts.
        command.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn().map_err(Stopped::NotStarted)?;
    let pid = child.id();
    let stdin = child.stdin.take();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let process = Arc::new(Process {
        pid,
        child: Mutex::new(child),
        exited: AtomicBool::new(false),
        cancelled: AtomicBool::new(false),
    });
    let id = running.next.fetch_add(1, Ordering::SeqCst);
    running
        .processes
        .lock()
        .expect("the list isn't poisoned")
        .insert(id, process.clone());
    let guard = Guard {
        running,
        id,
        process: process.clone(),
    };

    let (reports, mut received) = mpsc::unbounded_channel();
    if let Some(mut stdin) = stdin {
        thread::spawn(move || {
            // A program that stops reading early is fine.
            let _ = stdin.write_all(input.as_bytes());
        });
    }
    if let Some(stdout) = stdout {
        let reports = reports.clone();
        let most = limits.output_bytes;
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let mut line = Vec::new();
                let read = (&mut reader)
                    .take(u64::try_from(most).unwrap_or(u64::MAX) + 1)
                    .read_until(b'\n', &mut line);
                match read {
                    Ok(0) | Err(_) => break,
                    Ok(_) if line.len() > most => {
                        let _ = reports.send(Report::TooLong);
                        return;
                    }
                    Ok(_) => {
                        if reports.send(Report::Line(line)).is_err() {
                            return;
                        }
                    }
                }
            }
            let _ = reports.send(Report::End);
        });
    }
    let stderr_text = Arc::new(Mutex::new(Vec::new()));
    if let Some(stderr) = stderr {
        let kept = stderr_text.clone();
        thread::spawn(move || {
            let mut reader = BufReader::new(stderr);
            let mut buffer = [0; 4096];
            while let Ok(read) = reader.read(&mut buffer) {
                if read == 0 {
                    break;
                }
                let mut kept = kept.lock().expect("stderr isn't poisoned");
                let room = STDERR_BYTES.saturating_sub(kept.len());
                kept.extend_from_slice(&buffer[..read.min(room)]);
            }
        });
    }
    {
        let process = process.clone();
        thread::spawn(move || {
            loop {
                let status = process
                    .child
                    .lock()
                    .expect("the child isn't poisoned")
                    .try_wait();
                match status {
                    Ok(Some(status)) => {
                        process.exited.store(true, Ordering::SeqCst);
                        let _ = reports.send(Report::Exited(status.code()));
                        return;
                    }
                    Ok(None) => thread::sleep(Duration::from_millis(20)),
                    Err(_) => {
                        let _ = reports.send(Report::Exited(None));
                        return;
                    }
                }
            }
        });
    }

    let started = Instant::now();
    let mut written = 0usize;
    let mut ended = false;
    let mut code = None;
    let mut exited_at = None;
    loop {
        let now = Instant::now();
        let left = limits.total.saturating_sub(now - started);
        let mut wait = limits.idle.min(left);
        if let Some(at) = exited_at {
            wait = wait.min(AFTER_EXIT.saturating_sub(now - at));
        }
        let report = tokio::time::timeout(wait, received.recv()).await;
        let cancelled = || process.cancelled.load(Ordering::SeqCst);
        match report {
            Err(_) if exited_at.is_some() => break,
            Err(_) => {
                return Err(if cancelled() {
                    Stopped::Cancelled
                } else {
                    Stopped::TimedOut
                });
            }
            Ok(None) => break,
            Ok(Some(Report::Line(line))) => {
                written += line.len();
                if written > limits.output_bytes {
                    return Err(Stopped::TooMuchOutput);
                }
                let text = String::from_utf8_lossy(&line);
                let text = text.trim_end_matches(['\n', '\r']);
                if text.trim().is_empty() {
                    continue;
                }
                if let Flow::Stop = on_line(text) {
                    return Err(Stopped::Refused);
                }
            }
            Ok(Some(Report::TooLong)) => return Err(Stopped::TooMuchOutput),
            Ok(Some(Report::End)) => {
                ended = true;
                if exited_at.is_some() {
                    break;
                }
            }
            Ok(Some(Report::Exited(status))) => {
                if cancelled() {
                    return Err(Stopped::Cancelled);
                }
                code = status;
                exited_at = Some(Instant::now());
                if ended {
                    break;
                }
            }
        }
    }
    drop(guard);
    let stderr =
        String::from_utf8_lossy(&stderr_text.lock().expect("stderr isn't poisoned")).into_owned();
    Ok(Finished { code, stderr })
}

/// A program that keeps running, such as `agy acp`, which RepoVault talks to over its
/// standard input and output.
pub(super) struct Long {
    pub stdin: ChildStdin,
    /// Each line it writes to standard output. Ends when its output does.
    pub lines: mpsc::UnboundedReceiver<String>,
    /// The start of what it wrote to standard error.
    pub stderr: Arc<Mutex<Vec<u8>>>,
    pub handle: LongHandle,
}

/// Stops the program, with every process it started, when dropped.
#[derive(Debug)]
pub(super) struct LongHandle {
    running: Arc<Running>,
    id: u64,
    process: Arc<Process>,
}

impl LongHandle {
    /// Stops the program, which is then no longer running.
    pub fn stop(&self) {
        self.process.stop();
        self.running
            .processes
            .lock()
            .expect("the list isn't poisoned")
            .remove(&self.id);
    }
}

impl Drop for LongHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

/// Starts `program` with `arguments` in `folder` with only `environment`, to keep running.
/// It is on the list of running programs until its handle is dropped.
pub(super) fn spawn(
    running: &Arc<Running>,
    program: &Path,
    arguments: &[String],
    environment: &[(OsString, OsString)],
    folder: &Path,
) -> Result<Long, Stopped> {
    let mut command = Command::new(program);
    command
        .args(arguments)
        .current_dir(folder)
        .env_clear()
        .envs(environment.iter().map(|(name, value)| (name, value)))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn().map_err(Stopped::NotStarted)?;
    let (Some(stdin), Some(stdout), Some(stderr)) =
        (child.stdin.take(), child.stdout.take(), child.stderr.take())
    else {
        let _ = child.kill();
        return Err(Stopped::NotStarted(std::io::Error::other(
            "its standard streams can't be opened",
        )));
    };
    let process = Arc::new(Process {
        pid: child.id(),
        child: Mutex::new(child),
        exited: AtomicBool::new(false),
        cancelled: AtomicBool::new(false),
    });
    let id = running.next.fetch_add(1, Ordering::SeqCst);
    running
        .processes
        .lock()
        .expect("the list isn't poisoned")
        .insert(id, process.clone());
    let (sender, lines) = mpsc::unbounded_channel();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            if sender.send(line).is_err() {
                break;
            }
        }
    });
    let kept = Arc::new(Mutex::new(Vec::new()));
    {
        let kept = kept.clone();
        thread::spawn(move || {
            let mut reader = BufReader::new(stderr);
            let mut buffer = [0; 4096];
            while let Ok(read) = reader.read(&mut buffer) {
                if read == 0 {
                    break;
                }
                let mut kept = kept.lock().expect("stderr isn't poisoned");
                let room = STDERR_BYTES.saturating_sub(kept.len());
                kept.extend_from_slice(&buffer[..read.min(room)]);
            }
        });
    }
    {
        let process = process.clone();
        thread::spawn(move || {
            loop {
                let status = process
                    .child
                    .lock()
                    .expect("the child isn't poisoned")
                    .try_wait();
                match status {
                    Ok(None) => thread::sleep(Duration::from_millis(50)),
                    _ => {
                        process.exited.store(true, Ordering::SeqCst);
                        return;
                    }
                }
            }
        });
    }
    Ok(Long {
        stdin,
        lines,
        stderr: kept,
        handle: LongHandle {
            running: running.clone(),
            id,
            process,
        },
    })
}

/// Stops the process with this ID and every process it started.
#[cfg(windows)]
fn kill_tree(pid: u32) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let root = std::env::var_os("SystemRoot").unwrap_or_else(|| OsString::from(r"C:\Windows"));
    let taskkill = Path::new(&root).join("System32").join("taskkill.exe");
    let _ = Command::new(taskkill)
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

/// Stops the process group that the process with this ID leads.
#[cfg(unix)]
fn kill_tree(pid: u32) {
    let Some(kill) = ["/bin/kill", "/usr/bin/kill"]
        .into_iter()
        .find(|kill| Path::new(kill).exists())
    else {
        return;
    };
    let _ = Command::new(kill)
        .args(["-KILL", "--", &format!("-{pid}")])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}
