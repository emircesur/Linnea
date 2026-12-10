// workspaces, shortcuts and commands made from the history (AniCraft: Window › Workspace, Help › Keyboard
// Shortcuts, History › Save As Command;).
// - Areas: how the editor is arranged (Linnea or Vertical, which panels are open and on which tab, how tall the
//   timeline is, the meter). Factory ones (Linnea, Vertical, Sound, Review, Caption) and the user's own, kept on this
//   computer (ws.areas); the factory ones can be changed and put back as they came.
// - Shortcuts: a key for any command of the palette (ws.shortcuts: {command id: "Ctrl+Shift+L"}), on top of the built-in ones.
// - Commands do history: the steps from one point of the history to another, kept with a name (ws.commands) and
//   repeated on the chosen element (moves, turns and times add up; sizes multiply; the rest is set; new keys go to the
//   playhead), or, when they changed several elements, on those same elements.
import { tx } from "./i18n";
import { useEffect, useMemo, useState } from "react";
import { Keyboard, X } from "lucide-react";
import type { Command } from "./LayerPanels";

type Json = any;
const load = (k: string, d: any) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const store = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

// ---------- workspaces ----------
export type Area = {
  name: string; layout: "linnea" | "vertical"; pane: { l: boolean; r: boolean; tl: boolean };
  side: string; left: string; tlh: number; tabTl: "tl" | "mov"; meter: boolean; compact: boolean;
};
export const FACTORY: Area[] = [
  { name: "Linnea", layout: "linnea", pane: { l: true, r: true, tl: true }, side: "props", left: "layers", tlh: 260, tabTl: "tl", meter: false, compact: true },
  { name: "Vertical", layout: "vertical", pane: { l: true, r: true, tl: true }, side: "props", left: "layers", tlh: 240, tabTl: "tl", meter: true, compact: true },
  { name: "Sound", layout: "linnea", pane: { l: false, r: true, tl: true }, side: "sound", left: "layers", tlh: 380, tabTl: "tl", meter: true, compact: true },
  { name: "Review", layout: "linnea", pane: { l: true, r: false, tl: false }, side: "props", left: "notes", tlh: 200, tabTl: "tl", meter: false, compact: true },
  { name: "Caption", layout: "linnea", pane: { l: true, r: true, tl: true }, side: "langs", left: "layers", tlh: 200, tabTl: "tl", meter: false, compact: true },
];
// the steps of a film, each a ready arrangement of the same editor
export type Phase = Area & { label: string; hint: string };
const _e = (name: string, label: string, hint: string, a: Partial<Area>): Phase => ({ name: "phase:" + name, label, hint, layout: "linnea", pane: { l: true, r: true, tl: true }, side: "props", left: "layers", tlh: 260, tabTl: "tl", meter: false, compact: true, ...a });
export const PHASES: Phase[] = [
  _e("script", "Script and voice", "Script and voice: what the film says, word by word, with the assistant at hand", { left: "spoken", side: "ai", tlh: 170, meter: true }),
  _e("build", "Build", "Build: layers on the left, properties on the right", { tlh: 160 }),
  _e("motion", "Motion", "Motion: the motion editor under the frame", { tlh: 230, tabTl: "mov" }),
  _e("sound", "Sound", "Sound: the mixer on the right, a tall timeline and the meter", { pane: { l: false, r: true, tl: true }, side: "sound", tlh: 320, meter: true }),
  _e("review", "Review", "Review: the notes and the frame, nothing else", { pane: { l: true, r: false, tl: false }, left: "notes", tlh: 160 }),
  _e("record", "Render", "Render: the versions on the right and the meter", { left: "notes", side: "versions", tlh: 160, meter: true }),
];
export const loadPhase = (): string => load("ws.phase", "");
export const savePhase = (n: string) => store("ws.phase", n);
export const NAMES_FACTORY: Record<string, string> = { Linnea: "Linnea", Vertical: "Vertical", Sound: "Sound", "Review": "Review", Caption: "Captions" };
/** The user's own and the changed factory ones (same name = takes the factory one's place). */
export const loadAreas = (): Area[] => load("ws.areas", []);
export const saveAreas = (a: Area[]) => store("ws.areas", a);
export const loadAreaCurrent = (): string => load("ws.area", "");
export const saveAreaCurrent = (n: string) => store("ws.area", n);
export function allAreas(): Area[] {
  const mine = loadAreas();
  return [...FACTORY.map((f) => mine.find((m) => m.name === f.name) || f), ...mine.filter((m) => !FACTORY.some((f) => f.name === m.name))];
}
export const isFactory = (n: string) => FACTORY.some((f) => f.name === n);
export const changedOfFactory = (n: string) => isFactory(n) && loadAreas().some((m) => m.name === n);
export const nameArea = (n: string) => (isFactory(n) ? tx(NAMES_FACTORY[n]) : n);

