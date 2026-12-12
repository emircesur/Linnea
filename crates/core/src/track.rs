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

/// Follows one spot from frame to frame, a frame at a time (so a long clip is never held in memory).
pub struct Tracker {
    w: usize,
    h: usize,
    half: usize,
    reach: i64,
    min_score: f64,
    tmpl: Vec<f32>,
    x: f64,
    y: f64,
}

impl Tracker {
    /// Starts at (cx, cy) on the first frame. `half` is half the side of the square looked for.
    pub fn new(first: &[u8], w: usize, h: usize, cx: f64, cy: f64, half: usize, min_score: f64) -> Tracker {
        let half = half.clamp(4, 64).min(w / 2 - 1).min(h / 2 - 1).max(2);
        let reach = (half * 3 / 2).max(12) as i64;
        let clampc = |x: f64, n: usize| x.clamp(half as f64, (n - half - 1) as f64);
        let (x, y) = (clampc(cx, w), clampc(cy, h));
        let mut t = Tracker { w, h, half, reach, min_score, tmpl: vec![], x, y };
        t.tmpl = t.patch(first, x as i64 - half as i64, y as i64 - half as i64);
        t
    }

    /// Where the spot is now (on the frames given so far).
    pub fn at(&self) -> (f64, f64) {
        (self.x, self.y)
    }

    fn patch(&self, f: &[u8], px: i64, py: i64) -> Vec<f32> {
        let (w, h, side) = (self.w, self.h, self.half * 2);
        let mut v = Vec::with_capacity(side * side);
        for j in 0..side as i64 {
            for i in 0..side as i64 {
                let (xx, yy) = ((px + i).clamp(0, w as i64 - 1) as usize, (py + j).clamp(0, h as i64 - 1) as usize);
                v.push(f[yy * w + xx] as f32);
            }
        }
        v
    }

    fn norm(v: &mut [f32]) {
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
    }

