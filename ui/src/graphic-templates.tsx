// graphics templates (FilmCraft K and L, FigCraft's components with variants,
//). Ready layers in a navy and gold look (navy #14213D, gold #C9962B, cream #F7F5EF, Rubik): lower third,
// title with a highlight, measure label, stamp and the closing call. Each has a navy and a gold version
// and shows only the fields that change; "Put in the film" adds its layers at the playhead, in a group of their own
// (they move together), with the hover look of patch 4 before. Plain layers: nothing new in the engine.
import { tx } from "./i18n";
import { useState } from "react";
import type { Item } from "./Motion";
import { group, r2, uid } from "./LayerOps";
import type { Sample } from "./library-panel";

type Json = Record<string, any>;
type Variant = "blue" | "gold";
const NAVY = "#14213D", GOLD = "#C9962B", CREAM = "#F7F5EF", FONT = "Rubik";
type Field = [string, string, string];   // key, label, default
type Template = { id: string; name: string; dur: number; inputs: Field[]; make: (v: Json, color: Variant, b: { t: number; W: number; H: number }) => Item[] };

const base = (t: number, dur: number): Json => ({ id: uid("l"), kind: "text", t0: r2(t), t1: r2(t + dur), opacity: 1, fade: 0.25 });
const background = (c: Variant) => (c === "blue" ? NAVY : GOLD);
const highlight = (c: Variant) => (c === "blue" ? GOLD : NAVY);

