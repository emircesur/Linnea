//! Looks: the main presets for films and designs written as code. A look is a whole visual language (paper,
//! ink, light, motion, type) that Claude follows when it writes film.js / design.js: `library/looks/<id>.json`
//! holds its palette, type, frame rate, technique, motion rules, signature moves, the elements to make, what
//! to avoid and what to check on the frames. `library/looks/lookkit.js` is the drawing kit every look leans on
//! (seeded noise, line boil, draw-on strokes, hatching, halftone, paper, film damage, pixel buffers and a small
//! flat-shaded 3D), all pure functions of their inputs so any frame in any order matches.
//!
//! `look_apply` (and `look=` on hub_new_film / design_new) copies the kit and the look's fonts into the film,
//! links them from its page, and records the look in `.videohub/project.json`, so the in-app assistant keeps
//! working in the same look.
use crate::config::Config;
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

/// The families, in the order the list shows them.
pub const FAMILIES: &[(&str, &str)] = &[
    ("hand-drawn", "Lines drawn by a hand: marker, pencil, chalk, ballpoint, ink, wash, crayon. Strokes draw on, lines boil."),
    ("paper-craft", "Paper, cloth and clay made by hand and moved on threes: cut paper, pop-ups, shadow puppets, plasticine."),
    ("print", "Printmaking: woodcut, engraving, silkscreen, woodblock, art deco, stained glass. Flat inks, carved marks."),
    ("toon-vector", "Cartoon and flat vector: geometric explainers, dusk anime, stick people, space explainers, Memphis sets."),
    ("screen-science", "Instruments and screens: circuit boards, microscopes, wireframe HUDs, pixel RPGs, lidar points."),
    ("dimensional", "3D drawn in canvas 2D (LK.render3d): low-poly worlds, bricks, glass, retro consoles, voxels, maps, exploded views."),
    ("cinema", "Old film stock: silent-era intertitles, newsreels. Gate weave, flicker, scratches."),
    ("info", "Information first: stickers, geometry proofs, a rising line graph."),
    ("quiet-minimal", "Pure black, hairlines, one dot, one lowercase line."),
    ("abstract", "No subject but motion: goo, vector fields, particles."),
    ("art-ancient", "Art before the Renaissance: cave ochre, tomb registers, black-figure vases, mosaics, illuminated pages, ink splash, cave murals, Persian miniatures, early frescoes."),
    ("art-masters", "Painting from the Renaissance to the turn of the century: sfumato, chiaroscuro, baroque ceilings, Venetian light, impressionist dabs, impasto swirls, symbolist gold, pointillism (LK.brush)."),
    ("art-modern", "The modern century and the digital eras: art nouveau, cubism, primary grids, constructivism, pop dots, cut-outs, surreal dreams, 8-bit, early CG, Y2K malls."),
    ("animation", "Animation-studio manners: hand-painted meadows, anime light, rubber-hose cartoons, sitcom wobble, paper-doll towns, soft CG, shadow-leather lanterns."),
    ("video-grammar", "How explainers and video essays move: black proofs, keynote glass, data charts, scale zooms, evidence boards, scroll boards, cut-and-hold, kinetic type, host explainers."),
];

