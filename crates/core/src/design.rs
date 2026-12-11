//! Designs: still pictures written as code, the way films are. A post, a cover, a banner or a carousel is a
//! film folder whose page draws one picture per page: page i is what `window.renderOut(t)` draws for t in
//! [i, i + 1), shown and exported at t = i + 0.5. Everything a film has works on it unchanged (the Layers
//! panel, hand edits in tweaks.json, hub_elements / hub_edit, notes, the assistant, puppets, languages), so an
//! agent codes a picture with the same tools it codes a video with, and the person finishes it by hand.
//! What is new here: the sizes of the popular social networks, pages, the post's text, and export to
//! PNG / JPG / WebP instead of a render.
use crate::cdp::Page;
use crate::config::*;
use crate::film::{self, Film};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::Duration;

/// (id, platform, name, width, height, what to keep in mind)
pub const SIZES: &[(&str, &str, &str, u32, u32, &str)] = &[
    ("instagram-post", "Instagram", "Post, square 1:1", 1080, 1080, ""),
    ("instagram-portrait", "Instagram", "Post, portrait 4:5", 1080, 1350, "the profile grid shows the middle 3:4; keep the subject there"),
    ("instagram-landscape", "Instagram", "Post, landscape 1.91:1", 1080, 566, ""),
    ("instagram-story", "Instagram", "Story 9:16", 1080, 1920, "keep text out of the top 250 px and the bottom 340 px (name bar, reply box)"),
    ("instagram-reel-cover", "Instagram", "Reel cover 9:16", 1080, 1920, "the grid shows the middle 1080x1440"),
    ("tiktok-photo", "TikTok", "Photo post / cover 9:16", 1080, 1920, "keep the bottom 25 % and the right 120 px clear (caption, buttons)"),
    ("youtube-thumbnail", "YouTube", "Thumbnail 16:9", 1280, 720, "the length badge covers the bottom-right corner"),
    ("youtube-banner", "YouTube", "Channel banner", 2560, 1440, "only the middle 1546x423 shows on every device"),
    ("youtube-community", "YouTube", "Community post 1:1", 1080, 1080, ""),
    ("x-post", "X", "Post image 16:9", 1600, 900, ""),
    ("x-header", "X", "Profile header 3:1", 1500, 500, "the profile picture covers the lower left"),
    ("facebook-post", "Facebook", "Post 1.91:1", 1200, 630, ""),
    ("facebook-square", "Facebook", "Post, square 1:1", 1080, 1080, ""),
    ("facebook-story", "Facebook", "Story 9:16", 1080, 1920, "keep text out of the top and bottom 14 %"),
    ("facebook-cover", "Facebook", "Page cover", 1640, 624, "phones crop the sides; keep the middle 1100 px"),
    ("linkedin-post", "LinkedIn", "Post 1.91:1", 1200, 627, ""),
    ("linkedin-square", "LinkedIn", "Post, square / carousel 1:1", 1080, 1080, ""),
    ("linkedin-portrait", "LinkedIn", "Post, portrait / carousel 4:5", 1080, 1350, ""),
    ("linkedin-banner", "LinkedIn", "Profile banner 4:1", 1584, 396, "the profile picture covers the lower left"),
    ("pinterest-pin", "Pinterest", "Pin 2:3", 1000, 1500, ""),
    ("threads-post", "Threads", "Post 4:5", 1080, 1350, ""),
    ("bluesky-post", "Bluesky", "Post 16:9", 1600, 900, ""),
    ("twitch-banner", "Twitch", "Profile banner", 1200, 480, ""),
    ("open-graph", "Web", "Link preview (Open Graph) 1.91:1", 1200, 630, ""),
    ("slide-16-9", "Slides", "Slide 16:9", 1920, 1080, ""),
    ("a4-portrait", "Print", "A4 portrait, 150 dpi", 1240, 1754, ""),
    ("poster-2-3", "Print", "Poster 2:3", 1600, 2400, ""),
];

