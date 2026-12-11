// a frame of the film as vector drawing, for "Frame as SVG" and "Lottie".
// The film draws on a canvas; while a frame is drawn here, every drawing call (paths, rectangles, arcs, texts, pictures,
// gradients, clips) is written down in frame pixels, then turned into SVG or into Lottie shapes. Drawings made on a
// hidden canvas and pasted in (the box from the calculator, for one) come along as vectors too.
// Left out (drawn as if they were not there): shadows, blur and other filters, blend modes; a pattern fill becomes grey.

import { FilmPage, hiddenPage } from "./page";
type M = [number, number, number, number, number, number];   // a b c d e f
type Seg = ["M", number, number] | ["L", number, number] | ["C", number, number, number, number, number, number] | ["Z"];
type Paint = { color: string; alpha: number; grad?: Grad };
type Grad = { kind: "lin" | "rad"; c: number[]; stops: [number, string][]; m: M };
export type Shape =
  | { k: "path"; segs: Seg[]; fill?: Paint; stroke?: Paint; lw?: number; cap?: string; join?: string; dash?: number[]; rule?: string; clip?: number }
  | { k: "text"; txt: string; m: M; font: string; fill?: Paint; stroke?: Paint; lw?: number; align: string; base: string; clip?: number }
  | { k: "img"; src: string; m: M; w: number; h: number; clip?: number; sx?: number; sy?: number; sw?: number; sh?: number; iw?: number; ih?: number }
  | { k: "group"; shapes: Shape[]; alpha: number; clip?: number };
export type Frame = { W: number; H: number; shapes: Shape[]; clips: Seg[][]; outside: string[] };


/** Draw second `t` in a page opened with openRecordable and write down what it draws. */
export async function recordFrame(page: FilmPage, t: number): Promise<Frame> {
  return page.record<Frame>(t);
}

/** A hidden copy of the film's page, from the film's own origin, opened for recording: the server puts the recorder
 *  (crates/core/src/film_recorder.js) in before the film's own scripts, which keep the drawing calls they find when
 *  they load. Close it with `.dismiss()`. */
export async function openRecordable(url: string, W: number, H: number): Promise<{ page: FilmPage; dismiss: () => void }> {
  const u = new URL(url, location.href); u.hash = ""; u.search = ""; u.searchParams.set("rec", "1");
  const { page, close } = await hiddenPage(u.href, W, H);
  return { page, dismiss: close };
}

// ---------- SVG ----------
const n2 = (x: number) => (Math.round(x * 100) / 100).toString();
const dDe = (segs: Seg[]) => segs.map((s) => s[0] + (s.length > 1 ? (s.slice(1) as number[]).map(n2).join(" ") : "")).join("");
const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function toSVG(q: Frame, fonts = ""): string {
  const defs: string[] = []; let gid = 0;
  const color = (p: Paint | undefined, prop: "fill" | "stroke") => {
    if (!p) return `${prop}="none"`;
    let v = xmlEsc(p.color);
    if (p.grad && p.grad.stops.length) {
      const id = "g" + gid++; const g = p.grad; const tr = `gradientTransform="matrix(${g.m.map(n2).join(" ")})"`;
      const st = g.stops.map(([o, c]) => `<stop offset="${n2(o)}" stop-color="${xmlEsc(c)}"/>`).join("");
      defs.push(g.kind === "lin" ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n2(g.c[0])}" y1="${n2(g.c[1])}" x2="${n2(g.c[2])}" y2="${n2(g.c[3])}" ${tr}>${st}</linearGradient>`
        : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" fx="${n2(g.c[0])}" fy="${n2(g.c[1])}" cx="${n2(g.c[3])}" cy="${n2(g.c[4])}" r="${n2(g.c[5])}" ${tr}>${st}</radialGradient>`);
      v = `url(#${id})`;
    }
    return `${prop}="${v}"${p.alpha < 1 ? ` ${prop}-opacity="${n2(p.alpha)}"` : ""}`;
  };
  q.clips.forEach((c, i) => defs.push(`<clipPath id="c${i}"><path d="${dDe(c)}"/></clipPath>`));
  const cl = (f: Shape) => (f.clip !== undefined ? ` clip-path="url(#c${f.clip})"` : "");
  const one = (f: Shape): string => {
    if (f.k === "group") return `<g${f.alpha < 1 ? ` opacity="${n2(f.alpha)}"` : ""}${cl(f)}>${f.shapes.map(one).join("")}</g>`;
    if (f.k === "path") {
      if (!f.segs.length) return "";
      if (f.fill && f.fill.alpha === 0 && !f.stroke) return "";
      const s = f.stroke ? ` stroke-width="${n2(f.lw || 1)}"${f.cap && f.cap !== "butt" ? ` stroke-linecap="${f.cap}"` : ""}${f.join && f.join !== "miter" ? ` stroke-linejoin="${f.join}"` : ""}${f.dash?.length ? ` stroke-dasharray="${f.dash.map(n2).join(" ")}"` : ""}` : "";
      return `<path d="${dDe(f.segs)}" ${color(f.fill, "fill")} ${f.stroke ? color(f.stroke, "stroke") : ""}${s}${f.rule === "evenodd" ? ' fill-rule="evenodd"' : ""}${cl(f)}/>`;
    }
    if (f.k === "text") {
      const anc = f.align === "center" ? "middle" : f.align === "right" || f.align === "end" ? "end" : "start";
      const bas = f.base === "middle" ? "central" : f.base === "top" || f.base === "hanging" ? "hanging" : f.base === "bottom" || f.base === "ideographic" ? "text-after-edge" : "alphabetic";
      const fn = parseFont(f.font);
      return `<text transform="matrix(${f.m.map(n2).join(" ")})" font-family="${xmlEsc(fn.family)}, sans-serif" font-size="${n2(fn.size)}" font-weight="${fn.weight}"${fn.style !== "normal" ? ` font-style="${fn.style}"` : ""} text-anchor="${anc}" dominant-baseline="${bas}" ${color(f.fill, "fill")}${f.stroke ? ` ${color(f.stroke, "stroke")} stroke-width="${n2(f.lw || 1)}"` : ""} style="white-space:pre"${cl(f)}>${xmlEsc(f.txt)}</text>`;
    }
    const cut = f.sw && (f.sx || f.sy || f.sw !== f.iw || f.sh !== f.ih);
    const img = `<image href="${xmlEsc(f.src)}" x="0" y="0" width="${n2(f.iw || f.w)}" height="${n2(f.ih || f.h)}" preserveAspectRatio="none"/>`;
    if (cut) { const id = "r" + gid++; defs.push(`<clipPath id="${id}"><rect x="${n2(f.sx || 0)}" y="${n2(f.sy || 0)}" width="${n2(f.sw || 0)}" height="${n2(f.sh || 0)}"/></clipPath>`); return `<g${cl(f)}><g transform="matrix(${f.m.map(n2).join(" ")})" clip-path="url(#${id})">${img}</g></g>`; }
    return `<g${cl(f)}><g transform="matrix(${f.m.map(n2).join(" ")})">${img}</g></g>`;
  };
  const body = q.shapes.map(one).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${q.W}" height="${q.H}" viewBox="0 0 ${q.W} ${q.H}">\n<defs>${fonts ? `<style>${fonts}</style>` : ""}${defs.join("")}</defs>\n${body}\n</svg>\n`;
}

