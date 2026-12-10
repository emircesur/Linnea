//! What a page of the local server may ask, and the record of what pages asked.
//!
//! Every page the server serves shares one origin, a film's own code included, so the server cannot tell the
//! app's interface from a film by the request alone. What could hurt is therefore held back for the person at
//! this computer: a file or folder outside Linnea's folders is used only when it was just chosen in the
//! system's file dialog or the person says yes in a system dialog (which a page cannot click), and a video is
//! posted only after a yes. Each such call is written to logs/security.jsonl in Linnea's data folder.
use crate::config::{data_dir, Config};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::Result;
use serde_json::{json, Value};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// The folder last chosen in the folder dialog; settings may use it once (workspace, film folders).
static PICKED_FOLDER: Mutex<Option<String>> = Mutex::new(None);
/// The last files and folders chosen in the dialogs; a page may use them (and what is inside a folder).
static PICKED: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Note what the person chose in a file or folder dialog.
pub fn note_pick(path: &str, folder: bool) {
    if folder {
        if let Ok(mut g) = PICKED_FOLDER.lock() {
            *g = Some(path.to_string());
        }
    }
    if let Ok(mut g) = PICKED.lock() {
        g.retain(|p| p != path);
        g.push(path.to_string());
        let n = g.len();
        if n > 8 {
            g.drain(..n - 8);
        }
    }
}

/// Whether `path` is the folder just chosen in the folder dialog; it counts once.
pub fn take_picked_folder(path: &str) -> bool {
    let Ok(mut g) = PICKED_FOLDER.lock() else { return false };
    if g.as_deref() == Some(path) {
        *g = None;
        return true;
    }
    false
}

fn canon(p: &Path) -> Option<PathBuf> {
    p.canonicalize().ok().or_else(|| p.parent().and_then(|d| d.canonicalize().ok()).map(|d| d.join(p.file_name().unwrap_or_default())))
}

fn was_picked(c: &Path) -> bool {
    let Ok(g) = PICKED.lock() else { return false };
    g.iter().filter_map(|p| Path::new(p).canonicalize().ok()).any(|p| c.starts_with(&p))
}

/// Linnea's own folders: the workspace, its data and library folders, and the film folders in the settings.
fn inside_linnea(cfg: &Config, c: &Path) -> bool {
    let mut roots = vec![cfg.workspace(), data_dir(), library_dir()];
    for r in cfg.get("films.roots").and_then(|x| x.as_array()).cloned().unwrap_or_default() {
        roots.push(PathBuf::from(jsd(&r, "path", "")));
    }
    roots.iter().filter(|r| !r.as_os_str().is_empty()).filter_map(|r| r.canonicalize().ok()).any(|r| c.starts_with(r))
}

/// One question at a time, and none for a while after a no, so a page cannot bury the person in questions.
static ASKING: Mutex<Option<Instant>> = Mutex::new(None);

/// Ask the person at this computer in a system dialog. No answer (no screen, a closed window) is a no.
pub fn confirm(text: &str) -> bool {
    let Ok(mut last_no) = ASKING.lock() else { return false };
    if last_no.map(|t| t.elapsed() < Duration::from_secs(30)).unwrap_or(false) {
        return false;
    }
    let yes = std::panic::catch_unwind(|| {
        rfd::MessageDialog::new()
            .set_title("Linnea")
            .set_description(text)
            .set_buttons(rfd::MessageButtons::YesNo)
            .set_level(rfd::MessageLevel::Warning)
            .show()
            == rfd::MessageDialogResult::Yes
    })
    .unwrap_or(false);
    if !yes {
        *last_no = Some(Instant::now());
    }
    yes
}

/// The arguments that name a file or folder, and whether the tool writes there.
const PATH_ARGS: &[(&str, bool)] = &[("source", false), ("file", false), ("path", false), ("video", false), ("audio", false), ("image", false), ("out", true)];

/// What the guard decided about a call from a page.
pub enum Verdict {
    /// nothing to ask
    Free,
    /// the person said yes to this
    Allowed(String),
    /// the person said no, or could not be asked
    Declined(String),
}

