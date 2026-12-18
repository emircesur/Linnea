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
use crate::proc::{self, Rep};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::{mpsc, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// The C++ source files a film may have (compiled: the first three).
pub const SOURCES: &[&str] = &["cpp", "cc", "cxx", "hpp", "hh", "h", "hxx", "inl", "ipp", "tpp", "inc"];
const UNITS: &[&str] = &["cpp", "cc", "cxx"];
/// Linnea's own files in a C++ film, replaced on every update.
pub const KIT: &[&str] = &["linnea.hpp", "linnea-cpp.js"];
/// The longest a film's program may run to draw every frame.
const RUN_LIMIT: Duration = Duration::from_secs(300);
/// The longest a compile may take (zig's very first one prepares its C++ library for minutes).
const COMPILE_LIMIT: Duration = Duration::from_secs(900);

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

/// The files below `d` that `keep` picks, `depth` folders down (folders that are links are not followed).
fn walk(d: &Path, depth: usize, keep: &dyn Fn(&Path) -> bool, out: &mut Vec<PathBuf>) {
    let Ok(rd) = std::fs::read_dir(d) else { return };
    let mut es: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
    es.sort();
    for p in es {
        let Ok(m) = std::fs::symlink_metadata(&p) else { continue };
        if m.is_dir() {
            if depth > 0 && p.file_name().is_some_and(|n| !n.to_string_lossy().starts_with('.')) {
                walk(&p, depth - 1, keep, out);
            }
        } else if p.is_file() && keep(&p) {
            out.push(p);
        }
    }
}

/// The film's C++ files: the folder itself, and src/ and include/ with the folders inside them.
fn sources(dir: &Path) -> Vec<PathBuf> {
    let is_src = |p: &Path| SOURCES.contains(&ext(p).as_str());
    let mut out = vec![];
    walk(dir, 0, &is_src, &mut out);
    for top in ["src", "include"] {
        // a link to a folder is not walked, src/ and include/ themselves included (unwatched names it)
        if !is_link(&dir.join(top)) {
            walk(&dir.join(top), 8, &is_src, &mut out);
        }
    }
    out
}

fn is_link(p: &Path) -> bool {
    std::fs::symlink_metadata(p).is_ok_and(|m| m.file_type().is_symlink())
}

/// Folders under src/ and include/ whose files are not watched for changes: hidden ones (a dot first), links to
/// folders, and ones more than 8 folders down. Code there still builds; an edit to it alone does not start a
/// rebuild (hub_cpp_build force=true does). Said in the build's result, so it is no surprise.
fn unwatched(dir: &Path) -> Vec<String> {
    fn go(root: &Path, d: &Path, depth: usize, out: &mut Vec<String>) {
        let Ok(rd) = std::fs::read_dir(d) else { return };
        let mut es: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
        es.sort();
        for p in es {
            let Ok(m) = std::fs::symlink_metadata(&p) else { continue };
            let link_dir = m.file_type().is_symlink() && p.is_dir();
            if !m.is_dir() && !link_dir {
                continue;
            }
            let hidden = p.file_name().is_some_and(|n| n.to_string_lossy().starts_with('.'));
            if link_dir || hidden || depth == 0 {
                if out.len() < 20 {
                    out.push(fwd(p.strip_prefix(root).unwrap_or(&p)));
                }
            } else {
                go(root, &p, depth - 1, out);
            }
        }
    }
    let mut out = vec![];
    for top in ["src", "include"] {
        if is_link(&dir.join(top)) {
            out.push(top.to_string());
        } else {
            go(dir, &dir.join(top), 8, &mut out);
        }
    }
    out
}

/// The film's font files (fonts/ and the folder itself): their widths go to the program (text measuring).
fn font_files(dir: &Path) -> Vec<PathBuf> {
    let is_font = |p: &Path| ["ttf", "otf"].contains(&ext(p).as_str());
    let mut out = vec![];
    walk(dir, 0, &is_font, &mut out);
    walk(&dir.join("fonts"), 4, &is_font, &mut out);
    out
}

fn mtime(p: &Path) -> u64 {
    std::fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// FNV-1a, 64 bits: the same on every computer and every Rust (a build's fingerprint is kept on disk).
struct Fnv(u64);
impl Fnv {
    fn new() -> Fnv {
        Fnv(0xcbf2_9ce4_8422_2325)
    }
    fn bytes(&mut self, b: &[u8]) {
        for x in b {
            self.0 ^= *x as u64;
            self.0 = self.0.wrapping_mul(0x0100_0000_01b3);
        }
        // a separator, so ("ab", "c") and ("a", "bc") differ
        self.0 ^= 0xff;
        self.0 = self.0.wrapping_mul(0x0100_0000_01b3);
    }
}

/// What the film's program is made of: every source file's name and contents (so an edit that keeps the time,
/// a file removed or renamed all count), and every font file's name, size and time.
fn fingerprint(dir: &Path) -> String {
    let mut h = Fnv::new();
    let rel = |p: &Path| fwd(p.strip_prefix(dir).unwrap_or(p));
    for p in sources(dir) {
        h.bytes(rel(&p).as_bytes());
        h.bytes(&std::fs::read(&p).unwrap_or_default());
    }
    for p in font_files(dir) {
        h.bytes(rel(&p).as_bytes());
        let len = std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        h.bytes(&len.to_le_bytes());
        h.bytes(&mtime(&p).to_le_bytes());
    }
    format!("{:016x}", h.0)
}

/// A C++ compiler Linnea can build films with.
#[derive(Clone, Debug)]
pub struct Compiler {
    /// the program
    pub prog: PathBuf,
    /// words before the file names (zig's `c++`)
    pub pre: Vec<String>,
    /// speaks MSVC's language (cl, clang-cl)
    pub msvc: bool,
    /// gcc, clang, msvc or zig
    pub kind: &'static str,
    /// where it was found: settings, CXX, PATH, Visual Studio, MSYS2, WinLibs, LLVM, Linnea's tools
    pub from: &'static str,
    /// the environment it needs (Visual Studio's, from vcvars64.bat), on top of Linnea's own
    pub env: Vec<(String, String)>,
}

impl Compiler {
    fn of(prog: PathBuf, pre: Vec<String>, from: &'static str) -> Compiler {
        let stem = prog.file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
        let msvc = stem == "cl" || stem == "clang-cl";
        // zig is a C++ compiler through its `c++` word, also when settings name the program alone
        let pre = if stem == "zig" && pre.first().map(|w| w.as_str()) != Some("c++") { std::iter::once("c++".to_string()).chain(pre).collect() } else { pre };
        let kind = if stem == "zig" { "zig" } else if msvc && stem == "cl" { "msvc" } else if stem.contains("clang") { "clang" } else { "gcc" };
        Compiler { prog, pre, msvc, kind, from, env: vec![] }
    }
    /// The name a person reads: "g++", "zig c++", "cl (Visual Studio)".
    pub fn name(&self) -> String {
        let base = self.prog.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let mut s = if self.pre.is_empty() { base } else { format!("{base} {}", self.pre.join(" ")) };
        if self.from != "PATH" && self.from != "CXX" {
            s.push_str(&format!(" ({})", self.from));
        }
        s
    }
    pub fn json(&self) -> Value {
        json!({"compiler": fwd(&self.prog), "name": self.name(), "kind": self.kind, "from": self.from, "words": self.pre, "msvc": self.msvc, "standard": "C++20"})
    }
}

/// A name or a full path, maybe with words after it ("zig c++", "C:\\LLVM\\bin\\clang++.exe").
fn named(cfg: &Config, w: &str, from: &'static str) -> Option<Compiler> {
    let w = w.trim();
    if w.is_empty() {
        return None;
    }
    if Path::new(w).is_file() {
        return Some(Compiler::of(PathBuf::from(w), vec![], from));
    }
    let mut it = w.split_whitespace().map(|s| s.to_string());
    let prog = it.next()?;
    let rest: Vec<String> = it.collect();
    let p = if Path::new(&prog).is_file() { Some(PathBuf::from(&prog)) } else { find_tool(cfg, &prog) }?;
    Some(Compiler::of(p, rest, from))
}

/// Visual Studio's build environment (vcvars64.bat), read once: cl.exe is not on PATH outside its own prompt.
#[cfg(windows)]
fn visual_studio() -> Option<Compiler> {
    static VS: OnceLock<Option<Compiler>> = OnceLock::new();
    VS.get_or_init(|| {
        let pf86 = std::env::var("ProgramFiles(x86)").unwrap_or_else(|_| "C:\\Program Files (x86)".into());
        let vswhere = Path::new(&pf86).join("Microsoft Visual Studio").join("Installer").join("vswhere.exe");
        if !vswhere.is_file() {
            return None;
        }
        let o = proc::run(proc::cmd(&vswhere).args(["-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"])).ok()?;
        let root = PathBuf::from(o.stdout.lines().next()?.trim());
        let vcvars = root.join("VC").join("Auxiliary").join("Build").join("vcvars64.bat");
        if !vcvars.is_file() {
            return None;
        }
        // run it and read the environment it leaves behind
        let o = proc::run(proc::cmd(Path::new("cmd")).arg("/d").arg("/s").arg("/c").arg(format!("\"\"{}\" >nul 2>&1 && set\"", vcvars.display()))).ok()?;
        let env: Vec<(String, String)> = o.stdout.lines().filter_map(|l| l.split_once('=')).map(|(k, v)| (k.to_string(), v.to_string())).filter(|(k, _)| !k.is_empty()).collect();
        let path = env.iter().find(|(k, _)| k.eq_ignore_ascii_case("PATH")).map(|(_, v)| v.clone())?;
        let cl = std::env::split_paths(&path).map(|d| d.join("cl.exe")).find(|p| p.is_file())?;
        let mut c = Compiler::of(cl, vec![], "Visual Studio");
        c.env = env;
        Some(c)
    })
    .clone()
}
#[cfg(not(windows))]
fn visual_studio() -> Option<Compiler> {
    None
}

/// Where the usual Windows installers put a compiler that is not on PATH: MSYS2, WinLibs (winget), LLVM.
fn windows_places() -> Vec<(PathBuf, &'static str)> {
    if !cfg!(windows) {
        return vec![];
    }
    let mut v = vec![];
    for root in ["C:\\msys64", "C:\\tools\\msys64"] {
        for sub in ["ucrt64", "mingw64", "clang64"] {
            let bin = Path::new(root).join(sub).join("bin");
            for exe in ["g++.exe", "clang++.exe"] {
                v.push((bin.join(exe), "MSYS2"));
            }
        }
    }
    if let Ok(la) = std::env::var("LOCALAPPDATA") {
        let pk = Path::new(&la).join("Microsoft").join("WinGet").join("Packages");
        if let Ok(rd) = std::fs::read_dir(&pk) {
            for e in rd.flatten() {
                if e.file_name().to_string_lossy().starts_with("BrechtSanders.WinLibs") {
                    v.push((e.path().join("mingw64").join("bin").join("g++.exe"), "WinLibs"));
                }
            }
        }
    }
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    v.push((Path::new(&pf).join("LLVM").join("bin").join("clang++.exe"), "LLVM"));
    v
}

/// The compiler: settings (cpp.compiler, a name or a full path, and cpp.flags), $CXX, the usual names on PATH,
/// then Visual Studio, MSYS2, WinLibs and LLVM where their installers put them, then zig (on PATH or downloaded into
/// Linnea's tools folder by `setup_tools what=["cpp"]`).
pub fn compiler(cfg: &Config) -> Option<Compiler> {
    if let Some(c) = named(cfg, &cfg.str("cpp.compiler"), "settings") {
        return Some(c);
    }
    if let Some(c) = std::env::var("CXX").ok().and_then(|x| named(cfg, &x, "CXX")) {
        return Some(c);
    }
    let usual: &[&str] = if cfg!(windows) { &["g++", "clang++", "cl"] } else { &["c++", "g++", "clang++"] };
    for n in usual {
        // only PATH here: Linnea's tools folder holds zig, found below
        if let Some(p) = on_path(n) {
            return Some(Compiler::of(p, vec![], "PATH"));
        }
    }
    if let Some(c) = visual_studio() {
        return Some(c);
    }
    for (p, from) in windows_places() {
        if p.is_file() {
            let mut c = Compiler::of(p, vec![], from);
            // LLVM's clang++ links with Visual Studio's libraries when they are there
            if from == "LLVM" {
                if let Some(vs) = visual_studio() {
                    c.env = vs.env;
                }
            }
            return Some(c);
        }
    }
    find_tool(cfg, "zig").map(|p| {
        let from = if crate::config::tools_dirs().iter().any(|d| p.starts_with(d)) { "Linnea's tools" } else { "PATH" };
        Compiler::of(p, vec!["c++".into()], from)
    })
}

/// The compiler, looked for at most every few seconds (the app's preview asks whether a build is due every second).
/// When the compiler was looked for, with which settings, and what was found.
type Found = Option<(Instant, String, Option<Compiler>)>;

fn compiler_soon(cfg: &Config) -> Option<Compiler> {
    static C: OnceLock<Mutex<Found>> = OnceLock::new();
    let asked = format!("{}|{}", cfg.str("cpp.compiler"), std::env::var("CXX").unwrap_or_default());
    let mut g = C.get_or_init(|| Mutex::new(None)).lock().unwrap_or_else(|e| e.into_inner());
    if let Some((at, a, c)) = g.as_ref() {
        if *a == asked && at.elapsed() < Duration::from_secs(5) {
            return c.clone();
        }
    }
    let c = compiler(cfg);
    *g = Some((Instant::now(), asked, c.clone()));
    c
}

fn flags(cfg: &Config) -> Vec<String> {
    match cfg.get("cpp.flags") {
        Some(Value::Array(a)) => a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect(),
        Some(Value::String(s)) => s.split_whitespace().map(|s| s.to_string()).collect(),
        _ => vec![],
    }
}

/// zig for this computer (setup_tools what=["cpp"]): the address and the archive's kind.
pub fn zig_download() -> Option<(&'static str, &'static str)> {
    Some(match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", "x86_64") => ("https://ziglang.org/download/0.17.1/zig-x86_64-windows-0.17.1.zip", "zip"),
        ("windows", "aarch64") => ("https://ziglang.org/download/0.17.1/zig-aarch64-windows-0.17.1.zip", "zip"),
        ("macos", "aarch64") => ("https://ziglang.org/download/0.17.1/zig-aarch64-macos-0.17.1.tar.xz", "tar.xz"),
        ("macos", "x86_64") => ("https://ziglang.org/download/0.17.1/zig-x86_64-macos-0.17.1.tar.xz", "tar.xz"),
        ("linux", "x86_64") => ("https://ziglang.org/download/0.17.1/zig-x86_64-linux-0.17.1.tar.xz", "tar.xz"),
        ("linux", "aarch64") => ("https://ziglang.org/download/0.17.1/zig-aarch64-linux-0.17.1.tar.xz", "tar.xz"),
        _ => return None,
    })
}

fn on_path(name: &str) -> Option<PathBuf> {
    let exe = if cfg!(windows) { format!("{name}.exe") } else { name.to_string() };
    std::env::split_paths(&std::env::var_os("PATH")?).map(|d| d.join(&exe)).find(|p| p.is_file())
}

const NO_COMPILER: &str = "no C++ compiler was found. The quickest: Settings > Tools > C++ compiler > Download zig, or `setup_tools what=[\"cpp\"]`, which puts zig (a whole C++ compiler in one folder, about 100 MB) into Linnea's tools folder; its very first build takes a few minutes while it prepares the C++ library, later ones take seconds. Linnea also finds Visual Studio's C++ (the \"Desktop development with C++\" workload), MSYS2's g++ (winget install MSYS2.MSYS2, then pacman -S mingw-w64-ucrt-x86_64-gcc), WinLibs (winget install BrechtSanders.WinLibs.POSIX.UCRT) and LLVM (winget install LLVM.LLVM); on macOS `xcode-select --install`; on Linux g++ or clang++ from the package manager. Or set cpp.compiler in Linnea's settings to its full path.";

// ---------- which C++ films may be built ----------

fn trust_file() -> PathBuf {
    data_dir().join("cpp-films.json")
}

fn key(dir: &Path) -> String {
    fwd(&dir.canonicalize().unwrap_or_else(|_| dir.to_path_buf()))
}

/// The film's own mark (a random word in its .videohub folder), kept with its folder in Linnea's list: a folder
/// that later takes the same place (deleted, then another film unpacked there) does not have it.
fn mark_file(dir: &Path) -> PathBuf {
    dir.join(".videohub").join("cpp").join("trust-mark")
}

fn mark(dir: &Path) -> Option<String> {
    let m = std::fs::read_to_string(mark_file(dir)).ok()?;
    let m = m.trim().to_string();
    (m.len() >= 32).then_some(m)
}

/// Which folder this is, beyond its path: on Unix its device and inode, and wherever the system keeps it, when the
/// folder was made. A copy of an allowed film (mark and all) put in its place is another folder, so it is not
/// allowed with it. Editing the allowed folder's files keeps it the same folder: that is what approval is for.
fn ident(dir: &Path) -> Option<String> {
    let m = std::fs::metadata(dir).ok()?;
    #[cfg(unix)]
    let mut id = {
        use std::os::unix::fs::MetadataExt;
        format!("{}:{}", m.dev(), m.ino())
    };
    #[cfg(not(unix))]
    let mut id = String::new();
    if let Ok(c) = m.created() {
        if let Ok(d) = c.duration_since(std::time::UNIX_EPOCH) {
            id.push_str(&format!("@{}", d.as_nanos()));
        }
    }
    (!id.is_empty()).then_some(id)
}

/// The film was made on this computer (or the person allowed it): its program may be built and run.
pub fn trusted(dir: &Path) -> bool {
    let Some(m) = mark(dir) else { return false };
    let k = key(dir);
    let id = ident(dir);
    ja(&read_json_or(&trust_file(), json!({})), "films").iter().any(|x| {
        js(x, "path") == Some(k.as_str())
            && js(x, "mark") == Some(m.as_str())
            // the same folder, not a copy of it put in its place; a record with no folder allows nothing
            && id.is_some()
            && js(x, "folder") == id.as_deref()
    })
}

/// Remember that this film's program may be built and run: a new mark in the film, and the folder with it here.
pub fn trust(dir: &Path) -> Result<()> {
    trust_as(dir, None)
}

/// Which folder an approval would be for, taken before asking the person (see trust_as).
pub fn folder_now(dir: &Path) -> Option<String> {
    ident(dir)
}

/// trust, for the folder the person was asked about: when `asked` (folder_now before the question) is no longer
/// the folder at that path, nothing is allowed.
pub fn trust_as(dir: &Path, asked: Option<&str>) -> Result<()> {
    let id = ident(dir).ok_or_else(|| anyhow!("{}: this system does not say which folder this is, so its approval could not be kept to it", fwd(dir)))?;
    if asked.is_some_and(|a| a != id) {
        bail!("{}: the folder was replaced while you were asked, so the approval was not kept; ask again", fwd(dir));
    }
    let p = trust_file();
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d)?;
    }
    // one approval at a time, also between Linnea's processes, from the film's mark to the list: the mark in the
    // film and the one in the list are always the same, and no approval is lost
    let lock = std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).open(p.with_extension("lock"))?;
    lock.lock()?;
    let m: String = (0..4).map(|_| format!("{:016x}", fastrand::u64(..))).collect();
    put(dir, &mark_file(dir), m.as_bytes())?;
    let mut v = read_json_or(&p, json!({}));
    let k = key(dir);
    let mut list: Vec<Value> = ja(&v, "films").iter().filter(|x| x.is_object() && js(x, "path") != Some(k.as_str())).cloned().collect();
    list.push(json!({"path": k, "mark": m, "folder": id}));
    v["films"] = json!(list);
    write_json(&p, &v)
}

