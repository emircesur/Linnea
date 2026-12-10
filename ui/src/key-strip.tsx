// the keys beside the values in the element's panel, as in FilmCraft's Effect
// Controls: a small timeline of the element's own time (from its start to its end, or the span of its keys), one row
// for all the keys and one per value (X, Y, Scale, Angle, Opacity) with the keys that hold it, and the playhead.
// Click a key: go to it. Drag it sideways: change its time (to whole frames, not past its neighbours; one undo step).
// Alt+click: take it away. Click the row: move the playhead there. Double-click the row: a key there (with the values
// the element has at that second, so nothing jumps). Same keys the film already reads (edits[id].keys).
import { tx } from "./i18n";
import { useRef, useState } from "react";
import { Json } from "./api";

const LINES: [string, string, string][] = [
  ["", "All", "var(--text)"],
  ["dx", "X", "#4cb8f5"],
  ["dy", "Y", "#3fcf8e"],
  ["scale", "Scale", "#f5a524"],
  ["rot", "Angle", "#e5484d"],
  ["opacity", "Opacity", "#b48cff"],
];
const r2 = (x: number) => Math.round(x * 100) / 100;

export function MiniKeyList({ e, t, a, b, fps = 30, seek, setKeys, novaEm }: {
  e: Json; t: number; a: number; b: number; fps?: number;
  seek?: (t: number) => void; setKeys: (keys: Json[] | undefined) => void; novaEm: (t: number) => Json[];
}) {
  const keyList: Json[] = (e.keys || []).slice().sort((x: Json, y: Json) => x.t - y.t);
  const start = Math.min(a, keyList[0]?.t ?? a), end = Math.max(b, keyList[keyList.length - 1]?.t ?? b, start + 0.5);
  const width = end - start;
  const [arr, setArr] = useState<{ i: number; t: number } | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const pct = (x: number) => `${((x - start) / width) * 100}%`;
  const timeOf = (clientX: number) => {
    const r = rail.current!.getBoundingClientRect();
    return start + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * width;
  };
  const frame = (x: number) => r2(Math.round(x * fps) / fps);
  const get = (i: number, ev: React.PointerEvent) => {
    ev.stopPropagation();
    if (ev.altKey) { const rest = keyList.filter((_, j) => j !== i); setKeys(rest.length ? rest : undefined); return; }
    const x0 = ev.clientX;
    let moved = false, tt = keyList[i].t;
    const lo = i > 0 ? keyList[i - 1].t + 1 / fps : -Infinity, hi = i < keyList.length - 1 ? keyList[i + 1].t - 1 / fps : Infinity;
    const mv = (m: PointerEvent) => {
      if (!moved && Math.abs(m.clientX - x0) < 3) return;
      moved = true;
      tt = frame(Math.max(lo, Math.min(hi, Math.max(0, timeOf(m.clientX)))));
      setArr({ i, t: tt });
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      setArr(null);
      if (moved) { if (Math.abs(tt - keyList[i].t) > 1e-4) setKeys(keyList.map((k, j) => (j === i ? { ...k, t: tt } : k))); }
      else seek?.(keyList[i].t);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };
  return (
    <div className="ws-mc" title={tx("Click a key to go to it, drag it to change its time, Alt+click to take it away; double-click a row to add a key there")}>
      {LINES.map(([k, l, color]) => (
        <div key={k || "everything"} className={`ws-mc-l${k ? "" : " everything"}`}>
          <span className="ws-mc-n" style={{ color: k ? color : undefined }}>{tx(l)}</span>
          <div className="ws-mc-t" ref={k ? undefined : rail}
            onPointerDown={(ev) => { if (ev.button === 0 && seek && rail.current) seek(frame(timeOf(ev.clientX))); }}
            onDoubleClick={(ev) => { if (rail.current) setKeys(novaEm(frame(timeOf(ev.clientX)))); }}>
            {a < b && <div className="ws-mc-life" style={{ left: pct(a), width: `${((b - a) / width) * 100}%` }} />}
            {keyList.map((c, i) => (k === "" || c[k] !== undefined) && (
              <span key={i} className={`ws-mc-k${Math.abs(c.t - t) <= 0.02 ? " here" : ""}${arr?.i === i ? " arr" : ""}`}
                style={{ left: pct(arr?.i === i ? arr.t : c.t), background: k ? color : undefined }} onPointerDown={(ev) => get(i, ev)} />
            ))}
            <div className="ws-mc-ag" style={{ left: pct(arr ? arr.t : t) }} />
          </div>
        </div>
      ))}
      <div className="ws-mc-r num"><span>{r2(start)} s</span><span>{arr ? `${arr.t} s` : ""}</span><span>{r2(end)} s</span></div>
    </div>
  );
}
