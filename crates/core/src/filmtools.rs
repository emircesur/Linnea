//! Film tools that listen to the film's sound: the beat of its music (hub_beats: the beats on the timeline, for
//! snapping and for cutting layers on the beat) and captions from its voice (hub_captions: a group of subtitle
//! layers, one per phrase, timed to the words).
use crate::film::{self, Film};
use crate::project::{Project, Word};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use crate::{config::need_tool, proc};
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn film_of(c: &Ctx, a: &Value) -> Result<Film> {
    film::open(&c.cfg, js(a, "film").unwrap_or(""))
}

/// The film's sound of a kind: its own file for that kind (voice / music), else the whole mix.
/// A voice clip on the timeline (a voice-over, a narration) is only in the built mix, so the voice is read from
/// that mix when there is one.
fn sound_of(c: &Ctx, f: &Film, kind: &str) -> Option<(PathBuf, bool)> {
    let (ls, mix) = crate::studio::layers(c, f);
    let info = film::info(&c.cfg, f);
    if kind == "voice" {
        let tw = crate::studio::tweaks(f);
        let voiced = ja(&tw["audio"], "clips").iter().any(|x| jsd(x, "kind", "") == "voice" && jb(x, "mute") != Some(true));
        if let Some(m) = js(&info, "audio").map(PathBuf::from).filter(|p| voiced && p.is_file()) {
            return Some((m, false));
        }
    }
    if let Some(l) = ls.iter().find(|l| jsd(l, "kind", "") == kind) {
        return Some((PathBuf::from(jsd(l, "file", "")), true));
    }
    let m = mix.or_else(|| js(&info, "audio").map(PathBuf::from)).filter(|p| p.is_file())?;
    Some((m, false))
}

// ---------- beats ----------

const SR: usize = 11025;
const HOP: usize = 256;

/// How strongly something starts at each hop (half-wave rectified rise of the log energy in four bands).
pub fn onset_envelope(x: &[f32]) -> Vec<f32> {
    let win = HOP * 2;
    if x.len() < win * 4 {
        return vec![];
    }
    let n = (x.len() - win) / HOP;
    // four bands by simple one-pole splits: low, low-mid, high-mid, high
    let mut bands = vec![vec![0f32; n]; 4];
    let (mut l1, mut l2, mut l3) = (0f32, 0f32, 0f32);
    let mut acc = [0f32; 4];
    let mut hop_i = 0usize;
    let mut k = 0usize;
    for (i, &s) in x.iter().enumerate() {
        l1 += 0.06 * (s - l1);
        l2 += 0.2 * (s - l2);
        l3 += 0.5 * (s - l3);
        let b = [l1, l2 - l1, l3 - l2, s - l3];
        for j in 0..4 {
            acc[j] += b[j] * b[j];
        }
        k += 1;
        if k == HOP {
            if hop_i < n {
                for j in 0..4 {
                    bands[j][hop_i] = (1.0 + 1000.0 * acc[j] / HOP as f32).ln();
                }
            }
            hop_i += 1;
            acc = [0.0; 4];
            k = 0;
        }
        if i >= (n + 1) * HOP {
            break;
        }
    }
    let mut env = vec![0f32; n];
    for b in &bands {
        for i in 1..n {
            env[i] += (b[i] - b[i - 1]).max(0.0);
        }
    }
    // take away the slow trend, keep what stands out
    let w = 16usize;
    let mut out = vec![0f32; n];
    for i in 0..n {
        let (a, z) = (i.saturating_sub(w), (i + w).min(n - 1));
        let mean = env[a..=z].iter().sum::<f32>() / (z - a + 1) as f32;
        out[i] = (env[i] - mean).max(0.0);
    }
    out
}

