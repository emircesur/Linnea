// a frame of the film as vector drawing, for "Frame as SVG" and "Lottie".
// The film draws on a canvas; while a frame is drawn here, every drawing call (paths, rectangles, arcs, texts, pictures,
// gradients, clips) is written down in frame pixels, then turned into SVG or into Lottie shapes. Drawings made on a
// hidden canvas and pasted in (the box from the calculator, for one) come along as vectors too.
// Left out (drawn as if they were not there): shadows, blur and other filters, blend modes; a pattern fill becomes grey.

type M = [number, number, number, number, number, number];   // a b c d e f
type Seg = ["M", number, number] | ["L", number, number] | ["C", number, number, number, number, number, number] | ["Z"];
type Pinta = { cor: string; alfa: number; grad?: Grad };
type Grad = { tipo: "lin" | "rad"; c: number[]; paradas: [number, string][]; m: M };
export type Forma =
  | { k: "path"; segs: Seg[]; fill?: Pinta; stroke?: Pinta; lw?: number; cap?: string; join?: string; dash?: number[]; regra?: string; clip?: number }
  | { k: "text"; txt: string; m: M; font: string; fill?: Pinta; stroke?: Pinta; lw?: number; align: string; base: string; clip?: number }
  | { k: "img"; src: string; m: M; w: number; h: number; clip?: number; sx?: number; sy?: number; sw?: number; sh?: number; iw?: number; ih?: number }
  | { k: "grupo"; formas: Forma[]; alfa: number; clip?: number };
export type Quadro = { W: number; H: number; formas: Forma[]; clips: Seg[][]; fora: string[] };


/** The recorder, put into the page before the film's own scripts (they keep the drawing calls they find, so it has to
 * be there first). Self-contained: it goes into the page as text. Off until `__wsGrav.comeca()`. */
