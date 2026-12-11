// Linnea's frame recorder, for the app's "Frame as SVG" and "Lottie" exports. The server puts it into a film page
// opened for recording (?rec=1), right after the bridge and before the film's own scripts: those keep the drawing
// calls they find when they load, so the recorder has to be there first. While a frame is drawn, every drawing call
// (paths, rectangles, arcs, texts, pictures, gradients, clips) is written down in frame pixels; the bridge's
// `record` request returns it. It is off until `__wsRecorder.start()`, so the page draws as usual otherwise.
// The shapes it writes are described in ui/src/svg-export.ts (Frame, Shape).
(function () {
  'use strict';
  if (window.parent === window) return;
  function install(win) {
    if (win.__wsRecorder) return;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const esc = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
    function moveShape(f, m, clip, alpha) {
      const mp = (s) => s[0] === "Z" ? s : s[0] === "C" ? ["C", ...ap(m, s[1], s[2]), ...ap(m, s[3], s[4]), ...ap(m, s[5], s[6])] : [s[0], ...ap(m, s[1], s[2])];
      const pa = (p) => p && { ...p, alpha: p.alpha * alpha, grad: p.grad && { ...p.grad, m: mul(m, p.grad.m) } };
      if (f.k === "path") return { ...f, segs: f.segs.map(mp), fill: pa(f.fill), stroke: pa(f.stroke), lw: f.lw !== void 0 ? f.lw * esc(m) : f.lw, dash: f.dash?.map((d) => d * esc(m)), clip: f.clip ?? clip };
      if (f.k === "text") return { ...f, m: mul(m, f.m), fill: pa(f.fill), stroke: pa(f.stroke), clip: f.clip ?? clip };
      if (f.k === "group") return { ...f, shapes: f.shapes.map((g) => moveShape(g, m, void 0, 1)), alpha: f.alpha * alpha, clip: f.clip ?? clip };
      return { ...f, m: mul(m, f.m), clip: f.clip ?? clip };
    }
    function dataDe(img, win2) {
      try {
        const c = win2.document.createElement("canvas");
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        c.getContext("2d").drawImage(img, 0, 0);
        return c.toDataURL("image/png");
      } catch {
        return "";
      }
    }
    const P = win.CanvasRenderingContext2D.prototype;
    let recording = false;
    let outside = new Set();
    let clips = [];
    // per canvas: what was drawn on it since it was last cleared (in its own pixels)
    let perCanvas = new WeakMap();
    let state = new WeakMap();
    const st = (ctx) => {
      let s = state.get(ctx);
      if (!s) {
        s = { path: [], clip: void 0, stack: [] };
        state.set(ctx, s);
      }
      return s;
    };
    const list = (ctx) => {
      let l = perCanvas.get(ctx.canvas);
      if (!l) {
        l = [];
        perCanvas.set(ctx.canvas, l);
      }
      return l;
    };
    const mat = (ctx) => {
      const t = ctx.getTransform();
      return [t.a, t.b, t.c, t.d, t.e, t.f];
    };
    const grads = new WeakMap();
    const paint = (ctx, s, m) => {
      const alpha = ctx.globalAlpha;
      if (typeof s === "string") return s === "transparent" ? void 0 : { color: s, alpha };
      const g = grads.get(s);
      if (g) return { color: g.stops[0]?.[1] || "#888", alpha, grad: { ...g, m } };
      outside.add("pattern fill");
      return { color: "#888888", alpha };
    };
    const swap = (name, fn) => {
      const o = P[name];
      if (typeof o !== "function") return;
      const g = fn(o);
      P[name] = function(...a) {
        return recording ? g.apply(this, a) : o.apply(this, a);
      };
    };
    const point = (ctx, x, y) => ap(mat(ctx), x, y);
    // the path, in canvas pixels (the transform at the time of each call)
    swap("beginPath", (o) => function() {
      st(this).path = [];
      return o.call(this);
    });
    swap("moveTo", (o) => function(x, y) {
      st(this).path.push(["M", ...point(this, x, y)]);
      return o.call(this, x, y);
    });
    swap("lineTo", (o) => function(x, y) {
      const p = st(this).path;
      p.push([p.length ? "L" : "M", ...point(this, x, y)]);
      return o.call(this, x, y);
    });
    swap("closePath", (o) => function() {
      st(this).path.push(["Z"]);
      return o.call(this);
    });
    swap("bezierCurveTo", (o) => function(a, b, c, d, x, y) {
      st(this).path.push(["C", ...point(this, a, b), ...point(this, c, d), ...point(this, x, y)]);
      return o.call(this, a, b, c, d, x, y);
    });
    swap("quadraticCurveTo", (o) => function(a, b, x, y) {
      const p = st(this).path;
      const l = p[p.length - 1];
      const m = mat(this);
      const [qx, qy] = ap(m, a, b), [ex, ey] = ap(m, x, y);
      const [sx, sy] = l && l[0] !== "Z" ? [l[l.length - 2], l[l.length - 1]] : [qx, qy];
      p.push(["C", sx + 2 / 3 * (qx - sx), sy + 2 / 3 * (qy - sy), ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey), ex, ey]);
      return o.call(this, a, b, x, y);
    });
    const arc = (ctx, cx, cy, rx, ry, rot, a0, a1, ccw) => {
      const p = st(ctx).path;
      const m = mat(ctx);
      let d = a1 - a0;
      if (!ccw && d < 0) d = d % (2 * Math.PI) + 2 * Math.PI;
      else if (ccw && d > 0) d = d % (2 * Math.PI) - 2 * Math.PI;
      if (Math.abs(a1 - a0) >= 2 * Math.PI - 1e-9) d = ccw ? -2 * Math.PI : 2 * Math.PI;
      const n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2)));
      const pt = (a) => {
        const x = rx * Math.cos(a), y = ry * Math.sin(a);
        return ap(m, cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot));
      };
      const tg = (a) => {
        const x = -rx * Math.sin(a), y = ry * Math.cos(a);
        const vx = x * Math.cos(rot) - y * Math.sin(rot), vy = x * Math.sin(rot) + y * Math.cos(rot);
        return [m[0] * vx + m[2] * vy, m[1] * vx + m[3] * vy];
      };
      const [x0, y0] = pt(a0);
      p.push([p.length ? "L" : "M", x0, y0]);
      const h = d / n, k = 4 / 3 * Math.tan(h / 4);
      for (let i = 0; i < n; i++) {
        const a = a0 + i * h, b = a + h;
        const [sx, sy] = pt(a), [ex, ey] = pt(b);
        const [tx0, ty0] = tg(a), [tx1, ty1] = tg(b);
        p.push(["C", sx + k * tx0, sy + k * ty0, ex - k * tx1, ey - k * ty1, ex, ey]);
      }
    };
    swap("arc", (o) => function(x, y, r, a0, a1, ccw = false) {
      arc(this, x, y, r, r, 0, a0, a1, ccw);
      return o.call(this, x, y, r, a0, a1, ccw);
    });
    swap("ellipse", (o) => function(x, y, rx, ry, rot, a0, a1, ccw = false) {
      arc(this, x, y, rx, ry, rot, a0, a1, ccw);
      return o.call(this, x, y, rx, ry, rot, a0, a1, ccw);
    });
    const ret = (ctx, x, y, w, h) => {
      const m = mat(ctx);
      return [["M", ...ap(m, x, y)], ["L", ...ap(m, x + w, y)], ["L", ...ap(m, x + w, y + h)], ["L", ...ap(m, x, y + h)], ["Z"]];
    };
    swap("rect", (o) => function(x, y, w, h) {
      st(this).path.push(...ret(this, x, y, w, h));
      return o.call(this, x, y, w, h);
    });
    swap("roundRect", (o) => function(x, y, w, h, r = 0) {
      const rr = Math.max(0, Math.min(Math.abs(w) / 2, Math.abs(h) / 2, Array.isArray(r) ? +(r[0] ?? 0) : typeof r === "number" ? r : +(r?.x ?? 0)));
      if (!rr) st(this).path.push(...ret(this, x, y, w, h));
      else {
        const p = st(this).path, m = mat(this), k = 0.5523 * rr;
        const L = (a, b) => ["L", ...ap(m, a, b)];
        const C = (a, b, c, d, e, f) => ["C", ...ap(m, a, b), ...ap(m, c, d), ...ap(m, e, f)];
        p.push(
          ["M", ...ap(m, x + rr, y)],
          L(x + w - rr, y),
          C(x + w - rr + k, y, x + w, y + rr - k, x + w, y + rr),
          L(x + w, y + h - rr),
          C(x + w, y + h - rr + k, x + w - rr + k, y + h, x + w - rr, y + h),
          L(x + rr, y + h),
          C(x + rr - k, y + h, x, y + h - rr + k, x, y + h - rr),
          L(x, y + rr),
          C(x, y + rr - k, x + rr - k, y, x + rr, y),
          ["Z"]
        );
      }
      return o.call(this, x, y, w, h, r);
    });
    // blurred or blended drawing (studio light, motion trail, shading) has no vector form: it stays out, named
    const attach = (ctx, f) => {
      if (ctx.filter && ctx.filter !== "none") {
        outside.add("blur");
        return;
      }
      if (ctx.globalCompositeOperation !== "source-over") {
        outside.add(ctx.globalCompositeOperation);
        return;
      }
      f.clip = st(ctx).clip;
      list(ctx).push(f);
    };
    swap("fill", (o) => function(...a) {
      if (a[0] && typeof a[0] === "object") outside.add("Path2D");
      else attach(this, { k: "path", segs: st(this).path.slice(), fill: paint(this, this.fillStyle, mat(this)), rule: typeof a[0] === "string" ? a[0] : a[1] });
      return o.apply(this, a);
    });
    swap("stroke", (o) => function(...a) {
      if (a[0]) outside.add("Path2D");
      else attach(this, { k: "path", segs: st(this).path.slice(), stroke: paint(this, this.strokeStyle, mat(this)), lw: this.lineWidth * esc(mat(this)), cap: this.lineCap, join: this.lineJoin, dash: this.getLineDash().map((d) => d * esc(mat(this))) });
      return o.apply(this, a);
    });
    swap("fillRect", (o) => function(x, y, w, h) {
      attach(this, { k: "path", segs: ret(this, x, y, w, h), fill: paint(this, this.fillStyle, mat(this)) });
      return o.call(this, x, y, w, h);
    });
    swap("strokeRect", (o) => function(x, y, w, h) {
      attach(this, { k: "path", segs: ret(this, x, y, w, h), stroke: paint(this, this.strokeStyle, mat(this)), lw: this.lineWidth * esc(mat(this)), join: this.lineJoin });
      return o.call(this, x, y, w, h);
    });
    swap("clearRect", (o) => function(x, y, w, h) {
      const m = mat(this);
      const [x0, y0] = ap(m, x, y), [x1, y1] = ap(m, x + w, y + h);
      if (Math.min(x0, x1) <= 0 && Math.min(y0, y1) <= 0 && Math.max(x0, x1) >= this.canvas.width && Math.max(y0, y1) >= this.canvas.height) perCanvas.set(this.canvas, []);
      else attach(this, { k: "path", segs: ret(this, x, y, w, h), fill: { color: "#ffffff", alpha: 0 } });
      return o.call(this, x, y, w, h);
    });
    swap("fillText", (o) => function(s, x, y, mw) {
      attach(this, { k: "text", txt: String(s), m: mul(mat(this), [1, 0, 0, 1, x, y]), font: this.font, fill: paint(this, this.fillStyle, mat(this)), align: this.textAlign, base: this.textBaseline });
      return mw === void 0 ? o.call(this, s, x, y) : o.call(this, s, x, y, mw);
    });
    swap("strokeText", (o) => function(s, x, y, mw) {
      attach(this, { k: "text", txt: String(s), m: mul(mat(this), [1, 0, 0, 1, x, y]), font: this.font, stroke: paint(this, this.strokeStyle, mat(this)), lw: this.lineWidth, align: this.textAlign, base: this.textBaseline });
      return mw === void 0 ? o.call(this, s, x, y) : o.call(this, s, x, y, mw);
    });
    swap("clip", (o) => function(...a) {
      if (a[0] && typeof a[0] === "object") outside.add("Path2D clip");
      else {
        clips.push(st(this).path.slice());
        st(this).clip = clips.length - 1;
      }
      return o.apply(this, a);
    });
    swap("save", (o) => function() {
      const s = st(this);
      s.stack.push(s.clip);
      return o.call(this);
    });
    swap("restore", (o) => function() {
      const s = st(this);
      if (s.stack.length) s.clip = s.stack.pop();
      return o.call(this);
    });
    swap("drawImage", (o) => function(img, ...n) {
      let sx = 0, sy = 0, sw = img.width || img.videoWidth || 0, sh = img.height || img.videoHeight || 0, dx, dy, dw = sw, dh = sh;
      if (n.length === 2) [dx, dy] = n;
      else if (n.length === 4) [dx, dy, dw, dh] = n;
      else [sx, sy, sw, sh, dx, dy, dw, dh] = n;
      const m = mul(mat(this), [dw / (sw || 1), 0, 0, dh / (sh || 1), dx - sx * dw / (sw || 1), dy - sy * dh / (sh || 1)]);
      const sub = img instanceof win.HTMLCanvasElement || win.OffscreenCanvas && img instanceof win.OffscreenCanvas ? perCanvas.get(img) : void 0;
      if (sub && sub.length) {
        // the hidden canvas's own drawing, moved into place (clipped to the part that is pasted)
        const cl = st(this).clip;
        const cut = [["M", ...ap(m, sx, sy)], ["L", ...ap(m, sx + sw, sy)], ["L", ...ap(m, sx + sw, sy + sh)], ["L", ...ap(m, sx, sy + sh)], ["Z"]];
        clips.push(cut);
        const id = clips.length - 1;
        const a = this.globalAlpha;
        // the pasted drawing fades as one piece (its overlapping parts do not show through each other)
        if (!(this.filter && this.filter !== "none")) list(this).push({ k: "group", shapes: sub.map((f) => moveShape(f, m, void 0, 1)), alpha: a, clip: id ?? cl });
        else outside.add("blur");
      } else {
        let src = "";
        try {
          src = img instanceof win.HTMLImageElement ? img.currentSrc || img.src : img.toDataURL ? img.toDataURL("image/png") : "";
        } catch {
          outside.add("picture from another site");
        }
        if (src && !src.startsWith("data:")) src = dataDe(img, win) || src;
        if (src) attach(this, { k: "img", src, m, w: sw, h: sh, sx, sy, sw, sh, iw: img.naturalWidth || img.width, ih: img.naturalHeight || img.height });
      }
      return o.call(this, img, ...n);
    });
    const always = (name, fn) => {
      const o = P[name];
      P[name] = fn(o);
    };
    always("createLinearGradient", (o) => function(x0, y0, x1, y1) {
      const g = o.call(this, x0, y0, x1, y1);
      grads.set(g, { kind: "lin", c: [x0, y0, x1, y1], stops: [] });
      return g;
    });
    always("createRadialGradient", (o) => function(x0, y0, r0, x1, y1, r1) {
      const g = o.call(this, x0, y0, r0, x1, y1, r1);
      grads.set(g, { kind: "rad", c: [x0, y0, r0, x1, y1, r1], stops: [] });
      return g;
    });
    const GP = win.CanvasGradient.prototype;
    const addO = GP.addColorStop;
    GP.addColorStop = function(p, c) {
      grads.get(this)?.stops.push([p, c]);
      return addO.call(this, p, c);
    };
    // hidden canvases made fresh each frame have no "clear": a new width also starts their list again
    const CP = win.HTMLCanvasElement.prototype;
    const wd = Object.getOwnPropertyDescriptor(CP, "width");
    const hd = Object.getOwnPropertyDescriptor(CP, "height");
    Object.defineProperty(CP, "width", { configurable: true, get: wd.get, set(v) {
      if (recording) perCanvas.set(this, []);
      wd.set.call(this, v);
    } });
    Object.defineProperty(CP, "height", { configurable: true, get: hd.get, set(v) {
      if (recording) perCanvas.set(this, []);
      hd.set.call(this, v);
    } });
    win.__wsRecorder = {
      start() {
        outside = new Set();
        clips = [];
        perCanvas = new WeakMap();
        state = new WeakMap();
        recording = true;
        const c = win.document.querySelector("canvas");
        if (c) perCanvas.set(c, []);
      },
      finish() {
        recording = false;
        const c = win.document.querySelector("canvas");
        return { W: c?.width || 1080, H: c?.height || 1920, shapes: c && perCanvas.get(c) || [], clips, outside: [...outside] };
      }
    };
  }
  install(window);
})();