/// Characters a post's text may have on each network.
const LIMITS: &[(&str, usize)] = &[("Instagram", 2200), ("TikTok", 4000), ("YouTube", 5000), ("X", 280), ("Facebook", 63206), ("LinkedIn", 3000), ("Pinterest", 500), ("Threads", 500), ("Bluesky", 300)];

fn size_of(id: &str) -> Option<&'static (&'static str, &'static str, &'static str, u32, u32, &'static str)> {
    SIZES.iter().find(|s| s.0 == id)
}

pub fn is_design(f: &Film) -> bool {
    jsd(&film::meta(f), "kind", "") == "design"
}

fn design(c: &Ctx, a: &Value) -> Result<Film> {
    let f = film::open(&c.cfg, js(a, "design").or_else(|| js(a, "film")).unwrap_or(""))?;
    if !is_design(&f) {
        bail!("'{}' is a film, not a design; design_new makes a design", f.id);
    }
    Ok(f)
}

fn project_path(f: &Film) -> PathBuf {
    f.dir.join(".videohub").join("project.json")
}

pub fn pages(f: &Film) -> u32 {
    let m = film::meta(f);
    (jf(&m["live"], "dur").unwrap_or(1.0).round() as u32).max(1)
}

/// The second a page is shown and exported at.
pub fn page_time(i: u32) -> f64 {
    i as f64 + 0.5
}

/// Where the design's own code lives: design.js for designs made here, else the page's first script.
fn code_file(f: &Film) -> PathBuf {
    let d = f.dir.join("design.js");
    if d.is_file() { d } else { f.dir.join("film.js") }
}

fn set_page_count(f: &Film, n: u32) -> Result<()> {
    let p = project_path(f);
    let mut pj = read_json_or(&p, json!({}));
    if !pj["live"].is_object() {
        pj["live"] = json!({});
    }
    pj["live"]["dur"] = json!(n);
    pj["render"]["env"]["DUR"] = json!(format!("{n}"));
    write_json(&p, &pj)?;
    // the code knows its page count too (window.VH_SCENES lists one scene per page)
    let code = code_file(f);
    if let Ok(src) = std::fs::read_to_string(&code) {
        let mut hit = false;
        let out: Vec<String> = src
            .lines()
            .map(|l| {
                if !hit && l.trim_start().starts_with("const PAGE_COUNT =") {
                    hit = true;
                    let indent = &l[..l.len() - l.trim_start().len()];
                    format!("{indent}const PAGE_COUNT = {n};")
                } else {
                    l.to_string()
                }
            })
            .collect();
        if hit {
            let mut s = out.join("\n");
            if src.ends_with('\n') {
                s.push('\n');
            }
            std::fs::write(&code, s)?;
        }
    }
    Ok(())
}

fn summary(c: &Ctx, f: &Film) -> Value {
    let i = film::info(&c.cfg, f);
    let m = film::meta(f);
    let exports = read_json_or(&f.dir.join(".videohub").join("exports.json"), json!([]));
    let cover = std::fs::read_dir(f.dir.join(".videohub").join("snaps")).ok().and_then(|rd| rd.flatten().map(|e| e.path()).filter(|p| p.extension().map(|x| x == "jpg").unwrap_or(false) && !p.to_string_lossy().contains("sheet")).max_by_key(|p| p.metadata().and_then(|m| m.modified()).ok())).map(|p| fwd(&p));
    json!({"id": f.id, "title": i["title"], "dir": i["dir"], "width": i["width"], "height": i["height"], "pages": pages(f), "size": m["size"], "post": m["post"],
           "exports": exports.as_array().map(|a| a.len()).unwrap_or(0), "latest": exports.as_array().and_then(|a| a.last().cloned()), "cover": cover, "rev": film::rev(f)})
}

// ---------- tools ----------

fn t_sizes(_c: &Ctx, _a: &Value) -> Result<Value> {
    let list: Vec<Value> = SIZES.iter().map(|(id, platform, name, w, h, note)| json!({"id": id, "platform": platform, "name": name, "width": w, "height": h, "note": note})).collect();
    Ok(json!({"sizes": list, "limits": LIMITS.iter().map(|(p, n)| json!({"platform": p, "caption_chars": n})).collect::<Vec<_>>(), "note": "design_new size=<id>, or width + height for any other size"}))
}

