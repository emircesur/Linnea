// Elements the film's own code draws (through KE, or any text): select them on the picture, move,
// resize, turn, re-type, recolour, hide, retime and keyframe them. Edits go to tweaks.json `edits`.
import { WriteInFrame } from "./inline-text";
import { MiniKeyList } from "./key-strip";
import { BarAction } from "./action-bar";
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftToLine, ArrowRightToLine, ChevronDown, ChevronUp, Diamond, Eye, EyeOff, RotateCcw, SkipBack, Trash2, X } from "lucide-react";
import { ColorField, NumField, Section } from "./Inspector";
import { CurveEditor, CurveIcon, curveName } from "./Curve";
import { curve } from "./Motion";
import { Json, tool } from "./api";
import { dropOnFrame } from "./Layers";
import { valueAt, curveOfValue } from "./motion-editor";
import { snapFit, LinesSnap } from "./frame-handles";
import type { GuideLines } from "./frame-handles";
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical } from "lucide-react";
import type { Layers } from "./Layers";
import type { FilmPage } from "./page";

export type Box = { id: string; label: string; x: number; y: number; w: number; h: number; t0?: number; t1?: number; kind: string; text?: string; edited?: boolean; hidden?: boolean; puppet?: string; params?: Json; states?: Json[]; pt?: number; px?: number; py?: number };

// anchor point. Moving the pivot by `a` (in the element's own, unturned space) keeps the element where it
// is: every offset gets (R·S − I)·a, with the turn and size of that key (or of the element without keys).
export function anchorMove(e: Json, a: [number, number]): Json {
  const fit = (v: Json, rot: number, s: number) => {
    const c = Math.cos((rot * Math.PI) / 180) * s, n = Math.sin((rot * Math.PI) / 180) * s;
    return { dx: (v.dx || 0) + (c - 1) * a[0] - n * a[1], dy: (v.dy || 0) + n * a[0] + (c - 1) * a[1] };
  };
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const p: Json = { ax: r1((e.ax || 0) + a[0]) || undefined, ay: r1((e.ay || 0) + a[1]) || undefined };
  const b = fit(e, e.rot || 0, e.scale ?? 1);
  p.dx = r1(b.dx) || undefined; p.dy = r1(b.dy) || undefined;
  if (e.keys?.length) p.keys = e.keys.map((k: Json) => {
    if (k.dx === undefined && k.dy === undefined) return k;
    const q = fit(k, k.rot ?? e.rot ?? 0, k.scale ?? e.scale ?? 1);
    return { ...k, ...(k.dx !== undefined ? { dx: r1(q.dx) } : {}), ...(k.dy !== undefined ? { dy: r1(q.dy) } : {}) };
  });
  return p;
}
export type Reg = { id: string; label: string; t0: number; t1: number; kind: string; text?: string };
const r2 = (x: number) => Math.round(x * 100) / 100;

export function useElements(toolName: string, args: Json, getPage: () => FilmPage | null, redraw: () => void, paint: () => void, before?: (prev: Json) => void) {
  const [edits, setEdits] = useState<Json>({});
  const [loaded, setLoaded] = useState(false);
  const timer = useRef<any>(0);
  const cur = useRef<Json>({});
  cur.current = edits;
  const key = JSON.stringify(args);
  useEffect(() => { tool(toolName, args).then((r) => { setEdits(r.edits || {}); setLoaded(true); }).catch(() => {}); }, [toolName, key]);
  /** Draw these edits now (while dragging) and give the boxes they make; nothing is saved. */
  const preview = (next: Json): Promise<Box[]> => {
    const p = getPage();
    if (!p) return Promise.resolve([]);
    p.edits(next).catch(() => {});
    paint();
    return p.boxes().catch(() => []);
  };
  const update = (next: Json, silent = false) => {
    if (!silent) before?.(cur.current);
    setEdits(next);
    getPage()?.edits(next).catch(() => { /* reloading */ });
    redraw();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => tool(toolName, { ...args, edits: next }), 300);
  };
  const set = (id: string, p: Json) => update({ ...edits, [id]: { ...(edits[id] || {}), ...p } });
  const reset = (id: string) => { const n = { ...edits }; delete n[id]; update(n); };
  /** The edits as saved now (an agent changed them): taken in without a save of our own. */
  const reload = () => tool(toolName, args).then((r) => { setEdits(r.edits || {}); getPage()?.edits(r.edits || {}).catch(() => { /* reloading */ }); redraw(); }).catch(() => {});
  return { edits, update, set, reset, preview, loaded, reload };
}
export type Elements = ReturnType<typeof useElements>;

/** Every element the film draws, with the seconds it is on screen: the page is drawn every `step` seconds.
 *  Run it on a page nobody watches (it jumps through the film). It works in short slices so the app stays
 *  smooth, hands over what it has found so far through `part`, and stops when `alive` turns false. */
