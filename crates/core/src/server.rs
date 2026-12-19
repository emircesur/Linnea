//! The local server behind the window: the UI's files, the tools over HTTP, and media with range
//! requests. It listens on 127.0.0.1 only and refuses foreign Hosts and cross-site writes, because
//! its tools can run ffmpeg on this machine.
//!
//! Film pages (`/live/`, `/overlay/`) run code that Linnea did not write: a film's own film.js, written by an
//! agent or copied from someone else. They are served by a second listener on another port, so they have an
//! origin of their own: nothing there answers `/api/`, and this listener refuses requests that come from a
//! film page. The app talks to a film page through postMessage (film_bridge.js, put first in every page).
use crate::config::{self, Config};
use crate::project::{self, Project};
use crate::tools;
use crate::util::*;
use serde_json::{json, Value};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use tiny_http::{Header, Method, Request, Response, StatusCode};

fn h(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap()
}

fn mime(p: &Path) -> &'static str {
    match p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        _ => "application/octet-stream",
    }
}

pub fn ui_dir() -> Option<PathBuf> {
    find_resource("LINNEA_UI", "ui/dist", "index.html").or_else(|| find_resource("LINNEA_UI", "ui", "index.html"))
}

fn json_resp(req: Request, status: u16, v: &Value) {
    let body = v.to_string();
    let _ = req.respond(Response::from_string(body).with_status_code(status).with_header(h("Content-Type", "application/json; charset=utf-8")).with_header(h("Cache-Control", "no-store")));
}

