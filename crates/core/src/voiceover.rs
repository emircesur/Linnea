//! A voice-over from a script: each line of the script is spoken by a voice (ElevenLabs, OpenAI, or Piper fully
//! offline) and placed on the film's timeline as a voice clip of its own, one after the other, at the second a
//! line names (`[12.5]`, or `[Hook]` for a marker), and on the music's beats when asked. Lines already spoken
//! with the same voice are kept, so changing one line only speaks that line again. The captions can then be
//! made from it (hub_captions), word by word.
use crate::config::need_tool;
use crate::film::{self, Film};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::hash::{Hash, Hasher};
use std::path::Path;

/// One line of the script: the words, and the second (or marker) it asks to start at.
#[derive(Debug, PartialEq)]
pub struct Line {
    pub text: String,
    pub at: Option<f64>,
    pub marker: Option<String>,
}

/// The script's lines: one per paragraph (a blank line between) or, with no blank lines, one per line. A line
/// may start with `[12.5]` (a second) or `[Name]` (a marker of the film).
pub fn parse(script: &str) -> Vec<Line> {
    let s = script.replace("\r\n", "\n");
    let s = s.trim();
    let parts: Vec<String> = if s.contains("\n\n") { s.split("\n\n").map(|p| p.split_whitespace().collect::<Vec<_>>().join(" ")).collect() } else { s.lines().map(|l| l.trim().to_string()).collect() };
    let mut out = vec![];
    for p in parts {
        let p = p.trim();
        if p.is_empty() {
            continue;
        }
        let (mut at, mut marker, mut text) = (None, None, p.to_string());
        if let Some(rest) = p.strip_prefix('[') {
            if let Some((tag, after)) = rest.split_once(']') {
                let tag = tag.trim();
                match tag.trim_end_matches('s').replace(',', ".").parse::<f64>() {
                    Ok(x) if x.is_finite() && x >= 0.0 => at = Some(x),
                    _ if !tag.is_empty() => marker = Some(tag.to_string()),
                    _ => {}
                }
                text = after.trim().to_string();
            }
        }
        if !text.is_empty() {
            out.push(Line { text, at, marker });
        }
    }
    out
}

/// Where each line starts: its own second or marker, else right after the line before it (plus `gap`), moved
/// on to the next beat when `beats` is given.
pub fn place(lines: &[Line], durs: &[f64], start: f64, gap: f64, markers: &[(String, f64)], beats: &[f64]) -> Vec<f64> {
    place_on(lines, durs, start, gap, markers, beats).0
}

/// As `place`, and the lines (from 0) that found no beat left to start on.
pub fn place_on(lines: &[Line], durs: &[f64], start: f64, gap: f64, markers: &[(String, f64)], beats: &[f64]) -> (Vec<f64>, Vec<usize>) {
    let mut cursor = start;
    let mut out = vec![];
    let mut off = vec![];
    for (i, (l, d)) in lines.iter().zip(durs).enumerate() {
        let mut at = l.at.or_else(|| l.marker.as_ref().and_then(|m| markers.iter().find(|(n, _)| n.eq_ignore_ascii_case(m)).map(|x| x.1))).unwrap_or(cursor);
        if !beats.is_empty() {
            match beats.iter().copied().find(|b| *b >= at - 0.05) {
                Some(b) => at = b,
                None => off.push(i),
            }
        }
        let at = (at.max(0.0) * 1000.0).round() / 1000.0;
        out.push(at);
        cursor = at + d + gap;
    }
    (out, off)
}

fn provider(c: &Ctx, a: &Value) -> String {
    match js(a, "provider").filter(|s| !s.is_empty()) {
        Some(p) => p.to_string(),
        None if !c.cfg.str("voiceover.provider").is_empty() => c.cfg.str("voiceover.provider"),
        None if c.cfg.key("elevenlabs").is_some() => "elevenlabs".into(),
        None if c.cfg.key("openai").is_some() => "openai".into(),
        None => "piper".into(),
    }
}

fn file_for(provider: &str, voice: &str, lang: &str, text: &str) -> String {
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (provider, voice, lang, text).hash(&mut h);
    format!("vhaudio/vo-{:016x}.{}", h.finish(), if provider == "piper" { "wav" } else { "mp3" })
}

fn seconds_of(c: &Ctx, file: &Path) -> Result<f64> {
    let ffprobe = need_tool(&c.cfg, "ffprobe")?;
    let m = crate::proc::probe(&ffprobe, file)?;
    if !(m.duration > 0.0) {
        bail!("{} has no sound", fwd(file));
    }
    Ok(m.duration)
}

/// The voice that will really speak: the one asked for, else the provider's default from Settings (so a line is
/// spoken again when that setting changes, and kept while it does not).
fn effective_voice(c: &Ctx, prov: &str, asked: &str) -> String {
    let asked = asked.trim();
    if !asked.is_empty() {
        return asked.to_string();
    }
    match prov {
        "elevenlabs" => {
            let v = c.cfg.str("voices.elevenlabs");
            if v.is_empty() { "JBFqnCBsd6RMkjVDRZzb".into() } else { v }
        }
        "openai" => "alloy".into(),
        // Piper's default follows the language, which is part of the clip's name already
        _ => String::new(),
    }
}

