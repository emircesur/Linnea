// linnea2d.js: draws the layers you edit in Linnea (tweaks.json items2d) over the page, after renderOut(t).
// The same picture in the live preview and in renders. Linnea edits them live through window.VH2D.set(items).
//
// A layer: {id, kind, t0, t1, x, y, w, h, rot, scale, opacity, fade, anim, parent, keys: [{t, x, y, w, h, rot,
// scale, opacity, ease}], ...kind fields}. Keys animate any of those properties between their times (a rig:
// a child with `parent` moves and turns with it). Kinds: text, image, rect, counter, marker, arrow, phone,
// lower (lower third), progress, ellipse, puppet, video ({src, in, speed, loop, fit}), group (moves, turns,
// scales and fades the layers whose parent it is; hiding it or its time range hides them too), camera (the box of the
// frame the film shows, keyed: pans, zooms and turns everything; shake, shakeSpeed, bg).
// Keys can also animate style numbers (size, blur, shadowBlur, shadowX, shadowY, strokeWidth, borderWidth,
// radius, spacing, value, gradAngle, lineHeight) and colours (color, bg, bg2, stroke, shadow, border, accent,
// subColor). A key's ease (linear|in|out|inOut|back|sine|expo|elastic|bounce|hold) or its own `bez: [x1, y1,
// x2, y2]` shapes the way into it.
// Look: anim (the way in) and animOut (the way out): none|fade|slide-up|slide-down|slide-left|slide-right|pop|
// zoom|spin|blur|wipe, over `fade` seconds; blend (a canvas composite mode), shadow (colour) with shadowBlur,
// shadowX, shadowY; blur (px); fx / fy (mirror); border + borderWidth; bg2 + gradAngle (a gradient fill).
// Text: font, size, weight, italic, align, spacing (px), lineHeight, upper, stroke, strokeWidth, typing
// ('chars' | 'words', revealed over `reveal` s), split {by: char|word|line, anim, dur, stagger, start, order, out}. Image: fit (fill|cover|contain), radius. Puppet: speed,
// pkeys [{t, p: {param: value}, ease}] animate its numeric params over the film's time. Image and video: grade
// {exposure, contrast, saturation, temp, tint, hue, lift / gamma / gain {x, y, l}, lut (.cube), lutMix}, and a
// chroma key: key {color ('#00ff00'), similarity (0..1), smooth (0..1), spill (0..1), off} takes that colour out.
// Any layer: mask {shape: rect|ellipse, x, y, w, h (0..1 of the layer's box), radius (px), feather (px), invert, off}
// shows only the part of the layer inside the shape (or outside it, inverted), with a soft edge when feathered.
(function () {
  'use strict';
  let items = [];
  let edits = {};       // what the frame uses: the user's edits with the language's texts laid over them
  let userEdits = {};   // the user's own edits (tweaks.json `edits`)
  // Languages: tweaks.json `langs` {de: {name, texts: {elementId: text}, audio}}. ?lang=de in the page's
  // address (renders) or KE.setLang (the app) picks one; the film's own code can read window.VH_LANG.
  let langs = {};
  let lang = '';
  try { lang = new URLSearchParams(location.search).get('lang') || ''; } catch (e) { /* file:// without a query */ }
  // The film's own language is its page's <html lang>. The page takes the language being shown (and its
  // direction), so canvas text gets that language's letter shapes (Chinese and Japanese differ) and Arabic or
  // Hebrew text reads right to left. Translated texts carry textLang, so code that reads numbers back out of a
  // text (the motion kit's counter) knows which separators it was written with.
  const FILM_LANG = (document.documentElement.getAttribute('lang') || '').trim() || 'en';
  const RTL_LANGS = ['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'ks', 'ps', 'sd', 'ug', 'ur', 'yi'];
  const isRtl = code => RTL_LANGS.includes(String(code).split('-')[0].toLowerCase());
  // textAlign start / end as left / right for this context: start is the right side in a right-to-left page
  function sideOf(g) {
    const a = g.textAlign;
    if (a !== 'start' && a !== 'end') return a;
    const d = g.direction;
    const rtl = d === 'rtl' || (d !== 'ltr' && !!(g.canvas && g.canvas.isConnected) && document.documentElement.dir === 'rtl');
    return (a === 'start') !== rtl ? 'left' : 'right';
  }
  function relang() {
    edits = Object.assign({}, userEdits);
    const tr = (lang && langs[lang] && langs[lang].texts) || {};
    for (const id of Object.keys(tr)) {
      if (typeof tr[id] === 'string' && tr[id] !== '') edits[id] = Object.assign({}, userEdits[id] || {}, { text: tr[id], textLang: lang });
    }
    window.VH_LANG = lang || null;
    window.VH_FILM_LANG = FILM_LANG;
    const code = lang || FILM_LANG, root = document.documentElement;
    root.lang = code;
    root.dir = isRtl(code) ? 'rtl' : 'ltr';
  }
  let kinds = {};   // puppet name -> 'ppet' | 'rppet' (tweaks.json puppets, kept by puppet_link)
  let MOUTH = null; // {fps, v: [0..1]}: how open a talking puppet's mouth is (audio/mouth.json, from hub_lipsync)
  const imgs = {};
  let filmReady = window.READY === true, own = false;
  try {
    const x = new XMLHttpRequest();
    x.open('GET', 'tweaks.json?' + Math.random(), false);
    x.send();
    if (x.status === 200 || (x.status === 0 && x.responseText)) { const tw = JSON.parse(x.responseText); items = tw.items2d || []; userEdits = tw.edits || {}; kinds = tw.puppets || {}; langs = tw.langs || {};
      // asked for only when hub_lipsync made it: a missing file would show up as an error in every check
      if (tw.mouth) {
        const m = new XMLHttpRequest();
        m.open('GET', tw.mouth + '?' + Math.random(), false);
        m.send();
        if (m.status === 200 || (m.status === 0 && m.responseText)) MOUTH = JSON.parse(m.responseText);
      }
    }
  } catch (e) { /* no tweaks yet */ }
  relang();
  const load = list => Promise.all(list.filter(i => i.src && i.kind !== 'video' && !imgs[i.src]).map(i => new Promise(ok => {
    const im = new Image(); im.onload = () => { imgs[i.src] = im; ok(); }; im.onerror = () => ok(); im.src = i.src;
  })));
  let pend = 0;   // puppet pictures still loading
  Object.defineProperty(window, 'READY', { configurable: true, get: () => filmReady && own && pend === 0, set: v => { filmReady = !!v; } });
  load(items).then(() => { own = true; });

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const EASE = {
    linear: k => k,
    out: k => 1 - Math.pow(1 - k, 3),
    in: k => k * k * k,
    inOut: k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
    back: k => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
    sine: k => -(Math.cos(Math.PI * k) - 1) / 2,
    expo: k => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k)),
    elastic: k => (k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -10 * k) * Math.sin((k * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
    bounce: k => { const n = 7.5625, d = 2.75; if (k < 1 / d) return n * k * k; if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75; if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375; return n * (k -= 2.625 / d) * k + 0.984375; },
    hold: k => (k >= 1 ? 1 : 0),
  };
  // a custom curve: cubic Bezier (x1, y1, x2, y2), as CSS cubic-bezier()
  const BEZ = {};
  function bezier(b) {
    const key = b.join(','); if (BEZ[key]) return BEZ[key];
    const [x1, y1, x2, y2] = b, A = (a, c) => 1 - 3 * c + 3 * a, B = (a, c) => 3 * c - 6 * a, C = a => 3 * a;
    const X = u => ((A(x1, x2) * u + B(x1, x2)) * u + C(x1)) * u, Y = u => ((A(y1, y2) * u + B(y1, y2)) * u + C(y1)) * u, D = u => (3 * A(x1, x2) * u + 2 * B(x1, x2)) * u + C(x1);
    return (BEZ[key] = x => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let u = x;
      for (let i = 0; i < 8; i++) { const e = X(u) - x; if (Math.abs(e) < 1e-6) break; const d = D(u); if (Math.abs(d) < 1e-6) break; u -= e / d; }
      if (!(u >= 0 && u <= 1) || Math.abs(X(u) - x) > 1e-4) { let lo = 0, hi = 1; u = x; for (let i = 0; i < 40; i++) { const v = X(u); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = u; else hi = u; u = (lo + hi) / 2; } }
      return Y(u);
    });
  }
  // the curve into key b (its ease, or its own Bezier `bez`)
  const curve = b => (Array.isArray(b.bez) && b.bez.length === 4 ? bezier(b.bez) : EASE[b.ease || 'inOut'] || EASE.inOut);
  // one value of a key may have its own curve: easeP: {rot: {ease: 'hold'}, dx: {bez: [...]}}
  const curveP = (b, p) => (b.easeP && b.easeP[p] ? curve(b.easeP[p]) : curve(b));
  // a curved path. A key with `curve: [x, y]` bends the way into it: the position follows a quadratic
  // curve from the key before, through that control point (in the same units as the two values), timed by the ease
  // of the first value. Only between keys that have both values.
  function curveMotionPath(keys, px, py, t, out) {
    const ks = keys.filter(k => k[px] !== undefined && k[py] !== undefined);
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i], b = ks[i + 1];
      if (t > a.t && t < b.t && Array.isArray(b.curve) && b.curve.length === 2) {
        const u = curveP(b, px)((t - a.t) / Math.max(1e-6, b.t - a.t)), v = 1 - u;
        out[px] = v * v * a[px] + 2 * v * u * b.curve[0] + u * u * b[px];
        out[py] = v * v * a[py] + 2 * v * u * b.curve[1] + u * u * b[py];
        return;
      }
    }
  }
  // colours between keys: #rgb, #rrggbb, #rrggbbaa, rgb(), rgba(); anything else changes at the key
  function rgba(c) {
    if (typeof c !== 'string') return null;
    c = c.trim();
    if (c[0] === '#') {
      let h = c.slice(1); if (h.length === 3 || h.length === 4) h = h.split('').map(x => x + x).join('');
      const n = parseInt(h, 16); if (isNaN(n)) return null;
      if (h.length === 6) return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
      if (h.length === 8) return [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, (n & 255) / 255];
      return null;
    }
    const m = c.match(/^rgba?\(([^)]+)\)$/i);
    if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat); return p.length >= 3 ? [p[0], p[1], p[2], p[3] ?? 1] : null; }
    return null;
  }
  function mixColor(a, b, k) {
    const A = rgba(a), B = rgba(b);
    if (!A || !B) return k < 1 ? a : b;
    const v = i => A[i] + (B[i] - A[i]) * k;
    return `rgba(${Math.round(v(0))},${Math.round(v(1))},${Math.round(v(2))},${Math.round(v(3) * 1000) / 1000})`;
  }
  // style values keys can animate besides the place: numbers and colours
  const STYLE_NUM = ['size', 'blur', 'shadowBlur', 'shadowX', 'shadowY', 'strokeWidth', 'borderWidth', 'radius', 'spacing', 'value', 'gradAngle', 'lineHeight'];
  const COLORS = ['color', 'bg', 'bg2', 'stroke', 'shadow', 'border', 'accent', 'subColor'];
  function keyed(ks, p, t, color) {
    const kk = ks.filter(k => k[p] !== undefined);
    if (!kk.length) return undefined;
    if (t <= kk[0].t) return kk[0][p];
    if (t >= kk[kk.length - 1].t) return kk[kk.length - 1][p];
    for (let i = 0; i < kk.length - 1; i++) {
      const a = kk[i], b = kk[i + 1];
      if (t >= a.t && t <= b.t) {
        const k = curveP(b, p)((t - a.t) / Math.max(1e-6, b.t - a.t));
        return color ? mixColor(a[p], b[p], k) : typeof a[p] === 'number' && typeof b[p] === 'number' ? a[p] + (b[p] - a[p]) * k : (k < 1 ? a[p] : b[p]);
      }
    }
  }
  /** The layer with its keyed style values at t (the layer itself when nothing of its look is keyed). */
  function styled(it, t) {
    if (!it.keys || !it.keys.length) return it;
    const ks = it.keys.slice().sort((a, b) => a.t - b.t);
    let out = null;
    for (const p of STYLE_NUM) { const v = keyed(ks, p, t, false); if (v !== undefined) (out = out || Object.assign({}, it))[p] = v; }
    for (const p of COLORS) { const v = keyed(ks, p, t, true); if (v !== undefined) (out = out || Object.assign({}, it))[p] = v; }
    return out || it;
  }
  window.VH2D_styled = styled;
  /** Whether a layer is shown at t: its own time, and every group it sits in (hidden or out of time hides it). */
  function shown(it, t, depth = 0) {
    if (t < it.t0 || t >= it.t1 || it.hidden) return false;
    if (it.parent && depth < 8) { const par = items.find(p => p.id === it.parent); if (par && par.kind === 'group') return shown(par, t, depth + 1); }
    return true;
  }
  const PROPS = ['x', 'y', 'w', 'h', 'rot', 'scale', 'opacity'];
  // a point k (0..1) of the way along a polyline [[x, y], ...], by length, and the heading there
  function alongPath(P, k) {
    const L = [];
    let tot = 0;
    for (let i = 1; i < P.length; i++) { const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); L.push(d); tot += d; }
    let want = k * tot, i = 0;
    while (i < L.length - 1 && want > L[i]) { want -= L[i]; i++; }
    const a = P[i], b = P[i + 1], f = L[i] > 0 ? clamp(want / L[i], 0, 1) : 0;
    return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }
  // The layer's state at t: base values, then its keyframes, then its parent's motion.
  function state(it, t, depth = 0) {
    const s = { x: it.x || 0, y: it.y || 0, w: it.w || 200, h: it.h || 100, rot: it.rot || 0, scale: it.scale ?? 1, opacity: it.opacity ?? 1 };
    const keys = (it.keys || []).slice().sort((a, b) => a.t - b.t);
    for (const p of PROPS) {
      const ks = keys.filter(k => k[p] !== undefined);
      if (!ks.length) continue;
      if (t <= ks[0].t) { s[p] = ks[0][p]; continue; }
      if (t >= ks[ks.length - 1].t) { s[p] = ks[ks.length - 1][p]; continue; }
      for (let i = 0; i < ks.length - 1; i++) {
        const a = ks[i], b = ks[i + 1];
        if (t >= a.t && t <= b.t) {
          const k = curveP(b, p)((t - a.t) / Math.max(1e-6, b.t - a.t));
          s[p] = a[p] + (b[p] - a[p]) * k;
          break;
        }
      }
    }
    curveMotionPath(keys, 'x', 'y', t, s);
    // a motion path: the layer's centre travels along it from t0 to t1
    if (Array.isArray(it.path) && it.path.length >= 2) {
      const span = Math.max(0.01, (it.t1 ?? t) - (it.t0 ?? 0));
      const pt = alongPath(it.path, (EASE[it.pathEase || 'inOut'] || EASE.inOut)(clamp((t - (it.t0 || 0)) / span, 0, 1)));
      s.x = pt.x - s.w / 2; s.y = pt.y - s.h / 2;
      if (it.pathTurn) s.rot += pt.a * 180 / Math.PI;
    }
    if (it.parent && depth < 8) {
      const par = items.find(p => p.id === it.parent);
      if (par) {
        const now = state(par, t, depth + 1), base = { x: par.x || 0, y: par.y || 0, rot: par.rot || 0 };
        const pcx = now.x + now.w / 2, pcy = now.y + now.h / 2, bcx = base.x + (par.w || 200) / 2, bcy = base.y + (par.h || 100) / 2;
        const dr = (now.rot - base.rot) * Math.PI / 180;
        // a group also scales and fades what is in it
        const grp = par.kind === 'group', ds = grp ? now.scale / (par.scale ?? 1) : 1;
        if (grp) { s.scale *= ds; s.opacity *= now.opacity; }
        const ox = (s.x + s.w / 2 - bcx) * ds, oy = (s.y + s.h / 2 - bcy) * ds;
        const rx = ox * Math.cos(dr) - oy * Math.sin(dr), ry = ox * Math.sin(dr) + oy * Math.cos(dr);
        s.x = pcx + rx - s.w / 2; s.y = pcy + ry - s.h / 2; s.rot += now.rot - base.rot;
      }
    }
    return s;
  }
  window.VH2D_state = state;

  const target = () => [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const FONT = '"Segoe UI", system-ui, sans-serif';
  // typing: 'chars' or 'words' reveal the text over `reveal` seconds (life 0..1)
  function typed(str, mode, life) {
    if (!mode || life >= 1) return str;
    if (mode === 'words') { const p = str.split(/(\s+)/); let n = Math.floor(p.length * life), o = ''; for (let i = 0; i < n; i++) o += p[i]; return o; }
    return str.slice(0, Math.floor(str.length * life));
  }
  // ---- text animated part by part: it.split = {by: 'char' | 'word' | 'line', anim: rise | drop | pop | fade | blur |
  // slide | spin | wave, dur (s per part), stagger (s between parts), start (s into the layer), order: forward |
  // reverse | center | random, out (the parts leave the same way at the end)}. Each part plays `anim` in its turn.
  const SPLIT_ANIMS = ['rise', 'drop', 'pop', 'fade', 'blur', 'slide', 'spin', 'wave'];
  window.VH2D_splitAnims = SPLIT_ANIMS;
  function splitText(g, it, w, h, lt) {
    const sp = it.split, by = sp.by;
    if (!['char', 'word', 'line'].includes(by)) return false;
    const size = it.size || 72;
    g.font = `${it.italic ? 'italic ' : ''}${it.weight || 800} ${size}px ${it.font || FONT}`;
    g.textBaseline = 'middle'; g.textAlign = 'left';
    if (it.spacing) try { g.letterSpacing = it.spacing + 'px'; } catch (e) { /* an older browser */ }
    const align = it.align || 'center';
    const anchor = align === 'left' ? (it.pad ?? size * 0.3) : align === 'right' ? w - (it.pad ?? size * 0.3) : w / 2;
    let all = String(it.text ?? '');
    if (it.upper) all = all.toLocaleUpperCase();
    const lines = all.split('\n'), lh = size * (it.lineHeight || 1.15);
    // the parts, each with where it sits: [text, x, y, width]
    const parts = [];
    lines.forEach((ln, li) => {
      const ty = h / 2 + (li - (lines.length - 1) / 2) * lh;
      const lw = g.measureText(ln).width;
      const x0 = align === 'left' ? anchor : align === 'right' ? anchor - lw : anchor - lw / 2;
      const pieces = by === 'line' ? [ln] : by === 'word' ? ln.split(/(\s+)/) : Array.from(ln);
      let before = '';
      for (const pc of pieces) {
        if (pc && !/^\s+$/.test(pc)) parts.push([pc, x0 + g.measureText(before).width, ty, g.measureText(pc).width]);
        before += pc;
      }
    });
    const n = parts.length;
    if (!n) return true;
    const dur = Math.max(0.01, sp.dur ?? 0.5), stagger = Math.max(0, sp.stagger ?? (by === 'char' ? 0.03 : by === 'word' ? 0.08 : 0.2)), start = sp.start || 0;
    const order = sp.order || 'forward';
    let turn = parts.map((_, i) => i);
    if (order === 'reverse') turn = turn.map(i => n - 1 - i);
    else if (order === 'center') turn = turn.map(i => Math.round(Math.abs(i - (n - 1) / 2)));
    else if (order === 'random') { const r = turn.map(i => [rand(i + 1 + n * 0.37), i]).sort((a, b) => a[0] - b[0]); r.forEach(([, i], k) => { turn[i] = k; }); }
    const anim = SPLIT_ANIMS.includes(sp.anim) ? sp.anim : 'rise';
    const len = it.t1 - it.t0, last = Math.max(...turn);
    const outAt = len - dur - last * stagger;
    const fill = color => { g.fillStyle = color || it.color || '#fff'; };
    parts.forEach(([pc, px, py, pw], i) => {
      let k = clamp((lt - start - turn[i] * stagger) / dur, 0, 1);
      if (sp.out) k = Math.min(k, 1 - clamp((lt - outAt - turn[i] * stagger) / dur, 0, 1));
      if (k <= 0) return;
      const e = 1 - Math.pow(1 - k, 3);
      g.save();
      g.globalAlpha *= anim === 'pop' || anim === 'spin' ? Math.min(1, k * 2) : e;
      g.translate(px + pw / 2, py);
      if (anim === 'rise') g.translate(0, (1 - e) * size * 0.6);
      else if (anim === 'drop') g.translate(0, -(1 - e) * size * 0.6);
      else if (anim === 'slide') g.translate((1 - e) * size * 0.8, 0);
      else if (anim === 'pop') { const b = EASE.back(k); g.scale(0.2 + 0.8 * b, 0.2 + 0.8 * b); }
      else if (anim === 'spin') { g.rotate(-(1 - e) * Math.PI / 2); g.scale(0.4 + 0.6 * e, 0.4 + 0.6 * e); }
      else if (anim === 'blur' && k < 1) g.filter = `blur(${((1 - e) * 12).toFixed(2)}px)`;
      else if (anim === 'wave') g.translate(0, (1 - e) * size * 0.4 + Math.sin((lt - turn[i] * stagger) * 5) * size * 0.08);
      if (it.stroke) { g.lineJoin = 'round'; g.lineWidth = it.strokeWidth || size * 0.12; g.strokeStyle = it.stroke; g.strokeText(pc, -pw / 2, 0); }
      fill(); g.fillText(pc, -pw / 2, 0);
      g.restore();
    });
    try { g.letterSpacing = '0px'; } catch (e) { /* an older browser */ }
    return true;
  }
  function textBlock(g, it, w, h, str, color, life) {
    const size = it.size || 72;
    g.font = `${it.italic ? 'italic ' : ''}${it.weight || 800} ${size}px ${it.font || FONT}`;
    g.textAlign = it.align || 'center'; g.textBaseline = 'middle';
    if (it.spacing) try { g.letterSpacing = it.spacing + 'px'; } catch (e) { /* an older browser */ }
    const tx = g.textAlign === 'left' ? (it.pad ?? size * 0.3) : g.textAlign === 'right' ? w - (it.pad ?? size * 0.3) : w / 2;
    let all = String(str ?? '');
    if (it.upper) all = all.toLocaleUpperCase();
    const full = all.split('\n'), lh = size * (it.lineHeight || 1.15);
    const lines = it.typing && life !== undefined ? typed(all, it.typing, life).split('\n') : full;
    lines.forEach((ln, i) => {
      const ty = h / 2 + (i - (full.length - 1) / 2) * lh;
      if (it.stroke) { g.lineJoin = 'round'; g.lineWidth = it.strokeWidth || size * 0.12; g.strokeStyle = it.stroke; g.strokeText(ln, tx, ty); }
      g.fillStyle = color || it.color || '#fff'; g.fillText(ln, tx, ty);
    });
    try { g.letterSpacing = '0px'; } catch (e) { /* an older browser */ }
  }
  // a fill: one colour, or a gradient from bg to bg2 at gradAngle degrees
  function paint(g, it, c, w, h) {
    if (!it.bg2) return c;
    const a = ((it.gradAngle ?? 90) - 90) * Math.PI / 180, r = Math.hypot(w, h) / 2, dx = Math.cos(a) * r, dy = Math.sin(a) * r;
    const gr = g.createLinearGradient(w / 2 - dx, h / 2 - dy, w / 2 + dx, h / 2 + dy);
    gr.addColorStop(0, c); gr.addColorStop(1, it.bg2);
    return gr;
  }
  // numeric puppet params keyed over the film's time: pkeys = [{t, p: {name: value}, ease}]
  function paramsAt(it, t) {
    const ks = (it.pkeys || []).slice().sort((a, b) => a.t - b.t);
    if (!ks.length) return it.params;
    const out = Object.assign({}, it.params || {});
    const names = new Set(); ks.forEach(k => Object.keys(k.p || {}).forEach(n => names.add(n)));
    for (const n of names) {
      const kk = ks.filter(k => k.p && k.p[n] !== undefined);
      if (t <= kk[0].t) { out[n] = kk[0].p[n]; continue; }
      if (t >= kk[kk.length - 1].t) { out[n] = kk[kk.length - 1].p[n]; continue; }
      for (let i = 0; i < kk.length - 1; i++) {
        const a = kk[i], b = kk[i + 1];
        if (t >= a.t && t <= b.t) {
          const va = a.p[n], vb = b.p[n];
          const k = curve(b)((t - a.t) / Math.max(1e-6, b.t - a.t));
          out[n] = typeof va === 'number' && typeof vb === 'number' ? va + (vb - va) * k : va;
          break;
        }
      }
    }
    return out;
  }
  window.VH2D_params = paramsAt;
  // ---- masks: a layer drawn through a shape. A hard edge is a clip; a feathered or inverted one is drawn on a
  // canvas of its own, then cut with the blurred shape and laid on the frame.
  const masked = (m) => m && typeof m === 'object' && !m.off && (m.shape === 'rect' || m.shape === 'ellipse');
  function maskPath(g, m, w, h) {
    const mx = (m.x ?? 0) * w, my = (m.y ?? 0) * h, mw = Math.max(1, (m.w ?? 1) * w), mh = Math.max(1, (m.h ?? 1) * h);
    g.beginPath();
    if (m.shape === 'ellipse') g.ellipse(mx + mw / 2, my + mh / 2, mw / 2, mh / 2, 0, 0, Math.PI * 2);
    else g.roundRect(mx, my, mw, mh, Math.min(m.radius || 0, mw / 2, mh / 2));
  }
  let maskCanvas = null;
  function draw(t) {
    const cv = target(); if (!cv) return;
    const main = cv.getContext('2d'); if (!main) return;
    let g = main;
    inGroup++; quietText++;
    try {
    const seen = new Set();
    for (const it0 of items) {
      if (it0.kind === 'group' || it0.kind === 'camera' || !shown(it0, t)) continue;
      const it = styled(it0, t);
      const st = state(it0, t);
      const fade = it.fade ?? 0.25;
      // the way in (anim) and the way out (animOut, the way in when not set), each over `fade` seconds
      const kIn = fade > 0 ? clamp((t - it.t0) / fade, 0, 1) : 1, kOut = fade > 0 ? clamp((it.t1 - t) / fade, 0, 1) : 1;
      const out = kOut < kIn;
      const k = Math.min(kIn, kOut);
      const anim = (out ? (it.animOut || it.anim) : it.anim) || 'fade';
      const e = 1 - Math.pow(1 - k, 3);
      const a = st.opacity * (anim === 'none' || anim === 'wipe' ? 1 : anim !== 'fade' ? Math.min(1, k * 2) : k);
      if (a <= 0) continue;
      const { x, y, w, h } = st;
      const life = clamp((t - it.t0) / Math.max(0.01, (it.reveal ?? 0.8)), 0, 1);  // 0..1 for draw-on kinds
      const mk = masked(it.mask) ? it.mask : null;
      const soft = mk && (mk.invert || (mk.feather || 0) > 0);
      if (soft) {
        if (!maskCanvas) maskCanvas = document.createElement('canvas');
        if (maskCanvas.width !== cv.width || maskCanvas.height !== cv.height) { maskCanvas.width = cv.width; maskCanvas.height = cv.height; }
        g = maskCanvas.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
        g.clearRect(0, 0, cv.width, cv.height);
      }
      let maskAt = null;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = a;
      if (it.blend && it.blend !== 'normal') g.globalCompositeOperation = it.blend;
      const blur = (it.blur || 0) + (anim === 'blur' ? (1 - e) * 24 : 0);
      if (blur > 0.05) g.filter = `blur(${blur.toFixed(2)}px)`;
      if (it.shadow) { g.shadowColor = it.shadow; g.shadowBlur = it.shadowBlur ?? 24; g.shadowOffsetX = it.shadowX ?? 0; g.shadowOffsetY = it.shadowY ?? 8; }
      g.translate(x + w / 2, y + h / 2);
      if (anim === 'slide-up') g.translate(0, (1 - e) * h * 0.6);
      else if (anim === 'slide-down') g.translate(0, -(1 - e) * h * 0.6);
      else if (anim === 'slide-left') g.translate((1 - e) * w * 0.4, 0);
      else if (anim === 'slide-right') g.translate(-(1 - e) * w * 0.4, 0);
      else if (anim === 'pop') { const s = k < 1 ? 0.6 + 0.4 * e + Math.sin(e * Math.PI) * 0.08 : 1; g.scale(s, s); }
      else if (anim === 'zoom') { const s = 0.3 + 0.7 * e; g.scale(s, s); }
      else if (anim === 'spin') { g.rotate(-(1 - e) * Math.PI / 2); g.scale(0.5 + 0.5 * e, 0.5 + 0.5 * e); }
      if (st.rot) g.rotate(st.rot * Math.PI / 180);
      if (st.scale !== 1) g.scale(st.scale, st.scale);
      if (it.fx || it.fy) g.scale(it.fx ? -1 : 1, it.fy ? -1 : 1);
      g.translate(-w / 2, -h / 2);
      if (anim === 'wipe' && k < 1) { g.beginPath(); if (out) g.rect(w * (1 - e), -h, w * e + 1, h * 3); else g.rect(0, -h, w * e, h * 3); g.clip(); }
      if (mk && !soft) { maskPath(g, mk, w, h); g.clip(); }
      if (soft) maskAt = g.getTransform();
      const bg = it.bg || (it.kind === 'rect' ? (it.color || '#e9b84a') : it.kind === 'ellipse' ? (it.color || '#e9b84a') : null);
      const shape = (w2, h2) => { g.beginPath(); if (it.kind === 'ellipse') g.ellipse(w2 / 2, h2 / 2, w2 / 2, h2 / 2, 0, 0, Math.PI * 2); else g.roundRect(0, 0, w2, h2, Math.min(it.radius || 0, w2 / 2, h2 / 2)); };
      if (bg && it.kind !== 'lower' && it.kind !== 'progress') { g.fillStyle = paint(g, it, bg, w, h); shape(w, h); g.fill(); g.shadowColor = 'transparent'; }
      const edge = () => { if (it.border && it.borderWidth !== 0) { g.save(); g.strokeStyle = it.border; g.lineWidth = it.borderWidth || 6; shape(w, h); g.stroke(); g.restore(); } };
      if (['rect', 'ellipse', 'text'].includes(it.kind)) edge();
      switch (it.kind) {
        case 'puppet': drawPuppet(g, it.puppet, paramsAt(it, t), t - it.t0, it.states, w, h, it.speed); break;
        case 'group': break;
        case 'image': {
          const im = imgs[it.src];
          if (!im) break;
          media(g, it, im, im.naturalWidth || im.width || w, im.naturalHeight || im.height || h, w, h);
          edge();
          break;
        }
        case 'video': {
          const v = video(it, t);
          seen.add(v);
          if (v.readyState >= 2 && v.videoWidth && !v.seeking) {
            media(g, it, v, v.videoWidth, v.videoHeight, w, h);
            // the last frame shown, for while the next one is being looked for (no flicker when scrubbing)
            if (!window.VH2D_PLAYING) try { const c = v._last || (v._last = document.createElement('canvas')); if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; } c.getContext('2d').drawImage(v, 0, 0); v._has = true; } catch (e) { /* a cross-origin file */ }
          } else if (v._has) media(g, it, v._last, v._last.width, v._last.height, w, h);
          edge();
          break;
        }
        case 'text':
          if (it.split && it.split.by && splitText(g, it, w, h, t - it.t0)) break;
          textBlock(g, it, w, h, it.text, undefined, life);
          break;
        case 'counter': {
          const v = (it.from ?? 0) + ((it.to ?? 100) - (it.from ?? 0)) * (1 - Math.pow(1 - life, 3));
          const n = (it.decimals ? v.toFixed(it.decimals) : Math.round(v).toLocaleString('tr-TR'));
          textBlock(g, it, w, h, `${it.prefix || ''}${n}${it.suffix || ''}`);
          break;
        }
        case 'marker': {
          // handwriting: the text revealed left to right as if written
          g.save(); g.beginPath(); g.rect(0, 0, w * life, h); g.clip();
          textBlock(g, { ...it, font: it.font || '"Caveat", "Segoe Print", "Ink Free", cursive', weight: it.weight || 700 }, w, h, it.text);
          g.restore();
          break;
        }
        case 'arrow': {
          const ex = w * life, ey = h * life;
          g.strokeStyle = it.color || '#e9b84a'; g.lineWidth = it.width || 10; g.lineCap = 'round';
          g.beginPath(); g.moveTo(0, 0); g.lineTo(ex, ey); g.stroke();
          if (life > 0.95) {
            const ang = Math.atan2(h, w), L = (it.width || 10) * 4;
            g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - L * Math.cos(ang - 0.45), ey - L * Math.sin(ang - 0.45));
            g.moveTo(ex, ey); g.lineTo(ex - L * Math.cos(ang + 0.45), ey - L * Math.sin(ang + 0.45)); g.stroke();
          }
          break;
        }
        case 'phone': {
          const r = w * 0.12;
          g.fillStyle = it.frame || '#0d0d0d'; g.beginPath(); g.roundRect(0, 0, w, h, r); g.fill();
          g.save(); g.beginPath(); g.roundRect(w * 0.04, w * 0.04, w * 0.92, h - w * 0.08, r * 0.8); g.clip();
          g.fillStyle = it.screen || '#f2f2f2'; g.fillRect(0, 0, w, h);
          if (imgs[it.src]) g.drawImage(imgs[it.src], w * 0.04, w * 0.04, w * 0.92, h - w * 0.08);
          if (it.text) {
            // a notification that slides in from the top
            const ny = -h * 0.15 + h * 0.2 * (1 - Math.pow(1 - life, 3));
            g.fillStyle = 'rgba(255,255,255,0.94)'; g.beginPath(); g.roundRect(w * 0.08, ny, w * 0.84, h * 0.11, w * 0.05); g.fill();
            g.fillStyle = '#111'; g.font = `600 ${Math.round(w * 0.05)}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
            g.fillText(it.title || 'Linnea', w * 0.13, ny + h * 0.035);
            g.font = `400 ${Math.round(w * 0.045)}px ${FONT}`; g.fillText(it.text, w * 0.13, ny + h * 0.075);
          }
          g.restore();
          g.fillStyle = it.frame || '#0d0d0d'; g.beginPath(); g.roundRect(w * 0.36, w * 0.06, w * 0.28, w * 0.07, w * 0.035); g.fill();
          break;
        }
        case 'lower': {
          const bw = w * (1 - Math.pow(1 - life, 3));
          g.fillStyle = it.bg || '#121212'; g.beginPath(); g.roundRect(0, 0, bw, h, it.radius ?? 12); g.fill();
          g.fillStyle = it.accent || '#e9b84a'; g.fillRect(0, 0, Math.min(bw, h * 0.08), h);
          g.save(); g.beginPath(); g.rect(0, 0, bw, h); g.clip();
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.fillStyle = it.color || '#fff'; g.font = `800 ${Math.round(h * 0.34)}px ${it.font || FONT}`; g.fillText(it.text || '', h * 0.3, h * (it.sub ? 0.36 : 0.5));
          if (it.sub) { g.fillStyle = it.subColor || '#b0b0b0'; g.font = `500 ${Math.round(h * 0.22)}px ${it.font || FONT}`; g.fillText(it.sub, h * 0.3, h * 0.72); }
          g.restore();
          break;
        }
        case 'progress': {
          g.fillStyle = it.bg || 'rgba(255,255,255,0.15)'; g.beginPath(); g.roundRect(0, 0, w, h, h / 2); g.fill();
          g.fillStyle = it.color || '#e9b84a'; g.beginPath(); g.roundRect(0, 0, w * (it.value ?? 1) * life, h, h / 2); g.fill();
          break;
        }
      }
      g.restore();
      if (soft) {
        // cut the layer's own canvas with the shape (blurred by the feather), then lay it on the frame
        g.save();
        g.setTransform(maskAt);
        g.globalAlpha = 1;
        g.globalCompositeOperation = mk.invert ? 'destination-out' : 'destination-in';
        const sc = Math.hypot(maskAt.a, maskAt.b) || 1;
        if ((mk.feather || 0) > 0) g.filter = `blur(${(mk.feather * sc / 2).toFixed(2)}px)`;
        g.fillStyle = '#000';
        maskPath(g, mk, w, h);
        g.fill();
        g.restore();
        g = main;
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        if (it.blend && it.blend !== 'normal') g.globalCompositeOperation = it.blend;
        g.drawImage(maskCanvas, 0, 0);
        g.restore();
      }
    }
    // videos not on screen now stop playing
    for (const v of Object.values(VIDS)) if (!seen.has(v) && !v.paused) v.pause();
    camera(main, cv, t);
    } finally { inGroup--; quietText--; }
  }
  // ---- the camera: a layer {kind: 'camera', x, y, w, h, rot, scale (keyed like any layer), shake (px), shakeSpeed
  // (per s), bg} is the part of the frame the film shows: that box, turned by rot and zoomed by scale, fills the
  // frame. It moves everything, the film's own drawing and the layers alike. The app turns it off while the
  // person edits on the frame (window.VH2D_CAMERA_OFF), so what they drag sits where they see it; renders,
  // frames and playback always go through it.
  let camCanvas = null;
  // where the camera looks at second t (null: no camera, or the app turned it off while editing)
  function camAt(t, W, H) {
    if (window.VH2D_CAMERA_OFF) return null;
    let cam = null;
    for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'camera' && shown(items[i], t)) { cam = items[i]; break; }
    if (!cam) return null;
    const st = state(cam, t);
    const w = Math.max(1, st.w), h = Math.max(1, st.h);
    const z = Math.max(W / w, H / h) * (st.scale || 1);
    let cx = st.x + w / 2, cy = st.y + h / 2;
    if (cam.shake) {
      // a steady wobble from sines at unrelated rates: the same picture for the same t
      const f = cam.shakeSpeed ?? 6, a = cam.shake;
      cx += a * (Math.sin(t * f * 1.7) * 0.6 + Math.sin(t * f * 3.1 + 1.3) * 0.4);
      cy += a * (Math.sin(t * f * 2.3 + 0.7) * 0.6 + Math.sin(t * f * 4.3 + 2.1) * 0.4);
    }
    return { cam, st, z, cx, cy };
  }
  // depth (parallax). An element with `depth` (percent: 100 = moves with the picture, less = farther
  // away, more = nearer) is pushed along with the camera's travel, so under a moving camera it seems to move less
  // (or more). Only the camera's travel counts, not its zoom or turn.
  function depthShift(e, W, H) {
    if (!e || e.depth === undefined || e.depth === null || +e.depth === 100) return null;
    const c = camAt(curT, W, H);
    if (!c) return null;
    const k = 1 - (+e.depth) / 100;
    return [(c.cx - W / 2) * k, (c.cy - H / 2) * k];
  }
  function camera(g, cv, t) {
    const c = camAt(t, cv.width, cv.height);
    if (!c) return;
    const { cam, st, z, cx, cy } = c;
    const W = cv.width, H = cv.height;
    if (Math.abs(z - 1) < 1e-4 && Math.abs(cx - W / 2) < 0.01 && Math.abs(cy - H / 2) < 0.01 && !st.rot) return;
    if (!camCanvas) camCanvas = document.createElement('canvas');
    if (camCanvas.width !== W || camCanvas.height !== H) { camCanvas.width = W; camCanvas.height = H; }
    const c2 = camCanvas.getContext('2d');
    c2.setTransform(1, 0, 0, 1, 0, 0);
    c2.clearRect(0, 0, W, H);
    c2.drawImage(cv, 0, 0);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
    // a see-through render keeps what the camera leaves uncovered see-through
    if (window.LINNEA_ALPHA) g.clearRect(0, 0, W, H);
    else { g.fillStyle = cam.bg || '#000'; g.fillRect(0, 0, W, H); }
    g.translate(W / 2, H / 2);
    if (st.rot) g.rotate(-st.rot * Math.PI / 180);
    g.scale(z, z);
    g.translate(-cx, -cy);
    g.imageSmoothingQuality = 'high';
    g.drawImage(camCanvas, 0, 0);
    g.restore();
  }

  // ---- colour grade of a picture or a video layer: it.grade = {exposure (stops), contrast, saturation, temp,
  // tint (-1..1), hue (degrees), lift / gamma / gain: {x, y (the wheel: -1..1), l (its brightness: -1..1)},
  // lut (a .cube file next to the page), lutMix (0..1)}. One WebGL2 pass, the same in the preview and in
  // renders; without WebGL2 the plain numbers fall back to a canvas filter and the wheels and LUT are left out.
  const LUTS = {};
  function lutOf(src) {
    if (!src) return null;
    if (LUTS[src]) return LUTS[src].ready ? LUTS[src] : null;
    const L = LUTS[src] = { ready: false, tex: null };
    pend++;
    let done = false;
    const fin = () => { if (!done) { done = true; pend--; settled(); } };
    fetch(src).then(r => (r.ok ? r.text() : Promise.reject(new Error(r.status)))).then(txt => {
      Object.assign(L, parseCube(txt)); L.ready = !!L.size;
      if (!L.ready) console.error('LUT ' + src + ': not a .cube file');
    }).catch(e => console.error('LUT ' + src + ': ' + (e.message || e))).finally(fin);
    setTimeout(fin, 8000);
    return null;
  }
  // a .cube file (3D, or 1D made into 3D) as {size, data: Float32Array rgb, red fastest}
  function parseCube(txt) {
    let n3 = 0, n1 = 0, lo = [0, 0, 0], hi = [1, 1, 1];
    const vals = [];
    for (const raw of txt.split(/\r?\n/)) {
      const ln = raw.trim();
      if (!ln || ln[0] === '#') continue;
      const p = ln.split(/\s+/);
      if (p[0] === 'LUT_3D_SIZE') n3 = +p[1];
      else if (p[0] === 'LUT_1D_SIZE') n1 = +p[1];
      else if (p[0] === 'DOMAIN_MIN') lo = p.slice(1, 4).map(Number);
      else if (p[0] === 'DOMAIN_MAX') hi = p.slice(1, 4).map(Number);
      else if (/^[-+.\d]/.test(p[0]) && p.length >= 3) vals.push(+p[0], +p[1], +p[2]);
    }
    const norm = (v, c) => (v - lo[c]) / ((hi[c] - lo[c]) || 1);
    if (n3 >= 2 && vals.length >= n3 * n3 * n3 * 3) return { size: n3, data: new Float32Array(vals.slice(0, n3 * n3 * n3 * 3)), lo, hi, norm: false };
    if (n1 >= 2 && vals.length >= n1 * 3) {
      // each channel by itself through its curve, on a 33-point cube
      const N = 33, d = new Float32Array(N * N * N * 3);
      const at = (c, x) => { const f = Math.max(0, Math.min(1, norm(x, c))) * (n1 - 1), i = Math.min(n1 - 2, Math.floor(f)), k = f - i; return vals[i * 3 + c] * (1 - k) + vals[(i + 1) * 3 + c] * k; };
      for (let b = 0; b < N; b++) for (let gg = 0; gg < N; gg++) for (let r = 0; r < N; r++) {
        const o = ((b * N + gg) * N + r) * 3, v = [r, gg, b].map(q => q / (N - 1));
        d[o] = at(0, lo[0] + v[0] * (hi[0] - lo[0])); d[o + 1] = at(1, lo[1] + v[1] * (hi[1] - lo[1])); d[o + 2] = at(2, lo[2] + v[2] * (hi[2] - lo[2]));
      }
      return { size: N, data: d, lo: [0, 0, 0], hi: [1, 1, 1] };
    }
    return { size: 0 };
  }
  const wheel = (w) => w && (w.x || w.y || w.l);
  function graded(gr) {
    if (!gr || typeof gr !== 'object' || gr.off) return false;
    return !!(gr.exposure || gr.contrast || gr.saturation || gr.temp || gr.tint || gr.hue || wheel(gr.lift) || wheel(gr.gamma) || wheel(gr.gain) || (gr.lut && (gr.lutMix ?? 1) > 0));
  }
  window.VH2D_graded = graded;
  let GL = null;
  function glGrader() {
    if (GL !== null) return GL;
    GL = false;
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
      if (!gl) return GL;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 o;
uniform sampler2D img; uniform sampler3D lut;
uniform float exposure, contrast, saturation, hue, lutMix, lutSize, keyOn, keySim, keySmooth, keySpill;
uniform vec3 wb, lift, gamma, gain, lutLo, lutHi, keyColor;
const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
vec2 chroma(vec3 c) { return vec2(dot(c, vec3(-0.1146, -0.3854, 0.5)), dot(c, vec3(0.5, -0.4542, -0.0458))); }
void main() {
  vec4 s = texture(img, uv);
  vec3 c = s.a > 0.0 ? s.rgb : vec3(0.0);
  if (keyOn > 0.5) {
    // the key: how far this colour is from the key colour in the colour plane (brightness left out)
    float d = distance(chroma(c), chroma(keyColor));
    float lo = keySim * 0.5, a = smoothstep(lo, lo + max(keySmooth * 0.5, 0.001), d);
    s.a *= a;
    // spill: the key colour's tint left on the edges goes grey
    float sp = clamp(1.0 - d / max(lo * 2.0 + 0.05, 0.05), 0.0, 1.0) * keySpill;
    c = mix(c, vec3(dot(c, Y)), sp);
  }
  // white balance and exposure on light, not on code values
  vec3 lin = pow(max(c, 0.0), vec3(2.2)) * wb * exp2(exposure);
  c = pow(max(lin, 0.0), vec3(1.0 / 2.2));
  // lift, gamma, gain (the wheels)
  c = c * gain + lift * (1.0 - c);
  c = pow(max(c, 0.0), 1.0 / max(gamma, vec3(0.05)));
  // contrast about middle grey
  c = (c - 0.435) * (1.0 + contrast) + 0.435;
  float l = dot(c, Y);
  c = mix(vec3(l), c, 1.0 + saturation);
  if (hue != 0.0) {
    float a = radians(hue), cs = cos(a), sn = sin(a);
    mat3 m = mat3(0.213 + cs * 0.787 - sn * 0.213, 0.213 - cs * 0.213 + sn * 0.143, 0.213 - cs * 0.213 - sn * 0.787,
                  0.715 - cs * 0.715 - sn * 0.715, 0.715 + cs * 0.285 + sn * 0.140, 0.715 - cs * 0.715 + sn * 0.715,
                  0.072 - cs * 0.072 + sn * 0.928, 0.072 - cs * 0.072 - sn * 0.283, 0.072 + cs * 0.928 + sn * 0.072);
    c = m * c;
  }
  c = clamp(c, 0.0, 1.0);
  if (lutMix > 0.0) {
    vec3 q = clamp((c - lutLo) / max(lutHi - lutLo, vec3(1e-6)), 0.0, 1.0);
    vec3 look = texture(lut, q * (lutSize - 1.0) / lutSize + 0.5 / lutSize).rgb;
    c = mix(c, clamp(look, 0.0, 1.0), lutMix);
  }
  o = vec4(c, s.a);
}`));
      gl.bindAttribLocation(prog, 0, 'p');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      // an empty 2-point cube until a LUT is asked for
      const none = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, none);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, 2, 2, 2, 0, gl.RGB, gl.FLOAT, new Float32Array(24));
      gl.uniform1i(gl.getUniformLocation(prog, 'img'), 0);
      gl.uniform1i(gl.getUniformLocation(prog, 'lut'), 1);
      const U = {};
      for (const n of ['exposure', 'contrast', 'saturation', 'hue', 'lutMix', 'lutSize', 'wb', 'lift', 'gamma', 'gain', 'lutLo', 'lutHi', 'keyOn', 'keySim', 'keySmooth', 'keySpill', 'keyColor']) U[n] = gl.getUniformLocation(prog, n);
      GL = { c, gl, U, none };
    } catch (e) { console.error('colour grade: ' + (e.message || e)); GL = false; }
    return GL;
  }
  function lutTex(G, L) {
    if (L.tex) return L.tex;
    const gl = G.gl;
    L.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, L.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, L.size, L.size, L.size, 0, gl.RGB, gl.FLOAT, L.data);
    return L.tex;
  }
  // a wheel as an RGB push: x, y in the colour plane (red at 0°, as on a vectorscope), l the brightness
  function wheelRgb(w, k) {
    w = w || {};
    const x = +w.x || 0, y = +w.y || 0, l = +w.l || 0;
    // the chroma direction, zero-sum so a wheel alone tints without brightening
    const r = x * 1.0 + y * 0.0, gg = x * -0.5 + y * 0.866, b = x * -0.5 + y * -0.866;
    return [l * k[0] + r * k[1], l * k[0] + gg * k[1], l * k[0] + b * k[1]];
  }
  // what the grade does as numbers for the shader (also used by the fallback filter)
  function gradeNums(gr) {
    const t = +gr.temp || 0, ti = +gr.tint || 0;
    const wb = [1 + t * 0.25, 1 - ti * 0.2, 1 - t * 0.25];
    const lift = wheelRgb(gr.lift, [0.25, 0.12]);
    const ga = wheelRgb(gr.gamma, [0.5, 0.25]).map(v => 1 + v);
    const gn = wheelRgb(gr.gain, [0.5, 0.25]).map(v => 1 + v);
    return { exposure: +gr.exposure || 0, contrast: +gr.contrast || 0, saturation: +gr.saturation || 0, hue: +gr.hue || 0, wb, lift, gamma: ga, gain: gn };
  }
  const chromaKeyed = (k) => !!(k && typeof k === 'object' && !k.off && k.color);
  window.VH2D_keyed = chromaKeyed;
  // a key colour as #rrggbb, #rgb or any CSS colour (read through a canvas); green when it cannot be read
  let rgbCtx = null;
  const rgbOf = (hex) => {
    let v = String(hex || '').trim();
    const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v);
    if (short) v = '#' + short[1] + short[1] + short[2] + short[2] + short[3] + short[3];
    const m = /^#?([0-9a-f]{6})$/i.exec(v);
    if (m) { const n = parseInt(m[1], 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
    // any other CSS colour (rgb(), rgba(), hsl(), a name, lab()…): drawn once on a pixel and read back
    if (v) {
      try {
        rgbCtx = rgbCtx || (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { willReadFrequently: true }); })();
        rgbCtx.globalCompositeOperation = 'copy'; rgbCtx.fillStyle = '#000'; rgbCtx.fillStyle = v;
        const ok = CSS && CSS.supports ? CSS.supports('color', v) : true;
        if (ok) { rgbCtx.fillRect(0, 0, 1, 1); const d = rgbCtx.getImageData(0, 0, 1, 1).data; if (d[3] > 0) return [d[0] / 255, d[1] / 255, d[2] / 255]; }
      } catch (e) { /* green below */ }
    }
    return [0, 1, 0];
  };
  /** The element graded (and keyed): a canvas the size of the source (at most 4096 a side), or null to draw it as it is. */
  function grade(el, iw, ih, gr, key) {
    // a grade turned off (compare) stays off while the key works
    gr = gr && !gr.off ? gr : {};
    if (!graded(gr) && !chromaKeyed(key)) return null;
    const G = glGrader();
    const L = gr.lut && (gr.lutMix ?? 1) > 0 ? lutOf(gr.lut) : null;
    if (!G) return null;
    const s = Math.min(1, 4096 / Math.max(iw, ih, 1));
    const W2 = Math.max(1, Math.round(iw * s)), H2 = Math.max(1, Math.round(ih * s));
    const { c, gl, U } = G;
    if (c.width !== W2 || c.height !== H2) { c.width = W2; c.height = H2; }
    gl.viewport(0, 0, W2, H2);
    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    } catch (e) { return null; /* a cross-origin file */ }
    const n = gradeNums(gr);
    const kOn = chromaKeyed(key);
    gl.uniform1f(U.keyOn, kOn ? 1 : 0);
    gl.uniform3fv(U.keyColor, rgbOf(kOn ? key.color : '#00ff00'));
    gl.uniform1f(U.keySim, kOn ? clamp(key.similarity ?? 0.4, 0, 1) : 0);
    gl.uniform1f(U.keySmooth, kOn ? clamp(key.smooth ?? 0.08, 0, 1) : 0);
    gl.uniform1f(U.keySpill, kOn ? clamp(key.spill ?? 0.5, 0, 1) : 0);
    gl.uniform1f(U.exposure, n.exposure); gl.uniform1f(U.contrast, n.contrast); gl.uniform1f(U.saturation, n.saturation); gl.uniform1f(U.hue, n.hue);
    gl.uniform3fv(U.wb, n.wb); gl.uniform3fv(U.lift, n.lift); gl.uniform3fv(U.gamma, n.gamma); gl.uniform3fv(U.gain, n.gain);
    gl.activeTexture(gl.TEXTURE1);
    if (L) {
      gl.bindTexture(gl.TEXTURE_3D, lutTex(G, L));
      gl.uniform1f(U.lutMix, Math.max(0, Math.min(1, gr.lutMix ?? 1))); gl.uniform1f(U.lutSize, L.size);
      gl.uniform3fv(U.lutLo, L.norm === false ? L.lo : [0, 0, 0]); gl.uniform3fv(U.lutHi, L.norm === false ? L.hi : [1, 1, 1]);
    } else {
      gl.bindTexture(gl.TEXTURE_3D, G.none);
      gl.uniform1f(U.lutMix, 0); gl.uniform1f(U.lutSize, 2); gl.uniform3fv(U.lutLo, [0, 0, 0]); gl.uniform3fv(U.lutHi, [1, 1, 1]);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return c;
  }
  // without WebGL2: the plain numbers as a canvas filter
  function gradeFilter(gr) {
    if (!graded(gr)) return '';
    const n = gradeNums(gr), f = [];
    if (n.exposure) f.push(`brightness(${Math.pow(2, n.exposure / 2.2).toFixed(3)})`);
    if (n.contrast) f.push(`contrast(${(1 + n.contrast).toFixed(3)})`);
    if (n.saturation) f.push(`saturate(${Math.max(0, 1 + n.saturation).toFixed(3)})`);
    if (n.hue) f.push(`hue-rotate(${n.hue.toFixed(1)}deg)`);
    if (gr.temp > 0) f.push(`sepia(${Math.min(0.6, gr.temp * 0.35).toFixed(3)})`);
    return f.join(' ');
  }
  window.VH2D_parseCube = parseCube;

  // a picture or a video frame in the box: stretched, cover (crop) or contain, with round corners
  function media(g, it, el, iw, ih, w, h) {
    g.save();
    if (graded(it.grade) || chromaKeyed(it.key)) {
      const c = grade(el, iw, ih, it.grade, it.key);
      if (c) el = c;
      else { const f = gradeFilter(it.grade); if (f) g.filter = (g.filter && g.filter !== 'none' ? g.filter + ' ' : '') + f; }
    }
    if (it.radius) { g.beginPath(); g.roundRect(0, 0, w, h, Math.min(it.radius, w / 2, h / 2)); g.clip(); }
    if (it.fit === 'cover' || it.fit === 'contain') {
      const s = it.fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
      if (it.fit === 'cover') { g.beginPath(); g.rect(0, 0, w, h); g.clip(); }
      g.drawImage(el, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
    } else g.drawImage(el, 0, 0, w, h);
    g.restore();
  }
  // ---- video layers: {kind: 'video', src, in (s into the file), speed, loop, fit} ----
  // Every frame shows the file's picture at exactly (t - t0) * speed + in. Renders (and a paused preview) seek
  // to it and wait for the frame; while the app plays (window.VH2D_PLAYING) the video plays along and is only
  // pulled back when it drifts. The sound comes from the film's mix (a linked sound clip), never from here.
  const VIDS = {};
  window.VH2D_media = () => ({ pend, videos: Object.entries(VIDS).map(([k, v]) => ({ k, ready: v.readyState, t: v.currentTime, seeking: v.seeking, paused: v.paused, err: v.error && v.error.code })) });
  function video(it, t) {
    const key = it.id + '|' + it.src;
    let v = VIDS[key];
    if (!v) {
      v = VIDS[key] = document.createElement('video');
      v.muted = true; v.preload = 'auto'; v.playsInline = true;
      pend++;
      let done = false;
      const ok = () => { if (!done) { done = true; pend--; settled(); } };
      v.addEventListener('loadeddata', ok); v.addEventListener('error', () => { console.error('video ' + it.src + ': cannot be played here'); ok(); });
      setTimeout(ok, 15000);
      v.src = it.src;
    }
    const speed = it.speed || 1, dur = v.duration || Infinity, from = it.in || 0;
    let want = (t - it.t0) * speed + from;
    if (it.loop && isFinite(dur) && dur > from + 0.05) want = from + ((want - from) % (dur - from));
    want = Math.max(0, Math.min(isFinite(dur) ? dur - 0.001 : want, want));
    if (v.readyState < 1) return v;
    if (window.VH2D_PLAYING) {
      if (v.playbackRate !== speed) v.playbackRate = speed;
      if (v.paused) { v.currentTime = want; v.play().catch(() => {}); }
      else if (Math.abs(v.currentTime - want) > 0.25) v.currentTime = want;
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - want) > 0.002 || v.seeking) {
        if (!v.seeking) v.currentTime = want;
        pend++;
        let done = false;
        const ok = () => { if (!done) { done = true; v.removeEventListener('seeked', ok); pend--; settled(); } };
        v.addEventListener('seeked', ok);
        setTimeout(ok, 5000);
      }
    }
    return v;
  }

  // ======================= KE: the editable engine =======================
  // Anything a film draws through KE (or any text it draws with fillText) shows up in Linnea as an
  // element the user can select, move, resize, turn, fade, retime and re-type, without touching code.
  // The user's changes live in tweaks.json `edits` ({id: {dx, dy, scale, rot, opacity, hidden, t0, t1,
  // text, color, size, keys: [{t, dx, dy, scale, rot, opacity, ease}]}}) and are applied here, in the
  // live preview and in renders alike.
  // ---- puppets: library drawings (.ppet) and animated ones with named states (.rppet), in puppets/ ----------
  // file: {linnea: 'ppet/1', label, size: [w, h], params: {key: {type, default}}, states: {name: {dur, loop}},
  //        initial, assets: {key: src}, draw: "function (g, p, t, s, u) {...}"} painting in the box 0..size.
  const PUPPETS = {};
  const MISSING = {};   // name -> when it was last looked for and not found
  const rand =n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
  function puppetDef(name) {
    if (!name) return null;
    if (PUPPETS[name]) return PUPPETS[name];
    // a missing one is looked for again (it may get linked), but not on every frame: each look is two
    // failed requests, which would flood the console and slow a render to a crawl
    if (MISSING[name] && Date.now() - MISSING[name] < 2000) return null;
    let def = null;
    for (const ext of kinds[name] ? [kinds[name]] : ['rppet', 'ppet']) {
      try {
        const x = new XMLHttpRequest();
        x.open('GET', 'puppets/' + name + '.' + ext + '?' + Math.random(), false);
        x.send();
        if (x.status === 200 || (x.status === 0 && x.responseText)) { def = JSON.parse(x.responseText); def.kind = ext; break; }
      } catch (e) { /* try the other kind */ }
    }
    if (def) {
      try { def.fn = new Function('return (' + def.draw + ')')(); } catch (e) { console.error('puppet ' + name + ': ' + e.message); def.fn = null; }
      if (typeof def.fn !== 'function') def.fn = null;
      [def.w, def.h] = def.size || [400, 400];
      def.img = {};
      for (const [k, src] of Object.entries(def.assets || {})) {
        if (typeof src !== 'string' || !src) continue;
        pend++;
        const im = new Image();
        let done = false;
        im.onload = im.onerror = () => { if (!done) { done = true; pend--; settled(); } };
        im.src = /^(data:|blob:|https?:|\/)/.test(src) ? src : 'puppets/' + src;
        def.img[k] = im;
      }
    }
    if (!def) MISSING[name] = Date.now();
    return (PUPPETS[name] = def);
  }
  // Pictures of a puppet first drawn mid-film load after that frame was painted: whoever asked for the frame
  // (the preview, a render) waits here and gets it drawn again, so no frame goes out with a hole in it.
  let waiters = [];
  function settled() { if (pend === 0 && waiters.length) { const w = waiters; waiters = []; w.forEach(f => f()); } }
  const whenSettled = () => new Promise(ok => { if (pend === 0) ok(); else { waiters.push(ok); setTimeout(ok, 8000); } });
  const complained = new Set();
  function complain(name, e) {
    const key = name + ': ' + (e && e.message || e);
    if (complained.has(key)) return;
    complained.add(key);
    console.error('puppet ' + key);
  }
  // which state plays at puppet time t: states = [{state, t0, blend}] in the puppet's own seconds. With a
  // blend (seconds; the state's own default otherwise) the one before fades out under it: s.prev, s.mix.
  function stateAt(def, states, t, speed) {
    const S = def.states || {};
    let cur = { state: def.initial || Object.keys(S)[0] || 'idle', t0: 0 }, prev = null;
    for (const s of (states || []).slice().sort((a, b) => a.t0 - b.t0)) if (t >= s.t0) { prev = cur; cur = s; }
    const one = c => {
      const info = S[c.state] || {}, dur = info.dur || 1, st = Math.max(0, t - (c.t0 || 0)) * (speed || 1);
      return { name: c.state, t: st, k: info.loop ? (st / dur) % 1 : clamp(st / dur, 0, 1), dur };
    };
    const s = one(cur);
    const blend = cur.blend ?? (S[cur.state] || {}).blend ?? 0;
    if (prev && blend > 0 && s.t < blend) { s.prev = one(prev); s.mix = s.t / blend; }
    return s;
  }
  // talking and blinking, as pure functions of the film's time
  function mouthAt(t) {
    if (!MOUTH || !MOUTH.v || !MOUTH.v.length) return 0;
    const f = Math.max(0, t) * (MOUTH.fps || 30), i = Math.floor(f), a = MOUTH.v[i] || 0, b = MOUTH.v[i + 1] || 0;
    return a + (b - a) * (f - i);
  }
  function blinkAt(t, seed) {
    const P = 4, n = Math.floor(t / P), o = 0.5 + rand(seed * 13.7 + n) * (P - 1.2), d = Math.abs(t - (n * P + o));
    return d < 0.09 ? 1 - d / 0.09 : 0;
  }
  const seedOf = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 9973; return h; };
  function puppetParams(def, over) {
    const p = {};
    for (const [k, v] of Object.entries(def.params || {})) p[k] = v && typeof v === 'object' && 'default' in v ? v.default : v;
    return Object.assign(p, over || {});
  }
  function drawPuppet(g, name, params, t, states, w, h, speed) {
    const def = puppetDef(name);
    if (!def || !def.fn) {
      g.save(); g.strokeStyle = '#7fb0ff'; g.setLineDash([12, 8]); g.lineWidth = 4; g.strokeRect(0, 0, w || 200, h || 200);
      g.fillStyle = '#7fb0ff'; g.font = '600 28px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((def ? 'error in ' : 'missing ') + name, (w || 200) / 2, (h || 200) / 2); g.restore();
      return;
    }
    g.save();
    if (w && h) g.scale(w / def.w, h / def.h);
    // the puppet's whole box counts as painted, so its selection box in Linnea never shrinks to a detail
    if (curAcc) devBox(g, 0, 0, def.w, def.h, curAcc);
    // a puppet with mouth / blink params talks with the film's voice and blinks, unless set by hand
    const pp = puppetParams(def, params), dp = def.params || {};
    if ('mouth' in dp && !(params && params.mouth !== undefined)) pp.mouth = mouthAt(curT);
    if ('blink' in dp && !(params && params.blink !== undefined)) pp.blink = blinkAt(curT, seedOf(name));
    const U = { ease: EASE, clamp, rand, img: def.img, W: def.w, H: def.h };
    const one = (st, alpha) => {
      g.save();
      if (alpha !== undefined) g.globalAlpha *= alpha;
      try { def.fn(g, pp, t, st, U); } catch (e) { complain(name, e); }
      g.restore();
    };
    const s = stateAt(def, states, t, speed);
    if (speed && speed !== 1) t *= speed;
    // a blend without the see-through dip of two half-faded drawings: the outgoing state stays solid while
    // the new one comes up over it, then the new one is solid while the old one fades away on top
    if (s.prev) {
      if (s.mix < 0.5) { one(s.prev); one(s, s.mix * 2); } else { one(s); one(s.prev, (1 - s.mix) * 2); }
    } else one(s);
    g.restore();
  }
  window.KE_PUPPET = name => { const d = puppetDef(name); return d && { label: d.label, kind: d.kind, size: d.size, params: d.params || {}, states: d.states || {}, initial: d.initial, broken: !d.fn }; };
  // everything linked into the film loads before READY (the first frame that needs it must not wait)
  for (const name of Object.keys(kinds)) puppetDef(name);
  for (const it of items) if (it.kind === 'puppet') puppetDef(it.puppet);

  const BOXES = [];
  window.KE_BOXES = BOXES;
  let inGroup = 0;
  // text drawn inside an el() group is editable on its own too (re-type, move, hide), on top of the group's
  // own move and scale. Only where the text already has its own element (layers, KE.text, puppets) it is not.
  let quietText = 0;
  const NUM = ['dx', 'dy', 'scale', 'rot', 'opacity', 'num', 'prog'];
  // a number that counts (keys with `num`): it takes the place of the first number in the text,
  // written the same way (comma or point, as many decimals as the text has, or `places`)
  function numText(e, orig) {
    const s = String(orig ?? '');
    // `prog` (0..1): every number of the text counts up together ("170 x 110 x 100 cm" from 0 x 0 x 0)
    if (e.prog !== undefined && e.num === undefined) return s.replace(/\d+(?:[.,]\d+)?/g, (n) => {
      const d = /[.,]/.test(n) ? n.split(/[.,]/)[1].length : 0, sp = n.includes('.') ? '.' : ',';
      return (+n.replace(',', '.') * Math.max(0, Math.min(1, e.prog))).toFixed(d).replace('.', sp);
    });
    const m = s.match(/\d+(?:[.,]\d+)?/);
    const dec = m && /[.,]/.test(m[0]) ? m[0].split(/[.,]/)[1].length : 0;
    const places = e.places ?? dec, sep = m && m[0].includes('.') ? '.' : ',';
    const v = (Math.round(e.num * 10 ** places) / 10 ** places).toFixed(places).replace('.', sep);
    return m ? s.slice(0, m.index) + v + s.slice(m.index + m[0].length) : v;
  }
  function editsAt(id, t, depth) {
    const e = Object.assign({}, edits[id] || {});
    const keys = (e.keys || []).slice().sort((a, b) => a.t - b.t);
    for (const p of NUM) {
      const ks = keys.filter(k => k[p] !== undefined);
      if (!ks.length) continue;
      if (t <= ks[0].t) { e[p] = ks[0][p]; continue; }
      if (t >= ks[ks.length - 1].t) { e[p] = ks[ks.length - 1][p]; continue; }
      for (let i = 0; i < ks.length - 1; i++) {
        const a = ks[i], b = ks[i + 1];
        if (t >= a.t && t <= b.t) { const k = curveP(b, p)((t - a.t) / Math.max(1e-6, b.t - a.t)); e[p] = a[p] + (b[p] - a[p]) * k; break; }
      }
    }
    curveMotionPath(keys, 'dx', 'dy', t, e);
    // a key with `text` changes the words from its second on (a table of texts)
    for (const k of keys) if (k.text !== undefined && k.t <= t) e.text = k.text;
    // an element with `parent` (another element's id) moves with it, fades with it and
    // hides with it, on top of its own edits; a chain of parents is followed up to 6 steps
    // The child follows the parent's whole movement (move, turn, size about the parent's pivot), counted from the
    // parent's values when the child was attached (`pbase`, at the parent's pivot `ppiv`); old children without them
    // follow from zero, as before. The result is a matrix (`_pm`) the drawing applies before the child's own move.
    if (e.parent && e.parent !== id && edits[e.parent] && (depth || 0) < 6) {
      const pe = editsAt(e.parent, t, (depth || 0) + 1);
      const pv = Array.isArray(e.ppiv) ? e.ppiv : (PIVOT[e.parent] || [0, 0]);
      const own = (v) => new DOMMatrix().translate(pv[0] + (v.dx || 0), pv[1] + (v.dy || 0)).rotate(v.rot || 0).scale(v.scale ?? 1, v.scale ?? 1).translate(-pv[0], -pv[1]);
      let m = own(pe).multiply(own(e.pbase || {}).inverse());
      if (pe._pm) m = pe._pm.multiply(m);
      e._pm = m;
      if (pe.opacity !== undefined) e.opacity = (e.opacity === undefined ? 1 : e.opacity) * pe.opacity;
      if (pe.hidden) e.hidden = true;
    }
    return e;
  }
  // each element's pivot as last drawn (a child turns about it when nothing else is saved)
  const PIVOT = {};
  const applyPm = (g, e) => { if (e && e._pm) { const m = e._pm; g.transform(m.a, m.b, m.c, m.d, m.e, m.f); } };
  function devBox(g, x, y, w, h, acc) {
    const m = g.getTransform();
    for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
      const X = m.a * px + m.c * py + m.e, Y = m.b * px + m.d * py + m.f;
      acc.x0 = Math.min(acc.x0, X); acc.y0 = Math.min(acc.y0, Y); acc.x1 = Math.max(acc.x1, X); acc.y1 = Math.max(acc.y1, Y);
    }
  }
  function textBox(g, text, x, y, acc) {
    const w = g.measureText(String(text)).width;
    const size = +((g.font.match(/(\d+(?:\.\d+)?)px/) || [0, 16])[1]);
    const al = sideOf(g), bl = g.textBaseline;
    const x0 = al === 'center' ? x - w / 2 : al === 'right' ? x - w : x;
    const y0 = bl === 'middle' ? y - size * 0.6 : bl === 'top' || bl === 'hanging' ? y : bl === 'bottom' || bl === 'ideographic' ? y - size * 1.1 : y - size * 0.85;
    devBox(g, x0, y0, w, size * 1.2, acc);
  }
  // Measure what a draw function paints, in canvas pixels.
  // mute: measure only, paint nothing (a hidden element keeps a clickable box in Linnea, never a pixel)
  const PAINTS = new Set(['fillText', 'strokeText', 'fillRect', 'strokeRect', 'drawImage']);
  let curAcc = null;   // the box being measured, for drawings that know their own extent (puppets)
  function track(g, fn, mute) {
    const acc = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const outer = curAcc;
    const saved = {};
    const wrapM = (name, measure) => { saved[name] = g[name]; g[name] = function () { try { measure.apply(null, arguments); } catch (e) { } return mute && PAINTS.has(name) ? undefined : saved[name].apply(g, arguments); }; };
    if (mute) for (const n of ['fill', 'stroke', 'clearRect', 'putImageData']) { saved[n] = g[n]; g[n] = function () { }; }
    wrapM('fillText', (t, x, y) => textBox(g, t, x, y, acc));
    wrapM('strokeText', (t, x, y) => textBox(g, t, x, y, acc));
    wrapM('fillRect', (x, y, w, h) => devBox(g, x, y, w, h, acc));
    wrapM('strokeRect', (x, y, w, h) => devBox(g, x, y, w, h, acc));
    wrapM('rect', (x, y, w, h) => devBox(g, x, y, w, h, acc));
    wrapM('roundRect', (x, y, w, h) => devBox(g, x, y, w, h, acc));
    wrapM('arc', (x, y, r) => devBox(g, x - r, y - r, 2 * r, 2 * r, acc));
    wrapM('ellipse', (x, y, rx, ry) => devBox(g, x - rx, y - ry, 2 * rx, 2 * ry, acc));
    // paths drawn point by point (characters, icons): every point counts
    wrapM('moveTo', (x, y) => devBox(g, x, y, 0, 0, acc));
    wrapM('lineTo', (x, y) => devBox(g, x, y, 0, 0, acc));
    wrapM('quadraticCurveTo', (cx, cy, x, y) => devBox(g, x, y, 0, 0, acc));
    wrapM('bezierCurveTo', (a, b, c, d, x, y) => devBox(g, x, y, 0, 0, acc));
    wrapM('arcTo', (a, b, x, y) => devBox(g, x, y, 0, 0, acc));
    wrapM('drawImage', function (img) {
      const a = arguments;
      if (a.length >= 9) devBox(g, a[5], a[6], a[7], a[8], acc);
      else if (a.length >= 5) devBox(g, a[1], a[2], a[3], a[4], acc);
      else devBox(g, a[1], a[2], img.width || 0, img.height || 0, acc);
    });
    inGroup++;
    curAcc = acc;
    try { fn(); } finally { curAcc = outer; inGroup--; for (const k in saved) g[k] = saved[k]; }
    if (outer && isFinite(acc.x0)) {   // a group inside a group grows its parent's box too
      outer.x0 = Math.min(outer.x0, acc.x0); outer.y0 = Math.min(outer.y0, acc.y0); outer.x1 = Math.max(outer.x1, acc.x1); outer.y1 = Math.max(outer.y1, acc.y1);
    }
    return isFinite(acc.x0) ? acc : null;
  }
  const KE = {
    /** An editable group: everything `draw(p, tt)` paints moves, scales, turns and retimes together.
     *  def: {label, t0, t1, x, y (the pivot), ...any props the drawing reads from p}. tt is the time to
     *  animate with (shifted when the user retimes the group). Call it every frame; KE hides it outside t0..t1. */
    group(g, id, t, def, draw) {
      KE.one(g, id, t, def, draw);
      // copies the person pasted: drawn again by the same code, each with edits of its own (id~n)
      const cl = (edits[id] && edits[id].clones) || [];
      for (const c of cl) KE.one(g, id + '~' + c, t, Object.assign({}, def, { label: (def.label || id) + ' ' + c }), draw, id);
    },
    one(g, id, t, def, draw, base) {
      const e = editsAt(id, t);
      const t0 = e.t0 ?? def.t0 ?? -Infinity, t1 = e.t1 ?? def.t1 ?? Infinity;
      if (t < t0 || t >= t1) return;
      const tt = (def.t0 !== undefined && e.t0 !== undefined) ? t - e.t0 + def.t0 : t;
      const p = Object.assign({}, def, e);
      if ((e.num !== undefined || e.prog !== undefined) && p.text !== undefined) p.text = numText(e, p.text);
      const ox = def.ox ?? def.x ?? 0, oy = def.oy ?? def.y ?? 0;
      // anchor point: the element turns and grows about its pivot moved by (ax, ay)
      const qx = ox + (e.ax || 0), qy = oy + (e.ay || 0);
      PIVOT[id] = [qx, qy];
      g.save();
      const ps = depthShift(e, g.canvas.width, g.canvas.height);
      if (ps) g.translate(ps[0], ps[1]);
      applyPm(g, e);
      g.translate(qx + (e.dx || 0), qy + (e.dy || 0));
      if (e.rot) g.rotate(e.rot * Math.PI / 180);
      const s = e.scale ?? 1;
      if (s !== 1) g.scale(s, s);
      g.translate(-qx, -qy);
      if (e.opacity !== undefined) g.globalAlpha *= e.opacity;
      const b = track(g, () => draw(p, tt), !!e.hidden);
      // how the text looks, so Linnea can write on the frame in the same letter
      const km = g.getTransform(), kk = Math.hypot(km.a, km.b);
      g.restore();
      if (AUD && !e.hidden) { AUD.called.add(id); if (b) AUD.painted.add(id); if (!userEdits[id]) AUD.texts.set(id, [def.label || id, p.text]); }
      if (b) BOXES.push({ id, label: def.label || p.text || id, x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0, t0: def.t0, t1: def.t1, kind: p.text !== undefined ? 'text' : 'group', px: qx, py: qy, text: p.text, src: def.text, edited: !!userEdits[id], hidden: !!e.hidden, ...(base ? { clone: base } : {}),
        ...(p.text !== undefined ? { look: { font: `${p.italic ? 'italic ' : ''}${p.weight || 800} ${p.size || 64}px ${p.font || FONT}`, k: kk, fill: p.color || '#fff', stroke: p.stroke || '', sw: p.strokeWidth || (p.size || 64) * 0.12, align: p.align || 'center', lh: (p.size || 64) * (p.lineHeight || 1.15) } } : {}) });
    },
    /** A library puppet, editable like any element (move, size, turn, retime) plus its params and states.
     *  def: {use: 'pencil', x, y (centre), scale, t0, t1, params: {...}, states: [{state, t0}] (puppet seconds
     *  from t0), label}. The user's edits may change params and states too. */
    puppet(g, id, t, def) {
      const pd = puppetDef(def.use);
      const e = edits[id] || {};
      const sc = def.scale ?? 1, w = (pd ? pd.w : 200) * sc, h = (pd ? pd.h : 200) * sc;
      // x, y place the puppet's pivot: the centre of its box unless the puppet names another point
      const pv = pd && Array.isArray(pd.pivot) && pd.pivot.length === 2 ? pd.pivot : null;
      const px = pv ? pv[0] * sc : w / 2, py = pv ? pv[1] * sc : h / 2;
      const x = def.x ?? 0, y = def.y ?? 0;
      const params = Object.assign({}, def.params, e.params), states = e.states || def.states;
      let pt = null;   // the puppet's own clock at this frame, as it was drawn
      KE.group(g, id, t, Object.assign({ label: (pd && pd.label) || def.use, x, y }, def), (p, tt) => {
        pt = tt - (def.t0 || 0);
        g.save(); g.translate(x - px, y - py);
        quietText++;
        try { drawPuppet(g, def.use, params, pt, states, w, h); } finally { quietText--; }
        g.restore();
      });
      if (pt !== null) for (const b of BOXES) if (b.id === id || b.clone === id) { b.kind = 'puppet'; b.puppet = def.use; b.params = params; b.states = states || []; b.pt = pt; }
    },
    /** An editable text with an optional box behind it. def: {text, x, y, size, weight, font, color,
     *  align, stroke, strokeWidth, shadow, bg, border, borderWidth, pad, radius, t0, t1, label}. */
    text(g, id, t, def) {
      KE.group(g, id, t, def, p => { quietText++; try {
        const size = p.size || 64;
        g.save();
        g.font = `${p.italic ? 'italic ' : ''}${p.weight || 800} ${size}px ${p.font || FONT}`;
        g.textAlign = p.align || 'center'; g.textBaseline = 'middle';
        const lines = String(p.text ?? '').split('\n'), lh = size * (p.lineHeight || 1.15);
        const w = Math.max(...lines.map(l => g.measureText(l).width)), h = lh * lines.length;
        const pad = p.pad ?? (p.bg || p.border ? size * 0.4 : 0);
        const bx = p.align === 'left' ? p.x - pad : p.align === 'right' ? p.x - w - pad : p.x - w / 2 - pad;
        if (p.bg || p.border) {
          g.beginPath(); g.roundRect(bx, p.y - h / 2 - pad, w + 2 * pad, h + 2 * pad, p.radius ?? 8);
          if (p.bg) { g.fillStyle = p.bg; g.fill(); }
          if (p.border) { g.strokeStyle = p.border; g.lineWidth = p.borderWidth || 4; g.stroke(); }
        }
        if (p.shadow) { g.shadowColor = p.shadow; g.shadowBlur = size * 0.25; }
        lines.forEach((ln, i) => {
          const y = p.y + (i - (lines.length - 1) / 2) * lh;
          if (p.stroke) { g.lineJoin = 'round'; g.lineWidth = p.strokeWidth || size * 0.12; g.strokeStyle = p.stroke; g.strokeText(ln, p.x, y); }
          g.fillStyle = p.color || '#fff'; g.fillText(ln, p.x, y);
        });
        g.restore();
      } finally { quietText--; } });
    },
    /** One editable value: KE.v('title', 'color', '#fff') returns the user's choice or the default. */
    v(id, key, def) { const e = edits[id]; return e && e[key] !== undefined ? e[key] : def; },
    /** How open a talking mouth is at film second t (0..1, from audio/mouth.json; 0 without it). */
    mouth: t => mouthAt(t),
    /** 1 while the eyes are shut in a natural blink rhythm (seed: any number, one per character). */
    blink: (t, seed) => blinkAt(t, seed ?? 1),
    setEdits(e) { userEdits = e || {}; relang(); },
    getEdits() { return userEdits; },
    /** Show the film in a language from tweaks.json `langs` ('' = the original). `texts` replaces that
     *  language's texts without a reload (the app passes them while you translate). */
    setLang(code, texts) { lang = code || ''; if (lang && texts) langs[lang] = Object.assign({}, langs[lang], { texts }); relang(); },
    get lang() { return lang; },
  };
  window.KE = KE;

  // Text drawn without KE is still editable: each fillText on the film's canvas becomes an element
  // keyed by its text (move, scale, turn, hide, re-type, recolour). Its box behind it does not move.
  (function () {
    const P = CanvasRenderingContext2D.prototype, ft = P.fillText, st = P.strokeText;
    const main = c => c === target();
    // text drawn by the film's code, animated part by part (letters, words) like the text layers. The
    // element's own `split` wins; else edits['ws:caption'].split for the words the narration says (window.TIMINGS of
    // films made with the film template). Its clock starts at the element's t0, or when the word is said (base 'word'), or when its
    // phrase starts (base 'phrase'). A word the phrase on screen does not say is drawn as it is.
    const norm = s => String(s).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    function voiceOf(text) {
      const T = window.TIMINGS, list = Array.isArray(T) ? T : T && typeof T === 'object' ? Object.values(T) : null;
      if (!list) return null;
      let fr = null;
      for (const f of list) if (f && f.words && f.start !== undefined && f.start <= curT + 1e-6 && (!fr || f.start > fr.start)) fr = f;
      if (!fr) return null;
      const k = norm(text);
      if (!k) return null;
      const ws = fr.words.filter(w => norm(w.w ?? w.word ?? w.text ?? '') === k);
      if (!ws.length) return null;
      const ja = ws.filter(w => (w.s ?? w.start) <= curT + 1e-6);
      const w = ja.length ? ja[ja.length - 1] : ws[0];
      return { s: w.s ?? w.start, start: fr.start };
    }
    function splitAuto(g, orig, txt, x, y, sp, lt) {
      const by = sp.by === 'word' || sp.by === 'line' ? sp.by : 'char';
      const size = +((g.font.match(/(\d+(?:\.\d+)?)px/) || [0, 16])[1]);
      const all = String(txt), lw = g.measureText(all).width, al = sideOf(g);
      const x0 = al === 'center' ? x - lw / 2 : al === 'right' ? x - lw : x;
      const pieces = by === 'line' ? [all] : by === 'word' ? all.split(/(\s+)/) : Array.from(all);
      const parts = []; let before = '';
      for (const pc of pieces) { if (pc && !/^\s+$/.test(pc)) parts.push([pc, x0 + g.measureText(before).width, g.measureText(pc).width]); before += pc; }
      const n = parts.length;
      const dur = Math.max(0.01, sp.dur ?? 0.5), stagger = Math.max(0, sp.stagger ?? (by === 'char' ? 0.03 : 0.08)), start = sp.start || 0;
      let turn = parts.map((_, i) => i);
      if (sp.order === 'reverse') turn = turn.map(i => n - 1 - i);
      else if (sp.order === 'center') turn = turn.map(i => Math.round(Math.abs(i - (n - 1) / 2)));
      const anim = SPLIT_ANIMS.includes(sp.anim) ? sp.anim : 'rise';
      parts.forEach(([pc, px, pw], i) => {
        const k = clamp((lt - start - turn[i] * stagger) / dur, 0, 1);
        if (k <= 0) return;
        const e = 1 - Math.pow(1 - k, 3);
        g.save();
        g.globalAlpha *= anim === 'pop' || anim === 'spin' ? Math.min(1, k * 2) : e;
        g.translate(px + pw / 2, y);
        if (anim === 'rise') g.translate(0, (1 - e) * size * 0.6);
        else if (anim === 'drop') g.translate(0, -(1 - e) * size * 0.6);
        else if (anim === 'slide') g.translate((1 - e) * size * 0.8, 0);
        else if (anim === 'pop') { const b = EASE.back(k); g.scale(0.2 + 0.8 * b, 0.2 + 0.8 * b); }
        else if (anim === 'spin') { g.rotate(-(1 - e) * Math.PI / 2); g.scale(0.4 + 0.6 * e, 0.4 + 0.6 * e); }
        else if (anim === 'blur' && k < 1) g.filter = `blur(${((1 - e) * 12).toFixed(2)}px)`;
        else if (anim === 'wave') g.translate(0, (1 - e) * size * 0.4 + Math.sin((lt - turn[i] * stagger) * 5) * size * 0.08);
        g.textAlign = 'center';
        orig.call(g, pc, 0, 0);
        g.restore();
      });
    }
    function auto(orig, isFill) {
      return function (text, x, y, mw) {
        if (quietText || !main(this.canvas)) return orig.apply(this, arguments);
        const id = 'txt:' + String(text).slice(0, 48);
        const e = edits[id] ? editsAt(id, curT) : null;
        if (e && ((e.t0 !== undefined && curT < e.t0) || (e.t1 !== undefined && curT >= e.t1))) return;
        let txt = e && e.text !== undefined ? e.text : text;
        if (e && (e.num !== undefined || e.prog !== undefined)) txt = numText(e, txt);
        const qx = x + ((e && e.ax) || 0), qy = y + ((e && e.ay) || 0);
        PIVOT[id] = [qx, qy];
        this.save();
        if (e) {
          const ps = depthShift(e, this.canvas.width, this.canvas.height);
          if (ps) this.translate(ps[0], ps[1]);
          applyPm(this, e);
          this.translate(qx + (e.dx || 0), qy + (e.dy || 0));
          if (e.rot) this.rotate(e.rot * Math.PI / 180);
          if (e.scale && e.scale !== 1) this.scale(e.scale, e.scale);
          this.translate(-qx, -qy);
          if (e.opacity !== undefined) this.globalAlpha *= e.opacity;
          if (isFill && e.color) this.fillStyle = e.color;
        }
        // animated by parts?
        let sp = e && e.split && e.split.by ? e.split : null, lt = 0;
        const leg = !sp && edits['ws:caption'] && edits['ws:caption'].split;
        if (sp || leg) {
          const f = voiceOf(text);
          if (sp) lt = e.t0 !== undefined ? curT - e.t0 : f ? curT - (sp.base === 'phrase' ? f.start : f.s) : Infinity;
          else if (f) { sp = leg; lt = curT - (leg.base === 'phrase' ? f.start : f.s); }
        }
        // hidden: not drawn, still measured below so Linnea can show where it is
        const r = e && e.hidden ? undefined : sp && lt !== Infinity ? splitAuto(this, orig, txt, x, y, sp, lt) : mw === undefined ? orig.call(this, txt, x, y) : orig.call(this, txt, x, y, mw);
        if (isFill) {
          const acc = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
          textBox(this, txt, x, y, acc);
          const km = this.getTransform(), fz = +((this.font.match(/(\d+(?:\.\d+)?)px/) || [0, 16])[1]);
          if (isFinite(acc.x0) && !BOXES.some(b => b.id === id)) BOXES.push({ id, label: String(text), x: acc.x0, y: acc.y0, w: acc.x1 - acc.x0, h: acc.y1 - acc.y0, kind: 'auto', px: qx, py: qy, text: txt, src: String(text), edited: !!userEdits[id], hidden: !!(e && e.hidden),
            look: { font: this.font, k: Math.hypot(km.a, km.b), fill: typeof this.fillStyle === 'string' ? this.fillStyle : '#fff', stroke: '', sw: 0, align: sideOf(this), lh: fz * 1.2 } });
        }
        this.restore();
        return r;
      };
    }
    P.fillText = auto(ft, true);
    P.strokeText = auto(st, false);
  })();

  // Pictures and shapes drawn without an element are editable too, so nothing on the frame is stuck: each
  // drawImage outside el() is an element `img:<file>#n` (the n-th time that file is drawn in the frame), each
  // filled or stroked shape `shape:<scene>:<colour>#n`. They move, scale, turn, fade, hide and retime like any
  // element. A shape over most of the frame is a background and stays as it is. An el() is still the right
  // way: it keeps the parts of one thing together and gives it a name.
  let LOOSE_N = {}, LOOSE_SCENE = '';
  window.VH2D_looseReset = () => {
    LOOSE_N = {};
    let sc = window.VH_SCENES;
    try { if (typeof sc === 'function') sc = sc(); } catch (e) { sc = null; }
    const s0 = Array.isArray(sc) ? (sc.find(x => curT >= (x.t0 ?? 0) && curT < (x.t1 ?? Infinity)) || sc.filter(x => curT >= (x.t0 ?? 0)).pop()) : null;
    LOOSE_SCENE = s0 && s0.name ? String(s0.name) : '';
  };
  (function () {
    const P = CanvasRenderingContext2D.prototype;
    const main = c => c === target();
    const O = {};
    for (const n of ['beginPath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'closePath', 'fill', 'stroke', 'fillRect', 'strokeRect', 'drawImage']) if (P[n]) O[n] = P[n];
    let path = [];   // the loose path being built: [op, args, matrix]
    const loose = g => !inGroup && !AUD_RUN && main(g.canvas);
    for (const n of ['moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'closePath']) {
      if (!O[n]) continue;
      P[n] = function () { if (loose(this) && path.length < 4000) path.push([n, Array.from(arguments), this.getTransform()]); return O[n].apply(this, arguments); };
    }
    P.beginPath = function () { if (loose(this)) path = []; return O.beginPath.apply(this, arguments); };
    const pt = (m, x, y, acc) => { const X = m.a * x + m.c * y + m.e, Y = m.b * x + m.d * y + m.f; acc.x0 = Math.min(acc.x0, X); acc.y0 = Math.min(acc.y0, Y); acc.x1 = Math.max(acc.x1, X); acc.y1 = Math.max(acc.y1, Y); };
    function pathBox(ops) {
      const acc = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const [n, a, m] of ops) {
        if (n === 'arc') { pt(m, a[0] - a[2], a[1] - a[2], acc); pt(m, a[0] + a[2], a[1] + a[2], acc); }
        else if (n === 'ellipse') { pt(m, a[0] - a[2], a[1] - a[3], acc); pt(m, a[0] + a[2], a[1] + a[3], acc); }
        else if (n === 'rect' || n === 'roundRect') { pt(m, a[0], a[1], acc); pt(m, a[0] + a[2], a[1] + a[3], acc); }
        else for (let i = 0; i + 1 < a.length; i += 2) if (n !== 'arcTo' || i < 4) pt(m, a[i], a[i + 1], acc);
      }
      return acc;
    }
    const colour = v => (typeof v === 'string' ? v.replace(/\s+/g, '') : 'pattern');
    // the element of this paint: its id, its edits at this second and the matrix that moves it about its box
    function element(g, id, acc, label) {
      if (!isFinite(acc.x0)) return null;
      const W = g.canvas.width, H = g.canvas.height;
      const e = edits[id] ? editsAt(id, curT) : null;
      let m = null;
      if (e) {
        const cx = (acc.x0 + acc.x1) / 2 + (e.ax || 0), cy = (acc.y0 + acc.y1) / 2 + (e.ay || 0);
        m = new DOMMatrix().translate(cx + (e.dx || 0), cy + (e.dy || 0));
        if (e.rot) m = m.rotate(e.rot);
        if (e.scale && e.scale !== 1) m = m.scale(e.scale, e.scale);
        m = m.translate(-cx, -cy);
        if (e._pm) m = e._pm.multiply(m);
        const ps = depthShift(e, W, H);
        if (ps) m = new DOMMatrix().translate(ps[0], ps[1]).multiply(m);
      }
      if (!BOXES.some(b => b.id === id)) {
        // the box where it is now, moved by its edits
        const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        const I = m || new DOMMatrix();
        for (const [x, y] of [[acc.x0, acc.y0], [acc.x1, acc.y0], [acc.x0, acc.y1], [acc.x1, acc.y1]]) pt(I, x, y, b);
        BOXES.push({ id, label, x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0, kind: 'auto', px: (acc.x0 + acc.x1) / 2 + ((e && e.ax) || 0), py: (acc.y0 + acc.y1) / 2 + ((e && e.ay) || 0), edited: !!userEdits[id], hidden: !!(e && e.hidden), loose: true });
      }
      void W; void H;
      return e ? { e, m } : { e: null, m: null };
    }
    const off = e => e && ((e.t0 !== undefined && curT < e.t0) || (e.t1 !== undefined && curT >= e.t1));
    function paintPath(kind) {
      return function () {
        if (!loose(this)) return O[kind].apply(this, arguments);
        const viaPath2D = typeof Path2D !== 'undefined' && arguments[0] instanceof Path2D;
        const acc = viaPath2D ? null : pathBox(path);
        if (!acc || !isFinite(acc.x0)) return O[kind].apply(this, arguments);
        const W = this.canvas.width, H = this.canvas.height;
        if ((acc.x1 - acc.x0) * (acc.y1 - acc.y0) > W * H * 0.8) return O[kind].apply(this, arguments);   // a background
        if (kind === 'stroke') { const lw = (this.lineWidth || 1) / 2; acc.x0 -= lw; acc.y0 -= lw; acc.x1 += lw; acc.y1 += lw; }
        const c = colour(kind === 'fill' ? this.fillStyle : this.strokeStyle);
        const k = LOOSE_SCENE + ':' + c;
        const n = LOOSE_N[k] = (LOOSE_N[k] ?? -1) + 1;
        const id = 'shape:' + k + '#' + n;
        const el = element(this, id, acc, (kind === 'fill' ? 'Shape ' : 'Line ') + c + (n ? ' ' + (n + 1) : ''));
        if (!el || !el.e) return O[kind].apply(this, arguments);
        if (el.e.hidden || off(el.e)) return;
        // drawn again, moved: the path is built anew under the edit's matrix
        const cur = this.getTransform(), args = arguments;
        this.save();
        if (el.e.opacity !== undefined) this.globalAlpha *= el.e.opacity;
        O.beginPath.call(this);
        for (const [op, a, m] of path) { this.setTransform(el.m.multiply(m)); O[op].apply(this, a); }
        this.setTransform(el.m.multiply(cur));
        const r = O[kind].apply(this, args);
        this.restore();
        return r;
      };
    }
    P.fill = paintPath('fill');
    P.stroke = paintPath('stroke');
    function paintRect(kind) {
      return function (x, y, w, h) {
        if (!loose(this)) return O[kind].apply(this, arguments);
        const acc = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
        devBox(this, x, y, w, h, acc);
        const W = this.canvas.width, H = this.canvas.height;
        if ((acc.x1 - acc.x0) * (acc.y1 - acc.y0) > W * H * 0.8) return O[kind].apply(this, arguments);
        const c = colour(kind === 'fillRect' ? this.fillStyle : this.strokeStyle);
        const k = LOOSE_SCENE + ':' + c;
        const n = LOOSE_N[k] = (LOOSE_N[k] ?? -1) + 1;
        const id = 'shape:' + k + '#' + n;
        const el = element(this, id, acc, 'Box ' + c + (n ? ' ' + (n + 1) : ''));
        if (!el || !el.e) return O[kind].apply(this, arguments);
        if (el.e.hidden || off(el.e)) return;
        this.save();
        if (el.e.opacity !== undefined) this.globalAlpha *= el.e.opacity;
        this.setTransform(el.m.multiply(this.getTransform()));
        const r = O[kind].apply(this, arguments);
        this.restore();
        return r;
      };
    }
    P.fillRect = paintRect('fillRect');
    P.strokeRect = paintRect('strokeRect');
    P.drawImage = function (img) {
      if (!loose(this)) return O.drawImage.apply(this, arguments);
      const a = arguments, acc = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      if (a.length >= 9) devBox(this, a[5], a[6], a[7], a[8], acc);
      else if (a.length >= 5) devBox(this, a[1], a[2], a[3], a[4], acc);
      else devBox(this, a[1], a[2], img.naturalWidth || img.videoWidth || img.width || 0, img.naturalHeight || img.videoHeight || img.height || 0, acc);
      const src = String(img.currentSrc || img.src || '').split(/[?#]/)[0].split('/').pop() || (img.tagName ? img.tagName.toLowerCase() : 'picture');
      const k = 'img:' + src;
      const n = LOOSE_N[k] = (LOOSE_N[k] ?? -1) + 1;
      const id = k + (n ? '#' + n : '');
      const el = element(this, id, acc, src + (n ? ' ' + (n + 1) : ''));
      if (!el || !el.e) return O.drawImage.apply(this, arguments);
      if (el.e.hidden || off(el.e)) return;
      this.save();
      if (el.e.opacity !== undefined) this.globalAlpha *= el.e.opacity;
      this.setTransform(el.m.multiply(this.getTransform()));
      const r = O.drawImage.apply(this, arguments);
      this.restore();
      return r;
    };
  })();

  // ---- the editability check (hub_live and the app run it) ----
  // KE_AUDIT(times) draws those seconds and returns, for each, the boxes of paint no element owns: shapes,
  // lines and pictures drawn outside el() / KE.group / KE.text / KE.puppet, which the person cannot select in
  // Linnea's Layers. Text needs no element (it becomes one by itself), and a fill over most of the frame is a
  // background, so neither counts. The film's context is watched only while the check runs.
  // KE_LIST(times): every element the frames at those seconds show, as hub_elements gives it to an agent: id,
  // label, kind, where its box is when first seen, the seconds it was seen, and whether it is a copy, drawn
  // outside el() (loose) or already edited.
  window.KE_LIST = async function (times) {
    const cv = target();
    const map = new Map();
    for (const t of times || []) {
      try { const r = window.renderOut(t); if (r && r.then) await r; } catch (e) { continue; }
      for (const b of BOXES) {
        let m = map.get(b.id);
        if (!m) {
          m = { id: b.id, label: b.label, kind: b.kind, box: [b.x, b.y, b.w, b.h].map(Math.round), at: t, first: t, last: t };
          if (b.text !== undefined) m.text = b.text;
          if (b.clone) m.copyOf = b.clone;
          if (b.loose) m.loose = true;
          if (b.puppet) m.puppet = b.puppet;
          if (userEdits[b.id]) m.edits = userEdits[b.id];
          map.set(b.id, m);
        }
        m.last = t;
      }
    }
    return { W: cv ? cv.width : 0, H: cv ? cv.height : 0, elements: [...map.values()] };
  };
  // what an audit saw of the elements: called each frame, painted something, and their texts
  let AUD = null;
  let AUD_RUN = false;   // while the check runs, paint outside elements is measured as it is, not taken over
  // the starter film's and the starter design's placeholder words (library/film-template, library/design-template):
  // left in, they are not part of the film
  const TEMPLATE_TEXTS = ['start here', 'edit film.js, the preview reloads', 'edit film.cpp, the preview reloads', 'one idea', 'per scene', 'on the word', 'your headline here', 'a short line that says why it matters', '@yourhandle'];
  window.KE_AUDIT = async function (times) {
    const cv = target();
    if (!cv || typeof window.renderOut !== 'function') return null;
    const g0 = cv.getContext('2d'), W = cv.width, H = cv.height, area = W * H;
    const box = () => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    let path = box(), loose = [];
    const add = acc => {
      if (!isFinite(acc.x0)) return;
      const x0 = Math.max(0, acc.x0), y0 = Math.max(0, acc.y0), x1 = Math.min(W, acc.x1), y1 = Math.min(H, acc.y1);
      if (x1 - x0 < 1 && y1 - y0 < 1) return;
      if ((x1 - x0) * (y1 - y0) > area * 0.8) return;
      loose.push([x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)]);
    };
    const pts = (g, list) => { for (let i = 0; i + 1 < list.length; i += 2) devBox(g, list[i], list[i + 1], 0, 0, path); };
    const spy = {
      beginPath: () => { path = box(); },
      rect: (g, [x, y, w, h]) => devBox(g, x, y, w, h, path),
      roundRect: (g, [x, y, w, h]) => devBox(g, x, y, w, h, path),
      arc: (g, [x, y, r]) => devBox(g, x - r, y - r, 2 * r, 2 * r, path),
      ellipse: (g, [x, y, rx, ry]) => devBox(g, x - rx, y - ry, 2 * rx, 2 * ry, path),
      moveTo: (g, a) => pts(g, a), lineTo: (g, a) => pts(g, a), quadraticCurveTo: (g, a) => pts(g, a), bezierCurveTo: (g, a) => pts(g, a), arcTo: (g, a) => pts(g, [a[0], a[1], a[2], a[3]]),
      fill: (g, a) => { if (!a.length || typeof a[0] === 'string') add(path); },
      stroke: (g, a) => { if (!a.length) add(path); },
      fillRect: (g, [x, y, w, h]) => { const b = box(); devBox(g, x, y, w, h, b); add(b); },
      strokeRect: (g, [x, y, w, h]) => { const b = box(); devBox(g, x, y, w, h, b); add(b); },
      drawImage: (g, a) => {
        const im = a[0], b = box();
        if (a.length >= 9) devBox(g, a[5], a[6], a[7], a[8], b);
        else if (a.length >= 5) devBox(g, a[1], a[2], a[3], a[4], b);
        else devBox(g, a[1], a[2], im.naturalWidth || im.videoWidth || im.width || 0, im.naturalHeight || im.videoHeight || im.height || 0, b);
        add(b);
      },
    };
    // on the context itself: KE.group puts the methods it measures back as its own, which would hide a spy
    // on the prototype
    const own = {};
    for (const [n, f] of Object.entries(spy)) {
      own[n] = Object.getOwnPropertyDescriptor(g0, n);
      const orig = g0[n];
      g0[n] = function () { if (!inGroup) { try { f(this, arguments); } catch (e) { /* only a measurement */ } } return orig.apply(this, arguments); };
    }
    const frames = [], ids = new Set();
    AUD = { called: new Set(), painted: new Set(), texts: new Map() };
    AUD_RUN = true;
    try {
      for (const t of times || []) {
        loose = [];
        try { const r = window.renderOut(t); if (r && r.then) await r; } catch (e) { continue; }
        BOXES.forEach(b => ids.add(b.id));
        // overlapping boxes become one; specks left alone
        const merged = [];
        for (const b of loose.sort((p, q) => q[2] * q[3] - p[2] * p[3])) {
          const m = merged.find(c => b[0] < c[0] + c[2] + 8 && c[0] < b[0] + b[2] + 8 && b[1] < c[1] + c[3] + 8 && c[1] < b[1] + b[3] + 8);
          if (m) { const x1 = Math.max(m[0] + m[2], b[0] + b[2]), y1 = Math.max(m[1] + m[3], b[1] + b[3]); m[0] = Math.min(m[0], b[0]); m[1] = Math.min(m[1], b[1]); m[2] = x1 - m[0]; m[3] = y1 - m[1]; }
          else merged.push(b.slice());
        }
        const keep = merged.filter(b => b[2] * b[3] <= area * 0.8 && (b[2] * b[3] >= area * 0.0004 || Math.max(b[2], b[3]) >= 24)).slice(0, 12).map(b => b.map(Math.round));
        const share = keep.reduce((n, b) => n + b[2] * b[3], 0) / area;
        frames.push({ t: Math.round(t * 100) / 100, loose: keep, share: Math.round(Math.min(1, share) * 1000) / 1000 });
      }
    } finally {
      for (const n of Object.keys(spy)) { if (own[n]) Object.defineProperty(g0, n, own[n]); else delete g0[n]; }
    }
    const aud = AUD; AUD = null; AUD_RUN = false;
    // elements that never drew a thing at any checked second, and the starter's placeholders still on screen
    const empty = [...aud.called].filter(id => !aud.painted.has(id) && !userEdits[id]).map(id => ({ id, label: (aud.texts.get(id) || [id])[0] }));
    const template = [...aud.texts].filter(([, v]) => typeof v[1] === 'string' && TEMPLATE_TEXTS.includes(v[1].trim().toLowerCase())).map(([id, v]) => ({ id, label: v[0], text: v[1] }));
    return { W, H, elements: ids.size, frames, empty, template };
  };
  let curT = 0;

  let wrapped = null, latest = null;
  function wrap() {
    const orig = window.renderOut;
    if (typeof orig !== 'function' || orig === wrapped) return;
    wrapped = function (t, again) {
      // only the newest frame asked for is drawn again once its pictures and video frames are in: an older
      // one coming back late would paint over it
      if (!again) latest = t; else if (t !== latest) return;
      BOXES.length = 0; curT = t;
      if (window.VH2D_looseReset) window.VH2D_looseReset();
      const r = orig(t);
      // a puppet first met in this frame may still be loading its pictures: wait, then draw the frame again
      const fin = () => { draw(t); if (pend > 0 && (again || 0) < 4) return whenSettled().then(() => wrapped(t, (again || 0) + 1)); };
      if (r && r.then) return r.then(fin);
      return fin() || r;
    };
    window.renderOut = wrapped;
  }
  wrap();
  let tries = 0; const iv = setInterval(() => { wrap(); if (++tries > 100) clearInterval(iv); }, 50);
  window.VH2D = { get: () => items, set: list => { items = list || []; return load(items); } };
})();
