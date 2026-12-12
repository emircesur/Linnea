//! Modes: how much care Linnea takes and how much it says. Five presets, from Super fast to Linnea max; every
//! setting inside them can be changed on its own in Settings > Modes. The default, Linnea, is the way Linnea always
//! worked, so a fresh install behaves exactly as before.
//!
//! The mode lives in config.json under `mode` ({preset, and any setting changed by hand}). Only the person saves it
//! (it is in config::LOCKED); an agent over MCP starts in the saved mode and, when the person asks, changes it for its
//! own connection with the `mode` tool.
use crate::config::Config;
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{bail, Result};
use serde_json::{json, Value};

/// The presets, fastest first: (id, name, what it is for).
pub const PRESETS: &[(&str, &str, &str)] = &[
    ("turbo", "Super fast", "The least checking, the smallest pictures and the shortest answers: for quick drafts and small fixes"),
    ("fast", "Fast", "Lighter checks, half-size frames and compact answers: everyday edits that cost fewer tokens"),
    ("linnea", "Linnea", "The way Linnea always works: full checks, full-size frames, full answers (the default)"),
    ("xhigh", "Linnea xhigh", "More seconds checked, more frames, a deeper-thinking assistant with more steps: finished work"),
    ("max", "Linnea max", "Everything at its most careful: the most checks, frames and assistant thinking; slow and costly"),
];

pub const DEFAULT: &str = "linnea";

/// The settings of a preset. Every key here can also be set by hand under `mode` in config.json.
pub fn preset(id: &str) -> Value {
    match id {
        "turbo" => json!({
            "checks": {"on": true, "probes": 2, "seconds": 3, "cover": false},
            "frames": {"scale": 0.35, "count": 4, "tile": 200},
            "detail": "minimal", "reply": "short", "tools": "all", "preview": 0.25,
            "assistant": {"effort": "low", "steps": 10, "history": 1, "frame_scale": 0.35, "result_chars": 8000, "max_tokens": 8000},
        }),
        "fast" => json!({
            "checks": {"on": true, "probes": 3, "seconds": 5, "cover": true},
            "frames": {"scale": 0.5, "count": 6, "tile": 280},
            "detail": "compact", "reply": "short", "tools": "all", "preview": 0.5,
            "assistant": {"effort": "low", "steps": 18, "history": 2, "frame_scale": 0.4, "result_chars": 12000, "max_tokens": 12000},
        }),
        "xhigh" => json!({
            "checks": {"on": true, "probes": 8, "seconds": 15, "cover": true},
            "frames": {"scale": 1, "count": 12, "tile": 480},
            "detail": "full", "reply": "normal", "tools": "all", "preview": 1,
            "assistant": {"effort": "xhigh", "steps": 45, "history": 5, "frame_scale": 0.75, "result_chars": 48000, "max_tokens": 24000},
        }),
        "max" => json!({
            "checks": {"on": true, "probes": 12, "seconds": 24, "cover": true},
            "frames": {"scale": 1, "count": 16, "tile": 480},
            "detail": "full", "reply": "normal", "tools": "all", "preview": 1,
            "assistant": {"effort": "max", "steps": 60, "history": 8, "frame_scale": 1, "result_chars": 96000, "max_tokens": 32000},
        }),
        // Linnea: the numbers Linnea used before modes existed. Effort "" sends none (the model's own default).
        _ => json!({
            "checks": {"on": true, "probes": 5, "seconds": 9, "cover": true},
            "frames": {"scale": 1, "count": 9, "tile": 480},
            "detail": "full", "reply": "normal", "tools": "all", "preview": 1,
            "assistant": {"effort": "", "steps": 30, "history": 3, "frame_scale": 0.5, "result_chars": 24000, "max_tokens": 16000},
        }),
    }
}

pub fn known(id: &str) -> bool {
    PRESETS.iter().any(|p| p.0 == id)
}

/// The mode in force: the preset's settings with the ones changed by hand on top.
#[derive(Clone, Debug)]
pub struct Profile {
    pub preset: String,
    /// Settings changed by hand, beside the preset (dotted names).
    pub changed: Vec<String>,
    pub v: Value,
}

