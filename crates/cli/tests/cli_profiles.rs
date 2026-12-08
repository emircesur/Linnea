//! Running Linnea from the terminal (hub_live, hub_frame) leaves no browser
//! profile behind. Before the fix, every run on Windows left a folder of about 0.4 GB in
//! AppData\Local\Linnea\browser. Needs Edge or Chrome; skipped when there is none.
use std::process::Command;

const PAGE: &str = r##"<!doctype html><html><body style="margin:0">
<canvas id="c" width="96" height="96"></canvas>
<script>
const g = document.getElementById("c").getContext("2d");
window.renderOut = t => { g.fillStyle = `hsl(${(t * 36) % 360}, 80%, 50%)`; g.fillRect(0, 0, 96, 96); };
window.renderOut(0);
window.READY = true;
</script></body></html>"##;

/// The test's own folder, removed when the test ends, also on an early return or a failed assertion.
struct TempHome(std::path::PathBuf);
impl Drop for TempHome {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn terminal_runs_leave_no_browser_profiles() {
    let guard = TempHome(std::env::temp_dir().join(format!("linnea-test-cli-{}", std::process::id())));
    let home = guard.0.clone();
    let _ = std::fs::remove_dir_all(&home);
    let film = home.join("film");
    std::fs::create_dir_all(&film).unwrap();
    std::fs::write(film.join("index.html"), PAGE).unwrap();
    // LINNEA_HOME moves the settings and data, not the workspace: point it inside the test folder too, so the
    // run writes nothing (focus.json) into the user's own workspace
    let workspace = home.join("workspace");
    std::fs::create_dir_all(&workspace).unwrap();
    let config = serde_json::json!({ "workspace": workspace });
    std::fs::write(home.join("config.json"), serde_json::to_vec(&config).unwrap()).unwrap();
    let exe = env!("CARGO_BIN_EXE_linnea");
    let film_arg = format!("film={}", film.display());
    let mut ran = 0;
    for args in [vec!["hub_live", film_arg.as_str()], vec!["hub_frame", film_arg.as_str(), "t=1"], vec!["hub_live", film_arg.as_str()]] {
        let out = Command::new(exe).args(&args).env("LINNEA_HOME", &home).output().expect("run linnea");
        let text = String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
        if text.contains("no Edge or Chrome") {
            eprintln!("no Edge or Chrome here: skipped");
            return;
        }
        assert!(out.status.success(), "linnea {} failed: {}", args[0], text.chars().take(400).collect::<String>());
        // checked after every run, before the next one starts: the next run's start-up sweep would otherwise hide a
        // profile this one left behind
        let left: Vec<_> = std::fs::read_dir(home.join("browser")).map(|r| r.flatten().map(|e| e.file_name()).collect()).unwrap_or_default();
        assert!(left.is_empty(), "browser profiles left on disk after `linnea {}`: {left:?}", args[0]);
        ran += 1;
    }
    assert_eq!(ran, 3);
    drop(guard);
}
