//! How much memory Linnea uses right now: this process and every process it started (the window's web view, the
//! browser kept open for frames, ffmpeg and the other tools), for the RAM readout the app can show.
//! The figure is the memory each process holds for itself (Task Manager's "Memory" column on Windows, PSS on
//! Linux, RSS on macOS), so pages shared between processes are not counted twice where the system can tell.
use serde_json::{json, Value};
use std::collections::HashMap;

struct Proc {
    pid: u32,
    parent: u32,
    name: String,
    bytes: u64,
}

/// Which part of Linnea a process is: the program itself, the window's web view, the browser that draws film
/// frames, or another tool (ffmpeg, whisper, a C++ film's program).
fn kind(me: u32, p: &Proc) -> &'static str {
    if p.pid == me {
        return "app";
    }
    let n = p.name.to_lowercase();
    if n.contains("webview") || n.starts_with("webkit") {
        "window"
    } else if n.contains("msedge") || n.contains("chrome") || n.contains("chromium") {
        "browser"
    } else {
        "tools"
    }
}

/// This process and everything under it, with the memory of each part.
pub fn usage() -> Value {
    let me = std::process::id();
    let all = list();
    let mut kids: HashMap<u32, Vec<usize>> = HashMap::new();
    for (i, p) in all.iter().enumerate() {
        if p.pid != p.parent {
            kids.entry(p.parent).or_default().push(i);
        }
    }
    let mut parts: Vec<(&'static str, u64, u32)> = ["app", "window", "browser", "tools"].iter().map(|k| (*k, 0, 0)).collect();
    let mut total = 0u64;
    let mut todo: Vec<usize> = all.iter().position(|p| p.pid == me).into_iter().collect();
    let mut seen = std::collections::HashSet::new();
    while let Some(i) = todo.pop() {
        let p = &all[i];
        if !seen.insert(p.pid) {
            continue;
        }
        total += p.bytes;
        let k = kind(me, p);
        if let Some(part) = parts.iter_mut().find(|x| x.0 == k) {
            part.1 += p.bytes;
            part.2 += 1;
        }
        if let Some(c) = kids.get(&p.pid) {
            todo.extend(c);
        }
    }
    json!({
        "total": total,
        "parts": parts.iter().filter(|p| p.2 > 0).map(|(k, b, n)| json!({"kind": k, "bytes": b, "count": n})).collect::<Vec<_>>(),
    })
}

#[cfg(target_os = "linux")]
fn list() -> Vec<Proc> {
    let mut out = vec![];
    let Ok(rd) = std::fs::read_dir("/proc") else { return out };
    for e in rd.flatten() {
        let Some(pid) = e.file_name().to_str().and_then(|s| s.parse::<u32>().ok()) else { continue };
        let Ok(stat) = std::fs::read_to_string(format!("/proc/{pid}/stat")) else { continue };
        // pid (name) state ppid ...: the name may hold spaces and brackets, so read around the last ')'
        let (Some(a), Some(b)) = (stat.find('('), stat.rfind(')')) else { continue };
        let name = stat[a + 1..b].to_string();
        let parent = stat[b + 1..].split_whitespace().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
        out.push(Proc { pid, parent, name, bytes: 0 });
    }
    // memory only for the processes that are Linnea's: reading smaps_rollup costs more than stat
    let me = std::process::id();
    let mine = descendants(&out, me);
    for p in out.iter_mut().filter(|p| mine.contains(&p.pid)) {
        let field = |file: &str, key: &str| -> Option<u64> {
            let s = std::fs::read_to_string(format!("/proc/{}/{file}", p.pid)).ok()?;
            s.lines().find(|l| l.starts_with(key)).and_then(|l| l.split_whitespace().nth(1)).and_then(|v| v.parse::<u64>().ok())
        };
        p.bytes = field("smaps_rollup", "Pss:").or_else(|| field("status", "VmRSS:")).unwrap_or(0) * 1024;
    }
    out
}

#[cfg(target_os = "linux")]
fn descendants(all: &[Proc], root: u32) -> std::collections::HashSet<u32> {
    let mut set = std::collections::HashSet::from([root]);
    loop {
        let before = set.len();
        for p in all {
            if set.contains(&p.parent) && p.pid != p.parent {
                set.insert(p.pid);
            }
        }
        if set.len() == before {
            return set;
        }
    }
}

#[cfg(target_os = "macos")]
fn list() -> Vec<Proc> {
    let Ok(o) = std::process::Command::new("/bin/ps").args(["-A", "-o", "pid=,ppid=,rss=,comm="]).output() else { return vec![] };
    String::from_utf8_lossy(&o.stdout)
        .lines()
        .filter_map(|l| {
            let mut it = l.split_whitespace();
            let pid = it.next()?.parse().ok()?;
            let parent = it.next()?.parse().ok()?;
            let kb: u64 = it.next()?.parse().ok()?;
            let name = it.collect::<Vec<_>>().join(" ");
            let name = name.rsplit('/').next().unwrap_or("").to_string();
            Some(Proc { pid, parent, name, bytes: kb * 1024 })
        })
        .collect()
}

#[cfg(windows)]
fn list() -> Vec<Proc> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS};
    use windows_sys::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX2};
    use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_VM_READ};
    let mut out = vec![];
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return out;
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snap, &mut e) != 0;
        while ok {
            let len = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
            out.push(Proc { pid: e.th32ProcessID, parent: e.th32ParentProcessID, name: String::from_utf16_lossy(&e.szExeFile[..len]), bytes: 0 });
            ok = Process32NextW(snap, &mut e) != 0;
        }
        CloseHandle(snap);
    }
    // memory only for Linnea's own processes. Windows keeps a parent's id in a process after the parent ends, and
    // the id can come back as Linnea's: a child counts only when it started after its parent did.
    let me = std::process::id();
    let mut born: HashMap<u32, Option<u64>> = HashMap::new();
    let mut started = |pid: u32| -> Option<u64> { *born.entry(pid).or_insert_with(|| unsafe { start_time(pid) }) };
    let mut mine = std::collections::HashSet::from([me]);
    let mut todo = vec![me];
    while let Some(q) = todo.pop() {
        let Some(tq) = started(q) else { continue };
        let kids: Vec<u32> = out.iter().filter(|p| p.parent == q && p.pid != q && p.pid != 0 && !mine.contains(&p.pid)).map(|p| p.pid).collect();
        for k in kids {
            if started(k).map(|tk| tk >= tq).unwrap_or(false) {
                mine.insert(k);
                todo.push(k);
            }
        }
    }
    for p in out.iter_mut().filter(|p| mine.contains(&p.pid)) {
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, 0, p.pid);
            if h.is_null() {
                continue;
            }
            // the private working set (what Task Manager shows) where Windows gives it (Windows 10/11 22H2 and
            // later), else the working set: memory in RAM either way, never the commit charge
            let mut c2: PROCESS_MEMORY_COUNTERS_EX2 = std::mem::zeroed();
            c2.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX2>() as u32;
            if GetProcessMemoryInfo(h, &mut c2 as *mut _ as *mut PROCESS_MEMORY_COUNTERS, c2.cb) != 0 {
                p.bytes = c2.PrivateWorkingSetSize as u64;
            } else {
                let mut c: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
                c.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
                if GetProcessMemoryInfo(h, &mut c, c.cb) != 0 {
                    p.bytes = c.WorkingSetSize as u64;
                }
            }
            CloseHandle(h);
        }
    }
    out
}

/// When a process started (100 ns since 1601), or None when it cannot be asked.
#[cfg(windows)]
unsafe fn start_time(pid: u32) -> Option<u64> {
    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME};
    use windows_sys::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
    if h.is_null() {
        return None;
    }
    let z = || FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
    let (mut c, mut e, mut k, mut u) = (z(), z(), z(), z());
    let ok = GetProcessTimes(h, &mut c, &mut e, &mut k, &mut u) != 0;
    CloseHandle(h);
    ok.then(|| ((c.dwHighDateTime as u64) << 32) | c.dwLowDateTime as u64)
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
fn list() -> Vec<Proc> {
    vec![]
}

#[cfg(test)]
mod tests {
    #[test]
    fn this_process_is_counted() {
        let v = super::usage();
        if cfg!(any(windows, target_os = "linux", target_os = "macos")) {
            assert!(v["total"].as_u64().unwrap_or(0) > 0, "{v}");
            assert_eq!(v["parts"][0]["kind"], "app");
        }
    }
}