fn dotted(base: &Value, over: &Value, prefix: &str, out: &mut Vec<String>) {
    let Some(o) = over.as_object() else { return };
    for (k, x) in o {
        if prefix.is_empty() && k == "preset" {
            continue;
        }
        let name = if prefix.is_empty() { k.clone() } else { format!("{prefix}.{k}") };
        match (x.is_object(), base.get(k)) {
            (true, Some(b)) if b.is_object() => dotted(b, x, &name, out),
            _ if base.get(k) != Some(x) && base.get(k).is_some() => out.push(name),
            _ => {}
        }
    }
}

impl Profile {
    pub fn of(mode: &Value) -> Profile {
        let id = mode.get("preset").and_then(|v| v.as_str()).filter(|p| known(p)).unwrap_or(DEFAULT).to_string();
        let base = preset(&id);
        let mut v = base.clone();
        // only the settings a preset has; a stray key in config.json changes nothing
        let mut over = mode.clone();
        if let Some(o) = over.as_object_mut() {
            o.remove("preset");
            o.retain(|k, _| base.get(k).is_some());
        }
        merge(&mut v, &over);
        let mut changed = vec![];
        dotted(&base, &over, "", &mut changed);
        let mut p = Profile { preset: id, changed, v };
        p.clamp();
        p
    }
    fn clamp(&mut self) {
        fn c(v: &mut Value, k: &str, lo: f64, hi: f64, d: f64) {
            let x = v[k].as_f64().unwrap_or(d).clamp(lo, hi);
            // whole numbers stay whole (5, not 5.0) in what the app and the agent read
            v[k] = if x.fract() == 0.0 { json!(x as i64) } else { json!(x) };
        }
        let v = &mut self.v;
        c(&mut v["checks"], "probes", 1.0, 30.0, 5.0);
        c(&mut v["checks"], "seconds", 1.0, 60.0, 9.0);
        c(&mut v["frames"], "scale", 0.25, 1.0, 1.0);
        c(&mut v["frames"], "count", 1.0, 48.0, 9.0);
        c(&mut v["frames"], "tile", 120.0, 960.0, 480.0);
        // the preview comes in three sizes: the nearest one
        let want = v["preview"].as_f64().unwrap_or(1.0);
        let near = [1.0f64, 0.5, 0.25].into_iter().min_by(|a, b| (a - want).abs().total_cmp(&(b - want).abs())).unwrap_or(1.0);
        v["preview"] = if near == 1.0 { json!(1) } else { json!(near) };
        let a = &mut v["assistant"];
        c(a, "steps", 3.0, 100.0, 30.0);
        c(a, "history", 0.0, 20.0, 3.0);
        c(a, "frame_scale", 0.25, 1.0, 0.5);
        c(a, "result_chars", 2000.0, 200000.0, 24000.0);
        c(a, "max_tokens", 1024.0, 32000.0, 16000.0);
        if !matches!(a["effort"].as_str(), Some("" | "low" | "medium" | "high" | "xhigh" | "max")) {
            a["effort"] = json!("");
        }
        if !matches!(v["detail"].as_str(), Some("full" | "compact" | "minimal")) {
            v["detail"] = json!("full");
        }
        if !matches!(v["reply"].as_str(), Some("normal" | "short")) {
            v["reply"] = json!("normal");
        }
        if !matches!(v["tools"].as_str(), Some("all" | "films" | "reels")) {
            v["tools"] = json!("all");
        }
    }
    pub fn name(&self) -> &'static str {
        PRESETS.iter().find(|p| p.0 == self.preset).map(|p| p.1).unwrap_or("Linnea")
    }
    pub fn checks_on(&self) -> bool {
        self.v["checks"]["on"] != json!(false)
    }
    pub fn probes(&self) -> usize {
        jfd(&self.v["checks"], "probes", 5.0) as usize
    }
    pub fn check_seconds(&self) -> usize {
        jfd(&self.v["checks"], "seconds", 9.0) as usize
    }
    pub fn cover(&self) -> bool {
        self.v["checks"]["cover"] != json!(false)
    }
    pub fn frame_scale(&self) -> f64 {
        jfd(&self.v["frames"], "scale", 1.0)
    }
    pub fn frame_count(&self) -> usize {
        jfd(&self.v["frames"], "count", 9.0) as usize
    }
    /// The width of one frame in a contact sheet, in px.
    pub fn sheet_tile(&self) -> u32 {
        (jfd(&self.v["frames"], "tile", 480.0) as u32).max(2) / 2 * 2
    }
    pub fn detail(&self) -> &str {
        self.v["detail"].as_str().unwrap_or("full")
    }
    pub fn short_replies(&self) -> bool {
        self.v["reply"] == json!("short")
    }
    pub fn tool_set(&self) -> &str {
        self.v["tools"].as_str().unwrap_or("all")
    }
    pub fn effort(&self) -> &str {
        self.v["assistant"]["effort"].as_str().unwrap_or("")
    }
    pub fn steps(&self) -> usize {
        jfd(&self.v["assistant"], "steps", 30.0) as usize
    }
    pub fn history(&self) -> usize {
        jfd(&self.v["assistant"], "history", 3.0) as usize
    }
    pub fn assistant_frame_scale(&self) -> f64 {
        jfd(&self.v["assistant"], "frame_scale", 0.5)
    }
    pub fn result_chars(&self) -> usize {
        jfd(&self.v["assistant"], "result_chars", 24000.0) as usize
    }
    pub fn max_tokens(&self) -> u64 {
        jfd(&self.v["assistant"], "max_tokens", 16000.0) as u64
    }
}

