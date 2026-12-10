// panels that come loose, float and stack.
// - "Let it float": a side panel leaves its column (the frame gets the room) and becomes a window over the editor,
//   moved by its bar and sized by its corner; "Dock" puts it back. Where it floats is kept on this computer.
// - "Stack the panels on the right": the left panel goes above the right one in the right column (the frame gets the
//   whole left column).
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { PanelTopClose } from "lucide-react";

type Side = "esq" | "dir";
type Pos = { x: number; y: number; w: number; h: number };
type Dock = { esq: boolean; dir: boolean; stack: boolean; pos: Record<Side, Pos> };
const DEFAULT: Dock = { esq: false, dir: false, stack: false, pos: { esq: { x: 90, y: 90, w: 300, h: 460 }, dir: { x: 900, y: 90, w: 330, h: 520 } } };
const load = (): Dock => { try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem("ws.dock") || "{}") }; } catch { return DEFAULT; } };

export function useDock() {
  const [d, setD0] = useState<Dock>(load);
  const setD = (n: Dock) => { setD0(n); try { localStorage.setItem("ws.dock", JSON.stringify(n)); } catch { /* private window */ } };
  const fits = (p: Pos): Pos => ({ w: Math.max(220, Math.min(p.w, innerWidth - 20)), h: Math.max(180, Math.min(p.h, innerHeight - 20)), x: Math.max(0, Math.min(p.x, innerWidth - 120)), y: Math.max(0, Math.min(p.y, innerHeight - 60)) });
  return {
    d,
    loose: (l: Side) => setD({ ...d, [l]: true, stack: l === "esq" ? false : d.stack }),
    snap: (l: Side) => setD({ ...d, [l]: false }),
    stack: () => setD({ ...d, stack: !d.stack, esq: false }),
    move: (l: Side, p: Pos) => setD({ ...d, pos: { ...d.pos, [l]: fits(p) } }),
    style: (l: Side): React.CSSProperties | undefined => {
      if (!d[l]) return undefined;
      const p = fits(d.pos[l]);
      return { position: "fixed", left: p.x, top: p.y, width: p.w, height: p.h, zIndex: 70 };
    },
  };
}

/** The bar on top of a floating panel: drag to move it; the button docks it again. Its size follows the corner. */
export function BarLoose({ side, name, dock, panel }: { side: Side; name: string; dock: ReturnType<typeof useDock>; panel: () => HTMLElement | null }) {
  const pos = dock.d.pos[side];
  const ref = useRef(pos); ref.current = pos;
  // the size the user gives by the corner (CSS resize) is kept
  useEffect(() => {
    const el = panel(); if (!el) return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); const p = ref.current; if (Math.abs(r.width - p.w) > 2 || Math.abs(r.height - p.h) > 2) dock.move(side, { ...p, w: Math.round(r.width), h: Math.round(r.height) }); });
    ro.observe(el); return () => ro.disconnect();
  }, [dock.d[side]]);
  const drag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, p0 = { ...pos };
    const mv = (m: PointerEvent) => dock.move(side, { ...p0, x: p0.x + m.clientX - x0, y: p0.y + m.clientY - y0 });
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  return (
    <div className="ws-floating-bar" onPointerDown={drag} title={tx("Drag to move; the corner below changes the size")}>
      <b>{name}</b><span className="grow" />
      <button className="btn sm ghost" onClick={() => dock.snap(side)}><PanelTopClose />{tx("Dock")}</button>
    </div>
  );
}
