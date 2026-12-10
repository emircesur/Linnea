// the floating action bar that PhotoCraft ("Remove background") and VectorCraft (Edit path,
// Simplify, Duplicate) put next to what is selected: the steps used most, without going to a panel. Here, for the
// code element chosen on the frame: how it comes in and goes out (the Library's movements, placed at the element's
// start or end), centre it, a key at the playhead, hide it, and "…" for the element's menu. It sits under the element
// (above it when there is no room), in screen pixels, so it keeps its size at any zoom of the frame.
import { tx, DEC } from "./i18n";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlignCenter, Diamond, EyeOff, LogIn, LogOut, MoreHorizontal } from "lucide-react";
import { Json } from "./api";
import { MOV_FACTORY, movInElement, Motion } from "./library-panel";

const ENTRANCES = ["Enter from below", "Enter from above", "Enter from the left", "Appear", "Grow", "Stamp"];
const OUTPUTS = ["Vanish", "Exit down", "Exit up"];
const NAMES: Record<string, string> = { "Enter from below": "In from below", "Enter from above": "In from above", "Enter from the left": "In from the left", Appear: "Fade in", Grow: "Pop in", "Stamp": "Stamp", Vanish: "Fade out", "Exit down": "Out downwards", "Exit up": "Out upwards" };

export function BarAction({ target, b, e, t, W, H, edit, keyframe, menu, say }: {
  target: HTMLElement | null; b: { id: string; label: string; x: number; y: number; w: number; h: number; t0?: number; t1?: number }; e: Json; t: number; W: number; H: number;
  edit: (fresh: Json) => void; keyframe: () => void; menu: (x: number, y: number) => void; say?: (s: string) => void;
}) {
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  const [open, setOpen] = useState<"" | "enter" | "exit">("");
  const ref = useRef<HTMLDivElement>(null);
  // where the element is on the screen, refreshed on every change (zoom, scroll, resize of the panels)
  useLayoutEffect(() => {
    let raf = 0;
    const measure = () => {
      if (!target) return;
      const r = target.getBoundingClientRect();
      const k = r.width / W;
      const bw = ref.current?.offsetWidth || 300, bh = ref.current?.offsetHeight || 34;
      const cx = r.left + (b.x + b.w / 2) * k;
      let y = r.top + (b.y + b.h) * k + 10;
      if (y + bh > window.innerHeight - 30) y = r.top + b.y * k - bh - 34;   // above, clear of the turn handle
      const x = Math.max(6, Math.min(window.innerWidth - bw - 6, cx - bw / 2));
      setPlace((p) => (p && Math.abs(p.x - x) < 0.5 && Math.abs(p.y - y) < 0.5 ? p : { x, y: Math.max(6, y) }));
      raf = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(raf);
  }, [target, b.x, b.y, b.w, b.h, W]);
  useEffect(() => setOpen(""), [b.id]);
  if (!target) return null;
  const t0 = e.t0 ?? b.t0 ?? 0, t1 = e.t1 ?? b.t1 ?? t0 + 1;
  const apply = (name: string) => {
    const m = MOV_FACTORY.find((x) => x.name === name) as Motion;
    const start = Math.min(...m.keys.map((k) => k.t));
    edit(movInElement(m, e, m.kind === "exit" ? t1 + start : t0));
    say?.(tx("{0}: {1}", tx(NAMES[name]), b.label));
    setOpen("");
  };
  const center = () => {
    const ddx = W / 2 - (b.x + b.w / 2), ddy = H / 2 - (b.y + b.h / 2);
    const anim = !!e.keys?.length;
    if (anim) { say?.(tx("This element moves with keys: use Align in its panel, at the second you want")); return; }
    edit({ ...e, dx: Math.round((e.dx || 0) + ddx), dy: Math.round((e.dy || 0) + ddy) });
  };
  const list = open === "enter" ? ENTRANCES : open === "exit" ? OUTPUTS : [];
  return createPortal(
    <div ref={ref} className="ws-action" style={{ left: place?.x ?? -9999, top: place?.y ?? -9999 }} onPointerDown={(ev) => ev.stopPropagation()} role="toolbar" aria-label={tx("Quick actions")}>
      <span className="ws-action-grip" />
      <button className={open === "enter" ? "on" : ""} onClick={() => setOpen(open === "enter" ? "" : "enter")} title={tx("How it comes in (at its start)")}><LogIn />{tx("Entrance")}</button>
      <button className={open === "exit" ? "on" : ""} onClick={() => setOpen(open === "exit" ? "" : "exit")} title={tx("How it goes out (at its end)")}><LogOut />{tx("Exit")}</button>
      <button onClick={center} title={tx("In the middle of the frame")}><AlignCenter />{tx("Centre")}</button>
      <button className="ico" onClick={keyframe} title={tx("A key at the playhead ({0} s)", t.toFixed(2).replace(".", DEC))}><Diamond /></button>
      <button className="ico" onClick={() => edit({ ...e, hidden: true })} title={tx("Hide (H)")}><EyeOff /></button>
      <button className="ico" onClick={(ev) => menu(ev.clientX, ev.clientY)} title={tx("More: the element's menu")}><MoreHorizontal /></button>
      {list.length > 0 && <div className="ws-action-list">
        {list.map((n) => <button key={n} onClick={() => apply(n)}>{tx(NAMES[n])}</button>)}
      </div>}
    </div>,
    document.body,
  );
}
