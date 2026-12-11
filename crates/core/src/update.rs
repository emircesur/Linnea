//! Updating Linnea from its GitHub releases. `app_update` looks for a newer release (at most every few
//! hours unless asked) and installs it: on Windows the new Linnea-Setup.exe runs silently, waits for this app to
//! close its window, and starts it again (see `instance` for how the two keep out of each other's way), on Linux the archive's install.sh replaces the program, on macOS the disk image opens for the
//! drag to Applications. The user's films, projects and settings are never touched.
use crate::config::{config_dir, data_dir};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{bail, Result};
use serde_json::{json, Value};

const REPO: &str = "emircesur/Linnea";
const EVERY_MS: u64 = 6 * 3600 * 1000;

/// A release tag that is a version: v0.2.0 or 0.2.0, three numbers. Anything else (v0.19, v1, beta) is not
/// installed: a tag that does not match the version inside the program would be installed again and again.
fn tag_version(tag: &str) -> Option<String> {
    let v = tag.trim().trim_start_matches('v');
    let parts: Vec<&str> = v.split('.').collect();
    (parts.len() == 3 && parts.iter().all(|p| !p.is_empty() && p.len() <= 6 && p.chars().all(|c| c.is_ascii_digit()))).then(|| v.to_string())
}

fn tried_path() -> std::path::PathBuf {
    config_dir().join("update-tried.json")
}

/// 0.1.12 > 0.1.3, and a leading v is ignored.
fn newer(a: &str, b: &str) -> bool {
    let parts = |s: &str| s.trim_start_matches('v').split(['.', '-']).map(|p| p.parse::<u64>().unwrap_or(0)).collect::<Vec<_>>();
    let (x, y) = (parts(a), parts(b));
    for i in 0..x.len().max(y.len()) {
        let (p, q) = (x.get(i).copied().unwrap_or(0), y.get(i).copied().unwrap_or(0));
        if p != q {
            return p > q;
        }
    }
    false
}

/// The download for this computer among a release's files.
fn pick_asset(assets: &[Value]) -> Option<Value> {
    let want = |n: &str| -> bool {
        let n = n.to_lowercase();
        if cfg!(windows) {
            n.ends_with(".exe") && n.contains("setup")
        } else if cfg!(target_os = "macos") {
            n.ends_with(".dmg") && n.contains(if cfg!(target_arch = "aarch64") { "arm64" } else { "x64" })
        } else {
            n.ends_with(".tar.gz") && n.contains("linux")
        }
    };
    assets.iter().find(|a| want(jsd(a, "name", ""))).cloned()
}

fn cache_path() -> std::path::PathBuf {
    config_dir().join("update.json")
}

fn check(force: bool) -> Result<Value> {
    let cached = read_json_or(&cache_path(), Value::Null);
    if !force && !cached.is_null() && now_ms().saturating_sub(cached["checked"].as_u64().unwrap_or(0)) < EVERY_MS {
        return Ok(with_state(cached));
    }
    let (status, v) = crate::net::get_json(&format!("https://api.github.com/repos/{REPO}/releases/latest"), &[("User-Agent", "linnea".into()), ("Accept", "application/vnd.github+json".into())], 20)?;
    if status == 404 {
        bail!("no release is published on GitHub yet");
    }
    if status != 200 {
        bail!("GitHub answered {status} while looking for updates");
    }
    let tag = jsd(&v, "tag_name", "").to_string();
    let asset = pick_asset(&ja(&v, "assets"));
    let out = json!({
        "checked": now_ms(), "latest": tag.trim_start_matches('v'), "tag": tag, "page": v["html_url"],
        "notes": jsd(&v, "body", "").chars().take(4000).collect::<String>(), "published": v["published_at"],
        "asset": asset.as_ref().map(|a| json!({"name": a["name"], "url": a["browser_download_url"], "size": a["size"]})),
    });
    let _ = write_json(&cache_path(), &out);
    Ok(with_state(out))
}