export async function scanRegistry(page: FilmPage, dur: number, step = 0.5, part?: (r: Reg[]) => void, alive: () => boolean = () => true): Promise<Reg[]> {
  const reg = new Map<string, Reg>();
  let slice = performance.now();
  for (let t = 0; t <= dur + 1e-6; t += step) {
    if (!alive()) break;
    let boxes: Box[];
    try {
      const r = await page.render(t, { boxes: true });
      if (!Array.isArray(r)) continue;
      boxes = r;
    } catch { continue; }
    for (const b of boxes) {
      const x = reg.get(b.id);
      if (x) x.t1 = Math.min(dur, t + step);
      else reg.set(b.id, { id: b.id, label: b.label, kind: b.kind, t0: b.t0 ?? t, t1: b.t1 ?? Math.min(dur, t + step), text: (b as any).src ?? (b.kind === "auto" ? b.label : undefined) });
    }
    // about one frame's worth of work at a time, then the app gets the thread back
    if (performance.now() - slice > 12) {
      part?.([...reg.values()].map((x) => ({ ...x })));
      await new Promise((r) => setTimeout(r, 0));
      slice = performance.now();
    }
  }
  return [...reg.values()];
}

/** dx and dy at second t, as linnea2d.js editsAt does it: each value between the keys that have it, with the ease of
 * the key it goes into. */
export function offsetAt(e: Json, t: number): { dx: number; dy: number } {
  const keys = (e.keys || []).slice().sort((a: Json, b: Json) => a.t - b.t);
  const v = (p: "dx" | "dy") => {
    const ks = keys.filter((k: Json) => k[p] !== undefined);
    if (!ks.length) return e[p] || 0;
    if (t <= ks[0].t) return ks[0][p];
    if (t >= ks[ks.length - 1].t) return ks[ks.length - 1][p];
    for (let i = 0; i < ks.length - 1; i++) {
      const a = ks[i], b = ks[i + 1];
      if (t >= a.t && t <= b.t) return a[p] + (b[p] - a[p]) * curve(curveOfValue(b, p))((t - a.t) / Math.max(1e-6, b.t - a.t));
    }
    return 0;
  };
  const o = { dx: v("dx"), dy: v("dy") };
  // a key with `curve` bends the way into it (linnea2d.js curveMotionPath)
  const kk = keys.filter((k: Json) => k.dx !== undefined && k.dy !== undefined);
  for (let i = 0; i < kk.length - 1; i++) {
    const a = kk[i], b = kk[i + 1];
    if (t > a.t && t < b.t && Array.isArray(b.curve) && b.curve.length === 2) {
      const u = curve(curveOfValue(b, "dx"))((t - a.t) / Math.max(1e-6, b.t - a.t)), w = 1 - u;
      o.dx = w * w * a.dx + 2 * w * u * b.curve[0] + u * u * b.dx;
      o.dy = w * w * a.dy + 2 * w * u * b.curve[1] + u * u * b.dy;
      break;
    }
  }
  return o;
}

/** The path the element's offsets take: a dot each frame, a diamond on each key, a ring where it is now. The code's own
 * place is read from the box at this second (minus the offset at this second). */
function MotionPathEl({ b, e, t, lw, fps = 30, bend }: { b: Box; e: Json; t: number; lw: number; fps?: number; bend?: (keys: Json[], end: boolean) => void }) {
  const ks = (e.keys || []).filter((k: Json) => k.dx !== undefined || k.dy !== undefined).sort((x: Json, y: Json) => x.t - y.t);
  if (ks.length < 2) return null;
  const now = offsetAt(e, t);
  const cx = b.x + b.w / 2 - now.dx, cy = b.y + b.h / 2 - now.dy;
  const ta = ks[0].t, tb = ks[ks.length - 1].t;
  const n = Math.min(900, Math.max(2, Math.round((tb - ta) * fps)));
  const pts = Array.from({ length: n + 1 }, (_, i) => { const o = offsetAt(e, ta + ((tb - ta) * i) / n); return [cx + o.dx, cy + o.dy]; });
  const r = lw * 2.6, d = lw * 12;
  return (
    <svg className="ws-motionPath" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", pointerEvents: "none" }}>
      <polyline points={pts.map((q) => q.join(",")).join(" ")} fill="none" stroke="var(--ws-motion, #4cb8f5)" strokeWidth={lw} strokeOpacity={0.55} />
      {pts.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={r} fill="var(--ws-motion, #4cb8f5)" />)}
      {ks.map((k: Json, i: number) => { const o = offsetAt(e, k.t); const x = cx + o.dx, y = cy + o.dy;
        return <rect key={"k" + i} x={x - d / 2} y={y - d / 2} width={d} height={d} transform={`rotate(45 ${x} ${y})`} fill="var(--ws-tween, #8a5cff)" stroke="#fff" strokeWidth={lw * 0.8} />; })}
      <circle cx={cx + now.dx} cy={cy + now.dy} r={d * 0.75} fill="none" stroke="#fff" strokeWidth={lw * 1.2} />
      {/* a handle in the middle of each stretch between two keys: drag to bend the way, double-click to straighten */}
      {bend && (() => {
        const kk = (e.keys || []).filter((k: Json) => k.dx !== undefined && k.dy !== undefined).sort((x: Json, y: Json) => x.t - y.t);
        return kk.slice(1).map((k: Json, i: number) => {
          const a = kk[i];
          const middle = Array.isArray(k.curve) ? [0.25 * a.dx + 0.5 * k.curve[0] + 0.25 * k.dx, 0.25 * a.dy + 0.5 * k.curve[1] + 0.25 * k.dy] : [(a.dx + k.dx) / 2, (a.dy + k.dy) / 2];
          const get = (ev: React.PointerEvent<SVGCircleElement>) => {
            ev.stopPropagation(); ev.preventDefault();
            const svg = (ev.target as SVGElement).ownerSVGElement!;
            const m = svg.getScreenCTM()!.inverse();
            const newKeys = (cX: number, cY: number) => {
              const q = new DOMPoint(cX, cY).matrixTransform(m);
              const px = q.x - cx, py = q.y - cy;
              const c = [Math.round(2 * px - (a.dx + k.dx) / 2), Math.round(2 * py - (a.dy + k.dy) / 2)];
              return (e.keys || []).map((x: Json) => (x === k ? { ...x, curve: c } : x));
            };
            const mv = (m2: PointerEvent) => bend(newKeys(m2.clientX, m2.clientY), false);
            const up = (m2: PointerEvent) => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); bend(newKeys(m2.clientX, m2.clientY), true); };
            window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
          };
          const linear = () => bend((e.keys || []).map((x: Json) => { if (x !== k) return x; const { curve: _bend, ...o } = x; void _bend; return o; }), true);
          return <circle key={"c" + i} className="ws-motionPath-c" cx={cx + middle[0]} cy={cy + middle[1]} r={d * 0.55} fill="#fff" stroke="var(--ws-motion, #4cb8f5)" strokeWidth={lw * 1.2}
            style={{ pointerEvents: "auto", cursor: "grab" }} onPointerDown={get} onDoubleClick={linear}><title>{tx("Drag to bend the way; double-click to make it straight")}</title></circle>;
        });
      })()}
    </svg>
  );
}

