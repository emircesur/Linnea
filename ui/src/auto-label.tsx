// the label that grows (FigCraft's auto layout "hug contents"). A text
// layer with `abraca` {px, py, ancora} keeps its box the size of its text plus a fixed margin: type a longer word and
// the box grows, from the middle, the left or the right. linnea2d.js draws the box at the layer's w and h, so the app
// works out w and h (and x, so the chosen side stays put) whenever the text, size or font change, measuring in the
// film's own page (its fonts). The engine does not change; `abraca` is only read here.
import { tx } from "./i18n";
import type { Item } from "./Layers";

type Json = Record<string, any>;
export type Abraco = { px: number; py: number; ancora?: "centro" | "esquerda" | "direita" };
const FONT = '"Segoe UI", system-ui, sans-serif';   // linnea2d.js's default
const r1 = (x: number) => Math.round(x * 10) / 10;

/** The size the text takes, as textBlock draws it. */
export function medeTexto(doc: Document, it: Item): { w: number; h: number } {
  const g = doc.createElement("canvas").getContext("2d")!;
  const size = it.size || 72;
  g.font = `${it.italic ? "italic " : ""}${it.weight || 800} ${size}px ${it.font || FONT}`;
  let s = String(it.text ?? "");
  if (it.upper) s = s.toLocaleUpperCase();
  const linhas = s.split("\n");
  const sp = it.spacing || 0;
  const w = Math.max(...linhas.map((l) => g.measureText(l).width + sp * Math.max(0, [...l].length - 1)));
  return { w, h: size * (it.lineHeight || 1.15) * linhas.length };
}

/** The list with every hugging label at the size of its text; null when nothing changes. */
export function abracaItens(doc: Document, items: Item[]): Item[] | null {
  let mudou = false;
  const out = items.map((it) => {
    const a: Abraco | undefined = it.abraca;
    if (!a || it.kind !== "text") return it;
    const m = medeTexto(doc, it);
    const w = Math.max(4, Math.ceil(m.w + 2 * a.px)), h = Math.max(4, Math.ceil(m.h + 2 * a.py));
    const w0 = it.w || 200, h0 = it.h || 100;
    const align = a.ancora === "esquerda" ? "left" : a.ancora === "direita" ? "right" : undefined;
    const pad = align ? a.px : it.pad;
    if (Math.abs(w - w0) < 0.5 && Math.abs(h - h0) < 0.5 && it.align === align && it.pad === pad) return it;
    mudou = true;
    // the chosen side stays where it was; the middle in height
    const dx = a.ancora === "esquerda" ? 0 : a.ancora === "direita" ? w0 - w : (w0 - w) / 2, dy = (h0 - h) / 2;
    const mexe = (k: Json) => ({ ...k, ...(k.x !== undefined ? { x: r1(k.x + dx) } : {}), ...(k.y !== undefined ? { y: r1(k.y + dy) } : {}) });
    const o: Json = { ...it, w, h, x: r1((it.x || 0) + dx), y: r1((it.y || 0) + dy), align, pad };
    if (it.keys?.length) o.keys = it.keys.map(mexe);
    if (o.align === undefined) delete o.align;
    if (o.pad === undefined) delete o.pad;
    return o as Item;
  });
  return mudou ? out : null;
}

/** The switch in the layer's panel (text layers). */
export function CampoEtiqueta({ it, set }: { it: Item; set: (p: Json) => void }) {
  const a: Abraco | undefined = it.abraca;
  const m = Math.round((it.size || 72) * 0.4);
  const liga = () => set(a ? { abraca: undefined } : { abraca: { px: m, py: Math.round(m * 0.6), ancora: "centro" }, ...(it.bg ? {} : { bg: "#14213D", color: it.color || "#ffffff", radius: it.radius ?? Math.round(m * 0.5) }) });
  const put = (p: Partial<Abraco>) => set({ abraca: { ...a, ...p } });
  return (
    <div className="ws-etq">
      <label className="rowx" style={{ gap: 6, fontSize: 12 }} title={tx("The box keeps the size of the text plus the margin: write more and it grows")}>
        <input type="checkbox" checked={!!a} onChange={liga} />{tx("Box follows the text (label)")}
      </label>
      {a && <div className="ws-etq-c">
        <label>{tx("Margin")}<input className="input num" type="number" min={0} value={a.px} onChange={(e) => put({ px: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <label>{tx("Top and bottom")}<input className="input num" type="number" min={0} value={a.py} onChange={(e) => put({ py: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <div className="seg" title={tx("The side that stays put when the text grows")}>
          {(["esquerda", "centro", "direita"] as const).map((k) => <button key={k} className={(a.ancora || "centro") === k ? "on" : ""} onClick={() => put({ ancora: k })}>{k === "esquerda" ? tx("Left") : k === "centro" ? tx("Centre") : tx("Right")}</button>)}
        </div>
      </div>}
    </div>
  );
}
