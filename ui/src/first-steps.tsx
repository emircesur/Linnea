// learning (FilmCraft Y "learn" panel + FigCraft/VectorCraft first steps).
// A small window with a numbered list: the first steps in the editor (each with its key and a "Show me" that makes
// the place on the screen blink). Each step can be
// ticked; the ticks stay on this computer (ws.passos). Nothing in the film changes.
import { tx } from "./i18n";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, Eye, X } from "lucide-react";

type Passo = { id: string; titulo: string; texto: string; tecla?: string; onde?: string };
export const PRIMEIROS: Passo[] = [
  { id: "p1", titulo: "Choose something", texto: "Click a text or a drawing on the frame, or its line in the timeline.", tecla: "Click", onde: ".stage" },
  { id: "p2", titulo: "Play and stop", texto: "Space plays and stops; the arrows at the playhead go frame by frame.", tecla: "Space", onde: ".ws-vista, .transport" },
  { id: "p3", titulo: "Move it", texto: "Drag it on the frame, or use the arrow keys. The magnet pulls it to the edges and the guides.", tecla: "← → ↑ ↓", onde: ".stage" },
  { id: "p4", titulo: "Put a key", texto: "◆ in the element's panel keeps the value at this second; between two keys it moves by itself.", tecla: "◆", onde: ".ed-right, .side-body" },
  { id: "p5", titulo: "Smooth the movement", texto: "In the Motion editor, choose keys and press F9 for a soft start and stop.", tecla: "F9", onde: ".tl" },
  { id: "p6", titulo: "Leave a note", texto: "N leaves a note at this second for whoever fixes the film (you or an agent).", tecla: "N", onde: ".stage" },
  { id: "p7", titulo: "Find any command", texto: "Ctrl+K finds any command by its name.", tecla: "Ctrl+K", onde: ".ed-top" },
  { id: "p8", titulo: "Undo", texto: "Ctrl+Z undoes, also what an agent changed; the history lists every step.", tecla: "Ctrl+Z", onde: ".ed-top" },
  { id: "p9", titulo: "Ask what a panel does", texto: "Point at a panel and press F1.", tecla: "F1", onde: ".ed-left" },
];

const ler = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem("ws.passos") || "{}"); } catch { return {}; } };

/** Makes a place on the screen blink for a moment. */
export function mostra(sel?: string) {
  if (!sel) return;
  const el = sel.split(",").map((s) => document.querySelector(s.trim()) as HTMLElement | null).find(Boolean);
  if (!el) return;
  el.classList.remove("ws-pisca"); void el.offsetWidth; el.classList.add("ws-pisca");
  setTimeout(() => el.classList.remove("ws-pisca"), 2600);
}

export function Passos({ close }: { close: () => void }) {
  const [feito, setFeito0] = useState(ler);
  const setFeito = (id: string, v: boolean) => { const o = { ...feito, [id]: v }; setFeito0(o); try { localStorage.setItem("ws.passos", JSON.stringify(o)); } catch { /* private window */ } };
  const lista = PRIMEIROS;
  const n = lista.filter((p) => feito[p.id]).length;
  return createPortal(
    <div className="ws-passos" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ws-passos-h">
        <b>{tx("First steps")}</b>
        <span className="grow" />
        <button className="btn icon sm ghost" title={tx("Close")} onClick={close}><X /></button>
      </div>
      <div className="ws-passos-b"><div style={{ width: `${(n / lista.length) * 100}%` }} /></div>
      <div className="muted ws-passos-n">{tx("{0} of {1} done", n, lista.length)}</div>
      <ol className="ws-passos-l">
        {lista.map((p, i) => (
          <li key={p.id} className={feito[p.id] ? "ok" : ""}>
            <button className="ws-passos-c" title={feito[p.id] ? tx("Mark as not done") : tx("Mark as done")} onClick={() => setFeito(p.id, !feito[p.id])}>{feito[p.id] ? <Check size={13} /> : i + 1}</button>
            <div className="ws-passos-t">
              <div className="ws-passos-tt">{tx(p.titulo)}{p.tecla && <kbd>{tx(p.tecla)}</kbd>}</div>
              <div className="muted">{tx(p.texto)}</div>
            </div>
            {p.onde && <button className="btn icon sm ghost" title={tx("Show me where")} onClick={() => mostra(p.onde)}><Eye /></button>}
          </li>
        ))}
      </ol>
      {n === lista.length && <div className="ws-passos-fim">{tx("All done. The ticks stay on this computer; untick to see them again.")}</div>}
    </div>,
    document.body,
  );
}
