// mg.js: the Motion Graphics kit for Linnea films (library/recipes/motion). Loaded before film.js.
//
//   const mg = MG.kit(g, el, { W, H });      // once, in film.js, after el() is defined
//   mg.bg(t, MG.C.ground);                    // a full-frame ground (the only paint allowed outside el())
//   mg.title('hook-title', t, { label: 'Title', text: 'Motion that\nmeans something', x: W / 2, y: 820, t0: 0.2, t1: 3 });
//   mg.shape('hero-dot', t, { label: 'Hero dot', kind: 'circle', x: W / 2, y: 1240, w: 220, color: MG.C.primary, t0: 0.6, t1: 3, enter: 'pop' });
//   mg.counter('stat', t, { label: 'Stat', text: '87%', x: W / 2, y: 900, t0: 3, t1: 6, at: 3.2, dur: 1.2 });
//   mg.wipe('wipe-1', t, { label: 'Wipe', at: 3, kind: 'bar', color: MG.C.primary });   // the scene changes at `at`
//
// Every component draws through el(), so each one is an element in Linnea's Layers panel: the person can move,
// resize, turn, re-type, recolour, hide and retime it, and the animation follows the new times. Every
// component is a pure function of t (no state, no Date.now, seeded randomness only).
//
// Timing (house.json): enter = outExpo, exit = inExpo, move = inOutCubic, ONE accent pop per scene = outBack or
// spring, linear only for lines drawing / counters / spins. Durations: snap 0.2 s, move 0.4 s, settle 0.6 s,
// transition 0.5 s, stagger 0.06 s; exits take 70 % of their entrance.
(function () {
  'use strict';
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const prog = (t, a, b) => (b <= a ? (t >= a ? 1 : 0) : clamp((t - a) / (b - a)));
  const rand = s => { s = Math.sin(s * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // ---- curves: all take x in 0..1 and give 0..1 (outBack, outElastic and spring overshoot on the way) ----
  const ease = {
    linear: x => clamp(x),
    inCubic: x => Math.pow(clamp(x), 3),
    outCubic: x => 1 - Math.pow(1 - clamp(x), 3),
    inOutCubic: x => (x = clamp(x)) < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2,
    outQuint: x => 1 - Math.pow(1 - clamp(x), 5),
    inExpo: x => (x = clamp(x)) === 0 ? 0 : Math.pow(2, 10 * x - 10),
    outExpo: x => (x = clamp(x)) === 1 ? 1 : 1 - Math.pow(2, -10 * x),
    inOutExpo: x => (x = clamp(x)) === 0 ? 0 : x === 1 ? 1 : x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2,
    outBack: (x, s = 1.6) => { x = clamp(x); return 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2); },
    outElastic: x => { x = clamp(x); return x === 0 ? 0 : x === 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3) + 1; },
    // a damped spring that has settled at x = 1: zeta 0.3 (bouncy) .. 1 (no overshoot), freq = wobbles over the span
    spring: (x, zeta = 0.45, freq = 2.2) => {
      x = clamp(x); if (x === 1) return 1;
      const w = 2 * Math.PI * freq, z = Math.min(zeta, 0.999), wd = w * Math.sqrt(1 - z * z);
      const v = 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + (z * w / wd) * Math.sin(wd * x));
      return v * (1 - Math.pow(x, 8)) + Math.pow(x, 8);   // lands exactly on 1 at the end of the span
    },
    steps: (x, n = 4) => Math.min(1, Math.floor(clamp(x) * n) / (n - 1 || 1)),
  };

  // ---- the house (house.json) ----
  const C = { ground: '#101014', paper: '#F4F1EA', ink: '#101014', primary: '#FF4D2E', secondary: '#2E5BFF',
              tertiary: '#FFC93C', mute: '#8A8A93', line: '#2A2A33', white: '#FFFFFF' };
  const D = { snap: 0.2, move: 0.4, settle: 0.6, transition: 0.5, stagger: 0.06, exit: 0.7, hold: 1.0 };
  const FONT = 'Inter, "Segoe UI", system-ui, sans-serif';
  const MONO = '"JetBrains Mono", ui-monospace, Consolas, monospace';

  function hex(c) {
    const h = String(c).replace('#', '');
    const f = h.length === 3 ? h.split('').map(x => x + x).join('') : h.slice(0, 6);
    return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) || 0);
  }
  const mix = (a, b, k) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(lerp(v, y[i], clamp(k))).toString(16).padStart(2, '0')).join(''); };

  /** Where an element is in its life at tt: k (0..1 entrance), out (0..1 exit), alive. def = {t0, t1, delay, inDur, outDur}.
   *  p = the def with the person's edits (p.t0 / p.t1 are the retimed values); tt is the time el() passes the draw. */
  function life(def, p, tt, inDur = D.settle, outDur = inDur * D.exit) {
    const shift = (p.t0 ?? def.t0 ?? 0) - (def.t0 ?? 0);
    const t0 = (def.t0 ?? 0) + (def.delay || 0), t1 = (p.t1 ?? def.t1 ?? Infinity) - shift;
    const k = prog(tt, t0, t0 + (def.inDur ?? inDur));
    const out = isFinite(t1) && def.exit !== 'none' ? prog(tt, t1 - (def.outDur ?? outDur), t1) : 0;
    return { k, out, t0, t1 };
  }

  /** Seconds of the n-th beat of a bed at `bpm` whose first beat is at `offset`: put hits on MG.beat(120, 0.25)(8). */
  const beat = (bpm, offset = 0) => n => offset + n * 60 / bpm;
  /** Rounds a time to a whole frame. */
  const frame = (t, fps = 30) => Math.round(t * fps) / fps;

  /** Loads every @font-face of the page (call before READY, so the first frame already has the house fonts). */
  async function ready() {
    const faces = [...(document.fonts || [])];
    await Promise.all(faces.map(f => f.load().catch(() => null)));
    if (document.fonts) await document.fonts.ready;
  }

  /** The components, bound to the film's canvas and its el(). */
  function kit(g, el, opts = {}) {
    const W = opts.W || g.canvas.width, H = opts.H || g.canvas.height;
    const font = (px, weight = 800, fam = FONT) => `${weight} ${Math.round(px)}px ${fam}`;

    // ---- a full-frame ground: allowed outside el() (Linnea ignores paint that fills the frame) ----
    function bg(t, color = C.ground) { if (window.LINNEA_ALPHA) return; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = color; g.fillRect(0, 0, W, H); g.restore(); }

    // ---- type: words rise out of a mask (default), or rise / scale / type / slide; they leave by `exit` ----
    // def: {label, text (\n for lines), x, y (block centre), t0, t1, size, weight, color, align ('center' | 'left' | 'right'),
    //       enter: 'mask' | 'rise' | 'scale' | 'type' | 'slide', exit: 'mask' | 'fade' | 'none', stagger (s per word),
    //       font: 'display' | 'mono' | a CSS family, tracking (em), lineHeight, mark: {word index, color} (a primary block behind one word)}
    function title(id, t, def) {
      const d = Object.assign({ size: 96, weight: 800, color: C.white, align: 'center', enter: 'mask', exit: 'mask', stagger: D.stagger, lineHeight: 1.04, tracking: -0.02 }, def);
      el(id, t, d, (p, tt) => {
        const L = life(d, p, tt, D.settle);
        const size = p.size, fam = p.font === 'mono' ? MONO : p.font && p.font !== 'display' ? p.font : FONT;
        g.save();
        g.font = font(size, p.weight, fam); g.textBaseline = 'middle'; g.textAlign = 'left';
        if ('letterSpacing' in g) g.letterSpacing = `${(p.tracking || 0) * size}px`;
        const lines = String(p.text ?? '').split('\n'), lh = size * p.lineHeight;
        const top = p.y - (lh * (lines.length - 1)) / 2;
        const space = g.measureText(' ').width;
        let wi = 0;
        lines.forEach((line, li) => {
          const words = line.split(' ').filter(Boolean), widths = words.map(w => g.measureText(w).width);
          const lw = widths.reduce((a, b) => a + b, 0) + space * Math.max(0, words.length - 1);
          let x = p.align === 'left' ? p.x : p.align === 'right' ? p.x - lw : p.x - lw / 2;
          const y = top + li * lh;
          words.forEach((w, i) => {
            const st = wi * (p.stagger || 0);
            const kin = prog(tt, L.t0 + st, L.t0 + st + (d.inDur ?? D.settle));
            const kout = isFinite(L.t1) && p.exit !== 'none' ? prog(tt, L.t1 - D.settle * D.exit + st * 0.5, L.t1 - D.settle * D.exit + st * 0.5 + D.settle * D.exit * 0.8) : 0;
            const ki = ease.outExpo(kin), ko = ease.inExpo(kout);
            if (p.mark && p.mark.word === wi) {   // the accent block behind one word wipes in after the word lands
              const km = ease.outExpo(prog(tt, L.t0 + st + D.move, L.t0 + st + D.move + D.move)) * (1 - ko);
              g.fillStyle = p.mark.color || C.primary;
              g.fillRect(x - size * 0.12, y - size * 0.55, (widths[i] + size * 0.24) * km, size * 1.1);
            }
            g.save();
            let dy = 0, alpha = 1, sc = 1, str = w;
            if (p.enter === 'mask' || p.exit === 'mask') { g.beginPath(); g.rect(x - size * 0.1, y - lh * 0.62, widths[i] + size * 0.2, lh * 1.24); g.clip(); }
            if (p.enter === 'mask') dy += (1 - ki) * lh * 1.1;
            else if (p.enter === 'rise') { dy += (1 - ki) * size * 0.5; alpha *= ki; }
            else if (p.enter === 'scale') { sc = lerp(0.6, 1, ease.outBack(kin, 1.4)); alpha *= ki; }
            else if (p.enter === 'slide') { g.translate((1 - ki) * W * 0.15, 0); alpha *= ki; }
            else if (p.enter === 'type') str = w.slice(0, Math.ceil(w.length * ease.linear(kin)));
            if (p.exit === 'mask') dy -= ko * lh * 1.1; else if (p.exit === 'fade') alpha *= 1 - ko;
            g.globalAlpha *= alpha; g.fillStyle = p.color;
            if (sc !== 1) { g.translate(x + widths[i] / 2, y); g.scale(sc, sc); g.translate(-(x + widths[i] / 2), -y); }
            if (str) g.fillText(str, x, y + dy);
            g.restore();
            x += widths[i] + space; wi++;
          });
        });
        g.restore();
      });
    }

    // ---- small mono label, uppercase, letter-spaced (units, captions of charts, section names) ----
    function label(id, t, def) {
      title(id, t, Object.assign({ size: 36, weight: 500, font: 'mono', tracking: 0.08, color: C.mute, enter: 'rise', exit: 'fade', stagger: 0.03 }, def,
        { text: String(def.text ?? '').toUpperCase() }));
    }

    // ---- shapes: rect, pill, circle, ring, line, plus, tri ----
    // def: {label, kind, x, y (centre), w, h, r (corner), color, stroke (line width for ring / line / plus), t0, t1,
    //       enter: 'scale' | 'pop' | 'draw' | 'wipe' | 'drop' | 'none', exit: 'scale' | 'wipe' | 'fade' | 'none', from (wipe side), spin (deg/s), angle,
    //       to: {x, y, w, h, at, dur, color} (one move to a second rest, inOutCubic)}
    function shape(id, t, def) {
      const d = Object.assign({ kind: 'rect', w: 200, h: def.w || 200, r: 0, color: C.primary, stroke: 24, enter: 'scale', exit: 'scale', from: 'left', angle: 0 }, def);
      el(id, t, d, (p, tt) => {
        const L = life(d, p, tt, d.enter === 'pop' ? D.settle : D.move);
        let x = p.x, y = p.y, w = p.w, h = p.h, color = p.color;
        if (p.to) {
          const km = ease.inOutCubic(prog(tt, p.to.at, p.to.at + (p.to.dur ?? D.move * 1.5)));
          x = lerp(x, p.to.x ?? x, km); y = lerp(y, p.to.y ?? y, km); w = lerp(w, p.to.w ?? w, km); h = lerp(h, p.to.h ?? h, km);
          if (p.to.color) color = mix(color, p.to.color, km);
        }
        const kin = p.enter === 'none' ? 1 : p.enter === 'pop' ? ease.spring(L.k, 0.42, 2) : ease.outExpo(L.k);
        const kout = p.exit === 'none' ? 0 : ease.inExpo(L.out);
        let sc = 1, alpha = 1, draw = 1, clipK = 1;
        if (p.enter === 'scale' || p.enter === 'pop') sc *= kin;
        if (p.enter === 'draw') draw = ease.outCubic(L.k);
        if (p.enter === 'wipe') clipK = kin;
        if (p.enter === 'drop') { y -= (1 - kin) * H * 0.4; alpha *= Math.min(1, L.k * 4); }
        if (p.exit === 'scale') sc *= 1 - kout; else if (p.exit === 'fade') alpha *= 1 - kout; else if (p.exit === 'wipe') clipK *= 1 - kout;
        if (sc <= 0.001 || alpha <= 0.001 || clipK <= 0.001 || draw <= 0.001) return;
        g.save();
        g.translate(x, y); g.rotate(((p.angle || 0) + (p.spin || 0) * (tt - L.t0)) * Math.PI / 180); g.scale(sc, sc);
        g.globalAlpha *= alpha;
        if (clipK < 1) {
          const dir = p.exit === 'wipe' && kout > 0 ? ({ left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[p.from] || 'right') : p.from;
          g.beginPath();
          if (dir === 'left') g.rect(-w / 2, -h / 2, w * clipK, h);
          else if (dir === 'right') g.rect(w / 2 - w * clipK, -h / 2, w * clipK, h);
          else if (dir === 'top') g.rect(-w / 2, -h / 2, w, h * clipK);
          else g.rect(-w / 2, h / 2 - h * clipK, w, h * clipK);
          g.clip();
        }
        g.fillStyle = color; g.strokeStyle = color; g.lineWidth = p.stroke; g.lineCap = 'round';
        g.beginPath();
        switch (p.kind) {
          case 'circle': g.arc(0, 0, w / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * draw); if (draw < 1) g.lineTo(0, 0); g.fill(); break;
          case 'ring': g.arc(0, 0, w / 2 - p.stroke / 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * draw); g.stroke(); break;
          case 'pill': g.roundRect(-w / 2, -h / 2, w * draw, h, Math.min(w, h) / 2); g.fill(); break;
          case 'line': g.moveTo(-w / 2, 0); g.lineTo(-w / 2 + w * draw, 0); g.stroke(); break;
          case 'plus': g.moveTo(-w / 2, 0); g.lineTo(-w / 2 + w * draw, 0); g.moveTo(0, -h / 2); g.lineTo(0, -h / 2 + h * draw); g.stroke(); break;
          case 'tri': g.moveTo(0, -h / 2); g.lineTo(w / 2, h / 2); g.lineTo(-w / 2, h / 2); g.closePath(); g.fill(); break;
          default: g.roundRect(-w / 2, -h / 2, w * draw, h, p.r || 0); g.fill();
        }
        g.restore();
      });
    }

    // ---- a number that counts to the number in its text ("87%", "$2.4M", "1,200 users"): the person can retype it ----
    // def: {label, text, x, y, t0, t1, at (start counting, default t0), dur (default 1.2 s), from (default 0), size, color, align}
    // The number is read with the separators of the text's language: a translation's own (textLang, "2,4 Mio. $" in
    // German is 2.4), else the film's (its <html lang>), so a translated counter counts to the same value.
    const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const numCache = {};
    function numberIn(s, loc) {
      let nf;
      try { nf = new Intl.NumberFormat(loc); } catch (e) { nf = new Intl.NumberFormat('en'); }
      const key = nf.resolvedOptions().locale;
      let sep = numCache[key];
      if (!sep) {
        const parts = nf.formatToParts(12345.6);
        sep = numCache[key] = { group: (parts.find(q => q.type === 'group') || {}).value ?? ',', decimal: (parts.find(q => q.type === 'decimal') || {}).value ?? '.' };
      }
      // a space-like group (French, Swedish...) also matches the plain and no-break spaces people type
      const spaced = /^\s$/.test(sep.group);
      const gp = spaced ? '[ \\u00a0\\u202f]' : escRe(sep.group);
      const m = s.match(new RegExp(`\\d(?:\\d|${gp}(?=\\d{3}))*(?:${escRe(sep.decimal)}\\d+)?`));
      if (!m) return null;
      const raw = m[0], gm = raw.match(new RegExp(gp)), dot = raw.indexOf(sep.decimal);
      const dec = dot >= 0 ? raw.length - dot - sep.decimal.length : 0;
      const target = parseFloat((dot >= 0 ? raw.slice(0, dot) : raw).replace(new RegExp(gp, 'g'), '') + (dot >= 0 ? '.' + raw.slice(dot + sep.decimal.length) : ''));
      let fmt;
      try { fmt = new Intl.NumberFormat(key, { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: !!gm }); } catch (e) { fmt = null; }
      const write = v => {
        if (!fmt) return v.toFixed(dec);
        const out = fmt.format(v);
        // the text's own group character (a typed space), not the one Intl prefers
        return gm ? out.split(sep.group).join(gm[0]) : out;
      };
      return { index: m.index, length: raw.length, target, write };
    }
    function counter(id, t, def) {
      const d = Object.assign({ size: 260, weight: 800, color: C.white, align: 'center', from: 0, dur: 1.2 }, def);
      el(id, t, d, (p, tt) => {
        const L = life(d, p, tt, D.move);
        const s = String(p.text ?? '');
        const n = numberIn(s, p.textLang || window.VH_FILM_LANG || document.documentElement.getAttribute('lang') || 'en');
        const kc = ease.outExpo(prog(tt, p.at ?? L.t0, (p.at ?? L.t0) + p.dur));
        // at the end the text is exactly what was typed, whatever Intl would have written
        const str = !n ? s : kc >= 1 ? s : s.slice(0, n.index) + n.write(lerp(p.from, n.target, kc)) + s.slice(n.index + n.length);
        const kin = ease.outExpo(L.k), kout = ease.inExpo(L.out);
        g.save();
        g.font = font(p.size, p.weight); g.textAlign = p.align; g.textBaseline = 'middle';
        if ('fontVariantNumeric' in g) g.fontVariantNumeric = 'tabular-nums';
        g.globalAlpha *= kin * (1 - kout); g.fillStyle = p.color;
        g.fillText(str, p.x, p.y + (1 - kin) * p.size * 0.3 - kout * p.size * 0.3);
        g.restore();
      });
    }

    // ---- bar chart that builds bar by bar; values in any unit, the tallest fills h ----
    // def: {label, values: [..], labels: [..], x, y (baseline centre), w, h, color, accent (index of the bar in primary), t0, t1, at, stagger}
    function bars(id, t, def) {
      const d = Object.assign({ w: 760, h: 620, color: C.secondary, labelColor: C.mute, stagger: 0.12, values: [3, 5, 8] }, def);
      el(id, t, d, (p, tt) => {
        const L = life(d, p, tt, D.settle);
        const vals = p.values, n = vals.length, max = Math.max(...vals, 1e-9), gap = p.w * 0.06, bw = (p.w - gap * (n - 1)) / n;
        const kout = ease.inExpo(L.out);
        g.save();
        vals.forEach((v, i) => {
          const at = (p.at ?? L.t0) + i * p.stagger, k = i === p.accent ? ease.outBack(prog(tt, at, at + D.settle), 1.3) : ease.outExpo(prog(tt, at, at + D.settle));
          const bh = (v / max) * p.h * k * (1 - kout), x = p.x - p.w / 2 + i * (bw + gap);
          g.fillStyle = i === p.accent ? C.primary : p.color;
          if (bh > 0.5) g.fillRect(x, p.y - bh, bw, bh);
          if (p.labels && p.labels[i] !== undefined) {
            g.globalAlpha = ease.outExpo(prog(tt, at + D.snap, at + D.settle)) * (1 - kout);
            g.font = font(30, 500, MONO); g.textAlign = 'center'; g.textBaseline = 'top'; g.fillStyle = p.labelColor;
            g.fillText(String(p.labels[i]).toUpperCase(), x + bw / 2, p.y + 22);
            g.globalAlpha = 1;
          }
        });
        g.restore();
      });
    }

    // ---- a line or curve that draws itself (an arrow when arrow: true); points in canvas px ----
    // def: {label, points: [[x, y], ...], x, y (pivot), width, color, t0, t1, at, dur, curve: true (smooth through the points), arrow}
    function path(id, t, def) {
      const pts = def.points || [[0, 0], [100, 0]];
      const d = Object.assign({ width: 14, color: C.white, dur: D.settle * 1.5, x: pts[0][0], y: pts[0][1] }, def);
      el(id, t, d, (p, tt) => {
        const L = life(d, p, tt, D.move);
        const k = ease.inOutCubic(prog(tt, p.at ?? L.t0, (p.at ?? L.t0) + p.dur)), kout = ease.inExpo(L.out);
        const P = p.points || pts;
        let len = 0; const seg = [];
        for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); seg.push(l); len += l; }
        const from = len * kout, to = len * k;
        if (to - from < 0.5) return;
        g.save(); g.strokeStyle = p.color; g.lineWidth = p.width; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath();
        let acc = 0, started = false, tip = null, dir = 0;
        for (let i = 1; i < P.length; i++) {
          const a = acc, b = acc + seg[i - 1]; acc = b;
          if (b < from || a > to) continue;
          const u0 = clamp((from - a) / (seg[i - 1] || 1)), u1 = clamp((to - a) / (seg[i - 1] || 1));
          const x0 = lerp(P[i - 1][0], P[i][0], u0), y0 = lerp(P[i - 1][1], P[i][1], u0), x1 = lerp(P[i - 1][0], P[i][0], u1), y1 = lerp(P[i - 1][1], P[i][1], u1);
          if (!started) { g.moveTo(x0, y0); started = true; }
          g.lineTo(x1, y1); tip = [x1, y1]; dir = Math.atan2(P[i][1] - P[i - 1][1], P[i][0] - P[i - 1][0]);
        }
        g.stroke();
        if (p.arrow && tip && k > 0.98) {
          const s = p.width * 2.6;
          g.beginPath(); g.moveTo(tip[0] + Math.cos(dir) * s * 0.4, tip[1] + Math.sin(dir) * s * 0.4);
          g.lineTo(tip[0] + Math.cos(dir + 2.5) * s, tip[1] + Math.sin(dir + 2.5) * s);
          g.lineTo(tip[0] + Math.cos(dir - 2.5) * s, tip[1] + Math.sin(dir - 2.5) * s); g.closePath(); g.fillStyle = p.color; g.fill();
        }
        g.restore();
      });
    }

    // ---- an accent burst: short lines fly out from a point (on the hit of a pop, a counter landing, a reveal) ----
    // def: {label, x, y, at, n (8), r0 (90), r1 (220), width (10), color, dur (0.45), seed}
    function burst(id, t, def) {
      const d = Object.assign({ n: 8, r0: 90, r1: 220, width: 10, color: C.tertiary, dur: 0.45, seed: 1 }, def);
      d.t0 = d.t0 ?? d.at; d.t1 = d.t1 ?? d.at + d.dur;
      el(id, t, d, (p, tt) => {
        const k = prog(tt, d.t0, d.t0 + p.dur), head = ease.outExpo(k), tail = ease.inOutCubic(k);
        if (k <= 0 || k >= 1) return;
        g.save(); g.strokeStyle = p.color; g.lineWidth = p.width; g.lineCap = 'round';
        for (let i = 0; i < p.n; i++) {
          const a = (i / p.n) * Math.PI * 2 + (rand(p.seed + i) - 0.5) * 0.25, c = Math.cos(a), s = Math.sin(a);
          const ra = lerp(p.r0, p.r1, tail), rb = lerp(p.r0, p.r1, head);
          if (rb - ra < 1) continue;
          g.beginPath(); g.moveTo(p.x + c * ra, p.y + s * ra); g.lineTo(p.x + c * rb, p.y + s * rb); g.stroke();
        }
        g.restore();
      });
    }

    // ---- shape transitions: the cover is complete on `at`, change the scene on that frame ----
    // def: {label, at, dur (0.5), kind: 'bar' | 'iris' | 'slab' | 'blinds', dir: 'left' | 'right' | 'up' | 'down', color, x, y (iris centre), n (blinds)}
    function wipe(id, t, def) {
      const d = Object.assign({ kind: 'bar', dir: 'left', dur: D.transition, color: C.primary, n: 6 }, def);
      d.t0 = d.t0 ?? d.at - d.dur / 2; d.t1 = d.t1 ?? d.at + d.dur / 2;
      d.x = d.x ?? W / 2; d.y = d.y ?? H / 2;
      el(id, t, d, (p, tt) => {
        const half = p.dur / 2, a = d.t0 + half;
        const kin = ease.inOutCubic(prog(tt, d.t0, a)), kout = ease.inOutCubic(prog(tt, a, a + half));
        g.save(); g.fillStyle = p.color;
        const horiz = p.dir === 'left' || p.dir === 'right', sgn = p.dir === 'left' || p.dir === 'up' ? -1 : 1;
        if (p.kind === 'iris') {
          const R = Math.hypot(Math.max(p.x, W - p.x), Math.max(p.y, H - p.y));
          g.beginPath(); g.arc(p.x, p.y, R * kin, 0, Math.PI * 2);
          if (kout > 0) g.arc(p.x, p.y, R * kout, 0, Math.PI * 2, true);
          g.fill('evenodd');
        } else if (p.kind === 'blinds') {
          for (let i = 0; i < p.n; i++) {
            const st = (i / p.n) * half * 0.6, ki = ease.inOutCubic(prog(tt, d.t0 + st, a)), ko = ease.inOutCubic(prog(tt, a, a + half - st));
            if (horiz) { const bh = H / p.n; const x0 = sgn < 0 ? W * (1 - ki) : 0; g.fillRect(x0 + (sgn < 0 ? 0 : W * ko), i * bh, W * (ki - ko), bh + 1); }
            else { const bw = W / p.n; const y0 = sgn < 0 ? H * (1 - ki) : 0; g.fillRect(i * bw, y0 + (sgn < 0 ? 0 : H * ko), bw + 1, H * (ki - ko)); }
          }
        } else {
          // bar: a full slab travels across; slab: the same with a 12 degree slant
          const slant = p.kind === 'slab' ? Math.tan(12 * Math.PI / 180) * (horiz ? H : W) : 0;
          const span = (horiz ? W : H) + slant, lead = span * kin, trail = span * kout;
          // the slab's edges at the near side (0) and the far side (slant) of the frame, mirrored for left / up
          const q = [[trail, 0], [lead, 0], [lead - slant, 1], [trail - slant, 1]];
          g.beginPath();
          q.forEach(([v, side], i) => {
            const along = sgn < 0 ? (horiz ? W : H) - v : v, across = side * (horiz ? H : W);
            const [px, py] = horiz ? [along, across] : [across, along];
            if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
          });
          g.closePath(); g.fill();
        }
        g.restore();
      });
    }

    // ---- a dot grid that fills (n of total): "3 in 10 people", "17 of 30 days" ----
    // def: {label, total (30), on (number lit), cols (6), x, y (centre), gap (110), r (34), color, onColor, at, stagger (0.03)}
    function dots(id, t, def) {
      const d = Object.assign({ total: 30, on: 10, cols: 6, gap: 110, r: 34, color: C.line, onColor: C.primary, stagger: 0.03 }, def);
      el(id, t, d, (p, tt) => {
        const L = life(d, p, tt, D.move), kout = ease.inExpo(L.out), rows = Math.ceil(p.total / p.cols);
        const x0 = p.x - ((p.cols - 1) * p.gap) / 2, y0 = p.y - ((rows - 1) * p.gap) / 2, at = p.at ?? L.t0;
        g.save();
        for (let i = 0; i < p.total; i++) {
          const c = i % p.cols, r = Math.floor(i / p.cols), st = (c + r) * p.stagger;
          const k = ease.outBack(prog(tt, L.t0 + st, L.t0 + st + D.move), 1.4) * (1 - kout);
          const lit = i < p.on ? ease.outExpo(prog(tt, at + D.move + i * p.stagger, at + D.move + i * p.stagger + D.move)) : 0;
          if (k <= 0.001) continue;
          g.fillStyle = mix(p.color, p.onColor, lit);
          g.beginPath(); g.arc(x0 + c * p.gap, y0 + r * p.gap, p.r * k, 0, Math.PI * 2); g.fill();
        }
        g.restore();
      });
    }

    return { W, H, bg, title, label, shape, counter, bars, path, burst, wipe, dots };
  }

  window.MG = { kit, ease, life, beat, frame, ready, mix, prog, clamp, lerp, rand, C, D, FONT, MONO };
})();
