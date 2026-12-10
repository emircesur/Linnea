// __TITLE__ — a design (post, cover, banner, carousel) written as code, for Linnea.
//
//   Size __W__x__H__ (__PRESET__). A design is a still picture, or several for a carousel: PAGE_COUNT pages,
//   and page i (0-based) is what window.renderOut(t) draws for any t in [i, i + 1). Linnea shows and exports
//   page i at t = i + 0.5. design_pages changes PAGE_COUNT; design_export writes PNG / JPG / WebP files.
//   window.READY = true  once every asset is loaded (pictures, fonts).
//
// RULE 1, never skipped: every visible thing (headline, text, card, shape, photo, logo, drawing, character)
// is drawn inside its own el(id, {label, ...}, draw) below (or KE.text / KE.puppet), with a readable English id
// and label that is unique across pages (p1-title, p2-title…). Anything drawn with raw canvas calls outside el()
// shows in the picture but NOT in Linnea's Layers panel, so the person cannot select, move, resize, retype
// or recolour it; hub_live lists it under checks.not_editable.
//
// RULE 2: the picture is a pure function of the page. No Date.now(), no unseeded Math.random() (use rand(seed)).
(function () {
  'use strict';
  const cv = document.getElementById('c'), g = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const PAGE_COUNT = __PAGES__;
  // sizes below are written for a 1080 px short side and scale with the canvas, so the same design can be
  // copied to another size (design_resize) and still fit
  const S = Math.min(W, H) / 1080;

  // ---- helpers -------------------------------------------------------------------------------------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const rand = s => { s = Math.sin(s * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };   // seeded, 0..1
  const font = (px, weight = 700, family = '"Segoe UI", system-ui, sans-serif') => `${weight} ${Math.round(px)}px ${family}`;
  // Text, wrapped to maxWidth when given; returns the height it took. lineHeight is a multiple of px.
  function text(str, x, y, { px = 72, weight = 800, color = '#fff', align = 'center', baseline = 'middle', maxWidth = 0, lineHeight = 1.15, family, alpha = 1 } = {}) {
    g.save(); g.globalAlpha = alpha; g.fillStyle = color; g.font = font(px, weight, family); g.textAlign = align; g.textBaseline = baseline;
    const lines = [];
    for (const para of String(str ?? '').split('\n')) {
      if (!maxWidth) { lines.push(para); continue; }
      let line = '';
      for (const word of para.split(' ')) {
        const next = line ? line + ' ' + word : word;
        if (line && g.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
      }
      lines.push(line);
    }
    const lh = px * lineHeight, top = baseline === 'middle' ? y - (lines.length - 1) * lh / 2 : y;
    lines.forEach((l, i) => g.fillText(l, x, top + i * lh));
    g.restore();
    return lines.length * lh;
  }
  function rect(x, y, w, h, r, color, alpha = 1) {
    g.save(); g.globalAlpha = alpha; g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.restore();
  }
  function circle(x, y, r, color) {
    g.save(); g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.restore();
  }
  function gradient(c1, c2, angle = 135, x = 0, y = 0, w = W, h = H) {
    const a = angle * Math.PI / 180, cx = x + w / 2, cy = y + h / 2, r = Math.hypot(w, h) / 2;
    const gr = g.createLinearGradient(cx - Math.cos(a) * r, cy - Math.sin(a) * r, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.save(); g.fillStyle = gr; g.fillRect(x, y, w, h); g.restore();
  }
  // Pictures: load them before READY (photos, logos, cut-outs). Put the files in the design folder.
  const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('cannot load ' + src)); i.src = src; });
  function cover(img, x = 0, y = 0, w = W, h = H, zoom = 1, r = 0) {        // draw like CSS object-fit: cover
    const s = Math.max(w / img.width, h / img.height) * zoom, dw = img.width * s, dh = img.height * s;
    g.save(); if (r) { g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); }
    g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); g.restore();
  }

  // Editable elements. el(id, def, draw): def = {label, x, y (pivot), text, color, ...}; draw(p) reads p
  // (def + the person's edits, so p.text / p.color are what they typed). The element belongs to the page
  // being drawn: Linnea fills in t0 / t1 of that page.
  let PAGE = 0, T = 0.5;
  const el = (id, def, draw) => window.KE ? window.KE.group(g, id, T, { t0: PAGE, t1: PAGE + 1, ...def }, draw) : draw(def, T);
  // Reusable drawings from the puppet library (puppet_list, then puppet_link copies one in):
  //   window.KE.puppet(g, 'logo-1', T, { use: 'heart', x: W / 2, y: H / 2, scale: 1, t0: PAGE, t1: PAGE + 1 });

  // ---- the pages -----------------------------------------------------------------------------------
  // PLACEHOLDERS: page 1 below only shows how el() works. Replace it with the design's own content and delete
  // every placeholder element you do not use (hub_live lists the ones left under checks.leftovers).
  const ACCENT = '#e9b84a';
  function cover1() {
    el('p1-background', { label: 'Background', x: W / 2, y: H / 2, color: '#151515' }, p => { g.fillStyle = p.color; g.fillRect(0, 0, W, H); });
    el('p1-accent', { label: 'Accent bar', x: W * 0.12 + 60 * S, y: H * 0.36 }, () => rect(W * 0.12, H * 0.36 - 6 * S, 120 * S, 12 * S, 6 * S, ACCENT));
    el('p1-headline', { label: 'Headline', x: W / 2, y: H * 0.48, text: 'Your headline here', color: '#ffffff' },
      p => text(p.text, W * 0.12, H * 0.42, { px: 104 * S, color: p.color, align: 'left', baseline: 'top', maxWidth: W * 0.76 }));
    el('p1-subline', { label: 'Subline', x: W / 2, y: H * 0.66, text: 'A short line that says why it matters', color: '#b9b9b9' },
      p => text(p.text, W * 0.12, H * 0.64, { px: 44 * S, weight: 500, color: p.color, align: 'left', baseline: 'top', maxWidth: W * 0.76 }));
    el('p1-handle', { label: 'Handle', x: W / 2, y: H - 90 * S, text: '@yourhandle', color: ACCENT },
      p => text(p.text, W * 0.12, H - 90 * S, { px: 36 * S, weight: 700, color: p.color, align: 'left' }));
  }
  // a page without its own code: a plain background the person can add layers on (Add panel)
  function blank(i) {
    el(`p${i + 1}-background`, { label: 'Background', x: W / 2, y: H / 2, color: '#151515' }, p => { g.fillStyle = p.color; g.fillRect(0, 0, W, H); });
  }
  const PAGES = [cover1];

  window.VH_SCENES = Array.from({ length: PAGE_COUNT }, (_, i) => ({ name: 'Page ' + (i + 1), t0: i, t1: i + 1 }));
  window.renderOut = function (t) {
    T = clamp(+t || 0, 0, PAGE_COUNT - 0.001);
    PAGE = Math.min(PAGE_COUNT - 1, Math.floor(T));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    (PAGES[PAGE] || blank)(PAGE);
  };

  (async () => {
    // const photo = await loadImage('photo.jpg');   (load pictures here, before READY)
    await document.fonts.ready;
    window.renderOut(0.5);
    window.READY = true;
  })();
})();
