// the start screen and the open films as tabs.
// - "Pick up where you stopped": the last films opened, newest first.
// - "Start from a template": films marked as templates (card menu › "Use as a template"); "New from this" copies
//   one (code, sound, pictures and edits; renders and notes stay behind) and opens the copy.
// - Tabs: every film opened stays as a tab above the editor until it is closed (×), so going between two films is
//   one click. Kept on this computer.
import { tx } from "./i18n";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { tool, fileUrl } from "./api";

type Json = any;
const ler = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const por = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const avisa = () => window.dispatchEvent(new Event("ws-inicio"));

/** A film was opened: it goes to the front of the recent ones and gets a tab. */
export function lembraAberto(id: string) {
  por("ws.recentes", [id, ...ler<string[]>("ws.recentes", []).filter((x) => x !== id)].slice(0, 12));
  const abas = ler<string[]>("ws.abas", []);
  if (!abas.includes(id)) por("ws.abas", [...abas, id].slice(-8));
  avisa();
}
export const ehModelo = (id: string) => ler<string[]>("ws.modelos", []).includes(id);
export function trocaModelo(id: string) {
  const m = ler<string[]>("ws.modelos", []);
  por("ws.modelos", m.includes(id) ? m.filter((x) => x !== id) : [...m, id]);
  avisa();
}
function useMuda() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); window.addEventListener("ws-inicio", f); return () => window.removeEventListener("ws-inicio", f); }, []);
}

function Mini({ f, onClick, children }: { f: Json; onClick?: () => void; children?: any }) {
  return (
    <div className="card ws-ini-c" onClick={onClick} role={onClick ? "button" : undefined}>
      <div className="ws-ini-t">{f.cover && <img src={fileUrl(f.cover, f.rev)} alt="" />}</div>
      <div className="ws-ini-m"><b>{f.title}</b><span className="muted num">{f.width}×{f.height}</span></div>
      {children}
    </div>
  );
}

export function HomeScreen({ films, open, say, reload }: { films: Json[]; open: (id: string) => void; say: (s: string) => void; reload: () => void }) {
  useMuda();
  const por_id = new Map(films.map((f) => [f.id, f]));
  const recentes = ler<string[]>("ws.recentes", []).map((id) => por_id.get(id)).filter(Boolean).slice(0, 6) as Json[];
  const modelos = ler<string[]>("ws.modelos", []).map((id) => por_id.get(id)).filter(Boolean) as Json[];
  const novo = async (f: Json) => {
    const t = window.prompt(tx("Title of the new film"), tx("{0} (new)", f.title));
    if (!t) return;
    try { const r = await tool("film_duplicate", { film: f.id, title: t }); reload(); open(r.film); } catch (e: any) { say(e.message); }
  };
  if (!recentes.length && !modelos.length) return null;
  return (
    <div className="ws-ini">
      {recentes.length > 0 && <>
        <div className="sec ws-ini-h">{tx("Pick up where you stopped")}</div>
        <div className="ws-ini-l">{recentes.map((f) => <Mini key={f.id} f={f} onClick={() => open(f.id)} />)}</div>
      </>}
      <div className="sec ws-ini-h">{tx("Start from a template")}</div>
      {!modelos.length ? <div className="muted ws-ini-v">{tx("No template yet: on a film's card menu, \"Use as a template\".")}</div>
        : <div className="ws-ini-l">{modelos.map((f) => (
          <Mini key={f.id} f={f}>
            <div className="ws-ini-b">
              <button className="btn sm primary" onClick={() => novo(f)}>{tx("New from this")}</button>
              <button className="btn sm ghost" onClick={() => open(f.id)}>{tx("Open the template")}</button>
            </div>
          </Mini>
        ))}</div>}
    </div>
  );
}

/** The open films, one tab each, above the editor (only with two or more). */
export function AbasFilmes({ atual, open, fechar }: { atual: string; open: (id: string) => void; fechar: (proxima: string | null) => void }) {
  useMuda();
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const abas = ler<string[]>("ws.abas", []);
  useEffect(() => { tool("hub_films", {}).then((r: Json) => setNomes(Object.fromEntries((r.films || []).map((f: Json) => [f.id, f.title || f.id])))).catch(() => {}); }, [abas.join("|")]);
  if (abas.length < 2) return null;
  const tira = (id: string) => {
    const resto = abas.filter((x) => x !== id);
    por("ws.abas", resto); avisa();
    if (id === atual) { const i = abas.indexOf(id); fechar(resto[Math.min(i, resto.length - 1)] ?? null); }
  };
  return (
    <div className="ws-abas" role="tablist">
      {abas.map((id) => (
        <div key={id} role="tab" aria-selected={id === atual} className={`ws-aba${id === atual ? " on" : ""}`} onClick={() => id !== atual && open(id)}
          onAuxClick={(e) => { if (e.button === 1) tira(id); }} title={nomes[id] || id}>
          <span className="ws-aba-n">{nomes[id] || id}</span>
          <button className="ws-aba-x" title={tx("Close this tab")} onClick={(e) => { e.stopPropagation(); tira(id); }}><X size={12} /></button>
        </div>
      ))}
    </div>
  );
}