fn build_lock() -> &'static Mutex<()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(()))
}

/// Write a file inside the film folder and nowhere else: to a new file of its own next to it (create_new: never
/// an existing file, never through a link), then renamed over the old one, which replaces a link itself. A folder
/// on the way that leads out of the film (a link) is refused. No copy over the old file when the rename fails.
/// Make the folder `d` inside the film, after making sure that the part of it that is already there stays inside
/// (no folder is made through a link to elsewhere).
fn film_dir(film: &Path, d: &Path) -> Result<()> {
    let root = film.canonicalize()?;
    let mut have = d;
    while std::fs::symlink_metadata(have).is_err() {
        have = have.parent().ok_or_else(|| anyhow!("{} has no folder", fwd(d)))?;
    }
    if !have.canonicalize()?.starts_with(&root) {
        bail!("{} leads out of the film folder (a link): nothing is written there", fwd(d));
    }
    std::fs::create_dir_all(d)?;
    Ok(())
}

fn put(film: &Path, dst: &Path, bytes: &[u8]) -> Result<()> {
    let parent = dst.parent().ok_or_else(|| anyhow!("no folder for {}", dst.display()))?;
    film_dir(film, parent)?;
    let name = dst.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let tmp = parent.join(format!(".{name}.{}-{:08x}.new", std::process::id(), fastrand::u32(..)));
    {
        use std::io::Write;
        let mut fh = std::fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        // a write that fails (a full disk) leaves no half file behind; the file is ours, made just above
        if let Err(e) = fh.write_all(bytes) {
            drop(fh);
            let _ = std::fs::remove_file(&tmp);
            return Err(e.into());
        }
    }
    replace(&tmp, dst)
}

