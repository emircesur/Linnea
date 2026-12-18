//! Films written in C++. The film is `film.cpp` with Linnea's one-header kit (`linnea.hpp`): the same canvas
//! calls as a film written in JavaScript, every element through `g.el(...)`. Linnea compiles it with the C++
//! compiler on the computer (g++, clang++, MSVC or zig), runs it once over the whole film, and keeps what each
//! frame drew in `scene.json`. The page (`linnea-cpp.js`) draws that back through KE, so the preview, the hand
//! edits (move, resize, retime, re-type, recolour), notes, frames, checks and renders all work as they do for a
//! film written in JavaScript. A build is redone whenever a source file or the film's size, frame rate or length
//! changes; the last result is in `cpp-build.json` next to the page, and the preview shows a failed build on top
//! of the last good frames.
//!
//! A film written in JavaScript runs in a browser page; a film written in C++ runs as a program on this
//! computer. So Linnea builds only the C++ films made here (hub_new_film code=cpp records them in its data
//! folder, never in the film folder), and a film folder that came from elsewhere is built only after the person
//! says yes (`hub_cpp_build allow=true`: a system dialog, or the person's own terminal).
use crate::config::{data_dir, find_tool, Config};
use crate::film::{self, Film};
use crate::proc;
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

/// The C++ source files a film may have (compiled: the first three).
pub const SOURCES: &[&str] = &["cpp", "cc", "cxx", "hpp", "hh", "h"];
const UNITS: &[&str] = &["cpp", "cc", "cxx"];
/// Linnea's own files in a C++ film, replaced on every update.
pub const KIT: &[&str] = &["linnea.hpp", "linnea-cpp.js"];
/// The longest a film's program may run to draw every frame.
const RUN_LIMIT: Duration = Duration::from_secs(300);

fn ext(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

/// A film written in C++: its project says so, or it has film.cpp and the page that plays it.
pub fn is_cpp(f: &Film) -> bool {
    let m = film::meta(f);
    js(&m, "code") == Some("cpp") || (f.dir.join("film.cpp").is_file() && f.dir.join("linnea-cpp.js").is_file())
}

fn template() -> PathBuf {
    library_dir().join("cpp-template")
}

/// The film's C++ files: the folder itself and src/, include/ below it.
fn sources(dir: &Path) -> Vec<PathBuf> {
    let mut out = vec![];
    for d in [dir.to_path_buf(), dir.join("src"), dir.join("include")] {
        let Ok(rd) = std::fs::read_dir(&d) else { continue };
        let mut es: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.is_file() && SOURCES.contains(&ext(p).as_str())).collect();
        es.sort();
        out.extend(es);
    }
    out
}

fn mtime(p: &Path) -> u64 {
    std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// The compiler: settings (cpp.compiler, a name or a full path, and cpp.flags), $CXX, then the usual ones on PATH.
/// Returns the program, the words before the file names (zig's `c++`), and whether it speaks MSVC's language.
pub fn compiler(cfg: &Config) -> Option<(PathBuf, Vec<String>, bool)> {
    let mut want: Vec<String> = vec![];
    let set = cfg.str("cpp.compiler");
    if !set.trim().is_empty() {
        want.push(set.trim().to_string());
    }
    if let Ok(cxx) = std::env::var("CXX") {
        if !cxx.trim().is_empty() {
            want.push(cxx.trim().to_string());
        }
    }
    let usual: &[&str] = if cfg!(windows) { &["g++", "clang++", "cl", "zig c++"] } else { &["c++", "g++", "clang++", "zig c++"] };
    want.extend(usual.iter().map(|s| s.to_string()));
    for w in want {
        // a full path (which may have spaces in it) or a name, maybe with words after it ("zig c++")
        let (prog, rest): (String, Vec<String>) = if Path::new(&w).is_file() {
            (w.clone(), vec![])
        } else {
            let mut it = w.split_whitespace().map(|s| s.to_string());
            (it.next().unwrap_or_default(), it.collect())
        };
        let found = if Path::new(&prog).is_file() { Some(PathBuf::from(&prog)) } else { find_tool(cfg, &prog) };
        if let Some(p) = found {
            let stem = p.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
            return Some((p, rest, stem == "cl" || stem == "clang-cl"));
        }
    }
    None
}

const NO_COMPILER: &str = "no C++ compiler was found. Install one and Linnea finds it on PATH: on Windows MSYS2's g++ (winget install MSYS2.MSYS2, then pacman -S mingw-w64-ucrt-x86_64-gcc) or LLVM's clang++ (winget install LLVM.LLVM); on macOS `xcode-select --install`; on Linux g++ or clang++ from the package manager. Or set cpp.compiler in Linnea's settings to its full path (zig works too: \"zig c++\").";

// ---------- which C++ films may be built ----------

fn trust_file() -> PathBuf {
    data_dir().join("cpp-films.json")
}

fn key(dir: &Path) -> String {
    fwd(&dir.canonicalize().unwrap_or_else(|_| dir.to_path_buf()))
}

/// The film was made on this computer (or the person allowed it): its program may be built and run.
pub fn trusted(dir: &Path) -> bool {
    let k = key(dir);
    ja(&read_json_or(&trust_file(), json!({})), "films").iter().any(|x| x.as_str() == Some(k.as_str()))
}

/// Remember that this film's program may be built and run.
pub fn trust(dir: &Path) -> Result<()> {
    let p = trust_file();
    let mut v = read_json_or(&p, json!({}));
    let k = key(dir);
    let mut list: Vec<Value> = ja(&v, "films").to_vec();
    if !list.iter().any(|x| x.as_str() == Some(k.as_str())) {
        list.push(json!(k));
    }
    v["films"] = json!(list);
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d)?;
    }
    write_json(&p, &v)
}

