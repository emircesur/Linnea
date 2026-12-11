// Graphic templates: ready layers (lower third, title with a highlight, measure label, stamp, closing call, lines and an
// arrow that draw themselves) in a look of your choice: a colour palette (or your own two colours), a font, a size and
// a length. Each shows only the fields that change; "Put in the film" adds its layers at the playhead, in a group of
// their own (they move together), and hovering the button shows them on the frame first. Plain layers: nothing new
// in the engine.
import { tx } from "./i18n";
import { useState } from "react";
import type { Item } from "./Motion";
import { FONTS, group, r2, uid } from "./LayerOps";
import type { Sample } from "./library-panel";

type Json = Record<string, any>;
/** The colours a template is drawn in: `main` fills the boxes, `accent` marks and highlights, `onMain` and `sub` are
 *  the first and second lines on a box, `ink` is text straight on the picture; `pill` puts the highlight on a box. */
export type Look = { main: string; accent: string; onMain: string; sub: string; ink: string; pill: boolean; font: string; k: number };
type Palette = { id: string; name: string } & Omit<Look, "font" | "k">;
type Field = [string, string, string];   // key, label, default
type Template = { id: string; name: string; dur: number; inputs: Field[]; make: (v: Json, L: Look, b: { t: number; W: number; H: number }) => Item[] };

export const PALETTES: Palette[] = [
  { id: "navy", name: "Navy and gold", main: "#14213D", accent: "#C9962B", onMain: "#FFFFFF", sub: "#F7F5EF", ink: "#FFFFFF", pill: false },
  { id: "gold", name: "Gold and navy", main: "#C9962B", accent: "#14213D", onMain: "#14213D", sub: "#14213D", ink: "#14213D", pill: true },
  { id: "night", name: "Black and yellow", main: "#111111", accent: "#FFD400", onMain: "#FFFFFF", sub: "#E6E6E6", ink: "#FFFFFF", pill: false },
  { id: "paper", name: "White and black", main: "#FFFFFF", accent: "#111111", onMain: "#111111", sub: "#4A4A4A", ink: "#111111", pill: true },
  { id: "coral", name: "Coral", main: "#E4572E", accent: "#FFC857", onMain: "#FFFFFF", sub: "#FFE8DC", ink: "#FFFFFF", pill: false },
  { id: "forest", name: "Forest", main: "#1E3D2F", accent: "#E9C46A", onMain: "#F7F5EF", sub: "#CFE3D6", ink: "#FFFFFF", pill: false },
  { id: "plum", name: "Plum and pink", main: "#3D1E4F", accent: "#FF8FB1", onMain: "#FFFFFF", sub: "#F2D7E6", ink: "#FFFFFF", pill: false },
  { id: "teal", name: "Teal and orange", main: "#0F5257", accent: "#F28C28", onMain: "#FFFFFF", sub: "#CDE7E5", ink: "#FFFFFF", pill: false },
  { id: "news", name: "News red", main: "#C8102E", accent: "#FFFFFF", onMain: "#FFFFFF", sub: "#FFE5E9", ink: "#FFFFFF", pill: false },
  { id: "pastel", name: "Pastel", main: "#F4E1D2", accent: "#7A9E9F", onMain: "#2E2A28", sub: "#5E5550", ink: "#2E2A28", pill: true },
];

/** Dark text on a light colour, white on a dark one. */
const textOn = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1], 16), lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const y = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return y > 0.4 ? "#111111" : "#FFFFFF";
};
/** Your own two colours: the text colours follow from them. */
const customPalette = (main: string, accent: string): Palette => {
  const on = textOn(main);
  return { id: "custom", name: "Custom", main, accent, onMain: on, sub: on, ink: "#FFFFFF", pill: false };
};

const base = (t: number, dur: number): Json => ({ id: uid("l"), kind: "text", t0: r2(t), t1: r2(t + dur), opacity: 1, fade: 0.25 });

