// graphics templates (FilmCraft K and L, FigCraft's components with variants,
//). Ready layers in a navy and gold look (navy #14213D, gold #C9962B, cream #F7F5EF, Rubik): lower third,
// title with a highlight, measure label, stamp and the closing call. Each has a navy and a gold version
// and shows only the fields that change; "Put in the film" adds its layers at the playhead, in a group of their own
// (they move together), with the hover look of patch 4 before. Plain layers: nothing new in the engine.
import { tx } from "./i18n";
import { useState } from "react";
import type { Item } from "./Motion";
import { group, r2, uid } from "./LayerOps";
import type { Amostra } from "./library-panel";

type Json = Record<string, any>;
type Variante = "azul" | "dourado";
const NAVY = "#14213D", GOLD = "#C9962B", CREAM = "#F7F5EF", FONTE = "Rubik";
type Campo = [string, string, string];   // key, label, default
type Modelo = { id: string; nome: string; dur: number; campos: Campo[]; faz: (v: Json, cor: Variante, b: { t: number; W: number; H: number }) => Item[] };

const base = (t: number, dur: number): Json => ({ id: uid("l"), kind: "text", t0: r2(t), t1: r2(t + dur), opacity: 1, fade: 0.25 });
const fundo = (c: Variante) => (c === "azul" ? NAVY : GOLD);
const realce = (c: Variante) => (c === "azul" ? GOLD : NAVY);