/// Rename `tmp` over `dst` in one step (a few tries: a virus scanner may hold `dst` for a moment on Windows). On
/// failure `dst` stays as it was and `tmp` is removed.
fn replace(tmp: &Path, dst: &Path) -> Result<()> {
    replace_unless(tmp, dst, &Rep::none())
}

/// replace, stopped before any try once `rep` is cancelled (`tmp` removed, `dst` as it was).
fn replace_unless(tmp: &Path, dst: &Path, rep: &Rep) -> Result<()> {
    let mut last = None;
    for i in 0..10u64 {
        if rep.cancelled() {
            let _ = std::fs::remove_file(tmp);
            bail!("cancelled");
        }
        match std::fs::rename(tmp, dst) {
            Ok(()) => return Ok(()),
            Err(e) => last = Some(e),
        }
        std::thread::sleep(Duration::from_millis(50 + 30 * i));
    }
    let _ = std::fs::remove_file(tmp);
    Err(anyhow!("cannot replace {}: {}", fwd(dst), last.map(|e| e.to_string()).unwrap_or_default()))
}

/// Put the newest kit into the film (the header and the page's player), and the editing engine the page loads,
/// each only when it differs (or is a link), written as `put` writes.
pub fn refresh_kit(dir: &Path) -> Result<()> {
    let one = |src: PathBuf, dst: PathBuf| -> Result<()> {
        let new = std::fs::read(&src)?;
        let link = std::fs::symlink_metadata(&dst).map(|m| m.file_type().is_symlink()).unwrap_or(false);
        if !link && std::fs::read(&dst).map(|old| old == new).unwrap_or(false) {
            return Ok(());
        }
        put(dir, &dst, &new)
    };
    for f in KIT {
        one(template().join(f), dir.join(f))?;
    }
    one(library_dir().join("film-hooks").join("linnea2d.js"), dir.join("linnea2d.js"))
}