export const TEMPLATES: Template[] = [
  { id: "third", name: "Lower third", dur: 4, inputs: [["l1", "First line", "Your name"], ["l2", "Second line", "What you do"]],
    make: (v, L, { t, W, H }) => {
      const m = Math.min(W, H) * L.k;
      return [{ ...base(t, 4), kind: "lower", label: tx("Lower third"), x: Math.round(W * 0.06), y: Math.round(H * 0.72), w: Math.round(W * 0.78), h: Math.round(m * 0.15),
        text: v.l1, sub: v.l2, bg: L.main, accent: L.accent, color: L.onMain, subColor: L.sub, font: L.font, reveal: 0.6 } as unknown as Item];
    } },
  { id: "title", name: "Title card", dur: 3, inputs: [["l1", "Title", "Big news"], ["l2", "Highlight", "Made simple."]],
    make: (v, L, { t, W, H }) => {
      const m = Math.min(W, H) * L.k, s = Math.round(m * 0.1);
      const line1 = { ...base(t, 3), label: tx("Title card"), text: v.l1, x: Math.round(W * 0.06), y: Math.round(H * 0.3), w: Math.round(W * 0.88), h: Math.round(s * 1.3), size: s, weight: 800, font: L.font, color: L.ink, anim: "slide-up" };
      const two = { ...base(t + 0.25, 2.75), label: tx("Highlight"), text: v.l2, x: line1.x, y: line1.y + line1.h, w: line1.w, h: line1.h, size: s, weight: 800, font: L.font, color: L.pill ? L.onMain : L.accent, anim: "slide-up",
        ...(L.pill ? { hug: { px: Math.round(s * 0.35), py: Math.round(s * 0.12), anchor: "center" }, bg: L.main, radius: Math.round(s * 0.2) } : {}) };
      return [line1 as unknown as Item, two as unknown as Item];
    } },
  { id: "measure", name: "Measure label", dur: 3, inputs: [["l1", "Measure", "120 × 80 cm"]],
    make: (v, L, { t, W, H }) => {
      const s = Math.round(Math.min(W, H) * L.k * 0.055);
      return [{ ...base(t, 3), label: tx("Measure label"), text: v.l1, x: Math.round(W * 0.3), y: Math.round(H * 0.55), w: Math.round(W * 0.4), h: Math.round(s * 1.8), size: s, weight: 700, font: L.font,
        color: L.onMain, bg: L.main, border: L.accent, borderWidth: 3, radius: Math.round(s * 0.4), hug: { px: Math.round(s * 0.6), py: Math.round(s * 0.35), anchor: "center" }, anim: "pop" } as unknown as Item];
    } },
  { id: "stamp", name: "Stamp", dur: 2.5, inputs: [["l1", "Stamp", "NEW"]],
    make: (v, L, { t, W, H }) => {
      const s = Math.round(Math.min(W, H) * L.k * 0.09);
      return [{ ...base(t, 2.5), label: tx("Stamp"), text: v.l1, x: Math.round(W * 0.15), y: Math.round(H * 0.42), w: Math.round(W * 0.7), h: Math.round(s * 1.7), size: s, weight: 900, font: L.font, upper: true,
        color: L.main, border: L.main, borderWidth: Math.round(s * 0.09), radius: Math.round(s * 0.15), rot: -8, anim: "zoom", fade: 0.18,
        hug: { px: Math.round(s * 0.45), py: Math.round(s * 0.3), anchor: "center" } } as unknown as Item];
    } },
  { id: "call", name: "Closing call", dur: 3.5, inputs: [["l1", "Call", "Follow for more"], ["l2", "Site or phone", "@yourhandle"]],
    make: (v, L, { t, W, H }) => {
      const m = Math.min(W, H) * L.k, s = Math.round(m * 0.07);
      const box = { ...base(t, 3.5), kind: "rect", label: tx("Closing call"), x: Math.round(W * 0.08), y: Math.round(H * 0.62), w: Math.round(W * 0.84), h: Math.round(s * 3.4), bg: L.main, radius: Math.round(s * 0.35), anim: "slide-up", text: undefined };
      const a = { ...base(t + 0.15, 3.35), label: tx("Call"), text: v.l1, x: box.x, y: box.y + Math.round(s * 0.45), w: box.w, h: Math.round(s * 1.3), size: s, weight: 800, font: L.font, color: L.onMain, anim: "fade" };
      const b = { ...base(t + 0.35, 3.15), label: tx("Site or phone"), text: v.l2, x: box.x, y: a.y + a.h + Math.round(s * 0.15), w: box.w, h: Math.round(s * 1.1), size: Math.round(s * 0.62), weight: 600, font: L.font, color: L.accent, anim: "fade" };
      return [box as unknown as Item, a as unknown as Item, b as unknown as Item];
    } },
  // lines that draw themselves, for the boxes' measures: the bar is revealed
  // by the engine's "wipe" over `fade` seconds, the ticks come at its two ends, the measure pops in after it
  ...(["h", "v"] as const).map((o): Template => ({ id: "dimension-" + o, name: o === "h" ? "Measure line that draws (across)" : "Measure line that draws (up)", dur: 3.5,
    inputs: [["l1", "Measure", o === "h" ? "120 cm" : "80 cm"]],
    make: (v, look, { t, W, H }) => {
      const m = Math.min(W, H) * look.k, lw = Math.max(3, Math.round(m * 0.006)), tk = Math.round(m * 0.04), color = look.main, s = Math.round(m * 0.045), d = 0.7;
      const L = Math.round(o === "h" ? W * 0.7 : H * 0.35), cx = Math.round(W / 2), cy = Math.round(H / 2);
      const stroke = (x: number, y: number, w: number, h: number, t0: number, extra: Json) => ({ ...base(t0, 3.5 - (t0 - t)), kind: "rect", label: tx("Line"), text: undefined, x, y, w, h, bg: color, radius: 0, ...extra });
      const bar = o === "h"
        ? stroke(cx - L / 2, cy - lw / 2, L, lw, t, { anim: "wipe", fade: d })
        : stroke(cx - L / 2, cy - lw / 2, L, lw, t, { anim: "wipe", fade: d, rot: -90 });
      const p1 = o === "h" ? stroke(cx - L / 2 - lw / 2, cy - tk / 2, lw, tk, t, { anim: "fade", fade: 0.12 }) : stroke(cx - tk / 2, cy + L / 2 - lw / 2, tk, lw, t, { anim: "fade", fade: 0.12 });
      const p2 = o === "h" ? stroke(cx + L / 2 - lw / 2, cy - tk / 2, lw, tk, t + d, { anim: "pop", fade: 0.15 }) : stroke(cx - tk / 2, cy - L / 2 - lw / 2, tk, lw, t + d, { anim: "pop", fade: 0.15 });
      const rot = { ...base(t + d, 3.5 - d), label: tx("Measure"), text: v.l1, size: s, weight: 700, font: look.font, color: look.onMain, bg: color,
        radius: Math.round(s * 0.3), anim: "pop", hug: { px: Math.round(s * 0.5), py: Math.round(s * 0.25), anchor: "center" },
        x: o === "h" ? cx - Math.round(s * 2) : cx + tk, y: o === "h" ? cy - tk - Math.round(s * 1.8) : cy - Math.round(s * 0.8), w: Math.round(s * 4), h: Math.round(s * 1.5) };
      return [bar, p1, p2, rot].map((x) => x as unknown as Item);
    } })),
  { id: "arrow", name: "Arrow that draws", dur: 3, inputs: [],
    make: (_v, L, { t, W, H }) => {
      const m = Math.min(W, H) * L.k;
      return [{ ...base(t, 3), kind: "arrow", label: tx("Arrow that draws"), text: undefined, x: Math.round(W * 0.3), y: Math.round(H * 0.4), w: Math.round(W * 0.3), h: Math.round(H * 0.1), color: L.main, width: Math.round(m * 0.012), reveal: 0.6, anim: "none" } as unknown as Item];
    } },
];