/// The rules every look shares, returned with each look so they are never missing from the context.
pub const RULES: &str = "\
1. The film contract wins over the look: every visible thing inside its own el() / KE.text / KE.puppet with an English id and label (only a full-frame background such as paper, a board or a sky may stay outside); the picture is a pure function of t; READY after fonts and assets; VH_SCENES labels the timeline.
2. Load the look's fonts before the first frame: in the loader, `await document.fonts.ready; if (window.LK) await LK.loadFonts();` (look_apply patches the starter for you). Use the font families named in the look's `fonts_css`.
3. Hand-made looks are NOT smooth: animate on held time (LK.step(t, 12) on twos, LK.step(t, 8) on threes) and boil lines with a seed of LK.boil(t, fps, 3). Never use Math.random or a frame counter you keep yourself.
4. Keep the look's palette. A new colour must be a shade (LK.shade / LK.mix) of one in the palette. One accent at a time.
5. Make the look's `signature` moves visible in the first two seconds and keep them to the end; they are what makes it read as this look. Don't mix two looks' signatures in one film; to change look, change scene with a cut.
6. Reusable things (characters, props, devices, icons) become puppets (puppet_list first, puppet_save new ones, KE.puppet), drawn in the look's technique, so the person can reuse them.
7. Text: few words on screen, inside the platform's safe area, out of the caption band when the film has captions. Every number, fact and scale must be true; when it is illustrative, say so on screen.
8. Original work only: the look describes a technique, not someone's property. Never copy a channel's, studio's or game's characters, mascots, logos, textures or shots, and never name them on screen. Art looks give a period's manner (marks, palette, composition): paint new subjects in it, never redraw a known artwork or a signature.
9. Look before you hand over: hub_live (fix checks.not_editable and checks.leftovers), then hub_frame at the look's `check` moments and compare with its `check` list; then STOP for the person's notes.
10. Performance: a frame should draw in well under a second. Cache nothing that changes the picture; offscreen canvases from LK.buffer are fine. Keep particles under ~4000 and 3D faces under ~3000.";

/// The kit's surface, one line per helper, so the model can use it without opening lookkit.js.
pub const KIT: &str = "\
window.LK (lookkit.js), every helper pure:
time: step(t, fps) held time · boil(t, fps, n) redraw index · prog(t, a, b) · ease.{out,in,inOut,back,elastic,bounce,steps} · land(t, a, b) overshoot 0..1
random: hash(a, b, c) · rng(seed)() stream · noise1(x, seed) · noise2(x, y, seed) · fbm(x, y, seed, oct)
points: ellipsePts(cx, cy, rx, ry, n) · linePts(x1, y1, x2, y2, n) · resample(pts, step, closed) · wobble(pts, seed, amp, wave) · partial(pts, k) -> {pts, tip} · pathLen
strokes: poly(g, pts, close) · smoothPoly(g, pts, close) · drawOn(g, pts, k, {color, width, pen(tip)}) · sketchLine(g, pts, seed, {color, width, amp, passes})
fills: scribble(g, clipFn, box, {color, width, gap, angle, seed}) · hatch(g, clipFn, box, {spacing, angle, tone | toneAt(x, y)}) · halftone(g, box, toneAt, {cell, angle, shape}) · bayer(x, y)
surfaces: paper(g, W, H, {color, grain, fibres, seed}) · grain(g, W, H, t, {amount, fps}) · vignette(g, W, H, {strength}) · filmDamage(g, W, H, t, {fps, scratches, dust, flicker}) · weave(t, fps, amp) -> {x, y} · scanlines(g, W, H) · glow(g, draw, {color, blur})
pixel: pixel(g, W, H, lowW, lowH, px => draw, {palette, dither}) nearest-neighbour upscale, palette snap
3D: camera({pos, look, fov, ortho}, W, H) · box(F, [x, y, z], [w, h, d], color) · lathe(F, [[r, y]...], n, color, origin) · face(F, pts3, color) · rotY(p, a, o) · rotX · render3d(g, F, cam, {light, ambient, outline, fog})
paint: brush(g, box, colourAt(x, y) | canvas, {gap, len, width, angleAt(x, y), seed, alpha}) stroke field · mosaic(g, box, colourAt | canvas, {tile, grout, gap, angleAt, seed}) stones, layout cached
explainer timing: spring(dt, d, bounce) settle 0..1 · logZoom(z0, z1, k) geometric zoom · typed(str, t, t0, cps) typewriter substring · count(t, a, b, from, to, dec) number that lands
colour: rgb(hex) · hex([r, g, b]) · shade(hex, k) · mix(a, b, k) · alpha(hex, a)
type: fitText(g, str, maxW, px, weight, family) -> px · pill(g, x, y, str, {px, bg, color}) -> box · loadFonts()";

