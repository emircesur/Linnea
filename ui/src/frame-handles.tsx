// the frame, as in AniCraft and FilmCraft. Rulers with guides you drag
// out of them, the magnet that pulls a dragged element to the frame's edges and centre, to the guides and to the other
// elements (Ctrl lets go), and onion skin: the frames just before and after, faded over the frame while it is paused.
// Only the screen: nothing here is saved in the film (the guides are kept in this computer, one list per film).
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";

export type GuideLines = { v: number[]; h: number[] };
export const loadGuideLines = (film: string): GuideLines => { try { const g = JSON.parse(localStorage.getItem("ws.guideLines." + film) || "null"); return g && Array.isArray(g.v) && Array.isArray(g.h) ? g : { v: [], h: [] }; } catch { return { v: [], h: [] }; } };
export const saveGuideLines = (film: string, g: GuideLines) => { try { localStorage.setItem("ws.guideLines." + film, JSON.stringify(g)); } catch { /* private window */ } };

type Box = { x: number; y: number; w: number; h: number };
/** The magnet: how far to move a box (dx, dy already applied) so one of its edges or its centre meets a target, and the
 * lines to show. `radius` is in frame pixels. */
export function snapFit(b: Box, W: number, H: number, others: Box[], guideLines: GuideLines, radius: number) {
  const targetsX = [0, W / 2, W, ...guideLines.v, ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w])];
  const targetsY = [0, H / 2, H, ...guideLines.h, ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h])];
  const best = (points: number[], targets: number[]) => {
    let d = Infinity, adjust = 0, line: number | null = null;
    for (const p of points) for (const a of targets) { const x = a - p; if (Math.abs(x) < Math.abs(d) && Math.abs(x) <= radius) { d = x; adjust = x; line = a; } }
    return { adjust, line };
  };
  const mx = best([b.x, b.x + b.w / 2, b.x + b.w], targetsX);
  const my = best([b.y, b.y + b.h / 2, b.y + b.h], targetsY);
  return { dx: mx.adjust, dy: my.adjust, v: mx.line, h: my.line };
}

/** The lines the magnet found, while dragging. */
export function LinesSnap({ W, H, v, h, lw }: { W: number; H: number; v: number | null; h: number | null; lw: number }) {
  if (v === null && h === null) return null;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "visible", zIndex: 8 }}>
      {v !== null && <line x1={v} x2={v} y1={0} y2={H} stroke="#ff4fd8" strokeWidth={lw} />}
      {h !== null && <line y1={h} y2={h} x1={0} x2={W} stroke="#ff4fd8" strokeWidth={lw} />}
    </svg>
  );
}

/** Rulers on the top and left edge of the frame; drag out of one for a guide. A guide is held by its marker on the ruler
 * (so it never covers an element's handles); drag it back into the ruler to take it away. */