export const TEMPLATES: Template[] = [
  { id: "third", name: "Lower third", dur: 4, inputs: [["l1", "First line", "Your company"], ["l2", "Second line", "Since 1990"]],
    make: (v, c, { t, W, H }) => {
      const m = Math.min(W, H);
      return [{ ...base(t, 4), kind: "lower", label: tx("Lower third"), x: Math.round(W * 0.06), y: Math.round(H * 0.72), w: Math.round(W * 0.78), h: Math.round(m * 0.15),
        text: v.l1, sub: v.l2, bg: background(c), accent: highlight(c), subColor: c === "blue" ? CREAM : "#ffffff", font: FONT, reveal: 0.6 } as unknown as Item];
    } },
  { id: "title", name: "Title card", dur: 3, inputs: [["l1", "Title", "Heavy load?"], ["l2", "Highlight", "Built to carry it."]],
    make: (v, c, { t, W, H }) => {
      const m = Math.min(W, H), s = Math.round(m * 0.1);
      const line1 = { ...base(t, 3), label: tx("Title card"), text: v.l1, x: Math.round(W * 0.06), y: Math.round(H * 0.3), w: Math.round(W * 0.88), h: Math.round(s * 1.3), size: s, weight: 800, font: FONT, color: c === "blue" ? "#ffffff" : NAVY, anim: "slide-up" };
      const two = { ...base(t + 0.25, 2.75), label: tx("Highlight"), text: v.l2, x: line1.x, y: line1.y + line1.h, w: line1.w, h: line1.h, size: s, weight: 800, font: FONT, color: c === "blue" ? GOLD : "#ffffff", anim: "slide-up",
        ...(c === "gold" ? { hug: { px: Math.round(s * 0.35), py: Math.round(s * 0.12), anchor: "center" }, bg: GOLD, radius: Math.round(s * 0.2) } : {}) };
      return [line1 as unknown as Item, two as unknown as Item];
    } },
  { id: "measure", name: "Measure label", dur: 3, inputs: [["l1", "Measure", "120 x 80 x 60 cm"]],
    make: (v, c, { t, W, H }) => {
      const s = Math.round(Math.min(W, H) * 0.055);
      return [{ ...base(t, 3), label: tx("Measure label"), text: v.l1, x: Math.round(W * 0.3), y: Math.round(H * 0.55), w: Math.round(W * 0.4), h: Math.round(s * 1.8), size: s, weight: 700, font: FONT,
        color: c === "blue" ? "#ffffff" : NAVY, bg: background(c), border: highlight(c), borderWidth: 3, radius: Math.round(s * 0.4), hug: { px: Math.round(s * 0.6), py: Math.round(s * 0.35), anchor: "center" }, anim: "pop" } as unknown as Item];
    } },
  { id: "stamp", name: "Stamp", dur: 2.5, inputs: [["l1", "Stamp", "NEW"]],
    make: (v, c, { t, W, H }) => {
      const s = Math.round(Math.min(W, H) * 0.09);
      return [{ ...base(t, 2.5), label: tx("Stamp"), text: v.l1, x: Math.round(W * 0.15), y: Math.round(H * 0.42), w: Math.round(W * 0.7), h: Math.round(s * 1.7), size: s, weight: 900, font: FONT, upper: true,
        color: c === "blue" ? NAVY : GOLD, border: c === "blue" ? NAVY : GOLD, borderWidth: Math.round(s * 0.09), radius: Math.round(s * 0.15), rot: -8, anim: "zoom", fade: 0.18,
        hug: { px: Math.round(s * 0.45), py: Math.round(s * 0.3), anchor: "center" } } as unknown as Item];
    } },
  { id: "call", name: "Closing call", dur: 3.5, inputs: [["l1", "Call", "Get in touch"], ["l2", "Site or phone", "example.com"]],
    make: (v, c, { t, W, H }) => {
      const m = Math.min(W, H), s = Math.round(m * 0.07);
      const box = { ...base(t, 3.5), kind: "rect", label: tx("Closing call"), x: Math.round(W * 0.08), y: Math.round(H * 0.62), w: Math.round(W * 0.84), h: Math.round(s * 3.4), bg: background(c), radius: Math.round(s * 0.35), anim: "slide-up", text: undefined };
      const a = { ...base(t + 0.15, 3.35), label: tx("Call"), text: v.l1, x: box.x, y: box.y + Math.round(s * 0.45), w: box.w, h: Math.round(s * 1.3), size: s, weight: 800, font: FONT, color: "#ffffff", anim: "fade" };
      const b = { ...base(t + 0.35, 3.15), label: tx("Site or phone"), text: v.l2, x: box.x, y: a.y + a.h + Math.round(s * 0.15), w: box.w, h: Math.round(s * 1.1), size: Math.round(s * 0.62), weight: 600, font: FONT, color: c === "blue" ? GOLD : NAVY, anim: "fade" };
      return [box as unknown as Item, a as unknown as Item, b as unknown as Item];
    } },
  // lines that draw themselves (EffectCraft's trim paths), for the boxes' measures: the bar is revealed
  // by the engine's "wipe" over `fade` seconds, the ticks come at its two ends, the measure pops in after it
  ...(["h", "v"] as const).map((o): Template => ({ id: "dimension-" + o, name: o === "h" ? "Measure line that draws (across)" : "Measure line that draws (up)", dur: 3.5,
    inputs: [["l1", "Measure", o === "h" ? "120 cm" : "80 cm"]],
    make: (v, c, { t, W, H }) => {
      const m = Math.min(W, H), lw = Math.max(3, Math.round(m * 0.006)), tk = Math.round(m * 0.04), color = c === "blue" ? NAVY : GOLD, s = Math.round(m * 0.045), d = 0.7;
      const L = Math.round(o === "h" ? W * 0.7 : H * 0.35), cx = Math.round(W / 2), cy = Math.round(H / 2);
      const stroke = (x: number, y: number, w: number, h: number, t0: number, extra: Json) => ({ ...base(t0, 3.5 - (t0 - t)), kind: "rect", label: tx("Line"), text: undefined, x, y, w, h, bg: color, radius: 0, ...extra });
      const bar = o === "h"
        ? stroke(cx - L / 2, cy - lw / 2, L, lw, t, { anim: "wipe", fade: d })
        : stroke(cx - L / 2, cy - lw / 2, L, lw, t, { anim: "wipe", fade: d, rot: -90 });
      const p1 = o === "h" ? stroke(cx - L / 2 - lw / 2, cy - tk / 2, lw, tk, t, { anim: "fade", fade: 0.12 }) : stroke(cx - tk / 2, cy + L / 2 - lw / 2, tk, lw, t, { anim: "fade", fade: 0.12 });
      const p2 = o === "h" ? stroke(cx + L / 2 - lw / 2, cy - tk / 2, lw, tk, t + d, { anim: "pop", fade: 0.15 }) : stroke(cx - tk / 2, cy - L / 2 - lw / 2, tk, lw, t + d, { anim: "pop", fade: 0.15 });
      const rot = { ...base(t + d, 3.5 - d), label: tx("Measure"), text: v.l1, size: s, weight: 700, font: FONT, color: c === "blue" ? "#ffffff" : NAVY, bg: color === NAVY ? NAVY : GOLD,
        radius: Math.round(s * 0.3), anim: "pop", hug: { px: Math.round(s * 0.5), py: Math.round(s * 0.25), anchor: "center" },
        x: o === "h" ? cx - Math.round(s * 2) : cx + tk, y: o === "h" ? cy - tk - Math.round(s * 1.8) : cy - Math.round(s * 0.8), w: Math.round(s * 4), h: Math.round(s * 1.5) };
      return [bar, p1, p2, rot].map((x) => x as unknown as Item);
    } })),
  { id: "arrow", name: "Arrow that draws", dur: 3, inputs: [],
    make: (_v, c, { t, W, H }) => {
      const m = Math.min(W, H);
      return [{ ...base(t, 3), kind: "arrow", label: tx("Arrow that draws"), text: undefined, x: Math.round(W * 0.3), y: Math.round(H * 0.4), w: Math.round(W * 0.3), h: Math.round(H * 0.1), color: c === "blue" ? NAVY : GOLD, width: Math.round(m * 0.012), reveal: 0.6, anim: "none" } as unknown as Item];
    } },
];