fn dir() -> PathBuf {
    library_dir().join("looks")
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn ids() -> Vec<String> {
    let Ok(rd) = std::fs::read_dir(dir()) else { return vec![] };
    let mut v: Vec<String> = rd.flatten().filter_map(|e| e.file_name().to_string_lossy().strip_suffix(".json").map(|s| s.to_string())).filter(|s| valid_id(s)).collect();
    v.sort();
    v
}

pub fn load(id: &str) -> Option<Value> {
    if !valid_id(id) {
        return None;
    }
    read_json(&dir().join(format!("{id}.json"))).ok()
}

/// One row per look, grouped by family in FAMILIES order.
/// Up to five colours of a look's palette, for a swatch row in the app.
fn swatches(p: &Value) -> Vec<String> {
    let all: Vec<&Value> = match p {
        Value::Object(m) => m.values().collect(),
        Value::Array(a) => a.iter().collect(),
        _ => vec![],
    };
    all.into_iter().filter_map(|c| c.as_str()).filter(|c| c.starts_with('#')).take(5).map(|c| c.to_string()).collect()
}

pub fn list(family: Option<&str>, query: Option<&str>) -> Vec<Value> {
    let q = query.map(|s| s.to_lowercase());
    let mut rows: Vec<(usize, Value)> = vec![];
    for id in ids() {
        let Some(v) = load(&id) else { continue };
        let fam = jsd(&v, "family", "");
        if family.is_some_and(|f| f != fam) {
            continue;
        }
        if let Some(q) = &q {
            let hay = format!("{id} {} {} {} {fam}", jsd(&v, "_name", ""), jsd(&v, "_about", ""), jsd(&v, "best_for", "")).to_lowercase();
            if !q.split_whitespace().all(|w| hay.contains(w)) {
                continue;
            }
        }
        let order = FAMILIES.iter().position(|(f, _)| *f == fam).unwrap_or(FAMILIES.len());
        rows.push((order, json!({"id": id, "name": v["_name"], "family": fam, "about": v["_about"], "best_for": v["best_for"], "bg": v["canvas"]["bg"], "palette": swatches(&v["palette"])})));
    }
    rows.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| jsd(&a.1, "id", "").cmp(jsd(&b.1, "id", ""))));
    rows.into_iter().map(|r| r.1).collect()
}

/// family name, weight and style for a font file in library/fonts
fn face_of(file: &str) -> Option<(&'static str, u16, &'static str)> {
    let stem = file.strip_suffix(".ttf").or_else(|| file.strip_suffix(".otf"))?;
    let (fam, rest): (&str, &str) = match stem {
        s if s.starts_with("Caveat-") => ("Caveat", &s[7..]),
        s if s.starts_with("Inter-") => ("Inter", &s[6..]),
        s if s.starts_with("JetBrainsMono-") => ("JetBrains Mono", &s[14..]),
        s if s.starts_with("Montserrat-") => ("Montserrat", &s[11..]),
        s if s.starts_with("Oswald-") => ("Oswald", &s[7..]),
        "fira-sans-800" => return Some(("Fira Sans", 800, "normal")),
        "fsec-600" => return Some(("Fira Sans Extra Condensed", 600, "normal")),
        "fsec-600i" => return Some(("Fira Sans Extra Condensed", 600, "italic")),
        "fsec-800" => return Some(("Fira Sans Extra Condensed", 800, "normal")),
        "plex-mono-500" => return Some(("IBM Plex Mono", 500, "normal")),
        _ => return None,
    };
    let w = match rest {
        "Thin" => 100, "ExtraLight" => 200, "Light" => 300, "Regular" => 400, "Medium" => 500, "SemiBold" => 600,
        "Bold" => 700, "ExtraBold" => 800, "Black" => 900, _ => 400,
    };
    Some((fam, w, "normal"))
}

