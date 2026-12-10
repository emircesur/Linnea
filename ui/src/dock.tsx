// panels that come loose, float and stack.
// - "Let it float": a side panel leaves its column (the frame gets the room) and becomes a window over the editor,
//   moved by its bar and sized by its corner; "Dock" puts it back. Where it floats is kept on this computer.
// - "Stack the panels on the right": the left panel goes above the right one in the right column (the frame gets the
//   whole left column).
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { PanelTopClose } from "lucide-react";

type Lado = "esq" | "dir";
type Pos = { x: number; y: number; w: number; h: number };
type Doca = { esq: boolean; dir: boolean; pilha: boolean; pos: Record<Lado, Pos> };
const PADRAO: Doca = { esq: false, dir: false, pilha: false, pos: { esq: { x: 90, y: 90, w: 300, h: 460 }, dir: { x: 900, y: 90, w: 330, h: 520 } } };
const ler = (): Doca => { try { return { ...PADRAO, ...JSON.parse(localStorage.getItem("ws.doca") || "{}") }; } catch { return PADRAO; } };

export function useDoca() {
  const [d, setD0] = useState<Doca>(ler);
  const setD = (n: Doca) => { setD0(n); try { localStorage.setItem("ws.doca", JSON.stringify(n)); } catch { /* private window */ } };
  const cabe = (p: Pos): Pos => ({ w: Math.max(220, Math.min(p.w, innerWidth - 20)), h: Math.max(180, Math.min(p.h, innerHeight - 20)), x: Math.max(0, Math.min(p.x, innerWidth - 120)), y: Math.max(0, Math.min(p.y, innerHeight - 60)) });
  return {
    d,
    solta: (l: Lado) => setD({ ...d, [l]: true, pilha: l === "esq" ? false : d.pilha }),
    encaixa: (l: Lado) => setD({ ...d, [l]: false }),
    pilha: () => setD({ ...d, pilha: !d.pilha, esq: false }),
    mexe: (l: Lado, p: Pos) => setD({ ...d, pos: { ...d.pos, [l]: cabe(p) } }),
    estilo: (l: Lado): React.CSSProperties | undefined => {
      if (!d[l]) return undefined;
      const p = cabe(d.pos[l]);
      return { position: "fixed", left: p.x, top: p.y, width: p.w, height: p.h, zIndex: 70 };
    },
  };
}

/** The bar on top of a floating panel: drag to move it; the button docks it again. Its size follows the corner. */
export function BarraSolta({ lado, nome, doca, painel }: { lado: Lado; nome: string; doca: ReturnType<typeof useDoca>; painel: () => HTMLElement | null }) {
  const pos = doca.d.pos[lado];
  const ref = useRef(pos); ref.current = pos;
  // the size the user gives by the corner (CSS resize) is kept
  useEffect(() => {
    const el = painel(); if (!el) return;
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(); const p = ref.current; if (Math.abs(r.width - p.w) > 2 || Math.abs(r.height - p.h) > 2) doca.mexe(lado, { ...p, w: Math.round(r.width), h: Math.round(r.height) }); });
    ro.observe(el); return () => ro.disconnect();
  }, [doca.d[lado]]);
  const arrasta = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY, p0 = { ...pos };
    const mv = (m: PointerEvent) => doca.mexe(lado, { ...p0, x: p0.x + m.clientX - x0, y: p0.y + m.clientY - y0 });
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  return (
    <div className="ws-solto-barra" onPointerDown={arrasta} title={tx("Drag to move; the corner below changes the size")}>
      <b>{nome}</b><span className="grow" />
      <button className="btn sm ghost" onClick={() => doca.encaixa(lado)}><PanelTopClose />{tx("Dock")}</button>
    </div>
  );
}
