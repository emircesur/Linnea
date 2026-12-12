//! The edits a person makes without code, kept in the film's `tweaks.json` as VideoHub does:
//! `sound` and `audio.clips` (the sound layer mixer, applied by rebuilding audio/mix.wav),
//! `items2d` (2D layers drawn over the film by the linnea2d.js hook, in the preview and in renders),
//! and the Thumbnail Studio (`thumbnails/<id>/`: a laid-out brief, variants Claude makes, the final).
use crate::config::*;
use crate::film::{self, Film};
use crate::proc;
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use base64::Engine;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

fn film_of(c: &Ctx, a: &Value) -> Result<Film> {
    film::open(&c.cfg, js(a, "film").or_else(|| js(a, "project")).unwrap_or(""))
}
fn tweaks_path(f: &Film) -> PathBuf {
    f.dir.join("tweaks.json")
}
pub fn tweaks(f: &Film) -> Value {
    read_json_or(&tweaks_path(f), json!({}))
}
/// Merge into tweaks.json without touching keys this call does not name.
fn save_tweaks(f: &Film, patch: &Value) -> Result<Value> {
    let mut t = tweaks(f);
    for (k, v) in patch.as_object().into_iter().flatten() {
        t[k] = v.clone();
    }
    write_json(&tweaks_path(f), &t)?;
    Ok(t)
}
fn data_url_bytes(s: &str) -> Result<Vec<u8>> {
    let b = s.split_once("base64,").map(|x| x.1).unwrap_or(s);
    Ok(base64::engine::general_purpose::STANDARD.decode(b.trim())?)
}

// ---------- sound layers ----------

const VOICE: &[&str] = &["audio/st_vo.wav", "data/vo.wav", "audio/vo.wav", "audio/voice.wav", "stems/vo.wav"];
const MUSIC: &[&str] = &["audio/music.wav", "audio/st_bed.wav", "audio/bed.wav", "stems/music.wav"];
const SFX: &[&str] = &["audio/sfx.wav", "audio/st_sfx.wav", "stems/sfx.wav"];

/// The film's sound layers: stems when it has them, else its one mix (the untouched original).
pub fn layers(c: &Ctx, f: &Film) -> (Vec<Value>, Option<PathBuf>) {
    let info = film::info(&c.cfg, f);
    let mix = js(&info, "audio").map(PathBuf::from);
    let mut out = vec![];
    let mut seen: Vec<PathBuf> = vec![];
    for (kind, list) in [("voice", VOICE), ("music", MUSIC), ("sfx", SFX)] {
        if let Some(p) = list.iter().map(|r| f.dir.join(r)).find(|p| p.is_file()) {
            seen.push(p.clone());
            out.push(json!({"id": kind, "kind": kind, "file": fwd(&p)}));
        }
    }
    if let Ok(rd) = std::fs::read_dir(f.dir.join("stems")) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().map(|x| x == "wav").unwrap_or(false) && !seen.contains(&p) {
                let id = p.file_stem().unwrap_or_default().to_string_lossy().to_string();
                out.push(json!({"id": id, "kind": "stem", "file": fwd(&p)}));
            }
        }
    }
    if out.is_empty() {
        if let Some(m) = &mix {
            // a mix Linnea built is not a sound of the film's own: its original is the copy kept before the
            // first build, or nothing when the film had no sound and the mix is only the clips
            let orig = orig_of(m);
            let src = if !made_here(m) { Some(m.clone()) } else if orig.is_file() { Some(orig) } else { None };
            if let Some(src) = src {
                out.push(json!({"id": "mix", "kind": "mix", "file": fwd(&src)}));
            }
        }
    }
    (out, mix)
}
fn orig_of(mix: &Path) -> PathBuf {
    mix.with_file_name(format!("{}.vhorig.wav", mix.file_stem().unwrap_or_default().to_string_lossy()))
}
fn made_of(mix: &Path) -> PathBuf {
    mix.with_file_name(format!("{}.vhmade.json", mix.file_stem().unwrap_or_default().to_string_lossy()))
}
fn stamp(p: &Path) -> Value {
    let m = std::fs::metadata(p).ok();
    let ms = m.as_ref().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
    json!({"len": m.map(|m| m.len()).unwrap_or(0), "modified": ms})
}
/// Whether the mix on disk is the one Linnea built last. When someone (Claude, an editor) writes a new mix,
/// that file is the film's own sound again. Films mixed before this was recorded count as built here when
/// they kept an original.
fn made_here(mix: &Path) -> bool {
    match std::fs::read_to_string(made_of(mix)).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
        Some(v) => v == stamp(mix),
        None => orig_of(mix).is_file(),
    }
}

fn t_sound(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    let mut tw = tweaks(&f);
    if let Some(set) = a.get("set").filter(|s| s.is_object()) {
        let mut s = tw["sound"].clone();
        if !s.is_object() {
            s = json!({});
        }
        merge(&mut s, set);
        tw = save_tweaks(&f, &json!({"sound": s}))?;
    }
    let mut new_clips = a.get("clips").filter(|x| x.is_array()).cloned();
    // one clip changed by its id: {id, gain, mute, at, name}, without sending the whole list
    if let Some(one) = a.get("clip").filter(|x| x.is_object()) {
        let id = jsd(one, "id", "");
        let mut list = ja(&tw["audio"], "clips").to_vec();
        let Some(c) = list.iter_mut().find(|c| jsd(c, "id", "") == id) else { bail!("no sound clip with id {id}; hub_sound lists them") };
        for k in ["gain", "mute", "at", "name", "from", "len", "speed", "fadeIn", "fadeOut", "vol", "kind", "fadeInCurve", "fadeOutCurve", "pan", "voice"] {
            if let Some(v) = one.get(k).filter(|v| !v.is_null()) {
                c[k] = v.clone();
            }
        }
        new_clips = Some(json!(list));
    }
    if let Some(clips) = new_clips {
        let mut au = tw["audio"].clone();
        if !au.is_object() {
            au = json!({});
        }
        // every clip keeps an id, so it can be found, muted and turned up or down on its own
        let clips: Vec<Value> = clips.as_array().cloned().unwrap_or_default().into_iter().map(|mut c| {
            if jsd(&c, "id", "").is_empty() {
                c["id"] = json!(new_id("a"));
            }
            // what hub_sound works out (length, full path) is not stored
            if let Some(o) = c.as_object_mut() {
                o.remove("dur");
                o.remove("path");
            }
            c
        }).collect();
        au["clips"] = json!(clips);
        tw = save_tweaks(&f, &json!({"audio": au}))?;
        if jb(a, "apply") == Some(true) {
            apply_sound(&c.cfg, c, &f)?;
        }
    }
    let (ls, mix) = layers(c, &f);
    // how long each clip plays, for the timeline
    let clips: Vec<Value> = ja(&tw["audio"], "clips").iter().map(|cl| {
        let mut cl = cl.clone();
        cl["path"] = json!(fwd(&f.dir.join(jsd(&cl, "file", ""))));
        // a trimmed clip (from, len: seconds of the file) plays len / speed seconds
        let sp = jfd(&cl, "speed", 1.0).max(0.05);
        if let Some(l) = jf(&cl, "len") {
            cl["dur"] = json!((l / sp * 100.0).round() / 100.0);
        } else if let Some(d) = film::audio_len(&c.cfg, &f.dir.join(jsd(&cl, "file", ""))) {
            cl["dur"] = json!(((d - jfd(&cl, "from", 0.0)).max(0.0) / sp * 100.0).round() / 100.0);
        }
        cl
    }).collect();
    Ok(json!({"layers": ls, "mix": mix.map(|m| fwd(&m)), "sound": tw["sound"], "clips": clips,
              "note": "sound = {levels: {layer: dB}, mute: [layer], solo: layer or clip id, removeMusic, duck: [{from, to, db}]}; clips = [{id, file, at, gain (dB), mute, name, from (s into the file), len (s of the file), speed (0.25..4), link (the video layer it belongs to)}]; clip={id, gain|mute|at|name|from|len|speed} changes one (apply=true rebuilds the mix at once). hub_sound_apply rebuilds the mix the preview and renders use."}))
}