// ---------- shortcuts ----------
export const loadShortcuts = (): Record<string, string> => load("ws.shortcuts", {});
export const saveShortcuts = (a: Record<string, string>) => store("ws.shortcuts", a);
/** "Ctrl+Shift+L" for a key press, or "" when only a modifier is down. */
export function comboDe(e: KeyboardEvent | React.KeyboardEvent): string {
  if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key)) return "";
  let k = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
  return [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", e.shiftKey ? "Shift" : "", k].filter(Boolean).join("+");
}

export function EditorShortcuts({ commands, close }: { commands: Command[]; close: () => void }) {
  const [at, setAt] = useState(loadShortcuts);
  const [q, setQ] = useState("");
  const [record, setRecord] = useState("");
  const modify = (n: Record<string, string>) => { setAt(n); saveShortcuts(n); };
  useEffect(() => {
    if (!record) return;
    const h = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === "Escape") { setRecord(""); return; }
      const c = comboDe(e);
      if (!c) return;
      const n = { ...at };
      for (const [k, v] of Object.entries(n)) if (v === c) delete n[k];
      n[record] = c;
      modify(n); setRecord("");
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
    // eslint-disable-next-line
  }, [record, at]);
  const list = useMemo(() => {
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
    return commands.filter((c) => ws.every((w) => (c.label + " " + c.group + " " + (c.keys || "") + " " + (at[c.id] || "")).toLowerCase().includes(w)));
  }, [q, commands, at]);
  const usedPut = (combo: string, id: string) => commands.find((c) => c.id !== id && c.keys && c.keys.split(/\s*[,/]\s*/).includes(combo));
  return (
    <div className="palette-bg" onPointerDown={close}>
      <div className="palette ws-shortcuts" onPointerDown={(e) => e.stopPropagation()}>
        <div className="search big"><Keyboard /><input autoFocus placeholder={tx("Find a command or a key")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape" && !record) close(); }} />
          <button className="btn icon sm ghost" title={tx("Close (Esc)")} onClick={close}><X /></button></div>
        <div className="ws-at-l">
          {list.map((c) => {
            const mine = at[c.id];
            const clash = mine && usedPut(mine, c.id);
            return (
              <div key={c.id} className="ws-at-i">
                <span className="muted ws-at-g">{c.group}</span>
                <span className="grow">{c.label}</span>
                {c.keys && <kbd className={mine ? "ws-at-stale" : ""}>{c.keys}</kbd>}
                <button className={`btn sm ${record === c.id ? "primary" : "ghost"}`} title={tx("Click, then press the keys (Esc cancels)")} onClick={() => setRecord(record === c.id ? "" : c.id)}>
                  {record === c.id ? tx("Press the keys…") : mine ? <kbd>{mine}</kbd> : "+"}
                </button>
                {mine && <button className="btn icon sm ghost" title={tx("Take this key away")} onClick={() => { const n = { ...at }; delete n[c.id]; modify(n); }}><X /></button>}
                {clash && <span className="ws-at-warning" title={tx("Also the key of \"{0}\": yours wins", clash.label)}>!</span>}
              </div>
            );
          })}
        </div>
        <div className="sec" style={{ fontSize: 11.5, padding: "6px 12px" }}>{tx("Your keys are kept on this computer and win over the built-in ones.")} {Object.keys(at).length > 0 && <button className="btn sm ghost" onClick={() => modify({})}>{tx("Back to the built-in keys")}</button>}</div>
      </div>
    </div>
  );
}

