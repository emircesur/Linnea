// editing the sound clips as FilmCraft does (H ripple delete, I track select forward, J speed
// and duration in a field;). Pure functions over the clips list of tweaks.json sound.clips:
// the mix (studio.rs) already plays `at`, `len` and `speed`; nothing new in the engine.
type Json = Record<string, any>;
const r2 = (x: number) => Math.round(x * 100) / 100;
export const durDe = (c: Json) => Math.max(0.3, c.dur || (c.len ? c.len / (c.speed || 1) : 1));
const mexe = (c: Json, d: number) => (c.link ? c : { ...c, at: r2(Math.max(0, (c.at || 0) + d)) });

/** Delete one clip and pull every clip that starts after it back by its length (no hole left). */
export function apagaFechando(clips: Json[], k: number): Json[] {
  const c = clips[k]; if (!c) return clips;
  const fim = (c.at || 0) + durDe(c), d = durDe(c);
  return clips.filter((_, i) => i !== k).map((x) => ((x.at || 0) >= fim - 0.01 ? mexe(x, -d) : x));
}
/** A clip moved from its old place to `at`: the clips that came after it move by the same amount. */
export function empurraDepois(clips: Json[], k: number, at: number): Json[] {
  const c = clips[k]; if (!c) return clips;
  const d = at - (c.at || 0), fim = (c.at || 0) + durDe(c);
  return clips.map((x, i) => (i === k ? { ...x, at: r2(at) } : (x.at || 0) >= fim - 0.01 ? mexe(x, d) : x));
}
/** Every clip that starts at or after t moves by d seconds (FilmCraft's "select forward" and drag). */
export function daquiPraFrente(clips: Json[], t: number, d: number): { clips: Json[]; n: number } {
  let n = 0;
  const out = clips.map((x) => { if (x.link || (x.at || 0) < t - 0.005) return x; n++; return mexe(x, d); });
  return { clips: out, n };
}
/** The clip at a new speed (0.25..4); its length on the timeline follows. */
export function comVelocidade(c: Json, sp: number): Json {
  const v = Math.max(0.25, Math.min(4, sp));
  const len = c.len ?? (c.dur ? c.dur * (c.speed || 1) : undefined);
  return { ...c, speed: Math.abs(v - 1) < 1e-3 ? undefined : Math.round(v * 1000) / 1000, ...(len !== undefined ? { len: r2(len), dur: r2(len / v) } : {}) };
}
export const lerEmpurra = () => { try { return localStorage.getItem("ws.empurra") === "1"; } catch { return false; } };
export const porEmpurra = (v: boolean) => { try { localStorage.setItem("ws.empurra", v ? "1" : "0"); } catch { /* private window */ } };

/** a music clip made exactly as long as the film, cut on its own beats.
 *  beats: the beats of the sound file (seconds of the file). A longer music ends on the last beat before the film's
 *  end and fades out; a shorter one plays to the end of its last whole bar of 4 and then repeats the part between two
 *  bar lines (from the 2nd bar, skipping the intro) as many times as it takes, the last copy cut on a beat. */
export function ajustaNasBatidas(c: Json, beats: number[], DUR: number): { clips: Json[]; vezes: number; erro?: string } | null {
  if ((c.speed || 1) !== 1) return { clips: [c], vezes: 0, erro: "speed" };
  const at = c.at || 0, from = c.from || 0, len = from + (c.len ?? c.dur ?? 0);
  const need = DUR - at;
  const B = beats.filter((b) => b >= from - 1e-3 && b <= len + 1e-3);
  if (need <= 0.5 || B.length < 9) return { clips: [c], vezes: 0, erro: "beats" };
  const fade = (l: number) => r2(Math.min(1.5, l / 4));
  const antesDe = (lim: number, lista: number[]) => { let b = lista[0]; for (const x of lista) if (x <= lim + 1e-3) b = x; return b; };
  if (len - from >= need) {
    const fim = antesDe(from + need, B), l = r2(fim - from);
    return { clips: [{ ...c, len: l, fadeOut: fade(l) }], vezes: 0 };
  }
  // the repeated part: from the first bar line after the first beat to the last whole bar
  const i0 = Math.min(4, B.length - 5), nb = Math.floor((B.length - 1 - i0) / 4) * 4;
  if (nb < 4) return { clips: [c], vezes: 0, erro: "beats" };
  const ls = B[i0], le = B[i0 + nb], L = le - ls, passo = L / nb;
  const out: Json[] = [{ ...c, len: r2(le - from), fadeOut: undefined }];
  let pos = at + (le - from), n = 0;
  const base = String(c.id || "m");
  while (pos < DUR - 0.05 && n < 200) {
    n++;
    const resta = DUR - pos;
    const l = resta >= L ? L : Math.max(passo, Math.floor(resta / passo) * passo);
    const ult = resta < L + 1e-3;
    out.push({ ...c, id: `${base}-r${n}`, name: `${c.name || ""} (${n + 1})`.trim(), at: r2(pos), from: r2(ls), len: r2(l), fadeIn: undefined, vol: undefined, fadeOut: ult ? fade(l) : undefined });
    pos += l;
    if (ult) break;
  }
  return { clips: out, vezes: n };
}