pub fn profile(cfg: &Config) -> Profile {
    Profile::of(cfg.get("mode").unwrap_or(&Value::Null))
}

/// Seconds spread over a film: `n` of them, the first at 0 and the last on the final frame (5 gives the five Linnea
/// always probed: 0, 1/4, 1/2, 3/4, the end).
pub fn probe_times(dur: f64, fps: f64, n: usize) -> Vec<f64> {
    let end = (dur - 1.0 / fps.max(1.0)).max(0.0);
    match n {
        0 | 1 => vec![0.0],
        _ => (0..n).map(|k| if k + 1 == n { end } else { dur * k as f64 / (n - 1) as f64 }).collect(),
    }
}

/// `n` seconds in the middle of equal parts of the film (9 gives the nine Linnea always checked).
pub fn audit_times(dur: f64, n: usize) -> Vec<f64> {
    let n = n.max(1);
    (0..n).map(|k| ((dur * (k as f64 + 0.5) / n as f64) * 100.0).round() / 100.0).collect()
}

/// The frames hub_frame shows when no time is asked for (9 gives Linnea's usual nine).
pub fn frame_times(dur: f64, n: usize) -> Vec<f64> {
    match n {
        0 | 1 => vec![dur * 0.5],
        _ => (0..n).map(|k| dur * k as f64 / (n - 1) as f64 * 0.999).collect(),
    }
}

/// Which side of Linnea a tool serves, for the tool sets of a mode: films (and designs, puppets, looks), footage
/// reels, or both (doctor, settings, jobs…).
pub fn tool_side(t: &Tool) -> &'static str {
    let has = |n: &str| t.params.iter().any(|p| p.0.trim_end_matches('!') == n);
    if t.name.starts_with("hub_job") || matches!(t.name, "mode" | "settings" | "doctor" | "jobs" | "job" | "library" | "pick_file" | "reveal" | "security_log") {
        return "both";
    }
    if has("film") || ["hub_", "puppet_", "design", "look", "font_"].iter().any(|p| t.name.starts_with(p)) {
        return "films";
    }
    if has("project") || matches!(t.name, "import" | "projects" | "styles" | "recipe" | "taste" | "style_save" | "render_batch") {
        return "reels";
    }
    "both"
}

pub fn tool_shown(p: &Profile, t: &Tool) -> bool {
    match p.tool_set() {
        "films" => tool_side(t) != "reels",
        "reels" => tool_side(t) != "films",
        _ => true,
    }
}

/// A tool's description for the tool list, by the mode's detail: whole (full), its first two sentences (compact) or
/// its first sentence (minimal). The parameters keep their own descriptions, shortened the same way.
pub fn short_desc(desc: &str, detail: &str) -> String {
    let keep = match detail {
        "compact" => 2,
        "minimal" => 1,
        _ => return desc.to_string(),
    };
    let mut out = String::new();
    let mut n = 0;
    let mut rest = desc;
    while n < keep {
        match rest.find(". ") {
            Some(i) => {
                out.push_str(&rest[..=i]);
                rest = &rest[i + 2..];
                n += 1;
                if n < keep && !rest.is_empty() {
                    out.push(' ');
                }
            }
            None => {
                out.push_str(rest);
                rest = "";
                break;
            }
        }
    }
    if !rest.is_empty() && n == keep {
        out = out.trim_end().to_string();
    }
    out
}

