//! Your own fonts: a font file dropped on the frame (or picked, or named by an agent) is kept in Linnea's font
//! folder (`fonts` in the data folder), so every film, design and reel can use it, and copied into the film it was
//! dropped on: its `fonts/` folder, with an `@font-face` rule in a block of the page Linnea keeps
//! (`<style id="linnea-fonts">`). The page starts loading those faces at once, so `await document.fonts.ready`
//! in the loader waits for them and the first frame is drawn in the right letters. Captions (libass) find the
//! .ttf and .otf files of the same folder.
use crate::config::data_dir;
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use base64::Engine;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

const EXTS: &[&str] = &["ttf", "otf", "woff", "woff2"];
const START: &str = "<style id=\"linnea-fonts\">";
const END: &str = "</script><!-- /linnea-fonts -->";

/// Linnea's own font folder, for the fonts a person added.
pub fn user_fonts_dir() -> PathBuf {
    data_dir().join("fonts")
}

/// One face of a font file: the family CSS selects it by, its weight and whether it is italic.
#[derive(Clone, Debug, PartialEq)]
pub struct Face {
    pub family: String,
    pub weight: u16,
    pub italic: bool,
    pub file: String,
}

fn ext_of(name: &str) -> String {
    Path::new(name).extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

/// Weight and slant from a file name such as `Grotesk-SemiBoldItalic.woff2`.
fn from_name(stem: &str) -> (String, u16, bool) {
    const W: &[(&str, u16)] = &[
        ("extralight", 200), ("ultralight", 200), ("semibold", 600), ("demibold", 600), ("extrabold", 800), ("ultrabold", 800), ("thin", 100), ("hairline", 100), ("light", 300),
        ("regular", 400), ("book", 400), ("normal", 400), ("medium", 500), ("bold", 700), ("heavy", 900), ("black", 900),
    ];
    let low = stem.to_ascii_lowercase();
    let italic = low.contains("italic") || low.contains("oblique");
    let weight = W.iter().find(|(k, _)| low.contains(k)).map(|(_, w)| *w).unwrap_or(400);
    // the family is the part before the style words: "Grotesk-SemiBold" → "Grotesk", "My_Font Bold" → "My Font"
    let mut fam = stem.split(['-', ',']).next().unwrap_or(stem).replace('_', " ");
    for word in ["Italic", "Oblique", "Regular", "Bold", "Light", "Medium", "Black", "Thin", "Variable", "VariableFont"] {
        if let Some(i) = fam.rfind(&format!(" {word}")) {
            fam.truncate(i);
        }
    }
    let fam = fam.trim().to_string();
    (if fam.is_empty() { stem.to_string() } else { fam }, weight, italic)
}

/// What a font file holds. TrueType and OpenType files are read; web fonts (WOFF, WOFF2) are packed, so their
/// family comes from the file name unless one is given.
pub fn describe(bytes: &[u8], file_name: &str) -> Result<Face> {
    let ext = ext_of(file_name);
    if !EXTS.contains(&ext.as_str()) {
        bail!("{file_name}: a font is a .ttf, .otf, .woff or .woff2 file");
    }
    let stem = Path::new(file_name).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    match ext.as_str() {
        "woff" | "woff2" => {
            let sig: &[u8] = if ext == "woff" { b"wOFF" } else { b"wOF2" };
            if !bytes.starts_with(sig) {
                bail!("{file_name} is not a {} font", ext.to_uppercase());
            }
            let (family, weight, italic) = from_name(&stem);
            Ok(Face { family, weight, italic, file: file_name.into() })
        }
        _ => {
            let face = ttf_parser::Face::parse(bytes, 0).map_err(|e| anyhow!("{file_name} is not a font that can be read: {e}"))?;
            let name = |id: u16| face.names().into_iter().filter(|n| n.name_id == id && n.is_unicode()).find_map(|n| n.to_string()).filter(|s| !s.trim().is_empty());
            let family = name(16).or_else(|| name(1)).unwrap_or_else(|| from_name(&stem).0);
            Ok(Face { family, weight: face.weight().to_number(), italic: face.is_italic() || face.style() == ttf_parser::Style::Oblique, file: file_name.into() })
        }
    }
}

fn safe_name(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' }).collect();
    s.trim_start_matches('.').to_string()
}

/// Write `bytes` into `dir` as `name`, unless the same file is already there; a different file of that name
/// gets a number. Returns the name used.
fn keep(dir: &Path, name: &str, bytes: &[u8]) -> Result<String> {
    std::fs::create_dir_all(dir)?;
    let safe = safe_name(name);
    let (stem, ext) = (Path::new(&safe).file_stem().unwrap_or_default().to_string_lossy().to_string(), ext_of(&safe));
    for n in 0..100 {
        let cand = if n == 0 { safe.clone() } else { format!("{stem}-{n}.{ext}") };
        let p = dir.join(&cand);
        match std::fs::read(&p) {
            Ok(old) if old == bytes => return Ok(cand),
            Ok(_) => continue,
            Err(_) => {
                std::fs::write(&p, bytes)?;
                return Ok(cand);
            }
        }
    }
    bail!("too many fonts named {safe}")
}

fn css_str(s: &str) -> String {
    s.replace('\\', "").replace('"', "").replace(['<', '>', '\n', '\r'], "")
}

fn format_of(file: &str) -> &'static str {
    match ext_of(file).as_str() {
        "woff2" => "woff2",
        "woff" => "woff",
        "otf" => "opentype",
        _ => "truetype",
    }
}

