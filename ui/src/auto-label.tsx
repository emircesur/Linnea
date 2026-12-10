// the label that grows (FigCraft's auto layout "hug contents"). A text
// layer with `hug` {px, py, anchor} keeps its box the size of its text plus a fixed margin: type a longer word and
// the box grows, from the middle, the left or the right. linnea2d.js draws the box at the layer's w and h, so the app
// works out w and h (and x, so the chosen side stays put) whenever the text, size or font change, measuring in the
// film's own page (its fonts). The engine does not change; `hug` is only read here.
import { tx } from "./i18n";
import type { Item } from "./Layers";

type Json = Record<string, any>;
export type Hug = { px: number; py: number; anchor?: "center" | "left" | "right" };
const FONT = '"Segoe UI", system-ui, sans-serif';   // linnea2d.js's default
const r1 = (x: number) => Math.round(x * 10) / 10;

/** The size the text takes, as textBlock draws it. */
export function measureText(doc: Document, it: Item): { w: number; h: number } {
  const g = doc.createElement("canvas").getContext("2d")!;
  const size = it.size || 72;
  g.font = `${it.italic ? "italic " : ""}${it.weight || 800} ${size}px ${it.font || FONT}`;
  let s = String(it.text ?? "");
  if (it.upper) s = s.toLocaleUpperCase();
  const lines = s.split("\n");
  const sp = it.spacing || 0;
  const w = Math.max(...lines.map((l) => g.measureText(l).width + sp * Math.max(0, [...l].length - 1)));
  return { w, h: size * (it.lineHeight || 1.15) * lines.length };
}

/** The list with every hugging label at the size of its text; null when nothing changes. */
export function hugItems(doc: Document, items: Item[]): Item[] | null {
  let changed = false;
  const out = items.map((it) => {
    const a: Hug | undefined = it.hug;
    if (!a || it.kind !== "text") return it;
    const m = measureText(doc, it);
    const w = Math.max(4, Math.ceil(m.w + 2 * a.px)), h = Math.max(4, Math.ceil(m.h + 2 * a.py));
    const w0 = it.w || 200, h0 = it.h || 100;
    const align = a.anchor === "left" ? "left" : a.anchor === "right" ? "right" : undefined;
    const pad = align ? a.px : it.pad;
    if (Math.abs(w - w0) < 0.5 && Math.abs(h - h0) < 0.5 && it.align === align && it.pad === pad) return it;
    changed = true;
    // the chosen side stays where it was; the middle in height
    const dx = a.anchor === "left" ? 0 : a.anchor === "right" ? w0 - w : (w0 - w) / 2, dy = (h0 - h) / 2;
    const move = (k: Json) => ({ ...k, ...(k.x !== undefined ? { x: r1(k.x + dx) } : {}), ...(k.y !== undefined ? { y: r1(k.y + dy) } : {}) });
    const o: Json = { ...it, w, h, x: r1((it.x || 0) + dx), y: r1((it.y || 0) + dy), align, pad };
    if (it.keys?.length) o.keys = it.keys.map(move);
    if (o.align === undefined) delete o.align;
    if (o.pad === undefined) delete o.pad;
    return o as Item;
  });
  return changed ? out : null;
}

/** The switch in the layer's panel (text layers). */
export function FieldLabel({ it, set }: { it: Item; set: (p: Json) => void }) {
  const a: Hug | undefined = it.hug;
  const m = Math.round((it.size || 72) * 0.4);
  const enable = () => set(a ? { hug: undefined } : { hug: { px: m, py: Math.round(m * 0.6), anchor: "center" }, ...(it.bg ? {} : { bg: "#14213D", color: it.color || "#ffffff", radius: it.radius ?? Math.round(m * 0.5) }) });
  const put = (p: Partial<Hug>) => set({ hug: { ...a, ...p } });
  return (
    <div className="ws-tag">
      <label className="rowx" style={{ gap: 6, fontSize: 12 }} title={tx("The box keeps the size of the text plus the margin: write more and it grows")}>
        <input type="checkbox" checked={!!a} onChange={enable} />{tx("Box follows the text (label)")}
      </label>
      {a && <div className="ws-tag-c">
        <label>{tx("Margin")}<input className="input num" type="number" min={0} value={a.px} onChange={(e) => put({ px: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <label>{tx("Top and bottom")}<input className="input num" type="number" min={0} value={a.py} onChange={(e) => put({ py: Math.max(0, Number(e.target.value) || 0) })} /></label>
        <div className="seg" title={tx("The side that stays put when the text grows")}>
          {(["left", "center", "right"] as const).map((k) => <button key={k} className={(a.anchor || "center") === k ? "on" : ""} onClick={() => put({ anchor: k })}>{k === "left" ? tx("Left") : k === "center" ? tx("Centre") : tx("Right")}</button>)}
        </div>
      </div>}
    </div>
  );
}