/// Beats per minute (60..180) by autocorrelation of the onset envelope, and the beats themselves (seconds),
/// placed on the grid of that tempo at the phase that lands on the most onsets, each pulled to the strongest
/// onset near it.
pub fn beats_of(env: &[f32]) -> Option<(f64, Vec<f64>)> {
    let fps = SR as f64 / HOP as f64;
    let n = env.len();
    if n < (fps * 4.0) as usize {
        return None;
    }
    let lag_of = |bpm: f64| (fps * 60.0 / bpm).round() as usize;
    let (lo, hi) = (lag_of(180.0), lag_of(60.0));
    let mut best = (0usize, 0f64);
    for lag in lo..=hi.min(n / 2) {
        let mut s = 0f64;
        for i in lag..n {
            s += env[i] as f64 * env[i - lag] as f64;
        }
        s /= (n - lag) as f64;
        // a gentle pull towards 120 bpm, where most music sits, so a half or double tempo does not win by a hair
        let bpm = fps * 60.0 / lag as f64;
        let w = (-((bpm / 120.0).log2().powi(2)) / (2.0 * 0.9f64.powi(2))).exp();
        if s * w > best.1 {
            best = (lag, s * w);
        }
    }
    if best.0 == 0 {
        return None;
    }
    // refine the period to a fraction of a hop
    let lag = best.0;
    let ac = |l: usize| -> f64 { (l..n).map(|i| env[i] as f64 * env[i - l] as f64).sum::<f64>() / (n - l) as f64 };
    let (a, b, cc) = (ac(lag - 1), ac(lag), ac(lag + 1));
    let d = a - 2.0 * b + cc;
    let period = lag as f64 + if d.abs() > 1e-12 { 0.5 * (a - cc) / d } else { 0.0 };
    // the phase that lands on the most onsets
    let mut best_ph = (0usize, -1f64);
    for ph in 0..lag {
        let mut s = 0f64;
        let mut t = ph as f64;
        while (t as usize) < n {
            s += env[t as usize] as f64;
            t += period;
        }
        if s > best_ph.1 {
            best_ph = (ph, s);
        }
    }
    let mut beats = vec![];
    let mut t = best_ph.0 as f64;
    let reach = (period * 0.12).max(1.0) as isize;
    while (t as usize) < n {
        let c = t.round() as isize;
        let mut at = c;
        let mut top = -1f32;
        for i in (c - reach).max(0)..=(c + reach).min(n as isize - 1) {
            if env[i as usize] > top {
                top = env[i as usize];
                at = i;
            }
        }
        beats.push(((at as f64 + 0.5) / fps * 1000.0).round() / 1000.0);
        t += period;
    }
    beats.dedup_by(|x, y| (*x - *y).abs() < 0.05);
    Some(((fps * 60.0 / period * 10.0).round() / 10.0, beats))
}

fn t_beats(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    let (src, own) = match js(a, "file").filter(|s| !s.is_empty()) {
        Some(p) => {
            let p = if Path::new(p).is_absolute() { PathBuf::from(p) } else { f.dir.join(p) };
            (p, true)
        }
        None => sound_of(c, &f, "music").ok_or_else(|| anyhow!("the film has no sound yet: add music (audio/music.wav or a clip) first"))?,
    };
    let ff = need_tool(&c.cfg, "ffmpeg")?;
    let raw = proc::ffmpeg_bytes(&ff, &["-i".into(), fwd(&src), "-ac".into(), "1".into(), "-ar".into(), SR.to_string(), "-f".into(), "f32le".into(), "-".into()])?;
    let x: Vec<f32> = raw.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect();
    let env = onset_envelope(&x);
    let (bpm, times) = beats_of(&env).ok_or_else(|| anyhow!("no steady beat found in {} (it is too short or has no rhythm)", fwd(&src)))?;
    let rel = src.strip_prefix(&f.dir).map(fwd).unwrap_or_else(|_| fwd(&src));
    // save=false only returns the sound's own beats (seconds of the file, all of them), so a music
    // clip can be cut or repeated on its beats without touching the film's beats
    if jb(a, "save") == Some(false) {
        return Ok(json!({"beats": {"bpm": bpm, "times": times, "src": rel}, "count": times.len()}));
    }
    let info = film::info(&c.cfg, &f);
    let dur = jfd(&info, "dur", f64::MAX);
    let times: Vec<f64> = times.into_iter().filter(|t| *t < dur).collect();
    let beats = json!({"bpm": bpm, "times": times, "src": rel, "music_only": own});
    let mut tw = crate::studio::tweaks(&f);
    tw["beats"] = beats.clone();
    write_json(&f.dir.join("tweaks.json"), &tw)?;
    Ok(json!({"beats": beats, "count": times.len(), "note": if own { "the beats of the music track" } else { "the beats of the whole mix (no music track of its own): voices and effects may add a few" }}))
}

// ---------- captions from the voice ----------

