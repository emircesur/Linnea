// the motion editor, a tab beside the timeline (AniCraft's "Motion
// Editor"). For the chosen code element: one curve per value (X, Y, scale, turn, opacity) over its seconds, its keys as
// diamonds; drag a key sideways to move it in time (every chosen key moves together), up and down to change the value of
// the curve in focus (Shift keeps one direction); the ease into the chosen keys, and the Saved curves kept by name.
// The keys are the same ones linnea2d.js reads (edits[id].keys = [{t, dx, dy, scale, rot, opacity, ease, bez}]): nothing
// new in the film, nothing in the engine.
import { tx } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Diamond, Plus, Trash2, X as XIcon } from "lucide-react";
import { CurveEditor, CurveIcon, curveName } from "./Curve";
import { curve } from "./Motion";
import { Json } from "./api";

type P = "dx" | "dy" | "scale" | "rot" | "opacity";
const PROPS: [P, string, string, number, string][] = [
  ["dx", "X", "px", 0, "#4cb8f5"],
  ["dy", "Y", "px", 0, "#3fcf8e"],
  ["scale", "Scale", "×", 1, "#f5a524"],
  ["rot", "Angle", "°", 0, "#e5484d"],
  ["opacity", "Opacity", "", 1, "#b48cff"],
];
const DEF: Record<P, number> = { dx: 0, dy: 0, scale: 1, rot: 0, opacity: 1 };
const rd = (x: number, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

/** The value of p at second t, as linnea2d.js editsAt works it out. */
export function valorEm(e: Json, p: P, t: number): number {
  const ks = (e.keys || []).filter((k: Json) => k[p] !== undefined).sort((a: Json, b: Json) => a.t - b.t);
  if (!ks.length) return e[p] ?? DEF[p];
  if (t <= ks[0].t) return ks[0][p];
  if (t >= ks[ks.length - 1].t) return ks[ks.length - 1][p];
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (t >= a.t && t <= b.t) return a[p] + (b[p] - a[p]) * curve(curveOfValue(b, p))((t - a.t) / Math.max(1e-6, b.t - a.t));
  }
  return e[p] ?? DEF[p];
}

/** the curve of one value of a key: its own (easeP[p]) or the key's. */
export const curveOfValue = (k: Json, p: string): Json => (k.easeP && k.easeP[p] ? k.easeP[p] : k);
/** how fast p changes at second t (units per second), for the speed graph (EffectCraft's speed graph). */
export function speedAt(e: Json, p: P, t: number): number {
  const h = 1 / 240;
  return (valorEm(e, p, t + h) - valorEm(e, p, t - h)) / (2 * h);
}
/** After Effects' Easy Ease (F9): slow out of the last key and slow into this one. */
export const SUAVE = [0.33, 0, 0.67, 1];
const isHold = (k: Json) => k.ease === "hold" && !k.bez;

/** A key at t with every value as the element has it at t (so adding a key changes nothing on screen). */
function keyframeAt(e: Json, t: number): Json {
  const v: Json = { t };
  for (const [p] of PROPS) v[p] = rd(valorEm(e, p, t), p === "scale" || p === "opacity" ? 3 : 2);
  const near = (e.keys || []).find((k: Json) => Math.abs(k.t - t) <= 0.02);
  return { ...v, ease: near?.ease ?? "inOut", ...(near?.bez ? { bez: near.bez } : {}) };
}

type Curve = { name: string; ease?: string; bez?: number[] };
const CURVES_READY: Curve[] = [
  { name: "Entrance", bez: [0.16, 1, 0.3, 1] },
  { name: "Output", bez: [0.7, 0, 0.84, 0] },
  { name: "Stamp", ease: "back" },
];
function loadCurves(): Curve[] { try { const v = JSON.parse(localStorage.getItem("ws.curves") || "null"); return Array.isArray(v) ? v : CURVES_READY; } catch { return CURVES_READY; } }