/// The fonts the code names ("fonts/Inter-ExtraBold.ttf") that the film does not have yet, from Linnea's own.
fn bring_fonts(dir: &Path) {
    let lib = library_dir().join("fonts");
    for p in sources(dir) {
        let Ok(text) = std::fs::read_to_string(&p) else { continue };
        for (i, _) in text.match_indices("\"fonts/") {
            let rest = &text[i + 7..];
            let name: String = rest.chars().take_while(|c| c.is_ascii_alphanumeric() || "-_.".contains(*c)).collect();
            if !rest[name.len()..].starts_with('"') || !(name.ends_with(".ttf") || name.ends_with(".otf")) || name.starts_with('.') {
                continue;
            }
            let (from, to) = (lib.join(&name), dir.join("fonts").join(&name));
            if from.is_file() && std::fs::symlink_metadata(&to).is_err() {
                if let Ok(bytes) = std::fs::read(&from) {
                    let _ = put(dir, &to, &bytes);
                }
            }
        }
    }
}

/// The widths of the film's fonts, for linnea.hpp's textWidth / measureText ("F <file>\t<units per em>\t<default>",
/// then "A <code>:<advance> ..."): every character each font has. Kerning is not in it.
fn write_metrics(dir: &Path, to: &Path) -> bool {
    let mut out = String::new();
    for p in font_files(dir) {
        let Ok(data) = std::fs::read(&p) else { continue };
        let Ok(face) = ttf_parser::Face::parse(&data, 0) else { continue };
        // every character the font has (combining marks with their zero width too)
        let mut cps = std::collections::BTreeSet::new();
        if let Some(cmap) = face.tables().cmap {
            for t in cmap.subtables {
                if t.is_unicode() {
                    t.codepoints(|cp| {
                        cps.insert(cp);
                    });
                }
            }
        }
        let mut adv = vec![];
        for cp in cps.into_iter().take(80_000) {
            let Some(ch) = char::from_u32(cp) else { continue };
            if let Some(w) = face.glyph_index(ch).and_then(|g| face.glyph_hor_advance(g)) {
                adv.push((cp, w));
            }
        }
        if adv.is_empty() {
            continue;
        }
        // a letter it has no width for: about a lowercase letter's
        let lower: Vec<u16> = adv.iter().filter(|(c, _)| (0x61..=0x7a).contains(c)).map(|(_, w)| *w).collect();
        let pick = if lower.is_empty() { adv.iter().map(|(_, w)| *w).collect() } else { lower };
        let dflt = pick.iter().map(|w| *w as f64).sum::<f64>() / pick.len() as f64;
        let rel = fwd(p.strip_prefix(dir).unwrap_or(&p));
        out.push_str(&format!("F {rel}\t{}\t{:.1}\n", face.units_per_em(), dflt));
        for chunk in adv.chunks(64) {
            let line: Vec<String> = chunk.iter().map(|(c, w)| format!("{c}:{w}")).collect();
            out.push_str(&format!("A {}\n", line.join(" ")));
        }
    }
    !out.is_empty() && put(dir, to, out.as_bytes()).is_ok()
}

/// The page's canvas at the film's size: the page was written at the size the film had then.
fn size_page(dir: &Path, w: &str, h: &str) {
    let p = dir.join("index.html");
    if std::fs::symlink_metadata(&p).map(|m| m.file_type().is_symlink()).unwrap_or(true) {
        return;
    }
    let Ok(html) = std::fs::read_to_string(&p) else { return };
    let Some(at) = html.find("<canvas id=\"c\"") else { return };
    let Some(len) = html[at..].find('>') else { return };
    let tag = &html[at..at + len];
    let set = |tag: &str, k: &str, v: &str| -> String {
        let Some(i) = tag.find(&format!(" {k}=\"")) else { return tag.to_string() };
        let from = i + k.len() + 3;
        let Some(n) = tag[from..].find('"') else { return tag.to_string() };
        format!("{}{v}{}", &tag[..from], &tag[from + n..])
    };
    let new = set(&set(tag, "width", w), "height", h);
    if new != tag {
        let _ = put(dir, &p, format!("{}{new}{}", &html[..at], &html[at + len..]).as_bytes());
    }
}

/// What a build depends on: the film's code and fonts, its size, frame rate and length, the compiler and its flags.
struct Want {
    src: String,
    args: Vec<String>,
    tool: Value,
}