pub fn new_design(cfg: &Config, a: &Value) -> Result<Value> {
    let title = js(a, "title").map(|s| s.trim()).filter(|s| !s.is_empty()).unwrap_or("New design").to_string();
    let preset = js(a, "size").filter(|s| !s.is_empty());
    let (mut w, mut h, mut label) = (1080.0, 1080.0, "1:1".to_string());
    if let Some(id) = preset {
        let s = size_of(id).ok_or_else(|| anyhow!("no size '{id}'; design_sizes lists them"))?;
        (w, h, label) = (s.3 as f64, s.4 as f64, format!("{} {}", s.1, s.2));
    }
    if let (Some(x), Some(y)) = (jf(a, "width"), jf(a, "height")) {
        (w, h) = (x, y);
        if preset.is_none() {
            label = format!("{}x{}", w as u32, h as u32);
        }
    }
    if !(16.0..=8192.0).contains(&w) || !(16.0..=8192.0).contains(&h) {
        bail!("width and height are in pixels, 16..8192 (got {w} x {h})");
    }
    let (w, h) = (w.round() as u32, h.round() as u32);
    let n = jfd(a, "pages", 1.0).round();
    if !(1.0..=50.0).contains(&n) {
        bail!("pages is 1..50 (got {n})");
    }
    let n = n as u32;
    let root = film::films_dir(cfg);
    std::fs::create_dir_all(&root)?;
    let base = slug(&title);
    let mut dir = root.join(&base);
    let mut k = 2;
    while dir.exists() {
        dir = root.join(format!("{base}-{k}"));
        k += 1;
    }
    std::fs::create_dir_all(&dir)?;
    let tpl = library_dir().join("design-template");
    let one_line: String = title.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let html_title = one_line.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let js_title = one_line.replace("*/", "* /");
    for (file, t) in [("index.html", &html_title), ("design.js", &js_title)] {
        let s = std::fs::read_to_string(tpl.join(file))?
            .replace("__W__", &w.to_string())
            .replace("__H__", &h.to_string())
            .replace("__PAGES__", &n.to_string())
            .replace("__PRESET__", &label)
            .replace("__TITLE__", t);
        std::fs::write(dir.join(file), s)?;
    }
    crate::layers::copy_if_changed(&library_dir().join("film-hooks").join("linnea2d.js"), &dir.join("linnea2d.js"))?;
    write_json(&dir.join("tweaks.json"), &json!({}))?;
    let mut post = json!({"caption": jsd(a, "caption", ""), "hashtags": a.get("hashtags").cloned().unwrap_or(json!([])), "alt": "", "platform": preset.and_then(size_of).map(|s| s.1).unwrap_or("")});
    if let Some(p) = js(a, "platform") {
        post["platform"] = json!(p);
    }
    // fps 2 so that the middle of every page (i + 0.5) is a frame of its own
    let pj = json!({"title": title, "kind": "design", "status": "in-progress", "size": preset.unwrap_or(""), "post": post,
                    "live": {"page": "index.html", "fps": 2, "dur": n, "width": w, "height": h}, "render": {"env": {"DUR": format!("{n}")}}});
    write_json(&dir.join(".videohub").join("project.json"), &pj)?;
    let f = film::open(cfg, &dir.to_string_lossy())?;
    // the list finds it by id from now on
    let _ = film::dir_of(&f.id);
    Ok(json!({
        "design": f.id, "film": f.id, "dir": fwd(&f.dir), "width": w, "height": h, "pages": n, "size": label, "files": ["index.html", "design.js"],
        "next": "edit design.js: replace the placeholder page with the design's own (one function per page in PAGES; page i is drawn for t in [i, i+1)) and delete every placeholder element you do not use; draw every visible thing inside its own el(id, {label, ...}, draw) with an English id unique across pages (anything outside el() is missing from the app's Layers panel). Then hub_live design=<id> to check it, hub_frame to look at it (one picture per page), set the post text with design_post, and STOP: the person finishes it by hand and exports it",
    }))
}