export const MODELOS: Modelo[] = [
  { id: "terco", nome: "Lower third", dur: 4, campos: [["l1", "First line", "Your company"], ["l2", "Second line", "Since 1990"]],
    faz: (v, c, { t, W, H }) => {
      const m = Math.min(W, H);
      return [{ ...base(t, 4), kind: "lower", label: tx("Lower third"), x: Math.round(W * 0.06), y: Math.round(H * 0.72), w: Math.round(W * 0.78), h: Math.round(m * 0.15),
        text: v.l1, sub: v.l2, bg: fundo(c), accent: realce(c), subColor: c === "azul" ? CREAM : "#ffffff", font: FONTE, reveal: 0.6 } as unknown as Item];
    } },
  { id: "titulo", nome: "Title card", dur: 3, campos: [["l1", "Title", "Peça pesada?"], ["l2", "Highlight", "Berço de vigas."]],
    faz: (v, c, { t, W, H }) => {
      const m = Math.min(W, H), s = Math.round(m * 0.1);
      const um = { ...base(t, 3), label: tx("Title card"), text: v.l1, x: Math.round(W * 0.06), y: Math.round(H * 0.3), w: Math.round(W * 0.88), h: Math.round(s * 1.3), size: s, weight: 800, font: FONTE, color: c === "azul" ? "#ffffff" : NAVY, anim: "slide-up" };
      const dois = { ...base(t + 0.25, 2.75), label: tx("Highlight"), text: v.l2, x: um.x, y: um.y + um.h, w: um.w, h: um.h, size: s, weight: 800, font: FONTE, color: c === "azul" ? GOLD : "#ffffff", anim: "slide-up",
        ...(c === "dourado" ? { abraca: { px: Math.round(s * 0.35), py: Math.round(s * 0.12), ancora: "centro" }, bg: GOLD, radius: Math.round(s * 0.2) } : {}) };
      return [um as unknown as Item, dois as unknown as Item];
    } },
  { id: "medida", nome: "Measure label", dur: 3, campos: [["l1", "Measure", "120 x 80 x 60 cm"]],
    faz: (v, c, { t, W, H }) => {
      const s = Math.round(Math.min(W, H) * 0.055);
      return [{ ...base(t, 3), label: tx("Measure label"), text: v.l1, x: Math.round(W * 0.3), y: Math.round(H * 0.55), w: Math.round(W * 0.4), h: Math.round(s * 1.8), size: s, weight: 700, font: FONTE,
        color: c === "azul" ? "#ffffff" : NAVY, bg: fundo(c), border: realce(c), borderWidth: 3, radius: Math.round(s * 0.4), abraca: { px: Math.round(s * 0.6), py: Math.round(s * 0.35), ancora: "centro" }, anim: "pop" } as unknown as Item];
    } },
  { id: "carimbo", nome: "Stamp", dur: 2.5, campos: [["l1", "Stamp", "NEW"]],
    faz: (v, c, { t, W, H }) => {
      const s = Math.round(Math.min(W, H) * 0.09);
      return [{ ...base(t, 2.5), label: tx("Stamp"), text: v.l1, x: Math.round(W * 0.15), y: Math.round(H * 0.42), w: Math.round(W * 0.7), h: Math.round(s * 1.7), size: s, weight: 900, font: FONTE, upper: true,
        color: c === "azul" ? NAVY : GOLD, border: c === "azul" ? NAVY : GOLD, borderWidth: Math.round(s * 0.09), radius: Math.round(s * 0.15), rot: -8, anim: "zoom", fade: 0.18,
        abraca: { px: Math.round(s * 0.45), py: Math.round(s * 0.3), ancora: "centro" } } as unknown as Item];
    } },
  { id: "chamada", nome: "Closing call", dur: 3.5, campos: [["l1", "Call", "Get in touch"], ["l2", "Site or phone", "example.com"]],
    faz: (v, c, { t, W, H }) => {
      const m = Math.min(W, H), s = Math.round(m * 0.07);
      const caixa = { ...base(t, 3.5), kind: "rect", label: tx("Closing call"), x: Math.round(W * 0.08), y: Math.round(H * 0.62), w: Math.round(W * 0.84), h: Math.round(s * 3.4), bg: fundo(c), radius: Math.round(s * 0.35), anim: "slide-up", text: undefined };
      const a = { ...base(t + 0.15, 3.35), label: tx("Call"), text: v.l1, x: caixa.x, y: caixa.y + Math.round(s * 0.45), w: caixa.w, h: Math.round(s * 1.3), size: s, weight: 800, font: FONTE, color: "#ffffff", anim: "fade" };
      const b = { ...base(t + 0.35, 3.15), label: tx("Site or phone"), text: v.l2, x: caixa.x, y: a.y + a.h + Math.round(s * 0.15), w: caixa.w, h: Math.round(s * 1.1), size: Math.round(s * 0.62), weight: 600, font: FONTE, color: c === "azul" ? GOLD : NAVY, anim: "fade" };
      return [caixa as unknown as Item, a as unknown as Item, b as unknown as Item];
    } },
  // lines that draw themselves (EffectCraft's trim paths), for the boxes' measures: the bar is revealed
  // by the engine's "wipe" over `fade` seconds, the ticks come at its two ends, the measure pops in after it
  ...(["h", "v"] as const).map((o): Modelo => ({ id: "cota-" + o, nome: o === "h" ? "Measure line that draws (across)" : "Measure line that draws (up)", dur: 3.5,
    campos: [["l1", "Measure", o === "h" ? "120 cm" : "80 cm"]],
    faz: (v, c, { t, W, H }) => {
      const m = Math.min(W, H), lw = Math.max(3, Math.round(m * 0.006)), tk = Math.round(m * 0.04), cor = c === "azul" ? NAVY : GOLD, s = Math.round(m * 0.045), d = 0.7;
      const L = Math.round(o === "h" ? W * 0.7 : H * 0.35), cx = Math.round(W / 2), cy = Math.round(H / 2);
      const traco = (x: number, y: number, w: number, h: number, t0: number, extra: Json) => ({ ...base(t0, 3.5 - (t0 - t)), kind: "rect", label: tx("Line"), text: undefined, x, y, w, h, bg: cor, radius: 0, ...extra });
      const barra = o === "h"
        ? traco(cx - L / 2, cy - lw / 2, L, lw, t, { anim: "wipe", fade: d })
        : traco(cx - L / 2, cy - lw / 2, L, lw, t, { anim: "wipe", fade: d, rot: -90 });
      const p1 = o === "h" ? traco(cx - L / 2 - lw / 2, cy - tk / 2, lw, tk, t, { anim: "fade", fade: 0.12 }) : traco(cx - tk / 2, cy + L / 2 - lw / 2, tk, lw, t, { anim: "fade", fade: 0.12 });
      const p2 = o === "h" ? traco(cx + L / 2 - lw / 2, cy - tk / 2, lw, tk, t + d, { anim: "pop", fade: 0.15 }) : traco(cx - tk / 2, cy - L / 2 - lw / 2, tk, lw, t + d, { anim: "pop", fade: 0.15 });
      const rot = { ...base(t + d, 3.5 - d), label: tx("Measure"), text: v.l1, size: s, weight: 700, font: FONTE, color: c === "azul" ? "#ffffff" : NAVY, bg: cor === NAVY ? NAVY : GOLD,
        radius: Math.round(s * 0.3), anim: "pop", abraca: { px: Math.round(s * 0.5), py: Math.round(s * 0.25), ancora: "centro" },
        x: o === "h" ? cx - Math.round(s * 2) : cx + tk, y: o === "h" ? cy - tk - Math.round(s * 1.8) : cy - Math.round(s * 0.8), w: Math.round(s * 4), h: Math.round(s * 1.5) };
      return [barra, p1, p2, rot].map((x) => x as unknown as Item);
    } })),
  { id: "seta", nome: "Arrow that draws", dur: 3, campos: [],
    faz: (_v, c, { t, W, H }) => {
      const m = Math.min(W, H);
      return [{ ...base(t, 3), kind: "arrow", label: tx("Arrow that draws"), text: undefined, x: Math.round(W * 0.3), y: Math.round(H * 0.4), w: Math.round(W * 0.3), h: Math.round(H * 0.1), color: c === "azul" ? NAVY : GOLD, width: Math.round(m * 0.012), reveal: 0.6, anim: "none" } as unknown as Item];
    } },
];