fn query(url: &str, key: &str) -> Option<String> {
    let q = url.split_once('?')?.1;
    for part in q.split('&') {
        if let Some((k, v)) = part.split_once('=') {
            if k == key {
                return Some(pct_decode(v));
            }
        }
    }
    None
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'%' if i + 3 <= b.len() => {
                let hex = std::str::from_utf8(&b[i + 1..i + 3]).unwrap_or("");
                match u8::from_str_radix(hex, 16) {
                    Ok(v) => {
                        out.push(v);
                        i += 3;
                    }
                    _ => {
                        out.push(b'%');
                        i += 1;
                    }
                }
            }
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            c => {
                out.push(c);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

/// A path that stays inside its folder: plain names only (no `..`, no root, no drive, no stream).
fn inside(rel: &str) -> bool {
    !rel.starts_with(['/', '\\']) && rel.split(['/', '\\']).all(|x| x != ".." && !x.contains(':'))
}

/// Only files Linnea owns or a project's own source may be served.
fn allowed(cfg: &Config, p: &Path) -> bool {
    let Ok(c) = p.canonicalize() else { return false };
    // the settings (keys and sign-in tokens) are never served, also where the settings folder is the data folder (macOS)
    if config::config_dir().canonicalize().map(|d| c.parent() == Some(d.as_path())).unwrap_or(false) {
        return false;
    }
    let roots = [cfg.workspace(), library_dir(), config::data_dir()];
    if roots.iter().filter_map(|r| r.canonicalize().ok()).any(|r| c.starts_with(r)) {
        return true;
    }
    Project::list(cfg).iter().any(|s| {
        Project::open(cfg, jsd(s, "id", "")).ok().and_then(|pr| pr.source().ok()).and_then(|sp| sp.canonicalize().ok()).map(|sp| sp == c).unwrap_or(false)
    })
}

fn serve_file(req: Request, path: &Path, cache: bool) {
    serve_file_with(req, path, cache, vec![])
}

fn serve_file_with(req: Request, path: &Path, cache: bool, extra: Vec<Header>) {
    let Ok(mut f) = std::fs::File::open(path) else {
        let _ = req.respond(Response::from_string("not found").with_status_code(404));
        return;
    };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let range = req.headers().iter().find(|x| x.field.equiv("Range")).map(|x| x.value.as_str().to_string());
    let ct = h("Content-Type", mime(path));
    let cc = h("Cache-Control", if cache { "max-age=3600" } else { "no-cache" });
    if let Some(r) = range.as_deref().and_then(|r| r.strip_prefix("bytes=")) {
        let (a, b) = r.split_once('-').unwrap_or((r, ""));
        let start: u64 = a.parse().unwrap_or(0).min(len.saturating_sub(1));
        let end: u64 = b.parse().unwrap_or(len.saturating_sub(1)).min(len.saturating_sub(1)).min(start + 8 * 1024 * 1024 - 1);
        let n = end + 1 - start;
        let _ = f.seek(SeekFrom::Start(start));
        let mut hs = vec![ct, cc, h("Accept-Ranges", "bytes"), h("Content-Range", &format!("bytes {start}-{end}/{len}"))];
        hs.extend(extra);
        let _ = req.respond(Response::new(StatusCode(206), hs, f.take(n), Some(n as usize), None));
    } else {
        let mut hs = vec![ct, cc, h("Accept-Ranges", "bytes")];
        hs.extend(extra);
        let _ = req.respond(Response::new(StatusCode(200), hs, f, Some(len as usize), None));
    }
}

static RUNNING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static FILM_PORT: std::sync::atomic::AtomicU16 = std::sync::atomic::AtomicU16::new(0);
/// Whether this process serves the interface (and, on their own port, the film pages the renderer loads).
pub fn running() -> bool {
    RUNNING.load(std::sync::atomic::Ordering::Relaxed)
}
/// The port of the film pages' own listener in this process (0: no server here).
pub fn film_port() -> u16 {
    FILM_PORT.load(std::sync::atomic::Ordering::Relaxed)
}

/// A secret made fresh at every start. The app's settings screen sends it (header `X-Linnea-Key`) with the settings
/// that run programs, hold keys or point at servers; nothing else gets it, so no other page or agent can change them.
/// It comes from the system's random source (std's hasher keys).
pub fn settings_key() -> &'static str {
    static KEY: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    KEY.get_or_init(|| {
        use std::hash::{BuildHasher, Hasher};
        let s = std::collections::hash_map::RandomState::new();
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
        (0..4u64)
            .map(|i| {
                let mut x = s.build_hasher();
                x.write_u64(i);
                x.write_u128(t);
                x.write_u32(std::process::id());
                format!("{:016x}", x.finish())
            })
            .collect()
    })
}

fn same_secret(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn header(req: &Request, name: &'static str) -> Option<String> {
    req.headers().iter().find(|x| x.field.equiv(name)).map(|x| x.value.as_str().to_string())
}

/// The Host a page of this machine uses for `port`.
fn our_host(v: &str, port: u16) -> bool {
    v == format!("127.0.0.1:{port}") || v == format!("localhost:{port}")
}

fn forbidden(req: Request) {
    let _ = req.respond(Response::from_string("forbidden").with_status_code(403));
}

/// Whether a request may reach the interface and its tools: our own Host (no DNS rebinding), and from the app's
/// own pages only. Another site (`cross-site`) and a film page (`same-site`: the same host on the film port) are
/// refused, whatever the method, and so is any other Origin.
fn ui_request_ok(req: &Request, port: u16) -> bool {
    let host_ok = header(req, "Host").map(|v| our_host(&v, port)).unwrap_or(false);
    let site_ok = header(req, "Sec-Fetch-Site").map(|s| s == "same-origin" || s == "none").unwrap_or(true);
    let origin_ok = header(req, "Origin").map(|o| o == format!("http://127.0.0.1:{port}") || o == format!("http://localhost:{port}")).unwrap_or(true);
    host_ok && site_ok && origin_ok
}

fn esc_html(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&#39;")
}

/// The settings a page of the app may change, on top of the locked ones (config::LOCKED) that need this launch's
/// key: tool paths only from the Settings screen (with the key), the settings file or the linnea command; a new
/// workspace or film folder must be the one just chosen in the system's folder dialog; a new address for the model
/// server drops that server's key.
fn page_settings(cfg: &Config, mut args: Value, trusted: bool) -> Result<Value, String> {
    // `{"llm.base_url": x}` and `{"llm": {"base_url": x}}` are the same change: check the nested form
    if let Some(set) = args.get("set").filter(|s| s.is_object()).map(config::expand_dotted) {
        args["set"] = set;
    }
    let Some(set) = args.get_mut("set").and_then(|s| s.as_object_mut()) else { return Ok(args) };
    if !trusted && set.keys().any(|k| k == "tools" || k.starts_with("tools.")) {
        return Err("tool paths are set in the settings file or with the linnea command, not from a page".into());
    }
    if let Some(w) = set.get("workspace") {
        let ok = w.as_str().map(|w| w == cfg.str("workspace") || crate::security::take_picked_folder(w)).unwrap_or(false);
        if !ok {
            return Err("choose the workspace with the Change button".into());
        }
    }
    if let Some(films) = set.get("films") {
        let old: Vec<String> = cfg.get("films.roots").and_then(|x| x.as_array()).map(|a| a.iter().map(|r| jsd(r, "path", "").to_string()).collect()).unwrap_or_default();
        let roots = films.get("roots").and_then(|r| r.as_array()).cloned().unwrap_or_default();
        for r in &roots {
            let p = jsd(r, "path", "");
            if !old.iter().any(|o| o == p) && !crate::security::take_picked_folder(p) {
                return Err("add a film folder with its button".into());
            }
        }
    }
    if let Some(llm) = set.get_mut("llm").and_then(|l| l.as_object_mut()) {
        let moved = llm.get("base_url").map(|b| b.as_str() != Some(cfg.str("llm.base_url").as_str())).unwrap_or(false);
        if moved && !llm.contains_key("api_key") {
            llm.insert("api_key".into(), Value::Null);
        }
    }
    Ok(args)
}

/// Who asked, from the page the request came from: the app, a film page (`film <id>`) or a layer page. A page can
/// make its request look as if the app sent it, so this is a hint for the record, not a proof.
fn caller(referer: Option<&str>) -> String {
    let Some(r) = referer else { return "unknown".into() };
    let path = r.splitn(4, '/').nth(3).map(|p| format!("/{p}")).unwrap_or_default();
    if let Some(rest) = path.strip_prefix("/live/") {
        return format!("film {}", pct_decode(rest.split('/').next().unwrap_or("")));
    }
    if path.starts_with("/overlay/") {
        return "overlay".into();
    }
    "app".into()
}

/// The arguments in short, for the record: the names and short values (no long text or pictures).
fn brief(args: &Value) -> String {
    let Some(o) = args.as_object() else { return String::new() };
    o.iter()
        .filter(|(k, _)| !k.starts_with('_'))
        .map(|(k, v)| match v {
            Value::String(s) if s.len() <= 120 => format!("{k}={s}"),
            Value::Number(_) | Value::Bool(_) => format!("{k}={v}"),
            _ => k.clone(),
        })
        .collect::<Vec<_>>()
        .join(", ")
}

fn handle(mut req: Request, port: u16) {
    let url = req.url().to_string();
    let path = url.split('?').next().unwrap_or("/").to_string();
    if !ui_request_ok(&req, port) {
        return forbidden(req);
    }
    // A second start of Linnea asks this window to come to the front. The custom header keeps web pages out: a
    // browser sends it only after a preflight this server never answers.
    if path == "/app/focus" {
        if req.method() != &Method::Post || header(&req, "X-Linnea-Focus").as_deref() != Some("1") {
            return forbidden(req);
        }
        let shown = crate::instance::ask_window(crate::instance::WindowAsk::Focus);
        return json_resp(req, if shown { 200 } else { 404 }, &json!({"ok": shown}));
    }
    let cfg = Config::load();
    let referer = header(&req, "Referer");
    if let Some(name) = path.strip_prefix("/api/tool/") {
        if req.method() != &Method::Post {
            return json_resp(req, 405, &json!({"ok": false, "error": "POST only"}));
        }
        // the settings screen proves itself with this launch's key
        let trusted = header(&req, "X-Linnea-Key").map(|k| same_secret(&k, settings_key())).unwrap_or(false);
        // pictures arrive as data URLs (puppet assets, dropped layers, note drawings): leave room for them
        const LIMIT: u64 = 64 * 1024 * 1024;
        let mut body = String::new();
        let _ = req.as_reader().take(LIMIT + 1).read_to_string(&mut body);
        if body.len() as u64 > LIMIT {
            return json_resp(req, 200, &json!({"ok": false, "error": "the request is larger than 64 MB; use a smaller picture"}));
        }
        let args: Value = if body.trim().is_empty() {
            json!({})
        } else {
            match serde_json::from_str::<Value>(&body) {
                Ok(v) if v.is_object() => v,
                // running a tool with silently emptied arguments would report the wrong problem
                _ => return json_resp(req, 200, &json!({"ok": false, "error": "the tool arguments are not a JSON object"})),
            }
        };
        let name = name.to_string();
        let caller = caller(referer.as_deref());
        let args = if name == "settings" {
            match page_settings(&cfg, args, trusted) {
                Ok(a) => a,
                Err(e) => {
                    crate::security::log(&caller, &name, "blocked", &e);
                    return json_resp(req, 200, &json!({"ok": false, "error": e}));
                }
            }
        } else {
            args
        };
        let asked = match crate::security::check(&cfg, &name, &args) {
            crate::security::Verdict::Free => None,
            crate::security::Verdict::Allowed(what) => Some(what),
            crate::security::Verdict::Declined(what) => {
                crate::security::log(&caller, &name, "declined", &what);
                return json_resp(req, 200, &json!({"ok": false, "error": format!("not done: the request to {what} was declined (or no one was there to answer)")}));
            }
        };
        let origin = jsd(&args, "_origin", "app").to_string();
        let inline = jb(&args, "_inline") == Some(true);
        let res = tools::call_as(&cfg, &origin, trusted, &name, &args, !inline, crate::proc::Rep::none());
        if asked.is_some() || caller.starts_with("film") || caller.starts_with("overlay") || crate::security::worth_logging(&name, &args) {
            let outcome = match (&res, &asked) {
                (Err(_), _) => "failed",
                (Ok(_), Some(_)) => "allowed after asking",
                _ => "ok",
            };
            let detail = match (&res, &asked) {
                (Err(e), _) => e.to_string(),
                (_, Some(what)) => what.clone(),
                _ => brief(&args),
            };
            crate::security::log(&caller, &name, outcome, &detail);
        }
        let out = match res {
            Ok(v) => json!({"ok": true, "result": v}),
            Err(e) => json!({"ok": false, "error": e.to_string()}),
        };
        return json_resp(req, 200, &out);
    }
    if path == "/api/session" {
        // read by the app's own pages only (no CORS, and film pages are refused above)
        return json_resp(req, 200, &json!({"film_port": film_port(), "settings_key": settings_key()}));
    }
    if path == "/api/activity" {
        let since = query(&url, "since").and_then(|s| s.parse().ok()).unwrap_or(0);
        let focus = read_json_or(&cfg.state().join("focus.json"), Value::Null);
        return json_resp(req, 200, &json!({"events": project::read_activity(&cfg, since, 200), "focus": focus, "jobs": crate::jobs::list(), "now": now_ms()}));
    }
    if path == "/oauth/youtube" {
        let msg = match query(&url, "code") {
            Some(code) => match crate::publish::oauth_youtube(&code, port) {
                Ok(()) => "YouTube connected. You can close this tab and go back to Linnea.".to_string(),
                Err(e) => format!("YouTube sign-in failed: {e}"),
            },
            None => format!("YouTube sign-in was cancelled: {}", query(&url, "error").unwrap_or_default()),
        };
        // the message carries text from the address: escaped, and the page runs no script at all
        let _ = req.respond(
            Response::from_string(format!("<!doctype html><meta charset=utf-8><body style=\"font:16px system-ui;padding:40px\">{}</body>", esc_html(&msg)))
                .with_header(h("Content-Type", "text/html; charset=utf-8"))
                .with_header(h("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")),
        );
        return;
    }
    if path == "/api/memory" {
        // the RAM readout in the app's corner, when the person turned it on in Settings
        return json_resp(req, 200, &crate::memory::usage());
    }
    if path == "/api/film-rev" {
        let id = query(&url, "id").unwrap_or_default();
        let rev = crate::film::open(&cfg, &id)
            .map(|f| {
                // a film written in C++ is built again when its code changed; the new scene moves the revision
                crate::cppfilm::poke(&cfg, &f);
                crate::film::rev(&f)
            })
            .unwrap_or(0);
        return json_resp(req, 200, &json!({"rev": rev}));
    }
    if path == "/api/tools" {
        let list: Vec<Value> = tools::all().iter().map(|t| json!({"name": t.name, "desc": t.desc, "schema": t.schema(), "long": t.long, "app_only": t.app_only})).collect();
        return json_resp(req, 200, &json!({"tools": list, "version": crate::VERSION, "exe": fwd(&exe_dir())}));
    }
    if path == "/file" {
        let Some(p) = query(&url, "path") else {
            let _ = req.respond(Response::from_string("no path").with_status_code(400));
            return;
        };
        let p = PathBuf::from(p);
        if !allowed(&cfg, &p) {
            return forbidden(req);
        }
        // Pictures, sound and video for the app's own pages. A film folder is in the workspace, so a page or an SVG
        // could be asked for here too: opened as a document, it runs sandboxed (no script, an origin of its own).
        return serve_file_with(req, &p, false, vec![h("Content-Security-Policy", "sandbox"), h("X-Content-Type-Options", "nosniff"), h("Cross-Origin-Resource-Policy", "same-origin")]);
    }
    // The interface. Film pages are not served here (see handle_film): the fallback below never returns a film's files.
    let Some(ui) = ui_dir() else {
        let _ = req.respond(Response::from_string("Linnea's interface files were not found (ui/dist). Build the UI or set LINNEA_UI.").with_status_code(500));
        return;
    };
    let rel = path.trim_start_matches('/');
    let mut file = if rel.is_empty() { ui.join("index.html") } else { ui.join(rel) };
    if !inside(rel) || !file.is_file() {
        file = ui.join("index.html");
    }
    let cache = rel.starts_with("assets/");
    serve_file(req, &file, cache);
}

/// Served first in every film page: how the app talks to the page (see film_bridge.js).
const BRIDGE: &str = include_str!("film_bridge.js");
const BRIDGE_PATH: &str = "/__linnea/bridge.js";
const RECORDER: &str = include_str!("film_recorder.js");
const RECORDER_PATH: &str = "/__linnea/recorder.js";

/// The page with the bridge script put first: right after `<head>`, else after `<html>`, else after the doctype,
/// else at the very start (never before the doctype, which would switch the page into quirks mode). A page opened
/// for recording (the app's SVG and Lottie exports) also gets the recorder, before the film's own scripts.
pub fn with_bridge(html: &[u8], rec: bool) -> Vec<u8> {
    let mut tag = format!("<script src=\"{BRIDGE_PATH}\"></script>");
    if rec {
        tag.push_str(&format!("<script src=\"{RECORDER_PATH}\"></script>"));
    }
    let lower = html.to_ascii_lowercase();
    let after = |name: &[u8]| -> Option<usize> {
        let mut from = 0;
        while let Some(i) = lower[from..].windows(name.len()).position(|w| w == name) {
            let s = from + i;
            let next = lower.get(s + name.len()).copied();
            if matches!(next, Some(b'>' | b' ' | b'\t' | b'\n' | b'\r' | b'/')) {
                return lower[s..].iter().position(|&b| b == b'>').map(|j| s + j + 1);
            }
            from = s + name.len();
        }
        None
    };
    let at = after(b"<head").or_else(|| after(b"<html")).or_else(|| after(b"<!doctype")).unwrap_or(0);
    let mut out = Vec::with_capacity(html.len() + tag.len());
    out.extend_from_slice(&html[..at]);
    out.extend_from_slice(tag.as_bytes());
    out.extend_from_slice(&html[at..]);
    out
}

/// Film and layer pages, on their own port: the film's files and the bridge script, read only, nothing else.
fn handle_film(req: Request, port: u16) {
    let host_ok = header(&req, "Host").map(|v| our_host(&v, port)).unwrap_or(false);
    let cross = header(&req, "Sec-Fetch-Site").map(|s| s == "cross-site").unwrap_or(false);
    if !host_ok || cross || !matches!(req.method(), Method::Get | Method::Head) {
        return forbidden(req);
    }
    let url = req.url().to_string();
    let path = url.split('?').next().unwrap_or("/").to_string();
    let corp = || h("Cross-Origin-Resource-Policy", "same-site");
    if path == BRIDGE_PATH || path == RECORDER_PATH {
        let js = if path == BRIDGE_PATH { BRIDGE } else { RECORDER };
        let _ = req.respond(Response::from_string(js).with_header(h("Content-Type", "text/javascript; charset=utf-8")).with_header(h("Cache-Control", "no-cache")).with_header(corp()));
        return;
    }
    let rec = url.split_once('?').map(|(_, q)| q.split('&').any(|kv| kv == "rec=1")).unwrap_or(false);
    let file = if let Some(rest) = path.strip_prefix("/live/") {
        let rest = pct_decode(rest);
        let (id, rel) = rest.split_once('/').unwrap_or((rest.as_str(), "index.html"));
        let Some(dir) = crate::film::dir_of(id) else {
            let _ = req.respond(Response::from_string("no such film").with_status_code(404));
            return;
        };
        let rel = if rel.is_empty() { "index.html" } else { rel };
        if !inside(rel) {
            return forbidden(req);
        }
        dir.join(rel)
    } else if let Some(rest) = path.strip_prefix("/overlay/") {
        let rest = pct_decode(rest);
        let mut it = rest.splitn(3, '/');
        let (pid, rid, rel) = (it.next().unwrap_or(""), it.next().unwrap_or("main"), it.next().unwrap_or("index.html"));
        if !inside(&rest) {
            return forbidden(req);
        }
        match crate::project::Project::open(&Config::load(), pid) {
            Ok(p) => crate::layers::dir(&p, rid).join(if rel.is_empty() { "index.html" } else { rel }),
            Err(_) => {
                let _ = req.respond(Response::from_string("no such project").with_status_code(404));
                return;
            }
        }
    } else {
        let _ = req.respond(Response::from_string("not found").with_status_code(404));
        return;
    };
    let is_page = matches!(file.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("html" | "htm"));
    if is_page {
        let Ok(html) = std::fs::read(&file) else {
            let _ = req.respond(Response::from_string("not found").with_status_code(404));
            return;
        };
        let _ = req.respond(Response::from_data(with_bridge(&html, rec)).with_header(h("Content-Type", "text/html; charset=utf-8")).with_header(h("Cache-Control", "no-cache")).with_header(corp()));
        return;
    }
    // the app writes and measures text in the film's own letters (@font-face from this origin): fonts may be read
    // across origins; nothing else here may
    let font = matches!(file.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref(), Some("woff2" | "woff" | "ttf" | "otf"));
    let mut extra = vec![corp()];
    if font {
        extra.push(h("Access-Control-Allow-Origin", "*"));
    }
    serve_file_with(req, &file, false, extra);
}

fn serve(server: tiny_http::Server, port: u16, f: fn(Request, u16)) {
    let server = std::sync::Arc::new(server);
    for _ in 0..8 {
        let s = server.clone();
        std::thread::spawn(move || {
            while let Ok(req) = s.recv() {
                f(req, port);
            }
        });
    }
}

/// Bind and serve in background threads: the interface on `want_port` (or the next free one) and the film pages on
/// a port of their own. Returns the interface's port.
pub fn start(want_port: Option<u16>) -> anyhow::Result<u16> {
    let base = want_port.unwrap_or_else(|| Config::load().get("port").and_then(|p| p.as_u64()).unwrap_or(7790) as u16);
    // the film pages' listener first: without it the interface would have nowhere safe to show a film
    let films = tiny_http::Server::http(("127.0.0.1", 0)).map_err(|e| anyhow::anyhow!("cannot open a local port for film pages: {e}"))?;
    let fport = films.server_addr().to_ip().map(|a| a.port()).ok_or_else(|| anyhow::anyhow!("the film pages' port is unknown"))?;
    let mut last = None;
    for port in base..base + 12 {
        match tiny_http::Server::http(("127.0.0.1", port)) {
            Ok(server) => {
                FILM_PORT.store(fport, std::sync::atomic::Ordering::Relaxed);
                serve(films, fport, handle_film);
                RUNNING.store(true, std::sync::atomic::Ordering::Relaxed);
                let _ = write_json(&config::config_dir().join("server.json"), &json!({"port": port, "film_port": fport, "pid": std::process::id()}));
                serve(server, port, handle);
                return Ok(port);
            }
            Err(e) => last = Some(e.to_string()),
        }
    }
    anyhow::bail!("cannot open a local port near {base}: {}", last.unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_stay_inside() {
        for ok in ["index.html", "assets/a.js", "media/clip 1.mp4", "a/b/c.png"] {
            assert!(inside(ok), "{ok}");
        }
        for bad in ["/etc/passwd", "\\\\server\\share", "../x", "a/../../x", "a\\..\\x", "C:/Windows/win.ini", "C:x", "f.txt:stream"] {
            assert!(!inside(bad), "{bad}");
        }
    }

    #[test]
    fn the_record_names_who_asked() {
        assert_eq!(caller(Some("http://127.0.0.1:7790/live/my%20film/index.html")), "film my film");
        assert_eq!(caller(Some("http://127.0.0.1:7790/overlay/p/main/")), "overlay");
        assert_eq!(caller(Some("http://127.0.0.1:7790/")), "app");
        assert_eq!(caller(None), "unknown");
    }

    #[test]
    fn a_page_cannot_change_what_runs_or_where_keys_go() {
        let cfg = Config(json!({"workspace": "/w", "films": {"roots": [{"path": "/f", "type": "container"}]}, "llm": {"base_url": "http://127.0.0.1:11434/v1", "api_key": "k"}}));
        let set = |s: Value| page_settings(&cfg, json!({ "set": s }), false);
        assert!(set(json!({"tools": {"ffmpeg": "/tmp/x"}})).is_err());
        assert!(set(json!({"tools.ffmpeg": "/tmp/x"})).is_err());
        assert!(page_settings(&cfg, json!({"set": {"tools": {"ffmpeg": "/tmp/x"}}}), true).is_ok(), "the Settings screen, with the key");
        assert!(set(json!({"workspace": "/"})).is_err());
        assert!(set(json!({"workspace": "/w"})).is_ok());
        assert!(set(json!({"films": {"roots": [{"path": "/f"}, {"path": "/home"}]}})).is_err());
        assert!(set(json!({"films": {"roots": []}})).is_ok());
        let moved = set(json!({"llm": {"base_url": "http://elsewhere/v1"}})).unwrap();
        assert!(moved["set"]["llm"]["api_key"].is_null() && moved["set"]["llm"].get("api_key").is_some());
        let same = set(json!({"llm": {"base_url": "http://127.0.0.1:11434/v1", "model": "m"}})).unwrap();
        assert!(same["set"]["llm"].get("api_key").is_none());
        assert!(set(json!({"ui": {"lang": "pt"}})).is_ok());
    }
}