/// What each preset gives up and gains, in words, for the person and the agent.
pub fn trade(id: &str) -> Value {
    match id {
        "turbo" => json!({"gains": ["Answers and checks come back fastest", "Fewest tokens: small frames, short results, short replies"],
                          "loses": ["hub_live checks only 3 seconds of the film: drawings outside el() and leftovers can slip through", "Frames at a third of the size: small text and thin lines are hard to judge", "Results drop the long fix texts and lists", "The in-app assistant thinks less and stops after 10 steps"]}),
        "fast" => json!({"gains": ["Everyday edits at about half the tokens", "Checks still run, on fewer seconds"],
                         "loses": ["Frames at half size", "Results are compact: repeated fix texts are left out", "The in-app assistant thinks less and stops after 18 steps"]}),
        "xhigh" => json!({"gains": ["More of the film checked (15 seconds, 8 probes) and more frames to look at", "The in-app assistant thinks harder and may take 45 steps"],
                          "loses": ["Slower checks", "More tokens, and a higher bill for the in-app assistant"]}),
        "max" => json!({"gains": ["The most careful work: 24 seconds checked, 16 frames, the assistant at maximum thinking with 60 steps"],
                        "loses": ["The slowest", "The most tokens; the in-app assistant can cost several times more than Linnea"]}),
        _ => json!({"gains": ["Linnea as it always worked: full checks, full-size frames and full answers"], "loses": []}),
    }
}

/// The mode for an agent or the app: what is in force, what each setting is, and the presets.
pub fn describe(cfg: &Config, session: bool) -> Value {
    let p = profile(cfg);
    let saved = Profile::of(Config::load().get("mode").unwrap_or(&Value::Null));
    json!({
        "mode": p.preset, "name": p.name(), "changed_by_hand": p.changed, "for_this_connection_only": session,
        "saved": {"mode": saved.preset, "name": saved.name()},
        "settings": p.v,
        "trade": trade(&p.preset),
        "presets": PRESETS.iter().map(|(id, name, about)| json!({"id": id, "name": name, "about": about})).collect::<Vec<_>>(),
        "note": if session { "Changed for this connection only; the saved mode is the person's, in Linnea's Settings > Modes." } else { "The person saves the mode in Linnea's Settings > Modes. Over MCP, `mode preset=…` (or a setting such as checks={on:false}) changes it for this connection only, when the person asks." },
    })
}

/// A change of mode asked for in a tool call, as the `mode` value it makes from `cur`: `preset` starts from that preset
/// (dropping the settings changed by hand), the other keys change single settings, `reset` drops the changes.
pub fn apply(cur: &Value, a: &Value) -> Result<Value> {
    let mut m = if cur.is_object() { cur.clone() } else { json!({"preset": DEFAULT}) };
    if a.get("reset").and_then(|v| v.as_bool()) == Some(true) {
        m = json!({"preset": m.get("preset").cloned().unwrap_or(json!(DEFAULT))});
    }
    if let Some(p) = a.get("preset").and_then(|v| v.as_str()) {
        let id = match p.to_lowercase().replace([' ', '-', '_'], "").as_str() {
            "turbo" | "superfast" | "süperhızlı" => "turbo",
            "fast" | "hızlı" => "fast",
            "linnea" | "default" | "normal" => "linnea",
            "xhigh" | "linneaxhigh" => "xhigh",
            "max" | "linneamax" => "max",
            other => bail!("no mode '{other}': turbo (Super fast), fast, linnea, xhigh or max"),
        };
        m = json!({"preset": id});
    }
    let base = preset(m["preset"].as_str().unwrap_or(DEFAULT));
    let mut patch = json!({});
    for k in ["checks", "frames", "detail", "reply", "tools", "preview", "assistant"] {
        if let Some(v) = a.get(k).filter(|v| !v.is_null()) {
            if v.is_object() != base[k].is_object() {
                bail!("`{k}` is {}", if base[k].is_object() { "an object, such as checks={on: false, seconds: 3}" } else { "a single value" });
            }
            patch[k] = v.clone();
        }
    }
    merge(&mut m, &patch);
    Ok(m)
}

