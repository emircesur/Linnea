//! One Linnea window at a time, and none while an update replaces the program.
//!
//! The window holds a lock on `app.lock` for as long as it runs; the installer holds one on `update.lock` while it
//! replaces the program. Both live in Linnea's data folder, and the system lets go of a lock when its process ends,
//! however it ends, so a crash or a killed process never leaves one behind. The installer (crates/setup) knows the
//! same two names.
//!
//! - A second start finds the window's lock taken: it brings that window to the front and ends.
//! - A start during an update finds the installer's lock taken: it says the update is under way and ends, instead
//!   of opening a window the installer would close again a moment later.
//! - The installer waits for the window's lock to be free before it touches a file, and lets go of its own before
//!   it starts the new Linnea.
use crate::config::data_dir;
use std::fs::{File, OpenOptions};
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

pub fn app_lock_path() -> PathBuf {
    data_dir().join("app.lock")
}
pub fn update_lock_path() -> PathBuf {
    data_dir().join("update.lock")
}

fn open(p: &PathBuf) -> std::io::Result<File> {
    if let Some(d) = p.parent() {
        let _ = std::fs::create_dir_all(d);
    }
    OpenOptions::new().read(true).write(true).create(true).truncate(false).open(p)
}

/// Whether some process holds the lock on this file now.
pub fn held(p: &PathBuf) -> bool {
    if !p.exists() {
        return false;
    }
    let Ok(f) = open(p) else { return false };
    match f.try_lock() {
        Ok(()) => {
            let _ = f.unlock();
            false
        }
        Err(std::fs::TryLockError::WouldBlock) => true,
        Err(_) => false,
    }
}

/// Whether the installer is replacing the program right now.
pub fn updating() -> bool {
    held(&update_lock_path())
}

pub enum Start {
    /// This is the only Linnea window: keep the file open (and so locked) for as long as the window runs. None when
    /// the data folder takes no lock file (read-only): better a second window then than none.
    Alone(Option<File>),
    /// Another Linnea window runs.
    Running,
    /// An update is replacing the program.
    Updating,
}

/// Take the window's lock, or say why not.
pub fn claim() -> Start {
    if updating() {
        return Start::Updating;
    }
    let p = app_lock_path();
    let Ok(f) = open(&p) else { return Start::Alone(None) };
    match f.try_lock() {
        Ok(()) => {
            use std::io::Write;
            let mut f = f;
            let _ = f.set_len(0);
            let _ = write!(f, "{}", std::process::id());
            Start::Alone(Some(f))
        }
        Err(std::fs::TryLockError::WouldBlock) => Start::Running,
        // a file system without locks: go on as before
        Err(_) => Start::Alone(Some(f)),
    }
}

/// What the server may ask of the window this process shows.
#[derive(Clone, Copy, Debug)]
pub enum WindowAsk {
    /// Come to the front (a second start of Linnea asked for it).
    Focus,
    /// Close as if the person closed it (an update is about to replace the program).
    Close,
}

static WINDOW: OnceLock<Mutex<Box<dyn Fn(WindowAsk) + Send>>> = OnceLock::new();

/// The window registers how to reach it; without one (the `linnea serve` server) nothing is there to ask.
pub fn on_window(f: Box<dyn Fn(WindowAsk) + Send>) {
    let _ = WINDOW.set(Mutex::new(f));
}

/// Ask this process's window; false when there is none.
pub fn ask_window(a: WindowAsk) -> bool {
    match WINDOW.get().and_then(|m| m.lock().ok()) {
        Some(f) => {
            f(a);
            true
        }
        None => false,
    }
}

/// Where the window's server listens, for a second start to find it. Kept apart from server.json, which a
/// `linnea serve` started later would overwrite with its own port.
fn window_port_path() -> PathBuf {
    data_dir().join("app.json")
}

/// The window that holds the lock says where its server listens.
pub fn set_window_port(port: u16) {
    let _ = crate::util::write_json(&window_port_path(), &serde_json::json!({"port": port, "pid": std::process::id()}));
}

/// Ask the Linnea window that already runs to come to the front. False when it does not answer.
pub fn focus_running() -> bool {
    use std::io::{Read, Write};
    let port = crate::util::read_json_or(&window_port_path(), serde_json::Value::Null)["port"].as_u64().unwrap_or(0) as u16;
    if port == 0 {
        return false;
    }
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut s) = std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_secs(2)) else { return false };
    let _ = s.set_read_timeout(Some(std::time::Duration::from_secs(3)));
    let req = format!("POST /app/focus HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Linnea-Focus: 1\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    if s.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 64];
    let n = s.read(&mut buf).unwrap_or(0);
    String::from_utf8_lossy(&buf[..n]).starts_with("HTTP/1.1 200")
}

/// Tell the person, in a system dialog, why no window opens.
pub fn tell(text: &str) {
    let _ = std::panic::catch_unwind(|| {
        rfd::MessageDialog::new().set_title("Linnea").set_description(text).set_buttons(rfd::MessageButtons::Ok).set_level(rfd::MessageLevel::Info).show();
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_lock_is_seen_while_held_and_gone_after() {
        let dir = std::env::temp_dir().join(format!("linnea-lock-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let p = dir.join("x.lock");
        assert!(!held(&p), "no file, no lock");
        let f = open(&p).unwrap();
        f.try_lock().unwrap();
        assert!(held(&p), "held by an open handle");
        drop(f);
        assert!(!held(&p), "let go when the handle closes");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
