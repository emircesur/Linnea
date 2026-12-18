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
  const get = (url) => {
    const x = new XMLHttpRequest();
    x.open('GET', url + '?' + Math.random(), false);
    x.send();
    return x.status === 200 || (x.status === 0 && x.responseText) ? x.responseText : null;
  };
  let S = null, problem = null;
  // a render reads the scene it started with (a copy Linnea made), so a build during it changes no frame
  const pinned = new URLSearchParams(location.search).get('scene');
  const pinnedOk = !!pinned && /^\.videohub\/cpp\/render-[0-9]+-[0-9a-f]+\.json$/.test(pinned);
  try {
    const s = get(pinnedOk ? pinned : 'scene.json');
    S = s ? JSON.parse(s) : null;
    if (!S) problem = 'scene.json is missing: Linnea builds it from film.cpp (hub_live, or cpp_build)';
  } catch (e) { problem = 'scene.json cannot be read: ' + e.message; }
  // the last build, when it failed: the old frames stay, with the compiler's words on top
  // (not in a render: it draws the scene it was given, which built fine, whatever a later build says)
  let build = null;
  if (!pinnedOk) {
    try { const b = get('cpp-build.json'); build = b ? JSON.parse(b) : null; } catch (e) { /* no build yet */ }
  }
  if (build && build.ok === false) console.error('film.cpp: ' + String(build.error || 'the build failed').split('\n').slice(0, 6).join('\n'));

  // the canvas takes the size film.cpp was built at (the film's size can change after the page was written)
  if (S && S.w > 0 && S.h > 0 && (cv.width !== S.w || cv.height !== S.h)) { cv.width = S.w; cv.height = S.h; }
  const W = cv.width, H = cv.height;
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

  // ---- footage (g.drawVideo) ----
  // A file has a <video> of its own for each time one frame draws it (an element and its retimed copy show two
  // seconds of it). Out of a render and a paused preview each is seeked to exactly its picture, and the frame is
  // drawn again once they are there (renderOut returns a promise Linnea waits for); while the preview plays,
  // the video plays along and is only pulled back when it drifts. Its sound is never used.
  const VIDS = {};
  function vidEl(src, n) {
    const list = VIDS[src] || (VIDS[src] = []);
    if (!list[n]) {
      const v = document.createElement('video');
      v.muted = true; v.preload = 'auto'; v.playsInline = true;
      v._ready = new Promise((ok) => {
        let done = false;
        const fin = () => { if (!done) { done = true; ok(); } };
        v.addEventListener('loadeddata', fin);
        v.addEventListener('error', () => { console.error('cannot load ' + src + ' (a video this browser can play: H.264 .mp4 or .webm)'); fin(); });
        setTimeout(fin, 15000);
      });
      v.src = src;
      list[n] = v;
    }
    return list[n];
  }
  for (const src of (S && S.videos) || []) loads.push(vidEl(src, 0)._ready);
  let vidUse = {}, vidNeed = [];
  // the second of the file a frame wants: before its start the first picture, past its end the last (or again)
  function vidTime(v, at, loop) {
    const d = v.duration;
    let w = +at || 0;
    if (isFinite(d) && d > 0) {
      if (loop && w >= d) w %= d;
      w = Math.max(0, Math.min(d - 0.001, w));
    } else w = Math.max(0, w);
    return w;
  }
  function drawVid(c) {
    const src = c[1], x = c[3], y = c[4], w = c[5], h = c[6], fit = c[7] || 'cover';
    const n = vidUse[src] || 0;
    vidUse[src] = n + 1;
    const v = vidEl(src, n);
    if (v.readyState >= 1) {
      const want = vidTime(v, c[2], !!c[8]);
      if (window.VH2D_PLAYING) {
        if (v.paused) { v.currentTime = want; v.play().catch(() => {}); } else if (Math.abs(v.currentTime - want) > 0.25) v.currentTime = want;
      } else {
        if (!v.paused) v.pause();
        if (v.seeking || Math.abs(v.currentTime - want) > 0.002) vidNeed.push([v, want]);
      }
    } else vidNeed.push([v, null]);
    const fresh = v.readyState >= 2 && v.videoWidth > 0 && !v.seeking;
    const pic = fresh ? v : v._last;
    if (!pic) return;
    const sw = fresh ? v.videoWidth : pic.width, sh = fresh ? v.videoHeight : pic.height;
    if (!(sw > 0 && sh > 0 && w > 0 && h > 0)) return;
    if (fit === 'fill') g.drawImage(pic, x, y, w, h);
    else if (fit === 'contain') {
      const k = Math.min(w / sw, h / sh);
      g.drawImage(pic, x + (w - sw * k) / 2, y + (h - sh * k) / 2, sw * k, sh * k);
    } else {
      const k = Math.max(w / sw, h / sh), cw = w / k, ch = h / k;
      g.drawImage(pic, (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h);
    }
    // the last picture shown, for while the next one is looked for (no flicker when scrubbing)
    if (fresh && !window.VH2D_PLAYING) {
      try {
        const k = v._last || (v._last = document.createElement('canvas'));
        if (k.width !== sw || k.height !== sh) { k.width = sw; k.height = sh; }
        k.getContext('2d').drawImage(v, 0, 0);
      } catch (e) { /* a file from elsewhere */ }
    }
  }
  function seekTo(v, want) {
    return v._ready.then(() => new Promise((ok) => {
      if (want === null || v.readyState < 1 || (!v.seeking && Math.abs(v.currentTime - want) <= 0.002)) return ok();
      let done = false;
      const fin = () => { if (!done) { done = true; v.removeEventListener('seeked', fin); ok(); } };
      v.addEventListener('seeked', fin);
      setTimeout(fin, 5000);
      if (!v.seeking || Math.abs(v.currentTime - want) > 0.002) v.currentTime = want;
    }));
  }

  // ---- each element's frames ----
  // a frame's own second, sent rounded (1/30 as 0.033333), is still that frame
  const frameOf = (t) => Math.max(0, Math.min(NF - 1, Math.floor(t * FPS + 1e-3)));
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
  // the font size in px of the canvas's font now ("800 96px Inter" -> 96)
  const fontPx = () => { const m = /(\d+(?:\.\d+)?)px/.exec(g.font); return m ? +m[1] : 16; };
  // a text the person re-typed: where the code drew the old text (one line, or the lines of g.text), the new
  // one, its lines centred where the old ones were
  function retyped(op, c, sub, list, i) {
    const old = sub.lines0, now = sub.lines;
    const s = c[1], x = c[2], y = c[3], rest = c.slice(4);
    if (old.length === 1) {
      // the text as the code drew it, or inside a longer one the code made from it ("Score: " + p.text)
      if (s !== sub.text0) {
        const at = sub.text0 === '' || typeof s !== 'string' ? -1 : s.indexOf(sub.text0);
        if (at < 0 || now.length !== 1) return false;
        g[op](s.slice(0, at) + now[0] + s.slice(at + sub.text0.length), x, y, ...rest);
        return true;
      }
      if (now.length === 1) { g[op](now[0], x, y, ...rest); return true; }
    } else {
      // the old text's lines come one after another: the first one draws the new text, the others are left
      // out ("A\nA" too); a line out of turn is drawn as it is. Filled and stroked lines each keep their own
      // place (a text stroked and filled line by line).
      const k = sub.k[op] || 0;
      if (s !== old[k]) return false;
      sub.k[op] = (k + 1) % old.length;
      if (k > 0) return true;
    }
    let lh = fontPx() * 1.15;
    if (old.length > 1) {
      for (let j = i + 1; j < list.length; j++) {
        const d = list[j];
        if (d[0] === op && d[1] === old[1]) { lh = d[3] - y; break; }
      }
    }
    const mid = y + (old.length - 1) / 2 * lh;
    now.forEach((l, j) => g[op](l, x, mid + (j - (now.length - 1) / 2) * lh, ...rest));
    return true;
  }
  // sub: the element's own text and colour, and what the person changed them to
  // k: the opacity the person gave the element and every element around it, for an alpha the code set outright
  // (see '=' below)
  function play(bi, t, sub, depth, k) {
    const list = blocks[bi];
    if (!list || depth > 12) return;
    // globalAlpha inside an element is kept as a share of the alpha it started with ("ga"), so the opacity the
    // person gave it (KE) multiplies it
    const base = g.globalAlpha;
    if (sub && sub.text !== undefined) sub.k = {};
    for (let i = 0; i < list.length; i++) {
      const c = list[i], op = c[0];
      switch (op) {
        case 'ga': g.globalAlpha = Math.max(0, Math.min(1, base * c[1])); break;
        case '=': {
          let v = c[2];
          if (sub && sub.color !== undefined && typeof v === 'string' && v === sub.color0 && (c[1] === 'fillStyle' || c[1] === 'strokeStyle')) v = sub.color;
          // an alpha set outright inside an element (it started at alpha 0, so no share could be kept): still
          // under the person's opacity
          if (c[1] === 'globalAlpha' && k !== undefined && typeof v === 'number') v = Math.max(0, Math.min(1, v * k));
          try { g[c[1]] = paint(v); } catch (e) { /* a value the canvas does not take */ }
          break;
        }
        case 'el': drawEl(c[1], t, depth + 1, k); break;
        case 'puppet': if (window.KE) window.KE.puppet(g, c[1], t, c[2]); break;
        case 'bg':
          if (!window.LINNEA_ALPHA) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = c[1]; g.fillRect(0, 0, W, H); g.restore(); }
          break;
        case 'img': { const im = imgs[c[1]]; if (im) g.drawImage(im, ...c.slice(2)); break; }
        case 'vid': drawVid(c); break;
        case 'fillText': case 'strokeText':
          if (!(sub && sub.text !== undefined && retyped(op, c, sub, list, i))) g[op](...c.slice(1));
          break;
        case 'setLineDash': g.setLineDash(c[1] || []); break;
        default:
          if (typeof g[op] === 'function') g[op](...c.slice(1));
      }
    }
  }
  const drawn = new Set();   // the elements drawn in this frame
  // k: the opacity of the elements around this one (an element inside another)
  function drawEl(id, t, depth, k) {
    const outer = k !== undefined ? k : 1;
    if (drawn.has(id) && depth === 1) return;
    drawn.add(id);
    const all = (window.KE && window.KE.getEdits && window.KE.getEdits()) || {}, ed = all[id] || {};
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
      if (hit) play(hit.block, t, null, depth, k);
      return;
    }
    // the person lengthened its time (or moved it out of the seconds it was drawn in): it holds the first or
    // last picture the code drew of it
    const e = ELS[id];
    const held = Object.keys(all).some((k) => (k === id || k.startsWith(id + '~')) && (all[k].t0 !== undefined || all[k].t1 !== undefined));
    // the element and the copies the person pasted (id~n), as KE.group draws them, each knowing which it is: an
    // edit is the person's own (text, colour) even when it happens to be what the code drew at another second
    // (KE.v reads the edits the frame uses: the person's own with the language's texts laid over them)
    const v = (k, prop) => (typeof window.KE.v === 'function' ? window.KE.v(k, prop, undefined) : (all[k] || {})[prop]);
    // as the edits apply at this second: a text key from its second on, a counting number (num / prog, set or
    // keyed) always; a colour is set, not keyed
    const has = (k, prop) => {
      if (v(k, prop) !== undefined) return true;
      if (prop !== 'text') return false;
      if (v(k, 'num') !== undefined || v(k, 'prog') !== undefined) return true;
      return (v(k, 'keys') || []).some((y) => y && (y.num !== undefined || y.prog !== undefined || (y.text !== undefined && y.t <= t)));
    };
    const one = (key, def, base) => window.KE.one(g, key, t, def, (p, tt) => {
      let fr = frameOf(tt);
      if (held && e && e.first >= 0 && !at(id, fr)) {
        if (fr > e.last) fr = e.last;
        else if (fr < e.first) fr = e.first;
      }
      const hit = at(id, fr);
      if (!hit) return;
      const own = defs[hit.def] || {};
      const sub = {};
      if (own.text !== undefined && p.text !== undefined && has(key, 'text') && String(p.text) !== String(own.text)) {
        sub.text0 = own.text; sub.text = String(p.text);
        sub.lines0 = String(own.text).split('\n'); sub.lines = sub.text.split('\n');
      }
      if (own.color !== undefined && p.color !== undefined && has(key, 'color') && p.color !== own.color) { sub.color0 = own.color; sub.color = p.color; }
      play(hit.block, tt, sub.text !== undefined || sub.color !== undefined ? sub : null, depth, outer * (p.opacity !== undefined ? +p.opacity : 1));
    }, base);
    if (typeof window.KE.one !== 'function') return;
    one(id, d);
    for (const c of (ed.clones || [])) one(id + '~' + c, Object.assign({}, d, { label: (d.label || id) + ' ' + c }), id);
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

  function frame(t) {
    vidUse = {}; vidNeed = [];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    drawn.clear();
    if (NF) {
      const f = frameOf(t);
      g.save();
      play(frames[f], t, null, 0);
      g.restore();
      // elements the person retimed into seconds where the code does not call them: drawn on top. A copy the
      // person pasted (id~n) is drawn with its element, which draws its copies.
      const eds = (window.KE && window.KE.getEdits && window.KE.getEdits()) || {};
      for (const key of Object.keys(eds)) {
        const id = key.split('~')[0];
        if (!ELS[id] || drawn.has(id) || (eds[key].t0 === undefined && eds[key].t1 === undefined)) continue;
        g.save(); drawEl(id, t, 1); g.restore();
      }
    }
    warn();
  }
  let asked = 0;   // the newest frame asked for: one that comes back late from its footage does not paint over it
  window.renderOut = function (t) {
    t = Math.max(0, Math.min(DUR, +t || 0));
    const me = ++asked;
    frame(t);
    if (!vidNeed.length) return undefined;
    return (async () => {
      for (let round = 0; round < 3 && vidNeed.length; round++) {
        await Promise.all(vidNeed.map(([v, want]) => seekTo(v, want)));
        if (me !== asked) return;
        frame(t);
      }
    })();
  };

  Promise.all(loads).then(() => document.fonts.ready).then(() => window.renderOut(0)).then(() => {
    window.READY = true;
  });
})();
