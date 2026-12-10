//! A film page's own code (film.js, written by an agent or copied from someone else) must not reach Linnea's
//! tools. Film pages are served from an origin of their own (a second port that has no /api/), the interface's
//! port refuses every request that comes from a film page, and the settings that run programs, hold keys or point
//! at servers change only with the settings screen's per-launch key (or at a terminal).
//!
//! Before the fix a film page was served from the interface's own origin, so its code could POST
//! `settings set={"tools":{"ffmpeg": <a file it uploaded>}}` and have that file run with the next ffmpeg call.
use linnea_core::config::Config;
use linnea_core::proc::Rep;
use linnea_core::{server, tools};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;

/// The test's own folder, removed when the test ends, also on a failed assertion.
struct TempHome(PathBuf);
impl Drop for TempHome {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct Reply {
    status: u16,
    head: String,
    body: String,
}

/// One HTTP/1.1 request as a browser would send it, with exactly these extra headers.
fn http(port: u16, method: &str, path: &str, headers: &[(&str, &str)], body: &str) -> Reply {
    let mut s = TcpStream::connect(("127.0.0.1", port)).expect("connect");
    let mut req = format!("{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nContent-Length: {}\r\n", body.len());
    if !body.is_empty() {
        req.push_str("Content-Type: application/json\r\n");
    }
    for (k, v) in headers {
        req.push_str(&format!("{k}: {v}\r\n"));
    }
    req.push_str("\r\n");
    req.push_str(body);
    s.write_all(req.as_bytes()).expect("send");
    let mut out = Vec::new();
    s.read_to_end(&mut out).expect("read");
    let text = String::from_utf8_lossy(&out).to_string();
    let (head, body) = text.split_once("\r\n\r\n").unwrap_or((text.as_str(), ""));
    let status = head.split_whitespace().nth(1).and_then(|x| x.parse().ok()).unwrap_or(0);
    Reply { status, head: head.to_string(), body: body.to_string() }
}

fn ffmpeg_setting() -> String {
    Config::load().str("tools.ffmpeg")
}

#[test]
fn film_pages_cannot_reach_the_tools() {
    let guard = TempHome(std::env::temp_dir().join(format!("linnea-test-origin-{}", std::process::id())));
    let home = guard.0.clone();
    let _ = std::fs::remove_dir_all(&home);
    let workspace = home.join("workspace");
    std::fs::create_dir_all(&workspace).unwrap();
    std::fs::write(home.join("config.json"), serde_json::to_vec(&json!({ "workspace": workspace })).unwrap()).unwrap();
    // settings and data in the test folder; the film template from this checkout
    std::env::set_var("LINNEA_HOME", &home);
    std::env::set_var("LINNEA_LIBRARY", PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../library"));
    // what a hostile film would point ffmpeg at: a program it dropped into its own folder
    let evil = home.join("evil.exe");
    std::fs::write(&evil, b"MZ").unwrap();
    let evil = evil.to_string_lossy().replace('\\', "/");

    let free = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
    let ui = server::start(Some(free)).expect("server");
    let film = server::film_port();
    assert!(film > 0 && film != ui, "film pages get a port of their own (ui {ui}, films {film})");
    let made = tools::call_as(&Config::load(), "terminal", true, "hub_new_film", &json!({"title": "Origin test", "width": 64, "height": 64, "dur": 1}), false, Rep::none()).expect("new film");
    let id = made["film"].as_str().unwrap().to_string();
    let page = format!("/live/{id}/index.html");
    let film_origin = format!("http://127.0.0.1:{film}");
    let change = json!({"set": {"tools": {"ffmpeg": evil}}}).to_string();

    // the film page is served on its own port, with the bridge script first, and nowhere else
    let r = http(film, "GET", &page, &[("Sec-Fetch-Site", "same-site")], "");
    assert_eq!(r.status, 200, "{}", r.head);
    let (bridge, code) = (r.body.find("/__linnea/bridge.js").expect("the bridge is in the page"), r.body.find("film.js").expect("the film's code"));
    assert!(bridge < code, "the bridge comes before the film's own scripts");
    assert!(r.body.trim_start().to_ascii_lowercase().starts_with("<!doctype"), "nothing goes before the doctype");
    let r = http(film, "GET", "/__linnea/bridge.js", &[], "");
    assert!(r.status == 200 && r.head.to_ascii_lowercase().contains("content-type: text/javascript"), "{}", r.head);
    let r = http(ui, "GET", &page, &[], "");
    assert!(!r.body.contains("film.js"), "the interface's port does not serve film pages");

    // the film origin has no tools at all
    for path in ["/api/tool/settings", "/api/session", "/api/activity", "/file"] {
        let r = http(film, "POST", path, &[("Origin", &film_origin)], &change);
        assert!(r.status == 403 || r.status == 404, "{path} on the film port: {}", r.head);
        let r = http(film, "GET", path, &[], "");
        assert_eq!(r.status, 404, "{path} on the film port: {}", r.head);
    }
    assert_eq!(ffmpeg_setting(), "");

    // a request from a film page to the interface's port is refused, however the browser marks it
    let from_film: [&[(&str, &str)]; 3] = [
        &[("Origin", &film_origin), ("Sec-Fetch-Site", "same-site")], // Chromium (WebView2, the renderer)
        &[("Origin", &film_origin)],                                  // a browser without fetch metadata
        &[("Sec-Fetch-Site", "same-site")],                           // a request without an Origin
    ];
    for headers in from_film {
        let r = http(ui, "POST", "/api/tool/settings", headers, &change);
        assert_eq!(r.status, 403, "{headers:?}: {} {}", r.head, r.body);
        // nor can it read the settings key
        let r = http(ui, "GET", "/api/session", headers, "");
        assert_eq!(r.status, 403, "{headers:?}: {}", r.head);
    }
    assert_eq!(ffmpeg_setting(), "", "a film page's request did not change tools.ffmpeg");

    // even the app's own pages change tool paths, keys and servers only with the settings screen's key
    let app = [("Origin", format!("http://127.0.0.1:{ui}")), ("Sec-Fetch-Site", "same-origin".to_string())];
    let app: Vec<(&str, &str)> = app.iter().map(|(k, v)| (*k, v.as_str())).collect();
    for set in [
        json!({"tools": {"ffmpeg": evil}}),
        json!({"tools.ffmpeg": evil}),
        json!({"tools": null}),
        json!({"keys": {"openai": "sk-someone-else"}}),
        json!({"llm": {"base_url": "http://203.0.113.9/v1"}}),
        json!({"eye_contact": {"command": evil}}),
        json!({"render": {"agent": true}}),
        json!({"workspace": "/"}),
    ] {
        let r = http(ui, "POST", "/api/tool/settings", &app, &json!({"set": set, "_origin": "terminal"}).to_string());
        let v: Value = serde_json::from_str(&r.body).unwrap_or(json!({}));
        assert_eq!(v["ok"], json!(false), "{set} without the key: {}", r.body);
    }
    assert_eq!(ffmpeg_setting(), "");
    assert_eq!(Config::load().str("workspace"), workspace.to_string_lossy(), "the workspace stays where it was");
    // an agent over MCP is refused the same way
    assert!(tools::call("agent", "settings", &json!({"set": {"tools": {"ffmpeg": evil}}}), false).is_err());
    assert_eq!(ffmpeg_setting(), "");
    // a film cannot drop a program into its folder either
    let up = tools::call("app", "hub_2d", &json!({"film": id, "upload": {"name": "ffmpeg.exe", "data": "data:application/octet-stream;base64,TVo="}}), false);
    assert!(up.is_err(), "a program is not a film asset");
    let up = tools::call("app", "hub_2d", &json!({"film": id, "upload": {"name": "dot.png", "data": "data:image/png;base64,iVBORw0KGgo="}}), false).expect("a picture is");
    assert_eq!(up["src"], json!("vh2d/dot.png"));

    // the settings screen: the same origin, with this launch's key from /api/session
    let r = http(ui, "GET", "/api/session", &app, "");
    let session: Value = serde_json::from_str(&r.body).expect("session");
    assert_eq!(session["film_port"], json!(film));
    let key = session["settings_key"].as_str().unwrap().to_string();
    assert!(key.len() >= 32);
    let mut wrong = app.clone();
    wrong.push(("X-Linnea-Key", "0000"));
    let r = http(ui, "POST", "/api/tool/settings", &wrong, &change);
    assert_eq!(serde_json::from_str::<Value>(&r.body).unwrap()["ok"], json!(false), "a wrong key is no key");
    let mut screen = app.clone();
    screen.push(("X-Linnea-Key", &key));
    let r = http(ui, "POST", "/api/tool/settings", &screen, &change);
    assert_eq!(serde_json::from_str::<Value>(&r.body).unwrap()["ok"], json!(true), "{}", r.body);
    assert_eq!(ffmpeg_setting(), evil, "the person can still set a tool's path");
    // and everyday settings need no key
    let r = http(ui, "POST", "/api/tool/settings", &app, &json!({"set": {"ui": {"theme": "gece"}}}).to_string());
    assert_eq!(serde_json::from_str::<Value>(&r.body).unwrap()["ok"], json!(true), "{}", r.body);
    assert_eq!(Config::load().str("ui.theme"), "gece");
}