fn wanted(cfg: &Config, f: &Film) -> Want {
    let info = film::info(cfg, f);
    let args = vec![
        "--w".into(), format!("{}", jfd(&info, "width", 1080.0)),
        "--h".into(), format!("{}", jfd(&info, "height", 1920.0)),
        "--fps".into(), format!("{}", jfd(&info, "fps", 30.0)),
        "--dur".into(), format!("{}", jfd(&info, "dur", 10.0)),
    ];
    // each word on its own, so ["-DA=1 -DB=2"] and ["-DA=1", "-DB=2"] differ
    let tool = match compiler_soon(cfg) {
        Some(c) => json!({"prog": fwd(&c.prog), "words": c.pre, "flags": flags(cfg)}),
        None => json!("none"),
    };
    Want { src: fingerprint(&f.dir), args, tool }
}

fn stamp_path(f: &Film) -> PathBuf {
    f.dir.join(".videohub").join("cpp").join("stamp.json")
}

/// The film's scene is older than its code (or was made at another size, frame rate or length, or with another
/// compiler, or before one was there). A film that came from elsewhere is "due" only until the page says so.
pub fn stale(cfg: &Config, f: &Film) -> bool {
    if !trusted(&f.dir) {
        return jb(&last_build(f), "untrusted") != Some(true);
    }
    let w = wanted(cfg, f);
    let st = read_json_or(&stamp_path(f), json!({}));
    (!f.dir.join("scene.json").is_file() && jb(&st, "ok") != Some(false))
        || js(&st, "src") != Some(w.src.as_str())
        || st["args"] != json!(w.args)
        || st["tool"] != w.tool
        || jb(&st, "trusted") != Some(true)
}

/// The last build, as the page sees it.
pub fn last_build(f: &Film) -> Value {
    read_json_or(&f.dir.join("cpp-build.json"), Value::Null)
}

/// The last build's result goes with the stamp (the same id), else it is not this build's: built again, at most
/// every half minute (the result could not be written: cpp-build.json read-only, a folder...).
fn published(f: &Film) -> std::result::Result<Value, bool> {
    let b = last_build(f);
    let st = read_json_or(&stamp_path(f), json!({}));
    if b.is_object() && st["id"].is_string() && b["id"] == st["id"] {
        return Ok(b);
    }
    let age = std::fs::metadata(stamp_path(f)).and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).unwrap_or_default();
    Err(age > Duration::from_secs(30))
}

/// A build is due: the code changed, or the last result was not kept and half a minute has passed.
fn due(cfg: &Config, f: &Film) -> bool {
    stale(cfg, f) || (trusted(&f.dir) && published(f) == Err(true))
}

/// One build at a time for a film, also between Linnea's processes (the app, the terminal, an agent's server): the
/// system's lock on a file in the film's .videohub, which ends with the process that holds it.
struct FileLock(#[allow(dead_code)] std::fs::File);
impl FileLock {
    fn take(dir: &Path, wait: bool, rep: &Rep) -> Result<Option<FileLock>> {
        let d = dir.join(".videohub").join("cpp");
        film_dir(dir, &d)?;
        let at = d.join("build.lock");
        // the lock file itself, never a link to a file elsewhere (that would be made or locked there)
        if std::fs::symlink_metadata(&at).is_ok_and(|m| m.file_type().is_symlink()) {
            bail!("{} is a link: Linnea does not lock through it", fwd(&at));
        }
        let mut o = std::fs::OpenOptions::new();
        o.read(true).write(true).create(true).truncate(false);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            o.custom_flags(libc::O_NOFOLLOW);
        }
        let fh = o.open(&at)?;
        loop {
            match fh.try_lock() {
                Ok(()) => return Ok(Some(FileLock(fh))),
                Err(std::fs::TryLockError::WouldBlock) => {
                    if !wait {
                        return Ok(None);
                    }
                    rep.check()?;
                    std::thread::sleep(Duration::from_millis(150));
                }
                Err(std::fs::TryLockError::Error(e)) => return Err(e.into()),
            }
        }
    }
}

/// Build the film if its code changed since the last build (or always, with `force`). Returns the build's
/// result ({ok, error, compiler, ms, frames, elements, ...}); Err only when nothing could be tried at all.
pub fn ensure(cfg: &Config, f: &Film, force: bool) -> Result<Value> {
    ensure_with(cfg, f, force, &Rep::none(), true).map(|v| v.unwrap_or(Value::Null))
}

fn untrusted_note(f: &Film) -> Value {
    json!({"ok": false, "untrusted": true, "error": format!("film.cpp was not built: this C++ film was not made on this computer, and building it runs its code as a program here. If you trust it, allow it once: \"Build and run it\" on the film's page in Linnea, `linnea hub_cpp_build film={} allow=true` in a terminal, or an agent's hub_cpp_build allow=true (Linnea then asks you in a dialog).", f.id)})
}

/// As ensure, cancelled through `rep` (a render that was stopped stops its build too); with `wait` false it
/// returns None when another build of the film is running.
fn ensure_with(cfg: &Config, f: &Film, force: bool, rep: &Rep, wait: bool) -> Result<Option<Value>> {
    if !is_cpp(f) {
        bail!("{} is not a film written in C++ (no film.cpp)", f.id);
    }
    let _g = loop {
        match build_lock().try_lock() {
            Ok(g) => break g,
            Err(std::sync::TryLockError::Poisoned(e)) => break e.into_inner(),
            Err(std::sync::TryLockError::WouldBlock) => {
                if !wait {
                    return Ok(None);
                }
                rep.check()?;
                std::thread::sleep(Duration::from_millis(50));
            }
        }
    };
    rep.check()?;
    // the page's player is needed before anything else: it shows why a film is not built
    refresh_kit(&f.dir)?;
    if !trusted(&f.dir) {
        // a film from elsewhere: nothing else is written into it (no fonts, no page size, no build state)
        let b = last_build(f);
        if jb(&b, "untrusted") == Some(true) {
            return Ok(Some(b));
        }
        let mut out = untrusted_note(f);
        out["at"] = json!(now_ms());
        put(&f.dir, &f.dir.join("cpp-build.json"), serde_json::to_string_pretty(&out)?.as_bytes())?;
        return Ok(Some(out));
    }
    bring_fonts(&f.dir);
    let fresh = |f: &Film| -> Option<Value> {
        if force || stale(cfg, f) {
            return None;
        }
        match published(f) {
            Ok(mut b) => {
                b["fresh"] = json!(true);
                Some(b)
            }
            Err(true) => None,
            Err(false) => Some(json!({"ok": false, "error": "the last build's result could not be written to cpp-build.json in the film folder (is it read-only, or a folder?): fix that, then hub_cpp_build"})),
        }
    };
    if let Some(b) = fresh(f) {
        return Ok(Some(b));
    }
    let Some(_lock) = FileLock::take(&f.dir, wait, rep)? else { return Ok(None) };
    // another process may have built it while this one waited
    if let Some(b) = fresh(f) {
        return Ok(Some(b));
    }
    // and the folder may have been replaced while this one waited: the approval is checked again right before
    // its code is built
    if !trusted(&f.dir) {
        bail!("{}: the film's folder changed while its build waited, and the folder now there was not allowed to build", f.id);
    }
    rep.check()?;
    let w = wanted(cfg, f);
    size_page(&f.dir, &w.args[1], &w.args[3]);
    // no stamp while the scene may change: a build that ends before writing its own (the process closed) leaves
    // the film due, not a new scene under the old build's stamp
    let _ = std::fs::remove_file(stamp_path(f));
    let res = build(cfg, f, &w.args, rep);
    // stopped before its scene was in place: no result is kept, so the next look builds again. A build whose new
    // scene is in place is finished, and its result and stamp are written with it.
    if rep.cancelled() && !matches!(&res, Ok(v) if jb(v, "ok") == Some(true)) {
        bail!("cancelled");
    }
    let mut out = match res {
        Ok(v) => v,
        Err(e) => json!({"ok": false, "error": e.to_string()}),
    };
    let id = format!("{:016x}", fastrand::u64(..));
    out["at"] = json!(now_ms());
    out["id"] = json!(id);
    // the page reads it: the error goes on top of the frames, and the preview reloads because it changed
    let shown = put(&f.dir, &f.dir.join("cpp-build.json"), serde_json::to_string_pretty(&out)?.as_bytes());
    // the stamp names this build; when the result above was not kept the two differ, and published() says so
    let st = json!({"id": id, "src": w.src, "args": w.args, "tool": w.tool, "ok": out["ok"], "trusted": true});
    if let Err(e) = put(&f.dir, &stamp_path(f), serde_json::to_string_pretty(&st)?.as_bytes()) {
        let _ = std::fs::remove_file(stamp_path(f));
        return Err(e);
    }
    shown.map_err(|e| anyhow!("the build's result could not be written to cpp-build.json: {e}"))?;
    Ok(Some(out))
}