/// a clip's volume keys and fades as ffmpeg filters, applied after the trim and the speed (t = the clip's own
/// playing second). The volume line goes straight between the keys in dB; before the first key and after the last it
/// keeps their value. Empty when the clip has neither.
/// a line of volume keys ([{t, db}], straight between keys, held before the first and after the last) as an
/// ffmpeg volume filter (",volume=..."); empty without keys. Used by each clip's line and by the master line.
pub fn vol_keys_filter(keys: &[Value]) -> String {
    // Levels are rounded to the 0.001 dB the filter is written with before the steps are taken, so the steps add up
    // to exactly the last key's level however many keys there are.
    let q = |d: f64| (d * 1000.0).round() / 1000.0;
    let mut ks: Vec<(f64, f64)> = keys.iter().filter_map(|k| Some((jf(k, "t")?.max(0.0), q(jf(k, "db")?.clamp(-60.0, 12.0))))).collect();
    ks.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    if ks.is_empty() {
        return String::new();
    }
    // The line through the keys is the first value plus one clamped ramp per step (a jump for keys at the same
    // time). FFmpeg's expression parser stops at about 90 terms, nested or added, so the ramps are split over
    // several volume filters in a row: their dB add up, so the result is the same line for any number of keys.
    let mut ramps: Vec<String> = vec![];
    for w in ks.windows(2) {
        let ((t0, d0), (t1, d1)) = (w[0], w[1]);
        if (d1 - d0).abs() < 1e-9 {
            continue;
        }
        ramps.push(if t1 - t0 < 1e-4 { format!("+({:.3})*gte(t,{t1:.4})", d1 - d0) } else { format!("+({:.3})*clip((t-{t0:.4})/{:.4},0,1)", d1 - d0, t1 - t0) });
    }
    let first = format!("{:.3}", ks[0].1);
    if ramps.is_empty() {
        return format!(",volume=volume='pow(10,({first})/20)':eval=frame");
    }
    ramps
        .chunks(VOL_RAMPS_PER_FILTER)
        .enumerate()
        .map(|(i, ch)| format!(",volume=volume='pow(10,({}{})/20)':eval=frame", if i == 0 { first.as_str() } else { "0" }, ch.concat()))
        .collect()
}

/// How many ramps one volume filter holds (FFmpeg rejects expressions of about 90 terms and more).
const VOL_RAMPS_PER_FILTER: usize = 32;

/// "ready voice" on a speech clip (voice: {eq, gate, comp, deesser}, each on unless false): low cut and a
/// little presence, a gate for the room noise between words, a gentle compressor and a de-esser, in that order.
fn voice_ready(cl: &Value) -> String {
    let v = &cl["voice"];
    if !v.is_object() || jb(v, "on") == Some(false) {
        return String::new();
    }
    let enable = |k: &str| jb(v, k) != Some(false);
    let mut o = String::new();
    if enable("eq") {
        o.push_str(",highpass=f=80,equalizer=f=250:t=q:w=1.2:g=-2,equalizer=f=3500:t=q:w=1:g=2.5");
    }
    if enable("gate") {
        o.push_str(",agate=threshold=0.015:ratio=3:attack=3:release=150:range=0.1");
    }
    if enable("comp") {
        o.push_str(",acompressor=threshold=0.1:ratio=3:attack=8:release=120:makeup=1.6");
    }
    if enable("deesser") {
        o.push_str(",deesser=i=0.4:m=0.5:f=0.5");
    }
    o
}

/// the shape of a fade (linear, power, s, exp, log) as ffmpeg's afade curve; nothing for the straight one.
fn fade_curve(cl: &Value, k: &str) -> &'static str {
    match jsd(cl, k, "") { "power" => ":curve=qsin", "s" => ":curve=hsin", "exp" => ":curve=exp", "log" => ":curve=log", _ => "" }
}

pub fn clip_envelope(cfg: &Config, file: &std::path::Path, cl: &Value) -> String {
    let mut out = vol_keys_filter(&ja(cl, "vol"));
    let fi = jfd(cl, "fadeIn", 0.0);
    if fi > 0.005 {
        out.push_str(&format!(",afade=t=in:d={fi:.3}{}", fade_curve(cl, "fadeInCurve")));
    }
    let fo = jfd(cl, "fadeOut", 0.0);
    if fo > 0.005 {
        let sp = jfd(cl, "speed", 1.0).max(0.05);
        // The part of the file that really plays: the clip's length, but never more than the file has after `from`.
        let avail = film::audio_len(cfg, file).map(|d| (d - jfd(cl, "from", 0.0)).max(0.0));
        let len = match (jf(cl, "len"), avail) {
            (Some(l), Some(a)) => Some(l.min(a)),
            (l, a) => l.or(a),
        };
        if let Some(l) = len {
            let d = l / sp;
            out.push_str(&format!(",afade=t=out:st={:.3}:d={:.3}{}", (d - fo).max(0.0), fo.min(d), fade_curve(cl, "fadeOutCurve")));
        }
    }
    out
}

/// the kind of a sound clip (voice, music, sfx, ambience): its `kind`, or what its name and file suggest
/// (the same guess as the editor's Essential sound panel).
pub fn group_of_clip(cl: &Value) -> String {
    if let Some(t) = js(cl, "kind").filter(|t| !t.is_empty()) {
        return t.to_string();
    }
    let n = format!("{} {}", jsd(cl, "name", ""), jsd(cl, "file", "")).to_lowercase();
    let fnum = n.split(|c: char| c == '/' || c == '\\' || c == ' ').any(|x| {
        let b = x.trim_end_matches(".mp3").trim_end_matches(".wav");
        b.len() > 1 && b.len() < x.len() && b.starts_with('f') && b[1..].chars().all(|c| c.is_ascii_digit())
    });
    let has = |ks: &[&str]| ks.iter().any(|k| n.contains(k));
    // the words are matched in file and clip names, in English and in Portuguese
    if fnum || has(&["voice", "narra", "dialog", "speech", "voz", "fala", "frase"]) {
        "voice".into()
    } else if has(&["music", "song", "soundtrack", "musica", "música", "trilha"]) {
        "music".into()
    } else if has(&["ambien", "room", "rain", "chuva"]) {
        "ambience".into()
    } else if has(&["sfx", "whoosh", "pop", "ding", "click", "impact", "stamp", "carimbo", "batida", "efeito"]) {
        "sfx".into()
    } else {
        String::new()
    }
}

/// Track mixer: (is it heard, its group's level in dB) for a sound of group g; sound.groups = {g: {db, mute, solo}}.
fn group_level(s: &Value, g: &str) -> (bool, f64) {
    let gs = &s["groups"];
    let any_solo = gs.as_object().map(|o| o.values().any(|v| jb(v, "solo") == Some(true))).unwrap_or(false);
    let me = &gs[g];
    if jb(me, "mute") == Some(true) || (any_solo && jb(me, "solo") != Some(true)) {
        return (false, 0.0);
    }
    (true, jfd(me, "db", 0.0))
}

/// left-right balance of a group strip plus the clip's own (-1 left .. 1 right) as a filter; nothing at 0.
fn pan_filter(s: &Value, g: &str, own: f64) -> String {
    let p = (jfd(&s["groups"][g], "pan", 0.0) + own).clamp(-1.0, 1.0);
    if p.abs() < 0.005 { String::new() } else { format!(",stereotools=balance_out={p:.3}") }
}

fn db_lin(db: f64) -> f64 {
    10f64.powf(db / 20.0)
}

pub fn apply_sound(cfg: &Config, c: &Ctx, f: &Film) -> Result<Value> {
    mix_to(cfg, c, f, None, None)
}