fn with_state(mut v: Value) -> Value {
    v["current"] = json!(crate::VERSION);
    let tag = jsd(&v, "tag", "").to_string();
    let Some(latest) = tag_version(&tag) else {
        v["available"] = json!(false);
        if !tag.is_empty() {
            v["note"] = json!(format!("the newest release, {tag}, is not a version number (vX.Y.Z), so it is not installed"));
        }
        return v;
    };
    let mut available = newer(&latest, crate::VERSION);
    // Installed once already and still the same version here: the release holds an older program. Installing it
    // again would only start the same loop, so it waits for the next release (or a click on "Install anyway").
    let tried = read_json_or(&tried_path(), Value::Null);
    if available && jsd(&tried, "tag", "") == tag && jsd(&tried, "from", "") == crate::VERSION {
        available = false;
        v["stuck"] = json!(true);
        v["note"] = json!(format!("{tag} was installed, but this is still Linnea {}: that release carries an older program. Linnea waits for the next release; you can also download it from {}", crate::VERSION, jsd(&v, "page", "GitHub")));
    }
    v["available"] = json!(available);
    v
}

fn install(c: &Ctx, anyway: bool) -> Result<Value> {
    let info = check(true)?;
    let stuck_ok = anyway && info["stuck"] == json!(true);
    if info["available"] != json!(true) && !stuck_ok {
        return Ok(json!({"installed": false, "note": format!("Linnea {} is the newest version", crate::VERSION)}));
    }
    let Some(asset) = info.get("asset").filter(|a| !a.is_null()) else {
        bail!("the release {} has no download for this computer; get it from {}", jsd(&info, "tag", ""), jsd(&info, "page", ""));
    };
    if crate::instance::updating() {
        bail!("an update is already being installed; Linnea starts again by itself when it is done");
    }
    #[cfg(windows)]
    if let Some(why) = not_the_installed_copy() {
        bail!("{why}");
    }
    let name = jsd(asset, "name", "linnea-update");
    // A name of its own for each download: an installer from an earlier try that is still running (or held by an
    // antivirus scan) keeps its file, and the new download would fail to replace it.
    let updates = data_dir().join("updates");
    sweep_downloads(&updates);
    let file = if cfg!(windows) { updates.join(format!("Linnea-Setup-{}-{}.exe", jsd(&info, "latest", "new"), now_ms())) } else { updates.join(name) };
    crate::extra::download(jsd(asset, "url", ""), &file, &c.rep, name)?;
    // remembered, so a release whose program turns out older is not installed again on the next start
    let _ = write_json(&tried_path(), &json!({"tag": info["tag"], "from": crate::VERSION, "at": now_ms()}));
    c.rep.p(1.0, "starting the installer");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // The installer waits for this app to be gone, replaces the program files and starts it again. It runs
        // detached, in its own process group and outside any job this app was started in, so it outlives the app.
        let pid = std::process::id();
        let spawn = |flags: u32| std::process::Command::new(&file).args(["--silent", "--update", &format!("--wait={pid}")]).creation_flags(flags).spawn();
        const DETACHED: u32 = 0x0000_0008;
        const NEW_GROUP: u32 = 0x0000_0200;
        const BREAKAWAY: u32 = 0x0100_0000;
        spawn(DETACHED | NEW_GROUP | BREAKAWAY).or_else(|_| spawn(DETACHED | NEW_GROUP))?;
        // The app steps aside once the window has had the answer: it closes its window the way the person would,
        // so the web view shuts down and lets go of its files and profile, and the process ends. Ending the
        // process from here at once (as before) left the web view's processes running, holding files the new
        // Linnea needed. If the window does not close within a few seconds, the process ends anyway.
        std::thread::spawn(|| {
            std::thread::sleep(std::time::Duration::from_millis(1500));
            if crate::instance::ask_window(crate::instance::WindowAsk::Close) {
                std::thread::sleep(std::time::Duration::from_secs(8));
            }
            std::process::exit(0);
        });
        return Ok(json!({"installed": true, "restarting": true, "version": info["latest"]}));
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(&file).spawn()?;
        return Ok(json!({"installed": false, "opened": fwd(&file), "version": info["latest"], "note": "drag Linnea to Applications in the window that opened, then start it again"}));
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let dir = data_dir().join("updates").join(format!("linnea-{}", jsd(&info, "latest", "new")));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir)?;
        let o = std::process::Command::new("tar").arg("-xzf").arg(&file).arg("-C").arg(&dir).output()?;
        if !o.status.success() {
            bail!("unpacking {name}: {}", String::from_utf8_lossy(&o.stderr));
        }
        let script = std::fs::read_dir(&dir)?.flatten().map(|e| e.path().join("install.sh")).find(|p| p.is_file());
        let Some(script) = script else { bail!("{name} has no install.sh") };
        let o = std::process::Command::new("bash").arg(&script).stdin(std::process::Stdio::null()).output()?;
        if !o.status.success() {
            bail!("install.sh: {}", String::from_utf8_lossy(&o.stderr));
        }
        Ok(json!({"installed": true, "restart": true, "version": info["latest"], "note": "close Linnea and start it again to use the new version"}))
    }
}