fn t_new(c: &Ctx, a: &Value) -> Result<Value> {
    if let Some(look) = js(a, "look").filter(|s| !s.is_empty()) {
        if crate::looks::load(look).is_none() {
            anyhow::bail!("no look '{look}'. `looks` lists them.");
        }
    }
    let mut r = new_design(&c.cfg, a)?;
    if let Some(look) = js(a, "look").filter(|s| !s.is_empty()) {
        r["look"] = crate::looks::apply(&c.cfg, jsd(&r, "design", ""), look)?;
    }
    write_json(&c.cfg.state().join("focus.json"), &json!({"kind": "film", "project": r["design"], "design": true, "ts": now_ms(), "by": c.origin}))?;
    Ok(r)
}

fn t_list(c: &Ctx, _a: &Value) -> Result<Value> {
    let ids: Vec<String> = film::list_ids(&c.cfg);
    let mut out = vec![];
    for id in ids {
        if let Ok(f) = film::open(&c.cfg, &id) {
            if is_design(&f) {
                out.push(summary(c, &f));
            }
        }
    }
    Ok(json!({"designs": out, "folder": fwd(&film::films_dir(&c.cfg))}))
}

fn t_pages(c: &Ctx, a: &Value) -> Result<Value> {
    let f = design(c, a)?;
    let mut n = pages(&f);
    if let Some(x) = jf(a, "count") {
        n = x.round() as u32;
    } else if jb(a, "add").unwrap_or(false) {
        n += 1;
    }
    if !(1..=50).contains(&n) {
        bail!("a design has 1..50 pages (asked for {n})");
    }
    let before = pages(&f);
    // a page duplicated: the hand-placed layers of `copy` (1-based) are copied onto the new last page
    let mut copied = 0;
    if let Some(src) = jf(a, "copy") {
        let src = src.round() as u32;
        if src < 1 || src > before {
            bail!("no page {src}; the design has {before}");
        }
        n = n.max(before + 1);
        let tp = f.dir.join("tweaks.json");
        let mut tw = read_json_or(&tp, json!({}));
        let items = ja(&tw, "items2d").to_vec();
        let (a0, a1, shift) = ((src - 1) as f64, src as f64, (n - src) as f64);
        let mut add = vec![];
        for it in &items {
            let (t0, t1) = (jfd(it, "t0", 0.0), jfd(it, "t1", 0.0));
            if t0 < a1 && t1 > a0 {
                let mut c2 = it.clone();
                c2["id"] = json!(new_id("l"));
                c2["t0"] = json!(t0.max(a0) + shift);
                c2["t1"] = json!(t1.min(a1) + shift);
                // keyframes move with it
                if let Some(keys) = c2["keys"].as_array_mut() {
                    for k in keys {
                        if let Some(t) = jf(k, "t") {
                            k["t"] = json!(t + shift);
                        }
                    }
                }
                add.push(c2);
            }
        }
        copied = add.len();
        if copied > 0 {
            let mut all = items;
            all.extend(add);
            tw["items2d"] = json!(all);
            write_json(&tp, &tw)?;
        }
    }
    if n != before {
        set_page_count(&f, n)?;
    }
    let mut out = json!({"design": f.id, "pages": n, "times": (0..n).map(page_time).collect::<Vec<_>>()});
    if n > before {
        out["note"] = json!(format!("pages {}..{} are new: without code of their own they show a plain background (add a function to PAGES in design.js, or layers by hand){}", before + 1, n, if copied > 0 { format!("; {copied} hand-placed layer(s) copied from page {}", jfd(a, "copy", 0.0)) } else { String::new() }));
    } else if n < before {
        out["note"] = json!(format!("pages {}..{} are gone from the list; their code and layers stay in the files, and a larger count brings them back", n + 1, before));
    }
    Ok(out)
}