fn build_lock() -> &'static Mutex<()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(()))
}

/// Put the newest kit into the film (the header and the page's player), and the editing engine the page loads.
pub fn refresh_kit(dir: &Path) -> Result<()> {
    for f in KIT {
        crate::layers::copy_if_changed(&template().join(f), &dir.join(f))?;
    }
    crate::layers::copy_if_changed(&library_dir().join("film-hooks").join("linnea2d.js"), &dir.join("linnea2d.js"))?;
    Ok(())
}

/// What a build depends on: the newest source, the film's size, frame rate and length.
fn wanted(cfg: &Config, f: &Film) -> (u64, Vec<String>) {
    let info = film::info(cfg, f);
    let newest = sources(&f.dir).iter().map(|p| mtime(p)).max().unwrap_or(0);
    let args = vec![
        "--w".into(), format!("{}", jfd(&info, "width", 1080.0)),
        "--h".into(), format!("{}", jfd(&info, "height", 1920.0)),
        "--fps".into(), format!("{}", jfd(&info, "fps", 30.0)),
        "--dur".into(), format!("{}", jfd(&info, "dur", 10.0)),
    ];
    (newest, args)
}

fn stamp_path(f: &Film) -> PathBuf {
    f.dir.join(".videohub").join("cpp").join("stamp.json")
}

/// The film's scene is older than its code (or was made at another size, frame rate or length).
pub fn stale(cfg: &Config, f: &Film) -> bool {
    let (newest, args) = wanted(cfg, f);
    let st = read_json_or(&stamp_path(f), json!({}));
    (!f.dir.join("scene.json").is_file() && jb(&st, "ok") != Some(false))
        || st["src"].as_u64() != Some(newest)
        || st["args"] != json!(args)
        || jb(&st, "trusted").unwrap_or(true) != trusted(&f.dir)
}

/// The last build, as the page sees it.
pub fn last_build(f: &Film) -> Value {
    read_json_or(&f.dir.join("cpp-build.json"), Value::Null)
}

/// Build the film if its code changed since the last build (or always, with `force`). Returns the build's
/// result ({ok, error, compiler, ms, frames, elements, ...}); Err only when nothing could be tried at all.
pub fn ensure(cfg: &Config, f: &Film, force: bool) -> Result<Value> {
    if !is_cpp(f) {
        bail!("{} is not a film written in C++ (no film.cpp)", f.id);
    }
    let _g = build_lock().lock().unwrap_or_else(|e| e.into_inner());
    refresh_kit(&f.dir)?;
    if !force && !stale(cfg, f) {
        let mut b = last_build(f);
        if b.is_object() {
            b["fresh"] = json!(true);
        }
        return Ok(b);
    }
    let (newest, args) = wanted(cfg, f);
    let ok_to_run = trusted(&f.dir);
    let res = if ok_to_run {
        build(cfg, f, &args)
    } else {
        Ok(json!({"ok": false, "untrusted": true, "error": format!("film.cpp was not built: this C++ film was not made on this computer, and building it runs its code as a program here. If you trust it, allow it once: `linnea hub_cpp_build film={} allow=true` in a terminal, or ask your agent to call hub_cpp_build allow=true (Linnea then asks you in a dialog).", f.id)}))
    };
    let out = match res {
        Ok(v) => v,
        Err(e) => json!({"ok": false, "error": e.to_string()}),
    };
    let mut out = out;
    out["at"] = json!(now_ms());
    let _ = write_json(&stamp_path(f), &json!({"src": newest, "args": args, "ok": out["ok"], "trusted": ok_to_run}));
    // the page reads it: the error goes on top of the frames, and the preview reloads because it changed
    let _ = write_json(&f.dir.join("cpp-build.json"), &out);
    Ok(out)
}