function parseFont(s: string) {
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
function outlines(segs: Seg[]) {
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
 * Texts and pictures are left out of the Lottie (a site puts its own text); `texts` counts them. */
export function toLottie(frames: Frame[], fps: number, name: string) {
  const W = frames[0]?.W || 1080, H = frames[0]?.H || 1920;
  let texts = 0, images = 0;
  const layers = frames.map((q, k) => {
    const it: any[] = [];
    const flat: Shape[] = [];
    const flatten = (fs: Shape[], alpha: number) => { for (const f of fs) { if (f.k === "group") flatten(f.shapes, alpha * f.alpha); else if (f.k === "path" && alpha < 1) flat.push({ ...f, fill: f.fill && { ...f.fill, alpha: f.fill.alpha * alpha }, stroke: f.stroke && { ...f.stroke, alpha: f.stroke.alpha * alpha } }); else flat.push(f); } };
    flatten(q.shapes, 1);
    for (const f of flat) {
      if (f.k === "text") { texts++; continue; }
      if (f.k === "img") { images++; continue; }
      if (f.k === "group") continue;
      if (!f.segs.length || (f.fill && f.fill.alpha === 0 && !f.stroke)) continue;
      const cs = outlines(f.segs);
      if (!cs.length) continue;
      const g: any[] = cs.map((c) => ({ ty: "sh", ks: { a: 0, k: c } }));
      if (f.fill) { const c = rgba(f.fill.color); g.push({ ty: "fl", c: { a: 0, k: [c[0], c[1], c[2], 1] }, o: { a: 0, k: Math.round(c[3] * f.fill.alpha * 100) }, r: f.rule === "evenodd" ? 2 : 1 }); }
      if (f.stroke) { const c = rgba(f.stroke.color); g.push({ ty: "st", c: { a: 0, k: [c[0], c[1], c[2], 1] }, o: { a: 0, k: Math.round(c[3] * f.stroke.alpha * 100) }, w: { a: 0, k: r3(f.lw || 1) }, lc: f.cap === "round" ? 2 : f.cap === "square" ? 3 : 1, lj: f.join === "round" ? 2 : f.join === "bevel" ? 3 : 1, ml: 4 }); }
      g.push({ ty: "tr", p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } });
      it.push({ ty: "gr", it: g });
    }
    // Lottie draws the first item on top: the film's order is backwards
    it.reverse();
    return { ddd: 0, ind: k + 1, ty: 4, nm: `frame ${k + 1}`, sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [0, 0, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, ao: 0, shapes: it, ip: k, op: k + 1, st: 0, bm: 0 };
  });
  return { json: { v: "5.7.4", fr: fps, ip: 0, op: frames.length, w: W, h: H, nm: name, ddd: 0, assets: [], layers }, texts, images };
}