/// The scene a render draws, kept apart for it: a build during the render (the film saved, the preview open)
/// replaces scene.json, not this, so every part of the render shows the same build. Removed when dropped.
pub struct Pinned {
    path: PathBuf,
    rel: String,
}
impl Pinned {
    /// The kept scene.
    pub fn path(&self) -> &Path {
        &self.path
    }
    /// The page's address with this scene (linnea-cpp.js reads `scene=`).
    pub fn url(&self, url: &str) -> String {
        format!("{url}{}scene={}", if url.contains('?') { '&' } else { '?' }, self.rel)
    }
}
impl Drop for Pinned {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

fn pin_scene(f: &Film) -> Result<Pinned> {
    let d = f.dir.join(".videohub").join("cpp");
    film_dir(&f.dir, &d)?;
    // ones left by a render that did not end (the process was closed): gone a day after they were pinned. The age
    // is in the name, since a hard link keeps the mtime of the scene it names, which can be older than a day.
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|t| t.as_secs()).unwrap_or(0);
    if let Ok(rd) = std::fs::read_dir(&d) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            let Some(rest) = n.strip_prefix("render-").and_then(|r| r.strip_suffix(".json")) else { continue };
            // render-<seconds>-<random>; a name without a time is left alone (it may be a render still running)
            let at = rest.split_once('-').and_then(|(t, _)| t.parse::<u64>().ok());
            if at.is_some_and(|t| now.saturating_sub(t) > 86_400) {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let name = format!("render-{now}-{:016x}.json", fastrand::u64(..));
    let path = d.join(&name);
    let scene = f.dir.join("scene.json");
    // a second name for the same file is instant; the rebuild's rename gives scene.json a new file and leaves it
    if std::fs::hard_link(&scene, &path).is_err() {
        std::fs::copy(&scene, &path).map_err(|e| anyhow!("cannot keep the scene for the render: {e}"))?;
    }
    Ok(Pinned { path, rel: format!(".videohub/cpp/{name}") })
}

/// ensure_for, and the scene of exactly that build kept apart for a render: pinned while the film's build lock is
/// held and the build it checked is still the current one, so no build in between (the preview, another process)
/// can put another scene there. A build that came in between is checked in its turn.
pub fn ensure_pinned(cfg: &Config, f: &Film, rep: &Rep) -> Result<(Value, Option<Pinned>)> {
    for _ in 0..5 {
        let b = ensure_for(cfg, f, rep)?;
        if jb(&b, "ok") != Some(true) {
            return Ok((b, None));
        }
        let Some(_lock) = FileLock::take(&f.dir, true, rep)? else { continue };
        let current = !stale(cfg, f) && published(f).ok().is_some_and(|p| p["id"] == b["id"]);
        if current {
            return Ok((b, Some(pin_scene(f)?)));
        }
    }
    bail!("{}: film.cpp kept changing while the render started; render again when it is saved", f.id)
}

/// Build as ensure does, for a render: stopping the render stops the compiler or the film's program.
pub fn ensure_for(cfg: &Config, f: &Film, rep: &Rep) -> Result<Value> {
    ensure_with(cfg, f, false, rep, true).map(|v| v.unwrap_or(Value::Null))
}

/// Start a build in the background when one is due (the app's preview asks every second); never waits.
pub fn poke(cfg: &Config, f: &Film) {
    if !is_cpp(f) || !due(cfg, f) {
        return;
    }
    let (cfg, f) = (cfg.clone(), Film { id: f.id.clone(), dir: f.dir.clone() });
    if build_lock().try_lock().is_err() {
        return; // one is running; the next look starts the next
    }
    std::thread::spawn(move || {
        let _ = ensure_with(&cfg, &f, false, &Rep::none(), false);
    });
}

/// What a child process did: its exit (None when it was stopped at the time limit), and what it wrote.
struct Ran {
    status: Option<ExitStatus>,
    stdout: String,
    stderr: String,
}

/// Read a child's pipe in a thread of its own; the text comes through a channel, so waiting for it is bounded.
fn pipe<R: std::io::Read + Send + 'static>(r: Option<R>) -> mpsc::Receiver<String> {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut s = String::new();
        if let Some(r) = r {
            use std::io::Read;
            let _ = r.take(1024 * 1024).read_to_string(&mut s);
        }
        let _ = tx.send(s);
    });
    rx
}

