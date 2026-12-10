// the keys beside the values in the element's panel, as in FilmCraft's Effect
// Controls: a small timeline of the element's own time (from its start to its end, or the span of its keys), one row
// for all the keys and one per value (X, Y, Scale, Angle, Opacity) with the keys that hold it, and the playhead.
// Click a key: go to it. Drag it sideways: change its time (to whole frames, not past its neighbours; one undo step).
// Alt+click: take it away. Click the row: move the playhead there. Double-click the row: a key there (with the values
// the element has at that second, so nothing jumps). Same keys the film already reads (edits[id].keys).
import { tx } from "./i18n";
import { useRef, useState } from "react";
import { Json } from "./api";

const LINHAS: [string, string, string][] = [
  ["", "All", "var(--text)"],
  ["dx", "X", "#4cb8f5"],
  ["dy", "Y", "#3fcf8e"],
  ["scale", "Scale", "#f5a524"],
  ["rot", "Angle", "#e5484d"],
  ["opacity", "Opacity", "#b48cff"],
];
const r2 = (x: number) => Math.round(x * 100) / 100;

export function MiniChaves({ e, t, a, b, fps = 30, seek, setKeys, novaEm }: {
  e: Json; t: number; a: number; b: number; fps?: number;
  seek?: (t: number) => void; setKeys: (keys: Json[] | undefined) => void; novaEm: (t: number) => Json[];
}) {
  const chaves: Json[] = (e.keys || []).slice().sort((x: Json, y: Json) => x.t - y.t);
  const ini = Math.min(a, chaves[0]?.t ?? a), fim = Math.max(b, chaves[chaves.length - 1]?.t ?? b, ini + 0.5);
  const larg = fim - ini;
  const [arr, setArr] = useState<{ i: number; t: number } | null>(null);
  const trilho = useRef<HTMLDivElement>(null);
  const pct = (x: number) => `${((x - ini) / larg) * 100}%`;
  const tempoDe = (clientX: number) => {
    const r = trilho.current!.getBoundingClientRect();
    return ini + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * larg;
  };
  const quadro = (x: number) => r2(Math.round(x * fps) / fps);
  const pega = (i: number, ev: React.PointerEvent) => {
    ev.stopPropagation();
    if (ev.altKey) { const resto = chaves.filter((_, j) => j !== i); setKeys(resto.length ? resto : undefined); return; }
    const x0 = ev.clientX;
    let mexeu = false, tt = chaves[i].t;
    const lo = i > 0 ? chaves[i - 1].t + 1 / fps : -Infinity, hi = i < chaves.length - 1 ? chaves[i + 1].t - 1 / fps : Infinity;
    const mv = (m: PointerEvent) => {
      if (!mexeu && Math.abs(m.clientX - x0) < 3) return;
      mexeu = true;
      tt = quadro(Math.max(lo, Math.min(hi, Math.max(0, tempoDe(m.clientX)))));
      setArr({ i, t: tt });
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      setArr(null);
      if (mexeu) { if (Math.abs(tt - chaves[i].t) > 1e-4) setKeys(chaves.map((k, j) => (j === i ? { ...k, t: tt } : k))); }
      else seek?.(chaves[i].t);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="ws-mc" title={tx("Click a key to go to it, drag it to change its time, Alt+click to take it away; double-click a row to add a key there")}>
      {LINHAS.map(([k, l, cor]) => (
        <div key={k || "tudo"} className={`ws-mc-l${k ? "" : " tudo"}`}>
          <span className="ws-mc-n" style={{ color: k ? cor : undefined }}>{tx(l)}</span>
          <div className="ws-mc-t" ref={k ? undefined : trilho}
            onPointerDown={(ev) => { if (ev.button === 0 && seek && trilho.current) seek(quadro(tempoDe(ev.clientX))); }}
            onDoubleClick={(ev) => { if (trilho.current) setKeys(novaEm(quadro(tempoDe(ev.clientX)))); }}>
            {a < b && <div className="ws-mc-vida" style={{ left: pct(a), width: `${((b - a) / larg) * 100}%` }} />}
            {chaves.map((c, i) => (k === "" || c[k] !== undefined) && (
              <span key={i} className={`ws-mc-k${Math.abs(c.t - t) <= 0.02 ? " aqui" : ""}${arr?.i === i ? " arr" : ""}`}
                style={{ left: pct(arr?.i === i ? arr.t : c.t), background: k ? cor : undefined }} onPointerDown={(ev) => pega(i, ev)} />
            ))}
            <div className="ws-mc-ag" style={{ left: pct(arr ? arr.t : t) }} />
          </div>
        </div>
      ))}
      <div className="ws-mc-r num"><span>{r2(ini)} s</span><span>{arr ? `${arr.t} s` : ""}</span><span>{r2(fim)} s</span></div>
    </div>
  );
}
