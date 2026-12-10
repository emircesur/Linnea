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
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const store = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const warn = () => window.dispatchEvent(new Event("ws-begin"));

/** A film was opened: it goes to the front of the recent ones and gets a tab. */
export function rememberOpen(id: string) {
  store("ws.recent", [id, ...load<string[]>("ws.recent", []).filter((x) => x !== id)].slice(0, 12));
  const tabs = load<string[]>("ws.tabs", []);
  if (!tabs.includes(id)) store("ws.tabs", [...tabs, id].slice(-8));
  warn();
}
export const isTemplate = (id: string) => load<string[]>("ws.templates", []).includes(id);
export function swapTemplate(id: string) {
  const m = load<string[]>("ws.templates", []);
  store("ws.templates", m.includes(id) ? m.filter((x) => x !== id) : [...m, id]);
  warn();
}
function useModify() {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN((n) => n + 1); window.addEventListener("ws-begin", f); return () => window.removeEventListener("ws-begin", f); }, []);
}

function Mini({ f, onClick, children }: { f: Json; onClick?: () => void; children?: any }) {
  return (
    <div className="card ws-start-c" onClick={onClick} role={onClick ? "button" : undefined}>
      <div className="ws-start-t">{f.cover && <img src={fileUrl(f.cover, f.rev)} alt="" />}</div>
      <div className="ws-start-m"><b>{f.title}</b><span className="muted num">{f.width}×{f.height}</span></div>
      {children}
    </div>
  );
}

export function HomeScreen({ films, open, say, reload }: { films: Json[]; open: (id: string) => void; say: (s: string) => void; reload: () => void }) {
  useModify();
  const by_id = new Map(films.map((f) => [f.id, f]));
  const recentes = load<string[]>("ws.recent", []).map((id) => by_id.get(id)).filter(Boolean).slice(0, 6) as Json[];
  const templates = load<string[]>("ws.templates", []).map((id) => by_id.get(id)).filter(Boolean) as Json[];
  const fresh = async (f: Json) => {
    const t = window.prompt(tx("Title of the new film"), tx("{0} (new)", f.title));
    if (!t) return;
    try { const r = await tool("film_duplicate", { film: f.id, title: t }); reload(); open(r.film); } catch (e: any) { say(e.message); }
  };
  if (!recentes.length && !templates.length) return null;
  return (
    <div className="ws-start">
      {recentes.length > 0 && <>
        <div className="sec ws-start-h">{tx("Pick up where you stopped")}</div>
        <div className="ws-start-l">{recentes.map((f) => <Mini key={f.id} f={f} onClick={() => open(f.id)} />)}</div>
      </>}
      <div className="sec ws-start-h">{tx("Start from a template")}</div>
      {!templates.length ? <div className="muted ws-start-v">{tx("No template yet: on a film's card menu, \"Use as a template\".")}</div>
        : <div className="ws-start-l">{templates.map((f) => (
          <Mini key={f.id} f={f}>
            <div className="ws-start-b">
              <button className="btn sm primary" onClick={() => fresh(f)}>{tx("New from this")}</button>
              <button className="btn sm ghost" onClick={() => open(f.id)}>{tx("Open the template")}</button>
            </div>
          </Mini>
        ))}</div>}
    </div>
  );
}

/** The open films, one tab each, above the editor (only with two or more). */
export function TabsFilms({ current, open, close }: { current: string; open: (id: string) => void; close: (next: string | null) => void }) {
  useModify();
  const [names, setNames] = useState<Record<string, string>>({});
  const tabs = load<string[]>("ws.tabs", []);
  useEffect(() => { tool("hub_films", {}).then((r: Json) => setNames(Object.fromEntries((r.films || []).map((f: Json) => [f.id, f.title || f.id])))).catch(() => {}); }, [tabs.join("|")]);
  if (tabs.length < 2) return null;
  const strip = (id: string) => {
    const rest = tabs.filter((x) => x !== id);
    store("ws.tabs", rest); warn();
    if (id === current) { const i = tabs.indexOf(id); close(rest[Math.min(i, rest.length - 1)] ?? null); }
  };
  return (
    <div className="ws-tabs" role="tablist">
      {tabs.map((id) => (
        <div key={id} role="tab" aria-selected={id === current} className={`ws-filmtab${id === current ? " on" : ""}`} onClick={() => id !== current && open(id)}
          onAuxClick={(e) => { if (e.button === 1) strip(id); }} title={names[id] || id}>
          <span className="ws-tab-n">{names[id] || id}</span>
          <button className="ws-tab-x" title={tx("Close this tab")} onClick={(e) => { e.stopPropagation(); strip(id); }}><X size={12} /></button>
        </div>
      ))}
    </div>
  );
}
