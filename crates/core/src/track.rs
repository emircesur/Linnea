//! Motion tracking: a layer follows a spot in a video layer. The person puts the layer's centre on what it should
//! follow (a face, a car, a sign) at the playhead; Linnea reads the video's frames from there, finds the same spot
//! on each one (normalised cross-correlation in a window around the last place, the pattern slowly updated as the
//! spot changes) and keys the layer's place on every frame. It stops where the spot is lost.
use crate::config::need_tool;
use crate::film::{self, Film};
use crate::tools::{Ctx, Tool};
use crate::util::*;
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::io::Read;

/// Where the spot is on each frame (its centre, in the frames' pixels), starting at (cx, cy) on frame 0, and
/// whether it was lost before the last frame. `half` is half the side of the square looked for.
pub fn track(frames: &[Vec<u8>], w: usize, h: usize, cx: f64, cy: f64, half: usize, min_score: f64) -> (Vec<(f64, f64)>, bool) {
    let half = half.clamp(4, 64).min(w / 2 - 1).min(h / 2 - 1).max(2);
    let side = half * 2;
    let reach = (half * 3 / 2).max(12) as i64;
    let clampc = |x: f64, n: usize| x.clamp(half as f64, (n - half - 1) as f64);
    let (mut x, mut y) = (clampc(cx, w), clampc(cy, h));
    let patch = |f: &[u8], px: i64, py: i64| -> Vec<f32> {
        let mut v = Vec::with_capacity(side * side);
        for j in 0..side as i64 {
            for i in 0..side as i64 {
                let (xx, yy) = ((px + i).clamp(0, w as i64 - 1) as usize, (py + j).clamp(0, h as i64 - 1) as usize);
                v.push(f[yy * w + xx] as f32);
            }
        }
        v
    };
    let norm = |v: &mut Vec<f32>| {
        let m = v.iter().sum::<f32>() / v.len() as f32;
        let mut s = 0.0;
        for a in v.iter_mut() {
            *a -= m;
            s += *a * *a;
        }
        let s = s.sqrt().max(1e-3);
        for a in v.iter_mut() {
            *a /= s;
        }
    };
    let Some(first) = frames.first() else { return (vec![], false) };
    let mut tmpl = patch(first, x as i64 - half as i64, y as i64 - half as i64);
    let mut out = vec![(x, y)];
    for f in &frames[1..] {
        let mut tn = tmpl.clone();
        norm(&mut tn);
        let (bx, by) = (x.round() as i64, y.round() as i64);
        let mut scores = std::collections::HashMap::new();
        let mut best = (f64::MIN, bx, by);
        for dy in -reach..=reach {
            for dx in -reach..=reach {
                let (px, py) = (bx + dx, by + dy);
                if px < half as i64 || py < half as i64 || px >= (w - half) as i64 || py >= (h - half) as i64 {
                    continue;
                }
                let mut p = patch(f, px - half as i64, py - half as i64);
                norm(&mut p);
                let s: f32 = p.iter().zip(&tn).map(|(a, b)| a * b).sum();
                scores.insert((px, py), s as f64);
                if (s as f64) > best.0 {
                    best = (s as f64, px, py);
                }
            }
        }
        if best.0 < min_score {
            return (out, true);
        }
        // the peak between pixels: a parabola through the neighbours on each axis
        let sub = |a: Option<&f64>, c: f64, b: Option<&f64>| match (a, b) {
            (Some(a), Some(b)) => {
                let d = a - 2.0 * c + b;
                if d.abs() > 1e-9 { ((a - b) / (2.0 * d)).clamp(-0.5, 0.5) } else { 0.0 }
            }
            _ => 0.0,
        };
        let c = best.0;
        x = best.1 as f64 + sub(scores.get(&(best.1 - 1, best.2)), c, scores.get(&(best.1 + 1, best.2)));
        y = best.2 as f64 + sub(scores.get(&(best.1, best.2 - 1)), c, scores.get(&(best.1, best.2 + 1)));
        out.push((x, y));
        // the pattern follows slow changes (light, turning) without drifting off at once
        let now = patch(f, best.1 - half as i64, best.2 - half as i64);
        for (a, b) in tmpl.iter_mut().zip(now) {
            *a = *a * 0.8 + b * 0.2;
        }
    }
    (out, false)
}

