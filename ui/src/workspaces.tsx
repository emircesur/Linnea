// workspaces, shortcuts and commands made from the history (AniCraft: Window › Workspace, Help › Keyboard
// Shortcuts, History › Save As Command;).
// - Áreas: how the editor is arranged (Linnea or Vertical, which panels are open and on which tab, how tall the
//   timeline is, the meter). Factory ones (Linnea, Vertical, Som, Revisão, Legenda) and the user's own, kept on this
//   computer (ws.areas); the factory ones can be changed and put back as they came.
// - Atalhos: a key for any command of the palette (ws.atalhos: {command id: "Ctrl+Shift+L"}), on top of the built-in ones.
// - Comandos do histórico: the steps from one point of the history to another, kept with a name (ws.comandos) and
//   repeated on the chosen element (moves, turns and times add up; sizes multiply; the rest is set; new keys go to the
//   playhead), or, when they changed several elements, on those same elements.
import { tx } from "./i18n";
import { useEffect, useMemo, useState } from "react";
import { Keyboard, X } from "lucide-react";
import type { Command } from "./LayerPanels";

type Json = any;
const ler = (k: string, d: any) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const por = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

// ---------- workspaces ----------
export type Area = {
  nome: string; arranjo: "linnea" | "vertical"; pane: { l: boolean; r: boolean; tl: boolean };
  side: string; left: string; tlh: number; abaTl: "tl" | "mov"; medidor: boolean; compacto: boolean;
};
export const FABRICA: Area[] = [
  { nome: "Linnea", arranjo: "linnea", pane: { l: true, r: true, tl: true }, side: "props", left: "layers", tlh: 260, abaTl: "tl", medidor: false, compacto: true },
  { nome: "Vertical", arranjo: "vertical", pane: { l: true, r: true, tl: true }, side: "props", left: "layers", tlh: 240, abaTl: "tl", medidor: true, compacto: true },
  { nome: "Som", arranjo: "linnea", pane: { l: false, r: true, tl: true }, side: "sound", left: "layers", tlh: 380, abaTl: "tl", medidor: true, compacto: true },
  { nome: "Revisão", arranjo: "linnea", pane: { l: true, r: false, tl: false }, side: "props", left: "notes", tlh: 200, abaTl: "tl", medidor: false, compacto: true },
  { nome: "Legenda", arranjo: "linnea", pane: { l: true, r: true, tl: true }, side: "langs", left: "layers", tlh: 200, abaTl: "tl", medidor: false, compacto: true },
];
// the steps of a film, each a ready arrangement of the same editor
export type Etapa = Area & { rotulo: string; dica: string };
const _e = (nome: string, rotulo: string, dica: string, a: Partial<Area>): Etapa => ({ nome: "etapa:" + nome, rotulo, dica, arranjo: "linnea", pane: { l: true, r: true, tl: true }, side: "props", left: "layers", tlh: 260, abaTl: "tl", medidor: false, compacto: true, ...a });
export const ETAPAS: Etapa[] = [
  _e("roteiro", "Script and voice", "Script and voice: what the film says, word by word, with the assistant at hand", { left: "fal", side: "ai", tlh: 170, medidor: true }),
  _e("montar", "Build", "Build: layers on the left, properties on the right", { tlh: 160 }),
  _e("movimento", "Motion", "Motion: the motion editor under the frame", { tlh: 230, abaTl: "mov" }),
  _e("som", "Sound", "Sound: the mixer on the right, a tall timeline and the meter", { pane: { l: false, r: true, tl: true }, side: "sound", tlh: 320, medidor: true }),
  _e("revisar", "Review", "Review: the notes and the frame, nothing else", { pane: { l: true, r: false, tl: false }, left: "notes", tlh: 160 }),
  _e("gravar", "Render", "Render: the versions on the right and the meter", { left: "notes", side: "versions", tlh: 160, medidor: true }),
];
export const lerEtapa = (): string => ler("ws.etapa", "");
export const guardarEtapa = (n: string) => por("ws.etapa", n);
export const NOMES_FABRICA: Record<string, string> = { Linnea: "Linnea", Vertical: "Vertical", Som: "Sound", "Revisão": "Review", Legenda: "Captions" };
/** The user's own and the changed factory ones (same name = takes the factory one's place). */
export const lerAreas = (): Area[] => ler("ws.areas", []);
export const guardarAreas = (a: Area[]) => por("ws.areas", a);
export const lerAreaAtual = (): string => ler("ws.area", "");
export const guardarAreaAtual = (n: string) => por("ws.area", n);
export function todasAreas(): Area[] {
  const minhas = lerAreas();
  return [...FABRICA.map((f) => minhas.find((m) => m.nome === f.nome) || f), ...minhas.filter((m) => !FABRICA.some((f) => f.nome === m.nome))];
}
export const ehFabrica = (n: string) => FABRICA.some((f) => f.nome === n);
export const mudouDaFabrica = (n: string) => ehFabrica(n) && lerAreas().some((m) => m.nome === n);
export const nomeArea = (n: string) => (ehFabrica(n) ? tx(NOMES_FABRICA[n]) : n);

