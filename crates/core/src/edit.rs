//! What a person does by hand on the frame, for an agent: hub_elements lists everything a film shows (the
//! elements its code draws, copies of them, paint drawn outside el(), and the layers over it), hub_edit moves,
//! sizes, turns, fades, hides, retimes, re-types, copies or deletes one of them, exactly as a drag in the app
//! does. The code is never touched: the change sits in tweaks.json, where the app's own edits live, and the
//! open app shows it at once.
use crate::cdp::Page;
use crate::film::{self, Film};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Map, Value};
use std::time::Duration;

fn film_of(c: &Ctx, a: &Value) -> Result<Film> {
    film::open(&c.cfg, js(a, "film").unwrap_or(""))
}
fn tweaks(f: &Film) -> Value {
    read_json_or(&f.dir.join("tweaks.json"), json!({}))
}
fn save(f: &Film, tw: &Value) -> Result<()> {
    write_json(&f.dir.join("tweaks.json"), tw)
}
fn r2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

fn t_elements(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    let info = film::info(&c.cfg, &f);
    let (w, h) = (jfd(&info, "width", 1920.0) as u32, jfd(&info, "height", 1080.0) as u32);
    let dur = jfd(&info, "dur", 10.0);
    let times: Vec<f64> = match jf(a, "t") {
        Some(t) => vec![t],
        None => (0..12).map(|k| r2(dur * (k as f64 + 0.5) / 12.0)).collect(),
    };
    let mut p = Page::open(&c.cfg, &film::page_url(&c.cfg, &f, &info), w, h, false)?;
    p.wait_ready(Duration::from_secs(30))?;
    let got = p.eval(&format!("(async () => window.KE_LIST ? await window.KE_LIST({}) : null)()", json!(times)))?;
    if got.is_null() {
        bail!("the page does not load linnea2d.js, so nothing in it can be listed or edited: hub_2d install=true adds it");
    }
    let tw = tweaks(&f);
    let layers: Vec<Value> = ja(&tw, "items2d")
        .iter()
        .map(|x| {
            let mut v = json!({"id": x["id"], "label": x.get("label").or(x.get("text")).cloned().unwrap_or(x["kind"].clone()), "kind": x["kind"], "t0": x["t0"], "t1": x["t1"], "box": [x["x"], x["y"], x["w"], x["h"]]});
            if x.get("parent").is_some() {
                v["parent"] = x["parent"].clone();
            }
            if jb(x, "hidden") == Some(true) {
                v["hidden"] = json!(true);
            }
            v
        })
        .collect();
    let loose = ja(&got, "elements").iter().filter(|e| jb(e, "loose") == Some(true)).count();
    Ok(json!({
        "size": [got["W"], got["H"]], "checked_at": times, "elements": got["elements"], "layers": layers,
        "note": format!("elements are drawn by the film's code (box = [x, y, w, h] in canvas px where first seen, first/last = seconds seen); layers sit over the film (tweaks.json items2d). Change any of them with hub_edit film=… id=… (dx, dy, scale, rot, opacity, hidden, t0, t1, text, color, size; layers also x, y, w, h). {}",
            if loose > 0 { format!("{loose} are drawn outside el() (loose: true): they can be moved, but draw each inside its own el() so its parts stay together") } else { String::new() }),
    }))
}

/// The numbers and texts hub_edit sets on an element of the code (edits) or on a layer (items2d).
const EL_KEYS: &[&str] = &["dx", "dy", "scale", "rot", "opacity", "t0", "t1", "text", "color", "size"];
const LAYER_KEYS: &[&str] = &["x", "y", "w", "h", "rot", "scale", "opacity", "t0", "t1", "text", "color", "size", "label", "bg", "font", "weight"];