fn t_mode(c: &Ctx, a: &Value) -> Result<Value> {
    let asks = ["preset", "reset", "checks", "frames", "detail", "reply", "tools", "preview", "assistant"].iter().any(|k| a.get(*k).is_some());
    if asks {
        if !c.trusted {
            bail!("The mode is saved only by the person, in Linnea's Settings > Modes (or `linnea mode preset=…` in a terminal). Over MCP, the same call changes it for this connection.");
        }
        let mut cfg = Config::load();
        cfg.0["mode"] = apply(cfg.get("mode").unwrap_or(&Value::Null), a)?;
        cfg.save()?;
        return Ok(describe(&cfg, false));
    }
    Ok(describe(&c.cfg, false))
}

pub const TOOLS: &[Tool] = &[Tool {
    name: "mode",
    desc: "Linnea's mode: how much it checks and how much it says. Presets: turbo (Super fast), fast, linnea (the default), xhigh, max. Without arguments it shows the mode in force, every setting in it and what it gives up. Change it only when the person asks: `preset` picks a preset; checks {on, probes, seconds, cover}, frames {scale, count}, detail full|compact|minimal, reply normal|short, tools all|films|reels change one setting; reset=true drops the hand changes. Over MCP a change lasts for this connection; the saved mode is the person's, in Settings.",
    params: &[("preset", "string", "turbo | fast | linnea | xhigh | max"), ("checks", "object", "{on, probes, seconds, cover}: hub_live's check"), ("frames", "object", "{scale, count}: hub_frame without times"), ("detail", "string", "full | compact | minimal: how much a result says"), ("reply", "string", "normal | short: how long your answers to the person should be"), ("tools", "string", "all | films | reels: the tools listed"), ("preview", "number", "1 | 0.5 | 0.25: the app's preview size"), ("assistant", "object", "{effort, steps, history, frame_scale, result_chars, max_tokens}: the in-app assistant"), ("reset", "boolean", "Drop the settings changed by hand (alone over MCP: back to the saved mode)")],
    long: false,
    app_only: false,
    run: t_mode,
}];