/** The template's layers put into the film's list (grouped when there is more than one); the new ids. */
export function poeTemplate(items: Item[], md: Template, v: Json, color: Variant, b: { t: number; dur: number; W: number; H: number }): { items: Item[]; ids: string[] } {
  const t = Math.max(0, Math.min(b.t, Math.max(0, b.dur - md.dur)));
  const added = md.make(v, color, { t, W: b.W, H: b.H }).map((x) => ({ ...x, t1: r2(Math.min(b.dur, x.t1)) }));
  const everything = [...items, ...added];
  if (added.length < 2) return { items: everything, ids: added.map((x) => x.id) };
  const g = group(everything, added.map((x) => x.id), t);
  return { items: g.items.map((x) => (x.id === g.id ? { ...x, label: tx(md.name) } : x)), ids: g.id ? [g.id] : added.map((x) => x.id) };
}

export function GraphicTemplates({ items, t, dur, W, H, ready, sample }: {
  items: Item[]; t: number; dur: number; W: number; H: number; ready: (items: Item[], ids: string[], name: string) => void; sample?: (q: Sample | null) => void;
}) {
  const [which, setWhich] = useState(TEMPLATES[0].id);
  const [color, setColor] = useState<Variant>("blue");
  const [vals, setVals] = useState<Record<string, Json>>({});
  const md = TEMPLATES.find((x) => x.id === which)!;
  const v: Json = Object.fromEntries(md.inputs.map(([k, , d]) => [k, vals[md.id]?.[k] ?? d]));
  const make = () => poeTemplate(items, md, v, color, { t, dur, W, H });
  const ver = () => { const r = make(); const t0 = Math.max(0, Math.min(t, Math.max(0, dur - md.dur))); sample?.({ l: r.items, a: t0 + 0.2, b: t0 + Math.min(md.dur, 1.6) }); };
  return (
    <div className="ws-mod">
      <div className="ws-bib-l">
        {TEMPLATES.map((x) => <div key={x.id} className="ws-bib-i"><button className={`grow ws-bib-b${x.id === which ? " on" : ""}`} onClick={() => setWhich(x.id)}>{tx(x.name)}</button></div>)}
      </div>
      <div className="seg ws-mod-color">
        <button className={color === "blue" ? "on" : ""} onClick={() => setColor("blue")}><span className="ws-color" style={{ background: NAVY }} />{tx("Navy")}</button>
        <button className={color === "gold" ? "on" : ""} onClick={() => setColor("gold")}><span className="ws-color" style={{ background: GOLD }} />{tx("Gold")}</button>
      </div>
      {md.inputs.map(([k, l]) => (
        <label key={k} className="ws-mod-c">{tx(l)}<input className="input" value={v[k]} onChange={(e) => setVals({ ...vals, [md.id]: { ...vals[md.id], [k]: e.target.value } })} /></label>
      ))}
      <button className="btn sm" onMouseEnter={ver} onMouseLeave={() => sample?.(null)} onClick={() => { sample?.(null); const r = make(); ready(r.items, r.ids, tx(md.name)); }}>{tx("Put in the film at the playhead")}</button>
    </div>
  );
}