function instalar(win: any) {
  if (win.__wsGrav) return;
  const mul = (a: M, b: M): M => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const ap = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const esc = (m: M) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
  function moveForma(f: Forma, m: M, clip: number | undefined, alfa: number): Forma {
    const mp = (s: Seg): Seg => s[0] === "Z" ? s : s[0] === "C" ? ["C", ...ap(m, s[1], s[2]), ...ap(m, s[3], s[4]), ...ap(m, s[5], s[6])] as Seg : [s[0], ...ap(m, s[1], s[2])] as Seg;
    const pa = (p?: Pinta) => p && { ...p, alfa: p.alfa * alfa, grad: p.grad && { ...p.grad, m: mul(m, p.grad.m) } };
    if (f.k === "path") return { ...f, segs: f.segs.map(mp), fill: pa(f.fill), stroke: pa(f.stroke), lw: f.lw !== undefined ? f.lw * esc(m) : f.lw, dash: f.dash?.map((d) => d * esc(m)), clip: f.clip ?? clip };
    if (f.k === "text") return { ...f, m: mul(m, f.m), fill: pa(f.fill), stroke: pa(f.stroke), clip: f.clip ?? clip };
    if (f.k === "grupo") return { ...f, formas: f.formas.map((g) => moveForma(g, m, undefined, 1)), alfa: f.alfa * alfa, clip: f.clip ?? clip };
    return { ...f, m: mul(m, f.m), clip: f.clip ?? clip };
  }
  
  function dataDe(img: any, win: any): string {
    try { const c = win.document.createElement("canvas"); c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height; c.getContext("2d").drawImage(img, 0, 0); return c.toDataURL("image/png"); } catch { return ""; }
  }
  const P = win.CanvasRenderingContext2D.prototype;
  let gravando = false;
  let fora = new Set<string>();
  let clips: Seg[][] = [];
  // per canvas: what was drawn on it since it was last cleared (in its own pixels)
  let porTela = new WeakMap<any, Forma[]>();
  let estado = new WeakMap<any, { path: Seg[]; clip: number | undefined; pilha: (number | undefined)[] }>();
  const st = (ctx: any) => { let s = estado.get(ctx); if (!s) { s = { path: [], clip: undefined, pilha: [] }; estado.set(ctx, s); } return s; };
  const lista = (ctx: any) => { let l = porTela.get(ctx.canvas); if (!l) { l = []; porTela.set(ctx.canvas, l); } return l; };
  const mat = (ctx: any): M => { const t = ctx.getTransform(); return [t.a, t.b, t.c, t.d, t.e, t.f]; };
  const grads = new WeakMap<any, { tipo: "lin" | "rad"; c: number[]; paradas: [number, string][] }>();
  const pinta = (ctx: any, s: any, m: M): Pinta | undefined => {
    const alfa = ctx.globalAlpha;
    if (typeof s === "string") return s === "transparent" ? undefined : { cor: s, alfa };
    const g = grads.get(s);
    if (g) return { cor: g.paradas[0]?.[1] || "#888", alfa, grad: { ...g, m } };
    fora.add("pattern fill");
    return { cor: "#888888", alfa };
  };
  const troca = (nome: string, fn: (orig: any) => any) => {
    const o = P[nome]; if (typeof o !== "function") return;
    const g = fn(o); P[nome] = function (this: any, ...a: any[]) { return gravando ? g.apply(this, a) : o.apply(this, a); };
  };
  const ponto = (ctx: any, x: number, y: number) => ap(mat(ctx), x, y);
  // the path, in canvas pixels (the transform at the time of each call)
  troca("beginPath", (o) => function (this: any) { st(this).path = []; return o.call(this); });
  troca("moveTo", (o) => function (this: any, x: number, y: number) { st(this).path.push(["M", ...ponto(this, x, y)]); return o.call(this, x, y); });
  troca("lineTo", (o) => function (this: any, x: number, y: number) { const p = st(this).path; p.push([p.length ? "L" : "M", ...ponto(this, x, y)] as Seg); return o.call(this, x, y); });
  troca("closePath", (o) => function (this: any) { st(this).path.push(["Z"]); return o.call(this); });
  troca("bezierCurveTo", (o) => function (this: any, a: number, b: number, c: number, d: number, x: number, y: number) {
    st(this).path.push(["C", ...ponto(this, a, b), ...ponto(this, c, d), ...ponto(this, x, y)] as Seg); return o.call(this, a, b, c, d, x, y);
  });
  troca("quadraticCurveTo", (o) => function (this: any, a: number, b: number, x: number, y: number) {
    const p = st(this).path; const l = p[p.length - 1]; const m = mat(this);
    const [qx, qy] = ap(m, a, b), [ex, ey] = ap(m, x, y);
    const [sx, sy] = l && l[0] !== "Z" ? [l[l.length - 2] as number, l[l.length - 1] as number] : [qx, qy];
    p.push(["C", sx + (2 / 3) * (qx - sx), sy + (2 / 3) * (qy - sy), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey]);
    return o.call(this, a, b, x, y);
  });
  const arco = (ctx: any, cx: number, cy: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw: boolean) => {
    const p = st(ctx).path; const m = mat(ctx);
    let d = a1 - a0;
    if (!ccw && d < 0) d = (d % (2 * Math.PI)) + 2 * Math.PI; else if (ccw && d > 0) d = (d % (2 * Math.PI)) - 2 * Math.PI;
    if (Math.abs(a1 - a0) >= 2 * Math.PI - 1e-9) d = ccw ? -2 * Math.PI : 2 * Math.PI;
    const n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2)));
    const pt = (a: number): [number, number] => { const x = rx * Math.cos(a), y = ry * Math.sin(a); return ap(m, cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)); };
    const tg = (a: number): [number, number] => { const x = -rx * Math.sin(a), y = ry * Math.cos(a); const vx = x * Math.cos(rot) - y * Math.sin(rot), vy = x * Math.sin(rot) + y * Math.cos(rot); return [m[0] * vx + m[2] * vy, m[1] * vx + m[3] * vy]; };
    const [x0, y0] = pt(a0);
    p.push([p.length ? "L" : "M", x0, y0] as Seg);
    const h = d / n, k = (4 / 3) * Math.tan(h / 4);
    for (let i = 0; i < n; i++) {
      const a = a0 + i * h, b = a + h; const [sx, sy] = pt(a), [ex, ey] = pt(b); const [tx0, ty0] = tg(a), [tx1, ty1] = tg(b);
      p.push(["C", sx + k * tx0, sy + k * ty0, ex - k * tx1, ey - k * ty1, ex, ey]);
    }
  };
  troca("arc", (o) => function (this: any, x: number, y: number, r: number, a0: number, a1: number, ccw = false) { arco(this, x, y, r, r, 0, a0, a1, ccw); return o.call(this, x, y, r, a0, a1, ccw); });
  troca("ellipse", (o) => function (this: any, x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false) { arco(this, x, y, rx, ry, rot, a0, a1, ccw); return o.call(this, x, y, rx, ry, rot, a0, a1, ccw); });
  const ret = (ctx: any, x: number, y: number, w: number, h: number): Seg[] => { const m = mat(ctx); return [["M", ...ap(m, x, y)], ["L", ...ap(m, x + w, y)], ["L", ...ap(m, x + w, y + h)], ["L", ...ap(m, x, y + h)], ["Z"]] as Seg[]; };
  troca("rect", (o) => function (this: any, x: number, y: number, w: number, h: number) { st(this).path.push(...ret(this, x, y, w, h)); return o.call(this, x, y, w, h); });
  troca("roundRect", (o) => function (this: any, x: number, y: number, w: number, h: number, r: any = 0) {
    const rr = Math.max(0, Math.min(Math.abs(w) / 2, Math.abs(h) / 2, Array.isArray(r) ? +(r[0] ?? 0) : typeof r === "number" ? r : +(r?.x ?? 0)));
    if (!rr) st(this).path.push(...ret(this, x, y, w, h));
    else {
      const p = st(this).path, m = mat(this), k = 0.5523 * rr; const L = (a: number, b: number) => ["L", ...ap(m, a, b)] as Seg;
      const C = (a: number, b: number, c: number, d: number, e: number, f: number) => ["C", ...ap(m, a, b), ...ap(m, c, d), ...ap(m, e, f)] as Seg;
      p.push(["M", ...ap(m, x + rr, y)] as Seg, L(x + w - rr, y), C(x + w - rr + k, y, x + w, y + rr - k, x + w, y + rr), L(x + w, y + h - rr), C(x + w, y + h - rr + k, x + w - rr + k, y + h, x + w - rr, y + h),
        L(x + rr, y + h), C(x + rr - k, y + h, x, y + h - rr + k, x, y + h - rr), L(x, y + rr), C(x, y + rr - k, x + rr - k, y, x + rr, y), ["Z"]);
    }
    return o.call(this, x, y, w, h, r);
  });
  // blurred or blended drawing (studio light, motion trail, shading) has no vector form: it stays out, named
  const prega = (ctx: any, f: Forma) => {
    if (ctx.filter && ctx.filter !== "none") { fora.add("blur"); return; }
    if (ctx.globalCompositeOperation !== "source-over") { fora.add(ctx.globalCompositeOperation); return; }
    f.clip = st(ctx).clip; lista(ctx).push(f);
  };
  troca("fill", (o) => function (this: any, ...a: any[]) {
    if (a[0] && typeof a[0] === "object") fora.add("Path2D"); else prega(this, { k: "path", segs: st(this).path.slice(), fill: pinta(this, this.fillStyle, mat(this)), regra: typeof a[0] === "string" ? a[0] : a[1] });
    return o.apply(this, a);
  });
  troca("stroke", (o) => function (this: any, ...a: any[]) {
    if (a[0]) fora.add("Path2D"); else prega(this, { k: "path", segs: st(this).path.slice(), stroke: pinta(this, this.strokeStyle, mat(this)), lw: this.lineWidth * esc(mat(this)), cap: this.lineCap, join: this.lineJoin, dash: this.getLineDash().map((d: number) => d * esc(mat(this))) });
    return o.apply(this, a);
  });
  troca("fillRect", (o) => function (this: any, x: number, y: number, w: number, h: number) { prega(this, { k: "path", segs: ret(this, x, y, w, h), fill: pinta(this, this.fillStyle, mat(this)) }); return o.call(this, x, y, w, h); });
  troca("strokeRect", (o) => function (this: any, x: number, y: number, w: number, h: number) { prega(this, { k: "path", segs: ret(this, x, y, w, h), stroke: pinta(this, this.strokeStyle, mat(this)), lw: this.lineWidth * esc(mat(this)), join: this.lineJoin }); return o.call(this, x, y, w, h); });
  troca("clearRect", (o) => function (this: any, x: number, y: number, w: number, h: number) {
    const m = mat(this); const [x0, y0] = ap(m, x, y), [x1, y1] = ap(m, x + w, y + h);
    if (Math.min(x0, x1) <= 0 && Math.min(y0, y1) <= 0 && Math.max(x0, x1) >= this.canvas.width && Math.max(y0, y1) >= this.canvas.height) porTela.set(this.canvas, []);
    else prega(this, { k: "path", segs: ret(this, x, y, w, h), fill: { cor: "#ffffff", alfa: 0 } });
    return o.call(this, x, y, w, h);
  });
  troca("fillText", (o) => function (this: any, s: string, x: number, y: number, mw?: number) { prega(this, { k: "text", txt: String(s), m: mul(mat(this), [1, 0, 0, 1, x, y]), font: this.font, fill: pinta(this, this.fillStyle, mat(this)), align: this.textAlign, base: this.textBaseline }); return mw === undefined ? o.call(this, s, x, y) : o.call(this, s, x, y, mw); });
  troca("strokeText", (o) => function (this: any, s: string, x: number, y: number, mw?: number) { prega(this, { k: "text", txt: String(s), m: mul(mat(this), [1, 0, 0, 1, x, y]), font: this.font, stroke: pinta(this, this.strokeStyle, mat(this)), lw: this.lineWidth, align: this.textAlign, base: this.textBaseline }); return mw === undefined ? o.call(this, s, x, y) : o.call(this, s, x, y, mw); });
  troca("clip", (o) => function (this: any, ...a: any[]) {
    if (a[0] && typeof a[0] === "object") fora.add("Path2D clip");
    else { clips.push(st(this).path.slice()); st(this).clip = clips.length - 1; }
    return o.apply(this, a);
  });
  troca("save", (o) => function (this: any) { const s = st(this); s.pilha.push(s.clip); return o.call(this); });
  troca("restore", (o) => function (this: any) { const s = st(this); if (s.pilha.length) s.clip = s.pilha.pop(); return o.call(this); });
  troca("drawImage", (o) => function (this: any, img: any, ...n: number[]) {
    let sx = 0, sy = 0, sw = img.width || img.videoWidth || 0, sh = img.height || img.videoHeight || 0, dx: number, dy: number, dw = sw, dh = sh;
    if (n.length === 2) [dx, dy] = n; else if (n.length === 4) [dx, dy, dw, dh] = n; else [sx, sy, sw, sh, dx, dy, dw, dh] = n;
    const m = mul(mat(this), [dw / (sw || 1), 0, 0, dh / (sh || 1), dx - (sx * dw) / (sw || 1), dy - (sy * dh) / (sh || 1)]);
    const sub = img instanceof win.HTMLCanvasElement || (win.OffscreenCanvas && img instanceof win.OffscreenCanvas) ? porTela.get(img) : undefined;
    if (sub && sub.length) {
      // the hidden canvas's own drawing, moved into place (clipped to the part that is pasted)
      const cl = st(this).clip;
      const corte: Seg[] = [["M", ...ap(m, sx, sy)], ["L", ...ap(m, sx + sw, sy)], ["L", ...ap(m, sx + sw, sy + sh)], ["L", ...ap(m, sx, sy + sh)], ["Z"]] as Seg[];
      clips.push(corte); const id = clips.length - 1;
      const a = this.globalAlpha;
      // the pasted drawing fades as one piece (its overlapping parts do not show through each other)
      if (!(this.filter && this.filter !== "none")) lista(this).push({ k: "grupo", formas: sub.map((f) => moveForma(f, m, undefined, 1)), alfa: a, clip: id ?? cl });
      else fora.add("blur");
    } else {
      let src = "";
      try { src = img instanceof win.HTMLImageElement ? img.currentSrc || img.src : img.toDataURL ? img.toDataURL("image/png") : ""; } catch { fora.add("picture from another site"); }
      if (src && !src.startsWith("data:")) src = dataDe(img, win) || src;
      if (src) prega(this, { k: "img", src, m, w: sw, h: sh, sx, sy, sw, sh, iw: img.naturalWidth || img.width, ih: img.naturalHeight || img.height });
    }
    return o.call(this, img, ...n);
  });
  const sempre = (nome: string, fn: (orig: any) => any) => { const o = P[nome]; P[nome] = fn(o); };
  sempre("createLinearGradient", (o) => function (this: any, x0: number, y0: number, x1: number, y1: number) { const g = o.call(this, x0, y0, x1, y1); grads.set(g, { tipo: "lin", c: [x0, y0, x1, y1], paradas: [] }); return g; });
  sempre("createRadialGradient", (o) => function (this: any, x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) { const g = o.call(this, x0, y0, r0, x1, y1, r1); grads.set(g, { tipo: "rad", c: [x0, y0, r0, x1, y1, r1], paradas: [] }); return g; });
  const GP = win.CanvasGradient.prototype; const addO = GP.addColorStop;
  GP.addColorStop = function (this: any, p: number, c: string) { grads.get(this)?.paradas.push([p, c]); return addO.call(this, p, c); };
  // hidden canvases made fresh each frame have no "clear": a new width also starts their list again
  const CP = win.HTMLCanvasElement.prototype; const wd = Object.getOwnPropertyDescriptor(CP, "width")!; const hd = Object.getOwnPropertyDescriptor(CP, "height")!;
  Object.defineProperty(CP, "width", { configurable: true, get: wd.get, set(v) { if (gravando) porTela.set(this, []); wd.set!.call(this, v); } });
  Object.defineProperty(CP, "height", { configurable: true, get: hd.get, set(v) { if (gravando) porTela.set(this, []); hd.set!.call(this, v); } });
  win.__wsGrav = {
    comeca() {
      fora = new Set(); clips = []; porTela = new WeakMap(); estado = new WeakMap(); gravando = true;
      const c = win.document.querySelector("canvas"); if (c) porTela.set(c, []);
    },
    termina(): Quadro {
      gravando = false;
      const c = win.document.querySelector("canvas");
      return { W: c?.width || 1080, H: c?.height || 1920, formas: (c && porTela.get(c)) || [], clips, fora: [...fora] };
    },
  };
}