/// A layer's keyed (or plain) x / y at second t, linear between keys.
fn xy_at(it: &Value, t: f64) -> (f64, f64) {
    let base = (jfd(it, "x", 0.0), jfd(it, "y", 0.0));
    let at = |p: &str, d: f64| {
        let mut ks: Vec<(f64, f64)> = ja(it, "keys").iter().filter_map(|k| Some((k["t"].as_f64()?, k[p].as_f64()?))).collect();
        ks.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        match (ks.first(), ks.last()) {
            (None, _) | (_, None) => d,
            (Some(f), _) if t <= f.0 => f.1,
            (_, Some(l)) if t >= l.0 => l.1,
            _ => ks.windows(2).find(|w| t >= w[0].0 && t <= w[1].0).map(|w| w[0].1 + (w[1].1 - w[0].1) * (t - w[0].0) / (w[1].0 - w[0].0).max(1e-6)).unwrap_or(d),
        }
    };
    (at("x", base.0), at("y", base.1))
}

fn t_track(c: &Ctx, a: &Value) -> Result<Value> {
    let f: Film = film::open(&c.cfg, js(a, "film").unwrap_or(""))?;
    let info = film::info(&c.cfg, &f);
    let fps = jfd(&info, "fps", 30.0).clamp(1.0, 120.0);
    let tw_path = f.dir.join("tweaks.json");
    let mut tw = read_json_or(&tw_path, json!({}));
    let items = ja(&tw, "items2d").to_vec();
    let vid_id = js(a, "video").ok_or_else(|| anyhow!("`video` is the id of the video layer to look in"))?;
    let lay_id = js(a, "layer").ok_or_else(|| anyhow!("`layer` is the id of the layer that follows"))?;
    let v = items.iter().find(|x| jsd(x, "id", "") == vid_id && jsd(x, "kind", "") == "video").ok_or_else(|| anyhow!("no video layer {vid_id}"))?.clone();
    let li = items.iter().position(|x| jsd(x, "id", "") == lay_id).ok_or_else(|| anyhow!("no layer {lay_id}"))?;
    if ja(&v, "keys").iter().any(|k| ["x", "y", "w", "h", "rot", "scale"].iter().any(|p| k.get(*p).is_some())) || jfd(&v, "rot", 0.0) != 0.0 || jfd(&v, "scale", 1.0) != 1.0 || v.get("parent").map(|p| !p.is_null()).unwrap_or(false) {
        bail!("the video layer moves, turns or scales: tracking needs it to stay in place (take its keys off for now)");
    }
    let src = jsd(&v, "src", "");
    let file = f.dir.join(src);
    if src.is_empty() || !file.is_file() || !file.canonicalize().map(|p| p.starts_with(f.dir.canonicalize().unwrap_or_default())).unwrap_or(false) {
        bail!("the video layer's file is not in the film folder: {src}");
    }
    let ff = need_tool(&c.cfg, "ffmpeg")?;
    let m = crate::proc::probe(&need_tool(&c.cfg, "ffprobe")?, &file)?;
    let (iw, ih) = (m.width as f64, m.height as f64);
    if iw < 8.0 || ih < 8.0 {
        bail!("the video has no picture");
    }
    // where the frame's pixels land in the video's (fit: fill, cover or contain)
    let (bx, by, bw, bh) = (jfd(&v, "x", 0.0), jfd(&v, "y", 0.0), jfd(&v, "w", iw), jfd(&v, "h", ih));
    let (sx, sy, ox, oy) = match jsd(&v, "fit", "fill") {
        "cover" | "contain" => {
            let s = if jsd(&v, "fit", "") == "cover" { (bw / iw).max(bh / ih) } else { (bw / iw).min(bh / ih) };
            (s, s, (bw - iw * s) / 2.0, (bh - ih * s) / 2.0)
        }
        _ => (bw / iw, bh / ih, 0.0, 0.0),
    };
    let it = &items[li];
    let t = jfd(a, "t", jfd(it, "t0", 0.0));
    let (v0, v1) = (jfd(&v, "t0", 0.0), jfd(&v, "t1", f64::MAX));
    if t < v0 || t >= v1 {
        bail!("the video layer is not on screen at {t:.2} s");
    }
    let until = jf(a, "until").unwrap_or(v1).min(v1).min(jfd(it, "t1", f64::MAX)).min(jfd(&info, "dur", f64::MAX));
    if until - t < 1.0 / fps {
        bail!("nothing to follow: the layer or the video ends at {until:.2} s");
    }
    let speed = jfd(&v, "speed", 1.0).max(0.05);
    let vin = jfd(&v, "in", 0.0);
    let vt0 = (t - v0) * speed + vin;
    let span = (until - t) * speed;
    // the frames, grey and small (at most 480 wide), one per film frame
    let q = (480.0 / iw).min(1.0);
    let (ww, wh) = (((iw * q) as usize) & !1, ((ih * q) as usize) & !1);
    let mut cmd = crate::proc::cmd(&ff);
    cmd.args(["-hide_banner", "-v", "error", "-ss", &format!("{vt0:.4}"), "-i"]).arg(&file).args([
        "-t",
        &format!("{span:.4}"),
        "-vf",
        &format!("fps={:.6},scale={ww}:{wh},format=gray", fps / speed),
        "-f",
        "rawvideo",
        "-",
    ]);
    let mut ch = cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null()).spawn()?;
    let mut raw = vec![];
    ch.stdout.take().unwrap().read_to_end(&mut raw)?;
    ch.wait()?;
    let n = raw.len() / (ww * wh);
    if n < 2 {
        bail!("could not read the video's frames from {vt0:.2} s");
    }
    let frames: Vec<Vec<u8>> = raw.chunks_exact(ww * wh).map(|c| c.to_vec()).collect();
    c.rep.p(0.3, &format!("following over {n} frames"));
    // the layer's centre now, in the small frames' pixels
    let (lx, ly) = xy_at(it, t);
    let (lw, lh) = (jfd(it, "w", 200.0), jfd(it, "h", 100.0));
    let (fcx, fcy) = (lx + lw / 2.0, ly + lh / 2.0);
    let to_v = |fx: f64, fy: f64| (((fx - bx - ox) / sx) * q, ((fy - by - oy) / sy) * q);
    let (cx, cy) = to_v(fcx, fcy);
    if cx < 0.0 || cy < 0.0 || cx >= ww as f64 || cy >= wh as f64 {
        bail!("the layer's centre is not over the video: put it on what it should follow");
    }
    let half = ((jfd(a, "size", 64.0) / 2.0 / sx) * q).round().max(4.0) as usize;
    let (path, lost) = track(&frames, ww, wh, cx, cy, half, jfd(a, "min_score", 0.55));
    // back to frame pixels: each frame's move from the first, added to the layer's place
    let (p0x, p0y) = path[0];
    let mut keys: Vec<Value> = ja(it, "keys")
        .iter()
        .filter_map(|k| {
            let kt = k["t"].as_f64().unwrap_or(0.0);
            if kt < t - 1e-6 || kt > until + 1e-6 {
                return Some(k.clone());
            }
            let mut k = k.clone();
            let o = k.as_object_mut()?;
            o.remove("x");
            o.remove("y");
            (o.keys().any(|x| x != "t" && x != "ease" && x != "bez")).then_some(k)
        })
        .collect();
    let step = if path.len() > 600 { 2 } else { 1 };
    let mut made = 0;
    for (i, (px, py)) in path.iter().enumerate() {
        if i % step != 0 && i != path.len() - 1 {
            continue;
        }
        let kt = ((t + i as f64 / fps) * 1000.0).round() / 1000.0;
        let (dx, dy) = ((px - p0x) / q * sx, (py - p0y) / q * sy);
        let (x, y) = ((lx + dx).round(), (ly + dy).round());
        if let Some(k) = keys.iter_mut().find(|k| (k["t"].as_f64().unwrap_or(-1.0) - kt).abs() < 1e-4) {
            k["x"] = json!(x);
            k["y"] = json!(y);
            k["ease"] = json!("linear");
        } else {
            keys.push(json!({"t": kt, "x": x, "y": y, "ease": "linear"}));
        }
        made += 1;
    }
    keys.sort_by(|a, b| a["t"].as_f64().unwrap_or(0.0).partial_cmp(&b["t"].as_f64().unwrap_or(0.0)).unwrap_or(std::cmp::Ordering::Equal));
    let mut items = items;
    items[li]["keys"] = json!(keys);
    tw["items2d"] = json!(items);
    write_json(&tw_path, &tw)?;
    let secs = ((path.len() - 1) as f64 / fps * 100.0).round() / 100.0;
    c.rep.p(1.0, "done");
    Ok(json!({"keys": made, "seconds": secs, "until": ((t + secs) * 100.0).round() / 100.0, "lost": lost, "frames": n,
              "note": if lost { "the spot was lost there: move the layer onto it again at that second and follow from there" } else { "the layer follows the spot; its place is keyed on every frame" }}))
}

