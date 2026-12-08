// layer styles after EffectCraft and PhotoCraft (drop shadow with one global light, outline,
// glow). linnea2d.js already draws shadow (colour, softness, X, Y), the text outline and the
// shape border: this adds ready styles in one click, the shadow by the angle of the light and its distance (instead
// of X and Y), and one light for the whole film: change its angle and every shadow follows. Copy and paste the look
// already exist in the layer's menu. Nothing new in the film: the same fields.
import { tx } from "./i18n";
import { useState } from "react";
import type { Item, Layers } from "./Layers";

type Json = Record<string, any>;
const ler = () => { try { const v = Number(localStorage.getItem("ws.luz")); return Number.isFinite(v) && localStorage.getItem("ws.luz") !== null ? v : 120; } catch { return 120; } };
const r1 = (x: number) => Math.round(x * 10) / 10;
/** X and Y of a shadow cast by a light coming from `ang` degrees (After Effects' way: 120 = from the top left). */
export const sombraXY = (ang: number, d: number) => ({ shadowX: r1(-Math.cos((ang * Math.PI) / 180) * d), shadowY: r1(Math.sin((ang * Math.PI) / 180) * d) });
const anguloDe = (x: number, y: number) => { let a = (Math.atan2(y, -x) * 180) / Math.PI; if (a < 0) a += 360; return Math.round(a); };
const ehBrilho = (it: Item) => !!it.shadow && !it.shadowX && !it.shadowY;
const ehTexto = (it: Item) => it.kind === "text" || it.kind === "counter" || it.kind === "marker";

const SEM: Json = { shadow: undefined, shadowBlur: undefined, shadowX: undefined, shadowY: undefined };
const ESTILOS: [string, (it: Item, luz: number) => Json][] = [
  ["Soft shadow", (_, l) => ({ shadow: "#00000088", shadowBlur: 18, ...sombraXY(l, 8) })],
  ["Hard shadow", (_, l) => ({ shadow: "#000000cc", shadowBlur: 4, ...sombraXY(l, 12) })],
  ["Gold glow", () => ({ shadow: "#C9962B", shadowBlur: 30, shadowX: 0, shadowY: 0 })],
  ["White glow", () => ({ shadow: "#ffffffcc", shadowBlur: 24, shadowX: 0, shadowY: 0 })],
  ["Navy outline", (it) => (ehTexto(it) ? { stroke: "#14213D", strokeWidth: 6 } : { border: "#14213D", borderWidth: 4 })],
  ["Gold outline", (it) => (ehTexto(it) ? { stroke: "#C9962B", strokeWidth: 5 } : { border: "#C9962B", borderWidth: 4 })],
  ["No style", (it) => ({ ...SEM, ...(ehTexto(it) ? { stroke: undefined, strokeWidth: undefined } : { border: undefined, borderWidth: undefined }) })],
];

export function EstiloCamada({ L, it, say }: { L: Layers; it: Item; say?: (s: string) => void }) {
  const [luz, setLuz0] = useState(ler);
  const setLuz = (v: number) => { setLuz0(v); try { localStorage.setItem("ws.luz", String(v)); } catch { /* private window */ } };
  const set = (p: Json) => L.update(L.items.map((x) => (x.id === it.id ? limpa({ ...x, ...p }) : x)));
  const d = Math.hypot(it.shadowX || 0, it.shadowY || 0);
  const ang = d ? anguloDe(it.shadowX || 0, it.shadowY || 0) : luz;
  /** every shadow of the film (not the glows) lit from this angle, each keeping its distance */
  const todas = (a: number) => {
    let n = 0;
    L.update(L.items.map((x) => {
      if (!x.shadow || ehBrilho(x)) return x;
      n++; return { ...x, ...sombraXY(a, Math.hypot(x.shadowX || 0, x.shadowY || 0)) };
    }));
    say?.(tx("Light at {0}° on {1} shadows", a, n));
  };
  return (
    <div className="ws-estc">
      <div className="ws-estc-l">
        {ESTILOS.map(([n, f]) => <button key={n} className="btn sm ghost" onClick={() => set(f(it, luz))}>{tx(n)}</button>)}
      </div>
      {it.shadow && !ehBrilho(it) && (
        <div className="ws-estc-luz">
          <label>{tx("Light from")}<input type="number" className="input num" value={ang} step={15} onChange={(e) => set(sombraXY(Number(e.target.value) || 0, d || 8))} />°</label>
          <label>{tx("Distance")}<input type="number" className="input num" value={r1(d)} min={0} step={1} onChange={(e) => set(sombraXY(ang, Math.max(0, Number(e.target.value) || 0)))} />px</label>
          <button className="btn sm ghost" title={tx("This angle becomes the film's light: every shadow (not the glows) turns to it, each keeping its distance")} onClick={() => { setLuz(ang); todas(ang); }}>{tx("Film light ({0}°)", luz)}</button>
        </div>
      )}
    </div>
  );
}
/** no empty fields left behind (undefined means "as the engine draws it by default") */
function limpa(x: Json) { const o: Json = {}; for (const k of Object.keys(x)) if (x[k] !== undefined) o[k] = x[k]; return o as Item; }