    /// The spot on the next frame, or None where it is lost.
    pub fn next(&mut self, f: &[u8]) -> Option<(f64, f64)> {
        let (w, h, half) = (self.w, self.h, self.half as i64);
        let mut tn = self.tmpl.clone();
        Self::norm(&mut tn);
        let (bx, by) = (self.x.round() as i64, self.y.round() as i64);
        let mut scores: std::collections::HashMap<(i64, i64), f64> = std::collections::HashMap::new();
        let mut best = (f64::MIN, bx, by);
        let score_at = |px: i64, py: i64, scores: &mut std::collections::HashMap<(i64, i64), f64>, best: &mut (f64, i64, i64)| {
            if px < half || py < half || px >= w as i64 - half || py >= h as i64 - half || scores.contains_key(&(px, py)) {
                return;
            }
            let mut p = self.patch(f, px - half, py - half);
            Self::norm(&mut p);
            let s = p.iter().zip(&tn).map(|(a, b)| a * b).sum::<f32>() as f64;
            scores.insert((px, py), s);
            if s > best.0 {
                *best = (s, px, py);
            }
        };
        // coarse first (a big spot moves far but changes slowly), then every pixel around the best place
        let st = (half / 6).max(1);
        let mut dy = -self.reach;
        while dy <= self.reach {
            let mut dx = -self.reach;
            while dx <= self.reach {
                score_at(bx + dx, by + dy, &mut scores, &mut best);
                dx += st;
            }
            dy += st;
        }
        let (cx0, cy0) = (best.1, best.2);
        for dy in -st..=st {
            for dx in -st..=st {
                score_at(cx0 + dx, cy0 + dy, &mut scores, &mut best);
            }
        }
        if best.0 < self.min_score {
            return None;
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
        self.x = best.1 as f64 + sub(scores.get(&(best.1 - 1, best.2)), c, scores.get(&(best.1 + 1, best.2)));
        self.y = best.2 as f64 + sub(scores.get(&(best.1, best.2 - 1)), c, scores.get(&(best.1, best.2 + 1)));
        // the pattern follows slow changes (light, turning) without drifting off at once
        let now = self.patch(f, best.1 - half, best.2 - half);
        for (a, b) in self.tmpl.iter_mut().zip(now) {
            *a = *a * 0.8 + b * 0.2;
        }
        Some((self.x, self.y))
    }
}

/// Where the spot is on each frame (its centre, in the frames' pixels), starting at (cx, cy) on frame 0, and
/// whether it was lost before the last frame. `half` is half the side of the square looked for.
pub fn track(frames: &[Vec<u8>], w: usize, h: usize, cx: f64, cy: f64, half: usize, min_score: f64) -> (Vec<(f64, f64)>, bool) {
    let Some(first) = frames.first() else { return (vec![], false) };
    let mut tr = Tracker::new(first, w, h, cx, cy, half, min_score);
    let mut out = vec![tr.at()];
    for f in &frames[1..] {
        match tr.next(f) {
            Some(p) => out.push(p),
            None => return (out, true),
        }
    }
    (out, false)
}

// The eases of linnea2d.js, so a layer's place is read here exactly as the preview and renders draw it.
fn ease(name: &str, k: f64) -> f64 {
    use std::f64::consts::PI;
    match name {
        "linear" => k,
        "out" => 1.0 - (1.0 - k).powi(3),
        "in" => k * k * k,
        "back" => {
            let c = 1.7;
            1.0 + (c + 1.0) * (k - 1.0).powi(3) + c * (k - 1.0).powi(2)
        }
        "sine" => -((PI * k).cos() - 1.0) / 2.0,
        "expo" => if k >= 1.0 { 1.0 } else { 1.0 - 2f64.powf(-10.0 * k) },
        "elastic" => {
            if k <= 0.0 { 0.0 } else if k >= 1.0 { 1.0 } else { 2f64.powf(-10.0 * k) * ((k * 10.0 - 0.75) * (2.0 * PI) / 3.0).sin() + 1.0 }
        }
        "bounce" => {
            let (n, d) = (7.5625, 2.75);
            if k < 1.0 / d {
                n * k * k
            } else if k < 2.0 / d {
                let k = k - 1.5 / d;
                n * k * k + 0.75
            } else if k < 2.5 / d {
                let k = k - 2.25 / d;
                n * k * k + 0.9375
            } else {
                let k = k - 2.625 / d;
                n * k * k + 0.984375
            }
        }
        "hold" => if k >= 1.0 { 1.0 } else { 0.0 },
        // inOut, and any name it does not know
        _ => if k < 0.5 { 4.0 * k * k * k } else { 1.0 - (-2.0 * k + 2.0).powi(3) / 2.0 },
    }
}

/// A cubic Bézier curve (as CSS cubic-bezier) at x.
fn bezier(b: &[f64], x: f64) -> f64 {
    if x <= 0.0 {
        return 0.0;
    }
    if x >= 1.0 {
        return 1.0;
    }
    let (x1, y1, x2, y2) = (b[0], b[1], b[2], b[3]);
    let aa = |a: f64, c: f64| 1.0 - 3.0 * c + 3.0 * a;
    let bb = |a: f64, c: f64| 3.0 * c - 6.0 * a;
    let fx = |u: f64| ((aa(x1, x2) * u + bb(x1, x2)) * u + 3.0 * x1) * u;
    let fy = |u: f64| ((aa(y1, y2) * u + bb(y1, y2)) * u + 3.0 * y1) * u;
    let dx = |u: f64| (3.0 * aa(x1, x2) * u + 2.0 * bb(x1, x2)) * u + 3.0 * x1;
    let mut u = x;
    for _ in 0..8 {
        let e = fx(u) - x;
        if e.abs() < 1e-6 {
            break;
        }
        let d = dx(u);
        if d.abs() < 1e-6 {
            break;
        }
        u -= e / d;
    }
    if !(0.0..=1.0).contains(&u) || (fx(u) - x).abs() > 1e-4 {
        let (mut lo, mut hi) = (0.0, 1.0);
        u = x;
        for _ in 0..40 {
            let v = fx(u);
            if (v - x).abs() < 1e-6 {
                break;
            }
            if v < x { lo = u } else { hi = u }
            u = (lo + hi) / 2.0;
        }
    }
    fy(u)
}

/// The curve into key `b` for value `p`: its own (easeP), its Bézier, or its ease (inOut by default).
fn curve(b: &Value, p: &str, k: f64) -> f64 {
    let e = b.get("easeP").and_then(|e| e.get(p)).filter(|e| e.is_object()).unwrap_or(b);
    let bez: Vec<f64> = ja(e, "bez").iter().filter_map(|x| x.as_f64()).collect();
    if bez.len() == 4 {
        return bezier(&bez, k);
    }
    ease(jsd(e, "ease", "inOut"), k)
}

/// A layer's own place and size at second t (x, y, w, h), as linnea2d.js draws it before any parent: its keys with
/// their curves, and a curved way between two keys (`curve`).
fn state_at(it: &Value, t: f64) -> (f64, f64, f64, f64) {
    let mut keys: Vec<&Value> = ja(it, "keys").iter().filter(|k| k["t"].as_f64().is_some()).collect();
    keys.sort_by(|a, b| a["t"].as_f64().partial_cmp(&b["t"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    let kt = |k: &Value| k["t"].as_f64().unwrap_or(0.0);
    let val = |p: &str, d: f64| -> f64 {
        let ks: Vec<&&Value> = keys.iter().filter(|k| k[p].as_f64().is_some()).collect();
        let (Some(first), Some(last)) = (ks.first(), ks.last()) else { return d };
        if t <= kt(first) {
            return first[p].as_f64().unwrap_or(d);
        }
        if t >= kt(last) {
            return last[p].as_f64().unwrap_or(d);
        }
        for w in ks.windows(2) {
            let (a, b) = (w[0], w[1]);
            if t >= kt(a) && t <= kt(b) {
                let k = curve(b, p, (t - kt(a)) / (kt(b) - kt(a)).max(1e-6));
                let (va, vb) = (a[p].as_f64().unwrap_or(d), b[p].as_f64().unwrap_or(d));
                return va + (vb - va) * k;
            }
        }
        d
    };
    let (mut x, mut y) = (val("x", jfd(it, "x", 0.0)), val("y", jfd(it, "y", 0.0)));
    let (w, h) = (val("w", jfd(it, "w", 200.0)), val("h", jfd(it, "h", 100.0)));
    // a key with `curve: [cx, cy]` bends the way into it
    let both: Vec<&&Value> = keys.iter().filter(|k| k["x"].as_f64().is_some() && k["y"].as_f64().is_some()).collect();
    for w2 in both.windows(2) {
        let (a, b) = (w2[0], w2[1]);
        let cv: Vec<f64> = ja(b, "curve").iter().filter_map(|x| x.as_f64()).collect();
        if t > kt(a) && t < kt(b) && cv.len() == 2 {
            let u = curve(b, "x", (t - kt(a)) / (kt(b) - kt(a)).max(1e-6));
            let v = 1.0 - u;
            x = v * v * a["x"].as_f64().unwrap_or(0.0) + 2.0 * v * u * cv[0] + u * u * b["x"].as_f64().unwrap_or(0.0);
            y = v * v * a["y"].as_f64().unwrap_or(0.0) + 2.0 * v * u * cv[1] + u * u * b["y"].as_f64().unwrap_or(0.0);
            break;
        }
    }
    (x, y, w, h)
}

/// A layer's keyed (or plain) x / y at second t.
#[cfg(test)]
fn xy_at(it: &Value, t: f64) -> (f64, f64) {
    let (x, y, _, _) = state_at(it, t);
    (x, y)
}

fn t_track(c: &Ctx, a: &Value) -> Result<Value> {
    let f: Film = film::open(&c.cfg, js(a, "film").unwrap_or(""))?;
    let info = film::info(&c.cfg, &f);
    let fps = jfd(&info, "fps", 30.0).clamp(1.0, 120.0);
    let tw_path = f.dir.join("tweaks.json");
    let tw = read_json_or(&tw_path, json!({}));
    let items = ja(&tw, "items2d").to_vec();
    let vid_id = js(a, "video").ok_or_else(|| anyhow!("`video` is the id of the video layer to look in"))?;
    let lay_id = js(a, "layer").ok_or_else(|| anyhow!("`layer` is the id of the layer that follows"))?;
    let v = items.iter().find(|x| jsd(x, "id", "") == vid_id && jsd(x, "kind", "") == "video").ok_or_else(|| anyhow!("no video layer {vid_id}"))?.clone();
    let li = items.iter().position(|x| jsd(x, "id", "") == lay_id).ok_or_else(|| anyhow!("no layer {lay_id}"))?;
    if vid_id == lay_id {
        bail!("`layer` must be another layer than the video it follows");
    }
    let target = &items[li];
    if target.get("parent").map(|p| !p.is_null() && p != "").unwrap_or(false) {
        bail!("the layer that follows is in a group or follows another layer: take it out first (its place would be moved twice)");
    }
    if ja(target, "path").len() >= 2 {
        bail!("the layer that follows moves on a motion path, which would win over the tracked place: take the path off first");
    }
    if ja(&v, "keys").iter().any(|k| ["x", "y", "w", "h", "rot", "scale"].iter().any(|p| k.get(*p).is_some())) || jfd(&v, "rot", 0.0) != 0.0 || jfd(&v, "scale", 1.0) != 1.0 || v.get("parent").map(|p| !p.is_null()).unwrap_or(false) || ja(&v, "path").len() >= 2 {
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
    let (bx, by, bw, bh) = (jfd(&v, "x", 0.0), jfd(&v, "y", 0.0), jfd(&v, "w", 200.0), jfd(&v, "h", 100.0));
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
    // as the preview plays it: no speed (or 0) is normal speed
    let speed = match jf(&v, "speed") {
        Some(s) if s > 0.0 => s.max(0.05),
        Some(s) if s < 0.0 => bail!("the video plays backwards: tracking needs it to play forwards"),
        _ => 1.0,
    };
    let vin = jfd(&v, "in", 0.0);
    // the source second the preview shows at t (a looped video starts over at its end), and how much of the
    // source plays from there before a loop or its end
    let sdur = m.duration;
    let mut vt0 = (t - v0) * speed + vin;
    if jb(&v, "loop") == Some(true) && sdur > vin + 0.05 {
        vt0 = vin + (vt0 - vin).rem_euclid(sdur - vin);
    }
    if sdur > 0.0 && vt0 >= sdur - 0.01 {
        bail!("the video has ended at {t:.2} s: nothing to follow there");
    }
    let span = if sdur > 0.0 { ((until - t) * speed).min(sdur - vt0) } else { (until - t) * speed };
    // the frames, grey and small (at most 480 wide), one per film frame
    let q = (480.0 / iw).min(1.0);
    let (ww, wh) = (((iw * q) as usize) & !1, ((ih * q) as usize) & !1);
    if ww < 24 || wh < 24 {
        bail!("the video is too thin to follow a spot in ({}×{})", m.width, m.height);
    }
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
    // the layer's centre now (as it is drawn), in the small frames' pixels
    let (lx, ly, lw, lh) = state_at(it, t);
    let (fcx, fcy) = (lx + lw / 2.0, ly + lh / 2.0);
    let to_v = |fx: f64, fy: f64| (((fx - bx - ox) / sx) * q, ((fy - by - oy) / sy) * q);
    let (cx, cy) = to_v(fcx, fcy);
    // over the picture as it is shown (cover and contain show only the layer's box)
    if cx < 0.0 || cy < 0.0 || cx >= ww as f64 || cy >= wh as f64 || fcx < bx || fcy < by || fcx > bx + bw || fcy > by + bh {
        bail!("the layer's centre is not over the video: put it on what it should follow");
    }
    let half = ((jfd(a, "size", 64.0) / 2.0 / sx) * q).round().max(4.0) as usize;
    let hc = half.clamp(4, 64).min(ww / 2 - 1).min(wh / 2 - 1).max(2) as f64;
    if cx < hc || cy < hc || cx > ww as f64 - hc - 1.0 || cy > wh as f64 - hc - 1.0 {
        bail!("the layer's centre is too near the video's edge for a spot this big: move it in, or make the spot smaller");
    }
    // read and follow one frame at a time; the decoder stops as soon as the spot is lost
    let mut ch = cmd.stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null()).spawn()?;
    let mut out = ch.stdout.take().ok_or_else(|| anyhow!("ffmpeg gave no frames"))?;
    let mut frame = vec![0u8; ww * wh];
    let total = ((span / speed) * fps).ceil().max(1.0);
    let mut path: Vec<(f64, f64)> = vec![];
    let mut tracker: Option<Tracker> = None;
    let mut lost = false;
    let mut n = 0usize;
    while out.read_exact(&mut frame).is_ok() {
        if c.rep.cancelled() {
            drop(out);
            let _ = ch.kill();
            let _ = ch.wait();
            bail!("cancelled");
        }
        n += 1;
        match tracker.as_mut() {
            None => {
                let tr = Tracker::new(&frame, ww, wh, cx, cy, half, jfd(a, "min_score", 0.55));
                path.push(tr.at());
                tracker = Some(tr);
            }
            Some(tr) => match tr.next(&frame) {
                Some(p) => path.push(p),
                None => {
                    lost = true;
                    break;
                }
            },
        }
        if n % 30 == 0 {
            c.rep.p(0.05 + 0.85 * (n as f64 / total).min(1.0), &format!("following: frame {n}"));
        }
    }
    drop(out);
    if lost {
        let _ = ch.kill();
        let _ = ch.wait();
    } else {
        // the frames ran out: that must be the decoder's own end, not a failure
        let ok = ch.wait().map(|s| s.success()).unwrap_or(false);
        if !ok {
            bail!("the video could not be read to the end from {vt0:.2} s (ffmpeg failed)");
        }
    }
    if n < 2 {
        bail!("could not read the video's frames from {vt0:.2} s");
    }
    if path.len() < 2 {
        bail!("the spot was lost at once: make the spot bigger, or put the layer on something with more detail");
    }
    // back to frame pixels: each frame's move from the first, added to the layer's place
    let (p0x, p0y) = path[0];
    // only the stretch really followed takes new keys; keys after it stay
    // (times in whole milliseconds, as the keys are written)
    let ms = |x: f64| (x * 1000.0).round() / 1000.0;
    let at_i = |i: usize| ms(t + i as f64 / fps);
    let (first_t, tracked_end) = (at_i(0), at_i(path.len() - 1));
    let mut keys: Vec<Value> = ja(it, "keys")
        .iter()
        .filter_map(|k| {
            let kt = ms(k["t"].as_f64().unwrap_or(0.0));
            if kt < first_t || kt > tracked_end {
                return Some(k.clone());
            }
            let mut k = k.clone();
            let o = k.as_object_mut()?;
            // the place and its bent way go; the other values stay with their curves
            o.remove("x");
            o.remove("y");
            o.remove("curve");
            if let Some(e) = o.get_mut("easeP").and_then(|e| e.as_object_mut()) {
                e.remove("x");
                e.remove("y");
            }
            (o.keys().any(|x| !["t", "ease", "bez", "easeP"].contains(&x.as_str()))).then_some(k)
        })
        .collect();
    let step = if path.len() > 600 { 2 } else { 1 };
    let mut made = 0;
    for (i, (px, py)) in path.iter().enumerate() {
        if i % step != 0 && i != path.len() - 1 {
            continue;
        }
        let kt = at_i(i);
        let (dx, dy) = ((px - p0x) / q * sx, (py - p0y) / q * sy);
        // the centre follows the spot; the corner is placed from the layer's size at that second
        let (_, _, wi, hi) = state_at(it, kt);
        let (x, y) = ((fcx + dx - wi / 2.0).round(), (fcy + dy - hi / 2.0).round());
        if let Some(k) = keys.iter_mut().find(|k| (k["t"].as_f64().unwrap_or(-1.0) - kt).abs() < 1e-4) {
            // a key that also holds other values keeps their curve: the straight line is for x / y only
            k["x"] = json!(x);
            k["y"] = json!(y);
            if !k["easeP"].is_object() {
                k["easeP"] = json!({});
            }
            k["easeP"]["x"] = json!({"ease": "linear"});
            k["easeP"]["y"] = json!({"ease": "linear"});
        } else {
            keys.push(json!({"t": kt, "x": x, "y": y, "ease": "linear"}));
        }
        made += 1;
    }
    keys.sort_by(|a, b| a["t"].as_f64().unwrap_or(0.0).partial_cmp(&b["t"].as_f64().unwrap_or(0.0)).unwrap_or(std::cmp::Ordering::Equal));
    // write into the film as it is now (the person may have changed other layers meanwhile), unless what was
    // followed changed while the frames were read
    c.rep.check()?;
    let mut tw = read_json_or(&tw_path, json!({}));
    let mut now: Vec<Value> = ja(&tw, "items2d").to_vec();
    let same = |id: &str, was: &Value| now.iter().find(|x| jsd(x, "id", "") == id).map(|x| x == was).unwrap_or(false);
    if !same(vid_id, &v) || !same(lay_id, it) {
        bail!("the video layer or the layer that follows changed while following: follow again");
    }
    let ni = now.iter().position(|x| jsd(x, "id", "") == lay_id).unwrap_or(li);
    now[ni]["keys"] = json!(keys);
    tw["items2d"] = json!(now);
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

    /// The place is read with the keys' curves, as the preview draws it: a held key keeps the value before it.
    #[test]
    fn place_follows_the_curves() {
        let it = json!({"x": 0, "y": 0, "w": 50, "keys": [{"t": 0.0, "x": 100.0, "w": 40.0}, {"t": 2.0, "x": 300.0, "ease": "hold", "w": 80.0, "easeP": {"w": {"ease": "linear"}}}]});
        let (x, _, w, h) = state_at(&it, 1.0);
        assert_eq!(x, 100.0);
        assert_eq!(w, 60.0);
        assert_eq!(h, 100.0);
        assert!((bezier(&[0.0, 0.0, 1.0, 1.0], 0.3) - 0.3).abs() < 1e-3);
        assert_eq!(ease("inOut", 0.5), 0.5);
    }
}
