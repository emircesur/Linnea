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
  // the biggest canvas, at w x h: {w, h, data (RGBA)}; null when the page has none
  function shot(a) {
    const c = [...document.querySelectorAll('canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0];
    if (!c || !c.width || !c.height) return null;
    const w = Math.max(1, Math.min(4096, Math.round(+a.w || c.width))), h = Math.max(1, Math.min(4096, Math.round(+a.h || c.height)));
    const s = document.createElement('canvas');
    s.width = w;
    s.height = h;
    const g = s.getContext('2d');
    g.drawImage(c, 0, 0, w, h);
    return { w, h, data: g.getImageData(0, 0, w, h).data }; // throws for a canvas holding pictures from another site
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