/// Installers left by earlier updates (and half downloads), unless one is still running.
fn sweep_downloads(dir: &std::path::Path) {
    let Ok(rd) = std::fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let n = e.file_name().to_string_lossy().to_lowercase();
        if n.starts_with("linnea-setup") && (n.ends_with(".exe") || n.ends_with(".part")) {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

/// The installer always installs into %LOCALAPPDATA%\Programs\Linnea. A Linnea started from somewhere else (a
/// build folder, a copy) would stay as it is after the update, and offer the same update again and again.
#[cfg(windows)]
fn not_the_installed_copy() -> Option<String> {
    let dir = dirs::data_local_dir()?.join("Programs").join("Linnea");
    let here = std::env::current_exe().ok()?;
    let norm = |p: &std::path::Path| std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf()).to_string_lossy().to_lowercase();
    // the window (linnea-app.exe) or the browser interface (linnea.exe serve), both from the installed bin folder
    if ["linnea-app.exe", "linnea.exe"].iter().any(|n| norm(&here) == norm(&dir.join("bin").join(n))) {
        return None;
    }
    Some(format!(
        "this Linnea runs from {}, but updates install Linnea into {}: the copy you opened would stay as it is. Start Linnea from the Start menu, or download Linnea-Setup.exe from GitHub and run it",
        here.display(),
        dir.display()
    ))
}

fn t_check(_c: &Ctx, a: &Value) -> Result<Value> {
    check(jb(a, "force") == Some(true))
}
fn t_install(c: &Ctx, a: &Value) -> Result<Value> {
    install(c, jb(a, "anyway") == Some(true))
}

pub const TOOLS: &[Tool] = &[
    Tool { name: "app_update", desc: "Whether a newer Linnea is on GitHub: the newest version, whether it is newer than this one, and its notes. force=true asks GitHub now instead of using the answer of the last few hours.", params: &[("force", "boolean", "Ask GitHub now")], long: false, app_only: true, run: t_check },
    Tool { name: "app_update_install", desc: "Download the newest Linnea from GitHub and install it (Windows starts the app again by itself; on macOS the disk image opens). A release already installed once without changing the version is skipped unless anyway=true.", params: &[("anyway", "boolean", "Install even a release that did not change the version last time")], long: true, app_only: true, run: t_install },
];

#[cfg(test)]
mod tests {
    #[test]
    fn versions_compare() {
        assert!(super::newer("0.1.10", "0.1.9"));
        assert!(super::newer("v0.2.0", "0.1.3"));
        assert!(!super::newer("0.1.3", "0.1.3"));
        assert!(!super::newer("0.1.2", "0.1.3"));
    }

    #[test]
    fn only_version_tags() {
        assert_eq!(super::tag_version("v0.2.0").as_deref(), Some("0.2.0"));
        assert_eq!(super::tag_version("0.1.10").as_deref(), Some("0.1.10"));
        // the tag that started the loop: 0.19 reads as newer than 0.1.8 but held 0.1.8
        assert_eq!(super::tag_version("v0.19"), None);
        assert_eq!(super::tag_version("v1"), None);
        assert_eq!(super::tag_version("v0.2.0-beta"), None);
    }
}