/// The fonts a page folder holds in `fonts/fonts.json` (written here), each with its face.
fn page_fonts(dir: &Path) -> Vec<Face> {
    let v = read_json_or(&dir.join("fonts").join("fonts.json"), json!([]));
    v.as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| {
                    let file = js(x, "file")?.to_string();
                    dir.join("fonts").join(&file).is_file().then(|| Face { family: jsd(x, "family", "").into(), weight: x["weight"].as_u64().unwrap_or(400) as u16, italic: jb(x, "italic") == Some(true), file })
                })
                .collect()
        })
        .unwrap_or_default()
}

fn face_json(f: &Face) -> Value {
    json!({"family": f.family, "weight": f.weight, "italic": f.italic, "file": f.file, "css": format!("\"{}\"", css_str(&f.family))})
}

/// The way from a page (index.html, web/index.html…) back to the folder that holds `fonts/`.
pub fn up_from(page: &str) -> String {
    "../".repeat(page.replace('\\', "/").matches('/').count())
}

/// The block Linnea keeps in a page: one @font-face per font, and a line that starts loading them at once.
/// `up` leads from the page to the folder that holds `fonts/` ("" for a page at the top).
pub fn block_at(faces: &[Face], up: &str) -> String {
    let mut s = String::from(START);
    s.push('\n');
    for f in faces {
        s.push_str(&format!(
            "@font-face {{ font-family: \"{}\"; src: url(\"{}fonts/{}\") format(\"{}\"); font-weight: {}; font-style: {}; font-display: block; }}\n",
            css_str(&f.family),
            up.replace('"', ""),
            f.file.replace('"', ""),
            format_of(&f.file),
            f.weight,
            if f.italic { "italic" } else { "normal" }
        ));
    }
    s.push_str("</style><script>/* fonts added in Linnea (font_add): start loading them so document.fonts.ready waits for them */\n");
    s.push_str("if (document.fonts) document.fonts.forEach(function (f) { f.load().catch(function () {}); });\n");
    s.push_str(END);
    s
}

/// The block for a page at the top of its folder.
pub fn block(faces: &[Face]) -> String {
    block_at(faces, "")
}

/// Put `blk` into the page: in place of the old block, or at the end of <head> (else the start of the page).
pub fn put_block(html: &str, blk: &str) -> String {
    if let (Some(a), Some(b)) = (html.find(START), html.find(END)) {
        if b > a {
            return format!("{}{}{}", &html[..a], blk, &html[b + END.len()..]);
        }
    }
    let lower = html.to_ascii_lowercase();
    if let Some(i) = lower.find("</head>") {
        return format!("{}{}\n{}", &html[..i], blk, &html[i..]);
    }
    let at = lower.find("<body").or_else(|| lower.find("<script")).unwrap_or(0);
    format!("{}{}\n{}", &html[..at], blk, &html[at..])
}

/// Bring a font into a page folder: the file into `fonts/`, its face into fonts.json and the page's block.
pub fn add_to_page(dir: &Path, page: &str, bytes: &[u8], face: &Face) -> Result<Face> {
    let fdir = dir.join("fonts");
    let file = keep(&fdir, &face.file, bytes)?;
    let face = Face { file, ..face.clone() };
    let mut all = page_fonts(dir);
    all.retain(|f| f.file != face.file && !(f.family == face.family && f.weight == face.weight && f.italic == face.italic));
    all.push(face.clone());
    write_json(&fdir.join("fonts.json"), &json!(all.iter().map(face_json).collect::<Vec<_>>()))?;
    let p = dir.join(page);
    let html = std::fs::read_to_string(&p).map_err(|e| anyhow!("{}: {e}", fwd(&p)))?;
    let next = put_block(&html, &block_at(&all, &up_from(page)));
    if next != html {
        std::fs::write(&p, next)?;
    }
    Ok(face)
}