// ---------- commands made from the history ----------
export type SavedCommand = { name: string; mode: "one" | "fixed"; patch?: Json; newKeys?: Json[]; fixed?: Record<string, Json> };
export const loadCommands = (): SavedCommand[] => load("ws.commands", []);
export const saveCommands = (c: SavedCommand[]) => store("ws.commands", c);
const equal = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);
const SUM = ["dx", "dy", "rot", "t0", "t1"];

/** What changed from state a to state b, as something that can be done again. null: nothing of the elements changed. */
export function commandBetween(a: Json, b: Json, name: string): SavedCommand | null {
  const ea = a.edits || {}, eb = b.edits || {};
  const ids = [...new Set([...Object.keys(ea), ...Object.keys(eb)])].filter((k) => !equal(ea[k], eb[k]));
  if (!ids.length) return null;
  if (ids.length > 1) return { name, mode: "fixed", fixed: Object.fromEntries(ids.map((k) => [k, eb[k] ?? null])) };
  const e0 = ea[ids[0]] || {}, e1 = eb[ids[0]] || {};
  const patch: Json = {};
  for (const k of new Set([...Object.keys(e0), ...Object.keys(e1)])) {
    if (k === "keys" || equal(e0[k], e1[k])) continue;
    if (SUM.includes(k)) { const d = (e1[k] || 0) - (e0[k] || 0); if (Math.abs(d) > 1e-6) patch[k] = { sum: d }; }
    else if (k === "scale") patch[k] = { times: (e1[k] ?? 1) / (e0[k] || 1) };
    else patch[k] = { poe: e1[k] ?? null };
  }
  const k0: Json[] = e0.keys || [], k1: Json[] = e1.keys || [];
  const newKeys = k1.filter((k) => !k0.some((q) => equal(q, k)));
  const base = newKeys.length ? Math.min(...newKeys.map((k) => k.t)) : 0;
  return { name, mode: "one", patch, newKeys: newKeys.map((k) => ({ ...k, t: Math.round((k.t - base) * 1000) / 1000 })) };
}

/** The edit of one element after the command: e = its edit now, t = the playhead. */
export function applyCommand(c: SavedCommand, e: Json, t: number): Json {
  const out: Json = { ...(e || {}) };
  for (const [k, v] of Object.entries<Json>(c.patch || {})) {
    if ("sum" in v) out[k] = Math.round(((out[k] || 0) + v.sum) * 1000) / 1000;
    else if ("times" in v) out[k] = Math.round((out[k] ?? 1) * v.times * 1000) / 1000;
    else if (v.poe === null) delete out[k];
    else out[k] = v.poe;
  }
  if (c.newKeys?.length) {
    const ks = [...(out.keys || [])];
    for (const k of c.newKeys) {
      const tt = Math.round((t + k.t) * 1000) / 1000;
      const i = ks.findIndex((q: Json) => Math.abs(q.t - tt) < 0.01);
      if (i >= 0) ks[i] = { ...k, t: tt }; else ks.push({ ...k, t: tt });
    }
    out.keys = ks.sort((a: Json, b: Json) => a.t - b.t);
  }
  return out;
}

/** The active panel gets an outline (AniCraft): the last one clicked among the side panels, the frame and the timeline. */
export function usePanelActive() {
  useEffect(() => {
    const SEL = ".ed-left, .ed-right, .stage, .tl-wrap, .ws-mov-wrap";
    const h = (e: PointerEvent) => {
      const p = (e.target as HTMLElement)?.closest?.(SEL);
      if (!p) return;
      document.querySelectorAll(".ws-is-active").forEach((x) => x !== p && x.classList.remove("ws-is-active"));
      p.classList.add("ws-is-active");
    };
    window.addEventListener("pointerdown", h, true);
    return () => window.removeEventListener("pointerdown", h, true);
  }, []);
}
