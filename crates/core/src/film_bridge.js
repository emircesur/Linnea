// Linnea's link between a film page and the app around it. Film pages are served from their own origin (a port of
// their own), so the app cannot reach into the page and the page cannot reach the tools. The app asks through
// postMessage and this script answers for the page: draw a second, take edits and layers, report the boxes, the
// scenes, a puppet and a small picture of the frame. It does nothing in a page that is not inside the app (a render,
// a browser tab). The server puts it first in every film page it serves.
(function () {
  'use strict';
  if (window.parent === window || window.__linneaBridge) return;
  window.__linneaBridge = true;
  const up = window.parent;
  let home = null; // the app's origin, from its first question: answers and errors go only there

  const text = (e) => String((e && e.message) || e);
  const clone = (v) => { try { return JSON.parse(JSON.stringify(v === undefined ? null : v)); } catch (e) { return null; } };
  const boxes = () => (Array.isArray(window.KE_BOXES) ? clone(window.KE_BOXES) || [] : []);

  // One drawing at a time; a newer second takes the place of one that has not started, so the preview shows the
  // latest second however slow the page draws. Callers that need every second (the scan) wait for each one.
  let busy = false, next = null;
  const idle = [];
  function pump() {
    if (busy) return;
    if (!next) { idle.splice(0).forEach((f) => f()); return; }
    const job = next;
    next = null;
    busy = true;
    const done = () => { busy = false; pump(); };
    let r;
    try {
      if (typeof job.cam === 'boolean') window.VH2D_CAMERA_OFF = job.cam;
      r = window.renderOut(job.t);
    } catch (e) { job.no(e); done(); return; }
    Promise.resolve(r).then(() => job.ok(job.boxes ? boxes() : true), job.no).then(done, done);
  }
  function render(a) {
    return new Promise((ok, no) => {
      if (typeof window.renderOut !== 'function') { ok(null); return; }
      if (next) next.ok(null);
      next = { t: +a.t || 0, cam: a.cam, boxes: !!a.boxes, ok, no };
      pump();
    });
  }
  const whenIdle = () => (busy || next ? new Promise((ok) => idle.push(ok)) : Promise.resolve());

  function about() {
    let s = window.VH_SCENES;
    try { if (typeof s === 'function') s = s(); } catch (e) { s = null; }
    const KE = window.KE;
    return {
      ready: window.READY === true, renderOut: typeof window.renderOut === 'function', scenes: Array.isArray(s) ? clone(s) || [] : [],
      ke: !!KE, vh2d: !!(window.VH2D && window.VH2D.set), lang: !!(KE && KE.setLang), audit: typeof window.KE_AUDIT === 'function',
    };
  }
  function ready(a) {
    const until = Date.now() + Math.min(120000, +a.timeout || 30000);
    return new Promise((ok) => {
      const tick = () => (window.READY === true || Date.now() > until ? ok(about()) : setTimeout(tick, 60));
      tick();
    });
  }
  const biggest = () => [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0];
  // the biggest canvas, at w x h: {w, h, data (RGBA)}; null when the page has none
  function shot(a) {
    const c = biggest();
    if (!c || !c.width || !c.height) return null;
    const w = Math.max(1, Math.min(4096, Math.round(+a.w || c.width))), h = Math.max(1, Math.min(4096, Math.round(+a.h || c.height)));
    const s = document.createElement('canvas');
    s.width = w;
    s.height = h;
    const g = s.getContext('2d');
    g.drawImage(c, 0, 0, w, h);
    return { w, h, data: g.getImageData(0, 0, w, h).data }; // throws for a canvas holding pictures from another site
  }

  // A lighter preview: the biggest 2D canvas holds 1/2 or 1/4 of its pixels while the film's code still sees its full
  // size (width and height read the same, the context scales the drawing). Only for the live preview.
  let resHook = null;
  function res(a) {
    const s = [1, 0.5, 0.25].includes(+a.s) ? +a.s : 1;
    let h = resHook;
    if (!h) {
      if (s === 1) return true;
      const cv = biggest();
      if (!cv) return false;
      let g = null;
      try { g = cv.getContext('2d'); } catch (e) { /* a WebGL canvas */ }
      if (!g) return false;
      const P = HTMLCanvasElement.prototype;
      const dw = Object.getOwnPropertyDescriptor(P, 'width'), dh = Object.getOwnPropertyDescriptor(P, 'height');
      const set0 = g.setTransform.bind(g), get0 = g.getTransform.bind(g);
      h = { s: 1, W: cv.width, H: cv.height, g };
      h.background = () => { dw.set.call(cv, Math.max(1, Math.round(h.W * h.s))); dh.set.call(cv, Math.max(1, Math.round(h.H * h.s))); set0(h.s, 0, 0, h.s, 0, 0); };
      Object.defineProperty(cv, 'width', { configurable: true, get: () => h.W, set: (v) => { h.W = +v; h.background(); } });
      Object.defineProperty(cv, 'height', { configurable: true, get: () => h.H, set: (v) => { h.H = +v; h.background(); } });
      g.setTransform = function (a, b, c, d, e, f) {
        if (typeof a === 'object' && a) { b = a.b ?? a.m12; c = a.c ?? a.m21; d = a.d ?? a.m22; e = a.e ?? a.m41; f = a.f ?? a.m42; a = a.a ?? a.m11; }
        const k = h.s;
        return set0(a * k, b * k, c * k, d * k, e * k, f * k);
      };
      g.resetTransform = function () { return set0(h.s, 0, 0, h.s, 0, 0); };
      g.getTransform = function () { const m = get0(), k = h.s; return new DOMMatrix([m.a / k, m.b / k, m.c / k, m.d / k, m.e / k, m.f / k]); };
      resHook = h;
    }
    if (h.s === s) return true;
    // what was drawn keeps its place: the context's own transform is taken to the new scale
    const m = h.g.getTransform();
    h.s = s;
    h.background();
    h.g.setTransform(m);
    return true;
  }
  // the film's own letters: its @font-face rules, with full addresses, so the app can write and measure in them
  function fonts() {
    const rules = [];
    for (const ss of Array.from(document.styleSheets)) {
      let rs;
      try { rs = ss.cssRules; } catch (e) { continue; }
      const base = ss.href || document.baseURI;
      for (const r of Array.from(rs)) {
        if (!(r instanceof CSSFontFaceRule)) continue;
        rules.push(r.cssText.replace(/url\((["']?)([^)"']+)["']?\)/g, (m, q, u) => { try { return 'url("' + new URL(u, base).href + '")'; } catch (e) { return m; } }));
      }
    }
    return rules;
  }
  // a page opened for recording (?rec=1, by the app's SVG and Lottie exports): the server put the recorder in
  // (film_recorder.js) before the film's scripts
  const recPage = /(?:^|[?&])rec=1(?:&|$)/.test(location.search);
  const recorder = () => {
    const R = recPage && window.__wsRecorder;
    if (!R) throw new Error('not a recording page');
    return R;
  };
  // the @font-face rules of these families with their files put inline (data: URLs), so an SVG carries its letters
  async function fontsUsed(a) {
    const clean = (s) => String(s).replace(/["']/g, '').trim().toLowerCase();
    const want = new Set((Array.isArray(a.families) ? a.families : []).map(clean));
    const out = [];
    for (const sh of Array.from(document.styleSheets)) {
      let rules = [];
      try { rules = Array.from(sh.cssRules); } catch (e) { continue; }
      for (const r of rules) {
        if (!(r instanceof CSSFontFaceRule)) continue;
        const fam = r.style.getPropertyValue('font-family');
        if (!want.has(clean(fam))) continue;
        const m = /url\(["']?([^"')]+)["']?\)/.exec(r.style.getPropertyValue('src'));
        if (!m) continue;
        try {
          const url = new URL(m[1], sh.href || document.baseURI);
          if (url.origin !== location.origin) continue;   // only the film's own files
          const b = await (await fetch(url.href)).blob();
          const d = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsDataURL(b); });
          out.push("@font-face{font-family:'" + fam.replace(/["']/g, '') + "';src:url(" + d + ");font-weight:" + (r.style.getPropertyValue('font-weight') || 'normal') + ';font-style:' + (r.style.getPropertyValue('font-style') || 'normal') + '}');
        } catch (e) { /* that letter stays as the system's */ }
      }
    }
    return out.join('');
  }

  const ops = {
    ready,
    render,
    boxes: () => whenIdle().then(boxes),
    set: (a) => { for (const k of ['VH2D_PLAYING', 'VH2D_CAMERA_OFF']) if (k in a) window[k] = !!a[k]; return true; },
    edits: (a) => { if (window.KE && window.KE.setEdits) window.KE.setEdits(a.edits || {}); return true; },
    items: (a) => (window.VH2D && window.VH2D.set ? Promise.resolve(window.VH2D.set(a.items || [])).then(() => true) : false),
    lang: (a) => { if (window.KE && window.KE.setLang) window.KE.setLang(a.code || '', a.texts); return true; },
    audit: (a) => (typeof window.KE_AUDIT === 'function' ? Promise.resolve(window.KE_AUDIT(a.times || [])).then(clone) : null),
    puppet: (a) => (typeof window.KE_PUPPET === 'function' ? clone(window.KE_PUPPET(String(a.name || ''))) : null),
    shot: (a) => whenIdle().then(() => shot(a)),
    res: (a) => whenIdle().then(() => res(a)),
    fonts,
    timings: () => clone(window.TIMINGS),
    // the colour at x, y of the biggest canvas, [r, g, b]; null without a 2D canvas
    pixel: (a) => whenIdle().then(() => {
      const c = biggest();
      let g = null;
      try { g = c && c.getContext('2d'); } catch (e) { /* WebGL */ }
      if (!g) return null;
      const d = g.getImageData(Math.max(0, +a.x || 0), Math.max(0, +a.y || 0), 1, 1).data;
      return [d[0], d[1], d[2]];
    }),
    // what second t draws, written down by the recorder (a recording page only)
    record: (a) => {
      const R = recorder();
      return whenIdle().then(() => {
        R.start();
        return Promise.resolve().then(() => window.renderOut(+a.t || 0)).then(() => R.finish(), (e) => { R.finish(); throw e; });
      }).then(clone);
    },
    fonts_used: (a) => { recorder(); return fontsUsed(a); },
  };

  function send(m, to) {
    const msg = Object.assign({ linnea: 1 }, m);
    const buf = m.v && m.v.data instanceof Uint8ClampedArray ? [m.v.data.buffer] : [];
    try { up.postMessage(msg, to, buf); } catch (e) {
      try { up.postMessage(Object.assign({ linnea: 1 }, m, { v: clone(m.v) }), to); } catch (e2) { up.postMessage({ linnea: 1, re: m.re, ok: false, v: text(e2) }, to); }
    }
  }
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== up || !m || m.linnea !== 1 || typeof m.op !== 'string' || typeof m.id !== 'number') return;
    home = e.origin;
    const answer = (ok, v) => send({ re: m.id, ok, v }, e.origin);
    const op = Object.prototype.hasOwnProperty.call(ops, m.op) ? ops[m.op] : null;
    if (!op) { answer(false, 'no such request: ' + m.op); return; }
    let r;
    try { r = op(m.a && typeof m.a === 'object' ? m.a : {}); } catch (err) { answer(false, text(err)); return; }
    Promise.resolve(r).then((v) => answer(true, v), (err) => answer(false, text(err)));
  });
  // the page's errors, once the app is listening (the same ones it used to catch on the page itself)
  window.addEventListener('error', (e) => {
    if (home) send({ ev: 'error', v: { message: String(e.message || ''), file: String(e.filename || ''), line: e.lineno || 0 } }, home);
  });
})();