/** The template's layers put into the film's list (grouped when there is more than one); the new ids. `len` stretches
 *  or shortens the template's own length (its layers keep their order and spacing in time). */
export function putTemplate(items: Item[], md: Template, v: Json, look: Look, b: { t: number; dur: number; W: number; H: number; len?: number }): { items: Item[]; ids: string[] } {
  const len = Math.max(0.5, Math.min(b.len || md.dur, b.dur || md.dur)), k = len / md.dur;
  const t = Math.max(0, Math.min(b.t, Math.max(0, b.dur - len)));
  const added = md.make(v, look, { t, W: b.W, H: b.H }).map((x) => ({ ...x, t0: r2(t + (x.t0 - t) * k), t1: r2(Math.min(b.dur, t + (x.t1 - t) * k)) }));
  const everything = [...items, ...added];
  if (added.length < 2) return { items: everything, ids: added.map((x) => x.id) };
  const g = group(everything, added.map((x) => x.id), t);
  return { items: g.items.map((x) => (x.id === g.id ? { ...x, label: tx(md.name) } : x)), ids: g.id ? [g.id] : added.map((x) => x.id) };
}

// the look chosen last is kept for the next film
type Choice = { palette: string; main: string; accent: string; font: string; k: number };
const KEY = "ws.templates.look";
const DEFAULT: Choice = { palette: "navy", main: "#2E66F0", accent: "#FFD166", font: "Rubik", k: 1 };
const loadChoice = (): Choice => { try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return DEFAULT; } };
const TEMPLATE_FONTS: [string, string][] = [["Rubik", "Rubik"], ...FONTS];

