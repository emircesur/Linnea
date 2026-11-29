// One clipboard for the film editor: layers (LayerOps' own store), elements the film's code draws (pasted as
// copies drawn by the same code, each with edits of its own) and sound clips. Ctrl+V pastes whatever was
// copied last, wherever the selection is.
import { Json } from "./api";

export type ClipKind = "layers" | "el" | "sound" | "";
const LAST = "linnea.clip.last";
const EL = "linnea.clip.el";
const SOUND = "linnea.clip.sound";

const get = (k: string): any => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const put = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

export function clipKind(): ClipKind {
  try { return (localStorage.getItem(LAST) as ClipKind) || ""; } catch { return ""; }
}
export function setClipKind(k: ClipKind) {
  try { localStorage.setItem(LAST, k); } catch { /* private window */ }
}

// ---- elements of the film's code ----
export function copyEls(film: string, ids: string[], edits: Json) {
  put(EL, { film, ids, edits: Object.fromEntries(ids.map((id) => [id, edits[id] || {}])) });
  setClipKind("el");
}
export function clipEls(): { film: string; ids: string[]; edits: Json } | null {
  const c = get(EL);
  return c && Array.isArray(c.ids) && c.ids.length ? c : null;
}
/** The element an id stands for: a copy `card~2` is drawn by the code of `card`. */
export const baseOf = (id: string) => id.split("~")[0];

/** Copies of the copied elements, `dx` / `dy` from where they are: each a new `base~n` with the copied edits. */
export function pasteEls(edits: Json, got: { ids: string[]; edits: Json }, dx = 24, dy = 24): { edits: Json; ids: string[] } {
  const next: Json = { ...edits };
  const made: string[] = [];
  for (const id of got.ids) {
    const base = baseOf(id);
    const be = { ...(next[base] || {}) };
    const have: number[] = (be.clones || []).map(Number).filter((x: number) => isFinite(x));
    const n = (have.length ? Math.max(...have) : 0) + 1;
    be.clones = [...have, n];
    next[base] = be;
    const src = { ...(got.edits[id] || {}) };
    delete src.clones; delete src.deleted; delete src.hidden;
    next[`${base}~${n}`] = { ...src, dx: Math.round((src.dx || 0) + dx), dy: Math.round((src.dy || 0) + dy) };
    made.push(`${base}~${n}`);
  }
  return { edits: next, ids: made };
}
/** A copy taken away for good: out of its element's list of copies, its edits gone. */
export function removeClone(edits: Json, id: string): Json {
  const base = baseOf(id), n = Number(id.split("~")[1]);
  const next: Json = { ...edits };
  if (next[base]?.clones) next[base] = { ...next[base], clones: next[base].clones.filter((x: number) => Number(x) !== n) };
  delete next[id];
  return next;
}

// ---- sound clips ----
export function copySounds(clips: Json[]) {
  put(SOUND, clips.map((c) => { const x = { ...c }; delete x.link; return x; }));
  setClipKind("sound");
}
export function pasteSounds(at: number): Json[] {
  const got: Json[] = get(SOUND) || [];
  if (!got.length) return [];
  const t0 = Math.min(...got.map((c) => c.at || 0));
  return got.map((c, i) => ({ ...c, id: "s" + Date.now().toString(36) + i, at: Math.round((at + (c.at || 0) - t0) * 100) / 100 }));
}
