// lookkit.js — drawing helpers for Linnea's film looks (library/looks). Loaded before film.js:
//   <script src="lookkit.js"></script>   (hub_new_film look=… and look_apply add it for you)
// Everything hangs off window.LK. Every helper is a pure function of its inputs (seeds, t): no Math.random,
// no Date.now, no state carried between frames, so any frame in any order looks the same. Offscreen canvases
// are cached by size only; their content is redrawn on every call.
//
// Rule from the film contract still holds: a helper only paints. Call it INSIDE el() for anything the person
// should see in the Layers panel; only a full-frame background (paper, board, sky) may stay outside.
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const prog = (t, a, b) => clamp((t - a) / (b - a));

  // ---- randomness, all seeded -----------------------------------------------------------------------
  const hash = (a, b = 0, c = 0) => {
    let x = Math.imul((a | 0) ^ 0x9e3779b9, 73856093) ^ Math.imul((b | 0) + 7, 19349663) ^ Math.imul((c | 0) + 3, 83492791);
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    x = Math.imul(x ^ (x >>> 16), 2246822519);
    return ((x ^ (x >>> 11)) >>> 0) / 4294967296;
  };
  const rng = seed => {                      // a seeded stream: const r = LK.rng(7); r(), r(), ...
    let a = (Math.floor(seed * 2654435761) >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const h1 = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const smooth = u => u * u * (3 - 2 * u);
  const noise1 = (x, seed = 0) => {          // smooth value noise, -1..1
    const i = Math.floor(x), u = smooth(x - i);
    return (h1(i + seed * 17.3) * (1 - u) + h1(i + 1 + seed * 17.3) * u) * 2 - 1;
  };
  const noise2 = (x, y, seed = 0) => {       // smooth 2D value noise, -1..1
    const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
    const n = (i, j) => hash(xi + i, yi + j, seed * 131);
    return (lerp(lerp(n(0, 0), n(1, 0), u), lerp(n(0, 1), n(1, 1), u), v)) * 2 - 1;
  };
  const fbm = (x, y, seed = 0, oct = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f, seed + i); a *= 0.5; f *= 2; } return s; };

  // ---- time: drawn animation moves on twos / threes, the frame boils --------------------------------
  const step = (t, fps = 12) => Math.floor(t * fps + 1e-6) / fps;        // hold each drawing for 1/fps s
  const boil = (t, fps = 12, n = 3) => Math.floor(t * fps + 1e-6) % n;   // which of n redrawings shows now
  const ease = {
    out: x => 1 - Math.pow(1 - clamp(x), 3),
    in: x => Math.pow(clamp(x), 3),
    inOut: x => (x = clamp(x)) < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2,
    back: x => { x = clamp(x); const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
    elastic: x => { x = clamp(x); return x === 0 || x === 1 ? x : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * TAU / 3) + 1; },
    bounce: x => { x = clamp(x); const n = 7.5625, d = 2.75;
      if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
      if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; },
    steps: (x, n = 4) => Math.floor(clamp(x) * n) / n,                   // stop-motion: n held positions
  };
  // a drop or pop with overshoot, 0..1 between a and b (things "land" in flat explainer looks)
  const land = (t, a, b) => ease.back(prog(t, a, b));

  // ---- points and paths --------------------------------------------------------------------------------
  const ellipsePts = (cx, cy, rx, ry, n = 48, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * TAU; return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry }; });
  const linePts = (x1, y1, x2, y2, n = 24) => Array.from({ length: n + 1 }, (_, i) => ({ x: lerp(x1, x2, i / n), y: lerp(y1, y2, i / n) }));
  const resample = (pts, step = 6, closed = false) => {     // evenly spaced points along a polyline
    const P = closed ? [...pts, pts[0]] : pts, out = [P[0]];
    let carry = 0;
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], L = Math.hypot(b.x - a.x, b.y - a.y);
      let d = step - carry;
      while (d <= L) { out.push({ x: lerp(a.x, b.x, d / L), y: lerp(a.y, b.y, d / L) }); d += step; }
      carry = L - (d - step);
    }
    return out;
  };
  // hand wobble: every point drifts with smooth noise; change seed per boil frame for line boil
  const wobble = (pts, seed, amp = 3, wave = 9) => pts.map((p, i) => ({ x: p.x + noise1(i / wave, seed) * amp, y: p.y + noise1(i / wave, seed + 41) * amp }));
  const pathLen = pts => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return L; };
  // the first k (0..1) of a polyline, and where its tip is (for a pen, a marker, a dot riding the line)
  function partial(pts, k) {
    k = clamp(k); if (k >= 1) return { pts, tip: pts[pts.length - 1] };
    const total = pathLen(pts) * k, out = [pts[0]]; let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
      if (run + L >= total) { const u = L ? (total - run) / L : 0, tip = { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) }; out.push(tip); return { pts: out, tip }; }
      run += L; out.push(b);
    }
    return { pts: out, tip: out[out.length - 1] };
  }
  function poly(g, pts, close = false) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); if (close) g.closePath(); }
  function smoothPoly(g, pts, close = false) {              // a curve through the points (quadratic midpoints)
    g.beginPath(); if (pts.length < 3) return poly(g, pts, close);
    const P = close ? [...pts, pts[0], pts[1]] : pts;
    g.moveTo(close ? (P[0].x + P[1].x) / 2 : P[0].x, close ? (P[0].y + P[1].y) / 2 : P[0].y);
    for (let i = 1; i < P.length - 1; i++) g.quadraticCurveTo(P[i].x, P[i].y, (P[i].x + P[i + 1].x) / 2, (P[i].y + P[i + 1].y) / 2);
    if (!close) g.lineTo(P[P.length - 1].x, P[P.length - 1].y);
  }
  // a stroke that draws on: k 0..1 of the line, with round ends, optional pen at the tip
  function drawOn(g, pts, k, { color = '#1b2230', width = 6, pen = null } = {}) {
    const p = partial(pts, k); if (p.pts.length < 2) return p.tip;
    g.save(); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; smoothPoly(g, p.pts); g.stroke(); g.restore();
    if (pen && k > 0 && k < 1) pen(p.tip);
    return p.tip;
  }
  // a sketchy stroke: drawn twice, slightly apart, like a ballpoint going over a line again
  function sketchLine(g, pts, seed, { color = '#222', width = 3, amp = 2.5, passes = 2, alpha = 0.9 } = {}) {
    g.save(); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.globalAlpha = alpha;
    for (let i = 0; i < passes; i++) { smoothPoly(g, wobble(pts, seed + i * 13, amp)); g.stroke(); }
    g.restore();
  }

  // ---- fills and textures -------------------------------------------------------------------------
  // scribble fill inside a clip path (crayon, ballpoint shading): zigzags at an angle
  function scribble(g, clipFn, box, { color = '#ff5a1f', width = 12, gap = 16, angle = -0.5, seed = 1, alpha = 0.9, jitter = 5 } = {}) {
    g.save(); clipFn(g); g.clip();
    g.translate(box.x + box.w / 2, box.y + box.h / 2); g.rotate(angle);
    const R = Math.hypot(box.w, box.h) / 2 + gap, r = rng(seed);
    g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.globalAlpha = alpha;
    g.beginPath(); let right = true;
    for (let y = -R; y < R; y += gap) { const j = (r() - 0.5) * jitter; g.lineTo(right ? R + j : -R + j, y + (r() - 0.5) * jitter); right = !right; }
    g.stroke(); g.restore();
  }
  // parallel hatching inside a clip path; tone 0..1 controls the line weight (engraving, pen shading)
  function hatch(g, clipFn, box, { color = '#1a1a1a', spacing = 9, angle = 0.6, tone = 0.5, toneAt = null, wiggle = 0, seed = 0 } = {}) {
    g.save(); clipFn(g); g.clip(); g.strokeStyle = color; g.lineCap = 'butt';
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, R = Math.hypot(box.w, box.h) / 2, ca = Math.cos(angle), sa = Math.sin(angle);
    for (let d = -R; d <= R; d += spacing) {
      for (let s = -R; s < R; s += 6) {
        const x1 = cx + ca * s - sa * d, y1 = cy + sa * s + ca * d, x2 = cx + ca * (s + 6) - sa * d, y2 = cy + sa * (s + 6) + ca * d;
        const k = toneAt ? toneAt(x1, y1) : tone; if (k <= 0.02) continue;
        const w = noise1(s / 40 + d, seed) * wiggle;
        g.lineWidth = k * spacing * 0.9; g.beginPath(); g.moveTo(x1, y1 + w); g.lineTo(x2, y2 + w); g.stroke();
      }
    }
    g.restore();
  }
  // halftone dots on a grid; toneAt(x, y) 0..1 is the ink coverage there (print, comic, risograph)
  function halftone(g, box, toneAt, { color = '#111', cell = 14, angle = 0.26, shape = 'dot' } = {}) {
    g.save(); g.fillStyle = color;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, R = Math.hypot(box.w, box.h) / 2, ca = Math.cos(angle), sa = Math.sin(angle);
    for (let v = -R; v <= R; v += cell) for (let u = -R; u <= R; u += cell) {
      const x = cx + ca * u - sa * v, y = cy + sa * u + ca * v;
      if (x < box.x - cell || x > box.x + box.w + cell || y < box.y - cell || y > box.y + box.h + cell) continue;
      const k = clamp(toneAt(x, y)); if (k < 0.03) continue;
      if (shape === 'line') g.fillRect(x - cell / 2, y - k * cell / 2, cell, k * cell);
      else { g.beginPath(); g.arc(x, y, Math.sqrt(k) * cell * 0.62, 0, TAU); g.fill(); }
    }
    g.restore();
  }
  const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const bayer = (x, y) => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;   // ordered-dither threshold, 0..1

  // paper, card, cloth: a grain painted over the whole frame (seed fixed = the paper does not crawl)
  const _cv = {};
  function buffer(key, w, h) { const k = key + w + 'x' + h; let c = _cv[k]; if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; _cv[k] = c; } return c; }
  function paper(g, W, H, { color = '#efe6d3', grain = 0.06, fibres = 0.04, seed = 3, tooth = 3 } = {}) {
    g.save(); g.fillStyle = color; g.fillRect(0, 0, W, H);
    const c = buffer('paper' + seed + tooth, Math.ceil(W / tooth), Math.ceil(H / tooth)), x = c.getContext('2d');
    const img = x.createImageData(c.width, c.height), d = img.data;
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
      const n = fbm(i / 18, j / 18, seed, 3) * 0.5 + (hash(i, j, seed) - 0.5), o = (j * c.width + i) * 4, v = n > 0 ? 255 : 0;
      d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = Math.abs(n) * 255 * grain * 2;
    }
    x.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(c, 0, 0, W, H);
    const r = rng(seed + 9); g.strokeStyle = 'rgba(90,70,40,' + fibres + ')'; g.lineWidth = 1;
    for (let i = 0; i < 260; i++) { const x0 = r() * W, y0 = r() * H, a = r() * TAU, L = 6 + r() * 26; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + Math.cos(a) * L * 0.6 + 4, y0 + Math.sin(a) * L * 0.6, x0 + Math.cos(a) * L, y0 + Math.sin(a) * L); g.stroke(); }
    g.restore();
  }
  // film grain that changes every frame (seed it with the frame number) and a vignette
  function grain(g, W, H, t, { amount = 0.08, fps = 24, size = 2 } = {}) {
    const f = Math.floor(t * fps + 1e-6), c = buffer('grain', Math.ceil(W / size), Math.ceil(H / size)), x = c.getContext('2d');
    const img = x.createImageData(c.width, c.height), d = img.data;
    for (let i = 0, n = c.width * c.height; i < n; i++) { const v = hash(i, f, 77) * 255, o = i * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255 * amount; }
    x.putImageData(img, 0, 0); g.save(); g.globalCompositeOperation = 'overlay'; g.imageSmoothingEnabled = false; g.drawImage(c, 0, 0, W, H); g.restore();
  }
  function vignette(g, W, H, { strength = 0.45, color = '0,0,0', inner = 0.45 } = {}) {
    const r = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * inner * 0.5, W / 2, H / 2, Math.hypot(W, H) / 2);
    r.addColorStop(0, `rgba(${color},0)`); r.addColorStop(1, `rgba(${color},${strength})`);
    g.save(); g.fillStyle = r; g.fillRect(0, 0, W, H); g.restore();
  }
  // old film: flicker, gate weave, vertical scratches, dust and hairs, per frame (silent film, newsreel)
  function filmDamage(g, W, H, t, { fps = 18, scratches = 2, dust = 14, flicker = 0.08, hair = true, tint = null } = {}) {
    const f = Math.floor(t * fps + 1e-6), r = rng(f * 7 + 1);
    g.save();
    if (flicker) { const k = (r() - 0.5) * 2 * flicker; g.fillStyle = k > 0 ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${-k})`; g.fillRect(0, 0, W, H); }
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < scratches; i++) { if (r() < 0.4) continue; const x = (hash(i, Math.floor(f / 9)) * W + noise1(f / 6, i) * 20); g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + noise1(f, i + 3) * 8, H); g.stroke(); }
    for (let i = 0; i < dust; i++) { if (r() < 0.5) continue; g.fillStyle = r() < 0.6 ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(r() * W, r() * H, 1 + r() * 4, 0, TAU); g.fill(); }
    if (hair && r() < 0.12) { g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1.4; const x = r() * W, y = r() * H; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 40, y - 30, x + 10, y + 60, x + 70, y + 40); g.stroke(); }
    if (tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, W, H); }
    g.restore();
  }
  const weave = (t, fps = 18, amp = 2.5) => { const f = Math.floor(t * fps + 1e-6); return { x: noise1(f * 0.7, 5) * amp, y: noise1(f * 0.9, 9) * amp * 1.5 }; };
  function scanlines(g, W, H, { gap = 4, alpha = 0.12, color = '0,0,0' } = {}) { g.save(); g.fillStyle = `rgba(${color},${alpha})`; for (let y = 0; y < H; y += gap) g.fillRect(0, y, W, gap / 2); g.restore(); }
  // a soft glow behind whatever draw() paints (neon, holograms, hot metal, stars)
  function glow(g, draw, { color = '#49e8ff', blur = 24, passes = 2 } = {}) {
    g.save(); g.shadowColor = color; g.shadowBlur = blur; for (let i = 0; i < passes; i++) draw(); g.restore(); draw();
  }

  // ---- pixel art: draw small, show big, nearest-neighbour ---------------------------------------------
  // LK.pixel(g, W, H, 108, 192, px => { ...draw on px at low resolution... }, {palette}) — the low canvas is
  // cleared every call. With a palette, every pixel snaps to the nearest palette colour (optionally dithered).
  function pixel(g, W, H, lw, lh, draw, { palette = null, dither = 0, x = 0, y = 0, w = W, h = H } = {}) {
    const c = buffer('px', lw, lh), p = c.getContext('2d'); p.setTransform(1, 0, 0, 1, 0, 0); p.clearRect(0, 0, lw, lh); p.imageSmoothingEnabled = false;
    draw(p, lw, lh);
    if (palette) {
      const pal = palette.map(hx => [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)]);
      const img = p.getImageData(0, 0, lw, lh), d = img.data;
      for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) {
        const o = (j * lw + i) * 4; if (d[o + 3] < 8) continue;
        const off = dither ? (bayer(i, j) - 0.5) * dither * 64 : 0; let best = 0, bd = 1e9;
        for (let k = 0; k < pal.length; k++) { const dr = d[o] + off - pal[k][0], dg = d[o + 1] + off - pal[k][1], db = d[o + 2] + off - pal[k][2], dd = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11; if (dd < bd) { bd = dd; best = k; } }
        d[o] = pal[best][0]; d[o + 1] = pal[best][1]; d[o + 2] = pal[best][2]; d[o + 3] = 255;
      }
      p.putImageData(img, 0, 0);
    }
    g.save(); g.imageSmoothingEnabled = false; g.drawImage(c, x, y, w, h); g.restore();
  }

  // ---- a small 3D: flat-shaded faces, painter's sort, no WebGL needed --------------------------------
  // const cam = LK.camera({pos: [0, 6, 14], look: [0, 1, 0], fov: 40}, W, H);
  // const F = []; LK.box(F, [x, y, z], [w, h, d], '#c95f33'); LK.lathe(F, profile, 16, '#4f8496', [0,0,0]);
  // LK.render3d(g, F, cam, {light: [-0.4, 0.8, 0.5], ambient: 0.45, outline: '#1a1a1a'});
  const v3 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
  const rotY = (p, a, o = [0, 0, 0]) => { const c = Math.cos(a), s = Math.sin(a), x = p[0] - o[0], z = p[2] - o[2]; return [o[0] + x * c + z * s, p[1], o[2] - x * s + z * c]; };
  const rotX = (p, a, o = [0, 0, 0]) => { const c = Math.cos(a), s = Math.sin(a), y = p[1] - o[1], z = p[2] - o[2]; return [p[0], o[1] + y * c - z * s, o[2] + y * s + z * c]; };
  function camera({ pos = [0, 4, 12], look = [0, 0, 0], fov = 40, ortho = 0 }, W, H) {
    const f = v3.norm(v3.sub(look, pos)), r = v3.norm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f), k = (H / 2) / Math.tan((fov * Math.PI / 180) / 2);
    return { pos, f, r, u, W, H, k, ortho,
      project(p) { const d = v3.sub(p, pos), z = v3.dot(d, f), s = ortho ? ortho : k / Math.max(0.01, z); return { x: W / 2 + v3.dot(d, r) * s, y: H / 2 - v3.dot(d, u) * s, z }; } };
  }
  // a face; with `inside` (a point inside the solid) its corners are turned so the normal points outward,
  // which is what back-face culling and lighting need
  const face = (F, pts, color, extra = {}, inside = null) => {
    if (inside) {
      const n = v3.cross(v3.sub(pts[1], pts[0]), v3.sub(pts[2], pts[0])), c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]);
      if (v3.dot(n, v3.sub(c, inside)) < 0) pts = pts.slice().reverse();
    }
    F.push({ pts, color, ...extra }); return F;
  };
  function box(F, [x, y, z], [w, h, d], color, extra = {}) {      // x, z = centre of the base; y = bottom
    const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2], P = (i, j, k) => [X[i], Y[j], Z[k]], C = [x, y + h / 2, z];
    face(F, [P(0, 1, 0), P(1, 1, 0), P(1, 1, 1), P(0, 1, 1)], color, extra, C);  // top
    face(F, [P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], color, extra, C);  // front
    face(F, [P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0)], color, extra, C);  // back
    face(F, [P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)], color, extra, C);  // left
    face(F, [P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1)], color, extra, C);  // right
    face(F, [P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], color, extra, C);  // bottom
    return F;
  }
  // a turned shape: profile [[radius, y], ...] bottom to top, spun around the y axis in n segments
  function lathe(F, profile, n, color, [ox, oy, oz] = [0, 0, 0], extra = {}) {
    const mid = [ox, oy + profile.reduce((a, p) => a + p[1], 0) / profile.length, oz];   // on the axis, inside the solid
    for (let i = 0; i < profile.length - 1; i++) for (let s = 0; s < n; s++) {
      const a0 = s / n * TAU, a1 = (s + 1) / n * TAU, [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      const P = (r, y, a) => [ox + Math.cos(a) * r, oy + y, oz + Math.sin(a) * r];
      const pts = [P(r0, y0, a0), P(r0, y0, a1), P(r1, y1, a1), P(r1, y1, a0)].filter((p, k, A) => k === 0 || Math.hypot(p[0] - A[k - 1][0], p[1] - A[k - 1][1], p[2] - A[k - 1][2]) > 1e-9);
      if (pts.length >= 3) face(F, pts, color, extra, mid);
    }
    return F;
  }
  function render3d(g, F, cam, { light = [-0.4, 0.8, 0.5], ambient = 0.45, outline = null, lineWidth = 2, cull = true, fog = null } = {}) {
    const L = v3.norm(light), items = [];
    for (const fc of F) {
      const n = v3.norm(v3.cross(v3.sub(fc.pts[1], fc.pts[0]), v3.sub(fc.pts[2], fc.pts[0])));
      const c = fc.pts.reduce((a, p) => [a[0] + p[0] / fc.pts.length, a[1] + p[1] / fc.pts.length, a[2] + p[2] / fc.pts.length], [0, 0, 0]);
      if (cull && v3.dot(n, v3.sub(cam.pos, c)) <= 0) continue;
      const P = fc.pts.map(p => cam.project(p)); if (P.some(p => p.z <= 0.05)) continue;
      const lit = clamp(ambient + (1 - ambient) * Math.max(0, v3.dot(n, L)), 0, 1.2);
      items.push({ P, lit, depth: P.reduce((a, p) => a + p.z, 0) / P.length, fc });
    }
    items.sort((a, b) => b.depth - a.depth);
    for (const it of items) {
      g.beginPath(); it.P.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath();
      g.fillStyle = shade(it.fc.color, it.lit * (it.fc.lit ?? 1));
      if (fog) g.fillStyle = mix(g.fillStyle, fog.color, clamp((it.depth - fog.near) / (fog.far - fog.near)));
      g.fill();
      if (it.fc.outline ?? outline) { g.strokeStyle = it.fc.outline ?? outline; g.lineWidth = it.fc.lineWidth ?? lineWidth; g.lineJoin = 'round'; g.stroke(); }
      else { g.strokeStyle = g.fillStyle; g.lineWidth = 0.8; g.stroke(); }           // closes hairline seams
    }
    return items.length;
  }

  // ---- colour -----------------------------------------------------------------------------------------
  const rgb = hx => { hx = hx.replace('#', ''); if (hx.length === 3) hx = hx.split('').map(c => c + c).join(''); return [parseInt(hx.slice(0, 2), 16), parseInt(hx.slice(2, 4), 16), parseInt(hx.slice(4, 6), 16)]; };
  const hex = ([r, g, b]) => '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const shade = (hx, k) => hex(rgb(hx).map(v => v * k));                               // k < 1 darker, > 1 lighter
  const mix = (a, b, k) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => lerp(v, B[i], k))); };
  const alpha = (hx, a) => { const [r, g2, b] = rgb(hx); return `rgba(${r},${g2},${b},${a})`; };

  // ---- paint: strokes and tiles -------------------------------------------------------------------------
  // colour source for brush/mosaic: a function (x, y) -> css colour, or a canvas (an underpainting you drew
  // into LK.buffer) whose pixel at (x, y) is used. A canvas is read once per call.
  function sampler(src) {
    if (typeof src === 'function') return src;
    const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
    return (x, y) => { const i = (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) * 4; return `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`; };
  }
  // a painterly stroke field over box {x, y, w, h}: short round strokes on a jittered grid (gap px apart),
  // each coloured from colourAt at its centre and turned by angleAt (default: a slow noise flow).
  // Same seed = same strokes; to make paint boil, pass seed: LK.boil(t, 8, 3).
  function brush(g, box, colourAt, { gap = 10, len = 22, width = 7, angleAt = null, jitter = 0.8, seed = 1, alpha = 0.9, taper = 0.35, light = 0.15 } = {}) {
    const col = sampler(colourAt), r = rng(seed * 977 + 3);
    const ang = angleAt || ((x, y) => noise2(x / 260, y / 260, seed) * Math.PI);
    g.save(); g.lineCap = 'round'; g.globalAlpha = alpha;
    for (let y = box.y; y < box.y + box.h + gap; y += gap) for (let x = box.x; x < box.x + box.w + gap; x += gap) {
      const px = x + (r() - 0.5) * gap * jitter * 2, py = y + (r() - 0.5) * gap * jitter * 2;
      const a = ang(px, py) + (r() - 0.5) * 0.3, l = len * (0.7 + r() * 0.6), wd = width * (0.75 + r() * 0.5);
      const dx = Math.cos(a) * l / 2, dy = Math.sin(a) * l / 2, c = col(px, py), k = (r() - 0.5) * light;
      g.strokeStyle = c; g.lineWidth = wd; g.beginPath(); g.moveTo(px - dx, py - dy); g.lineTo(px + dx, py + dy); g.stroke();
      if (taper) { g.lineWidth = wd * (1 - taper); g.strokeStyle = k > 0 ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${-k})`; g.beginPath(); g.moveTo(px - dx * 0.6, py - dy * 0.6); g.lineTo(px + dx * 0.4, py + dy * 0.4); g.stroke(); }
    }
    g.restore();
  }
  // a stone mosaic over box: tiles of ~tile px set in rows along angleAt (andamento), grout showing between,
  // each tile coloured from colourAt at its centre with a little brightness jitter. The layout is cached
  // (same box/tile/seed = the same stones every frame), so colour can move through the stones.
  const _mos = {};
  function mosaic(g, box, colourAt, { tile = 16, grout = '#5d5850', gap = 2, angleAt = null, seed = 2, jitter = 0.12, shine = 0.1 } = {}) {
    const key = [box.x, box.y, box.w, box.h, tile, seed, !!angleAt].join(',');
    let T = _mos[key];
    if (!T) {
      T = []; const r = rng(seed * 313 + 7);
      for (let y = box.y + tile / 2; y < box.y + box.h; y += tile) for (let x = box.x + tile / 2; x < box.x + box.w; x += tile) {
        const cx = x + (r() - 0.5) * tile * 0.25, cy = y + (r() - 0.5) * tile * 0.25;
        const a = angleAt ? angleAt(cx, cy) : (r() - 0.5) * 0.25;
        const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({ u: u * (tile - gap) / 2 * (0.85 + r() * 0.3), v: v * (tile - gap) / 2 * (0.85 + r() * 0.3) }));
        T.push({ cx, cy, a, pts, b: (r() - 0.5) * 2 });
      }
      _mos[key] = T;
    }
    const col = sampler(colourAt);
    g.save(); g.fillStyle = grout; g.fillRect(box.x, box.y, box.w, box.h);
    for (const s of T) {
      const c = Math.cos(s.a), sn = Math.sin(s.a), k = s.b * jitter;
      g.beginPath(); s.pts.forEach((p, i) => { const x = s.cx + p.u * c - p.v * sn, y = s.cy + p.u * sn + p.v * c; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
      g.fillStyle = col(s.cx, s.cy); g.fill();
      if (k) { g.fillStyle = k > 0 ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${-k})`; g.fill(); }
      if (shine) { g.strokeStyle = `rgba(255,255,255,${shine})`; g.lineWidth = 1; g.stroke(); }
    }
    g.restore();
  }

  // ---- timing for explainers ------------------------------------------------------------------------------
  // spring settle 0 -> 1, dt = seconds since the move began, d = rough duration, bounce 0 (no overshoot) .. 0.5
  const spring = (dt, d = 0.5, bounce = 0) => {
    if (dt <= 0) return 0;
    const w = TAU / d, z = clamp(1 - bounce, 0.05, 1);
    if (z >= 1) return 1 - (1 + w * dt) * Math.exp(-w * dt);
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * dt) * (Math.cos(wd * dt) + (z * w / wd) * Math.sin(wd * dt));
  };
  // zoom that feels even across scales (x1 -> x1000): geometric, not linear, interpolation; k = 0..1
  const logZoom = (z0, z1, k) => z0 * Math.pow(z1 / z0, clamp(k));
  // the part of str typed by time t, starting at t0, cps characters per second (whole characters only)
  const typed = (str, t, t0 = 0, cps = 40) => { const a = Array.from(str); return a.slice(0, clamp(Math.floor((t - t0) * cps + 1e-6), 0, a.length)).join(''); };
  // a number counting from -> to between times a and b (eased out, so it lands softly), rounded to dec places
  const count = (t, a, b, from, to, dec = 0) => { const v = lerp(from, to, ease.out(prog(t, a, b))), m = Math.pow(10, dec); return Math.round(v * m) / m; };

  // ---- type -------------------------------------------------------------------------------------------
  // fit a line of text into maxW by shrinking it (captions that must stay on one line)
  function fitText(g, str, maxW, px, weight = 700, family = 'Poppins, "Segoe UI", sans-serif') {
    let s = px; g.font = `${weight} ${s}px ${family}`;
    while (s > 8 && g.measureText(str).width > maxW) { s -= 2; g.font = `${weight} ${s}px ${family}`; }
    return s;
  }
  // a rounded pill label with text (explainer tags, map cards, sticker labels)
  function pill(g, x, y, str, { px = 40, bg = '#ff6b4a', color = '#fff', padX = 0.7, padY = 0.38, weight = 600, family = 'Poppins, "Segoe UI", sans-serif', align = 'center', scale = 1 } = {}) {
    g.save(); g.font = `${weight} ${px}px ${family}`; const w = g.measureText(str).width + px * padX * 2, h = px * (1 + padY * 2);
    const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
    g.translate(x0 + w / 2, y); g.scale(scale, scale); g.fillStyle = bg; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, h / 2); g.fill();
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(str, 0, px * 0.04); g.restore();
    return { x: x0, y: y - h / 2, w, h };
  }

  // load every @font-face the page declares (look.css), so the first frame already has the right letters.
  // Call it in the loader: await document.fonts.ready; if (window.LK) await LK.loadFonts();
  const loadFonts = () => Promise.all([...document.fonts].map(f => f.load().catch(() => null)));

  window.LK = {
    loadFonts,
    TAU, clamp, lerp, prog, hash, rng, noise1, noise2, fbm, step, boil, ease, land,
    ellipsePts, linePts, resample, wobble, pathLen, partial, poly, smoothPoly, drawOn, sketchLine,
    scribble, hatch, halftone, bayer, paper, grain, vignette, filmDamage, weave, scanlines, glow, pixel, buffer,
    v3, rotX, rotY, camera, face, box, lathe, render3d, rgb, hex, shade, mix, alpha, fitText, pill,
    brush, mosaic, spring, logZoom, typed, count,
  };
})();