export function EditorMotion({ id, label, e, set, preview, t, seek, t0, t1, dur, fps }: {
  id: string; label: string; e: Json; set: (p: Json) => void; preview: (keys: Json[]) => void;
  t: number; seek: (t: number) => void; t0: number; t1: number; dur: number; fps: number;
}) {
  const keys: Json[] = useMemo(() => (e.keys || []).slice().sort((a: Json, b: Json) => a.t - b.t), [e.keys]);
  const [focusProp, setFocusProp] = useState<P>("dx");
  const [ver, setVer] = useState<Record<P, boolean>>(() => { try { return { dx: true, dy: true, scale: true, rot: true, opacity: true, ...JSON.parse(localStorage.getItem("ws.mov.ver") || "{}") }; } catch { return { dx: true, dy: true, scale: true, rot: true, opacity: true }; } });
  useEffect(() => { try { localStorage.setItem("ws.mov.ver", JSON.stringify(ver)); } catch { /* private window */ } }, [ver]);
  const [esc, setEsc] = useState<number[]>([]);        // chosen keys, by their second
  const [draft, setDraft] = useState<Json[] | null>(null);   // the keys while a drag is going on
  const [curveOpen, setCurveOpen] = useState(false);
  const [curves, setCurves0] = useState<Curve[]>(loadCurves);
  const setCurves = (c: Curve[]) => { setCurves0(c); try { localStorage.setItem("ws.curves", JSON.stringify(c)); } catch { /* private window */ } };
  useEffect(() => { setEsc([]); setDraft(null); setCurveOpen(false); }, [id]);
  const [mode, setMode0] = useState<"valor" | "speed">(() => { try { return localStorage.getItem("ws.mov.mode") === "speed" ? "speed" : "valor"; } catch { return "valor"; } });
  const setMode = (m: "valor" | "speed") => { setMode0(m); try { localStorage.setItem("ws.mov.mode", m); } catch { /* private window */ } };
  const speed = mode === "speed";
  const f = (ee0: Json, p: P, s: number) => (speed ? speedAt(ee0, p, s) : valorEm(ee0, p, s));

  const ks = draft || keys;
  const ee = draft ? { ...e, keys: draft } : e;

  // the seconds the graph shows: the element's time and every key, a little room on each side
  const ta0 = Math.min(t1 > t0 ? t0 : Infinity, ...(keys.length ? [keys[0].t] : [t])), tb0 = Math.max(t1 > t0 ? t1 : -Infinity, ...(keys.length ? [keys[keys.length - 1].t] : [t]));
  const margin = Math.max(0.2, (tb0 - ta0) * 0.04);
  const ta = Math.max(0, ta0 - margin), tb = Math.min(dur || tb0 + margin, Math.max(tb0 + margin, ta + 1));

  const box = useRef<HTMLDivElement>(null);
  const [tam, setTam] = useState({ w: 600, h: 200 });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setTam({ w: Math.max(200, el.clientWidth), h: Math.max(90, el.clientHeight) }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const EVERY = 22, PADX = 14, PADY = 12;
  const W = tam.w, H = tam.h, gy0 = EVERY + PADY, gy1 = H - PADY;
  const X = (s: number) => PADX + ((s - ta) / Math.max(1e-6, tb - ta)) * (W - PADX * 2);
  const S = (x: number) => ta + ((x - PADX) / Math.max(1, W - PADX * 2)) * (tb - ta);
  const frame = (s: number) => Math.round(Math.max(0, Math.min(dur || Infinity, s)) * fps) / fps;

  // each curve, sampled, and the range of its values (each curve fills the height; the one in focus shows its numbers)
  const curvesG = useMemo(() => PROPS.map(([p]) => {
    const n = speed ? 320 : 160, pts = Array.from({ length: n + 1 }, (_, i) => { const s = ta + ((tb - ta) * i) / n; return [s, f(ee, p, s)]; });
    let lo = Math.min(...pts.map((q) => q[1])), hi = Math.max(...pts.map((q) => q[1]));
    if (speed) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    if (hi - lo < 1e-6) { const m = p === "scale" || p === "opacity" ? 0.1 : 10; lo -= m; hi += m; }
    const pad = (hi - lo) * 0.1;
    return { p, pts, lo: lo - pad, hi: hi + pad };
  }), [ee, ta, tb, speed]);
  const Y = (p: P, v: number) => { const c = curvesG.find((x) => x.p === p)!; return gy1 - ((v - c.lo) / (c.hi - c.lo)) * (gy1 - gy0); };
  const V = (p: P, y: number) => { const c = curvesG.find((x) => x.p === p)!; return c.lo + ((gy1 - y) / (gy1 - gy0)) * (c.hi - c.lo); };

  const picked = ks.filter((k) => esc.some((s) => Math.abs(s - k.t) < 1e-4));
  const lacks = !id;

  /** Drag a key: sideways = time (all the chosen keys), up and down = the value of p (that key only). */
  const drag = (k: Json, p: P | null) => (ev: React.PointerEvent) => {
    ev.preventDefault(); ev.stopPropagation();
    const multi = ev.shiftKey || ev.ctrlKey || ev.metaKey;
    let group = esc.some((s) => Math.abs(s - k.t) < 1e-4) ? esc : [k.t];
    if (multi) { const ja = esc.some((s) => Math.abs(s - k.t) < 1e-4); group = ja ? esc.filter((s) => Math.abs(s - k.t) >= 1e-4) : [...esc, k.t]; setEsc(group); return; }
    setEsc(group);
    seek(k.t);
    const x0 = ev.clientX, y0 = ev.clientY;
    const base = keys.map((q) => ({ ...q }));
    const inGroup = (q: Json) => group.some((s) => Math.abs(s - q.t) < 1e-4);
    const others = base.filter((q) => !inGroup(q)).map((q) => q.t);
    const sel = base.filter(inGroup);
    const minT = Math.min(...sel.map((q) => q.t)), maxT = Math.max(...sel.map((q) => q.t));
    // the chosen keys move as a block, between the keys that stay and the film's ends
    const before = Math.max(0, ...others.filter((s) => s < minT).map((s) => s + 1 / fps));
    const after = Math.min(dur || Infinity, ...others.filter((s) => s > maxT).map((s) => s - 1 / fps));
    const v0 = p ? k[p] ?? valorEm(e, p, k.t) : 0;
    const scale = (tb - ta) / Math.max(1, W - PADX * 2);
    let end: Json[] | null = null, newEsc = group;
    const mv = (m: PointerEvent) => {
      let dx = m.clientX - x0, dy = m.clientY - y0;
      if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      let dt = dx * scale;
      dt = Math.max(before - minT, Math.min(after - maxT, dt));
      dt = frame(minT + dt) - minT;
      const dv = p ? V(p, Y(p, v0) + dy) - v0 : 0;
      const place = p === "scale" || p === "opacity" ? 3 : 1;
      end = base.map((q) => {
        if (!inGroup(q)) return q;
        const n: Json = { ...q, t: rd(q.t + dt, 4) };
        if (p && q === base.find((z) => Math.abs(z.t - k.t) < 1e-4) && Math.abs(dy) > 2) {
          let v = rd(v0 + dv, place); if (p === "opacity") v = Math.max(0, Math.min(1, v));
          n[p] = v;
        }
        return n;
      }).sort((a, b) => a.t - b.t);
      newEsc = group.map((s) => rd(s + dt, 4));
      setDraft(end); preview(end);
    };
    const up = () => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up);
      setDraft(null);
      if (end) { set({ keys: end }); setEsc(newEsc); seek(newEsc[0] ?? k.t); }
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };

  const byKey = (s: number) => {
    const s2 = frame(s);
    const rest = keys.filter((k) => Math.abs(k.t - s2) > 0.02);
    set({ keys: [...rest, keyframeAt(e, s2)].sort((a, b) => a.t - b.t) });
    setEsc([s2]); seek(s2);
  };
  const removeChosen = () => {
    const rest = keys.filter((k) => !esc.some((s) => Math.abs(s - k.t) < 1e-4));
    if (!rest.length) {
      // the last key going away leaves the values of this second as the plain offset, so the element stays put
      const v: Json = {}; for (const [p] of PROPS) { const x = valorEm(e, p, t); v[p] = Math.abs(x - DEF[p]) < 1e-6 ? undefined : x; }
      set({ keys: undefined, ...v });
    } else set({ keys: rest });
    setEsc([]);
  };
  // "only this value": the curve goes to the value in focus alone (easeP), the others keep the key's
  const [onlyValue, setOnlyValue] = useState(false);
  const poeCurve = (c: { ease?: string; bez?: number[] }) => set({ keys: keys.map((k) => {
    if (!esc.some((s) => Math.abs(s - k.t) < 1e-4)) return k;
    const newEase = c.bez ? { bez: c.bez } : { ease: c.ease };
    if (onlyValue) { const ep = { ...(k.easeP || {}), [focusProp]: newEase }; return { ...k, easeP: ep }; }
    const { easeP, ...rest } = k; void easeP;
    return { ...rest, ease: c.bez ? undefined : c.ease, bez: c.bez };
  }) });
  // Easy Ease (F9) and the hold key (Ctrl+Alt+H): the value stays, then jumps at the key
  const suave = () => poeCurve({ bez: SUAVE });
  const hold = () => { const every = picked.length > 0 && picked.every(isHold); poeCurve(every ? { ease: "inOut" } : { ease: "hold" }); };

  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement;
      if (!box.current || !esc.length || /input|textarea|select/i.test(target?.tagName || "")) return;
      if (ev.key === "F9" && !ev.ctrlKey && !ev.altKey) { ev.preventDefault(); suave(); return; }
      if ((ev.key === "h" || ev.key === "H") && ev.ctrlKey && ev.altKey) { ev.preventDefault(); hold(); return; }
      if ((ev.key === "Delete" || ev.key === "Backspace") && document.activeElement && box.current.parentElement?.contains(document.activeElement)) { ev.preventDefault(); removeChosen(); }
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  });

  if (lacks) return <div className="ws-mov-empty">{tx("Choose an element on the frame, in Layers or on the timeline: its keys show here as curves.")}</div>;

  const nameCurve0 = (k: Json) => curves.find((c) => (c.bez && k.bez ? c.bez.join() === k.bez.join() : !c.bez && !k.bez && (c.ease || "inOut") === (k.ease || "inOut")))?.name || curveName(k);
  const nameCurve = (k: Json) => nameCurve0(onlyValue ? curveOfValue(k, focusProp) : k);
  const focusCurve = curvesG.find((c) => c.p === focusProp)!;
  const name = (p: P) => tx(PROPS.find((x) => x[0] === p)![1]);
  const single = picked.length === 1 ? picked[0] : null;
  return (
    <div className="ws-mov" tabIndex={-1}>
      <div className="ws-mov-side">
        <div className="ws-mov-cab"><span className="ws-mov-name" title={label}>{label}</span><span className="num muted">{tx("frame")} {Math.round(t * fps)}</span></div>
        {PROPS.map(([p, rot, un, , color]) => {
          const here = ks.find((k) => Math.abs(k.t - t) <= 0.02 && k[p] !== undefined);
          return (
            <div key={p} className={`ws-mov-prop${focusProp === p ? " on" : ""}`} onClick={() => setFocusProp(p)} title={tx("Click: the curve in focus (its numbers on the graph; up and down changes it)")}>
              <button className="ws-mov-color" style={{ background: ver[p] ? color : "transparent", borderColor: color }} title={ver[p] ? tx("Hide this curve") : tx("Show this curve")} onClick={(ev) => { ev.stopPropagation(); setVer({ ...ver, [p]: !ver[p] }); }} />
              <span className="ws-mov-pn">{tx(rot)}</span>
              <span className={`ws-mov-st ${here ? "on" : ""}`}>{here ? tx("keyed") : ks.some((k) => k[p] !== undefined) ? tx("animated") : ""}</span>
              <span className="num ws-mov-v">{rd(valorEm(ee, p, t), p === "scale" || p === "opacity" ? 2 : 1)}{un ? " " + un : ""}</span>
            </div>
          );
        })}
        <div className="ws-mov-actions">
          <button className="btn sm" title={tx("A key at the playhead with the values of this second (double-click on the graph does the same)")} onClick={() => byKey(t)}><Diamond />{tx("Key here")}</button>
          <div className="seg ws-mov-mode" style={{ marginTop: 6 }}>
            <button className={!speed ? "on" : ""} title={tx("The graph shows each value over time")} onClick={() => setMode("valor")}>{tx("Value")}</button>
            <button className={speed ? "on" : ""} title={tx("The graph shows how fast each value changes (per second): a smooth move rises and falls, a jump is a spike")} onClick={() => setMode("speed")}>{tx("Speed")}</button>
          </div>
        </div>
      </div>
      <div className="ws-mov-graph">
        <div className="ws-mov-area" ref={box}>
          <svg width={W} height={H} style={{ display: "block", touchAction: "none" }}
            onPointerDown={(ev) => { if (ev.button !== 0) return; const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect(); setEsc([]); seek(frame(S(ev.clientX - r.left))); }}
            onDoubleClick={(ev) => { const r = (ev.currentTarget as SVGSVGElement).getBoundingClientRect(); byKey(S(ev.clientX - r.left)); }}>
            {/* the "All" lane: every key, chosen ones lit */}
            <rect x={0} y={0} width={W} height={EVERY} fill="var(--surface)" />
            <text x={4} y={15} className="ws-mov-txt">{tx("All")}</text>
            {t1 > t0 && <rect x={X(t0)} y={gy0 - 4} width={Math.max(1, X(t1) - X(t0))} height={gy1 - gy0 + 8} fill="var(--ws-tween, #8a5cff)" opacity={0.06} />}
            {[0.25, 0.5, 0.75].map((g) => <line key={g} x1={0} x2={W} y1={gy0 + (gy1 - gy0) * g} y2={gy0 + (gy1 - gy0) * g} stroke="var(--line)" />)}
            {/* the seconds */}
            {Array.from({ length: Math.floor(tb) - Math.ceil(ta) + 1 }, (_, i) => Math.ceil(ta) + i).filter((s) => (tb - ta) < 12 || s % 2 === 0).map((s) => (
              <g key={s}><line x1={X(s)} x2={X(s)} y1={EVERY} y2={H} stroke="var(--line)" /><text x={X(s) + 3} y={H - 3} className="ws-mov-txt">{s}s</text></g>
            ))}
            <text x={4} y={gy0 + 10} className="ws-mov-txt" fill={PROPS.find((x) => x[0] === focusProp)![4]}>{rd(focusCurve.hi, 2)}</text>
            <text x={4} y={gy1 - 2} className="ws-mov-txt" fill={PROPS.find((x) => x[0] === focusProp)![4]}>{rd(focusCurve.lo, 2)}</text>
            {curvesG.filter((c) => ver[c.p] || c.p === focusProp).sort((x, y) => (x.p === focusProp ? 1 : 0) - (y.p === focusProp ? 1 : 0)).map((c) => {
              const color = PROPS.find((x) => x[0] === c.p)![4];
              return <polyline key={c.p} points={c.pts.map(([s, v]) => `${X(s)},${Y(c.p, v)}`).join(" ")} fill="none" stroke={color} strokeWidth={c.p === focusProp ? 2.2 : 1.2} opacity={c.p === focusProp ? 1 : 0.45} />;
            })}
            {/* the keys on each curve that has a value there; only the curve in focus moves up and down */}
            {speed && <line x1={0} x2={W} y1={Y(focusProp, 0)} y2={Y(focusProp, 0)} stroke="var(--muted, #8a93a6)" strokeDasharray="3 3" opacity={0.6} />}
            {curvesG.filter((c) => ver[c.p] || c.p === focusProp).sort((x, y) => (x.p === focusProp ? 1 : 0) - (y.p === focusProp ? 1 : 0)).map((c) => ks.filter((k) => k[c.p] !== undefined).map((k, i) => {
              const x = X(k.t), y = Y(c.p, speed ? speedAt(ee, c.p, k.t) : k[c.p]), on = esc.some((s) => Math.abs(s - k.t) < 1e-4), d = c.p === focusProp ? 7 : 5;
              return <rect key={c.p + i} x={x - d / 2} y={y - d / 2} width={d} height={d} transform={isHold(k) ? undefined : `rotate(45 ${x} ${y})`} className="ws-mov-k"
                fill={on ? "#fff" : PROPS.find((z) => z[0] === c.p)![4]} stroke={on ? "var(--accent)" : "#0008"} strokeWidth={on ? 2 : 1}
                onPointerDown={drag(k, c.p === focusProp && !speed ? c.p : null)}><title>{`${name(c.p)} ${rd(k[c.p], 2)} · ${rd(k.t, 2)} ${tx("s")}`}</title></rect>;
            }))}
            {ks.map((k, i) => {
              const x = X(k.t), on = esc.some((s) => Math.abs(s - k.t) < 1e-4);
              return <rect key={"a" + i} x={x - 5} y={EVERY / 2 - 5} width={10} height={10} transform={isHold(k) ? undefined : `rotate(45 ${x} ${EVERY / 2})`} className="ws-mov-k"
                fill={on ? "#fff" : "var(--ws-tween, #8a5cff)"} stroke={on ? "var(--accent)" : "#0008"} strokeWidth={on ? 2 : 1} onPointerDown={drag(k, null)}>
                <title>{`${rd(k.t, 2)} ${tx("s")} · ${curveName(k)}`}</title></rect>;
            })}
            <line x1={X(t)} x2={X(t)} y1={0} y2={H} stroke="var(--danger, #e5484d)" strokeWidth={1.5} pointerEvents="none" />
          </svg>
        </div>
        <div className="ws-mov-pe">
          {!keys.length && <span className="muted">{tx("No keys yet: double-click on the graph, or \"Key here\", to start the movement.")}</span>}
          {!!keys.length && !picked.length && <span className="muted">{tx("Click a key to choose it (Shift adds more); drag sideways to move it in time, up and down to change the curve in focus.")}</span>}
          {!!picked.length && <>
            <span className="num">{picked.length === 1 ? `${rd(single!.t, 2)} ${tx("s")}` : tx("{0} keys chosen", picked.length)}</span>
            <span style={{ position: "relative" }}>
              <button className="ws-curve" title={tx("Ease into the chosen keys. Click to change")} onClick={() => setCurveOpen(!curveOpen)}><CurveIcon k={onlyValue ? curveOfValue(picked[0], focusProp) : picked[0]} size={22} /><span>{nameCurve(picked[0])}</span></button>
              {curveOpen && <div className="ws-mov-pop"><CurveEditor value={onlyValue ? curveOfValue(picked[0], focusProp) : picked[0]} close={() => setCurveOpen(false)} onChange={poeCurve} /></div>}
            </span>
            <label className="ws-mov-only" title={tx("The curve goes only to the value in focus (the others keep theirs): for example, moves smoothly and turns in one go")}>
              <input type="checkbox" checked={onlyValue} onChange={(ev) => setOnlyValue(ev.target.checked)} />{tx("Only {0}", name(focusProp))}
            </label>
            <button className="btn sm ghost" title={tx("Easy Ease: slows down leaving the key before and arriving here (F9)")} onClick={suave}>{tx("Smooth (F9)")}</button>
            <button className={`btn sm ghost${picked.every(isHold) ? " on" : ""}`} title={tx("Hold key: the value stays as it was and jumps at this key, with no move between (Ctrl+Alt+H). Shown as a square")} onClick={hold}><span className="ws-mov-quad" />{tx("Hold and jump")}</button>
            <span className="ws-mov-sep" />
            <span className="muted">{tx("Saved curves")}</span>
            {curves.map((c, i) => (
              <span key={c.name + i} className="chip ws-mov-chip" title={tx("Use this curve on the chosen keys")} onClick={() => poeCurve(c)}>
                <CurveIcon k={c} size={14} />{c.name}
                <XIcon className="ws-mov-x" onClick={(ev) => { ev.stopPropagation(); if (window.confirm(tx("Remove the curve \"{0}\" from the list?", c.name))) setCurves(curves.filter((_, j) => j !== i)); }} />
              </span>
            ))}
            <button className="btn sm ghost" title={tx("Keep the curve of this key in the list, with a name")} onClick={() => { const n = window.prompt(tx("Name of the curve")); if (n) setCurves([...curves, { name: n, ease: picked[0].bez ? undefined : picked[0].ease || "inOut", bez: picked[0].bez }]); }}><Plus />{tx("Keep")}</button>
            <span className="grow" />
            <button className="btn sm ghost" title={tx("Delete the chosen keys (Delete)")} onClick={removeChosen}><Trash2 />{tx("Delete")}</button>
          </>}
        </div>
      </div>
    </div>
  );
}