/// Stop a child, and on Linux and macOS the programs it started (it leads a process group of its own).
fn stop(child: &mut Child) {
    // the child leads its own process group (run_child), so this also stops what it started (a compiler's
    // own programs, a helper the film ran), straight from the system, with no `kill` program needed
    #[cfg(unix)]
    if let Ok(pid) = libc::pid_t::try_from(child.id()) {
        // SAFETY: kill() only sends a signal; the group is the child's own, which has not been waited for, so
        // its number is not yet anyone else's
        unsafe {
            libc::kill(-pid, libc::SIGKILL);
        }
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// Run a child until it ends, the time limit passes (stopped: status None) or `rep` is cancelled (Err).
fn run_child(mut c: Command, limit: Duration, rep: &Rep, what: &str) -> Result<Ran> {
    // a build cancelled already starts nothing more
    rep.check()?;
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        c.process_group(0);
    }
    c.stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = c.spawn().map_err(|e| anyhow!("cannot start {what}: {e}"))?;
    let (out, err) = (pipe(child.stdout.take()), pipe(child.stderr.take()));
    let started = Instant::now();
    let status = loop {
        if let Some(s) = child.try_wait()? {
            break Some(s);
        }
        if rep.cancelled() {
            stop(&mut child);
            bail!("cancelled");
        }
        if started.elapsed() > limit {
            stop(&mut child);
            break None;
        }
        std::thread::sleep(Duration::from_millis(30));
    };
    // a program it started may still hold the pipes open: what came so far is enough
    let grace = Duration::from_secs(2);
    Ok(Ran { status, stdout: out.recv_timeout(grace).unwrap_or_default(), stderr: err.recv_timeout(grace).unwrap_or_default() })
}

/// Compile the film and run it over every frame. Ok({ok: false, error}) for the film's own errors.
fn build(cfg: &Config, f: &Film, args: &[String], rep: &Rep) -> Result<Value> {
    let started = Instant::now();
    let Some(comp) = compiler(cfg) else {
        return Ok(json!({"ok": false, "error": NO_COMPILER, "no_compiler": true}));
    };
    // every path whole, so neither the compiler nor the program depends on the folder it starts in
    let dir = std::path::absolute(&f.dir).unwrap_or_else(|_| f.dir.clone());
    let (cc, pre, msvc) = (comp.prog.clone(), comp.pre.clone(), comp.msvc);
    let units: Vec<PathBuf> = sources(&dir).into_iter().filter(|p| UNITS.contains(&ext(p).as_str())).collect();
    if units.is_empty() {
        return Ok(json!({"ok": false, "error": "no film.cpp in the film folder"}));
    }
    let out_dir = dir.join(".videohub").join("cpp");
    std::fs::create_dir_all(&out_dir)?;
    // what builds before this one left (this one holds the film's build lock): half-written scenes, and programs
    // and object files of their own. A compiler that outlived its Linnea writes only to its own names, never to
    // this build's.
    if let Ok(rd) = std::fs::read_dir(&out_dir) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if n.ends_with(".tmp.json") || n == "film" || n == "film.exe" || n.starts_with("film-") {
                let _ = std::fs::remove_file(e.path());
            } else if n.starts_with("obj-") {
                let _ = std::fs::remove_dir_all(e.path());
            }
        }
    }
    let attempt = format!("{:016x}", fastrand::u64(..));
    let exe = out_dir.join(format!("film-{attempt}{}", if cfg!(windows) { ".exe" } else { "" }));
    let obj_dir = out_dir.join(format!("obj-{attempt}"));
    // this build's program and object files go when it ends, whichever way
    struct Gone(PathBuf, PathBuf);
    impl Drop for Gone {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
            let _ = std::fs::remove_dir_all(&self.1);
        }
    }
    let _gone = Gone(exe.clone(), obj_dir.clone());
    let mut c = proc::cmd_low(&cc);
    c.args(&pre).current_dir(&dir);
    for (k, v) in &comp.env {
        c.env(k, v);
    }
    let extra = flags(cfg);
    if msvc {
        // /MT: the program carries its own runtime, so it starts without Visual Studio's folders on PATH
        c.args(["/nologo", "/std:c++20", "/O2", "/EHsc", "/utf-8", "/W1", "/MT"]);
        c.arg(format!("/I{}", dir.display())).arg(format!("/I{}", dir.join("include").display()));
        c.args(&extra);
        c.args(&units);
        std::fs::create_dir_all(&obj_dir)?;
        c.arg(format!("/Fe{}", exe.display())).arg(format!("/Fo{}\\", obj_dir.display()));
    } else {
        c.args(["-std=c++20", "-O1"]);
        c.arg("-I").arg(&dir).arg("-I").arg(dir.join("include"));
        c.args(&extra);
        c.args(&units);
        c.arg("-o").arg(&exe);
    }
    let name = comp.name();
    let compiled = run_child(c, COMPILE_LIMIT, rep, &format!("the compiler ({name})"))?;
    let compile_ms = started.elapsed().as_millis() as u64;
    let Some(cstatus) = compiled.status else {
        return Ok(json!({"ok": false, "stage": "compile", "compiler": name, "error": format!("the compiler ran longer than {} min and was stopped", COMPILE_LIMIT.as_secs() / 60), "ms": compile_ms}));
    };
    if !cstatus.success() || !exe.is_file() {
        let text = format!("{}\n{}", compiled.stdout, compiled.stderr);
        return Ok(json!({"ok": false, "stage": "compile", "compiler": name, "error": errors_of(&text, &dir), "ms": compile_ms}));
    }
    // run it: every frame, into a file of its own, then in place of the old scene in one step
    let tmp = out_dir.join(format!("scene.{}-{:08x}.tmp.json", std::process::id(), fastrand::u32(..)));
    let metrics = out_dir.join("metrics.txt");
    let mut r = proc::cmd_low(&exe);
    r.args(args).arg("--out").arg(&tmp).current_dir(&dir);
    if write_metrics(&dir, &metrics) {
        r.arg("--metrics").arg(&metrics);
    }
    // a MinGW program finds its runtime next to the compiler
    if let Some(bin) = cc.parent() {
        let path = std::env::var_os("PATH").unwrap_or_default();
        let mut parts = vec![bin.to_path_buf()];
        parts.extend(std::env::split_paths(&path));
        if let Ok(p) = std::env::join_paths(parts) {
            r.env("PATH", p);
        }
    }
    let run_start = Instant::now();
    let ran = match run_child(r, RUN_LIMIT, rep, "the film's program") {
        Ok(x) => x,
        Err(e) => {
            let _ = std::fs::remove_file(&tmp);
            return Err(e);
        }
    };
    let run_ms = run_start.elapsed().as_millis() as u64;
    let Some(status) = ran.status else {
        let _ = std::fs::remove_file(&tmp);
        return Ok(json!({"ok": false, "stage": "run", "compiler": name, "error": format!("the film's program ran longer than {} s and was stopped: draw each frame without long loops (a frame is a pure function of t)", RUN_LIMIT.as_secs())}));
    };
    if !status.success() || !tmp.is_file() {
        let _ = std::fs::remove_file(&tmp);
        let why = if ran.stderr.trim().is_empty() { format!("the film's program stopped ({status}) before it drew every frame") } else { proc::err_tail(&ran.stderr, 12) };
        return Ok(json!({"ok": false, "stage": "run", "compiler": name, "error": why}));
    }
    let scene = match read_json(&tmp) {
        Ok(v) => v,
        Err(e) => {
            let _ = std::fs::remove_file(&tmp);
            bail!("the film's program wrote a scene Linnea cannot read: {e}");
        }
    };
    if js(&scene, "linnea") != Some("cpp-scene/1") {
        let _ = std::fs::remove_file(&tmp);
        return Ok(json!({"ok": false, "stage": "run", "compiler": name, "error": "the program did not write a Linnea scene: end film.cpp with LINNEA_FILM(setup, renderOut) and include linnea.hpp"}));
    }
    let bytes = std::fs::metadata(&tmp).map(|m| m.len()).unwrap_or(0);
    // in one step, never copied over: the old scene stays whole when this fails
    // the last moment a cancel stops this build (checked before every try): once the new scene is in place, the
    // build is finished and its result is written with it (the caller can still stop what it does next)
    replace_unless(&tmp, &dir.join("scene.json"), rep)?;
    let frames = ja(&scene, "frames").len();
    let elements: Vec<String> = scene["els"].as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default();
    let warnings = errors_of(&compiled.stderr, &dir);
    let mut out = json!({
        "ok": true, "compiler": name, "ms": compile_ms + run_ms, "compile_ms": compile_ms, "run_ms": run_ms,
        "frames": frames, "elements": elements.len(), "blocks": ja(&scene, "blocks").len(), "bytes": bytes,
    });
    if !warnings.trim().is_empty() {
        out["warnings"] = json!(warnings);
    }
    if bytes > 40_000_000 {
        out["size_note"] = json!(format!("scene.json is {} MB: every element keeps what it drew in every frame, so hundreds of small elements that move all the time (particles, stars, rain) make it large and the preview slower to open. Draw such swarms inside one g.el() (\"particles\"), and keep separate elements for what the person would select", bytes / 1_000_000));
    }
    let skipped = unwatched(&dir);
    if !skipped.is_empty() {
        out["unwatched"] = json!(format!("Linnea does not watch these folders for changes (hidden, a link to a folder, or more than 8 folders down): {}. A header there that the code includes is read, but an edit only there does not start a new build (hub_cpp_build force=true does); a .cpp file there is not compiled at all. Keep the film's code in the film folder, src/ and include/", skipped.join(", ")));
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
        // the person at this computer decides: their own terminal or the app's settings, else a system dialog.
        // The approval is for the folder they were asked about, not one put in its place meanwhile.
        // a system that cannot say which folder this is cannot keep an approval to it: no question that cannot hold
        let Some(asked) = folder_now(&f.dir) else {
            bail!("{}: this system does not say which folder this is, so an approval could not be kept to it; film.cpp is not built", fwd(&f.dir));
        };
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
        trust_as(&f.dir, Some(&asked))?;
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
        Some(cc) => {
            let mut v = cc.json();
            v["found"] = json!(true);
            v
        }
        None => json!({"found": false, "fix": NO_COMPILER}),
    })
}