/** The template's layers put into the film's list (grouped when there is more than one); the new ids. */
export function poeModelo(items: Item[], md: Modelo, v: Json, cor: Variante, b: { t: number; dur: number; W: number; H: number }): { items: Item[]; ids: string[] } {
  const t = Math.max(0, Math.min(b.t, Math.max(0, b.dur - md.dur)));
  const novos = md.faz(v, cor, { t, W: b.W, H: b.H }).map((x) => ({ ...x, t1: r2(Math.min(b.dur, x.t1)) }));
  const tudo = [...items, ...novos];
  if (novos.length < 2) return { items: tudo, ids: novos.map((x) => x.id) };
  const g = group(tudo, novos.map((x) => x.id), t);
  return { items: g.items.map((x) => (x.id === g.id ? { ...x, label: tx(md.nome) } : x)), ids: g.id ? [g.id] : novos.map((x) => x.id) };
}

export function GraphicTemplates({ items, t, dur, W, H, pronto, amostra }: {
  items: Item[]; t: number; dur: number; W: number; H: number; pronto: (items: Item[], ids: string[], nome: string) => void; amostra?: (q: Amostra | null) => void;
}) {
  const [qual, setQual] = useState(MODELOS[0].id);
  const [cor, setCor] = useState<Variante>("azul");
  const [vals, setVals] = useState<Record<string, Json>>({});
  const md = MODELOS.find((x) => x.id === qual)!;
  const v: Json = Object.fromEntries(md.campos.map(([k, , d]) => [k, vals[md.id]?.[k] ?? d]));
  const faz = () => poeModelo(items, md, v, cor, { t, dur, W, H });
  const ver = () => { const r = faz(); const t0 = Math.max(0, Math.min(t, Math.max(0, dur - md.dur))); amostra?.({ l: r.items, a: t0 + 0.2, b: t0 + Math.min(md.dur, 1.6) }); };
  return (
    <div className="ws-mod">
      <div className="ws-bib-l">
        {MODELOS.map((x) => <div key={x.id} className="ws-bib-i"><button className={`grow ws-bib-b${x.id === qual ? " on" : ""}`} onClick={() => setQual(x.id)}>{tx(x.nome)}</button></div>)}
      </div>
      <div className="seg ws-mod-cor">
        <button className={cor === "azul" ? "on" : ""} onClick={() => setCor("azul")}><span className="ws-cor" style={{ background: NAVY }} />{tx("Navy")}</button>
        <button className={cor === "dourado" ? "on" : ""} onClick={() => setCor("dourado")}><span className="ws-cor" style={{ background: GOLD }} />{tx("Gold")}</button>
      </div>
      {md.campos.map(([k, l]) => (
        <label key={k} className="ws-mod-c">{tx(l)}<input className="input" value={v[k]} onChange={(e) => setVals({ ...vals, [md.id]: { ...vals[md.id], [k]: e.target.value } })} /></label>
      ))}
      <button className="btn sm" onMouseEnter={ver} onMouseLeave={() => amostra?.(null)} onClick={() => { amostra?.(null); const r = faz(); pronto(r.items, r.ids, tx(md.nome)); }}>{tx("Put in the film at the playhead")}</button>
    </div>
  );
}
