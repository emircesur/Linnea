// learning (FilmCraft Y "learn" panel + FigCraft/VectorCraft first steps).
// A small window with a numbered list: the first steps in the editor (each with its key and a "Show me" that makes
// the place on the screen blink). Each step can be
// ticked; the ticks stay on this computer (ws.steps). Nothing in the film changes.
import { tx } from "./i18n";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, X } from "lucide-react";

type Step = { id: string; title: string; text: string; key?: string; where?: string };
export const FIRST: Step[] = [
  { id: "p1", title: "Choose something", text: "Click a text or a drawing on the frame, or its line in the timeline.", key: "Click", where: ".stage" },
  { id: "p2", title: "Play and stop", text: "Space plays and stops; the arrows at the playhead go frame by frame.", key: "Space", where: ".ws-view, .transport" },
  { id: "p3", title: "Move it", text: "Drag it on the frame, or use the arrow keys. The magnet pulls it to the edges and the guides.", key: "← → ↑ ↓", where: ".stage" },
  { id: "p4", title: "Put a key", text: "◆ in the element's panel keeps the value at this second; between two keys it moves by itself.", key: "◆", where: ".ed-right, .side-body" },
  { id: "p5", title: "Smooth the movement", text: "In the Motion editor, choose keys and press F9 for a soft start and stop.", key: "F9", where: ".tl" },
  { id: "p6", title: "Leave a note", text: "N leaves a note at this second for whoever fixes the film (you or an agent).", key: "N", where: ".stage" },
  { id: "p7", title: "Find any command", text: "Ctrl+K finds any command by its name.", key: "Ctrl+K", where: ".ed-top" },
  { id: "p8", title: "Undo", text: "Ctrl+Z undoes, also what an agent changed; the history lists every step.", key: "Ctrl+Z", where: ".ed-top" },
  { id: "p9", title: "Ask what a panel does", text: "Point at a panel and press F1.", key: "F1", where: ".ed-left" },
];

const load = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem("ws.steps") || "{}"); } catch { return {}; } };

/** Makes a place on the screen blink for a moment. */
export function show(sel?: string) {
  if (!sel) return;
  const el = sel.split(",").map((s) => document.querySelector(s.trim()) as HTMLElement | null).find(Boolean);
  if (!el) return;
  el.classList.remove("ws-blink"); void el.offsetWidth; el.classList.add("ws-blink");
  setTimeout(() => el.classList.remove("ws-blink"), 2600);
}

export function Steps({ close }: { close: () => void }) {
  const [done, setDone0] = useState(load);
  const setDone = (id: string, v: boolean) => { const o = { ...done, [id]: v }; setDone0(o); try { localStorage.setItem("ws.steps", JSON.stringify(o)); } catch { /* private window */ } };
  const list = FIRST;
  const n = list.filter((p) => done[p.id]).length;
  return createPortal(
    <div className="ws-steps" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ws-steps-h">
        <b>{tx("First steps")}</b>
        <span className="grow" />
        <button className="btn icon sm ghost" title={tx("Close")} onClick={close}><X /></button>
      </div>
      <div className="ws-steps-b"><div style={{ width: `${(n / list.length) * 100}%` }} /></div>
      <div className="muted ws-steps-n">{tx("{0} of {1} done", n, list.length)}</div>
      <ol className="ws-steps-l">
        {list.map((p, i) => (
          <li key={p.id} className={done[p.id] ? "ok" : ""}>
            <button className="ws-steps-c" title={done[p.id] ? tx("Mark as not done") : tx("Mark as done")} onClick={() => setDone(p.id, !done[p.id])}>{done[p.id] ? <Check size={13} /> : i + 1}</button>
            <div className="ws-steps-t">
              <div className="ws-steps-tt">{tx(p.title)}{p.key && <kbd>{tx(p.key)}</kbd>}</div>
              <div className="muted">{tx(p.text)}</div>
            </div>
            {p.where && <button className="btn icon sm ghost" title={tx("Show me where")} onClick={() => show(p.where)}><Eye /></button>}
          </li>
        ))}
      </ol>
      {n === list.length && <div className="ws-steps-end">{tx("All done. The ticks stay on this computer; untick to see them again.")}</div>}
    </div>,
    document.body,
  );
}