pub const TOOLS: &[Tool] = &[
    Tool {
        name: "hub_cpp_build",
        desc: "Build a film written in C++ now (hub_new_film code=cpp): compiles film.cpp with linnea.hpp and runs it over every frame, so the preview, hub_frame and renders show the new code. hub_live and hub_frame build by themselves when film.cpp changed; call this to see the compiler's errors on their own. A C++ film is a program: only films made on this computer are built; one that came from elsewhere needs allow=true and the person's yes. Returns {film, build: {ok, error (the compiler's words, from the film folder), stage (compile | run), untrusted, no_compiler, frames, elements, ms}, next}.",
        params: &[("film!", "string", "Film id, title or folder (see hub_films)"), ("force", "boolean", "Build even when nothing changed (default true)"), ("allow", "boolean", "A C++ film that was not made on this computer: ask the person to allow building and running it")],
        long: false,
        app_only: false,
        run: t_build,
    },
    Tool {
        name: "cpp_compiler",
        desc: "The C++ compiler Linnea builds C++ films with (settings cpp.compiler, $CXX, g++ / clang++ / cl on PATH, Visual Studio, MSYS2, WinLibs, LLVM, then zig), or how to get one (setup_tools what=[\"cpp\"] downloads zig into Linnea's tools folder).",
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
    fn a_build_waiting_for_another_stops_when_cancelled() {
        let dir = std::env::temp_dir().join(format!("linnea-cpp-wait-{}", fastrand::u64(..)));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("film.cpp"), "// a film\n").unwrap();
        std::fs::write(dir.join("linnea-cpp.js"), "old").unwrap();
        let f = Film { id: "waiting".into(), dir: dir.clone() };
        let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let rep = Rep::new(std::sync::Arc::new(|_, _| {}), cancel.clone());
        // another build holds the lock
        let held = build_lock().lock().unwrap_or_else(|e| e.into_inner());
        let (tx, rx) = mpsc::channel();
        let waiter = std::thread::spawn(move || {
            let _ = tx.send(ensure_with(&Config(json!({})), &f, true, &rep, true).map(|_| ()));
        });
        assert!(rx.recv_timeout(Duration::from_millis(300)).is_err(), "it waits for the build before it");
        cancel.store(true, std::sync::atomic::Ordering::Relaxed);
        // the deadline holds even when the wait ignores the cancel: the lock is let go before the thread is joined
        let r = rx.recv_timeout(Duration::from_secs(2));
        drop(held);
        waiter.join().unwrap();
        let r = r.expect("the cancelled wait did not stop within 2 s");
        assert!(r.is_err(), "a cancelled wait is an error, not a build");
        // nothing was written: it never got past the wait
        assert_eq!(std::fs::read_to_string(dir.join("linnea-cpp.js")).unwrap(), "old");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn compiler_errors_come_first_and_from_the_film_folder() {
        let dir = Path::new("/films/x");
        let text = "In file included from /films/x/film.cpp:1:\n/films/x/film.cpp:12:5: error: 'foo' was not declared\n   12 |     foo();\n      |     ^~~\nnote: something";
        let e = errors_of(text, dir);
        assert!(e.starts_with("In file included from film.cpp:1:"), "{e}");
        assert!(e.contains("film.cpp:12:5: error"));
        assert!(!e.contains("/films/x"));
    }

    #[cfg(unix)]
    #[test]
    fn a_src_folder_that_is_a_link_is_not_compiled_and_is_named() {
        let base = std::env::temp_dir().join(format!("linnea-cpp-srclink-{}", fastrand::u64(..)));
        let (dir, other) = (base.join("film"), base.join("elsewhere"));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::create_dir_all(other.join("deep")).unwrap();
        std::fs::write(dir.join("film.cpp"), "").unwrap();
        std::fs::write(other.join("theirs.cpp"), "").unwrap();
        std::fs::write(other.join("deep/more.cpp"), "").unwrap();
        std::os::unix::fs::symlink(&other, dir.join("src")).unwrap();
        std::fs::create_dir_all(dir.join("include")).unwrap();
        std::fs::write(dir.join("include/mine.hpp"), "").unwrap();
        let s = sources(&dir);
        assert!(s.iter().all(|p| !p.starts_with(dir.join("src"))), "{s:?}");
        assert!(s.contains(&dir.join("film.cpp")) && s.contains(&dir.join("include/mine.hpp")), "{s:?}");
        assert_eq!(unwatched(&dir), vec!["src".to_string()]);
        let _ = std::fs::remove_dir_all(&base);
    }
}
