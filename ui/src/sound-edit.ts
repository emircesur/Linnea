// editing the sound clips as FilmCraft does (H ripple delete, I track select forward, J speed
// and duration in a field;). Pure functions over the clips list of tweaks.json sound.clips:
// the mix (studio.rs) already plays `at`, `len` and `speed`; nothing new in the engine.
type Json = Record<string, any>;
const r2 = (x: number) => Math.round(x * 100) / 100;
export const durOf = (c: Json) => Math.max(0.3, c.dur || (c.len ? c.len / (c.speed || 1) : 1));
const move = (c: Json, d: number) => (c.link ? c : { ...c, at: r2(Math.max(0, (c.at || 0) + d)) });

/** Delete one clip and pull every clip that starts after it back by its length (no hole left). */
export function eraseClosing(clips: Json[], k: number): Json[] {
  const c = clips[k]; if (!c) return clips;
  const end = (c.at || 0) + durOf(c), d = durOf(c);
  return clips.filter((_, i) => i !== k).map((x) => ((x.at || 0) >= end - 0.01 ? move(x, -d) : x));
}
/** A clip moved from its old place to `at`: the clips that came after it move by the same amount. */
export function pushAfter(clips: Json[], k: number, at: number): Json[] {
  const c = clips[k]; if (!c) return clips;
  const d = at - (c.at || 0), end = (c.at || 0) + durOf(c);
  return clips.map((x, i) => (i === k ? { ...x, at: r2(at) } : (x.at || 0) >= end - 0.01 ? move(x, d) : x));
}
/** Every clip that starts at or after t moves by d seconds (FilmCraft's "select forward" and drag). */
export function fromHereOn(clips: Json[], t: number, d: number): { clips: Json[]; n: number } {
  let n = 0;
  const out = clips.map((x) => { if (x.link || (x.at || 0) < t - 0.005) return x; n++; return move(x, d); });
  return { clips: out, n };
}
/** The clip at a new speed (0.25..4); its length on the timeline follows. */
export function withSpeed(c: Json, sp: number): Json {
  const v = Math.max(0.25, Math.min(4, sp));
  const len = c.len ?? (c.dur ? c.dur * (c.speed || 1) : undefined);
  return { ...c, speed: Math.abs(v - 1) < 1e-3 ? undefined : Math.round(v * 1000) / 1000, ...(len !== undefined ? { len: r2(len), dur: r2(len / v) } : {}) };
}
export const loadPush = () => { try { return localStorage.getItem("ws.push") === "1"; } catch { return false; } };
export const putPush = (v: boolean) => { try { localStorage.setItem("ws.push", v ? "1" : "0"); } catch { /* private window */ } };

/** a music clip made exactly as long as the film, cut on its own beats.
 *  beats: the beats of the sound file (seconds of the file). A longer music ends on the last beat before the film's
 *  end and fades out; a shorter one plays to the end of its last whole bar of 4 and then repeats the part between two
 *  bar lines (from the 2nd bar, skipping the intro) as many times as it takes, the last copy cut on a beat. */
export function fitToBeats(c: Json, beats: number[], DUR: number): { clips: Json[]; times: number; error?: string } | null {
  if ((c.speed || 1) !== 1) return { clips: [c], times: 0, error: "speed" };
  const at = c.at || 0, from = c.from || 0, len = from + (c.len ?? c.dur ?? 0);
  const need = DUR - at;
  const B = beats.filter((b) => b >= from - 1e-3 && b <= len + 1e-3);
  if (need <= 0.5 || B.length < 9) return { clips: [c], times: 0, error: "beats" };
  const fade = (l: number) => r2(Math.min(1.5, l / 4));
  const antesDe = (lim: number, list: number[]) => { let b = list[0]; for (const x of list) if (x <= lim + 1e-3) b = x; return b; };
  if (len - from >= need) {
    const end = antesDe(from + need, B), l = r2(end - from);
    return { clips: [{ ...c, len: l, fadeOut: fade(l) }], times: 0 };
  }
  // the repeated part: from the first bar line after the first beat to the last whole bar
  const i0 = Math.min(4, B.length - 5), nb = Math.floor((B.length - 1 - i0) / 4) * 4;
  if (nb < 4) return { clips: [c], times: 0, error: "beats" };
  const ls = B[i0], le = B[i0 + nb], L = le - ls, step = L / nb;
  const out: Json[] = [{ ...c, len: r2(le - from), fadeOut: undefined }];
  let pos = at + (le - from), n = 0;
  const base = String(c.id || "m");
  while (pos < DUR - 0.05 && n < 200) {
    n++;
    const remaining = DUR - pos;
    const l = remaining >= L ? L : Math.max(step, Math.floor(remaining / step) * step);
    const last = remaining < L + 1e-3;
    out.push({ ...c, id: `${base}-r${n}`, name: `${c.name || ""} (${n + 1})`.trim(), at: r2(pos), from: r2(ls), len: r2(l), fadeIn: undefined, vol: undefined, fadeOut: last ? fade(l) : undefined });
    pos += l;
    if (last) break;
  }
  return { clips: out, times: n };
}