/// The family, weight and style a library font was added under (when they were given instead of the file's own).
fn meta_path(file: &str) -> PathBuf {
    user_fonts_dir().join(format!("{file}.json"))
}
fn with_meta(mut f: Face) -> Face {
    let m = read_json_or(&meta_path(&f.file), json!({}));
    if let Some(fam) = js(&m, "family").filter(|s| !s.is_empty()) {
        f.family = fam.to_string();
    }
    if let Some(w) = m["weight"].as_u64() {
        f.weight = w as u16;
    }
    if let Some(i) = jb(&m, "italic") {
        f.italic = i;
    }
    f
}

/// The fonts in Linnea's own font folder.
pub fn library() -> Vec<Face> {
    let mut v = vec![];
    if let Ok(rd) = std::fs::read_dir(user_fonts_dir()) {
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if !EXTS.contains(&ext_of(&name).as_str()) {
                continue;
            }
            if let Ok(b) = std::fs::read(e.path()) {
                if let Ok(f) = describe(&b, &name) {
                    v.push(with_meta(f));
                }
            }
        }
    }
    v.sort_by(|a, b| a.family.to_lowercase().cmp(&b.family.to_lowercase()).then(a.weight.cmp(&b.weight)).then(a.italic.cmp(&b.italic)));
    v
}

/// The page folder a call names: a film or design (`film`), or a footage reel's layer page (`project`, `reel`).
fn target(c: &Ctx, a: &Value) -> Result<Option<(PathBuf, String)>> {
    if let Some(id) = js(a, "film").filter(|s| !s.is_empty()) {
        let f = crate::film::open(&c.cfg, id)?;
        let info = crate::film::info(&c.cfg, &f);
        return Ok(Some((f.dir.clone(), jsd(&info, "page", "index.html").to_string())));
    }
    if let Some(pid) = js(a, "project").filter(|s| !s.is_empty()) {
        let p = crate::project::Project::open(&c.cfg, pid)?;
        let rid = p.rid(js(a, "reel"));
        let d = crate::layers::dir(&p, &rid);
        if !d.join("index.html").is_file() {
            bail!("the reel has no layer page yet: open it in the editor once (reel_layers)");
        }
        return Ok(Some((d, "index.html".into())));
    }
    Ok(None)
}

fn t_font_add(c: &Ctx, a: &Value) -> Result<Value> {
    let (name, bytes) = if let (Some(n), Some(data)) = (js(&a["upload"], "name"), js(&a["upload"], "data")) {
        let b = data.split_once("base64,").map(|x| x.1).unwrap_or(data);
        (n.to_string(), base64::engine::general_purpose::STANDARD.decode(b.trim())?)
    } else if let Some(f) = js(a, "file").filter(|s| !s.is_empty()) {
        let p = PathBuf::from(f);
        let n = p.file_name().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
        // a font of the library by its file name, or a file on this computer
        let lib = user_fonts_dir().join(safe_name(&n));
        let src = if !p.is_absolute() && lib.is_file() { lib } else { p };
        (n, std::fs::read(&src).map_err(|e| anyhow!("{f}: {e}"))?)
    } else {
        bail!("give `file` (a font file, or the name of one in the library: font_list) or `upload` {{name, data}}");
    };
    if bytes.len() > 40 << 20 {
        bail!("{name} is too big for a font ({} MB)", bytes.len() >> 20);
    }
    let mut face = describe(&bytes, &name)?;
    face.file = keep(&user_fonts_dir(), &name, &bytes)?;
    // what the library already knows of this file (a family or weight given when it was added)
    face = with_meta(face);
    let fam = js(a, "family").map(str::trim).filter(|s| !s.is_empty());
    let w = a["weight"].as_u64();
    if fam.is_some() || w.is_some() {
        if let Some(fam) = fam {
            face.family = fam.to_string();
        }
        if let Some(w) = w {
            face.weight = w.clamp(1, 1000) as u16;
        }
        write_json(&meta_path(&face.file), &json!({"family": face.family, "weight": face.weight, "italic": face.italic}))?;
    }
    crate::fonts::forget();
    let mut out = face_json(&face);
    out["library"] = json!(fwd(&user_fonts_dir().join(&face.file)));
    if let Some((dir, page)) = target(c, a)? {
        let f = add_to_page(&dir, &page, &bytes, &face)?;
        // from the page's own folder (a page in web/ reaches the film's fonts/ through ../)
        out["page_file"] = json!(format!("{}fonts/{}", up_from(&page), f.file));
        out["note"] = json!(format!("In the film's code write ctx.font = `700 64px \"{}\"` (or the layer's font: \"{}\"); the page loads it before the first frame.", css_str(&face.family), css_str(&face.family)));
    } else {
        out["note"] = json!("Kept in the font library. Bring it into a film with font_add film=<id> file=<this file name>.");
    }
    Ok(out)
}