/// The mix as apply_sound makes it; with `only` a group (voice, music, sfx, ambience) only that
/// group's sounds go in, and with `out` it is written there (the film's mix.wav is not touched).
fn mix_to(cfg: &Config, c: &Ctx, f: &Film, only: Option<&str>, out: Option<&Path>) -> Result<Value> {
    let ff = need_tool(cfg, "ffmpeg")?;
    let info = film::info(cfg, f);
    let dur = jfd(&info, "dur", 10.0);
    let tw = tweaks(f);
    let s = &tw["sound"];
    let (ls, mix) = layers(c, f);
    let mix = mix.unwrap_or_else(|| f.dir.join("audio").join("mix.wav"));
    if ls.is_empty() && ja(&tw["audio"], "clips").is_empty() {
        bail!("the film has no sound yet: put audio/mix.wav or stems in it, or add clips");
    }
    // Keep the untouched original once, as VideoHub does; a mix someone wrote since the last build is the
    // new original
    let orig = orig_of(&mix);
    if out.is_none() && mix.is_file() && !made_here(&mix) {
        std::fs::copy(&mix, &orig)?;
    }
    let muted: Vec<String> = ja(s, "mute").iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect();
    let solo = jsd(s, "solo", "").to_string();
    let mut args: Vec<String> = vec![];
    let mut g: Vec<String> = vec![];
    let mut labels: Vec<String> = vec![];
    let mut n = 0;
    for l in &ls {
        let id = jsd(l, "id", "");
        let kind = jsd(l, "kind", "");
        if muted.iter().any(|m| m == id) || (!solo.is_empty() && solo != id) || (kind == "music" && jb(s, "removeMusic") == Some(true)) {
            continue;
        }
        // Track mixer: stems follow their group (voice, music, sfx); the mix only the master
        let gk = if matches!(kind, "voice" | "music" | "sfx") { kind } else { "" };
        let gl = if gk.is_empty() { (true, 0.0) } else { group_level(s, gk) };
        if only.is_some_and(|o| o != gk) {
            continue;
        }
        if !gl.0 {
            continue;
        }
        let file = if kind == "mix" && orig.is_file() { fwd(&orig) } else { jsd(l, "file", "").to_string() };
        args.extend(["-i".into(), file]);
        let mut chain = format!("[{n}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume={:.4}{}", db_lin(jfd(&s["levels"], id, 0.0) + gl.1), if gk.is_empty() { String::new() } else { pan_filter(s, gk, 0.0) });
        if kind == "music" || (kind == "mix" && ls.len() == 1) {
            for d in ja(s, "duck") {
                chain.push_str(&format!(",volume=enable='between(t,{:.3},{:.3})':volume={:.4}", jfd(d, "from", 0.0), jfd(d, "to", 0.0), db_lin(jfd(d, "db", -8.0))));
            }
        }
        g.push(format!("{chain}[l{n}]"));
        labels.push(format!("[l{n}]"));
        n += 1;
    }
    for cl in ja(&tw["audio"], "clips") {
        let p = f.dir.join(jsd(cl, "file", ""));
        if !p.is_file() || jb(cl, "mute") == Some(true) || (!solo.is_empty() && solo != jsd(cl, "id", "")) {
            continue;
        }
        let gl = group_level(s, &group_of_clip(cl));
        if only.is_some_and(|o| o != group_of_clip(cl)) {
            continue;
        }
        if !gl.0 {
            continue;
        }
        // a video without a sound track has nothing to give the mix
        if let Some(fp) = find_tool(&c.cfg, "ffprobe") {
            if proc::probe(&fp, &p).map(|m| !m.has_audio).unwrap_or(false) {
                continue;
            }
        }
        args.extend(["-i".into(), fwd(&p)]);
        // trimmed (from, len: seconds of the file) and sped up or slowed down (atempo takes 0.5..2 per step)
        let mut pre = String::new();
        let from = jfd(cl, "from", 0.0).max(0.0);
        if from > 0.0 || jf(cl, "len").is_some() {
            pre.push_str(&format!("atrim=start={from:.4}"));
            if let Some(l) = jf(cl, "len") {
                pre.push_str(&format!(":duration={:.4}", l.max(0.01)));
            }
            pre.push_str(",asetpts=PTS-STARTPTS,");
        }
        let mut sp = jfd(cl, "speed", 1.0).clamp(0.25, 4.0);
        while (sp - 1.0).abs() > 1e-3 {
            let step = sp.clamp(0.5, 2.0);
            pre.push_str(&format!("atempo={step:.4},"));
            sp /= step;
        }
        // the clip's own volume line (vol: [{t: s from the clip start, db}]) and fades (fadeIn, fadeOut: s)
        let env = clip_envelope(cfg, &p, cl);
        let voice = voice_ready(cl);
        let pan = pan_filter(s, &group_of_clip(cl), jfd(cl, "pan", 0.0));
        g.push(format!("[{n}:a]{pre}aformat=sample_rates=48000:channel_layouts=stereo{voice},volume={:.4}{env}{pan},adelay={}:all=1[l{n}]", db_lin(jfd(cl, "gain", 0.0) + gl.1), (jfd(cl, "at", 0.0) * 1000.0).round() as i64));
        labels.push(format!("[l{n}]"));
        n += 1;
    }
    if labels.is_empty() {
        args.extend(["-f".into(), "lavfi".into(), "-i".into(), "anullsrc=r=48000:cl=stereo".into()]);
        g.push(format!("[{n}:a]anull[l{n}]"));
        labels.push(format!("[l{n}]"));
    }
    g.push(format!("{}amix=inputs={}:normalize=0:duration=longest:dropout_transition=0,volume={:.4}{},alimiter=limit=0.95,apad[out]", labels.concat(), labels.len(), db_lin(jfd(s, "master", 0.0)), vol_keys_filter(&ja(s, "masterVol"))));
    let mix = out.map(|o| o.to_path_buf()).unwrap_or(mix);
    std::fs::create_dir_all(mix.parent().unwrap())?;
    let tmp = mix.with_extension("tmp.wav");
    args.extend(["-filter_complex".into(), g.join(";"), "-map".into(), "[out]".into(), "-t".into(), format!("{dur:.3}"), "-c:a".into(), "pcm_s16le".into(), fwd(&tmp)]);
    proc::ffmpeg(&ff, &args, Some(&f.dir), 0.0, &proc::Rep::none(), "mix")?;
    std::fs::rename(&tmp, &mix)?;
    if out.is_some() {
        return Ok(json!({"file": fwd(&mix), "layers": n}));
    }
    write_json(&made_of(&mix), &stamp(&mix))?;
    Ok(json!({"mix": fwd(&mix), "original": orig.is_file().then(|| fwd(&orig)), "layers": n, "note": "the preview and the next render use the rebuilt mix"}))
}

/// loudness of a sound file: integrated LUFS, true peak, sample peak, range (ffmpeg loudnorm + volumedetect).
fn measure_sound(cfg: &Config, file: &Path) -> Result<Value> {
    let ff = need_tool(cfg, "ffmpeg")?;
    // two passes: volumedetect only takes 16-bit samples, so in front of loudnorm it would clip a float file's peaks
    // before they are measured; the sample peak comes from astats, which reads the samples as they are
    let err = proc::ffmpeg(&ff, &["-i".into(), fwd(file), "-vn".into(), "-af".into(), "loudnorm=print_format=json".into(), "-f".into(), "null".into(), "-".into()], None, 0.0, &proc::Rep::none(), "loudness")?;
    let peaks = proc::ffmpeg(&ff, &["-i".into(), fwd(file), "-vn".into(), "-af".into(), "astats=measure_perchannel=none:measure_overall=Peak_level".into(), "-f".into(), "null".into(), "-".into()], None, 0.0, &proc::Rep::none(), "peak")?;
    let j = err.rfind('{').and_then(|i| err[i..].find('}').map(|e| &err[i..=i + e])).ok_or_else(|| anyhow!("no loudness report"))?;
    let v: Value = serde_json::from_str(j)?;
    let num = |k: &str| v[k].as_str().and_then(|x| x.parse::<f64>().ok()).filter(|x| x.is_finite());
    let peak = peak_level(&peaks);
    Ok(json!({"file": fwd(file), "lufs": num("input_i"), "true_peak": num("input_tp"), "lra": num("input_lra"), "peak": peak}))
}

/// The overall sample peak in dBFS from astats' log ("Peak level dB: 5.936"); above 0 for a float file that clips.
fn peak_level(log: &str) -> Option<f64> {
    log.rsplit("Peak level dB:").next().filter(|_| log.contains("Peak level dB:")).and_then(|x| x.trim().split_whitespace().next()).and_then(|x| x.parse::<f64>().ok()).filter(|x| x.is_finite())
}

