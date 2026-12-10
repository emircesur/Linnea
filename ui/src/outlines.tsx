// "only the outlines": the picture fades and every element of the film's code (blue) and
// every layer (gold) visible at this second shows its box and name, to see how the frame is put together.
import { evalItem } from "./Motion";
import type { Box } from "./Elements";

type Json = any;

export function Contornos({ boxes, items, t, W, H }: { boxes: Box[]; items: Json[]; t: number; W: number; H: number }) {
  const lw = W / 450, fs = W / 60;
  const camadas = (items || []).filter((x) => !x.hidden && x.kind !== "group" && t >= (x.t0 ?? 0) && t < (x.t1 ?? Infinity));
  const nome = (s: string) => (s.length > 28 ? s.slice(0, 27) + "…" : s);
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none", overflow: "visible" }}>
      {boxes.map((b) => (
        <g key={"e" + b.id}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="rgba(91,157,255,.06)" stroke="#5b9dff" strokeWidth={lw} />
          <text x={b.x + lw * 2} y={b.y - lw * 2} fill="#9cc3ff" fontSize={fs} fontFamily="Segoe UI, sans-serif" fontWeight={600}>{nome(b.label || b.id)}</text>
        </g>
      ))}
      {camadas.map((x) => {
        const s = evalItem(items, x, t);
        return (
          <g key={"l" + x.id} transform={`rotate(${s.rot || 0} ${s.x + s.w / 2} ${s.y + s.h / 2})`}>
            <rect x={s.x} y={s.y} width={s.w} height={s.h} fill="rgba(233,194,63,.06)" stroke="#e9c23f" strokeWidth={lw} strokeDasharray={`${lw * 4} ${lw * 2}`} />
            <text x={s.x + lw * 2} y={s.y - lw * 2} fill="#f2d675" fontSize={fs} fontFamily="Segoe UI, sans-serif" fontWeight={600}>{nome(x.label || x.text || x.kind)}</text>
          </g>
        );
      })}
    </svg>
  );
}