fn t_edit(c: &Ctx, a: &Value) -> Result<Value> {
    let f = film_of(c, a)?;
    let id = js(a, "id").filter(|s| !s.is_empty()).ok_or_else(|| anyhow!("`id` is the element or layer to change (hub_elements lists them)"))?.to_string();
    let mut tw = tweaks(&f);
    let by = a.get("by").and_then(|v| v.as_array()).map(|v| (v.first().and_then(|x| x.as_f64()).unwrap_or(0.0), v.get(1).and_then(|x| x.as_f64()).unwrap_or(0.0)));

    // ---- a layer over the film ----
    let mut items: Vec<Value> = ja(&tw, "items2d").to_vec();
    if let Some(i) = items.iter().position(|x| jsd(x, "id", "") == id) {
        if jb(a, "delete") == Some(true) {
            // what is in a group goes with it
            let gone: Vec<String> = std::iter::once(id.clone()).chain(items.iter().filter(|x| jsd(x, "parent", "") == id).map(|x| jsd(x, "id", "").to_string())).collect();
            items.retain(|x| !gone.iter().any(|g| g == jsd(x, "id", "")));
            tw["items2d"] = json!(items);
            save(&f, &tw)?;
            return Ok(json!({"deleted": gone, "kind": "layer"}));
        }
        if jb(a, "copy") == Some(true) {
            let mut cp = items[i].clone();
            let nid = format!("{}c{}", jsd(&cp, "id", "l"), now_ms() % 100000);
            cp["id"] = json!(nid);
            cp["x"] = json!(jfd(&cp, "x", 0.0) + jf(a, "dx").unwrap_or(24.0));
            cp["y"] = json!(jfd(&cp, "y", 0.0) + jf(a, "dy").unwrap_or(24.0));
            if let Some(t) = jf(a, "at") {
                let d = t - jfd(&cp, "t0", 0.0);
                cp["t0"] = json!(r2(t));
                cp["t1"] = json!(r2(jfd(&cp, "t1", 0.0) + d));
            }
            items.insert(i + 1, cp.clone());
            tw["items2d"] = json!(items);
            save(&f, &tw)?;
            return Ok(json!({"copied": nid, "layer": cp}));
        }
        let it = &mut items[i];
        for k in LAYER_KEYS {
            if let Some(v) = a.get(*k).filter(|v| !v.is_null()) {
                it[*k] = v.clone();
            }
        }
        if let Some((bx, byy)) = by {
            it["x"] = json!(jfd(it, "x", 0.0) + bx);
            it["y"] = json!(jfd(it, "y", 0.0) + byy);
        }
        if let (Some(dx), true) = (jf(a, "dx"), a.get("x").is_none()) {
            it["x"] = json!(jfd(it, "x", 0.0) + dx);
        }
        if let (Some(dy), true) = (jf(a, "dy"), a.get("y").is_none()) {
            it["y"] = json!(jfd(it, "y", 0.0) + dy);
        }
        if let Some(hid) = jb(a, "hidden") {
            if hid { it["hidden"] = json!(true) } else if let Some(o) = it.as_object_mut() { o.remove("hidden"); }
        }
        let keyed = it["keys"].as_array().map(|k| !k.is_empty()).unwrap_or(false) && (a.get("x").is_some() || a.get("y").is_some() || by.is_some() || a.get("dx").is_some() || a.get("dy").is_some());
        let mut out = json!({"changed": id, "kind": "layer", "layer": it.clone()});
        if keyed {
            // a layer that moves by keys: they set its place over time, so a plain x / y shows only between them
            out["warning"] = json!("this layer moves by keyframes, which set its place over time: change its keys with hub_2d to move it at a given second");
        }
        tw["items2d"] = json!(items);
        save(&f, &tw)?;
        return Ok(out);
    }

    // ---- an element the film's code draws (or a copy of one, base~n) ----
    if !tw["edits"].is_object() {
        tw["edits"] = json!({});
    }
    let base = id.split('~').next().unwrap_or(&id).to_string();
    let edits = tw["edits"].as_object_mut().unwrap();
    if jb(a, "reset") == Some(true) {
        let clones = edits.get(&id).and_then(|e| e.get("clones")).cloned();
        match clones {
            Some(cl) => { edits.insert(id.clone(), json!({"clones": cl})); }
            None => { edits.remove(&id); }
        }
        save(&f, &tw)?;
        return Ok(json!({"reset": id, "note": "it is drawn as the code draws it again"}));
    }
    if jb(a, "copy") == Some(true) {
        let be = edits.entry(base.clone()).or_insert_with(|| json!({}));
        let mut have: Vec<i64> = be["clones"].as_array().map(|v| v.iter().filter_map(|x| x.as_i64()).collect()).unwrap_or_default();
        let n = have.iter().max().copied().unwrap_or(0) + 1;
        have.push(n);
        be["clones"] = json!(have);
        let mut src = edits.get(&id).cloned().unwrap_or(json!({}));
        if let Some(o) = src.as_object_mut() {
            for k in ["clones", "deleted", "hidden"] {
                o.remove(k);
            }
        }
        src["dx"] = json!(jfd(&src, "dx", 0.0) + jf(a, "dx").unwrap_or(24.0));
        src["dy"] = json!(jfd(&src, "dy", 0.0) + jf(a, "dy").unwrap_or(24.0));
        let nid = format!("{base}~{n}");
        edits.insert(nid.clone(), src);
        save(&f, &tw)?;
        return Ok(json!({"copied": nid, "note": "a copy drawn by the same code, on screen while the original's code draws it; move and time it with hub_edit id=… like any element"}));
    }
    if jb(a, "delete") == Some(true) {
        if id.contains('~') {
            let n: i64 = id.split('~').nth(1).and_then(|x| x.parse().ok()).unwrap_or(-1);
            if let Some(be) = edits.get_mut(&base) {
                if let Some(cl) = be["clones"].as_array().cloned() {
                    be["clones"] = json!(cl.into_iter().filter(|x| x.as_i64() != Some(n)).collect::<Vec<_>>());
                }
            }
            edits.remove(&id);
        } else {
            let e = edits.entry(id.clone()).or_insert_with(|| json!({}));
            e["hidden"] = json!(true);
            e["deleted"] = json!(true);
        }
        save(&f, &tw)?;
        return Ok(json!({"deleted": id, "note": "out of the picture and the lists; the code is untouched (reset=true brings a film element back)"}));
    }
    let e = edits.entry(id.clone()).or_insert_with(|| json!({}));
    if !e.is_object() {
        *e = json!({});
    }
    let mut changed = Map::new();
    for k in EL_KEYS {
        if let Some(v) = a.get(*k).filter(|v| !v.is_null()) {
            e[*k] = v.clone();
            changed.insert(k.to_string(), v.clone());
        }
    }
    if let Some((bx, byy)) = by {
        e["dx"] = json!(jfd(e, "dx", 0.0) + bx);
        e["dy"] = json!(jfd(e, "dy", 0.0) + byy);
        changed.insert("dx".into(), e["dx"].clone());
        changed.insert("dy".into(), e["dy"].clone());
    }
    if let Some(hid) = jb(a, "hidden") {
        if hid { e["hidden"] = json!(true) } else if let Some(o) = e.as_object_mut() { o.remove("hidden"); o.remove("deleted"); }
        changed.insert("hidden".into(), json!(hid));
    }
    if changed.is_empty() {
        bail!("nothing to change: give dx, dy (or by: [x, y]), scale, rot, opacity, hidden, t0, t1, text, color or size; or copy / delete / reset = true");
    }
    // keyed movement wins over a plain offset: keep both in step by moving the keys too
    let mut warn = Value::Null;
    if e["keys"].as_array().map(|k| !k.is_empty()).unwrap_or(false) && (changed.contains_key("dx") || changed.contains_key("dy")) {
        warn = json!("this element moves by keyframes, which set dx / dy over time: the new offset shows only where no key sets it");
    }
    let out = json!({"changed": id, "kind": if id.contains('~') { "copy" } else { "element" }, "edits": e.clone(), "warning": warn});
    save(&f, &tw)?;
    Ok(out)
}