/// The @font-face rules for a look's fonts (paths relative to the page: fonts/<file>).
fn fonts_css(look: &Value) -> (String, Vec<String>, Vec<&'static str>) {
    let mut css = String::from("/* the look's fonts, copied from Linnea's library by look_apply */\n");
    let mut files = vec![];
    let mut fams: Vec<&'static str> = vec![];
    for f in ja(look, "fonts").iter().filter_map(|x| x.as_str()) {
        let Some((fam, w, style)) = face_of(f) else { continue };
        css.push_str(&format!("@font-face {{ font-family: \"{fam}\"; src: url(\"fonts/{f}\"); font-weight: {w}; font-style: {style}; font-display: block; }}\n"));
        files.push(f.to_string());
        if !fams.contains(&fam) {
            fams.push(fam);
        }
    }
    (css, files, fams)
}

/// Everything a model needs to work in the look: the look itself, the shared rules and the kit.
pub fn guide(id: &str) -> Result<Value> {
    let mut v = load(id).ok_or_else(|| anyhow!("no look '{id}'. `looks` lists them ({} in all).", ids().len()))?;
    let (_, _, fams) = fonts_css(&v);
    v["id"] = json!(id);
    v["fonts_css"] = json!(fams);
    Ok(json!({"look": v, "rules": RULES, "kit": KIT, "apply": format!("look_apply film=<id> look={id} (or hub_new_film / design_new with look={id}) copies lookkit.js and the fonts in and links them from the page")}))
}

/// A short paragraph about the film's look, for the in-app assistant.
pub fn brief(id: &str) -> Option<String> {
    let v = load(id)?;
    let list = |k: &str| ja(&v, k).iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(" | ");
    let palette = v["palette"].as_object().map(|m| m.iter().map(|(k, c)| format!("{k} {}", c.as_str().unwrap_or(""))).collect::<Vec<_>>().join(", ")).unwrap_or_default();
    Some(format!(
        "The film is made in the look `{id}` ({}): {}\nPalette: {palette}.\nFrame rate: {}.\nTechnique: {}\nMotion: {}\nSignature (keep it): {}\nAvoid: {}\nThe drawing kit window.LK (lookkit.js) is loaded; `look name={id}` returns the full look, the shared rules and the kit's functions. Keep every change in this look.\n",
        jsd(&v, "_name", id), jsd(&v, "_about", ""), jsd(&v, "frame_rate", ""), list("technique"), list("motion"), list("signature"), list("avoid")
    ))
}

/// Put `snippet` before the first match of any needle, once.
fn insert_before(html: &str, needles: &[&str], snippet: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let at = needles.iter().filter_map(|n| lower.find(n)).min()?;
    Some(format!("{}{}{}", &html[..at], snippet, &html[at..]))
}

/// Link look.css and lookkit.js from the page (before the film's own script), once.
fn link_page(page: &Path) -> Result<bool> {
    let mut html = std::fs::read_to_string(page)?;
    let mut changed = false;
    if !html.contains("look.css") {
        html = insert_before(&html, &["</head>", "<body", "<script"], "<link rel=\"stylesheet\" href=\"look.css\">\n").ok_or_else(|| anyhow!("{} has no <head>, <body> or <script> to link the look from", page.display()))?;
        changed = true;
    }
    if !html.contains("lookkit.js") {
        html = insert_before(&html, &["<script"], "<script src=\"lookkit.js\"></script>\n").ok_or_else(|| anyhow!("{} has no <script> tag; add <script src=\"lookkit.js\"></script> before the film's script", page.display()))?;
        changed = true;
    }
    if changed {
        std::fs::write(page, html)?;
    }
    Ok(changed)
}

/// Wait for the look's fonts in the starter's loader (film.js / design.js), once.
fn patch_loader(dir: &Path) -> Vec<String> {
    let mut out = vec![];
    for name in ["film.js", "design.js"] {
        let p = dir.join(name);
        let Ok(s) = std::fs::read_to_string(&p) else { continue };
        if s.contains("LK.loadFonts") {
            continue;
        }
        let needle = "await document.fonts.ready;";
        if s.contains(needle) && std::fs::write(&p, s.replacen(needle, "await document.fonts.ready; if (window.LK) await window.LK.loadFonts();", 1)).is_ok() {
            out.push(name.to_string());
        }
    }
    out
}