fn markers_of(tw: &Value) -> Vec<(String, f64)> {
    ja(tw, "markers").iter().filter_map(|m| Some((js(m, "name").or_else(|| js(m, "label"))?.to_string(), m["t"].as_f64()?))).collect()
}

fn t_voiceover(c: &Ctx, a: &Value) -> Result<Value> {
    let f: Film = film::open(&c.cfg, js(a, "film").unwrap_or(""))?;
    let script = js(a, "script").map(str::to_string).or_else(|| {
        let l = ja(a, "lines");
        (!l.is_empty()).then(|| l.iter().filter_map(|x| x.as_str().map(str::to_string)).collect::<Vec<_>>().join("\n\n"))
    });
    let Some(script) = script else { bail!("give `script` (one line per paragraph; [12.5] or [Marker] at a line's start places it) or `lines`") };
    let lines = parse(&script);
    if lines.is_empty() {
        bail!("the script is empty");
    }
    if lines.len() > 200 {
        bail!("a voice-over of at most 200 lines at once ({} given)", lines.len());
    }
    let prov = provider(c, a);
    let voice = effective_voice(c, &prov, jsd(a, "voice", ""));
    let info = film::info(&c.cfg, &f);
    let lang = jsd(a, "lang", &c.cfg.str("language")).to_string();
    let lang = if lang.is_empty() { "en".to_string() } else { lang };
    // the beats are needed before any line is paid for
    let beats: Vec<f64> = if jb(a, "on_beats") == Some(true) { ja(&crate::studio::tweaks(&f)["beats"], "times").iter().filter_map(|x| x.as_f64()).collect() } else { vec![] };
    if jb(a, "on_beats") == Some(true) && beats.is_empty() {
        bail!("the film has no beats yet: find them first (hub_beats), or leave on_beats out");
    }
    // every [Marker] must be one of the film's markers before any line is paid for
    let marks = markers_of(&crate::studio::tweaks(&f));
    let missing: Vec<&str> = lines.iter().filter_map(|l| l.marker.as_deref()).filter(|m| !marks.iter().any(|(n, _)| n.eq_ignore_ascii_case(m))).collect();
    if !missing.is_empty() {
        let have: Vec<&str> = marks.iter().map(|(n, _)| n.as_str()).collect();
        bail!("no marker named {} in the film (markers: {}): add it with M on the timeline, or start the line with a second like [12.5]", missing.join(", "), if have.is_empty() { "none".to_string() } else { have.join(", ") });
    }
    std::fs::create_dir_all(f.dir.join("vhaudio"))?;
    // speak each line (a line already spoken the same way is kept)
    let mut files = vec![];
    let mut durs = vec![];
    let mut spoken = 0;
    for (i, l) in lines.iter().enumerate() {
        c.rep.p(0.9 * i as f64 / lines.len() as f64, &format!("speaking line {} of {}", i + 1, lines.len()));
        let rel = file_for(&prov, &voice, &lang, &l.text);
        let p = f.dir.join(&rel);
        if !p.is_file() || std::fs::metadata(&p).map(|m| m.len() == 0).unwrap_or(true) {
            // a stop stops here: lines already spoken stay in the cache, nothing more is paid for
            c.rep.check()?;
            let tmp = p.with_extension(format!("tmp.{}", p.extension().and_then(|e| e.to_str()).unwrap_or("mp3")));
            crate::ai::tts(c, &prov, &voice, &lang, &l.text, &tmp).map_err(|e| anyhow!("line {}: {e}", i + 1))?;
            crate::util::rename_retry(&tmp, &p)?;
            spoken += 1;
        }
        durs.push((seconds_of(c, &p)? * 1000.0).round() / 1000.0);
        files.push(rel);
    }
    let mut tw = crate::studio::tweaks(&f);
    let (ats, off_beat) = place_on(&lines, &durs, jfd(a, "at", 0.3), jfd(a, "gap", 0.35).clamp(0.0, 10.0), &markers_of(&tw), &beats);
    // the clips: the earlier voice-over goes unless replace=false
    let mut clips: Vec<Value> = ja(&tw["audio"], "clips").to_vec();
    if jb(a, "replace") != Some(false) {
        clips.retain(|x| jb(x, "vo") != Some(true));
    }
    let gain = jfd(a, "gain", 0.0);
    let mut made = vec![];
    let run = now_ms();
    for (i, l) in lines.iter().enumerate() {
        let short: String = l.text.split_whitespace().take(5).collect::<Vec<_>>().join(" ");
        let mut clip = json!({"id": new_id("v"), "file": files[i], "name": format!("VO {}: {short}", i + 1), "at": ats[i], "dur": durs[i], "kind": "voice", "gain": gain, "vo": true, "text": l.text, "line": i, "run": run});
        // the line's own place, so the script can be written back as it was
        if let Some(x) = l.at {
            clip["cue"] = json!(format!("[{x}]"));
        } else if let Some(m) = &l.marker {
            clip["cue"] = json!(format!("[{m}]"));
        }
        made.push(clip.clone());
        clips.push(clip);
    }
    if !tw["audio"].is_object() {
        tw["audio"] = json!({});
    }
    tw["audio"]["clips"] = json!(clips);
    c.rep.check()?;
    write_json(&f.dir.join("tweaks.json"), &tw)?;
    if jb(a, "apply") != Some(false) {
        c.rep.p(0.95, "mixing");
        crate::studio::apply_sound(&c.cfg, c, &f)?;
    }
    // the latest end of any line (a line placed by its own second may come after the last one)
    let end = ats.iter().zip(&durs).map(|(a, d)| a + d).fold(0.0, f64::max);
    let dur = jfd(&info, "dur", 0.0);
    let mut out = json!({"clips": made, "provider": prov, "lang": lang, "spoken": spoken, "kept": lines.len() - spoken, "ends": (end * 100.0).round() / 100.0,
        "next": "hub_captions makes word-by-word captions from the voice; each line is a voice clip the user can move, trim or turn down"});
    if !off_beat.is_empty() {
        let n: Vec<String> = off_beat.iter().map(|i| (i + 1).to_string()).collect();
        out["off_beat"] = json!(off_beat.iter().map(|i| i + 1).collect::<Vec<_>>());
        out["warning"] = json!(format!("line {} found no beat left to start on (the music's beats end earlier): it follows the line before it", n.join(", ")));
    }
    if dur > 0.0 && end > dur + 0.05 {
        out["warning"] = json!(format!("the voice-over ends at {end:.1} s, after the film ({dur:.1} s): shorten the script or make the film longer"));
    }
    Ok(out)
}