/// Phrases of at most `per` words, broken at pauses and at the end of sentences: (start, end, text).
pub fn phrases(words: &[Word], per: usize) -> Vec<(f64, f64, String)> {
    let mut out = vec![];
    let mut cur: Vec<&Word> = vec![];
    for w in words {
        let brk = cur.last().map(|l| w.s - l.e > 0.6 || l.w.ends_with(['.', '?', '!', ',', ';', ':'])).unwrap_or(false);
        if !cur.is_empty() && (cur.len() >= per || brk) {
            out.push((cur[0].s, cur.last().unwrap().e, cur.iter().map(|x| x.w.as_str()).collect::<Vec<_>>().join(" ")));
            cur.clear();
        }
        cur.push(w);
    }
    if !cur.is_empty() {
        out.push((cur[0].s, cur.last().unwrap().e, cur.iter().map(|x| x.w.as_str()).collect::<Vec<_>>().join(" ")));
    }
    // each stays until the next starts (at most 0.6 s after its last word), and at least half a second
    for i in 0..out.len() {
        let next = out.get(i + 1).map(|x| x.0).unwrap_or(f64::MAX);
        out[i].1 = (out[i].1 + 0.6).min(next).max(out[i].0 + 0.5);
        out[i].0 = (out[i].0 * 100.0).round() / 100.0;
        out[i].1 = (out[i].1 * 100.0).round() / 100.0;
    }
    out
}

fn t_captions(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    let (src, own) = sound_of(c, &f, "voice").ok_or_else(|| anyhow!("the film has no sound yet: add its voice (audio/vo.wav) or a mix first"))?;
    let ff = need_tool(&c.cfg, "ffmpeg")?;
    // a small project of its own under .videohub, so the transcription tools work as for any recording
    let dir = f.dir.join(".videohub").join("captions");
    std::fs::create_dir_all(dir.join("assets"))?;
    std::fs::create_dir_all(dir.join("build"))?;
    c.rep.p(0.02, "reading the voice");
    proc::ffmpeg(&ff, &["-y".into(), "-i".into(), fwd(&src), "-vn".into(), "-ac".into(), "1".into(), "-ar".into(), "16000".into(), "-c:a".into(), "pcm_s16le".into(), fwd(&dir.join("assets/audio16k.wav"))], None, 0.0, &proc::Rep::none(), "voice")?;
    let p = Project { dir: dir.clone(), manifest: json!({"id": "captions", "title": "captions"}) };
    let w = crate::media::transcribe(&c.cfg, &p, js(a, "backend"), js(a, "lang"), js(a, "model"), &c.rep)?;
    let per = (jfd(a, "words", 4.0) as usize).clamp(1, 12);
    let ph = phrases(&w.words, per);
    if ph.is_empty() {
        bail!("no words were heard in the film's sound");
    }
    let info = film::info(&c.cfg, &f);
    let (fw, fh) = (jfd(&info, "width", 1080.0), jfd(&info, "height", 1920.0));
    let m = fw.min(fh);
    let style = jsd(a, "style", "pop").to_string();
    let mut tw = crate::studio::tweaks(&f);
    let mut items: Vec<Value> = ja(&tw, "items2d").to_vec();
    // a new run replaces the captions an earlier run made (and what is in their group), never other layers
    let old: Vec<String> = items.iter().filter(|x| jb(x, "captions") == Some(true)).map(|x| jsd(x, "id", "").to_string()).collect();
    items.retain(|x| !old.iter().any(|o| o == jsd(x, "id", "") || o == jsd(x, "parent", "")));
    let gid = format!("cap{}", now_ms() % 1_000_000_000);
    let (w_box, h_box) = ((fw * 0.86).round(), (m * 0.16).round());
    let (x0, y0) = (((fw - w_box) / 2.0).round(), (fh * if fh > fw { 0.72 } else { 0.8 }).round());
    let dur = jfd(&info, "dur", ph.last().map(|p| p.1).unwrap_or(10.0));
    items.push(json!({"id": gid, "kind": "group", "label": "Captions", "captions": true, "t0": 0, "t1": (dur * 100.0).round() / 100.0, "x": x0, "y": y0, "w": w_box, "h": h_box, "opacity": 1, "fade": 0}));
    for (i, (s, e, text)) in ph.iter().enumerate() {
        let mut it = json!({"id": format!("{gid}-{i}"), "kind": "text", "parent": gid, "label": text.chars().take(40).collect::<String>(), "t0": s, "t1": e,
            "x": x0, "y": y0, "w": w_box, "h": h_box, "opacity": 1, "fade": 0.12, "text": text, "size": (m * 0.06).round(), "weight": 800,
            "color": "#ffffff", "stroke": "#000000", "strokeWidth": (m * 0.008).round().max(4.0), "shadow": "rgba(0,0,0,0.5)", "shadowBlur": 12, "shadowY": 3});
        match style.as_str() {
            "box" => {
                it["bg"] = json!("rgba(0,0,0,0.72)");
                it["radius"] = json!((m * 0.025).round());
                it["stroke"] = Value::Null;
                it["anim"] = json!("fade");
            }
            "plain" => it["anim"] = json!("fade"),
            _ => {
                it["anim"] = json!("none");
                it["animOut"] = json!("none");
                it["split"] = json!({"by": "word", "anim": "pop", "dur": 0.25, "stagger": ((e - s) / text.split_whitespace().count().max(1) as f64 * 0.6).clamp(0.04, 0.3)});
            }
        }
        items.push(it);
    }
    tw["items2d"] = json!(items);
    write_json(&f.dir.join("tweaks.json"), &tw)?;
    Ok(json!({"group": gid, "captions": ph.len(), "words": w.words.len(), "lang": w.lang, "from": if own { "the voice track" } else { "the whole mix" }, "replaced": !old.is_empty(),
              "note": "each phrase is a text layer inside the group `Captions`: move or restyle the group to change them all, fix a word by editing its layer"}))
}