pub const TOOLS: &[Tool] = &[Tool {
    name: "hub_track",
    desc: "Motion tracking: the layer `layer` follows a spot of the video layer `video`. Put the layer's centre on what it should follow at second `t`; the spot (a square of `size` frame pixels) is found on every frame until `until` (default: the end of the video or the layer) and the layer's x / y are keyed on each frame. Stops where the spot is lost (lost: true). The video layer must not move, turn or scale.",
    params: &[
        ("film!", "string", "Film"),
        ("video!", "string", "Video layer id (hub_2d)"),
        ("layer!", "string", "Layer that follows"),
        ("t", "number", "Second to start (default the layer's start)"),
        ("until", "number", "Second to stop"),
        ("size", "number", "Side of the square looked for, in frame pixels (default 64)"),
        ("min_score", "number", "How alike the spot must stay, 0..1 (default 0.55)"),
    ],
    long: true,
    app_only: false,
    run: t_track,
}];

#[cfg(test)]
mod tests {
    use super::*;

    /// A textured square moving on a noisy background is followed to within a pixel.
    #[test]
    fn follows_a_moving_square() {
        let (w, h) = (160usize, 120usize);
        let mut seed = 7u32;
        let mut rnd = || {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            (seed >> 24) as u8
        };
        let bg: Vec<u8> = (0..w * h).map(|_| rnd() / 4 + 40).collect();
        let tex: Vec<u8> = (0..20 * 20).map(|_| rnd()).collect();
        let pos = |k: usize| (30.0 + k as f64 * 2.5, 40.0 + k as f64 * 1.5);
        let frames: Vec<Vec<u8>> = (0..20)
            .map(|k| {
                let mut f = bg.clone();
                let (x, y) = pos(k);
                let (x, y) = (x.round() as usize, y.round() as usize);
                for j in 0..20 {
                    for i in 0..20 {
                        f[(y + j) * w + x + i] = tex[j * 20 + i];
                    }
                }
                f
            })
            .collect();
        let (p, lost) = track(&frames, w, h, pos(0).0.round() + 10.0, pos(0).1.round() + 10.0, 10, 0.5);
        assert!(!lost);
        assert_eq!(p.len(), 20);
        for (k, (x, y)) in p.iter().enumerate() {
            let (ex, ey) = pos(k);
            assert!((x - (ex.round() + 10.0)).abs() <= 1.0 && (y - (ey.round() + 10.0)).abs() <= 1.0, "frame {k}: {x},{y} vs {ex},{ey}");
        }
    }

    #[test]
    fn a_spot_that_goes_is_lost() {
        let (w, h) = (80usize, 60usize);
        let mut a = vec![50u8; w * h];
        for j in 20..36 {
            for i in 20..36 {
                a[j * w + i] = if (i + j) % 3 == 0 { 250 } else { 10 };
            }
        }
        let b = vec![50u8; w * h];
        let (p, lost) = track(&[a, b], w, h, 28.0, 28.0, 8, 0.5);
        assert!(lost);
        assert_eq!(p.len(), 1);
    }

    #[test]
    fn keyed_place_is_read_between_keys() {
        let it = json!({"x": 5, "y": 6, "keys": [{"t": 1.0, "x": 10.0}, {"t": 3.0, "x": 30.0}]});
        assert_eq!(xy_at(&it, 2.0), (20.0, 6.0));
        assert_eq!(xy_at(&it, 0.0), (10.0, 6.0));
    }
}