pub const TOOLS: &[Tool] = &[Tool {
    name: "hub_voiceover",
    desc: "A voice-over from a script: each line (paragraph) is spoken by a voice — provider elevenlabs or openai (API keys) or piper (offline, Settings > Tools) — and placed on the film's timeline as its own voice clip, one after the other with `gap` seconds between, from `at`. A line that starts with [12.5] starts at that second, [Hook] at that marker. on_beats=true moves each line onto the next beat (hub_beats first). Lines already spoken the same way are kept (no new cost). The earlier voice-over is replaced unless replace=false. Then hub_captions for captions.",
    params: &[
        ("film!", "string", "Film or design"),
        ("script", "string", "The words, one line per paragraph"),
        ("lines", "array", "Or the lines as a list of strings"),
        ("provider", "string", "elevenlabs | openai | piper (default: Settings voiceover.provider, else the first with a key, else piper)"),
        ("voice", "string", "Voice id (ElevenLabs), name (OpenAI: alloy, nova…) or Piper model"),
        ("lang", "string", "Language code (en, tr, de…)"),
        ("at", "number", "Second the first line starts (default 0.3)"),
        ("gap", "number", "Seconds between lines (default 0.35)"),
        ("on_beats", "boolean", "Start each line on the next beat of the music"),
        ("gain", "number", "dB for every line, 0 = as spoken"),
        ("replace", "boolean", "Replace the earlier voice-over (default true)"),
        ("apply", "boolean", "Rebuild the mix now (default true)"),
    ],
    long: true,
    app_only: false,
    run: t_voiceover,
}];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_lines_and_tags() {
        let l = parse("[1,5] Hello there.\n\nThis is\nline two.\n\n[Hook] Third one");
        assert_eq!(l.len(), 3);
        assert_eq!(l[0], Line { text: "Hello there.".into(), at: Some(1.5), marker: None });
        assert_eq!(l[1].text, "This is line two.");
        assert_eq!(l[2].marker.as_deref(), Some("Hook"));
        let flat = parse("one\ntwo\n\n");
        assert_eq!(flat.len(), 2, "no blank line between: one line each, a trailing blank is ignored");
        assert_eq!(parse("[3s] at three")[0].at, Some(3.0));
    }

    #[test]
    fn lines_follow_each_other_markers_and_beats() {
        let lines = parse("a\nb\n[End] c\n[9] d");
        let at = place(&lines, &[1.0, 2.0, 1.0, 1.0], 0.5, 0.25, &[("end".into(), 6.0)], &[]);
        assert_eq!(at, vec![0.5, 1.75, 6.0, 9.0]);
        let at = place(&parse("a\nb"), &[1.0, 1.0], 0.0, 0.2, &[], &[0.5, 1.0, 2.0, 3.0]);
        assert_eq!(at, vec![0.5, 2.0], "each line waits for the next beat");
    }

    #[test]
    fn same_line_same_file() {
        assert_eq!(file_for("piper", "", "en", "hi"), file_for("piper", "", "en", "hi"));
        assert_ne!(file_for("piper", "", "en", "hi"), file_for("openai", "", "en", "hi"));
        assert!(file_for("piper", "", "en", "hi").ends_with(".wav"));
    }
}