pub const TOOLS: &[Tool] = &[
    Tool { name: "hub_beats", desc: "Find the beat of the film's music (its music track, else the mix, or `file`): the tempo and every beat, saved in tweaks.json `beats` so the timeline shows them, bars snap to them and layers can be cut on the beat.", params: &[("film!", "string", "Film"), ("file", "string", "Another sound in the film folder"), ("save", "boolean", "false: only return the sound's own beats (seconds of the file), nothing saved")], long: false, app_only: false, run: t_beats },
    Tool { name: "hub_captions", desc: "Captions from the film's voice (its voice track, else the mix): transcribed on this computer (or with the configured service), one text layer per phrase in a `Captions` group, timed to the words. style: pop (word by word, default), box, plain. A new run replaces the captions of the last one.", params: &[("film!", "string", "Film"), ("words", "number", "Words per caption, default 4"), ("style", "string", "pop | box | plain"), ("lang", "string", "Language code, default auto"), ("backend", "string", "whisper.cpp | openai | groq | elevenlabs")], long: true, app_only: false, run: t_captions },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_a_steady_beat() {
        // clicks at 120 bpm for 12 s over a little noise
        let mut x = vec![0f32; SR * 12];
        let mut r = 1u32;
        for s in x.iter_mut() {
            r = r.wrapping_mul(1664525).wrapping_add(1013904223);
            *s = ((r >> 9) as f32 / (1u32 << 23) as f32 - 0.5) * 0.02;
        }
        for k in 0..24 {
            let at = (0.25 + k as f64 * 0.5) * SR as f64;
            for i in 0..400 {
                let j = at as usize + i;
                if j < x.len() {
                    x[j] += (1.0 - i as f32 / 400.0) * if i % 2 == 0 { 0.9 } else { -0.9 };
                }
            }
        }
        let env = onset_envelope(&x);
        let (bpm, beats) = beats_of(&env).expect("a beat");
        assert!((bpm - 120.0).abs() < 3.0, "bpm {bpm}");
        assert!(beats.len() >= 20, "{} beats", beats.len());
        // every found beat is near a click
        for b in &beats {
            let off = ((b - 0.25) / 0.5 - ((b - 0.25) / 0.5).round()).abs() * 0.5;
            assert!(off < 0.06, "beat {b} is {off} s from a click");
        }
    }

    #[test]
    fn phrases_break_at_pauses() {
        let w = |t: &str, s: f64, e: f64| Word { w: t.into(), s, e, p: 1.0 };
        let ws = vec![w("Hello", 0.0, 0.3), w("there.", 0.35, 0.7), w("This", 2.0, 2.2), w("is", 2.25, 2.3), w("a", 2.35, 2.4), w("test", 2.45, 2.8), w("again", 2.85, 3.2)];
        let p = phrases(&ws, 4);
        assert_eq!(p.len(), 3);
        assert_eq!(p[0].2, "Hello there.");
        assert_eq!(p[1].2, "This is a test");
        assert!(p[0].1 <= p[1].0);
    }
}
