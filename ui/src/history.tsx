// the undo steps as a list: a history panel where each step has a name and a click goes back to it.
// The steps are the same ones Ctrl+Z walks; each gets a name made by comparing
// the film before and after it (which element or layer, and what changed in it). Clicking a step goes back or forward to it.
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";
import type { Reg } from "./Elements";

type Json = any;
export type State = { edits: Json; items: Json[] };

const CAMPOS: [string[], string][] = [
  [["dx", "dy", "x", "y"], "position"],
  [["scale", "w", "h", "size"], "size"],
  [["rot"], "turn"],
  [["opacity"], "opacity"],
  [["keys"], "keys"],
  [["hidden", "hide"], "visibility"],
  [["t0", "t1"], "time"],
  [["text"], "text"],
  [["color", "bg", "bg2", "border"], "colour"],
];
const equal = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);
function whatChanged(a: Json = {}, b: Json = {}) {
  const ks = new Set([...Object.keys(a || {}), ...Object.keys(b || {})].filter((k) => !equal(a?.[k], b?.[k])));
  const names: string[] = [];
  for (const [cs, n] of CAMPOS) if (cs.some((c) => ks.has(c))) { names.push(tx(n)); cs.forEach((c) => ks.delete(c)); }
  if (ks.size) names.push(tx("other settings"));
  return names.join(", ");
}
const nameItem = (it: Json) => String(it?.name || it?.text || it?.kind || "").split("\n")[0].slice(0, 28);

/** A short name for the change from a to b. */
export function nameOfStep(a: State, b: State, reg: Reg[]): string {
  const partes: string[] = [];
  const ea = a.edits || {}, eb = b.edits || {};
  const ids = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].filter((k) => !equal(ea[k], eb[k]));
  const rot = (id: string) => reg.find((r) => r.id === id)?.label || id;
  if (ids.length === 1) partes.push(`${rot(ids[0])}: ${whatChanged(ea[ids[0]], eb[ids[0]]) || tx("back to the code")}`);
  else if (ids.length > 1) partes.push(tx("{0} elements", ids.length) + ": " + ids.slice(0, 2).map(rot).join(", ") + (ids.length > 2 ? "…" : ""));
  const ia = a.items || [], ib = b.items || [];
  const added = ib.filter((x: Json) => !ia.some((y: Json) => y.id === x.id));
  const gone = ia.filter((x: Json) => !ib.some((y: Json) => y.id === x.id));
  const changed = ib.filter((x: Json) => { const y = ia.find((z: Json) => z.id === x.id); return y && !equal(x, y); });
  if (added.length) partes.push(tx("Added {0}", added.map(nameItem).join(", ")));
  if (gone.length) partes.push(tx("Removed {0}", gone.map(nameItem).join(", ")));
  if (changed.length === 1) partes.push(`${nameItem(changed[0])}: ${whatChanged(ia.find((z: Json) => z.id === changed[0].id), changed[0])}`);
  else if (changed.length > 1) partes.push(tx("{0} layers changed", changed.length));
  if (!partes.length && !equal(ia.map((x: Json) => x.id), ib.map((x: Json) => x.id))) partes.push(tx("Layer order"));
  return partes.join(" · ") || tx("Change");
}

/** The list: the film as it opened, then each step; the current one marked; steps that were undone (can be redone) dimmed. */
export function PanelHistory({ snapshots, current, reg, irTo, close, save }: { snapshots: State[]; current: number; reg: Reg[]; irTo: (k: number) => void; close: () => void; save?: (a: number, b: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  // choose the first and the last step, then keep them as a command (AniCraft "Save As Command")
  const [pick, setPick] = useState<number[] | null>(null);
  const click = (k: number) => {
    if (!pick) { irTo(k); return; }
    if (k < 1) return;
    if (!pick.length) { setPick([k]); return; }
    const a = Math.min(pick[0], k), b = Math.max(pick[0], k);
    setPick(null);
    save?.(a, b);
  };
  const marked = (k: number) => !!pick?.length && k === pick[0];
  useEffect(() => {
    const outside = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node) && !(e.target as HTMLElement)?.closest?.(".ws-hist-btn")) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("mousedown", outside); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", outside); window.removeEventListener("keydown", esc); };
  }, [close]);
  useEffect(() => { box.current?.querySelector(".ws-hist-now")?.scrollIntoView({ block: "nearest" }); }, [current]);
  const lines = snapshots.map((s, k) => ({ k, name: k === 0 ? tx("As the film opened") : nameOfStep(snapshots[k - 1], s, reg) }));
  return (
    <div ref={box} className="ws-hist">
      <div className="ws-hist-t">{tx("History")} <span className="sec">{tx("{0} steps", snapshots.length - 1)}</span></div>
      <div className="ws-hist-l">
        {lines.map(({ k, name }) => (
          <button key={k} className={`ws-hist-i${k === current ? " ws-hist-now" : ""}${k > current ? " ws-hist-after" : ""}${marked(k) ? " ws-hist-flag" : ""}`} disabled={!!pick && k < 1} title={pick ? (pick.length ? tx("The last step of the command") : tx("The first step of the command")) : k === current ? tx("You are here") : tx("Go back to here")} onClick={() => click(k)}>
            <span className="num">{k}</span><span className="ws-hist-n">{name}</span>
          </button>
        ))}
      </div>
      <div className="ws-hist-p sec">{pick ? (pick.length ? tx("Now click the last step of the command.") : tx("Click the first step of the command.")) : tx("Click a step to go back to it; the steps after it stay here (Ctrl+Y) until you change something.")}</div>
      {save && snapshots.length > 1 && (
        <div className="ws-hist-p"><button className={`btn sm ${pick ? "primary" : "ghost"}`} onClick={() => setPick(pick ? null : [])}>{pick ? tx("Cancel") : tx("Keep steps as a command…")}</button></div>
      )}
    </div>
  );
}
