// the film's own elements on the timeline, one lane each, in groups
// that fold (after AniCraft's timeline: a row per layer with its keys, src/timeline.rs). Before, every element the
// film's code draws shared one stacked lane with no names. Groups come from what the film already declares:
// its scenes (VH_SCENES). An element goes to the scene where it starts; one that runs through three scenes or more
// (logo, progress line) goes to "All through the film". Inside each scene the blocks come first and the texts sit in
// a group of their own, closed until opened (a film's caption words alone can be dozens).
// Keys (tweaks.json edits[id].keys, in film seconds) are the diamonds on the bar: drag one to retime it.
import { tx } from "./i18n";
import type { Json } from "./api";
import type { Lane, Mark } from "./Tracks";
import type { Reg } from "./Elements";

const r2 = (x: number) => Math.round(x * 100) / 100;
type Scene = { name?: string; t0: number; t1: number };

/** A text group is closed until the person opens it. */
export const closedDefault = (g: string) => g.startsWith("ws:") && g.endsWith(":t");

export function groupOf(r: { t0: number; t1: number; kind: string }, scenes: Scene[]): { key: string; label: string; order: number } {
  const sc = scenes.map((s, i) => ({ ...s, i })).filter((s) => s.t1 > s.t0);
  if (!sc.length) return r.kind === "group" ? { key: "ws:all", label: tx("Blocks"), order: 0 } : { key: "ws:all:t", label: tx("Texts"), order: 1 };
  const em = sc.find((s) => r.t0 >= s.t0 - 0.05 && r.t0 < s.t1 - 0.05) || sc[sc.length - 1];
  const covered = sc.filter((s) => r.t0 < s.t1 - 0.05 && r.t1 > s.t0 + 0.05).length;
  // a scene block runs a little into the next one (the crossfade): only three scenes or more count as "all through"
  if (r.kind === "group" && covered > 2) return { key: "ws:todo", label: tx("All through the film"), order: -1 };
  // scene names often carry their number already ("1. Opening"); the group head is narrow, so the text group says only "1 · texts"
  const name = /^\s*\d/.test(em.name || "") ? (em.name as string) : `${em.i + 1}. ${em.name || tx("Scene")}`;
  return r.kind === "group" ? { key: `ws:c${em.i}`, label: name, order: em.i * 2 } : { key: `ws:c${em.i}:t`, label: tx("{0} · texts", String(em.i + 1)), order: em.i * 2 + 1 };
}

export function lanesOfElements(o: {
  reg: Reg[]; edits: Json; scenes: Scene[]; dur: number; selEl: string;
  set: (id: string, p: Json) => void; select: (id: string) => void; remove: (id: string) => void;
  menu: (id: string, x: number, y: number) => void; seek: (t: number) => void;
}): Lane[] {
  const live = o.reg.filter((r) => !o.edits[r.id]?.deleted);
  const lines = live.map((r) => {
    const e = o.edits[r.id] || {};
    const s = e.t0 ?? r.t0, f = e.t1 ?? r.t1;
    const g = groupOf({ t0: s, t1: f, kind: r.kind }, o.scenes);
    const keys: Json[] = (e.keys || []).slice().sort((a: Json, b: Json) => a.t - b.t);
    const marks: Mark[] = keys.map((k) => ({ t: k.t, kind: "key" as const, label: tx("Keyframe") }));
    const name = e.text ?? r.label;
    const lane: Lane = {
      key: `e:${r.id}`, group: g.key, groupLabel: g.label, label: (e.hidden ? tx("(hidden) ") : "") + name,
      color: r.kind === "group" ? "var(--ws-span, #22c7a9)" : "var(--ws-motion, #4cb8f5)",
      sel: o.selEl ? `e:${o.selEl}` : "", ownKeys: false,
      items: [{ id: `e:${r.id}`, s, e: f, label: name, dim: !!e.hidden, marks, tween: keys.length > 1 } as Json],
      onSelect: () => o.select(r.id),
      // moving the bar takes its keys along; trimming an edge keeps them where they are
      onChange: (_id, ns, ne) => {
        const d = Math.abs(f - s - (ne - ns)) < 1e-3 ? ns - s : 0;
        o.set(r.id, { t0: ns, t1: ne, ...(d && keys.length ? { keys: keys.map((k) => ({ ...k, t: r2(k.t + d) })) } : {}) });
      },
      onDelete: () => o.remove(r.id),
      onMark: (_id, from, to) => o.set(r.id, { keys: keys.map((k) => (Math.abs(k.t - from) < 0.011 ? { ...k, t: r2(to) } : k)).sort((a: Json, b: Json) => a.t - b.t) }),
      onSeek: o.seek,
      onMenu: (_id, x, y) => o.menu(r.id, x, y),
    } as Lane;
    // the values that move, each with its key times, for the rows that open under the element
    (lane as Json).props = ([["dx", "X"], ["dy", "Y"], ["scale", tx("Scale")], ["rot", tx("Angle")], ["opacity", tx("Opacity")]] as const)
      .map(([k, l]) => { const ks = keys.filter((x) => x[k] !== undefined); const vs = new Set(ks.map((x) => x[k])); return { label: l, ts: ks.map((x) => x.t), modify: vs.size > 1 || ks.length === 1 }; })
      .filter((q) => q.ts.length && q.modify).map(({ label, ts }) => ({ label, ts }));
    (lane as Json).eye = { hidden: !!e.hidden, flip: () => o.set(r.id, { hidden: !e.hidden || undefined }) };
    return { lane, order: g.order, t0: s };
  });
  return lines.sort((a, b) => a.order - b.order || a.t0 - b.t0).map((x) => x.lane);
}

/** Show / hide / delete everything in one group (the buttons on a group's header). */
export function actionsOfGroups(lanes: Lane[], edits: Json, update: (next: Json) => void, erase: (ids: string[], hidden: boolean) => void): Json {
  const store: Record<string, string[]> = {};
  for (const ln of lanes) { const g = (ln as Json).group; if (g?.startsWith("ws:")) (store[g] ||= []).push(ln.key.slice(2)); }
  return Object.fromEntries(Object.entries(store).map(([g, ids]) => {
    const hidden = ids.every((x) => edits[x]?.hidden);
    return [g, { hidden, eye: () => update({ ...edits, ...Object.fromEntries(ids.map((x) => [x, { ...(edits[x] || {}), hidden: !hidden || undefined }])) }), trash: () => erase(ids, hidden) }];
  }));
}