/** The recorder as text, for a page's first script. */
export const GRAVADOR = `(${instalar.toString()})(window);`;

/** Draw second `t` of the film in `win` (a page opened with the recorder: abreGravavel) and write down what it draws. */
export async function gravaQuadro(win: any, t: number): Promise<Quadro> {
  if (!win?.__wsGrav) throw new Error("no recorder in the page");
  win.__wsGrav.comeca();
  try { await win.renderOut(t); } catch (e) { win.__wsGrav.termina(); throw e; }
  return win.__wsGrav.termina();
}

/** A hidden copy of the film's page with the recorder put in first. Close it with `.fecha()`. */
export async function abreGravavel(url: string): Promise<{ win: any; fecha: () => void }> {
  const u = new URL(url, location.href); u.search = ""; u.hash = "";
  let html = await (await fetch(u.href)).text();
  const base = `<base href="${u.href.replace(/[^/]*$/, "")}"><script>${GRAVADOR}<\/script>`;
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + base) : base + html;
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;left:-20000px;top:0;width:1080px;height:1920px;border:0;visibility:hidden";
  f.srcdoc = html;
  document.body.appendChild(f);
  const win: any = f.contentWindow;
  const t0 = Date.now();
  while (!(win.READY && win.renderOut && win.__wsGrav)) {
    if (Date.now() - t0 > 30000) { f.remove(); throw new Error("the film did not open in 30 s"); }
    await new Promise((r) => setTimeout(r, 150));
  }
  await new Promise((r) => setTimeout(r, 300));
  return { win, fecha: () => f.remove() };
}