/// Start a build in the background when the code changed (the app's preview asks every second); never waits.
pub fn poke(cfg: &Config, f: &Film) {
    if !is_cpp(f) || !stale(cfg, f) {
        return;
    }
    let (cfg, f) = (cfg.clone(), Film { id: f.id.clone(), dir: f.dir.clone() });
    if build_lock().try_lock().is_err() {
        return; // one is running; the next look starts the next
    }
    std::thread::spawn(move || {
        let _ = ensure(&cfg, &f, false);
    });
}

/// Compile the film and run it over every frame. Ok({ok: false, error}) for the film's own errors.
fn build(cfg: &Config, f: &Film, args: &[String]) -> Result<Value> {
    let started = Instant::now();
    let Some((cc, pre, msvc)) = compiler(cfg) else {
        return Ok(json!({"ok": false, "error": NO_COMPILER, "no_compiler": true}));
    };
    let units: Vec<PathBuf> = sources(&f.dir).into_iter().filter(|p| UNITS.contains(&ext(p).as_str())).collect();
    if units.is_empty() {
        return Ok(json!({"ok": false, "error": "no film.cpp in the film folder"}));
    }
    let out_dir = f.dir.join(".videohub").join("cpp");
    std::fs::create_dir_all(&out_dir)?;
    let exe = out_dir.join(if cfg!(windows) { "film.exe" } else { "film" });
    let _ = std::fs::remove_file(&exe);
    let mut c = proc::cmd_low(&cc);
    c.args(&pre).current_dir(&f.dir);
    let extra: Vec<String> = match cfg.get("cpp.flags") {
        Some(Value::Array(a)) => a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect(),
        Some(Value::String(s)) => s.split_whitespace().map(|s| s.to_string()).collect(),
        _ => vec![],
    };
    if msvc {
        c.args(["/nologo", "/std:c++20", "/O2", "/EHsc", "/utf-8", "/W1"]);
        c.arg(format!("/I{}", f.dir.display())).arg(format!("/I{}", f.dir.join("include").display()));
        c.args(&extra);
        c.args(&units);
        c.arg(format!("/Fe{}", exe.display())).arg(format!("/Fo{}\\", out_dir.display()));
    } else {
        c.args(["-std=c++20", "-O1"]);
        c.arg("-I").arg(&f.dir).arg("-I").arg(f.dir.join("include"));
        c.args(&extra);
        c.args(&units);
        c.arg("-o").arg(&exe);
    }
    let name = cc.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let compiled = proc::run(&mut c)?;
    let compile_ms = started.elapsed().as_millis() as u64;
    if !compiled.ok || !exe.is_file() {
        let text = format!("{}\n{}", compiled.stdout, compiled.stderr);
        return Ok(json!({"ok": false, "stage": "compile", "compiler": name, "error": errors_of(&text, &f.dir), "ms": compile_ms}));
    }
    // run it: every frame, into a file of its own, then in place of the old scene in one step
    let tmp = out_dir.join("scene.tmp.json");
    let _ = std::fs::remove_file(&tmp);
    let mut r = proc::cmd_low(&exe);
    r.args(args).arg("--out").arg(&tmp).current_dir(&f.dir).stdout(Stdio::null()).stderr(Stdio::piped());
    // a MinGW program finds its runtime next to the compiler
    if let Some(bin) = cc.parent() {
        let path = std::env::var_os("PATH").unwrap_or_default();
        let mut parts = vec![bin.to_path_buf()];
        parts.extend(std::env::split_paths(&path));
        if let Ok(p) = std::env::join_paths(parts) {
            r.env("PATH", p);
        }
    }
    let mut child = r.spawn().map_err(|e| anyhow!("cannot start the film's program: {e}"))?;
    let mut err = child.stderr.take();
    let reader = std::thread::spawn(move || {
        let mut s = String::new();
        if let Some(e) = err.as_mut() {
            use std::io::Read;
            let _ = e.take(256 * 1024).read_to_string(&mut s);
        }
        s
    });
    let run_start = Instant::now();
    let status = loop {
        if let Some(s) = child.try_wait()? {
            break Some(s);
        }
        if run_start.elapsed() > RUN_LIMIT {
            let _ = child.kill();
            let _ = child.wait();
            break None;
        }
        std::thread::sleep(Duration::from_millis(30));
    };
    let stderr = reader.join().unwrap_or_default();
    let run_ms = run_start.elapsed().as_millis() as u64;
    let Some(status) = status else {
        return Ok(json!({"ok": false, "stage": "run", "compiler": name, "error": format!("the film's program ran longer than {} s and was stopped: draw each frame without long loops (a frame is a pure function of t)", RUN_LIMIT.as_secs())}));
    };
    if !status.success() || !tmp.is_file() {
        let why = if stderr.trim().is_empty() { format!("the film's program stopped ({status}) before it drew every frame") } else { proc::err_tail(&stderr, 12) };
        return Ok(json!({"ok": false, "stage": "run", "compiler": name, "error": why}));
    }
    let scene = read_json(&tmp).map_err(|e| anyhow!("the film's program wrote a scene Linnea cannot read: {e}"))?;
    if js(&scene, "linnea") != Some("cpp-scene/1") {
        let _ = std::fs::remove_file(&tmp);
        return Ok(json!({"ok": false, "stage": "run", "compiler": name, "error": "the program did not write a Linnea scene: end film.cpp with LINNEA_FILM(setup, renderOut) and include linnea.hpp"}));
    }
    let bytes = std::fs::metadata(&tmp).map(|m| m.len()).unwrap_or(0);
    rename_retry(&tmp, f.dir.join("scene.json"))?;
    let frames = ja(&scene, "frames").len();
    let elements: Vec<String> = scene["els"].as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default();
    let warnings = errors_of(&compiled.stderr, &f.dir);
    let mut out = json!({
        "ok": true, "compiler": name, "ms": compile_ms + run_ms, "compile_ms": compile_ms, "run_ms": run_ms,
        "frames": frames, "elements": elements.len(), "blocks": ja(&scene, "blocks").len(), "bytes": bytes,
    });
    if !warnings.trim().is_empty() {
        out["warnings"] = json!(warnings);
    }
    if elements.is_empty() {
        out["note"] = json!("nothing is drawn through g.el(): the person can select nothing in Linnea. Put every visible thing in its own g.el(id, {.label = ...}, draw)");
    }
    Ok(out)
}