function upsertKey(e: Json, t: number, p: Json) {
  const keys = (e.keys || []).filter((k: Json) => Math.abs(k.t - t) > 0.02);
  const old = (e.keys || []).find((k: Json) => Math.abs(k.t - t) <= 0.02) || { t: r2(t), ease: "inOut" };
  // a new key takes the values the element has at this second (before: the plain offset, so it jumped)
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const here = { dx: r2(valueAt(e, "dx", t)), dy: r2(valueAt(e, "dy", t)), scale: r3(valueAt(e, "scale", t)), rot: r2(valueAt(e, "rot", t)), opacity: r3(valueAt(e, "opacity", t)) };
  return [...keys, { ...here, ...old, ...p }].sort((a: Json, b: Json) => a.t - b.t);
}

export function ElementOverlay({ boxes, E, sel, setSel, t, W, H, L, onMenu, snap = false, guideLines, say }: { boxes: Box[]; E: Elements; sel: string; setSel: (s: string) => void; t: number; W: number; H: number; L?: Layers; onMenu?: (id: string, x: number, y: number) => void; snap?: boolean; guideLines?: GuideLines; say?: (s: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [editing, setEditingS] = useState("");
  const [live, setLive] = useState<Box[] | null>(null);
  const frame = useRef(0);
  // writing on the frame: the film's copy of the text is hidden while the cursor is in it
  const clique = useRef<[number, number] | null>(null);
  const setEditing = (id: string) => {
    if (id && !editing) E.preview({ ...E.edits, [id]: { ...(E.edits[id] || {}), hidden: true } }).then(setLive);
    else if (!id && editing) { E.preview(E.edits); setLive(null); }
    setEditingS(id);
  };
  // four corner handles (size), a round one above (turn; Shift = 15° steps), the magnet while moving
  // (frame edges and centre, guides, other elements; Ctrl lets go; Shift keeps one direction). With keys, the values
  // start from where the element is at this second.
  const [lines, setLines] = useState<{ v: number | null; h: number | null }>({ v: null, h: null });
  // each drag counts up: boxes that arrive from the page after their drag ended are dropped
  const drag = useRef(0);
  const start = (ev: React.PointerEvent, b: Box, mode: "move" | "size" | "rot" | "anchor", canto: [number, number] = [1, 1]) => {
    ev.stopPropagation();
    setSel(b.id);
    const r = ref.current!.getBoundingClientRect();
    const f = W / r.width;
    const [x0, y0] = [ev.clientX, ev.clientY];
    const e = E.edits[b.id] || {};
    const anim = !!e.keys?.length;
    const cur = (k: "dx" | "dy" | "scale" | "rot") => (anim ? valueAt(e, k, t) : e[k] ?? (k === "scale" ? 1 : 0));
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const ang = (m: { clientX: number; clientY: number }) => (Math.atan2((m.clientY - r.top) * f - cy, (m.clientX - r.left) * f - cx) * 180) / Math.PI;
    const a0 = ang(ev);
    const others = boxes.filter((o) => o.id !== b.id && !E.edits[o.id]?.hidden && !E.edits[o.id]?.deleted && o.w * o.h < W * H * 0.9);
    let p: Json | null = null;
    const mine = ++drag.current;
    const mv = (m: PointerEvent) => {
      let dx = (m.clientX - x0) * f, dy = (m.clientY - y0) * f;
      if (!p && Math.abs(dx) + Math.abs(dy) < 3 * f) return;   // a click, not a drag
      if (mode === "move") {
        if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        let lin: { v: number | null; h: number | null } = { v: null, h: null };
        if (snap && !m.ctrlKey) { const a = snapFit({ x: b.x + dx, y: b.y + dy, w: b.w, h: b.h }, W, H, others, guideLines || { v: [], h: [] }, 8 * f); dx += a.dx; dy += a.dy; lin = { v: a.v, h: a.h }; }
        setLines(lin);
        p = { dx: Math.round(cur("dx") + dx), dy: Math.round(cur("dy") + dy) };
      } else if (mode === "anchor") {
        // the screen move D is the pivot's move after the turn and size: a = (R·S)⁻¹·D
        const rot = (cur("rot") * Math.PI) / 180, s = cur("scale") || 1;
        const c = Math.cos(rot), n = Math.sin(rot);
        const a: [number, number] = [(c * dx + n * dy) / s, (-n * dx + c * dy) / s];
        const pa = anchorMove(e, a);
        const next = { ...E.edits, [b.id]: { ...e, ...pa } };
        p = pa;
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => { E.preview(next).then((bx) => { if (drag.current === mine) setLive(bx); }); });
        return;
      } else if (mode === "size") {
        // the scale grows with the box's diagonal, from the corner held
        const k = Math.max(0.05, Math.hypot(b.w + canto[0] * dx, b.h + canto[1] * dy) / Math.max(1, Math.hypot(b.w, b.h)));
        p = { scale: Math.round(cur("scale") * k * 1000) / 1000 };
      } else {
        let v = cur("rot") + ang(m) - a0;
        if (m.shiftKey) v = Math.round(v / 15) * 15;
        p = { rot: Math.round(v * 10) / 10 };
      }
      const next = { ...E.edits, [b.id]: { ...e, ...(anim ? { keys: upsertKey(e, t, p) } : p) } };
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => { E.preview(next).then((bx) => { if (drag.current === mine) setLive(bx); }); });
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      cancelAnimationFrame(frame.current);
      drag.current++;
      setLive(null); setLines({ v: null, h: null });
      if (p) E.set(b.id, mode === "anchor" ? p : anim ? { keys: upsertKey(e, t, p) } : p);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };
  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    if (!L) return;
    const r = ref.current!.getBoundingClientRect();
    dropOnFrame(e, ((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H, L, t, W, H);
  };
  const lw = W / 400, hs = W / 60;
  return (
    <div ref={ref} style={{ position: "absolute", inset: 0 }} onPointerDown={() => { setSel(""); }} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      {/* the biggest underneath: an element around others (a scene, a card with words on it) never covers them */}
      {[...(live || boxes)].sort((a, b) => b.w * b.h - a.w * a.h).map((b) => {
        const on = b.id === sel;
        const hid = !!E.edits[b.id]?.hidden || !!b.hidden;
        const { w, h } = b;
        return (
          <div key={b.id} title={hid ? tx("{0} (hidden)", b.label) : b.label} onPointerDown={(e) => start(e, b, "move")} onDoubleClick={(e) => {
              if (b.text === undefined || E.edits[b.id]?.hidden) return;
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              clique.current = [((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h];
              setEditing(b.id);
            }}
            onContextMenu={(e) => { if (!onMenu) return; e.preventDefault(); e.stopPropagation(); setSel(b.id); onMenu(b.id, e.clientX, e.clientY); }}
            style={{ position: "absolute", left: b.x, top: b.y, width: w, height: h, cursor: "move",
              outline: `${lw}px ${hid ? "dotted" : on ? "solid" : "dashed"} ${hid ? "rgba(160,160,160,.75)" : on ? "#7fb0ff" : "rgba(127,176,255,.45)"}`,
              background: hid ? "repeating-linear-gradient(45deg, rgba(160,160,160,.14) 0 8px, transparent 8px 16px)" : on ? "rgba(127,176,255,.08)" : undefined }}>
            {on && ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]).map(([sx, sy]) => (
              <div key={sx + "" + sy} className="ws-handle" title={tx("Drag to change the size")} onPointerDown={(e) => start(e, b, "size", [sx, sy])}
                style={{ position: "absolute", [sx < 0 ? "left" : "right"]: -hs / 2, [sy < 0 ? "top" : "bottom"]: -hs / 2, width: hs, height: hs, background: "#fff", border: `${lw}px solid #7fb0ff`, borderRadius: hs / 5, cursor: sx * sy > 0 ? "nwse-resize" : "nesw-resize", zIndex: 20 }} />
            ))}
            {on && <>
              <div style={{ position: "absolute", left: "50%", top: -hs * 3, width: lw, height: hs * 3, background: "#7fb0ff", pointerEvents: "none", zIndex: 20 }} />
              <div className="ws-handle-turn" title={tx("Drag to turn (Shift: steps of 15°)")} onPointerDown={(e) => start(e, b, "rot")}
                style={{ position: "absolute", left: `calc(50% - ${hs / 2}px)`, top: -hs * 3.6, width: hs, height: hs, borderRadius: "50%", background: "#fff", border: `${lw}px solid #7fb0ff`, cursor: "grab", zIndex: 20 }} />
            </>}
            {editing === b.id && (
              <WriteInFrame text={b.text ?? ""} bw={w} bh={h} clique={clique.current} lw={lw}
                look={(b as Json).look || { font: `700 ${Math.max(24, h * 0.8)}px "Segoe UI", sans-serif`, lh: h }}
                onDone={(s) => { setEditingS(""); setLive(null); if (s !== null) E.set(b.id, { text: s }); else E.preview(E.edits); }} />
            )}
          </div>
        );
      })}
      {(() => { const b = (live || boxes).find((x) => x.id === sel); return b && E.edits[sel]?.keys?.length > 1 ? <MotionPathEl b={b} e={E.edits[sel]} t={t} lw={lw}
        bend={(keys, end) => { const next = { ...E.edits, [sel]: { ...E.edits[sel], keys } }; if (end) { cancelAnimationFrame(frame.current); setLive(null); E.update(next); } else { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(() => { E.preview(next).then(setLive); }); } }} /> : null; })()}
      {/* the anchor point, a cross to drag; the element turns and grows about it */}
      {(() => {
        const b = (live || boxes).find((x) => x.id === sel);
        if (!b || b.px == null || b.py == null || editing) return null;
        const e = E.edits[sel] || {};
        const an = !!e.keys?.length;
        const x = b.px + (an ? valueAt(e, "dx", t) : e.dx || 0), y = b.py + (an ? valueAt(e, "dy", t) : e.dy || 0);
        const r = hs * 0.7;
        return (
          <div className="ws-anchor" title={tx("Anchor point: drag it; the element turns and grows about it")} onPointerDown={(ev) => start(ev, b, "anchor")}
            style={{ position: "absolute", left: x - r, top: y - r, width: 2 * r, height: 2 * r, cursor: "crosshair", zIndex: 21 }}>
            <svg viewBox="-10 -10 20 20" style={{ width: "100%", height: "100%", overflow: "visible" }}>
              <circle r="5" fill="none" stroke="#fff" strokeWidth="2.2" /><circle r="5" fill="none" stroke="#7fb0ff" strokeWidth="1.2" />
              <path d="M-10 0H-5M5 0H10M0 -10V-5M0 5V10" stroke="#7fb0ff" strokeWidth="1.6" />
            </svg>
          </div>
        );
      })()}
      <LinesSnap W={W} H={H} v={lines.v} h={lines.h} lw={lw} />
      {/* the floating action bar, while nothing is being dragged or typed */}
      {(() => {
        const b = !live && !editing && sel ? boxes.find((x) => x.id === sel) : null;
        if (!b || E.edits[sel]?.hidden) return null;
        const e = E.edits[sel] || {};
        return <BarAction target={ref.current} b={b} e={e} t={t} W={W} H={H} say={say}
          edit={(fresh) => E.update({ ...E.edits, [sel]: fresh })} keyframe={() => E.set(sel, { keys: upsertKey(e, t, {}) })}
          menu={(x, y) => onMenu?.(sel, x, y)} />;
      })()}
    </div>
  );
}

// the panel of a code element, laid out like the layer inspector:
// what it is on top, then sections that fold (Text, Place and size, Timing, Keyframes) and Quick actions.
export function ElementPanel({ id, box, reg, E, t, close, seek, W, H, all, boxOf }: { id: string; box?: Box; reg?: Reg; E: Elements; t: number; close: () => void; seek?: (t: number) => void; W?: number; H?: number; all?: { id: string; label: string }[]; boxOf?: (id: string) => Box | undefined }) {
  const e = E.edits[id] || {};
  // a shape or a picture the code draws outside its elements: it moves, but has no text or colour of its own
  const looseDrawing = id.startsWith("shape:") || id.startsWith("img:");
  const textual = !looseDrawing && (box?.text !== undefined || reg?.kind === "text" || reg?.kind === "auto");
  const help = looseDrawing ? tx("Drawn by the code outside its elements: it moves, scales, turns, fades, hides and retimes by itself. To keep its parts together, have Claude put it in its own element.") : reg?.kind === "auto" || id.startsWith("txt:") ? tx("Text from the code: moves, scales, turns, and its text and colour change; the box behind it stays.") : tx("An element from the code: moves, scales and turns as one piece, and can be retimed.");
  const kind = looseDrawing ? tx("Drawing") : textual ? tx("Text") : tx("Element");
  const t0 = e.t0 ?? reg?.t0 ?? 0, t1 = e.t1 ?? reg?.t1 ?? 0;
  const on = !(t1 > t0) || (t >= t0 && t < t1);
  // with keys, each value shows the key at this second, and typing into it keys that second; ◆ adds or
  // takes away the key here, ◀ ▶ go to the key before and after. Without keys it is the plain offset, as before.
  const keyList: Json[] = (e.keys || []).slice().sort((a: Json, b: Json) => a.t - b.t);
  const here = keyList.find((k) => Math.abs(k.t - t) <= 0.02);
  const keyBefore = [...keyList].reverse().find((k) => k.t < t - 0.02), after = keyList.find((k) => k.t > t + 0.02);
  const animatable = ["dx", "dy", "scale", "rot", "opacity"];
  const removeKey = () => {
    const rest = keyList.filter((k) => k !== here);
    // the last key going away leaves its values as the plain offset, so the element stays where it was
    if (!rest.length && here) E.set(id, { keys: undefined, ...Object.fromEntries(animatable.map((k) => [k, here[k] === undefined || here[k] === (k === "scale" || k === "opacity" ? 1 : 0) ? undefined : here[k]])) });
    else E.set(id, { keys: rest });
  };
  const nf = (k: string, label: string, step: number, def: number, extra: Json = {}) => {
    const animate = animatable.includes(k);
    const fieldValue = animate && keyList.length ? (here ? here[k] ?? def : e[k] ?? def) : e[k] ?? def;
    return (
      <NumField key={k} label={label} value={fieldValue} step={step} {...extra}
        onChange={(v) => animate && keyList.length ? E.set(id, { keys: upsertKey(e, t, { [k]: v === undefined ? def : r2(v) }) }) : E.set(id, { [k]: v === undefined || v === def ? undefined : r2(v) })}
        {...(animate ? { keyState: here ? "on" : keyList.length ? "anim" : "", onKey: () => (here ? removeKey() : keyHere()),
          onPrev: keyBefore && seek ? () => seek(keyBefore.t) : undefined, onNext: after && seek ? () => seek(after.t) : undefined } : {})} />
    );
  };
  const [curveOf, setCurveOf] = useState(-1);
  const keyHere = () => E.set(id, { keys: upsertKey(e, t, {}) });
  return (
    <div className="insp">
      <div className="insp-h">
        <span className="tag">{kind}</span>
        <span className="insp-name" title={`${box?.label || reg?.label || id}\n${help}`} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{box?.label || reg?.label || id}</span>
        <button className="btn icon sm ghost" title={e.hidden ? tx("Show") : tx("Hide")} onClick={() => E.set(id, { hidden: !e.hidden })}>{e.hidden ? <EyeOff /> : <Eye />}</button>
        <button className="btn icon sm ghost" title={tx("Reset to the code")} onClick={() => E.reset(id)}><RotateCcw /></button>
        <button className="btn icon sm ghost" title={tx("Close")} onClick={close}><X /></button>
      </div>
      {!on && <div className="hint alert">{tx("Not on screen at this second.")} {seek && <button className="linkish" onClick={() => seek(t0 + 0.05)}>{tx("Go to its start")}</button>}</div>}
      <Section name="el-place" title={tx("Place and size")} right={<button className="btn icon sm ghost" title={tx("Key everything at this second")} onClick={keyHere}><Diamond /></button>}>
        <div className="g2">
          {nf("dx", "X", 1, 0, { title: tx("Horizontal offset, px") })}
          {nf("dy", "Y", 1, 0, { title: tx("Vertical offset, px") })}
          {nf("scale", tx("Scale"), 0.05, 1)}
          {nf("rot", tx("Angle"), 1, 0)}
          {nf("opacity", tx("Opacity"), 0.05, 1, { min: 0, max: 1, wide: true })}
        </div>
        {/* the keys in time, beside the values */}
        <MiniKeyList e={e} t={t} a={t1 > t0 ? t0 : 0} b={t1 > t0 ? t1 : Math.max(t + 2, 2)} seek={seek} setKeys={(keys) => (keys ? E.set(id, { keys }) : (() => { const u = keyList[0] || {}; E.set(id, { keys: undefined, ...Object.fromEntries(animatable.map((k) => [k, u[k] === undefined || u[k] === (k === "scale" || k === "opacity" ? 1 : 0) ? undefined : u[k]])) }); })())} onAddAt={(x) => upsertKey(e, x, {})} />
      </Section>
      {/* place and size first, then the look, then the motion */}
      {textual && (
        <Section name="el-text" title={tx("Look")}>
          <textarea className="input" style={{ fontFamily: "var(--font)", fontSize: 13 }} rows={2} key={`${id}text${e.text}`} defaultValue={e.text ?? box?.text ?? ""} onBlur={(ev) => ev.target.value !== (e.text ?? box?.text) && E.set(id, { text: ev.target.value })} />
          <ColorField label={tx("Colour")} value={e.color} onChange={(v) => E.set(id, { color: v })} />
        </Section>
      )}
      <Section name="el-timing" title={tx("Timing")} right={<span className="muted num" style={{ fontSize: 11 }}>{r2(t1 - t0)} {tx("s")}</span>}>
        <div className="g2">
          {nf("t0", tx("In"), 0.1, reg?.t0 ?? 0, { min: 0, title: tx("Appears, s") })}
          {nf("t1", tx("Out"), 0.1, reg?.t1 ?? 0, { min: 0, title: tx("Disappears, s") })}
        </div>
      </Section>
      <Section name="el-keys" title={tx("Keyframes")} open={!!e.keys?.length} right={e.keys?.length ? <span className="muted num" style={{ fontSize: 11 }}>{e.keys.length}</span> : null}>
        {(e.keys || []).map((k: Json, i: number) => (
          <div key={i} className="rowx" style={{ fontSize: 12, gap: 6 }}>
            <button className="linkish num" style={{ width: 52, textAlign: "left" }} onClick={() => seek?.(k.t)}>{k.t} {tx("s")}</button>
            <span className="muted num grow">{Math.round(k.dx || 0)},{Math.round(k.dy || 0)} ×{k.scale ?? 1}{k.rot ? ` ${k.rot}°` : ""}</span>
            {/* the ease is drawn; a click opens the curve editor (10 named curves and your own) */}
            <span style={{ position: "relative" }}>
              <button className="ws-curve" title={tx("Ease into this key: {0}. Click to change", curveName(k))} onClick={() => setCurveOf(curveOf === i ? -1 : i)}>
                <CurveIcon k={k} size={28} /><span>{curveName(k)}</span>
              </button>
              {curveOf === i && <CurveEditor value={k} close={() => setCurveOf(-1)}
                onChange={(c) => E.set(id, { keys: e.keys.map((x: Json, j: number) => (j === i ? { ...x, ease: c.ease, bez: c.bez } : x)) })}
                onAll={() => { E.set(id, { keys: e.keys.map((x: Json) => ({ ...x, ease: k.ease, bez: k.bez })) }); setCurveOf(-1); }} />}
            </span>
            <button className="btn icon sm ghost" title={tx("Delete")} onClick={() => E.set(id, { keys: e.keys.filter((_: Json, j: number) => j !== i) })}><Trash2 /></button>
          </div>
        ))}
        {!e.keys?.length && <span className="muted" style={{ fontSize: 12 }}>{tx("Add keys to put the element somewhere else at each second; dragging saves to that second.")}</span>}
      </Section>
      <Section name="el-quick" title={tx("Quick actions")}>
        <div className="actions">
          <button className="btn sm" onClick={() => E.set(id, { hidden: !e.hidden })}>{e.hidden ? <Eye /> : <EyeOff />}{e.hidden ? tx("Show") : tx("Hide")}</button>
          <button className="btn sm" onClick={() => E.reset(id)}><RotateCcw />{tx("Back to the code")}</button>
          <button className="btn sm" onClick={keyHere}><Diamond />{tx("Key here")}</button>
          <button className="btn sm" disabled={!seek} onClick={() => seek?.(t0 + 0.05)}><SkipBack />{tx("To the start")}</button>
          <button className="btn sm" disabled={t >= t1 && t1 > t0} onClick={() => E.set(id, { t0: r2(t) })}><ArrowRightToLine />{tx("Start here")}</button>
          <button className="btn sm" disabled={t <= t0} onClick={() => E.set(id, { t1: r2(t) })}><ArrowLeftToLine />{tx("End here")}</button>
        </div>
        {/* put the element against an edge or in the middle of the frame (at this second) */}
        {box && W && H && <div className="ws-align" title={tx("Align on the frame")}>
          {([["e", AlignStartVertical, tx("Left edge")], ["cx", AlignCenterVertical, tx("Middle, across")], ["d", AlignEndVertical, tx("Right edge")],
            ["c", AlignStartHorizontal, tx("Top edge")], ["cy", AlignCenterHorizontal, tx("Middle, up and down")], ["b", AlignEndHorizontal, tx("Bottom edge")]] as const).map(([k, I, l]) => (
            <button key={k} className="btn icon sm" title={l} onClick={() => {
              const ddx = k === "e" ? -box.x : k === "cx" ? W / 2 - (box.x + box.w / 2) : k === "d" ? W - (box.x + box.w) : 0;
              const ddy = k === "c" ? -box.y : k === "cy" ? H / 2 - (box.y + box.h / 2) : k === "b" ? H - (box.y + box.h) : 0;
              const anim = !!e.keys?.length, p: Json = {};
              if (ddx) p.dx = Math.round((anim ? valueAt(e, "dx", t) : e.dx || 0) + ddx);
              if (ddy) p.dy = Math.round((anim ? valueAt(e, "dy", t) : e.dy || 0) + ddy);
              if (Object.keys(p).length) E.set(id, anim ? { keys: upsertKey(e, t, p) } : p);
            }}><I /></button>
          ))}
        </div>}
        {/* depth under a moving camera (linnea2d.js depthShift) */}
        <label className="ws-depth" title={tx("With a camera layer moving: 100 = moves with the picture; less = farther away (moves slower), more = nearer (moves faster)")}>
          <span>{tx("Depth under the camera")}</span>
          <input type="number" className="input num" step={10} min={0} max={300} value={e.depth ?? 100}
            onChange={(ev) => { const v = ev.target.value === "" ? 100 : Math.max(0, Math.min(300, +ev.target.value)); E.set(id, { depth: v === 100 ? undefined : v }); }} />
          <span className="muted">%</span>
        </label>
        {/* the anchor point moved on the frame (the cross); this puts it back in the middle, the element stays put */}
        {(e.ax || e.ay) ? <div className="ws-anchor-l">
          <span className="muted">{tx("Anchor point moved {0}, {1} px", Math.round(e.ax || 0), Math.round(e.ay || 0))}</span>
          <button className="btn sm ghost" onClick={() => E.set(id, anchorMove(e, [-(e.ax || 0), -(e.ay || 0)]))}>{tx("Back to the middle")}</button>
        </div> : null}
        {/* parent and child for code elements (linnea2d.js editsAt follows `parent`) */}
        {all && all.length > 1 && <label className="ws-parent" title={tx("This element moves, turns, grows, fades and hides with the one chosen here, on top of its own movement")}>
          <span>{tx("Follows")}</span>
          <select className="select" value={e.parent || ""} onChange={(ev) => {
            const fresh = ev.target.value || undefined;
            // it stays where it is now: the parent's values at this second are kept as the starting point (pbase) and
            // its pivot (ppiv), so from here on it follows the parent's move, turn and size (linnea2d.js editsAt)
            const p: Json = { parent: fresh, pbase: undefined, ppiv: undefined };
            if (e.parent && !e.pbase && !e.keys?.length) {
              // an old child (made before pbase): the offset it took from the old parent is put back
              const pe = E.edits[e.parent];
              if (pe) { p.dx = Math.round((e.dx || 0) + (valueAt(pe, "dx", t) || 0)) || undefined; p.dy = Math.round((e.dy || 0) + (valueAt(pe, "dy", t) || 0)) || undefined; }
            }
            if (fresh) {
              const pe = E.edits[fresh] || {};
              const v = { dx: valueAt(pe, "dx", t) || 0, dy: valueAt(pe, "dy", t) || 0, rot: valueAt(pe, "rot", t) || 0, scale: valueAt(pe, "scale", t) || 1 };
              p.pbase = v;
              const bx = boxOf?.(fresh) as (Box & { px?: number; py?: number }) | undefined;
              if (bx) p.ppiv = bx.px != null && bx.py != null ? [bx.px, bx.py] : [Math.round(bx.x + bx.w / 2 - v.dx), Math.round(bx.y + bx.h / 2 - v.dy)];
            }
            E.set(id, p);
          }}>
            <option value="">{tx("Nobody (moves by itself)")}</option>
            {all.filter((x) => x.id !== id && E.edits[x.id]?.parent !== id).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>}
      </Section>
    </div>
  );
}

/** Every layer of the film in one list, top first: the film's own elements (blue) and hand-placed layers
 *  (green). Hidden ones stay here; the eye brings them back. Layers can change order. */
export function LayerList({ reg, E, L, t, pick, sel }: { reg: Reg[]; E: Elements; L: Layers; t: number; pick: (kind: "e" | "l", id: string, t0: number) => void; sel: string }) {
  const items = L.items;
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const n = [...items];
    [n[i], n[j]] = [n[j], n[i]];
    L.update(n);
  };
  const row = (kind: "e" | "l", id: string, label: string, t0: number, t1: number, hidden: boolean, toggle: () => void, extra?: React.ReactNode) => {
    const now = t >= t0 && t < t1;
    return (
      <div key={kind + id} className="rowx" style={{ fontSize: 12, gap: 6, padding: "2px 4px", borderRadius: 6, background: sel === id ? "var(--hover)" : undefined, opacity: hidden ? 0.55 : 1 }}>
        <span style={{ width: 8, height: 8, borderRadius: 4, flex: "none", background: kind === "e" ? "#7fb0ff" : "#86b991" }} />
        <button className="grow" onClick={() => pick(kind, id, t0)} style={{ all: "unset", cursor: "pointer", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: now ? 600 : 400, textDecoration: hidden ? "line-through" : undefined }}>{label}</button>
        <span className="muted num" style={{ flex: "none" }}>{r2(t0)}–{r2(t1)}</span>
        {extra}
        <button className="btn icon sm ghost" title={hidden ? tx("Show") : tx("Hide")} onClick={toggle}>{hidden ? <EyeOff /> : <Eye />}</button>
      </div>
    );
  };
  return (
    <div className="stack" style={{ gap: 2 }}>
      <h2 style={{ marginBottom: 4 }}>{tx("Layers in the scene")}</h2>
      {items.map((it, i) => ({ it, i })).reverse().map(({ it, i }) => row("l", it.id, it.label || it.text || it.puppet || it.kind, it.t0, it.t1, !!it.hidden,
        () => L.update(items.map((x) => (x.id === it.id ? { ...x, hidden: !x.hidden } : x))),
        <>
          <button className="btn icon sm ghost" title={tx("Bring forward")} onClick={() => move(i, 1)}><ChevronUp /></button>
          <button className="btn icon sm ghost" title={tx("Send backward")} onClick={() => move(i, -1)}><ChevronDown /></button>
        </>))}
      {reg.map((r) => {
        const e = E.edits[r.id] || {};
        return row("e", r.id, e.text ?? r.label, e.t0 ?? r.t0, e.t1 ?? r.t1, !!e.hidden, () => E.set(r.id, { hidden: !e.hidden }));
      })}
      {!items.length && !reg.length && <span className="muted" style={{ fontSize: 12 }}>{tx("No layers yet.")}</span>}
    </div>
  );
}