// ---------- SVG ----------
const n2 = (x: number) => (Math.round(x * 100) / 100).toString();
const dDe = (segs: Seg[]) => segs.map((s) => s[0] + (s.length > 1 ? (s.slice(1) as number[]).map(n2).join(" ") : "")).join("");
const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function paraSVG(q: Quadro, fontes = ""): string {
  const defs: string[] = []; let gid = 0;
  const cor = (p: Pinta | undefined, prop: "fill" | "stroke") => {
    if (!p) return `${prop}="none"`;
    let v = xmlEsc(p.cor);
    if (p.grad && p.grad.paradas.length) {
      const id = "g" + gid++; const g = p.grad; const tr = `gradientTransform="matrix(${g.m.map(n2).join(" ")})"`;
      const st = g.paradas.map(([o, c]) => `<stop offset="${n2(o)}" stop-color="${xmlEsc(c)}"/>`).join("");
      defs.push(g.tipo === "lin" ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n2(g.c[0])}" y1="${n2(g.c[1])}" x2="${n2(g.c[2])}" y2="${n2(g.c[3])}" ${tr}>${st}</linearGradient>`
        : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" fx="${n2(g.c[0])}" fy="${n2(g.c[1])}" cx="${n2(g.c[3])}" cy="${n2(g.c[4])}" r="${n2(g.c[5])}" ${tr}>${st}</radialGradient>`);
      v = `url(#${id})`;
    }
    return `${prop}="${v}"${p.alfa < 1 ? ` ${prop}-opacity="${n2(p.alfa)}"` : ""}`;
  };
  q.clips.forEach((c, i) => defs.push(`<clipPath id="c${i}"><path d="${dDe(c)}"/></clipPath>`));
  const cl = (f: Forma) => (f.clip !== undefined ? ` clip-path="url(#c${f.clip})"` : "");
  const uma = (f: Forma): string => {
    if (f.k === "grupo") return `<g${f.alfa < 1 ? ` opacity="${n2(f.alfa)}"` : ""}${cl(f)}>${f.formas.map(uma).join("")}</g>`;
    if (f.k === "path") {
      if (!f.segs.length) return "";
      if (f.fill && f.fill.alfa === 0 && !f.stroke) return "";
      const s = f.stroke ? ` stroke-width="${n2(f.lw || 1)}"${f.cap && f.cap !== "butt" ? ` stroke-linecap="${f.cap}"` : ""}${f.join && f.join !== "miter" ? ` stroke-linejoin="${f.join}"` : ""}${f.dash?.length ? ` stroke-dasharray="${f.dash.map(n2).join(" ")}"` : ""}` : "";
      return `<path d="${dDe(f.segs)}" ${cor(f.fill, "fill")} ${f.stroke ? cor(f.stroke, "stroke") : ""}${s}${f.regra === "evenodd" ? ' fill-rule="evenodd"' : ""}${cl(f)}/>`;
    }
    if (f.k === "text") {
      const anc = f.align === "center" ? "middle" : f.align === "right" || f.align === "end" ? "end" : "start";
      const bas = f.base === "middle" ? "central" : f.base === "top" || f.base === "hanging" ? "hanging" : f.base === "bottom" || f.base === "ideographic" ? "text-after-edge" : "alphabetic";
      const fn = parseFonte(f.font);
      return `<text transform="matrix(${f.m.map(n2).join(" ")})" font-family="${xmlEsc(fn.family)}, sans-serif" font-size="${n2(fn.size)}" font-weight="${fn.weight}"${fn.style !== "normal" ? ` font-style="${fn.style}"` : ""} text-anchor="${anc}" dominant-baseline="${bas}" ${cor(f.fill, "fill")}${f.stroke ? ` ${cor(f.stroke, "stroke")} stroke-width="${n2(f.lw || 1)}"` : ""} style="white-space:pre"${cl(f)}>${xmlEsc(f.txt)}</text>`;
    }
    const cut = f.sw && (f.sx || f.sy || f.sw !== f.iw || f.sh !== f.ih);
    const img = `<image href="${xmlEsc(f.src)}" x="0" y="0" width="${n2(f.iw || f.w)}" height="${n2(f.ih || f.h)}" preserveAspectRatio="none"/>`;
    if (cut) { const id = "r" + gid++; defs.push(`<clipPath id="${id}"><rect x="${n2(f.sx || 0)}" y="${n2(f.sy || 0)}" width="${n2(f.sw || 0)}" height="${n2(f.sh || 0)}"/></clipPath>`); return `<g${cl(f)}><g transform="matrix(${f.m.map(n2).join(" ")})" clip-path="url(#${id})">${img}</g></g>`; }
    return `<g${cl(f)}><g transform="matrix(${f.m.map(n2).join(" ")})">${img}</g></g>`;
  };
  const corpo = q.formas.map(uma).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${q.W}" height="${q.H}" viewBox="0 0 ${q.W} ${q.H}">\n<defs>${fontes ? `<style>${fontes}</style>` : ""}${defs.join("")}</defs>\n${corpo}\n</svg>\n`;
}