/// The compiler's words, shorter: paths inside the film written from the film folder, the first errors first.
fn errors_of(text: &str, dir: &Path) -> String {
    let d = dir.display().to_string();
    let lines: Vec<String> = text.lines().filter(|l| !l.trim().is_empty()).map(|l| l.replace(&d, ".").replace("./", "")).collect();
    let mut keep: Vec<String> = vec![];
    // errors first (with the lines around them), then the rest, at most 40 lines
    for (i, l) in lines.iter().enumerate() {
        if l.contains("error") {
            for near in &lines[i.saturating_sub(1)..(i + 3).min(lines.len())] {
                if !keep.contains(near) {
                    keep.push(near.clone());
                }
            }
        }
        if keep.len() >= 40 {
            break;
        }
    }
    if keep.is_empty() {
        keep = lines.into_iter().take(40).collect();
    }
    let s = keep.join("\n");
    if s.chars().count() > 6000 { s.chars().take(6000).collect() } else { s }
}

/// Copy the C++ starter into a new film folder (index.html, film.cpp, the kit), filled in.
pub fn write_template(dir: &Path, title: &str, w: u32, h: u32, fps: f64, dur: f64) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    let one_line: String = title.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let html_title = one_line.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    // in a "..." string literal, and in a // comment (where a trailing backslash would swallow the next line)
    let cpp_title = one_line.replace('\\', "\\\\").replace('"', "\\\"");
    for (file, t) in [("index.html", &html_title), ("film.cpp", &cpp_title)] {
        let s = std::fs::read_to_string(template().join(file))?
            .replace("__W__", &w.to_string())
            .replace("__H__", &h.to_string())
            .replace("__DUR__", &format!("{dur}"))
            .replace("__FPS__", &format!("{fps}"))
            .replace("__TITLE__", t);
        std::fs::write(dir.join(file), s)?;
    }
    refresh_kit(dir)
}