fn caption_text(post: &Value) -> String {
    let tags: Vec<String> = match &post["hashtags"] {
        Value::Array(a) => a.iter().filter_map(|x| x.as_str()).map(|s| s.trim().trim_start_matches('#').to_string()).filter(|s| !s.is_empty()).map(|s| format!("#{s}")).collect(),
        Value::String(s) => s.split([' ', ',', '\n']).map(|x| x.trim().trim_start_matches('#')).filter(|x| !x.is_empty()).map(|x| format!("#{x}")).collect(),
        _ => vec![],
    };
    let cap = jsd(post, "caption", "").trim().to_string();
    match (cap.is_empty(), tags.is_empty()) {
        (_, true) => cap,
        (true, false) => tags.join(" "),
        (false, false) => format!("{cap}\n\n{}", tags.join(" ")),
    }
}

fn t_post(c: &Ctx, a: &Value) -> Result<Value> {
    let f = design(c, a)?;
    let p = project_path(&f);
    let mut pj = read_json_or(&p, json!({}));
    if !pj["post"].is_object() {
        pj["post"] = json!({});
    }
    let mut changed = false;
    for k in ["caption", "hashtags", "alt", "platform", "link", "title"] {
        if let Some(v) = a.get(k).filter(|v| !v.is_null()) {
            pj["post"][k] = v.clone();
            changed = true;
        }
    }
    if changed {
        write_json(&p, &pj)?;
    }
    let post = pj["post"].clone();
    let full = caption_text(&post);
    let chars = full.chars().count();
    let over: Vec<Value> = LIMITS.iter().filter(|(_, n)| chars > *n).map(|(p, n)| json!({"platform": p, "limit": n})).collect();
    let mut out = json!({"design": f.id, "post": post, "text": full, "chars": chars, "too_long_for": over});
    let platform = jsd(&pj["post"], "platform", "");
    if let Some((_, n)) = LIMITS.iter().find(|(p, _)| p.eq_ignore_ascii_case(platform)) {
        out["limit"] = json!(n);
    }
    Ok(out)
}

fn shot(p: &mut Page, t: f64, format: &str, quality: u32) -> Result<Vec<u8>> {
    use base64::Engine;
    p.eval(&format!("(async () => {{ const r = window.renderOut({t:.6}); if (r && r.then) await r; return 1; }})()"))?;
    let mut args = json!({"clip": {"x": 0, "y": 0, "width": p.width, "height": p.height, "scale": 1}, "captureBeyondViewport": false, "format": format});
    if format != "png" {
        args["quality"] = json!(quality.clamp(1, 100));
    }
    let r = p.call("Page.captureScreenshot", args)?;
    base64::engine::general_purpose::STANDARD.decode(jsd(&r, "data", "")).map_err(|e| anyhow!("picture data: {e}"))
}

/// Every page (or the ones asked for, 1-based) as picture files in `out` (default: the design's exports/).
pub fn export(cfg: &Config, f: &Film, a: &Value) -> Result<Value> {
    let info = film::info(cfg, f);
    let (w, h) = (jfd(&info, "width", 1080.0) as u32, jfd(&info, "height", 1080.0) as u32);
    let format = match jsd(a, "format", "png").to_lowercase().as_str() {
        "png" => "png",
        "jpg" | "jpeg" => "jpeg",
        "webp" => "webp",
        other => bail!("format is png, jpg or webp (got {other})"),
    };
    let ext = if format == "jpeg" { "jpg" } else { format };
    let quality = jfd(a, "quality", 92.0) as u32;
    let n = pages(f);
    let mut want: Vec<u32> = ja(a, "pages").iter().filter_map(|x| x.as_f64()).map(|x| x.round() as u32).collect();
    if let Some(p) = jf(a, "page") {
        want.push(p.round() as u32);
    }
    if want.is_empty() {
        want = (1..=n).collect();
    }
    if let Some(bad) = want.iter().find(|p| **p < 1 || **p > n) {
        bail!("no page {bad}; the design has {n}");
    }
    let out_dir = js(a, "out").filter(|s| !s.is_empty()).map(PathBuf::from).unwrap_or_else(|| f.dir.join("exports"));
    std::fs::create_dir_all(&out_dir)?;
    let base = slug(jsd(&info, "title", &f.id));
    let mut page = Page::open(cfg, &film::page_url(cfg, f, &info), w, h, false)?;
    page.wait_ready(Duration::from_secs(45))?;
    // a picture with see-through parts (a logo, a sticker) keeps them in PNG and WebP
    if jb(a, "transparent").unwrap_or(false) && format != "jpeg" {
        page.transparent()?;
    }
    let mut files = vec![];
    for p in &want {
        let bytes = shot(&mut page, page_time(p - 1), format, quality)?;
        let name = if n > 1 { format!("{base}-{p:02}.{ext}") } else { format!("{base}.{ext}") };
        let file = out_dir.join(name);
        std::fs::write(&file, &bytes)?;
        files.push(json!({"page": p, "file": fwd(&file), "bytes": bytes.len()}));
    }
    // the post's text sits next to the pictures, ready to paste
    let post = film::meta(f)["post"].clone();
    let text = caption_text(&post);
    let mut caption = Value::Null;
    if !text.is_empty() {
        let cp = out_dir.join(format!("{base}.txt"));
        write_text(&cp, &text)?;
        caption = json!(fwd(&cp));
    }
    let log = f.dir.join(".videohub").join("exports.json");
    let mut all = read_json_or(&log, json!([])).as_array().cloned().unwrap_or_default();
    all.push(json!({"ts": now_ms(), "format": ext, "width": w, "height": h, "files": files, "caption": caption}));
    let keep = all.len().saturating_sub(40);
    write_json(&log, &json!(all[keep..]))?;
    if !page.errors.is_empty() {
        eprintln!("export {}: {}", f.id, page.errors.join("; "));
    }
    Ok(json!({"design": f.id, "format": ext, "width": w, "height": h, "folder": fwd(&out_dir), "files": files, "caption": caption}))
}