/// A result trimmed to the mode's detail, for an agent: `compact` leaves out the long fix texts it has already seen in
/// this connection and turns long lists of elements into their count; `minimal` leaves out every fix text, info and
/// element list, keeping the problems and the next step.
pub fn trim(name: &str, v: &mut Value, detail: &str, seen: &mut std::collections::HashSet<String>) {
    if detail == "full" {
        return;
    }
    // hub_elements exists to list the elements: only a check's own list of them becomes a count
    let count_lists = name != "hub_elements";
    fn walk(v: &mut Value, path: &str, detail: &str, count_lists: bool, seen: &mut std::collections::HashSet<String>) {
        if let Some(o) = v.as_object_mut() {
            let keys: Vec<String> = o.keys().cloned().collect();
            for k in keys {
                let p = format!("{path}.{k}");
                let drop = match (k.as_str(), o.get(&k)) {
                    ("fix" | "boxes", Some(Value::String(s))) => detail == "minimal" || !seen.insert(format!("{p}:{s}")),
                    _ => false,
                };
                if drop {
                    o.remove(&k);
                    continue;
                }
                if k == "elements" && count_lists {
                    if let Some(n) = o.get(&k).and_then(|e| e.as_array()).map(|e| e.len()).filter(|n| *n > 12) {
                        o.insert(k.clone(), json!({"count": n, "note": "listed in full with mode detail=full, or hub_elements"}));
                        continue;
                    }
                }
                if let Some(x) = o.get_mut(&k) {
                    walk(x, &p, detail, count_lists, seen);
                }
            }
        } else if let Some(a) = v.as_array_mut() {
            for x in a.iter_mut() {
                walk(x, path, detail, count_lists, seen);
            }
        }
    }
    walk(v, name, detail, count_lists, seen);
    if detail == "minimal" {
        if let Some(o) = v.as_object_mut() {
            if name == "hub_live" {
                o.remove("info");
                if let Some(c) = o.get_mut("checks").and_then(|c| c.as_object_mut()) {
                    c.remove("page");
                    c.remove("elements");
                }
            }
            o.remove("note");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linnea_is_what_linnea_always_did() {
        let p = Profile::of(&Value::Null);
        assert_eq!(p.preset, "linnea");
        assert!(p.changed.is_empty());
        assert_eq!((p.probes(), p.check_seconds(), p.frame_count(), p.steps(), p.history(), p.result_chars(), p.max_tokens()), (5, 9, 9, 30, 3, 24000, 16000));
        assert_eq!((p.frame_scale(), p.assistant_frame_scale(), p.effort(), p.detail()), (1.0, 0.5, "", "full"));
        assert!(p.checks_on() && p.cover() && !p.short_replies());
        // the five probes and nine checked seconds of before
        assert_eq!(probe_times(10.0, 30.0, 5), vec![0.0, 2.5, 5.0, 7.5, 10.0 - 1.0 / 30.0]);
        assert_eq!(audit_times(9.0, 9), (0..9).map(|k| ((9.0 * (k as f64 + 0.5) / 9.0) * 100.0f64).round() / 100.0).collect::<Vec<_>>());
        assert_eq!(frame_times(8.0, 9), (0..9).map(|k| 8.0 * k as f64 / 8.0 * 0.999).collect::<Vec<_>>());
    }

    #[test]
    fn hand_changes_sit_on_the_preset() {
        let p = Profile::of(&json!({"preset": "turbo", "checks": {"on": false}, "frames": {"count": 4}, "nonsense": 1}));
        assert_eq!(p.preset, "turbo");
        assert!(!p.checks_on());
        assert_eq!(p.changed, vec!["checks.on"]);
        assert_eq!(p.check_seconds(), 3);
        let p = Profile::of(&json!({"preset": "nope", "checks": {"seconds": 500}, "preview": 0.3}));
        assert_eq!((p.preset.as_str(), p.check_seconds(), p.v["preview"].as_f64()), ("linnea", 60, Some(0.25)));
    }

    #[test]
    fn a_change_of_mode() {
        let m = apply(&json!({"preset": "fast", "reply": "normal"}), &json!({"checks": {"on": false}})).unwrap();
        assert_eq!(m, json!({"preset": "fast", "reply": "normal", "checks": {"on": false}}));
        let m = apply(&m, &json!({"preset": "Süper hızlı"})).unwrap();
        assert_eq!(m, json!({"preset": "turbo"}));
        assert!(apply(&m, &json!({"preset": "warp"})).is_err());
        assert!(apply(&m, &json!({"checks": false})).is_err());
        assert_eq!(apply(&json!({"preset": "max", "detail": "minimal"}), &json!({"reset": true})).unwrap(), json!({"preset": "max"}));
    }

    #[test]
    fn shorter_descriptions() {
        let d = "One. Two sentences here. Three.";
        assert_eq!(short_desc(d, "full"), d);
        assert_eq!(short_desc(d, "compact"), "One. Two sentences here.");
        assert_eq!(short_desc(d, "minimal"), "One.");
        assert_eq!(short_desc("No dot", "minimal"), "No dot");
    }

    #[test]
    fn trimmed_results() {
        let mut seen = Default::default();
        let mut v = json!({"checks": {"not_editable": {"frames": [1], "fix": "long fix"}, "elements": (0..20).collect::<Vec<_>>()}, "info": {"w": 1}});
        trim("hub_live", &mut v, "compact", &mut seen);
        assert_eq!(v["checks"]["not_editable"]["fix"], json!("long fix"));
        assert_eq!(v["checks"]["elements"]["count"], json!(20));
        let mut again = json!({"checks": {"not_editable": {"frames": [1], "fix": "long fix"}}});
        trim("hub_live", &mut again, "compact", &mut seen);
        assert!(again["checks"]["not_editable"].get("fix").is_none());
        let mut v = json!({"checks": {"not_editable": {"fix": "x"}, "page": {}}, "info": {}, "next": ["a"]});
        trim("hub_live", &mut v, "minimal", &mut Default::default());
        assert_eq!(v, json!({"checks": {"not_editable": {}}, "next": ["a"]}));
        let mut v = json!({"elements": (0..20).collect::<Vec<_>>()});
        trim("hub_elements", &mut v, "minimal", &mut Default::default());
        assert_eq!(v["elements"].as_array().map(|a| a.len()), Some(20));
        let mut v = json!({"a": 1, "fix": "kept"});
        trim("x", &mut v, "full", &mut Default::default());
        assert_eq!(v["fix"], json!("kept"));
    }
}