fn t_sound_report(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    let target = jf(a, "target").unwrap_or(-14.0);
    let file = js(a, "file").map(|p| { let p = Path::new(p); if p.is_absolute() { p.to_path_buf() } else { f.dir.join(p) } }).unwrap_or_else(|| f.dir.join("audio").join("mix.wav"));
    if !file.is_file() {
        bail!("no sound file to measure: {}", fwd(&file));
    }
    let main = measure_sound(&c.cfg, &file)?;
    let mut warnings: Vec<String> = vec![];
    if let Some(l) = jf(&main, "lufs") {
        if (l - target).abs() > 1.0 {
            warnings.push(format!("loudness {l:.1} LUFS, target {target:.0}"));
        }
    }
    if let Some(tp) = jf(&main, "true_peak") {
        if tp > -1.0 {
            warnings.push(format!("true peak {tp:.1} dBTP, above -1"));
        }
    }
    let mut stems = json!({});
    if jb(a, "stems") == Some(true) {
        let tw = tweaks(&f);
        // a kind gets a stem when a timeline clip or a sound layer of the film is of that kind
        let (ls, _) = layers(c, &f);
        let of_layer = |g: &str| matches!(g, "voice" | "music" | "sfx") && ls.iter().any(|l| jsd(l, "kind", "") == g);
        let groups: Vec<String> = ["voice", "music", "sfx", "ambience"].iter().map(|g| g.to_string()).filter(|g| of_layer(g) || ja(&tw["audio"], "clips").iter().any(|cl| &group_of_clip(cl) == g)).collect();
        for g in groups {
            let out = f.dir.join("audio").join("stems").join(format!("{g}.wav"));
            mix_to(&c.cfg, c, &f, Some(&g), Some(&out))?;
            stems[g.as_str()] = measure_sound(&c.cfg, &out)?;
        }
    }
    Ok(json!({"mix": main, "target": target, "warnings": warnings, "stems": stems}))
}

fn t_sound_apply(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    apply_sound(&c.cfg, c, &f)
}

fn t_clip_add(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    // a file in the film folder stays where it is; a library sound (sound=whoosh) or any other file is copied in
    let (rel, name) = if let Some(id) = js(a, "sound").filter(|s| !s.is_empty()) {
        let Some(snd) = crate::sfx::resolve(&c.cfg, id) else { bail!("no sound '{id}' in the library (`library` lists them)") };
        let name = snd.path.file_name().unwrap_or_default().to_string_lossy().to_string();
        let dst = f.dir.join("vhaudio").join(&name);
        if !dst.exists() {
            std::fs::create_dir_all(dst.parent().unwrap())?;
            std::fs::copy(&snd.path, &dst)?;
        }
        (format!("vhaudio/{name}"), id.to_string())
    } else {
        let given = jsd(a, "file", "");
        let inside = f.dir.join(given);
        let src = if !given.is_empty() && inside.is_file() { inside } else { PathBuf::from(given) };
        if !src.is_file() {
            bail!("no such sound: {given} (give a file in the film folder, a full path, or sound=<library id>)");
        }
        let name = src.file_name().unwrap_or_default().to_string_lossy().to_string();
        match src.strip_prefix(&f.dir) {
            Ok(r) => (fwd(r), name),
            Err(_) => {
                let dst = f.dir.join("vhaudio").join(&name);
                if !dst.exists() {
                    std::fs::create_dir_all(dst.parent().unwrap())?;
                    std::fs::copy(&src, &dst)?;
                }
                (format!("vhaudio/{name}"), name)
            }
        }
    };
    let mut tw = tweaks(&f);
    let mut clips = ja(&tw["audio"], "clips").to_vec();
    let id = new_id("a");
    clips.push(json!({"id": id, "file": rel, "name": jsd(a, "name", &name), "at": jfd(a, "at", 0.0), "gain": jfd(a, "gain", 0.0)}));
    if !tw["audio"].is_object() {
        tw["audio"] = json!({});
    }
    tw["audio"]["clips"] = json!(clips);
    save_tweaks(&f, &json!({"audio": tw["audio"]}))?;
    if jb(a, "apply") == Some(true) {
        apply_sound(&c.cfg, c, &f)?;
    }
    Ok(json!({"id": id, "clips": clips}))
}

// ---------- 2D layers ----------

const HOOK: &str = "linnea2d.js";

fn hook_installed(f: &Film, page: &str) -> bool {
    std::fs::read_to_string(f.dir.join(page)).map(|s| s.contains(HOOK) || s.contains(crate::layers::OLD_HOOK)).unwrap_or(false)
}

/// Put the newest engine next to the page; a film from before the rename gets its script tag renamed too.
fn refresh_hook(f: &Film, page: &str) -> Result<()> {
    crate::layers::copy_if_changed(&library_dir().join("film-hooks").join(HOOK), &f.dir.join(HOOK))?;
    crate::layers::rename_old_hook(&f.dir, page);
    Ok(())
}

fn install_hook(cfg: &Config, f: &Film) -> Result<()> {
    let info = film::info(cfg, f);
    let page = jsd(&info, "page", "index.html").to_string();
    refresh_hook(f, &page)?;
    if !f.dir.join("tweaks.json").is_file() {
        write_json(&f.dir.join("tweaks.json"), &json!({}))?;
    }
    if !hook_installed(f, &page) {
        let p = f.dir.join(&page);
        let s = std::fs::read_to_string(&p)?;
        let tag = format!("<script src=\"{HOOK}\"></script>\n");
        let s = match s.rfind("</body>") {
            Some(i) => format!("{}{tag}{}", &s[..i], &s[i..]),
            None => format!("{s}\n{tag}"),
        };
        std::fs::write(&p, s)?;
    }
    Ok(())
}

const MARKER_COLORS: &[&str] = &["blue", "green", "yellow", "orange", "red", "purple"];

/// Timeline markers as kept: {id, t (film seconds), name, color}, sorted by time; anything else is left out.
fn clean_markers(m: &Value) -> Value {
    let mut out: Vec<Value> = vec![];
    for x in m.as_array().into_iter().flatten() {
        let (Some(id), Some(t)) = (js(x, "id").filter(|s| !s.is_empty() && s.len() <= 64), jf(x, "t").filter(|t| t.is_finite() && *t >= 0.0)) else { continue };
        if out.iter().any(|o| jsd(o, "id", "") == id) {
            continue;
        }
        let color = js(x, "color").filter(|c| MARKER_COLORS.contains(c)).unwrap_or("blue");
        let name: String = jsd(x, "name", "").trim().chars().take(80).collect();
        let mut v = json!({"id": id, "t": (t * 1000.0).round() / 1000.0, "color": color});
        if !name.is_empty() {
            v["name"] = json!(name);
        }
        // a range marker (dur, seconds), a chapter marker (kind "chapter") and a comment (note)
        if let Some(d) = jf(x, "dur").filter(|d| d.is_finite() && *d > 0.0 && *d <= 86400.0) {
            v["dur"] = json!((d * 1000.0).round() / 1000.0);
        }
        if js(x, "kind") == Some("chapter") {
            v["kind"] = json!("chapter");
        }
        let note: String = jsd(x, "note", "").trim().chars().take(500).collect();
        if !note.is_empty() {
            v["note"] = json!(note);
        }
        out.push(v);
        if out.len() >= 1000 {
            break;
        }
    }
    out.sort_by(|a, b| jfd(a, "t", 0.0).partial_cmp(&jfd(b, "t", 0.0)).unwrap_or(std::cmp::Ordering::Equal));
    json!(out)
}