fn t_export(c: &Ctx, a: &Value) -> Result<Value> {
    let f = design(c, a)?;
    export(&c.cfg, &f, a)
}

fn t_exports(c: &Ctx, a: &Value) -> Result<Value> {
    let f = design(c, a)?;
    Ok(json!({"design": f.id, "exports": read_json_or(&f.dir.join(".videohub").join("exports.json"), json!([])), "folder": fwd(&f.dir.join("exports"))}))
}

/// Scale what the person placed by hand (layers, element moves) from one size to another.
fn scale_tweaks(tw: &mut Value, sx: f64, sy: f64) {
    let s = sx.min(sy);
    let sc = |v: &mut Value, k: &str, by: f64| {
        if let Some(x) = jf(v, k) {
            v[k] = json!((x * by).round());
        }
    };
    if let Some(items) = tw.get_mut("items2d").and_then(|v| v.as_array_mut()) {
        for it in items {
            for (k, by) in [("x", sx), ("y", sy), ("w", sx), ("h", sy), ("size", s), ("radius", s), ("borderWidth", s), ("width", s)] {
                sc(it, k, by);
            }
            if let Some(keys) = it["keys"].as_array_mut() {
                for k in keys {
                    for (kk, by) in [("x", sx), ("y", sy), ("w", sx), ("h", sy)] {
                        sc(k, kk, by);
                    }
                }
            }
        }
    }
    if let Some(edits) = tw.get_mut("edits").and_then(|v| v.as_object_mut()) {
        for e in edits.values_mut() {
            for (k, by) in [("dx", sx), ("dy", sy), ("size", s)] {
                sc(e, k, by);
            }
        }
    }
}