/// Bring a look into a film or design folder: the kit, the fonts, the links, the record in project.json.
pub fn apply(cfg: &Config, film_key: &str, id: &str) -> Result<Value> {
    let look = load(id).ok_or_else(|| anyhow!("no look '{id}'. `looks` lists them."))?;
    let f = crate::film::open(cfg, film_key)?;
    if crate::cppfilm::is_cpp(&f) {
        bail!("{} is written in C++: a look's drawing kit (window.LK) is JavaScript. Read `look name={id}` and follow its palette, type and motion in film.cpp by hand", f.id);
    }
    let info = crate::film::info(cfg, &f);
    let page = f.dir.join(jsd(&info, "page", "index.html"));
    if !page.is_file() {
        bail!("the film has no page {} to link the look from", page.display());
    }
    let mut added = vec![];
    std::fs::copy(dir().join("lookkit.js"), f.dir.join("lookkit.js"))?;
    added.push("lookkit.js".to_string());
    let (css, files, fams) = fonts_css(&look);
    if !files.is_empty() {
        std::fs::create_dir_all(f.dir.join("fonts"))?;
    }
    for file in &files {
        let to = f.dir.join("fonts").join(file);
        if !to.exists() {
            std::fs::copy(library_dir().join("fonts").join(file), &to)?;
            added.push(format!("fonts/{file}"));
        }
    }
    std::fs::write(f.dir.join("look.css"), css)?;
    added.push("look.css".to_string());
    let linked = link_page(&page)?;
    let patched = patch_loader(&f.dir);
    let pj = f.dir.join(".videohub").join("project.json");
    let mut m = read_json_or(&pj, json!({}));
    m["look"] = json!(id);
    write_json(&pj, &m)?;
    let bg = jsd(&look["canvas"], "bg", "");
    Ok(json!({
        "film": f.id, "look": id, "name": look["_name"], "files": added, "page_linked": linked, "loader_patched": patched, "font_families": fams,
        "guide": guide(id)?,
        "next": format!("write the film in this look: follow `guide.look` (technique, motion, signature, elements) and `guide.rules`; paint the background {bg}; use window.LK from lookkit.js; replace the starter's placeholders; then hub_live and hub_frame at the look's `check` moments"),
    }))
}

// ---------- tools ----------

fn t_looks(_c: &Ctx, a: &Value) -> Result<Value> {
    let fam = js(a, "family").filter(|s| !s.is_empty());
    if let Some(f) = fam {
        if !FAMILIES.iter().any(|(x, _)| *x == f) {
            bail!("no family '{f}'. Families: {}", FAMILIES.iter().map(|x| x.0).collect::<Vec<_>>().join(", "));
        }
    }
    let rows = list(fam, js(a, "query").filter(|s| !s.is_empty()));
    Ok(json!({
        "looks": rows,
        "families": FAMILIES.iter().map(|(id, about)| json!({"id": id, "about": about})).collect::<Vec<_>>(),
        "note": "looks are the main presets for FILMS and DESIGNS written as code (reels from footage use `styles`). Pick by the content and the voice's mood, then `look name=<id>` for the full look, the shared rules and the drawing kit, and `look_apply film=<id> look=<id>` (or hub_new_film / design_new look=<id>) to bring it in.",
    }))
}

fn t_look(_c: &Ctx, a: &Value) -> Result<Value> {
    let id = js(a, "name").or_else(|| js(a, "look")).ok_or_else(|| anyhow!("`name` is a look id from `looks`"))?;
    guide(id)
}

fn t_apply(c: &Ctx, a: &Value) -> Result<Value> {
    let film = js(a, "film").or_else(|| js(a, "design")).ok_or_else(|| anyhow!("`film` is the film or design id"))?;
    let id = js(a, "look").or_else(|| js(a, "name")).ok_or_else(|| anyhow!("`look` is a look id from `looks`"))?;
    apply(&c.cfg, film, id)
}