fn t_2d(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    let info = film::info(&c.cfg, &f);
    if jb(a, "install") == Some(true) {
        install_hook(&c.cfg, &f)?;
    }
    if let Some(items) = a.get("items").filter(|x| x.is_array()) {
        save_tweaks(&f, &json!({"items2d": items}))?;
    }
    if let Some(e) = a.get("edits").filter(|x| x.is_object()) {
        save_tweaks(&f, &json!({"edits": e}))?;
    }
    if let Some(m) = a.get("markers").filter(|x| x.is_array()) {
        save_tweaks(&f, &json!({"markers": clean_markers(m)}))?;
    }
    // keep the hook current, so older films get the newest engine
    if hook_installed(&f, jsd(&info, "page", "index.html")) {
        let _ = refresh_hook(&f, jsd(&info, "page", "index.html"));
    }
    if let (Some(n), Some(data)) = (js(&a["upload"], "name"), js(&a["upload"], "data")) {
        return Ok(json!({"src": crate::layers::save_upload(&f.dir, n, data)?}));
    }
    // a file the editor made (frame as SVG, Lottie) goes to the film's exports/ folder, which never counts
    // as a change to the film
    if let (Some(n), Some(txt)) = (js(&a["export"], "name"), js(&a["export"], "text")) {
        let n: String = n.chars().map(|c| if c.is_alphanumeric() || "._- ,()".contains(c) { c } else { '_' }).collect();
        if n.is_empty() || n.starts_with('.') {
            bail!("bad file name");
        }
        let d = f.dir.join("exports");
        std::fs::create_dir_all(&d)?;
        let p = d.join(&n);
        std::fs::write(&p, txt)?;
        return Ok(json!({"file": fwd(&p), "bytes": txt.len()}));
    }
    if let Some(src) = js(a, "add_image") {
        let p = PathBuf::from(src);
        if !p.is_file() {
            bail!("no such picture: {src}");
        }
        crate::layers::media_file(src)?;
        let dir = f.dir.join("vh2d");
        std::fs::create_dir_all(&dir)?;
        let name = p.file_name().unwrap_or_default().to_string_lossy().to_string();
        std::fs::copy(&p, dir.join(&name))?;
        return Ok(json!({"src": format!("vh2d/{name}")}));
    }
    Ok(json!({"items": tweaks(&f)["items2d"].as_array().cloned().unwrap_or_default(), "edits": tweaks(&f)["edits"], "markers": tweaks(&f)["markers"].as_array().cloned().unwrap_or_default(), "beats": tweaks(&f)["beats"], "installed": hook_installed(&f, jsd(&info, "page", "index.html")),
              "size": [info["width"], info["height"]], "url": info["url"],
              "note": "items2d = [{id, label, kind: text|image|rect|ellipse|counter|marker|arrow|phone|lower|progress|puppet, t0, t1, x, y, w, h (px), rot, scale, opacity, fade, anim / animOut: none|fade|slide-up|slide-down|slide-left|slide-right|pop|zoom|spin|blur|wipe, parent, hidden, locked, keys: [{t, x?, y?, w?, h?, rot?, scale?, opacity?, any style number (size, blur, shadowBlur, shadowX, shadowY, strokeWidth, borderWidth, radius, spacing, value, gradAngle, lineHeight) or colour (color, bg, bg2, stroke, shadow, border, accent, subColor), ease: linear|in|out|inOut|back|sine|expo|elastic|bounce|hold, bez: [x1, y1, x2, y2] (own curve)}], text, sub, font, weight, size, italic, align, spacing, lineHeight, upper, typing: chars|words (over reveal s), color, stroke, strokeWidth, bg, bg2 + gradAngle (gradient), radius, border, borderWidth, shadow, shadowBlur, shadowX, shadowY, blur, blend, fx, fy, fit: cover|contain, from, to, prefix, suffix, decimals, src}]. A video layer: {kind: 'video', src (add_image copies the file into vh2d/), in (s into the file), speed, loop, fit, sound (true: a linked sound clip plays its audio in the mix), gain (dB)}; it shows the exact frame in renders. A group: {kind: 'group', x, y, w, h, t0, t1} with layers whose parent is its id: it moves, turns, scales and fades them, and hiding it hides them. A puppet layer: {kind: 'puppet', puppet: name (puppet_link it first), params: {..}, states: [{state, t0 (seconds from the layer's t0), blend}], speed, pkeys: [{t (film s), p: {param: number}, ease}]}. A picture or video layer can carry grade: {exposure (stops), contrast, saturation, temp, tint (-1..1), hue (deg), lift / gamma / gain: {x, y (a colour wheel, -1..1), l (brightness, -1..1)}, lut: a .cube file (add_image copies it into vh2d/), lutMix (0..1), off (compare)}. A text layer can come in part by part: split: {by: char|word|line, anim: rise|drop|pop|fade|blur|slide|spin|wave, dur (s each), stagger (s between), start, order: forward|reverse|center|random, out (leave the same way)}. `markers` are the user's places on the timeline ({id, t, name, color}): when the user names a marker, that is the moment meant. `items` replaces the whole list: read it, change it, send it back. Drawn over the film by linnea2d.js in the preview and in renders."}))
}

// ---------- thumbnails ----------

fn thumbs_root(c: &Ctx, a: &Value) -> Result<PathBuf> {
    Ok(match js(a, "film").or_else(|| js(a, "project")).filter(|s| !s.is_empty()) {
        Some(_) => film_of(c, a)?.dir.join("thumbnails"),
        None => c.cfg.workspace().join("thumbnails"),
    })
}
/// A thumbnail id is one folder name: nothing that climbs out of the thumbnails folder.
fn safe_id(id: &str) -> bool {
    !id.is_empty() && id != "." && id != ".." && !id.contains(['/', '\\', ':']) && !id.contains("..")
}

fn thumb_dir(c: &Ctx, a: &Value) -> Result<PathBuf> {
    let id = js(a, "id").ok_or_else(|| anyhow!("`id` is the thumbnail id (hub_thumbs)"))?;
    if !safe_id(id) {
        bail!("no thumbnail '{id}'");
    }
    let d = thumbs_root(c, a)?.join(id);
    if !d.join("thumb.json").is_file() {
        bail!("no thumbnail '{id}'");
    }
    Ok(d)
}

fn images_in(d: &Path) -> Vec<String> {
    let mut v: Vec<String> = std::fs::read_dir(d)
        .map(|rd| rd.flatten().map(|e| e.path()).filter(|p| matches!(p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase().as_str(), "png" | "jpg" | "jpeg" | "webp")).map(|p| fwd(&p)).collect())
        .unwrap_or_default();
    v.sort();
    v
}

/// YouTube refuses a custom thumbnail over 2 MB.
pub const YOUTUBE_THUMB_MAX: u64 = 2 * 1024 * 1024;

fn thumb_summary(d: &Path) -> Value {
    let t = read_json_or(&d.join("thumb.json"), json!({}));
    let file = |name: &str| d.join(name).is_file().then(|| fwd(&d.join(name)));
    let bytes = |name: &str| std::fs::metadata(d.join(name)).map(|m| m.len()).ok();
    let mut out = json!({"id": d.file_name().unwrap_or_default().to_string_lossy(), "title": t["title"], "template": t["template"], "format": t["format"], "status": t["status"],
           "variants": images_in(&d.join("variants")), "final": file("final.png"), "final_jpg": file("final.jpg"), "updated": t["updated"], "dir": fwd(d)});
    if let Some(n) = bytes("final.png") {
        out["final_bytes"] = json!(n);
    }
    if let Some(n) = bytes("final.jpg") {
        out["final_jpg_bytes"] = json!(n);
        out["final_jpg_fits_youtube"] = json!(n <= YOUTUBE_THUMB_MAX);
    }
    out
}

/// The number of the next variant file: one past the highest vNN there is, so a removed variant never
/// makes the next one overwrite another.
fn next_variant(names: &[String]) -> u32 {
    names
        .iter()
        .filter_map(|p| {
            let stem = Path::new(p).file_stem()?.to_string_lossy().to_string();
            stem.strip_prefix('v')?.parse::<u32>().ok()
        })
        .max()
        .unwrap_or(0)
        + 1
}

fn t_thumbs(c: &Ctx, a: &Value) -> Result<Value> {
    let root = thumbs_root(c, a)?;
    let list: Vec<Value> = std::fs::read_dir(&root).map(|rd| rd.flatten().map(|e| e.path()).filter(|p| p.join("thumb.json").is_file()).map(|p| thumb_summary(&p)).collect()).unwrap_or_default();
    let templates: Vec<Value> = std::fs::read_dir(library_dir().join("thumbnail-templates"))
        .map(|rd| {
            let mut v: Vec<Value> = rd.flatten().filter_map(|e| read_json(&e.path()).ok()).filter(|t| t["kind"] == json!("thumbstudio-template")).map(|t| json!({"id": t["id"], "name": t["name"], "desc": t["desc"], "format": t["format"], "tags": t["tags"], "slots": t["slots"]})).collect();
            v.sort_by(|x, y| jsd(x, "name", "").cmp(jsd(y, "name", "")));
            v
        })
        .unwrap_or_default();
    Ok(json!({"thumbnails": list, "templates": templates, "folder": fwd(&root)}))
}