fn t_resize(c: &Ctx, a: &Value) -> Result<Value> {
    let src = design(c, a)?;
    let info = film::info(&c.cfg, &src);
    let (ow, oh) = (jfd(&info, "width", 1080.0), jfd(&info, "height", 1080.0));
    let preset = js(a, "size").filter(|s| !s.is_empty());
    let (w, h) = match (preset, jf(a, "width"), jf(a, "height")) {
        (_, Some(w), Some(h)) => (w, h),
        (Some(id), _, _) => {
            let s = size_of(id).ok_or_else(|| anyhow!("no size '{id}'; design_sizes lists them"))?;
            (s.3 as f64, s.4 as f64)
        }
        _ => bail!("give size=<id> (design_sizes) or width and height"),
    };
    if !(16.0..=8192.0).contains(&w) || !(16.0..=8192.0).contains(&h) {
        bail!("width and height are in pixels, 16..8192 (got {w} x {h})");
    }
    let (w, h) = (w.round(), h.round());
    // a copy by default: the post stays as it is, and the story / banner version is a design of its own
    let f = if jb(a, "copy").unwrap_or(true) {
        let title = js(a, "title").map(|s| s.to_string()).unwrap_or_else(|| format!("{} {}", jsd(&info, "title", &src.id), preset.map(|p| p.to_string()).unwrap_or_else(|| format!("{}x{}", w, h))));
        let r = crate::manage::duplicate(c, &json!({"film": src.id, "title": title}))?;
        film::open(&c.cfg, jsd(&r, "film", ""))?
    } else {
        src
    };
    let page = f.dir.join(jsd(&info, "page", "index.html"));
    let html = std::fs::read_to_string(&page)?;
    let html = html.replacen(&format!("width=\"{}\" height=\"{}\"", ow as u32, oh as u32), &format!("width=\"{}\" height=\"{}\"", w as u32, h as u32), 1);
    std::fs::write(&page, html)?;
    let p = project_path(&f);
    let mut pj = read_json_or(&p, json!({}));
    pj["live"]["width"] = json!(w as u32);
    pj["live"]["height"] = json!(h as u32);
    pj["size"] = json!(preset.unwrap_or(""));
    if let Some(s) = preset.and_then(size_of) {
        pj["post"]["platform"] = json!(s.1);
    }
    write_json(&p, &pj)?;
    let tp = f.dir.join("tweaks.json");
    let mut tw = read_json_or(&tp, json!({}));
    scale_tweaks(&mut tw, w / ow, h / oh);
    write_json(&tp, &tw)?;
    Ok(json!({"design": f.id, "dir": fwd(&f.dir), "width": w as u32, "height": h as u32, "from": [ow as u32, oh as u32],
              "next": "the code draws relative to W and H, so most of it fits; hub_frame to look at every page, and move what no longer fits (hub_edit, or design.js)"}))
}

pub const D: (&str, &str, &str) = ("design!", "string", "Design id or title (designs lists them)");