export function Rulers({ W, H, scale, guideLines, setGuideLines }: { W: number; H: number; scale: number; guideLines: GuideLines; setGuideLines: (g: GuideLines) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const f = 1 / Math.max(0.01, scale);           // frame pixels per screen pixel
  const B = 18 * f;                               // ruler thickness, in frame pixels
  const step = [10, 20, 50, 100, 200, 500].find((s) => s / f >= 40) || 1000;
  const [arr, setArr] = useState<{ axis: "v" | "h"; i: number; pos: number } | null>(null);
  const get = (axis: "v" | "h", i: number) => (ev: React.PointerEvent) => {
    ev.preventDefault(); ev.stopPropagation();
    const r = ref.current!.getBoundingClientRect();
    const em = (m: PointerEvent | React.PointerEvent) => axis === "v" ? ((m.clientX - r.left) / r.width) * W : ((m.clientY - r.top) / r.height) * H;
    let pos = em(ev);
    setArr({ axis, i, pos });
    const mv = (m: PointerEvent) => { pos = Math.round(em(m)); setArr({ axis, i, pos }); };
    const up = () => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up);
      setArr(null);
      const list = [...guideLines[axis]];
      const outside = pos < B || pos > (axis === "v" ? W : H);
      if (i < 0) { if (!outside) list.push(pos); } else if (outside) list.splice(i, 1); else list[i] = pos;
      setGuideLines({ ...guideLines, [axis]: list });
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const lw = Math.max(1, f);
  const flags = (n: number) => Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step);
  const show = (axis: "v" | "h") => guideLines[axis].map((p, i) => (arr && arr.axis === axis && arr.i === i ? arr.pos : p));
  return (
    <div ref={ref} className="ws-rulers" style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 7 }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {show("v").map((p, i) => <line key={"v" + i} x1={p} x2={p} y1={0} y2={H} stroke="#2bd4f5" strokeWidth={lw} />)}
        {show("h").map((p, i) => <line key={"h" + i} y1={p} y2={p} x1={0} x2={W} stroke="#2bd4f5" strokeWidth={lw} />)}
        {arr && arr.i < 0 && (arr.axis === "v" ? <line x1={arr.pos} x2={arr.pos} y1={0} y2={H} stroke="#2bd4f5" strokeWidth={lw} strokeDasharray={`${6 * f} ${4 * f}`} /> : <line y1={arr.pos} y2={arr.pos} x1={0} x2={W} stroke="#2bd4f5" strokeWidth={lw} strokeDasharray={`${6 * f} ${4 * f}`} />)}
        {/* the two rulers */}
        <rect x={0} y={0} width={W} height={B} fill="rgba(20,22,28,.82)" />
        <rect x={0} y={0} width={B} height={H} fill="rgba(20,22,28,.82)" />
        {flags(W).map((x) => <g key={"mx" + x}><line x1={x} x2={x} y1={B * 0.45} y2={B} stroke="#9aa3b5" strokeWidth={lw} /><text x={x + 3 * f} y={B * 0.62} fill="#c7cdd9" fontSize={10 * f} fontFamily="monospace">{x}</text></g>)}
        {flags(H).map((y) => <g key={"my" + y}><line y1={y} y2={y} x1={B * 0.45} x2={B} stroke="#9aa3b5" strokeWidth={lw} /><text x={B * 0.5} y={y + 3 * f} fill="#c7cdd9" fontSize={10 * f} fontFamily="monospace" transform={`rotate(-90 ${B * 0.5} ${y + 3 * f})`} textAnchor="end">{y}</text></g>)}
      </svg>
      {/* where the pointer takes hold: the rulers (a new guide) and each guide */}
      <div title={tx("Drag down for a guide across the frame")} onPointerDown={get("h", -1)} style={{ position: "absolute", left: B, top: 0, width: W - B, height: B, pointerEvents: "auto", cursor: "row-resize" }} />
      <div title={tx("Drag right for a guide down the frame")} onPointerDown={get("v", -1)} style={{ position: "absolute", left: 0, top: B, width: B, height: H - B, pointerEvents: "auto", cursor: "col-resize" }} />
      {guideLines.v.map((p, i) => <div key={"gv" + i} title={tx("Guide at {0} px: drag it along the ruler, or into the ruler to take it away", Math.round(p))} onPointerDown={get("v", i)} style={{ position: "absolute", left: p - 4 * f, top: 0, width: 8 * f, height: B, pointerEvents: "auto", cursor: "col-resize", background: "#2bd4f5", clipPath: "polygon(0 0, 100% 0, 50% 100%)" }} />)}
      {guideLines.h.map((p, i) => <div key={"gh" + i} title={tx("Guide at {0} px: drag it along the ruler, or into the ruler to take it away", Math.round(p))} onPointerDown={get("h", i)} style={{ position: "absolute", top: p - 4 * f, left: 0, height: 8 * f, width: B, pointerEvents: "auto", cursor: "row-resize", background: "#2bd4f5", clipPath: "polygon(0 0, 100% 50%, 0 100%)" }} />)}
    </div>
  );
}

