// layer styles after EffectCraft and PhotoCraft (drop shadow with one global light, outline,
// glow). linnea2d.js already draws shadow (colour, softness, X, Y), the text outline and the
// shape border: this adds ready styles in one click, the shadow by the angle of the light and its distance (instead
// of X and Y), and one light for the whole film: change its angle and every shadow follows. Copy and paste the look
// already exist in the layer's menu. Nothing new in the film: the same fields.
import { tx } from "./i18n";
import { useState } from "react";
import type { Item, Layers } from "./Layers";

type Json = Record<string, any>;
const load = () => { try { const v = Number(localStorage.getItem("ws.light")); return Number.isFinite(v) && localStorage.getItem("ws.light") !== null ? v : 120; } catch { return 120; } };
const r1 = (x: number) => Math.round(x * 10) / 10;
/** X and Y of a shadow cast by a light coming from `ang` degrees (After Effects' way: 120 = from the top left). */
export const shadowXY = (ang: number, d: number) => ({ shadowX: r1(-Math.cos((ang * Math.PI) / 180) * d), shadowY: r1(Math.sin((ang * Math.PI) / 180) * d) });
const angleOf = (x: number, y: number) => { let a = (Math.atan2(y, -x) * 180) / Math.PI; if (a < 0) a += 360; return Math.round(a); };
const isShade = (it: Item) => !!it.shadow && !it.shadowX && !it.shadowY;
const isText = (it: Item) => it.kind === "text" || it.kind === "counter" || it.kind === "marker";

const NO_SHADOW: Json = { shadow: undefined, shadowBlur: undefined, shadowX: undefined, shadowY: undefined };
const STYLES: [string, (it: Item, filmLight: number) => Json][] = [
  ["Soft shadow", (_, l) => ({ shadow: "#00000088", shadowBlur: 18, ...shadowXY(l, 8) })],
  ["Hard shadow", (_, l) => ({ shadow: "#000000cc", shadowBlur: 4, ...shadowXY(l, 12) })],
  ["Gold glow", () => ({ shadow: "#C9962B", shadowBlur: 30, shadowX: 0, shadowY: 0 })],
  ["White glow", () => ({ shadow: "#ffffffcc", shadowBlur: 24, shadowX: 0, shadowY: 0 })],
  ["Navy outline", (it) => (isText(it) ? { stroke: "#14213D", strokeWidth: 6 } : { border: "#14213D", borderWidth: 4 })],
  ["Gold outline", (it) => (isText(it) ? { stroke: "#C9962B", strokeWidth: 5 } : { border: "#C9962B", borderWidth: 4 })],
  ["No style", (it) => ({ ...NO_SHADOW, ...(isText(it) ? { stroke: undefined, strokeWidth: undefined } : { border: undefined, borderWidth: undefined }) })],
];

export function StyleLayer({ L, it, say }: { L: Layers; it: Item; say?: (s: string) => void }) {
  const [filmLight, setFilmLight0] = useState(load);
  const setFilmLight = (v: number) => { setFilmLight0(v); try { localStorage.setItem("ws.light", String(v)); } catch { /* private window */ } };
  const set = (p: Json) => L.update(L.items.map((x) => (x.id === it.id ? clean({ ...x, ...p }) : x)));
  const d = Math.hypot(it.shadowX || 0, it.shadowY || 0);
  const ang = d ? angleOf(it.shadowX || 0, it.shadowY || 0) : filmLight;
  /** every shadow of the film (not the glows) lit from this angle, each keeping its distance */
  const every = (a: number) => {
    let n = 0;
    L.update(L.items.map((x) => {
      if (!x.shadow || isShade(x)) return x;
      n++; return { ...x, ...shadowXY(a, Math.hypot(x.shadowX || 0, x.shadowY || 0)) };
    }));
    say?.(tx("Light at {0}° on {1} shadows", a, n));
  };
  return (
    <div className="ws-stylecard">
      <div className="ws-stylecard-list">
        {STYLES.map(([n, f]) => <button key={n} className="btn sm ghost" onClick={() => set(f(it, filmLight))}>{tx(n)}</button>)}
      </div>
      {it.shadow && !isShade(it) && (
        <div className="ws-stylecard-light">
          <label>{tx("Light from")}<input type="number" className="input num" value={ang} step={15} onChange={(e) => set(shadowXY(Number(e.target.value) || 0, d || 8))} />°</label>
          <label>{tx("Distance")}<input type="number" className="input num" value={r1(d)} min={0} step={1} onChange={(e) => set(shadowXY(ang, Math.max(0, Number(e.target.value) || 0)))} />px</label>
          <button className="btn sm ghost" title={tx("This angle becomes the film's light: every shadow (not the glows) turns to it, each keeping its distance")} onClick={() => { setFilmLight(ang); every(ang); }}>{tx("Film light ({0}°)", filmLight)}</button>
        </div>
      )}
    </div>
  );
}
/** no empty fields left behind (undefined means "as the engine draws it by default") */
function clean(x: Json) { const o: Json = {}; for (const k of Object.keys(x)) if (x[k] !== undefined) o[k] = x[k]; return o as Item; }