pub const TOOLS: &[Tool] = &[
    Tool { name: "design_sizes", desc: "The picture sizes of the popular social networks and other places (Instagram post / portrait / story, TikTok, YouTube thumbnail and banner, X, Facebook, LinkedIn, Pinterest, Threads, Bluesky, Open Graph, slides, print), each with what to keep clear, and how long a post's text may be on each.", params: &[], long: false, app_only: false, run: t_sizes },
    Tool { name: "design_new", desc: "Start a DESIGN: a still picture (post, cover, thumbnail, banner, poster) or a carousel of pages, written as code like a film and finished by hand in Linnea. Makes index.html + design.js where window.renderOut(t) draws page floor(t) (page i is shown and exported at t = i + 0.5), with an el() helper: every element is selectable, movable, resizable, re-typeable and recolourable in the app. size = a design_sizes id (instagram-post, instagram-story, youtube-thumbnail, linkedin-post…) or width + height. All film tools work on it (hub_live, hub_frame, hub_elements, hub_edit, hub_2d, hub_notes, puppets).", params: &[("title!", "string", "Title"), ("size", "string", "Size id from design_sizes"), ("width", "number", "Width px (any other size)"), ("height", "number", "Height px"), ("pages", "number", "Pages, 1..50 (a carousel)"), ("caption", "string", "The post's text"), ("hashtags", "array", "Hashtags, without #"), ("platform", "string", "Where it is posted"), ("look", "string", "A look id from `looks`: brings its drawing kit and fonts in (look_apply)")], long: false, app_only: false, run: t_new },
    Tool { name: "designs", desc: "List the designs (posts, covers, banners, carousels): size, pages, post text, exports.", params: &[], long: false, app_only: false, run: t_list },
    Tool { name: "design_pages", desc: "A design's pages: count = how many (new ones show a plain background until design.js draws them or the person adds layers), add=true one more, copy=N copies page N's hand-placed layers onto a new last page. Returns the second each page is shown at (page i at i + 0.5) for hub_frame / hub_edit.", params: &[D, ("count", "number", "Number of pages, 1..50"), ("add", "boolean", "Add one page at the end"), ("copy", "number", "Copy this page (1-based) to a new last page")], long: false, app_only: false, run: t_pages },
    Tool { name: "design_post", desc: "The post that goes with a design: caption, hashtags, alt text (for screen readers), platform and link. Without values it reads them; it returns the full text, its length and the networks it is too long for.", params: &[D, ("caption", "string", "The post's text"), ("hashtags", "array", "Hashtags, without #"), ("alt", "string", "Alt text: what the picture shows"), ("platform", "string", "Instagram, TikTok, X, LinkedIn…"), ("link", "string", "A link to share"), ("title", "string", "A title (YouTube community, Pinterest)")], long: false, app_only: false, run: t_post },
    Tool { name: "design_export", desc: "Export a design as picture files, drawn by its own code with every hand edit: PNG (default), JPG or WebP, every page or the ones asked for, into the design's exports/ folder (or `out`). The post's text is written next to them as a .txt. Exporting is the person's step: do it only when they ask.", params: &[D, ("format", "string", "png | jpg | webp"), ("quality", "number", "JPG / WebP quality 1..100, default 92"), ("pages", "array", "Pages, 1-based; default all"), ("page", "number", "One page, 1-based"), ("transparent", "boolean", "Keep see-through parts (PNG, WebP) when nothing fills the background"), ("out", "string", "Folder to write into")], long: false, app_only: false, run: t_export },
    Tool { name: "design_exports", desc: "A design's earlier exports: when, the format and the files.", params: &[D], long: false, app_only: false, run: t_exports },
    Tool { name: "design_resize", desc: "The same design at another size: by default a copy (the original stays), e.g. a post into a story, a thumbnail into a banner. The code draws relative to W and H; hand-placed layers and moves are scaled along. Look at it with hub_frame afterwards.", params: &[D, ("size", "string", "Size id from design_sizes"), ("width", "number", "Width px"), ("height", "number", "Height px"), ("copy", "boolean", "Make a copy (default true)"), ("title", "string", "Title of the copy")], long: false, app_only: false, run: t_resize },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_are_unique_and_sane() {
        for (i, s) in SIZES.iter().enumerate() {
            assert!(SIZES.iter().skip(i + 1).all(|o| o.0 != s.0), "duplicate size id {}", s.0);
            assert!(s.3 >= 16 && s.4 >= 16 && s.3 <= 8192 && s.4 <= 8192);
        }
    }

    #[test]
    fn caption_joins_hashtags() {
        assert_eq!(caption_text(&json!({"caption": "Hi", "hashtags": ["a", "#b"]})), "Hi\n\n#a #b");
        assert_eq!(caption_text(&json!({"caption": "", "hashtags": "x, y"})), "#x #y");
        assert_eq!(caption_text(&json!({"caption": " Hi "})), "Hi");
    }

    #[test]
    fn tweaks_scale_with_the_size() {
        let mut none = json!({"edits": {}});
        scale_tweaks(&mut none, 2.0, 2.0);
        assert!(none.get("items2d").is_none(), "no layers stay no layers");
        let mut tw = json!({"items2d": [{"x": 100, "y": 200, "w": 300, "h": 50, "size": 40, "keys": [{"t": 0.5, "x": 10}]}], "edits": {"a": {"dx": 10, "dy": 20}}});
        scale_tweaks(&mut tw, 2.0, 0.5);
        assert_eq!(tw["items2d"][0]["x"], json!(200.0));
        assert_eq!(tw["items2d"][0]["h"], json!(25.0));
        assert_eq!(tw["items2d"][0]["size"], json!(20.0));
        assert_eq!(tw["items2d"][0]["keys"][0]["x"], json!(20.0));
        assert_eq!(tw["edits"]["a"]["dy"], json!(10.0));
    }

    #[test]
    fn page_times_are_mid_page() {
        assert_eq!(page_time(0), 0.5);
        assert_eq!(page_time(3), 3.5);
    }
}