fn t_font_list(c: &Ctx, a: &Value) -> Result<Value> {
    let lib: Vec<Value> = library().iter().map(face_json).collect();
    let mut out = json!({"library": lib, "folder": fwd(&user_fonts_dir())});
    if let Some((dir, _)) = target(c, a)? {
        out["page"] = json!(page_fonts(&dir).iter().map(face_json).collect::<Vec<_>>());
    }
    Ok(out)
}

pub const TOOLS: &[Tool] = &[
    Tool {
        name: "font_add",
        desc: "Add a font (.ttf, .otf, .woff, .woff2): it is kept in Linnea's font library, so every film, design and reel can use it, and with film= (or project= reel=) it is copied into that page's fonts/ folder with an @font-face rule Linnea keeps in the page (<style id=\"linnea-fonts\">), loaded before the first frame. Returns the CSS family to use in the code or in a layer's font.",
        params: &[
            ("file", "string", "A font file on this computer, or the file name of one in the library (font_list)"),
            ("upload", "object", "{name, data (data URL)}: a dropped file"),
            ("film", "string", "Film or design to bring it into"),
            ("project", "string", "Footage project (with reel) to bring it into"),
            ("reel", "string", "Reel id"),
            ("family", "string", "Family name to use instead of the one in the file"),
            ("weight", "number", "Weight to use instead of the one in the file (100–900)"),
        ],
        long: false,
        app_only: false,
        run: t_font_add,
    },
    Tool {
        name: "font_list",
        desc: "The fonts added to Linnea's font library (family, weight, italic, file), and with film= (or project= reel=) the ones that page has.",
        params: &[("film", "string", "Film or design"), ("project", "string", "Footage project"), ("reel", "string", "Reel id")],
        long: false,
        app_only: false,
        run: t_font_list,
    },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_give_family_weight_and_slant() {
        assert_eq!(from_name("Grotesk-SemiBoldItalic"), ("Grotesk".into(), 600, true));
        assert_eq!(from_name("My_Font Bold"), ("My Font".into(), 700, false));
        assert_eq!(from_name("Plain"), ("Plain".into(), 400, false));
        assert_eq!(from_name("Inter-ExtraLight"), ("Inter".into(), 200, false));
    }

    #[test]
    fn web_fonts_need_their_signature() {
        assert!(describe(b"wOF2rest", "A-Bold.woff2").is_ok());
        assert!(describe(b"nope", "A-Bold.woff2").is_err());
        assert!(describe(b"wOF2", "a.exe").is_err());
    }

    #[test]
    fn ttf_is_read() {
        let p = crate::util::library_dir().join("fonts").join("Inter-Bold.ttf");
        if let Ok(b) = std::fs::read(&p) {
            let f = describe(&b, "Inter-Bold.ttf").unwrap();
            assert_eq!(f.family, "Inter");
            assert_eq!(f.weight, 700);
            assert!(!f.italic);
        }
    }

    #[test]
    fn block_goes_in_once_and_is_replaced() {
        let html = "<!doctype html><html><head><title>x</title></head><body></body></html>";
        let f = Face { family: "Grotesk".into(), weight: 700, italic: false, file: "Grotesk-Bold.woff2".into() };
        let once = put_block(html, &block(&[f.clone()]));
        assert!(once.contains("font-family: \"Grotesk\"") && once.contains("format(\"woff2\")"));
        assert!(once.find(START).unwrap() < once.find("</head>").unwrap());
        let g = Face { family: "Serif".into(), weight: 400, italic: true, file: "Serif-Italic.ttf".into() };
        let twice = put_block(&once, &block(&[f, g]));
        assert_eq!(twice.matches(START).count(), 1);
        assert!(twice.contains("\"Serif\"") && twice.contains("font-style: italic"));
        assert!(twice.ends_with("</body></html>"));
    }

    #[test]
    fn same_file_is_kept_once_other_gets_a_number() {
        let d = std::env::temp_dir().join(format!("linnea-fonts-{}", fastrand::u64(..)));
        assert_eq!(keep(&d, "A.ttf", b"one").unwrap(), "A.ttf");
        assert_eq!(keep(&d, "A.ttf", b"one").unwrap(), "A.ttf");
        assert_eq!(keep(&d, "A.ttf", b"two").unwrap(), "A-1.ttf");
        let _ = std::fs::remove_dir_all(d);
    }

    #[test]
    fn a_page_in_a_folder_reaches_the_fonts() {
        assert_eq!(up_from("index.html"), "");
        assert_eq!(up_from("web/index.html"), "../");
        let f = Face { family: "Brand".into(), weight: 700, italic: false, file: "b.woff2".into() };
        assert!(block_at(&[f], "../").contains("url(\"../fonts/b.woff2\")"));
    }
}