fn t_thumb_new(c: &Ctx, a: &Value) -> Result<Value> {
    let root = thumbs_root(c, a)?;
    let tpl = js(a, "template").map(|t| read_json(&library_dir().join("thumbnail-templates").join(format!("{t}.json")))).transpose()?;
    let title = jsd(a, "title", "Thumbnail").to_string();
    let mut doc = tpl.clone().unwrap_or(json!({"format": jsd(a, "format", "16:9"), "layers": [], "slots": {}}));
    let mut values = json!({});
    for (k, s) in doc["slots"].as_object().cloned().unwrap_or_default() {
        values[&k] = a["slots"].get(&k).cloned().unwrap_or_else(|| s["default"].clone());
    }
    doc["kind"] = json!("thumbstudio");
    doc["title"] = json!(title);
    doc["template"] = tpl.as_ref().map(|t| t["id"].clone()).unwrap_or(Value::Null);
    doc["values"] = values;
    doc["status"] = json!("draft");
    if let Some(f) = js(a, "format") {
        doc["format"] = json!(f);
    }
    let base = slug(&title);
    let mut d = root.join(&base);
    let mut n = 2;
    while d.exists() {
        d = root.join(format!("{base}-{n}"));
        n += 1;
    }
    std::fs::create_dir_all(d.join("variants"))?;
    write_json(&d.join("thumb.json"), &doc)?;
    Ok(thumb_summary(&d))
}

fn t_thumb(c: &Ctx, a: &Value) -> Result<Value> {
    let d = thumb_dir(c, a)?;
    let p = d.join("thumb.json");
    let mut doc = read_json(&p)?;
    if let Some(set) = a.get("set").filter(|s| s.is_object()) {
        merge(&mut doc, set);
        doc["updated"] = json!(now_ms());
        write_json(&p, &doc)?;
    }
    for (key, file) in [("layout", "layout.png"), ("sketch", "sketch.png"), ("final", "final.png"), ("final_jpg", "final.jpg")] {
        if let Some(s) = js(a, key) {
            std::fs::write(d.join(file), data_url_bytes(s)?)?;
        }
    }
    // a removed variant goes to variants/removed/, out of the list but not lost
    if let Some(v) = js(a, "remove_variant").filter(|s| !s.is_empty()) {
        let name = Path::new(v).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let src = d.join("variants").join(&name);
        if name.is_empty() || !src.is_file() {
            bail!("no variant '{v}'");
        }
        let bin = d.join("variants").join("removed");
        std::fs::create_dir_all(&bin)?;
        let mut dst = bin.join(&name);
        let mut k = 2;
        while dst.exists() {
            dst = bin.join(format!("{k}-{name}"));
            k += 1;
        }
        std::fs::rename(&src, &dst)?;
    }
    let mut out = thumb_summary(&d);
    out["doc"] = doc;
    out["notes"] = read_json_or(&d.join("notes.json"), json!([]));
    Ok(out)
}

/// A layer's box in 0..1, with the defaults of the template format (SCHEMA.md section 6).
fn layer_box(l: &Value) -> (f64, f64, f64, f64) {
    if matches!(jsd(l, "type", ""), "background" | "trace") {
        return (0.0, 0.0, 1.0, 1.0);
    }
    (jfd(l, "x", 0.25), jfd(l, "y", 0.25), jfd(l, "w", 0.5), jfd(l, "h", 0.5))
}

/// Effects Linnea draws over the chosen image itself; the image is made without them.
const OVERLAY_EFFECTS: &[&str] = &["arrow", "circle", "x-mark", "check", "badge"];

/// An effect's kind: `kind` in the schema, `shape` in some templates.
fn effect_kind(l: &Value) -> &str {
    js(l, "kind").or_else(|| js(l, "shape")).unwrap_or("")
}

fn drawn_in_linnea(l: &Value) -> bool {
    match jsd(l, "type", "") {
        "text" => true,
        "effect" => OVERLAY_EFFECTS.contains(&effect_kind(l)),
        _ => false,
    }
}

/// The words a text layer shows: `content` in the templates, `text` from the editor.
fn text_of(l: &Value) -> &str {
    js(l, "content").or_else(|| js(l, "text")).filter(|s| !s.is_empty()).unwrap_or_else(|| jsd(l, "desc", ""))
}

fn fill(s: &str, values: &Value) -> String {
    let mut out = s.to_string();
    for (k, v) in values.as_object().into_iter().flatten() {
        out = out.replace(&format!("{{{{{k}}}}}"), v.as_str().unwrap_or(""));
    }
    out
}

fn t_brief(c: &Ctx, a: &Value) -> Result<Value> {
    let d = thumb_dir(c, a)?;
    let doc = read_json(&d.join("thumb.json"))?;
    let vals = &doc["values"];
    let pos = |l: &Value| {
        if jsd(l, "type", "") == "background" {
            return " (the whole frame)".to_string();
        }
        let (x, y, w, h) = layer_box(l);
        let col = if x + w / 2.0 < 0.38 { "left" } else if x + w / 2.0 > 0.62 { "right" } else { "centre" };
        let row = if y + h / 2.0 < 0.38 { "top" } else if y + h / 2.0 > 0.62 { "bottom" } else { "middle" };
        format!(" at the {row} {col}, about {:.0}% of the width and {:.0}% of the height", w * 100.0, h * 100.0)
    };
    let all = ja(&doc, "layers");
    // what the image itself must show: text and the marks Linnea draws on top stay out of it
    let pictured: Vec<&Value> = all.iter().filter(|l| !drawn_in_linnea(l)).collect();
    let layers: Vec<String> = pictured
        .iter()
        .map(|l| {
            let what = if jsd(l, "type", "") == "zone" { format!("keep this area clean ({})", jsd(l, "purpose", "empty")) } else { fill(jsd(l, "desc", ""), vals) };
            format!("- {} ({}): {}{}", jsd(l, "name", ""), jsd(l, "type", ""), what, pos(l))
        })
        .collect();
    let texts: Vec<String> = all.iter().filter(|l| jsd(l, "type", "") == "text").map(|l| fill(text_of(l), vals)).filter(|s| !s.trim().is_empty()).collect();
    let overlays: Vec<String> = all.iter().filter(|l| drawn_in_linnea(l)).map(|l| format!("- {} ({}){}", jsd(l, "name", jsd(l, "kind", "")), if jsd(l, "type", "") == "text" { "title text" } else { effect_kind(l) }, pos(l))).collect();
    let cam = &doc["camera"];
    let light = &doc["light"];
    let prompt = format!(
        "{} thumbnail, {} format. {}. Camera: {} shot, {} angle, {}mm. Light: {} key, {}{}. Style: {}, palette {}. {}",
        jsd(&doc, "name", "A video"), jsd(&doc, "format", "16:9"),
        pictured.iter().filter(|l| jsd(l, "type", "") != "zone").map(|l| fill(jsd(l, "desc", ""), vals)).filter(|s| !s.trim().is_empty()).collect::<Vec<_>>().join("; "),
        jsd(cam, "shot", "medium"), jsd(cam, "angle", "eye"), jfd(cam, "lens", 35.0), jsd(light, "key", "neutral"), jsd(light, "time", "day"), if jb(light, "rim") == Some(true) { ", rim light" } else { "" },
        jsd(&doc["style"], "preset", "photo"), ja(&doc["style"], "palette").iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join(" "),
        if jsd(&doc["text"], "policy", "overlay") == "overlay" { "Leave clean space for the title; NO text in the image (the title is added afterwards in code)." } else { "" }
    );
    let notes: Vec<Value> = read_json_or(&d.join("notes.json"), json!([])).as_array().cloned().unwrap_or_default().into_iter().filter(|n| jsd(n, "status", "open") == "open").collect();
    let refs: Vec<String> = images_in(&d.join("refs"));
    Ok(json!({
        "goal": format!("Make variants of the thumbnail \"{}\". Save each image anywhere and register it with hub_thumb_variant; the user picks one and the title text is added in Linnea.", jsd(&doc, "title", "")),
        "format": doc["format"], "slots": vals, "camera": cam, "light": light, "style": doc["style"], "layers_in_words": layers, "title_text": texts,
        "drawn_on_top_in_linnea": overlays,
        "prompt_draft": prompt, "references": refs, "layout_png": d.join("layout.png").is_file().then(|| fwd(&d.join("layout.png"))),
        "sketch_png": d.join("sketch.png").is_file().then(|| fwd(&d.join("sketch.png"))), "open_variant_notes": notes, "variants": images_in(&d.join("variants")),
    }))
}