function parseFonte(s: string) {
  const m = /^\s*(italic|oblique)?\s*(normal|small-caps)?\s*(\d{3}|bold|bolder|lighter|normal)?\s*([\d.]+)px(?:\s*\/\s*[\d.a-z%]+)?\s+(.+)$/i.exec(s || "");
  if (!m) return { family: "sans-serif", size: 16, weight: "400", style: "normal" };
  return { style: m[1] || "normal", weight: m[3] === "bold" ? "700" : m[3] || "400", size: +m[4], family: m[5].replace(/"/g, "'") };
}

// ---------- Lottie ----------
const rgba = (c: string): [number, number, number, number] => {
  const k = document.createElement("canvas").getContext("2d")!; k.fillStyle = "#000"; k.fillStyle = c; const v = k.fillStyle as string;
  if (v.startsWith("#")) return [parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255, 1];
  const n = v.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 1]; return [n[0] / 255, n[1] / 255, n[2] / 255, n[3] ?? 1];
};
const r3 = (x: number) => Math.round(x * 10) / 10;
/** Lottie's path: one closed or open contour = vertices with in/out handles relative to each vertex. */
function contornos(segs: Seg[]) {
  const out: { v: number[][]; i: number[][]; o: number[][]; c: boolean }[] = [];
  let cur: { v: number[][]; i: number[][]; o: number[][]; c: boolean } | null = null;
  for (const s of segs) {
    if (s[0] === "M") { cur = { v: [[r3(s[1]), r3(s[2])]], i: [[0, 0]], o: [[0, 0]], c: false }; out.push(cur); }
    else if (!cur) continue;
    else if (s[0] === "L") { cur.v.push([r3(s[1]), r3(s[2])]); cur.i.push([0, 0]); cur.o.push([0, 0]); }
    else if (s[0] === "C") {
      const p = cur.v[cur.v.length - 1]; cur.o[cur.o.length - 1] = [r3(s[1] - p[0]), r3(s[2] - p[1])];
      cur.v.push([r3(s[5]), r3(s[6])]); cur.i.push([r3(s[3] - s[5]), r3(s[4] - s[6])]); cur.o.push([0, 0]);
    } else if (s[0] === "Z") {
      cur.c = true;
      const a = cur.v[0], b = cur.v[cur.v.length - 1];
      if (cur.v.length > 1 && Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) < 0.05) { cur.i[0] = cur.i[cur.i.length - 1]; cur.v.pop(); cur.i.pop(); cur.o.pop(); }
    }
  }
  return out.filter((c) => c.v.length > 1);
}