// ---------- tools ----------

fn t_build(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film::open(&c.cfg, jsd(a, "film", ""))?;
    if !is_cpp(&f) {
        bail!("{} is written in JavaScript (film.js); hub_cpp_build is for films made with hub_new_film code=cpp", f.id);
    }
    if jb(a, "allow") == Some(true) && !trusted(&f.dir) {
        // the person at this computer decides: their own terminal or the app's settings, else a system dialog
        let yes = c.trusted
            || crate::security::confirm(&format!(
                "The film \"{}\" is written in C++ and was not made on this computer.\n\nBuilding it runs its code as a program here, with your rights ({}).\n\nBuild and run it?",
                f.id,
                f.dir.display()
            ));
        crate::security::log(&c.origin, "hub_cpp_build", if yes { "allowed after asking" } else { "declined" }, &fwd(&f.dir));
        if !yes {
            bail!("not allowed: the person said no (or could not be asked), so film.cpp is not built");
        }
        trust(&f.dir)?;
    }
    let force = jb(a, "force").unwrap_or(true);
    let b = ensure(&c.cfg, &f, force)?;
    let next = if jb(&b, "ok") == Some(true) {
        "built: hub_live shows it to the person and checks it; hub_frame to look at your own frames"
    } else if jb(&b, "untrusted") == Some(true) {
        "this film came from elsewhere: only when the person wants it built, call hub_cpp_build allow=true (they are asked in a dialog)"
    } else if jb(&b, "no_compiler") == Some(true) {
        "install a C++ compiler (see error), then call hub_cpp_build again"
    } else {
        "fix film.cpp where `error` points, then call hub_cpp_build again (or hub_live, which builds first)"
    };
    Ok(json!({"film": f.id, "build": b, "next": next}))
}

fn t_compiler(c: &Ctx, _a: &Value) -> Result<Value> {
    Ok(match compiler(&c.cfg) {
        Some((p, pre, msvc)) => json!({"found": true, "compiler": fwd(&p), "words": pre, "msvc": msvc, "standard": "C++20"}),
        None => json!({"found": false, "fix": NO_COMPILER}),
    })
}

pub const TOOLS: &[Tool] = &[
    Tool {
        name: "hub_cpp_build",
        desc: "Build a film written in C++ now (hub_new_film code=cpp): compiles film.cpp with linnea.hpp and runs it over every frame, so the preview, hub_frame and renders show the new code. hub_live and hub_frame build by themselves when film.cpp changed; call this to see the compiler's errors on their own. A C++ film is a program: only films made on this computer are built; one that came from elsewhere needs allow=true and the person's yes. Returns {ok, error (the compiler's words, from the film folder), frames, elements, ms}.",
        params: &[("film!", "string", "Film id, title or folder (see hub_films)"), ("force", "boolean", "Build even when nothing changed (default true)"), ("allow", "boolean", "A C++ film that was not made on this computer: ask the person to allow building and running it")],
        long: false,
        app_only: false,
        run: t_build,
    },
    Tool {
        name: "cpp_compiler",
        desc: "The C++ compiler Linnea builds C++ films with (settings cpp.compiler, $CXX, then g++, clang++, MSVC cl or zig c++ on PATH), or how to install one.",
        params: &[],
        long: false,
        app_only: false,
        run: t_compiler,
    },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compiler_errors_come_first_and_from_the_film_folder() {
        let dir = Path::new("/films/x");
        let text = "In file included from /films/x/film.cpp:1:\n/films/x/film.cpp:12:5: error: 'foo' was not declared\n   12 |     foo();\n      |     ^~~\nnote: something";
        let e = errors_of(text, dir);
        assert!(e.starts_with("In file included from film.cpp:1:"), "{e}");
        assert!(e.contains("film.cpp:12:5: error"));
        assert!(!e.contains("/films/x"));
    }
}