pub const TOOLS: &[Tool] = &[
    Tool { name: "looks", desc: "The looks: main presets for films and designs written as code, 109 visual languages in fifteen families (hand-drawn, paper-craft, print, toon-vector, screen-science, dimensional, cinema, info, quiet-minimal, abstract, art-ancient, art-masters, art-modern, animation, video-grammar), from marker boards and woodcuts to pixel RPGs, low-poly 3D, painters' manners from cave ochre to pointillism, and explainer grammars. Filter by family or words.", params: &[("family", "string", "Family id"), ("query", "string", "Words to match in name, about and best-for")], long: false, app_only: false, run: t_looks },
    Tool { name: "look", desc: "One look in full: palette, type, frame rate, technique, motion, signature moves, the elements to make, what to avoid, what to check on the frames, plus the rules every look shares and the drawing kit (window.LK) it uses. Read it before writing a film in that look.", params: &[("name!", "string", "Look id from `looks`")], long: false, app_only: false, run: t_look },
    Tool { name: "look_apply", desc: "Bring a look into a film or design: copies lookkit.js (the drawing kit) and the look's fonts into its folder, links them from the page, makes the loader wait for the fonts, and records the look in its project so the assistant keeps to it. Returns the full look guide.", params: &[("film!", "string", "Film or design id"), ("look!", "string", "Look id from `looks`")], long: false, app_only: false, run: t_apply },
];

#[cfg(test)]
mod tests {
    #[test]
    fn the_reel_assistant_cannot_reach_looks() {
        for t in super::TOOLS {
            assert!(!crate::tools::reel_tool(t), "{} must stay out of the reel assistant", t.name);
        }
    }

    use super::*;

    #[test]
    fn every_look_is_complete_and_its_fonts_exist() {
        let all = ids();
        assert!(all.len() >= 40, "only {} looks", all.len());
        for id in &all {
            let v = load(id).unwrap_or_else(|| panic!("{id} does not parse"));
            for k in ["_name", "_about", "family", "best_for", "frame_rate", "sound"] {
                assert!(!jsd(&v, k, "").is_empty(), "{id}: {k} missing");
            }
            for k in ["technique", "motion", "signature", "elements", "kit", "avoid", "check"] {
                assert!(!ja(&v, k).is_empty(), "{id}: {k} empty");
            }
            assert!(FAMILIES.iter().any(|(f, _)| *f == jsd(&v, "family", "")), "{id}: unknown family");
            assert!(v["palette"].as_object().is_some_and(|m| m.values().all(|c| c.as_str().is_some_and(|s| s.starts_with('#') && s.len() == 7))), "{id}: palette");
            for f in ja(&v, "fonts").iter().filter_map(|x| x.as_str()) {
                assert!(face_of(f).is_some(), "{id}: font {f} has no face mapping");
                assert!(library_dir().join("fonts").join(f).is_file(), "{id}: font {f} missing");
            }
            let kit = std::fs::read_to_string(dir().join("lookkit.js")).unwrap();
            for k in ja(&v, "kit").iter().filter_map(|x| x.as_str()) {
                let name = k.split('.').next().unwrap();
                assert!(kit.contains(&format!("{name},")) || kit.contains(&format!("{name}:")) || kit.contains(&format!(" {name} ")), "{id}: kit helper {k} not in lookkit.js");
            }
            assert!(brief(id).is_some());
        }
    }

    #[test]
    fn links_once() {
        let d = std::env::temp_dir().join(format!("linnea-look-link-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let p = d.join("index.html");
        std::fs::write(&p, "<html><head><title>x</title></head><body><canvas></canvas><script src=\"film.js\"></script></body></html>").unwrap();
        assert!(link_page(&p).unwrap());
        assert!(!link_page(&p).unwrap());
        let s = std::fs::read_to_string(&p).unwrap();
        assert_eq!(s.matches("lookkit.js").count(), 1);
        assert!(s.find("lookkit.js").unwrap() < s.find("film.js").unwrap());
        assert!(s.find("look.css").unwrap() < s.find("</head>").unwrap());
        let _ = std::fs::remove_dir_all(&d);
    }
}