fn t_variant(c: &Ctx, a: &Value) -> Result<Value> {
    let d = thumb_dir(c, a)?;
    let src = PathBuf::from(jsd(a, "file", ""));
    if !src.is_file() {
        bail!("no such image: {}", src.display());
    }
    let ext = src.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_else(|| "png".into());
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp") {
        bail!("a variant is a PNG, JPG or WebP picture (got .{ext})");
    }
    let n = next_variant(&images_in(&d.join("variants")));
    let dst = d.join("variants").join(format!("v{n:02}.{ext}"));
    std::fs::create_dir_all(d.join("variants"))?;
    std::fs::copy(&src, &dst)?;
    Ok(json!({"variant": fwd(&dst), "note": "the user sees it in the open Thumbnail Studio now"}))
}

fn t_thumb_note(c: &Ctx, a: &Value) -> Result<Value> {
    let d = thumb_dir(c, a)?;
    let p = d.join("notes.json");
    let mut n = read_json_or(&p, json!([])).as_array().cloned().unwrap_or_default();
    if let Some(id) = js(a, "note") {
        if let Some(x) = n.iter_mut().find(|x| jsd(x, "id", "") == id) {
            for k in ["status", "reply"] {
                if let Some(v) = a.get(k) {
                    x[k] = v.clone();
                }
            }
        }
    } else {
        n.push(json!({"id": new_id("tn"), "variant": a["variant"], "text": jsd(a, "text", ""), "status": "open", "created": now_ms(), "by": c.origin}));
    }
    write_json(&p, &json!(n))?;
    Ok(json!({"notes": n}))
}

const FO: (&str, &str, &str) = ("film", "string", "Film id; without it the shared thumbnails folder");
const FR: (&str, &str, &str) = ("film!", "string", "Film id");

pub const TOOLS: &[Tool] = &[
    Tool { name: "hub_sound", desc: "The film's sound: its layers (stems: voice, music, sfx, stems/*.wav; else its mix), the mixer settings and the sound clips on its timeline (each with id, file, at, gain dB, mute, name, dur), from tweaks.json. `set` merges mixer settings {levels: {layer: dB}, mute: [layer], solo: layer or clip id, removeMusic, duck: [{from, to, db}], groups: {voice|music|sfx|ambience: {db, mute, solo, pan}}, master: dB, masterVol: [{t, db}]}; `clip` changes one clip by id {id, gain, mute, at, name, kind, vol: [{t, db}], fadeIn, fadeOut, fadeInCurve, fadeOutCurve (linear|power|s|exp|log), pan, voice: {on, eq, gate, comp, deesser}}; `clips` replaces the list. apply=true rebuilds the mix right after.", params: &[FR, ("set", "object", "Mixer settings to merge"), ("clip", "object", "One clip's changes: {id, gain, mute, at, name, kind, vol, fades, pan, voice}"), ("clips", "array", "[{id, file, at, gain, mute, name}]"), ("apply", "boolean", "Rebuild the mix after the change")], long: false, app_only: false, run: t_sound },
    Tool { name: "hub_sound_report", desc: "Loudness report of the film's sound (or of `file`, such as a render): integrated LUFS, true peak, sample peak, loudness range, with warnings against the target (-14 LUFS, true peak -1). stems=true also writes each kind of sound (voice, music, sfx, ambience) as audio/stems/<kind>.wav, measured too.", params: &[FR, ("file", "string", "A sound or video file (default audio/mix.wav)"), ("stems", "boolean", "Also write and measure the stems"), ("target", "number", "Target LUFS (default -14)")], long: false, app_only: false, run: t_sound_report },
    Tool { name: "hub_sound_apply", desc: "Rebuild audio/mix.wav from the sound layers, levels, mutes, ducking and clips (the original is kept once as <mix>.vhorig.wav). The preview and renders use the new mix.", params: &[FR], long: false, app_only: false, run: t_sound_apply },
    Tool { name: "hub_sound_clip", desc: "Put one sound on the film's timeline as its own clip, so the user can turn it up, down or off by itself in the app: sound=<library id> (whoosh, pop, ding... `library` lists them), or file= a file in the film folder (stays there) or anywhere (copied into vhaudio/). Add every effect, sting and music piece this way instead of mixing it into audio/mix.wav yourself. apply=true rebuilds the mix at once (else hub_sound_apply).", params: &[FR, ("sound", "string", "Library sound id"), ("file", "string", "Sound file (film folder or full path)"), ("at!", "number", "Second it starts"), ("gain", "number", "dB, 0 = as it is"), ("name", "string", "Label"), ("apply", "boolean", "Rebuild the mix now")], long: false, app_only: false, run: t_clip_add },
    Tool { name: "hub_2d", desc: "2D layers over the film (tweaks.json items2d): titles, labels, pictures, boxes, counters, arrows, lower thirds and library puppets, each with a time range, keyframes and an optional parent. The linnea2d.js hook draws them in the preview and in renders; install=true adds the hook to the page. `items` replaces the list; add_image copies a picture into vh2d/.", params: &[FR, ("items", "array", "The layers"), ("install", "boolean", "Add the hook to the page"), ("add_image", "string", "Picture to copy into vh2d/"), ("edits", "object", "The user's edits of elements the film draws through KE (or of plain text): {id: {dx, dy, scale, rot, opacity, hidden, t0, t1, text, color, size, keys}}"), ("markers", "array", "Replace the timeline markers: [{id, t (s), name, color: blue|green|yellow|orange|red|purple}]; the user sets them with M to point at moments")], long: false, app_only: false, run: t_2d },
    Tool { name: "hub_thumbs", desc: "The thumbnails of a film (or the shared area) and the Thumbnail Studio templates.", params: &[FO], long: false, app_only: false, run: t_thumbs },
    Tool { name: "hub_thumb_new", desc: "Start a thumbnail from a template (or blank), filling its slots.", params: &[FO, ("title!", "string", "Title"), ("template", "string", "Template id"), ("slots", "object", "Slot values"), ("format", "string", "16:9 | 9:16")], long: false, app_only: false, run: t_thumb_new },
    Tool { name: "hub_thumb", desc: "One thumbnail: its layout document, variants, final and notes. `set` merges into thumb.json (a `layers` list replaces the old one); layout / sketch / final take PNG data URLs, final_jpg a JPEG one (YouTube takes at most 2 MB; final_jpg_fits_youtube says if it does). remove_variant moves a variant to variants/removed/.", params: &[FO, ("id!", "string", "Thumbnail id"), ("set", "object", "Merge into thumb.json"), ("layout", "string", "PNG data URL"), ("sketch", "string", "PNG data URL"), ("final", "string", "PNG data URL"), ("final_jpg", "string", "JPEG data URL"), ("remove_variant", "string", "Variant file to take out of the list")], long: false, app_only: false, run: t_thumb },
    Tool { name: "hub_thumb_brief", desc: "The thumbnail brief in one answer: goal, format, slots, camera, light, style, the layers in words with their positions, the title text and marks Linnea draws on top afterwards (leave their places clean), an English prompt draft, references, the layout picture and open variant notes. Make the images, then register each with hub_thumb_variant.", params: &[FO, ("id!", "string", "Thumbnail id")], long: false, app_only: false, run: t_brief },
    Tool { name: "hub_thumb_variant", desc: "Register an image made by the agent or another tool as a variant. It is copied into variants/ and shows up in the open editor at once.", params: &[FO, ("id!", "string", "Thumbnail id"), ("file!", "string", "Image path")], long: false, app_only: false, run: t_variant },
    Tool { name: "hub_thumb_note", desc: "A note on a variant (the user's change list), or with `note` an update of one (status, reply).", params: &[FO, ("id!", "string", "Thumbnail id"), ("variant", "string", "Variant file"), ("text", "string", "Note"), ("note", "string", "Note id to update"), ("status", "string", "open | fixed"), ("reply", "string", "Reply")], long: false, app_only: false, run: t_thumb_note },
];