/** Onion skin: what moves in the few frames before (red) and after (green), faded over the frame (half size, enough to see). It draws in a hidden
 * copy of the page, only while paused, and stops when the second changes. */
export function SkinOnion({ url, W, H, t, fps, edits, step = 3, n = 2 }: { url: string; W: number; H: number; t: number; fps: number; edits: any; step?: number; n?: number }) {
  const fr = useRef<HTMLIFrameElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const time = useRef(0);
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!ready) return;
    const my = ++time.current;
    const id = setTimeout(async () => {
      const w: any = fr.current?.contentWindow; const c = screen.current; if (!w || !c) return;
      try { w.KE?.setEdits?.(edits); } catch { /* old page */ }
      const g = c.getContext("2d")!; g.clearRect(0, 0, c.width, c.height);
      const cw = c.width, ch = c.height;
      const t0 = performance.now();
      const get = async (s: number) => {
        await w.renderOut(s);
        const cv = [...w.document.querySelectorAll("canvas")].sort((a: any, b: any) => b.width * b.height - a.width * a.height)[0];
        if (!cv) return null;
        const off = document.createElement("canvas"); off.width = cw; off.height = ch;
        const o = off.getContext("2d", { willReadFrequently: true })!; o.drawImage(cv, 0, 0, cw, ch);
        return o.getImageData(0, 0, cw, ch);
      };
      let now: ImageData | null = null;
      try { now = await get(t); } catch { return; }
      if (!now) return;
      const times = [...Array.from({ length: n }, (_, i) => -(n - i) * step), ...Array.from({ length: n }, (_, i) => (i + 1) * step)];
      for (const q of times) {
        if (time.current !== my) return;
        const s = t + q / fps; if (s < 0) continue;
        let im: ImageData | null = null;
        try { im = await get(s); } catch { continue; }
        if (!im) continue;
        // only where this frame differs from the one shown: the moving parts, tinted red (before) or green (after)
        const d = im.data, a0 = now.data, color = q < 0 ? [255, 80, 80] : [70, 230, 130];
        const force = 0.75 * (1 - (Math.abs(q) / step - 1) / n);
        for (let i = 0; i < d.length; i += 4) {
          const diff = Math.abs(d[i] - a0[i]) + Math.abs(d[i + 1] - a0[i + 1]) + Math.abs(d[i + 2] - a0[i + 2]);
          if (diff < 40) { d[i + 3] = 0; continue; }
          d[i] = (d[i] + color[0]) >> 1; d[i + 1] = (d[i + 1] + color[1]) >> 1; d[i + 2] = (d[i + 2] + color[2]) >> 1; d[i + 3] = Math.round(255 * force * 0.55);
        }
        const off = document.createElement("canvas"); off.width = cw; off.height = ch; off.getContext("2d")!.putImageData(im, 0, 0);
        g.drawImage(off, 0, 0);
      }
      try { await w.renderOut(t); } catch { /* fine */ }
      if (time.current === my) setMs(Math.round(performance.now() - t0));
    }, 120);
    return () => clearTimeout(id);
  }, [t, ready, JSON.stringify(edits)]);
  return (
    <>
      <iframe ref={fr} src={url + (url.includes("?") ? "&" : "?") + "onion=1"} onLoad={() => { const w: any = fr.current?.contentWindow; const wait = () => (w?.READY ? setReady(true) : setTimeout(wait, 100)); wait(); }}
        title="onion" aria-hidden tabIndex={-1} style={{ position: "fixed", left: -20000, top: 0, width: W, height: H, border: 0, visibility: "hidden", pointerEvents: "none" }} />
      <canvas ref={screen} width={Math.round(W / 2)} height={Math.round(H / 2)} data-ms={ms} className="ws-onion" style={{ position: "absolute", inset: 0, width: W, height: H, pointerEvents: "none", zIndex: 2 }} />
    </>
  );
}
