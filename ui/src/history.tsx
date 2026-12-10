// the undo steps as a list (AniCraft and FilmCraft: "Histórico como painel:
// cada passo com nome; clicar volta até ele"). The steps are the same ones Ctrl+Z walks; each gets a name made by comparing
// the film before and after it (which element or layer, and what changed in it). Clicking a step goes back or forward to it.
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";
import type { Reg } from "./Elements";

type Json = any;
export type Estado = { edits: Json; items: Json[] };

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
const igual = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);
function oQueMudou(a: Json = {}, b: Json = {}) {
  const ks = new Set([...Object.keys(a || {}), ...Object.keys(b || {})].filter((k) => !igual(a?.[k], b?.[k])));
  const nomes: string[] = [];
  for (const [cs, n] of CAMPOS) if (cs.some((c) => ks.has(c))) { nomes.push(tx(n)); cs.forEach((c) => ks.delete(c)); }
  if (ks.size) nomes.push(tx("other settings"));
  return nomes.join(", ");
}
const nomeItem = (it: Json) => String(it?.name || it?.text || it?.kind || "").split("\n")[0].slice(0, 28);

/** A short name for the change from a to b. */
export function nomeDoPasso(a: Estado, b: Estado, reg: Reg[]): string {
  const partes: string[] = [];
  const ea = a.edits || {}, eb = b.edits || {};
  const ids = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].filter((k) => !igual(ea[k], eb[k]));
  const rot = (id: string) => reg.find((r) => r.id === id)?.label || id;
  if (ids.length === 1) partes.push(`${rot(ids[0])}: ${oQueMudou(ea[ids[0]], eb[ids[0]]) || tx("back to the code")}`);
  else if (ids.length > 1) partes.push(tx("{0} elements", ids.length) + ": " + ids.slice(0, 2).map(rot).join(", ") + (ids.length > 2 ? "…" : ""));
  const ia = a.items || [], ib = b.items || [];
  const novos = ib.filter((x: Json) => !ia.some((y: Json) => y.id === x.id));
  const foram = ia.filter((x: Json) => !ib.some((y: Json) => y.id === x.id));
  const mudados = ib.filter((x: Json) => { const y = ia.find((z: Json) => z.id === x.id); return y && !igual(x, y); });
  if (novos.length) partes.push(tx("Added {0}", novos.map(nomeItem).join(", ")));
  if (foram.length) partes.push(tx("Removed {0}", foram.map(nomeItem).join(", ")));
  if (mudados.length === 1) partes.push(`${nomeItem(mudados[0])}: ${oQueMudou(ia.find((z: Json) => z.id === mudados[0].id), mudados[0])}`);
  else if (mudados.length > 1) partes.push(tx("{0} layers changed", mudados.length));
  if (!partes.length && !igual(ia.map((x: Json) => x.id), ib.map((x: Json) => x.id))) partes.push(tx("Layer order"));
  return partes.join(" · ") || tx("Change");
}

/** The list: the film as it opened, then each step; the current one marked; steps that were undone (can be redone) dimmed. */
export function PainelHistorico({ estados, atual, reg, irPara, fechar, guardar }: { estados: Estado[]; atual: number; reg: Reg[]; irPara: (k: number) => void; fechar: () => void; guardar?: (a: number, b: number) => void }) {
  const caixa = useRef<HTMLDivElement>(null);
  // choose the first and the last step, then keep them as a command (AniCraft "Save As Command")
  const [escolhe, setEscolhe] = useState<number[] | null>(null);
  const clica = (k: number) => {
    if (!escolhe) { irPara(k); return; }
    if (k < 1) return;
    if (!escolhe.length) { setEscolhe([k]); return; }
    const a = Math.min(escolhe[0], k), b = Math.max(escolhe[0], k);
    setEscolhe(null);
    guardar?.(a, b);
  };
  const marcado = (k: number) => !!escolhe?.length && k === escolhe[0];
  useEffect(() => {
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node) && !(e.target as HTMLElement)?.closest?.(".ws-hist-btn")) fechar(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") fechar(); };
    window.addEventListener("mousedown", fora); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", fora); window.removeEventListener("keydown", esc); };
  }, [fechar]);
  useEffect(() => { caixa.current?.querySelector(".ws-hist-agora")?.scrollIntoView({ block: "nearest" }); }, [atual]);
  const linhas = estados.map((s, k) => ({ k, nome: k === 0 ? tx("As the film opened") : nomeDoPasso(estados[k - 1], s, reg) }));
  return (
    <div ref={caixa} className="ws-hist">
      <div className="ws-hist-t">{tx("History")} <span className="sec">{tx("{0} steps", estados.length - 1)}</span></div>
      <div className="ws-hist-l">
        {linhas.map(({ k, nome }) => (
          <button key={k} className={`ws-hist-i${k === atual ? " ws-hist-agora" : ""}${k > atual ? " ws-hist-depois" : ""}${marcado(k) ? " ws-hist-marca" : ""}`} disabled={!!escolhe && k < 1} title={escolhe ? (escolhe.length ? tx("The last step of the command") : tx("The first step of the command")) : k === atual ? tx("You are here") : tx("Go back to here")} onClick={() => clica(k)}>
            <span className="num">{k}</span><span className="ws-hist-n">{nome}</span>
          </button>
        ))}
      </div>
      <div className="ws-hist-p sec">{escolhe ? (escolhe.length ? tx("Now click the last step of the command.") : tx("Click the first step of the command.")) : tx("Click a step to go back to it; the steps after it stay here (Ctrl+Y) until you change something.")}</div>
      {guardar && estados.length > 1 && (
        <div className="ws-hist-p"><button className={`btn sm ${escolhe ? "primary" : "ghost"}`} onClick={() => setEscolhe(escolhe ? null : [])}>{escolhe ? tx("Cancel") : tx("Keep steps as a command…")}</button></div>
      )}
    </div>
  );
}