/// Check a call from a page before it runs: posting a video, and files outside Linnea's folders that were
/// not just chosen in a dialog, need a yes in a system dialog.
pub fn check(cfg: &Config, tool: &str, args: &Value) -> Verdict {
    if tool.starts_with("publish_") && tool != "publish_login" {
        let to = match tool {
            "publish_youtube" => "YouTube",
            "publish_tiktok" => "TikTok",
            "publish_instagram" => "Instagram",
            t => t,
        };
        let file = Path::new(jsd(args, "file", "")).file_name().map(|f| f.to_string_lossy().to_string()).unwrap_or_default();
        let title = js(args, "title").or_else(|| js(args, "caption")).unwrap_or("");
        let what = format!("post {file} to {to}{}", if title.is_empty() { String::new() } else { format!(" (\"{}\")", title.chars().take(80).collect::<String>()) });
        let q = format!("Linnea is asked to {what}.\n\nPost it?");
        return if confirm(&q) { Verdict::Allowed(what) } else { Verdict::Declined(what) };
    }
    if matches!(tool, "reveal" | "trash" | "pick_file") {
        return Verdict::Free;
    }
    for (k, write) in PATH_ARGS {
        let Some(s) = js(args, k).filter(|s| !s.is_empty() && !s.contains("://")) else { continue };
        let p = Path::new(s);
        if !p.is_absolute() {
            continue;
        }
        // a path that is not there (and, for a write, whose folder is not there) is the tool's own error
        let there = if *write { p.exists() || p.parent().map(|d| d.is_dir()).unwrap_or(false) } else { p.exists() };
        let Some(c) = canon(p).filter(|_| there) else { continue };
        if inside_linnea(cfg, &c) || was_picked(&c) {
            continue;
        }
        let what = format!("{} {}", if *write { "write to" } else { "read" }, fwd(&c).trim_start_matches("//?/"));
        let q = format!("Linnea is asked to {what} (tool {tool}), outside Linnea's folders.\n\nAllow it?");
        return if confirm(&q) { Verdict::Allowed(what) } else { Verdict::Declined(what) };
    }
    Verdict::Free
}

/// Calls worth keeping in the record even when nothing was asked.
pub fn worth_logging(tool: &str, args: &Value) -> bool {
    tool.starts_with("publish_")
        || matches!(tool, "import" | "trash" | "pick_file" | "reveal" | "setup_tools" | "update" | "design_export" | "matte" | "render" | "hub_render")
        || (tool == "settings" && args.get("set").is_some())
        || PATH_ARGS.iter().any(|(k, _)| js(args, k).map(|s| Path::new(s).is_absolute()).unwrap_or(false))
}

fn log_path() -> PathBuf {
    data_dir().join("logs").join("security.jsonl")
}

/// Add a line to the record: who asked (`caller`), which tool, what happened and about what.
pub fn log(caller: &str, tool: &str, outcome: &str, detail: &str) {
    let p = log_path();
    let _ = std::fs::create_dir_all(p.parent().unwrap());
    // kept small: past 4 MB the record starts again, and the old one is kept once as security.1.jsonl
    if std::fs::metadata(&p).map(|m| m.len() > 4 << 20).unwrap_or(false) {
        let _ = std::fs::rename(&p, p.with_file_name("security.1.jsonl"));
    }
    let line = json!({"t": now_ms(), "caller": caller, "tool": tool, "outcome": outcome, "detail": detail.chars().take(300).collect::<String>()});
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&p) {
        let _ = writeln!(f, "{line}");
    }
}

fn read_log() -> Vec<Value> {
    let mut v = vec![];
    for p in [log_path().with_file_name("security.1.jsonl"), log_path()] {
        if let Ok(s) = std::fs::read_to_string(&p) {
            v.extend(s.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()));
        }
    }
    v
}

fn t_security_log(_c: &Ctx, a: &Value) -> Result<Value> {
    let all = read_log();
    let flagged = |e: &Value| jsd(e, "outcome", "") != "ok" || jsd(e, "caller", "").starts_with("film");
    let only = jb(a, "flagged") == Some(true);
    let limit = a.get("limit").and_then(|x| x.as_u64()).unwrap_or(200) as usize;
    let count = |key: &str| {
        let mut m = serde_json::Map::new();
        for e in &all {
            let k = jsd(e, key, "").to_string();
            let n = m.get(&k).and_then(|x| x.as_u64()).unwrap_or(0);
            m.insert(k, json!(n + 1));
        }
        Value::Object(m)
    };
    let (by_tool, by_caller, by_outcome) = (count("tool"), count("caller"), count("outcome"));
    let entries: Vec<Value> = all.iter().rev().filter(|e| !only || flagged(e)).take(limit).cloned().collect();
    Ok(json!({
        "file": fwd(&log_path()), "total": all.len(), "since": all.first().map(|e| e["t"].clone()),
        "by_outcome": by_outcome, "by_caller": by_caller, "by_tool": by_tool, "entries": entries,
    }))
}

pub const TOOLS: &[Tool] = &[Tool {
    name: "security_log",
    desc: "The record of what the app's pages asked for: posting videos, files outside Linnea's folders, settings changes, imports, exports and renders, with who asked (app or a film page), what happened (ok, failed, blocked, allowed after asking, declined) and when. Newest first, with counts.",
    params: &[("limit", "number", "Entries to return (default 200)"), ("flagged", "boolean", "Only what was blocked, declined, asked about or came from a film page")],
    long: false,
    app_only: false,
    run: t_security_log,
}];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picked_folders_count_once_and_files_inside_them_are_free() {
        let d = std::env::temp_dir().join(format!("linnea-pick-{}", std::process::id()));
        std::fs::create_dir_all(d.join("sub")).unwrap();
        let s = fwd(&d);
        note_pick(&s, true);
        assert!(was_picked(&d.join("sub").canonicalize().unwrap()));
        assert!(take_picked_folder(&s));
        assert!(!take_picked_folder(&s));
        let _ = std::fs::remove_dir_all(&d);
    }
}