// ---------- shortcuts ----------
export const lerAtalhos = (): Record<string, string> => ler("ws.atalhos", {});
export const guardarAtalhos = (a: Record<string, string>) => por("ws.atalhos", a);
/** "Ctrl+Shift+L" for a key press, or "" when only a modifier is down. */
export function comboDe(e: KeyboardEvent | React.KeyboardEvent): string {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key)) return "";
  let k = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  return [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : "", k].filter(Boolean).join("+");
}

export function EditorAtalhos({ commands, fechar }: { commands: Command[]; fechar: () => void }) {
  const [at, setAt] = useState(lerAtalhos);
  const [q, setQ] = useState("");
  const [grava, setGrava] = useState("");
  const muda = (n: Record<string, string>) => { setAt(n); guardarAtalhos(n); };
  useEffect(() => {
    if (!grava) return;
    const h = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") { setGrava(""); return; }
      const c = comboDe(e);
      if (!c) return;
      const n = { ...at };
      for (const [k, v] of Object.entries(n)) if (v === c) delete n[k];
      n[grava] = c;
      muda(n); setGrava("");
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
    // eslint-disable-next-line
  }, [grava, at]);
  const lista = useMemo(() => {
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
    return commands.filter((c) => ws.every((w) => (c.label + " " + c.group + " " + (c.keys || "") + " " + (at[c.id] || "")).toLowerCase().includes(w)));
  }, [q, commands, at]);
  const usadoPor = (combo: string, id: string) => commands.find((c) => c.id !== id && c.keys && c.keys.split(/\s*[,/]\s*/).includes(combo));
  return (
    <div className="palette-bg" onPointerDown={fechar}>
      <div className="palette ws-atalhos" onPointerDown={(e) => e.stopPropagation()}>
        <div className="search big"><Keyboard /><input autoFocus placeholder={tx("Find a command or a key")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && !grava) fechar(); }} />
          <button className="btn icon sm ghost" title={tx("Close (Esc)")} onClick={fechar}><X /></button></div>
        <div className="ws-at-l">
          {lista.map((c) => {
            const meu = at[c.id];
            const choca = meu && usadoPor(meu, c.id);
            return (
              <div key={c.id} className="ws-at-i">
                <span className="muted ws-at-g">{c.group}</span>
                <span className="grow">{c.label}</span>
                {c.keys && <kbd className={meu ? "ws-at-velho" : ""}>{c.keys}</kbd>}
                <button className={`btn sm ${grava === c.id ? "primary" : "ghost"}`} title={tx("Click, then press the keys (Esc cancels)")} onClick={() => setGrava(grava === c.id ? "" : c.id)}>
                  {grava === c.id ? tx("Press the keys…") : meu ? <kbd>{meu}</kbd> : "+"}
                </button>
                {meu && <button className="btn icon sm ghost" title={tx("Take this key away")} onClick={() => { const n = { ...at }; delete n[c.id]; muda(n); }}><X /></button>}
                {choca && <span className="ws-at-aviso" title={tx("Also the key of \"{0}\": yours wins", choca.label)}>!</span>}
              </div>
            );
          })}
        </div>
        <div className="sec" style={{ fontSize: 11.5, padding: "6px 12px" }}>{tx("Your keys are kept on this computer and win over the built-in ones.")} {Object.keys(at).length > 0 && <button className="btn sm ghost" onClick={() => muda({})}>{tx("Back to the built-in keys")}</button>}</div>
      </div>
    </div>
  );
}

