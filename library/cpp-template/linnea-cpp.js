// linnea-cpp.js: plays a film written in C++ (film.cpp with linnea.hpp) on the page's canvas.
//
// Linnea compiles film.cpp and runs it once over the whole film; what every frame drew is kept in
// scene.json: lists of canvas calls ("blocks"), the block each frame draws outside its elements, and for
// every element (g.el in C++) the block and the definition it drew in each frame. This file draws them back
// with the page's real canvas, each element through KE.group (linnea2d.js), so the person can select, move,
// resize, turn, fade, hide, retime, re-type and recolour every element in Linnea, exactly as in a film
// written in JavaScript. A retimed element draws the frames of its own seconds: it moves as it did, later.
//
// This file is Linnea's and is replaced on every update. The film is film.cpp; never edit scene.json.
(function () {
  'use strict';
  const cv = document.getElementById('c'), g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const get = (url) => {
    const x = new XMLHttpRequest();
    x.open('GET', url + '?' + Math.random(), false);
    x.send();
    return x.status === 200 || (x.status === 0 && x.responseText) ? x.responseText : null;
  };
  let S = null, problem = null;
  try {
    const s = get('scene.json');
    S = s ? JSON.parse(s) : null;
    if (!S) problem = 'scene.json is missing: Linnea builds it from film.cpp (hub_live, or cpp_build)';
  } catch (e) { problem = 'scene.json cannot be read: ' + e.message; }
  // the last build, when it failed: the old frames stay, with the compiler's words on top
  let build = null;
  try { const b = get('cpp-build.json'); build = b ? JSON.parse(b) : null; } catch (e) { /* no build yet */ }
  if (build && build.ok === false) console.error('film.cpp: ' + String(build.error || 'the build failed').split('\n').slice(0, 6).join('\n'));

  const FPS = (S && S.fps) || 30, DUR = (S && S.dur) || 10;
  const blocks = (S && S.blocks) || [], defs = (S && S.defs) || [], frames = (S && S.frames) || [], ELS = (S && S.els) || {};
  const NF = frames.length;
  window.VH_SCENES = (S && S.scenes && S.scenes.length) ? S.scenes : [{ name: 'Film', t0: 0, t1: DUR }];
  window.VH_CPP = { fps: FPS, dur: DUR, frames: NF, elements: Object.keys(ELS).length, build };

  // ---- pictures and fonts, before READY ----
  const imgs = {};
  const loads = [];
  for (const src of (S && S.images) || []) {
    loads.push(new Promise((ok) => { const i = new Image(); i.onload = () => { imgs[src] = i; ok(); }; i.onerror = () => { console.error('cannot load ' + src); ok(); }; i.src = src; }));
  }
  for (const f of (S && S.fonts) || []) {
    if (typeof FontFace !== 'function') break;
    const ff = new FontFace(f.family, `url("${encodeURI(f.src)}")`, { weight: String(f.weight || '400'), style: f.style || 'normal' });
    loads.push(ff.load().then((x) => document.fonts.add(x), () => console.error('cannot load the font ' + f.src)));
  }

  // ---- each element's frames ----
  const frameOf = (t) => Math.max(0, Math.min(NF - 1, Math.floor(t * FPS + 1e-6)));
  // block and definition of an element in frame f (or null where it draws nothing)
  function at(id, f) {
    const e = ELS[id];
    if (!e) return null;
    for (const r of e.runs) if (f >= r[0] && f < r[0] + r[1]) return { block: r[2], def: r[3] };
    return null;
  }
  // the seconds an element is on screen: the C++ def's t0 / t1, else the frames it is drawn in
  function span(id, def) {
    const e = ELS[id];
    const t0 = def.t0 !== undefined ? def.t0 : e && e.first >= 0 ? e.first / FPS : 0;
    const t1 = def.t1 !== undefined ? def.t1 : e && e.last >= 0 ? (e.last + 1) / FPS : DUR;
    return [t0, t1];
  }
  // a definition for an element at frame f: its own there, else the nearest one it has
  function defNear(id, f) {
    const hit = at(id, f);
    if (hit) return defs[hit.def] || {};
    const e = ELS[id];
    if (!e || !e.runs.length) return {};
    let best = e.runs[0], d = Infinity;
    for (const r of e.runs) {
      const dd = f < r[0] ? r[0] - f : f - (r[0] + r[1] - 1);
      if (dd < d) { d = dd; best = r; }
    }
    return defs[best[3]] || {};
  }

  // ---- drawing a block ----
  function paint(v) {
    if (!v || typeof v !== 'object') return v;
    let gr = null;
    if (Array.isArray(v.lin)) gr = g.createLinearGradient(...v.lin);
    else if (Array.isArray(v.rad)) gr = g.createRadialGradient(...v.rad);
    if (!gr) return '#000';
    for (const [k, c] of v.stops || []) { try { gr.addColorStop(Math.max(0, Math.min(1, k)), c); } catch (e) { /* a colour the canvas cannot read */ } }
    return gr;
  }
  // sub: the element's own text and colour, and what the person changed them to
  function play(bi, t, sub, depth) {
    const list = blocks[bi];
    if (!list || depth > 12) return;
    for (const c of list) {
      const op = c[0];
      switch (op) {
        case '=': {
          let v = c[2];
          if (sub && sub.color !== undefined && typeof v === 'string' && v === sub.color0 && (c[1] === 'fillStyle' || c[1] === 'strokeStyle')) v = sub.color;
          try { g[c[1]] = paint(v); } catch (e) { /* a value the canvas does not take */ }
          break;
        }
        case 'el': drawEl(c[1], t, depth + 1); break;
        case 'puppet': if (window.KE) window.KE.puppet(g, c[1], t, c[2]); break;
        case 'bg':
          if (!window.LINNEA_ALPHA) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = c[1]; g.fillRect(0, 0, W, H); g.restore(); }
          break;
        case 'img': { const im = imgs[c[1]]; if (im) g.drawImage(im, ...c.slice(2)); break; }
        case 'fillText': case 'strokeText': {
          let s = c[1];
          if (sub && sub.text !== undefined && s === sub.text0) s = sub.text;
          g[op](s, ...c.slice(2));
          break;
        }
        case 'setLineDash': g.setLineDash(c[1] || []); break;
        default:
          if (typeof g[op] === 'function') g[op](...c.slice(1));
      }
    }
  }
  const drawn = new Set();   // the elements drawn in this frame
  function drawEl(id, t, depth) {
    if (drawn.has(id) && depth === 1) return;
    drawn.add(id);
    const ed = (window.KE && window.KE.getEdits && window.KE.getEdits()[id]) || {};
    // the frame whose definition this element is drawn with: its own seconds, moved when the person retimed it
    let f = frameOf(t);
    const d0 = defNear(id, f), [t0, t1] = span(id, d0);
    if (ed.t0 !== undefined) f = frameOf(t - ed.t0 + t0);
    const d = Object.assign({}, defNear(id, f));
    d.t0 = d.t0 !== undefined ? d.t0 : t0;
    d.t1 = d.t1 !== undefined ? d.t1 : t1;
    if (d.label === undefined) d.label = id;
    if (!window.KE) {
      const hit = at(id, frameOf(t));
      if (hit) play(hit.block, t, null, depth);
      return;
    }
    window.KE.group(g, id, t, d, (p, tt) => {
      const hit = at(id, frameOf(tt));
      if (!hit) return;
      const own = defs[hit.def] || {};
      const sub = {};
      if (own.text !== undefined && p.text !== undefined && p.text !== d.text) { sub.text0 = own.text; sub.text = String(p.text); }
      if (own.color !== undefined && p.color !== undefined && p.color !== d.color) { sub.color0 = own.color; sub.color = p.color; }
      play(hit.block, tt, sub.text !== undefined || sub.color !== undefined ? sub : null, depth);
    });
  }

  function warn() {
    let msg = problem;
    if (!msg && build && build.ok === false) {
      const lines = String(build.error || 'the build failed').split('\n');
      msg = build.untrusted ? lines[0] : (build.stage === 'run' ? 'film.cpp stopped while drawing: ' : 'film.cpp did not build: ') + (lines.find((l) => /error/i.test(l)) || lines[0]);
    }
    if (!msg) return;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    const px = Math.max(14, Math.round(W / 48));
    g.font = `600 ${px}px "Segoe UI", system-ui, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top';
    const words = String(msg).slice(0, 400).split(' '), lines = [];
    let cur = '';
    for (const w of words) { const n = cur ? cur + ' ' + w : w; if (g.measureText(n).width > W - px * 3 && cur) { lines.push(cur); cur = w; } else cur = n; }
    if (cur) lines.push(cur);
    g.fillStyle = 'rgba(160, 20, 30, 0.92)'; g.fillRect(0, 0, W, px * (lines.length * 1.3 + 1.4));
    g.fillStyle = '#fff';
    lines.forEach((l, i) => g.fillText(l, px * 1.5, px * (0.7 + i * 1.3)));
    g.restore();
  }

  window.renderOut = function (t) {
    t = Math.max(0, Math.min(DUR, +t || 0));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    drawn.clear();
    if (NF) {
      const f = frameOf(t);
      g.save();
      play(frames[f], t, null, 0);
      g.restore();
      // elements the person moved into seconds where the code does not call them: drawn on top
      const eds = (window.KE && window.KE.getEdits && window.KE.getEdits()) || {};
      for (const id of Object.keys(eds)) {
        if (!ELS[id] || drawn.has(id) || eds[id].t0 === undefined) continue;
        g.save(); drawEl(id, t, 1); g.restore();
      }
    }
    warn();
  };

  Promise.all(loads).then(() => document.fonts.ready).then(() => {
    window.renderOut(0);
    window.READY = true;
  });
})();