#[cfg(test)]
mod thumb_tests {
    use super::*;

    #[test]
    fn ids_stay_in_the_thumbnails_folder() {
        assert!(safe_id("my-thumb-2"));
        for bad in ["", ".", "..", "../x", "a/b", "a\\b", "C:x", "x..y"] {
            assert!(!safe_id(bad), "{bad} must be refused");
        }
    }

    #[test]
    fn a_new_variant_never_takes_an_old_name() {
        assert_eq!(next_variant(&[]), 1);
        let v = vec!["/t/variants/v02.png".to_string(), "/t/variants/v05.jpg".to_string(), "/t/variants/photo.png".to_string()];
        assert_eq!(next_variant(&v), 6);
    }

    #[test]
    fn boxes_follow_the_schema_defaults() {
        assert_eq!(layer_box(&json!({"type": "background", "x": 0.3})), (0.0, 0.0, 1.0, 1.0));
        assert_eq!(layer_box(&json!({"type": "subject"})), (0.25, 0.25, 0.5, 0.5));
        assert_eq!(layer_box(&json!({"type": "object", "x": 0.1, "y": 0.2, "w": 0.3, "h": 0.4})), (0.1, 0.2, 0.3, 0.4));
    }

    #[test]
    fn titles_and_marks_stay_out_of_the_picture() {
        assert!(drawn_in_linnea(&json!({"type": "text"})));
        assert!(drawn_in_linnea(&json!({"type": "effect", "kind": "arrow"})));
        assert!(drawn_in_linnea(&json!({"type": "effect", "shape": "badge"})));
        assert!(!drawn_in_linnea(&json!({"type": "effect", "kind": "glow"})));
        assert!(!drawn_in_linnea(&json!({"type": "subject"})));
        assert_eq!(text_of(&json!({"content": "{{TITLE}}", "desc": "x"})), "{{TITLE}}");
        assert_eq!(text_of(&json!({"text": "Hi"})), "Hi");
        assert_eq!(fill(text_of(&json!({"content": "{{A}} vs {{B}}"})), &json!({"A": "cats", "B": "dogs"})), "cats vs dogs");
    }
}

#[cfg(test)]
mod mix_tests {
    use super::*;

    #[test]
    fn volume_keys_become_one_filter() {
        assert_eq!(vol_keys_filter(&[]), "");
        let f = vol_keys_filter(&[json!({"t": 2.0, "db": -6.0}), json!({"t": 0.5, "db": 0.0})]);
        // sorted by time: 0 dB until 0.5 s, a straight line to -6 dB at 2 s, held after
        assert_eq!(f, ",volume=volume='pow(10,(0.000+(-6.000)*clip((t-0.5000)/1.5000,0,1))/20)':eval=frame");
        // one key: a flat level; two keys at the same time: a jump
        assert_eq!(vol_keys_filter(&[json!({"t": 1.0, "db": -3.0})]), ",volume=volume='pow(10,(-3.000)/20)':eval=frame");
        assert!(vol_keys_filter(&[json!({"t": 1.0, "db": 0.0}), json!({"t": 1.0, "db": -9.0})]).contains("+(-9.000)*gte(t,1.0000)"));
    }

    /// Hundreds of keys never make an expression FFmpeg rejects: each volume filter holds a few ramps.
    #[test]
    fn many_volume_keys_stay_in_small_filters() {
        let keys: Vec<Value> = (0..300).map(|i| json!({"t": i as f64 * 0.1, "db": if i % 2 == 0 { 0.0 } else { -6.0 }})).collect();
        let f = vol_keys_filter(&keys);
        let filters: Vec<&str> = f.split(",volume=").skip(1).collect();
        assert_eq!(filters.len(), (299 + VOL_RAMPS_PER_FILTER - 1) / VOL_RAMPS_PER_FILTER);
        for v in &filters {
            assert!(v.matches("clip(").count() <= VOL_RAMPS_PER_FILTER, "{v}");
            assert!(!v.contains("if("), "{v}");
        }
    }

    #[test]
    fn volume_steps_end_on_the_last_key() {
        // 1001 keys 0.01049 dB apart: each step rounded on its own would end near -2 dB instead of -1.510.
        let keys: Vec<Value> = (0..1001).map(|i| json!({"t": i as f64 * 0.01, "db": -12.0 + i as f64 * 0.01049})).collect();
        let f = vol_keys_filter(&keys);
        let mut total = 0.0;
        for v in f.split(",volume=").skip(1) {
            let first: f64 = v.split("pow(10,(").nth(1).unwrap().split(['+', '/']).next().unwrap().parse().unwrap();
            total += first;
            for p in v.split("+(").skip(1) {
                total += p.split(')').next().unwrap().parse::<f64>().unwrap();
            }
        }
        assert!((total - (-12.0 + 1000.0 * 0.01049)).abs() < 1e-6, "{total}");
    }

    #[test]
    fn peak_level_reads_astats() {
        let log = "[Parsed_astats_0 @ 0x1] Overall\n[Parsed_astats_0 @ 0x1] Peak level dB: 5.936080\n";
        assert_eq!(peak_level(log), Some(5.93608));
        assert_eq!(peak_level("no numbers here"), None);
    }

    #[test]
    fn fade_curves_map_to_afade() {
        assert_eq!(fade_curve(&json!({}), "fadeInCurve"), "");
        assert_eq!(fade_curve(&json!({"fadeInCurve": "power"}), "fadeInCurve"), ":curve=qsin");
        assert_eq!(fade_curve(&json!({"fadeOutCurve": "s"}), "fadeOutCurve"), ":curve=hsin");
        assert_eq!(fade_curve(&json!({"fadeOutCurve": "nonsense"}), "fadeOutCurve"), "");
    }

    #[test]
    fn clips_fall_into_kinds() {
        assert_eq!(group_of_clip(&json!({"file": "vhaudio/f3.mp3"})), "voice");
        assert_eq!(group_of_clip(&json!({"file": "vhaudio/track.wav", "name": "Music and beats"})), "music");
        assert_eq!(group_of_clip(&json!({"file": "vhaudio/track.wav", "kind": "sfx"})), "sfx");
    }

    #[test]
    fn group_mute_solo_and_pan() {
        let s = json!({"groups": {"music": {"db": -3.0, "pan": -1.0}, "voice": {"mute": true}}});
        assert_eq!(group_level(&s, "music"), (true, -3.0));
        assert!(!group_level(&s, "voice").0);
        let solo = json!({"groups": {"sfx": {"solo": true}}});
        assert!(!group_level(&solo, "music").0);
        assert!(group_level(&solo, "sfx").0);
        assert_eq!(pan_filter(&s, "voice", 0.0), "");
        assert_eq!(pan_filter(&s, "music", 0.0), ",stereotools=balance_out=-1.000");
        // the clip's own pan adds to its group's, held inside -1..1
        assert_eq!(pan_filter(&s, "music", -0.5), ",stereotools=balance_out=-1.000");
        assert_eq!(pan_filter(&s, "music", 1.5), ",stereotools=balance_out=0.500");
    }

    #[test]
    fn voice_chain_parts_turn_off() {
        assert_eq!(voice_ready(&json!({})), "");
        assert_eq!(voice_ready(&json!({"voice": {"on": false}})), "");
        let all = voice_ready(&json!({"voice": {"on": true}}));
        for f in ["highpass", "agate", "acompressor", "deesser"] {
            assert!(all.contains(f), "{f} missing in {all}");
        }
        let no_gate = voice_ready(&json!({"voice": {"on": true, "gate": false}}));
        assert!(!no_gate.contains("agate") && no_gate.contains("deesser"), "{no_gate}");
    }
}