// ---------- commands made from the history ----------
export type SavedCommand = { nome: string; modo: "um" | "fixo"; patch?: Json; novas?: Json[]; fixo?: Record<string, Json> };
export const lerComandos = (): SavedCommand[] => ler("ws.comandos", []);
export const guardarComandos = (c: SavedCommand[]) => por("ws.comandos", c);
const igual = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);
const SOMA = ["dx", "dy", "rot", "t0", "t1"];

/** What changed from state a to state b, as something that can be done again. null: nothing of the elements changed. */
export function comandoEntre(a: Json, b: Json, nome: string): SavedCommand | null {
  const ea = a.edits || {}, eb = b.edits || {};
  const ids = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].filter((k) => !igual(ea[k], eb[k]));
  if (!ids.length) return null;
  if (ids.length > 1) return { nome, modo: "fixo", fixo: Object.fromEntries(ids.map((k) => [k, eb[k] ?? null])) };
  const e0 = ea[ids[0]] || {}, e1 = eb[ids[0]] || {};
  const patch: Json = {};
  for (const k of new Set([...Object.keys(e0), ...Object.keys(e1)])) {
    if (k === "keys" || igual(e0[k], e1[k])) continue;
    if (SOMA.includes(k)) { const d = (e1[k] || 0) - (e0[k] || 0); if (Math.abs(d) > 1e-6) patch[k] = { soma: d }; }
    else if (k === "scale") patch[k] = { vezes: (e1[k] ?? 1) / (e0[k] || 1) };
    else patch[k] = { poe: e1[k] ?? null };
  }
  const k0: Json[] = e0.keys || [], k1: Json[] = e1.keys || [];
  const novas = k1.filter((k) => !k0.some((q) => igual(q, k)));
  const base = novas.length ? Math.min(...novas.map((k) => k.t)) : 0;
  return { nome, modo: "um", patch, novas: novas.map((k) => ({ ...k, t: Math.round((k.t - base) * 1000) / 1000 })) };
}

/** The edit of one element after the command: e = its edit now, t = the playhead. */
export function aplicaComando(c: SavedCommand, e: Json, t: number): Json {
  const out: Json = { ...(e || {}) };
  for (const [k, v] of Object.entries<Json>(c.patch || {})) {
    if ("soma" in v) out[k] = Math.round(((out[k] || 0) + v.soma) * 1000) / 1000;
    else if ("vezes" in v) out[k] = Math.round((out[k] ?? 1) * v.vezes * 1000) / 1000;
    else if (v.poe === null) delete out[k];
    else out[k] = v.poe;
  }
  if (c.novas?.length) {
    const ks = [...(out.keys || [])];
    for (const k of c.novas) {
      const tt = Math.round((t + k.t) * 1000) / 1000;
      const i = ks.findIndex((q: Json) => Math.abs(q.t - tt) < 0.01);
      if (i >= 0) ks[i] = { ...k, t: tt }; else ks.push({ ...k, t: tt });
    }
    out.keys = ks.sort((a: Json, b: Json) => a.t - b.t);
  }
  return out;
}

/** The active panel gets an outline (AniCraft): the last one clicked among the side panels, the frame and the timeline. */
export function usePainelAtivo() {
  useEffect(() => {
    const SEL = ".ed-left, .ed-right, .stage, .tl-wrap, .ws-mov-wrap";
    const h = (e: PointerEvent) => {
      const p = (e.target as HTMLElement)?.closest?.(SEL);
      if (!p) return;
      document.querySelectorAll(".ws-ativo").forEach((x) => x !== p && x.classList.remove("ws-ativo"));
      p.classList.add("ws-ativo");
    };
    window.addEventListener("pointerdown", h, true);
    return () => window.removeEventListener("pointerdown", h, true);
  }, []);
}