export function GraphicTemplates({ items, t, dur, W, H, ready, sample }: {
  items: Item[]; t: number; dur: number; W: number; H: number; ready: (items: Item[], ids: string[], name: string) => void; sample?: (q: Sample | null) => void;
}) {
  const [which, setWhich] = useState(TEMPLATES[0].id);
  const [choice, setChoice0] = useState<Choice>(loadChoice);
  const setChoice = (c: Partial<Choice>) => { const n = { ...choice, ...c }; setChoice0(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* private window */ } };
  const [vals, setVals] = useState<Record<string, Json>>({});
  const [lens, setLens] = useState<Record<string, number>>({});
  const md = TEMPLATES.find((x) => x.id === which)!;
  const len = lens[md.id] ?? md.dur;
  const pal = choice.palette === "custom" ? customPalette(choice.main, choice.accent) : PALETTES.find((p) => p.id === choice.palette) || PALETTES[0];
  const look: Look = { ...pal, font: choice.font || "Rubik", k: choice.k || 1 };
  const v: Json = Object.fromEntries(md.inputs.map(([k, , d]) => [k, vals[md.id]?.[k] ?? tx(d)]));
  const make = () => putTemplate(items, md, v, look, { t, dur, W, H, len });
  const ver = () => { const r = make(); const t0 = Math.max(0, Math.min(t, Math.max(0, dur - len))); sample?.({ l: r.items, a: t0 + 0.2, b: t0 + Math.min(len, 1.6) }); };
  const swatch = (p: Palette) => <span className="ws-tpl-sw" aria-hidden><i style={{ background: p.main }} /><i style={{ background: p.accent }} /></span>;
  return (
    <div className="ws-mod">
      <div className="ws-bib-l">
        {TEMPLATES.map((x) => <div key={x.id} className="ws-bib-i"><button className={`grow ws-bib-b${x.id === which ? " on" : ""}`} title={tx(x.name)} onClick={() => setWhich(x.id)}>{tx(x.name)}</button></div>)}
      </div>
      <div className="ws-mod-c">{tx("Colours")}
        <div className="ws-tpl-pals">
          {[...PALETTES, customPalette(choice.main, choice.accent)].map((p) => (
            <button key={p.id} className={choice.palette === p.id ? "on" : ""} title={tx(p.name)} onClick={() => setChoice({ palette: p.id })}>{swatch(p)}<span>{tx(p.name)}</span></button>
          ))}
        </div>
      </div>
      {choice.palette === "custom" && (
        <div className="ws-tpl-row">
          <label className="ws-mod-c">{tx("Main colour")}<input type="color" className="ws-tpl-pick" value={choice.main} onChange={(e) => setChoice({ main: e.target.value })} /></label>
          <label className="ws-mod-c">{tx("Accent colour")}<input type="color" className="ws-tpl-pick" value={choice.accent} onChange={(e) => setChoice({ accent: e.target.value })} /></label>
        </div>
      )}
      <label className="ws-mod-c">{tx("Font")}
        <select className="select" value={choice.font} onChange={(e) => setChoice({ font: e.target.value })}>
          {TEMPLATE_FONTS.map(([f, l]) => <option key={f || "system"} value={f}>{l}</option>)}
        </select>
      </label>
      <div className="ws-tpl-row">
        <label className="ws-mod-c"><span>{tx("Size")} <span className="muted num">{Math.round((choice.k || 1) * 100)}%</span></span>
          <input type="range" min={60} max={160} step={5} value={Math.round((choice.k || 1) * 100)} onChange={(e) => setChoice({ k: +e.target.value / 100 })} />
        </label>
        <label className="ws-mod-c">{tx("Length, s")}
          <input className="input num" type="number" min={0.5} max={30} step={0.5} value={len} onChange={(e) => setLens({ ...lens, [md.id]: Math.max(0.5, Math.min(30, +e.target.value || md.dur)) })} />
        </label>
      </div>
      {md.inputs.map(([k, l]) => (
        <label key={k} className="ws-mod-c">{tx(l)}<input className="input" value={v[k]} onChange={(e) => setVals({ ...vals, [md.id]: { ...vals[md.id], [k]: e.target.value } })} /></label>
      ))}
      <button className="btn sm" onMouseEnter={ver} onMouseLeave={() => sample?.(null)} onClick={() => { sample?.(null); const r = make(); ready(r.items, r.ids, tx(md.name)); }}>{tx("Put in the film at the playhead")}</button>
    </div>
  );
}