/** Frames recorded one by one become a "flip book" of vector shapes: one shape layer per frame, shown for that frame.
 * Texts and pictures are left out of the Lottie (a site puts its own text); `textos` counts them. */
export function paraLottie(quadros: Quadro[], fps: number, nome: string) {
  const W = quadros[0]?.W || 1080, H = quadros[0]?.H || 1920;
  let textos = 0, imagens = 0;
  const layers = quadros.map((q, k) => {
    const it: any[] = [];
    const planas: Forma[] = [];
    const achata = (fs: Forma[], alfa: number) => { for (const f of fs) { if (f.k === "grupo") achata(f.formas, alfa * f.alfa); else if (f.k === "path" && alfa < 1) planas.push({ ...f, fill: f.fill && { ...f.fill, alfa: f.fill.alfa * alfa }, stroke: f.stroke && { ...f.stroke, alfa: f.stroke.alfa * alfa } }); else planas.push(f); } };
    achata(q.formas, 1);
    for (const f of planas) {
      if (f.k === "text") { textos++; continue; }
      if (f.k === "img") { imagens++; continue; }
      if (f.k === "grupo") continue;
      if (!f.segs.length || (f.fill && f.fill.alfa === 0 && !f.stroke)) continue;
      const cs = contornos(f.segs);
      if (!cs.length) continue;
      const g: any[] = cs.map((c) => ({ ty: "sh", ks: { a: 0, k: c } }));
      if (f.fill) { const c = rgba(f.fill.cor); g.push({ ty: "fl", c: { a: 0, k: [c[0], c[1], c[2], 1] }, o: { a: 0, k: Math.round(c[3] * f.fill.alfa * 100) }, r: f.regra === "evenodd" ? 2 : 1 }); }
      if (f.stroke) { const c = rgba(f.stroke.cor); g.push({ ty: "st", c: { a: 0, k: [c[0], c[1], c[2], 1] }, o: { a: 0, k: Math.round(c[3] * f.stroke.alfa * 100) }, w: { a: 0, k: r3(f.lw || 1) }, lc: f.cap === "round" ? 2 : f.cap === "square" ? 3 : 1, lj: f.join === "round" ? 2 : f.join === "bevel" ? 3 : 1, ml: 4 }); }
      g.push({ ty: "tr", p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } });
      it.push({ ty: "gr", it: g });
    }
    // Lottie draws the first item on top: the film's order is backwards
    it.reverse();
    return { ddd: 0, ind: k + 1, ty: 4, nm: `quadro ${k + 1}`, sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [0, 0, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, ao: 0, shapes: it, ip: k, op: k + 1, st: 0, bm: 0 };
  });
  return { json: { v: "5.7.4", fr: fps, ip: 0, op: quadros.length, w: W, h: H, nm: nome, ddd: 0, assets: [], layers }, textos, imagens };
}