pub const TOOLS: &[Tool] = &[
    Tool { name: "hub_elements", desc: "Everything a film shows, as the person sees it in the app: the elements its code draws (id, label, kind, box [x, y, w, h], the seconds it is on screen, copies, paint drawn outside el()) and the layers over it. Use the ids with hub_edit.", params: &[("film!", "string", "Film"), ("t", "number", "Only this second (default: twelve seconds across the film)")], long: false, app_only: false, run: t_elements },
    Tool { name: "hub_edit", desc: "Change one thing on the frame the way a drag in the app does, without touching the code: dx / dy (offset from where the code puts it) or by: [x, y] (move by), scale, rot (degrees), opacity, hidden, t0 / t1 (when it is on), text, color, size; layers also x, y, w, h. copy=true makes a copy (dx, dy from the original; at = start second for layers), delete=true removes it, reset=true gives an element back its code's look. The open app shows the change at once.", params: &[("film!", "string", "Film"), ("id!", "string", "Element or layer id (hub_elements)"), ("dx", "number", "Offset x / move x for layers"), ("dy", "number", "Offset y / move y for layers"), ("by", "array", "[x, y]: move by this much"), ("x", "number", "Layer: left"), ("y", "number", "Layer: top"), ("w", "number", "Layer: width"), ("h", "number", "Layer: height"), ("scale", "number", "Size factor"), ("rot", "number", "Turn, degrees"), ("opacity", "number", "0..1"), ("hidden", "boolean", "Hide or show"), ("t0", "number", "On from this second"), ("t1", "number", "Off at this second"), ("text", "string", "New text"), ("color", "string", "New colour"), ("size", "number", "Text size"), ("copy", "boolean", "Make a copy"), ("at", "number", "Layer copy: start second"), ("delete", "boolean", "Remove it"), ("reset", "boolean", "Element: back to how the code draws it")], long: false, app_only: false, run: t_edit },
];
