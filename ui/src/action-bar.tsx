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
import { MOV_FABRICA, movNoElemento, Movimento } from "./library-panel";

const ENTRADAS = ["Entra de baixo", "Entra de cima", "Entra da esquerda", "Aparece", "Cresce", "Carimbo"];
const SAIDAS = ["Some", "Sai para baixo", "Sai para cima"];
const NOMES: Record<string, string> = { "Entra de baixo": "In from below", "Entra de cima": "In from above", "Entra da esquerda": "In from the left", Aparece: "Fade in", Cresce: "Pop in", "Carimbo": "Stamp", Some: "Fade out", "Sai para baixo": "Out downwards", "Sai para cima": "Out upwards" };

export function BarraAcao({ alvo, b, e, t, W, H, editar, chave, menu, say }: {
  alvo: HTMLElement | null; b: { id: string; label: string; x: number; y: number; w: number; h: number; t0?: number; t1?: number }; e: Json; t: number; W: number; H: number;
  editar: (novo: Json) => void; chave: () => void; menu: (x: number, y: number) => void; say?: (s: string) => void;
}) {
  const [lugar, setLugar] = useState<{ x: number; y: number } | null>(null);
  const [aberto, setAberto] = useState<"" | "entra" | "sai">("");
  const ref = useRef<HTMLDivElement>(null);
  // where the element is on the screen, refreshed on every change (zoom, scroll, resize of the panels)
  useLayoutEffect(() => {
    let raf = 0;
    const mede = () => {
      if (!alvo) return;
      const r = alvo.getBoundingClientRect();
      const k = r.width / W;
      const bw = ref.current?.offsetWidth || 300, bh = ref.current?.offsetHeight || 34;
      const cx = r.left + (b.x + b.w / 2) * k;
      let y = r.top + (b.y + b.h) * k + 10;
      if (y + bh > window.innerHeight - 30) y = r.top + b.y * k - bh - 34;   // above, clear of the turn handle
      const x = Math.max(6, Math.min(window.innerWidth - bw - 6, cx - bw / 2));
      setLugar((p) => (p && Math.abs(p.x - x) < 0.5 && Math.abs(p.y - y) < 0.5 ? p : { x, y: Math.max(6, y) }));
      raf = requestAnimationFrame(mede);
    };
    mede();
    return () => cancelAnimationFrame(raf);
  }, [alvo, b.x, b.y, b.w, b.h, W]);
  useEffect(() => setAberto(""), [b.id]);
  if (!alvo) return null;
  const t0 = e.t0 ?? b.t0 ?? 0, t1 = e.t1 ?? b.t1 ?? t0 + 1;
  const aplica = (nome: string) => {
    const m = MOV_FABRICA.find((x) => x.nome === nome) as Movimento;
    const ini = Math.min(...m.keys.map((k) => k.t));
    editar(movNoElemento(m, e, m.tipo === "sai" ? t1 + ini : t0));
    say?.(tx("{0}: {1}", tx(NOMES[nome]), b.label));
    setAberto("");
  };
  const centro = () => {
    const ddx = W / 2 - (b.x + b.w / 2), ddy = H / 2 - (b.y + b.h / 2);
    const anim = !!e.keys?.length;
    if (anim) { say?.(tx("This element moves with keys: use Align in its panel, at the second you want")); return; }
    editar({ ...e, dx: Math.round((e.dx || 0) + ddx), dy: Math.round((e.dy || 0) + ddy) });
  };
  const lista = aberto === "entra" ? ENTRADAS : aberto === "sai" ? SAIDAS : [];
  return createPortal(
    <div ref={ref} className="ws-acao" style={{ left: lugar?.x ?? -9999, top: lugar?.y ?? -9999 }} onPointerDown={(ev) => ev.stopPropagation()} role="toolbar" aria-label={tx("Quick actions")}>
      <span className="ws-acao-grip" />
      <button className={aberto === "entra" ? "on" : ""} onClick={() => setAberto(aberto === "entra" ? "" : "entra")} title={tx("How it comes in (at its start)")}><LogIn />{tx("Entrance")}</button>
      <button className={aberto === "sai" ? "on" : ""} onClick={() => setAberto(aberto === "sai" ? "" : "sai")} title={tx("How it goes out (at its end)")}><LogOut />{tx("Exit")}</button>
      <button onClick={centro} title={tx("In the middle of the frame")}><AlignCenter />{tx("Centre")}</button>
      <button className="ico" onClick={chave} title={tx("A key at the playhead ({0} s)", t.toFixed(2).replace(".", DEC))}><Diamond /></button>
      <button className="ico" onClick={() => editar({ ...e, hidden: true })} title={tx("Hide (H)")}><EyeOff /></button>
      <button className="ico" onClick={(ev) => menu(ev.clientX, ev.clientY)} title={tx("More: the element's menu")}><MoreHorizontal /></button>
      {lista.length > 0 && <div className="ws-acao-lista">
        {lista.map((n) => <button key={n} onClick={() => aplica(n)}>{tx(NOMES[n])}</button>)}
      </div>}
    </div>,
    document.body,
  );
}
