// sound on the timeline (AniCraft: waveform in the sound layer, volume envelope, audio scrubbing).
// - SoundInBar: drawn inside a sound clip's bar: the waveform of its file (as trimmed and sped up) and its volume line.
//   Selected, the line can be edited: the two squares at the top corners are the fades (drag sideways), the dots are
//   volume keys (drag; Shift locks the direction; double-click a dot removes it), double-click the bar to add a key.
//   Saved on the clip as vol: [{t: seconds from the clip start, db}], fadeIn, fadeOut (seconds): the mix (studio.rs
//   clip_envelope) plays them, so the preview and the render hear the same thing.
// - useListenDragging: a short piece of the film's sound each time the playhead is dragged or clicked.
// - lowerUnderVoices: keys that lower a clip (the music) under the other clips (the voice), to adjust by hand.
import { tx, DEC } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { fileUrl, Json } from "./api";

export type VolKey = { t: number; db: number };
// the shape of each fade (SoundCraft's five fade curves), as the mix plays it (studio.rs
// fade_curve: ffmpeg afade's tri, qsin, hsin, exp, log). x goes 0..1 through the fade; the gain comes back 0..1.
export const CURVES: [string, string, string][] = [
  ["linear", "Straight", "The volume changes evenly"],
  ["power", "Equal power", "Rises fast and settles: the usual for music and voice; two crossing fades keep the loudness"],
  ["s", "S curve", "Soft at both ends, quicker in the middle"],
  ["exp", "Exponential", "Slow at the start, fast at the end"],
  ["log", "Logarithmic", "Fast at the start, slow at the end"],
];
export function curveGain(c: string | undefined, x: number): number {
  x = Math.max(0, Math.min(1, x));
  switch (c) {
    case "power": return Math.sin((x * Math.PI) / 2);
    case "s": return (1 - Math.cos(x * Math.PI)) / 2;
    case "exp": return Math.exp(-11.512925464970227 * (1 - x));
    case "log": return x <= 0 ? 0 : Math.max(0, Math.min(1, 1 + 0.2 * Math.log10(x)));
    default: return x;
  }
}
const DB_MIN = -40, DB_MAX = 6;
export const PEAKS_PER_S = 200;

// ---- waveform peaks of a file, decoded once per file ----
const peaksCache = new Map<string, Promise<Float32Array | null>>();
let ctxSound: AudioContext | null = null;
const ctx = () => (ctxSound ||= new AudioContext());
export function peaksOf(path: string): Promise<Float32Array | null> {
  let p = peaksCache.get(path);
  if (!p) {
    p = fetch(fileUrl(path)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => ctx().decodeAudioData(b)).then((buf) => {
      const n = Math.max(1, Math.ceil(buf.duration * PEAKS_PER_S));
      const out = new Float32Array(n);
      const step = buf.sampleRate / PEAKS_PER_S;
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < n; i++) {
          let m = out[i];
          const a = Math.floor(i * step), e = Math.min(d.length, Math.floor((i + 1) * step));
          for (let k = a; k < e; k += 4) { const v = Math.abs(d[k]); if (v > m) m = v; }
          out[i] = m;
        }
      }
      return out;
    }).catch(() => null);
    peaksCache.set(path, p);
  }
  return p;
}

/** The volume line's value (dB) at second t of the clip: straight between keys, flat outside them. */
export function volEm(keys: VolKey[] | undefined, t: number): number {
  const ks = [...(keys || [])].sort((a, b) => a.t - b.t);
  if (!ks.length) return 0;
  if (t <= ks[0].t) return ks[0].db;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (t < b.t) return b.t - a.t < 1e-4 ? b.db : a.db + ((b.db - a.db) * (t - a.t)) / (b.t - a.t);
  }
  return ks[ks.length - 1].db;
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r1 = (x: number) => Math.round(x * 10) / 10;

export function SoundInBar({ clip, dur, w, h, sx, on, change }: { clip: Json; dur: number; w: number; h: number; sx: number; on: boolean; change: (p: Json) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [draft, setDraft] = useState<{ vol: VolKey[]; fadeIn: number; fadeOut: number } | null>(null);
  useEffect(() => {
    let live = true;
    if (clip.path) peaksOf(clip.path).then((p) => live && setPeaks(p));
    return () => { live = false; };
  }, [clip.path]);
  const vol: VolKey[] = draft?.vol ?? (clip.vol || []);
  const fi = draft?.fadeIn ?? (clip.fadeIn || 0);
  const fo = draft?.fadeOut ?? (clip.fadeOut || 0);
  const H = h, top = 3, bot = H - 3;
  const yDb = (db: number) => top + ((DB_MAX - Math.max(DB_MIN, Math.min(DB_MAX, db))) / (DB_MAX - DB_MIN)) * (bot - top);
  const dbY = (y: number) => DB_MAX - ((y - top) / (bot - top)) * (DB_MAX - DB_MIN);
  // what the mix hears at second t of the clip, as 0..1 of the drawn height (key line x fades)
  const factor = (t: number) => {
    let g = Math.pow(10, volEm(vol, t) / 20);
    if (fi > 0 && t < fi) g *= curveGain(clip.fadeInCurve, t / fi);
    if (fo > 0 && t > dur - fo) g *= curveGain(clip.fadeOutCurve, (dur - t) / fo);
    return Math.min(1.6, g);
  };
  // the waveform, scaled by the volume line so a lowered stretch looks lower
  const cw = Math.min(4000, Math.max(1, Math.round(w)));
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    c.width = cw; c.height = Math.max(1, Math.round(H));
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, c.width, c.height);
    if (!peaks) return;
    const from = clip.from || 0, sp = clip.speed || 1;
    const mid = c.height / 2;
    g.fillStyle = "rgba(127,167,217,.55)";
    for (let x = 0; x < cw; x++) {
      const t0 = (x / cw) * dur, t1 = ((x + 1) / cw) * dur;
      const a = Math.floor((from + t0 * sp) * PEAKS_PER_S), b = Math.max(a + 1, Math.ceil((from + t1 * sp) * PEAKS_PER_S));
      let m = 0;
      for (let i = a; i < b && i < peaks.length; i++) if (peaks[i] > m) m = peaks[i];
      const v = Math.min(1, m * factor((t0 + t1) / 2)) * (mid - 1);
      if (v > 0.3) g.fillRect(x, mid - v, 1, v * 2);
    }
    // eslint-disable-next-line
  }, [peaks, cw, H, dur, clip.from, clip.speed, JSON.stringify(vol), fi, fo]);
  // the volume line
  const pts: [number, number][] = [];
  const n = Math.max(2, Math.min(200, Math.round(w / 4)));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * dur;
    const lin = factor(t);
    pts.push([t * sx, yDb(lin > 1e-4 ? 20 * Math.log10(lin) : DB_MIN)]);
  }
  const save = (p: { vol: VolKey[]; fadeIn: number; fadeOut: number }) => {
    setDraft(null);
    change({ vol: p.vol.length ? p.vol.map((k) => ({ t: r2(k.t), db: r1(k.db) })).sort((a, b) => a.t - b.t) : undefined, fadeIn: p.fadeIn > 0.005 ? r2(p.fadeIn) : undefined, fadeOut: p.fadeOut > 0.005 ? r2(p.fadeOut) : undefined });
  };
  const dragFade = (e: React.PointerEvent, side: "in" | "out") => {
    e.stopPropagation(); e.preventDefault();
    const x0 = e.clientX, v0 = side === "in" ? fi : fo;
    let cur = { vol, fadeIn: fi, fadeOut: fo };
    const mv = (ev: PointerEvent) => {
      const d = (ev.clientX - x0) / sx;
      const v = Math.max(0, Math.min(dur - (side === "in" ? fo : fi), v0 + (side === "in" ? d : -d)));
      cur = { ...cur, [side === "in" ? "fadeIn" : "fadeOut"]: v };
      setDraft(cur);
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); save(cur); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const dragKeyframe = (e: React.PointerEvent, i: number) => {
    e.stopPropagation(); e.preventDefault();
    if (e.detail === 2) { save({ vol: vol.filter((_, j) => j !== i), fadeIn: fi, fadeOut: fo }); return; }
    const x0 = e.clientX, y0 = e.clientY, k0 = vol[i];
    const ord = [...vol].sort((a, b) => a.t - b.t);
    const oi = ord.indexOf(k0);
    const lo = oi > 0 ? ord[oi - 1].t + 0.01 : 0, hi = oi < ord.length - 1 ? ord[oi + 1].t - 0.01 : dur;
    let cur = { vol, fadeIn: fi, fadeOut: fo }, lock: "" | "x" | "y" = "";
    const mv = (ev: PointerEvent) => {
      let dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (ev.shiftKey) { if (!lock && Math.hypot(dx, dy) > 4) lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; if (lock === "x") dy = 0; if (lock === "y") dx = 0; } else lock = "";
      const k = { t: Math.max(lo, Math.min(hi, k0.t + dx / sx)), db: Math.max(DB_MIN, Math.min(DB_MAX, dbY(yDb(k0.db) + dy))) };
      cur = { ...cur, vol: vol.map((q, j) => (j === i ? k : q)) };
      setDraft(cur);
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); save(cur); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const addKeyframe = (e: React.MouseEvent) => {
    if (!on) return;
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = Math.max(0, Math.min(dur, (e.clientX - r.left) / sx));
    save({ vol: [...vol, { t, db: volEm(vol, t) }], fadeIn: fi, fadeOut: fo });
  };
  return (
    <div className="ws-sound" onDoubleClick={addKeyframe}>
      <canvas ref={cv} style={{ width: cw, height: H }} />
      <svg width={Math.max(1, w)} height={H}>
        <line x1={0} x2={w} y1={yDb(0)} y2={yDb(0)} className="ws-sound-0" />
        <polyline points={pts.map((p) => p.join(",")).join(" ")} className="ws-sound-l" />
      </svg>
      {on && <>
        <span className="ws-sound-f" style={{ left: fi * sx - 4 }} title={tx("Fade in: {0} s (drag)", fi.toFixed(2))} onPointerDown={(e) => dragFade(e, "in")} />
        <span className="ws-sound-f" style={{ left: w - fo * sx - 4 }} title={tx("Fade out: {0} s (drag)", fo.toFixed(2))} onPointerDown={(e) => dragFade(e, "out")} />
        {vol.map((k, i) => (
          <span key={i} className="ws-sound-k" style={{ left: k.t * sx - 4, top: yDb(k.db) - 4 }} title={tx("{0} dB at {1} s · drag to change, double-click to remove", r1(k.db), k.t.toFixed(2))} onPointerDown={(e) => dragKeyframe(e, i)} />
        ))}
      </>}
    </div>
  );
}

/** Keys that lower clip c by db under every other clip that plays at the same time (gaps under 0.6 s are bridged). */
export function lowerUnderVoices(c: Json, others: Json[], db = -12, ramp = 0.3, join = 0.6): VolKey[] {
  const pause = Math.max(join, 2 * ramp + 0.02);
  const len = Math.max(0.3, c.dur || 1);
  const segs = others.filter((o) => o !== c && !o.mute)
    .map((o) => [Math.max(0, o.at - c.at), Math.min(len, o.at + Math.max(0.3, o.dur || 1) - c.at)] as [number, number])
    .filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  const together: [number, number][] = [];
  for (const s of segs) { const u = together[together.length - 1]; if (u && s[0] - u[1] < pause) u[1] = Math.max(u[1], s[1]); else together.push([...s]); }
  const ks: VolKey[] = [];
  for (const [a, b] of together) {
    if (a - ramp > 0) ks.push({ t: r2(a - ramp), db: 0 });
    ks.push({ t: r2(a), db }, { t: r2(b), db });
    if (b + ramp < len) ks.push({ t: r2(b + ramp), db: 0 });
  }
  return ks;
}

/** A short piece (90 ms) of the sound at second t, at most every 45 ms, while the playhead is dragged. */
export function useListenDragging(url: string, enabled: boolean) {
  const buf = useRef<{ url: string; p: Promise<AudioBuffer | null> } | null>(null);
  const last = useRef(0);
  return (t: number) => {
    if (!enabled || !url) return;
    const now = performance.now();
    if (now - last.current < 45) return;
    last.current = now;
    if (!buf.current || buf.current.url !== url) buf.current = { url, p: fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx().decodeAudioData(b)).catch(() => null) };
    buf.current.p.then((b) => {
      if (!b || t < 0 || t >= b.duration) return;
      const c = ctx();
      if (c.state === "suspended") c.resume();
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = b;
      const d = 0.09, n = c.currentTime;
      g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(1, n + 0.008); g.gain.setValueAtTime(1, n + d - 0.015); g.gain.linearRampToValueAtTime(0, n + d);
      s.connect(g).connect(c.destination);
      s.start(n, t, d);
    });
  };
}

// ---------- the kind of each sound and the automatic lowering ----------
export type SoundKind = "voice" | "music" | "sfx" | "ambience";
export const KINDS: [SoundKind, string, string][] = [["voice", "Dialogue", "#5b9dff"], ["music", "Music", "#5fcf7a"], ["sfx", "Sound effect", "#f08c3a"], ["ambience", "Ambience", "#b07cf2"]];
/** The kind a clip has, or the one its name and file suggest (films made with the film template: f1.mp3… = the voice, track = the music). */
export function kindOf(c: Json): SoundKind | "" {
  if (c.kind) return c.kind;
  // the same guess as the program's (studio.rs): words in the file and clip names, in English and in Portuguese
  const n = `${c.name || ""} ${c.file || ""}`.toLowerCase();
  if (/(^|[\/ ])f\d+\.(mp3|wav)|voice|narra|dialog|speech|voz|fala|frase/.test(n)) return "voice";
  if (/music|song|soundtrack|m[uú]sica|trilha/.test(n)) return "music";
  if (/ambien|room|rain|chuva/.test(n)) return "ambience";
  if (/sfx|whoosh|pop|ding|click|impact|stamp|carimbo|batida|efeito/.test(n)) return "sfx";
  return "";
}
export type Duck = { on: boolean; kinds: SoundKind[]; db: number; fade: number; pause: number };
export const DUCK_DEFAULT: Duck = { on: true, kinds: ["voice"], db: -15, fade: 0.8, pause: 0.6 };
/** The clips with the automatic lowering on get their volume keys made again from the clips they lower under. */
export function redoDucking(clips: Json[]): Json[] {
  return clips.map((c) => {
    const a: Duck | undefined = c.duck;
    if (!a?.on) return c;
    const under = clips.filter((o) => o !== c && !o.mute && a.kinds.includes(kindOf(o) as SoundKind));
    const ks = lowerUnderVoices(c, under, a.db, a.fade, a.pause);
    return { ...c, vol: ks.length ? ks : undefined };
  });
}

export function SoundEssential({ clip, clips, change, sound }: { clip: Json; clips: Json[]; change: (p: Json) => void; sound?: Json }) {
  const kind = kindOf(clip);
  const a: Duck = { ...DUCK_DEFAULT, ...(clip.duck || {}), on: !!clip.duck?.on };
  const modify = (p: Partial<Duck>) => change({ duck: { ...a, ...p } });
  const nUnder = clips.filter((o) => o !== clip && !o.mute && a.kinds.includes(kindOf(o) as SoundKind)).length;
  return (
    <div className="ws-se">
      <div className="ws-se-t">{tx("Essential sound")} <span className="muted">· {clip.name || clip.file}</span></div>
      <div className="ws-se-kinds">
        {KINDS.map(([k, l, color]) => (
          <button key={k} className={kind === k ? "on" : ""} style={kind === k ? { borderColor: color, color: color } : undefined} title={clip.kind ? undefined : kind === k ? tx("Guessed from the name; click to confirm") : undefined}
            onClick={() => change({ kind: k, ...(k === "voice" ? { duck: undefined } : {}) })}>{tx(l)}{kind === k && !clip.kind ? " ?" : ""}</button>
        ))}
      </div>
      {kind && <VolumeDoClip clip={clip} sound={sound || {}} change={change} />}
      <FadesDoClip clip={clip} change={change} />
      {(kind === "music" || kind === "ambience" || kind === "sfx") && (
        <div className="ws-se-at">
          <label className="ws-se-l"><input type="checkbox" checked={a.on} onChange={(e) => modify({ on: e.target.checked })} /> <b>{tx("Lower it automatically")}</b></label>
          <div className="ws-se-kinds">
            <span className="muted">{tx("Under")}</span>
            {KINDS.filter(([k]) => k !== kind).map(([k, l]) => (
              <label key={k}><input type="checkbox" checked={a.kinds.includes(k)} onChange={(e) => modify({ kinds: e.target.checked ? [...a.kinds, k] : a.kinds.filter((x) => x !== k) })} /> {tx(l)}</label>
            ))}
          </div>
          <Slide rot={tx("Lower by")} v={a.db} min={-30} max={-3} step={1} fmt={(v) => `${v} dB`} modify={(v) => modify({ db: v })} />
          <Slide rot={tx("Fades")} v={a.fade} min={0.1} max={2} step={0.05} fmt={(v) => `${Math.round(v * 1000)} ms`} modify={(v) => modify({ fade: v })} />
          <Slide rot={tx("Pause that keeps it low")} v={a.pause} min={0} max={3} step={0.1} fmt={(v) => `${v.toFixed(1)} s`} modify={(v) => modify({ pause: v })} />
          <div className="sec" style={{ fontSize: 11.5 }}>{a.on ? tx("Remade by itself when the sounds move ({0} under it now). Dragging a volume key by hand turns it off.", nUnder) : tx("Off: the volume line stays as it is.")}</div>
        </div>
      )}
    </div>
  );
}
/** Fade in and out of the clip: length and curve (patch 22). */
function FadesDoClip({ clip, change }: { clip: Json; change: (p: Json) => void }) {
  const side = (k: "fadeIn" | "fadeOut", rot: string) => {
    const kc = k === "fadeIn" ? "fadeInCurve" : "fadeOutCurve";
    const v = clip[k] || 0, c = clip[kc] || "linear";
    return (
      <div className="ws-fd-l">
        <label>{rot}<input type="number" className="input num" min={0} step={0.1} value={v} onChange={(e) => { const n = Math.max(0, +e.target.value || 0); change({ [k]: n > 0.005 ? Math.round(n * 100) / 100 : undefined }); }} />s</label>
        <span className="ws-fd-cs">{CURVES.map(([id, name, hint]) => (
          <button key={id} className={c === id ? "on" : ""} title={`${tx(name)}: ${tx(hint)}`} onClick={() => change({ [kc]: id === "linear" ? undefined : id, ...(v ? {} : { [k]: 0.5 }) })}>
            <svg viewBox="0 0 20 14"><path d={Array.from({ length: 11 }, (_, i) => { const x = i / 10, g = curveGain(id, k === "fadeIn" ? x : 1 - x); return `${i ? "L" : "M"}${(x * 18 + 1).toFixed(1)},${(13 - g * 12).toFixed(1)}`; }).join(" ")} /></svg>
          </button>
        ))}</span>
      </div>
    );
  };
  return (
    <div className="ws-fd">
      <div className="muted" style={{ fontSize: 11.5 }}>{tx("Fade in and out (length and curve)")}</div>
      {side("fadeIn", tx("In"))}
      {side("fadeOut", tx("Out"))}
    </div>
  );
}
function Slide({ rot, v, min, max, step, fmt, modify }: { rot: string; v: number; min: number; max: number; step: number; fmt: (v: number) => string; modify: (v: number) => void }) {
  const [x, setX] = useState<number | null>(null);
  return (
    <label className="ws-se-r">
      <span>{rot}</span>
      <input type="range" min={min} max={max} step={step} value={x ?? v} onChange={(e) => setX(+e.target.value)} onPointerUp={() => { if (x !== null) { modify(x); setX(null); } }} onKeyUp={() => { if (x !== null) { modify(x); setX(null); } }} />
      <span className="num">{fmt(x ?? v)}</span>
    </label>
  );
}

// ---- track mixer (FilmCraft's Audio track mixer; SoundCraft's Mix window) ----
// One strip per kind of sound (Dialogue, Music, Effects, Ambience) and the master: a vertical fader (dB), mute (M),
// solo (S) and a meter. Kept in tweaks sound.groups = {voice: {db, mute, solo}, ...} and sound.master (dB); the mix
// (studio.rs group_level) applies them, so the preview and the render hear the same. The meter is worked out here from
// the waveform peaks of the clips playing at the playhead (gain, volume line and fader included).
export type Group = { db?: number; mute?: boolean; solo?: boolean; pan?: number };
const lin = (db: number) => Math.pow(10, db / 20);
const dbDe = (a: number) => (a > 1e-5 ? 20 * Math.log10(a) : -99);
function peakInClip(c: Json, peaks: Float32Array | null, t: number): number {
  if (!peaks || c.mute) return 0;
  const local = t - (c.at || 0);
  const dur = c.dur || peaks.length / PEAKS_PER_S;
  if (local < 0 || local > dur) return 0;
  const sp = c.speed || 1;
  const i0 = Math.floor(((c.from || 0) + local * sp) * PEAKS_PER_S);
  let m = 0;
  for (let i = i0; i < Math.min(peaks.length, i0 + 10); i++) m = Math.max(m, peaks[i]);
  let g = (c.gain || 0) + (c.vol?.length ? volEm(c.vol, local) : 0);
  if (c.fadeIn && local < c.fadeIn) m *= local / c.fadeIn;
  if (c.fadeOut && dur - local < c.fadeOut) m *= Math.max(0, dur - local) / c.fadeOut;
  return m * lin(g);
}
/** recorded fader moves ([t of the film, dB relative]) put over a volume line (keys in the line's own time, offset `o`) */
export function recordOver(keys: VolKey[] | undefined, pts: [number, number][], o: number, len: number): VolKey[] | null {
  const ps = pts.map(([t, d]) => [t - o, d] as [number, number]).filter(([t]) => t >= -0.05 && t <= len + 0.05);
  if (ps.length < 2) return null;
  const a = ps[0][0], b = ps[ps.length - 1][0];
  const stale = keys || [];
  const outside = stale.filter((k) => k.t < a - 0.01 || k.t > b + 0.01);
  // fewer keys: one when the value moved 0.5 dB or more, or every second, and the last one
  const added: VolKey[] = [];
  let u: [number, number] | null = null;
  ps.forEach((p, i) => { if (!u || Math.abs(p[1] - u[1]) >= 0.5 || p[0] - u[0] >= 1 || i === ps.length - 1) { added.push({ t: r2(Math.max(0, p[0])), db: r1(Math.max(DB_MIN, Math.min(DB_MAX, volEm(stale, p[0]) + p[1]))) }); u = p; } });
  // the line before and after the pass stays as it was
  const border = [{ t: r2(Math.max(0, a - 0.02)), db: r1(volEm(stale, a)) }, { t: r2(b + 0.02), db: r1(volEm(stale, b)) }];
  return [...outside, ...border, ...added].sort((x, y) => x.t - y.t);
}

export function Mixer({ clips, sound, t, set, match, dur, seek, playing, modifyClips }: { clips: Json[]; sound: Json; t: number; set: (patch: Json) => void; match?: () => void; dur?: number; seek?: (t: number) => void; playing?: boolean; modifyClips?: (c: Json[]) => void }) {
  const [armed, setArmed] = useState<Record<string, boolean>>({});
  const recOf = (k: string): Rec => ({
    armed: !!armed[k], arm: () => setArmed((o) => ({ ...o, [k]: !o[k] })), t, playing: !!playing,
    recorded: (pts) => {
      if (k === "master") { const n = recordOver(sound.masterVol, pts, 0, dur || 1e9); if (n) set({ masterVol: n }); return; }
      if (!modifyClips) return;
      let m = 0;
      const added = clips.map((c) => { if (kindOf(c) !== k) return c; const n = recordOver(c.vol, pts, c.at || 0, Math.max(0.3, c.dur || 1)); if (!n) return c; m++; return { ...c, vol: n, duck: c.duck ? { ...c.duck, on: false } : c.duck }; });
      if (m) modifyClips(added);
    },
  });
  const [peaks, setPeaks] = useState<Record<string, Float32Array | null>>({});
  useEffect(() => {
    let live = true;
    for (const c of clips) if (c.path && !(c.path in peaks)) peaksOf(c.path).then((p) => live && setPeaks((o) => ({ ...o, [c.path]: p })));
    return () => { live = false; };
    // eslint-disable-next-line
  }, [clips]);
  const gs: Record<string, Group> = sound.groups || {};
  const anySolo = Object.values(gs).some((g) => g?.solo);
  const hear = (k: string) => !gs[k]?.mute && (!anySolo || !!gs[k]?.solo);
  const presentKinds = KINDS.filter(([k]) => clips.some((c) => kindOf(c) === k));
  const withoutKind = clips.filter((c) => !kindOf(c)).length;
  const level: Record<string, number> = {};
  let master = 0;
  for (const c of clips) {
    const k = kindOf(c);
    const a = peakInClip(c, peaks[c.path] ?? null, t);
    if (k) level[k] = (level[k] || 0) + a;
    if (!k || hear(k)) master += a * (k ? lin(gs[k]?.db || 0) : 1);
  }
  const modify = (k: string, p: Group) => set({ groups: { [k]: { ...(gs[k] || {}), ...p } } });
  return (
    <div className="ws-se ws-mix">
      <div className="ws-se-t">{tx("Track mixer")}</div>
      {!clips.length ? <span className="muted" style={{ fontSize: 12 }}>{tx("No sound clips in this film")}</span> : (
        <div className="ws-mix-strips">
          {presentKinds.map(([k, l, color]) => (
            <Strip key={k} name={tx(l)} color={color} db={gs[k]?.db || 0} level={hear(k) ? level[k] * lin(gs[k]?.db || 0) : 0} mute={!!gs[k]?.mute} solo={!!gs[k]?.solo}
              setDb={(v) => modify(k, { db: v })} setMute={(v) => modify(k, { mute: v })} setSolo={(v) => modify(k, { solo: v })}
              pan={gs[k]?.pan || 0} setPan={(v) => modify(k, { pan: Math.abs(v) < 0.01 ? 0 : v })} rec={recOf(k)} />
          ))}
          <Strip name={tx("Master")} color="var(--text)" db={sound.master || 0} level={master * lin((sound.master || 0) + volEm(sound.masterVol, t))} setDb={(v) => set({ master: v })} rec={recOf("master")} />
        </div>
      )}
      {dur && seek ? <LineMaster keys={sound.masterVol || []} dur={dur} t={t} seek={seek} set={(k) => set({ masterVol: k })} /> : null}
      {presentKinds.length > 0 && (
        <div className="ws-mix-targets">
          <span className="muted">{tx("Targets (LUFS)")}</span>
          {presentKinds.map(([k, l]) => (
            <label key={k}>{tx(l)} <input type="number" className="num" step={1} min={-40} max={-6} defaultValue={targetOf(sound, k)} key={targetOf(sound, k)}
              onBlur={(e) => { const v = +e.target.value; if (isFinite(v) && v !== targetOf(sound, k)) set({ targets: { [k]: Math.max(-40, Math.min(-6, v)) } }); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
          ))}
          {match && <button className="btn sm" title={tx("Sets each sound's gain so it reaches the target of its kind")} onClick={match}>{tx("Match all")}</button>}
        </div>
      )}
      {withoutKind > 0 && <div className="sec" style={{ fontSize: 11.5 }}>{tx("{0} sounds without a kind follow only the master: choose their kind in Essential sound.", withoutKind)}</div>}
    </div>
  );
}
type Rec = { armed: boolean; arm: () => void; t: number; playing: boolean; recorded: (pts: [number, number][]) => void };
function Strip({ name, color, db, level, mute, solo, setDb, setMute, setSolo, pan, setPan, rec }: { name: string; color: string; db: number; level: number; mute?: boolean; solo?: boolean; setDb: (v: number) => void; setMute?: (v: boolean) => void; setSolo?: (v: boolean) => void; pan?: number; setPan?: (v: number) => void; rec?: Rec }) {
  const [x, setX] = useState<number | null>(null);
  // with R armed and the film playing, moving the fader records: each change becomes volume keys
  // (relative to where the fader was), and the fader goes back where it was when let go (touch mode)
  const recorder = useRef<{ base: number; pts: [number, number][] } | null>(null);
  useEffect(() => { const g = recorder.current; if (g && x !== null && rec) { const u = g.pts[g.pts.length - 1]; if (!u || rec.t - u[0] > 0.04) g.pts.push([rec.t, x - g.base]); } }, [rec?.t, x]);
  const peak = useRef({ v: -99, until: 0 });
  const d = dbDe(level);
  const now = performance.now();
  if (d >= peak.current.v || now > peak.current.until) peak.current = { v: d, until: now + 1500 };
  const pos = (v: number) => Math.max(0, Math.min(100, ((v + 60) / 66) * 100));
  const dismiss = () => {
    const g = recorder.current;
    if (g) { recorder.current = null; setX(null); if (g.pts.length > 1) rec!.recorded(g.pts); return; }
    if (x !== null) { setDb(x); setX(null); }
  };
  const v = x ?? db;
  return (
    <div className={`ws-strip${mute ? " off" : ""}`}>
      <div className="ws-strip-bt">
        {setSolo && <button className={solo ? "on s" : ""} title={tx("Solo: hear only this kind")} onClick={() => setSolo(!solo)}>S</button>}
        {setMute && <button className={mute ? "on m" : ""} title={tx("Mute this kind")} onClick={() => setMute(!mute)}>M</button>}
        {rec && <button className={rec.armed ? "on r" : ""} title={tx("Record the fader: with this on, move the fader while the film plays and each move becomes volume keys")} onClick={rec.arm}>R</button>}
      </div>
      <div className="ws-strip-middle">
        <input type="range" className="ws-strip-f" min={-40} max={12} step={0.5} value={v} title={tx("Double-click: back to 0 dB")}
          onPointerDown={() => { if (rec?.armed && rec.playing) recorder.current = { base: db, pts: [[rec.t, 0]] }; }}
          onChange={(e) => setX(+e.target.value)} onPointerUp={dismiss} onKeyUp={dismiss} onBlur={dismiss} onDoubleClick={() => { setX(null); setDb(0); }} />
        <div className="ws-strip-m" title={d > -99 ? `${d.toFixed(1)} dB` : "-∞"}>
          <div className="ws-strip-n" style={{ height: `${pos(d)}%` }} />
          {peak.current.v > -99 && <div className="ws-strip-p" style={{ bottom: `${pos(peak.current.v)}%` }} />}
        </div>
      </div>
      <span className="num ws-strip-v">{v > 0 ? "+" : ""}{v.toFixed(1)}</span>
      {setPan && <input type="range" className="ws-strip-pan" min={-1} max={1} step={0.05} value={pan || 0} title={tx("Left and right: {0} (double-click: centre)", !pan ? tx("centre") : pan < 0 ? tx("{0}% left", Math.round(-pan * 100)) : tx("{0}% right", Math.round(pan * 100)))}
        onChange={(e) => setPan(+e.target.value)} onDoubleClick={() => setPan(0)} />}
      <span className="ws-strip-name" style={{ borderTopColor: color }}>{name}</span>
    </div>
  );
}

// ---- the same loudness for each kind (FilmCraft's Essential sound › Loudness › Auto-match) ----
// Each clip's own loudness (ITU-R BS.1770: K filter, 400 ms blocks with 75% overlap, gated at -70 LUFS and 10 LU under
// the mean; the part of the file the clip plays, without its gain or volume line) is measured here, once per file and
// cut, and "Match" sets the clip's gain so it reaches its kind's target: every phrase of the voice at the same level and
// the music 14 LU under it (a common rule: music 12 dB or more under the voice). The targets can be changed in the mixer
// (sound.targets). The volume line, the automatic lowering and the faders work on top of that gain, as before.
export const TARGETS_DEFAULT: Record<SoundKind, number> = { voice: -16, music: -30, sfx: -22, ambience: -32 };
export const targetOf = (sound: Json, k: SoundKind) => (sound?.targets?.[k] ?? TARGETS_DEFAULT[k]) as number;
const lufsCache = new Map<string, Promise<number | null>>();
export function lufsOfClip(c: Json): Promise<number | null> {
  if (!c.path) return Promise.resolve(null);
  const keyframe = `${c.path}|${c.from || 0}|${c.len ?? ""}`;
  let p = lufsCache.get(keyframe);
  if (!p) {
    p = fetch(fileUrl(c.path)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => ctx().decodeAudioData(b)).then(async (buf) => {
      const sr = buf.sampleRate, a = Math.max(0, Math.floor((c.from || 0) * sr));
      const e = c.len != null ? Math.min(buf.length, a + Math.floor(c.len * sr)) : buf.length;
      const n = e - a;
      if (n < sr * 0.4) return null;
      const off = new OfflineAudioContext(buf.numberOfChannels, n, sr);
      const piece = off.createBuffer(buf.numberOfChannels, n, sr);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) piece.copyToChannel(buf.getChannelData(ch).subarray(a, e), ch);
      const src = off.createBufferSource(); src.buffer = piece;
      const shelf = off.createBiquadFilter(); shelf.type = "highshelf"; shelf.frequency.value = 1681.97; shelf.gain.value = 4;
      const hp = off.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 38.13; hp.Q.value = 0.5;
      src.connect(shelf); shelf.connect(hp); hp.connect(off.destination); src.start();
      const k = await off.startRendering();
      const block = Math.floor(sr * 0.4), step = Math.floor(sr * 0.1);
      const ms: number[] = [];
      for (let i = 0; i + block <= n; i += step) {
        let sum = 0;
        for (let ch = 0; ch < k.numberOfChannels; ch++) { const d = k.getChannelData(ch); let s = 0; for (let j = i; j < i + block; j++) s += d[j] * d[j]; sum += s / block; }
        ms.push(sum);
      }
      const L = (m: number) => -0.691 + 10 * Math.log10(m);
      const abs = ms.filter((m) => m > 0 && L(m) > -70);
      if (!abs.length) return null;
      const lim = L(abs.reduce((x, y) => x + y, 0) / abs.length) - 10;
      const rel = abs.filter((m) => L(m) > lim);
      return Math.round(L(rel.reduce((x, y) => x + y, 0) / rel.length) * 10) / 10;
    }).catch(() => null);
    lufsCache.set(keyframe, p);
  }
  return p;
}
/** The gain that takes the clip to its kind's target, or null when it has no kind or cannot be measured. */
export async function gainEqual(c: Json, sound: Json): Promise<number | null> {
  const k = kindOf(c);
  if (!k) return null;
  const l = await lufsOfClip(c);
  return l == null ? null : Math.round((targetOf(sound, k) - l) * 10) / 10;
}
export function VolumeDoClip({ clip, sound, change }: { clip: Json; sound: Json; change: (p: Json) => void }) {
  const [l, setL] = useState<number | null | undefined>(undefined);
  useEffect(() => { let live = true; setL(undefined); lufsOfClip(clip).then((v) => live && setL(v)); return () => { live = false; }; }, [clip.path, clip.from, clip.len]);
  const k = kindOf(clip);
  if (!k) return null;
  const target = targetOf(sound, k);
  const gain = clip.gain || 0;
  const fresh = l == null ? null : Math.round((target - l) * 10) / 10;
  const f1 = (v: number) => v.toFixed(1).replace(".", DEC);
  return (
    <div className="ws-se-vol">
      <span>{tx("Loudness")}</span>
      <span className="num">{l === undefined ? tx("measuring…") : l === null ? "—" : `${f1(l + gain)} LUFS`}</span>
      <span className="muted num">{tx("target {0}", f1(target))}</span>
      <button className="btn sm" disabled={fresh == null || Math.abs(fresh - gain) < 0.1} title={fresh == null ? undefined : tx("Gain {0} dB", (fresh > 0 ? "+" : "") + f1(fresh))} onClick={() => fresh != null && change({ gain: fresh })}>{tx("Match")}</button>
    </div>
  );
}

// the master volume over time (FilmCraft W: the mix's own volume line with keys). Saved in
// the film's sound settings as masterVol: [{t: s of the film, db}], added to the Master fader; the mix (studio.rs
// vol_keys_filter after the amix) plays it, so the preview and the render hear the same thing. Click the line to add
// a key, drag a dot (Shift locks the direction), double-click a dot to remove it.
export function LineMaster({ keys, dur, t, seek, set }: { keys: VolKey[]; dur: number; t: number; seek: (t: number) => void; set: (k: VolKey[]) => void }) {
  const W = 280, H = 70, P = 6;
  const sv = useRef<SVGSVGElement>(null);
  const [arr, setArr] = useState<{ i: number; ks: VolKey[] } | null>(null);
  const ks = [...(arr ? arr.ks : keys || [])].sort((a, b) => a.t - b.t);
  const D = Math.max(0.1, dur);
  const xDe = (s: number) => P + (s / D) * (W - 2 * P), yDe = (db: number) => P + ((DB_MAX - db) / (DB_MAX - DB_MIN)) * (H - 2 * P);
  const point = (e: { clientX: number; clientY: number }) => {
    const r = sv.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    return { t: r2(Math.max(0, Math.min(D, ((x - P) / (W - 2 * P)) * D))), db: r1(Math.max(DB_MIN, Math.min(DB_MAX, DB_MAX - ((y - P) / (H - 2 * P)) * (DB_MAX - DB_MIN)))) };
  };
  const volLine = ks.length ? [`M${P},${yDe(ks[0].db)}`, ...ks.map((k) => `L${xDe(k.t)},${yDe(k.db)}`), `L${W - P},${yDe(ks[ks.length - 1].db)}`].join(" ") : `M${P},${yDe(0)} L${W - P},${yDe(0)}`;
  const drag = (i: number, e: React.PointerEvent) => {
    e.stopPropagation(); (e.target as Element).setPointerCapture(e.pointerId);
    const start = { ...ks[i] }, p0 = point(e);
    let cur = ks;
    const mv = (ev: PointerEvent) => {
      const p = point(ev);
      let dt = p.t - p0.t, dd = p.db - p0.db;
      if (ev.shiftKey) { if (Math.abs(dt / D) * (W - 2 * P) > Math.abs(dd / (DB_MAX - DB_MIN)) * (H - 2 * P)) dd = 0; else dt = 0; }
      cur = ks.map((k, j) => (j === i ? { t: r2(Math.max(0, Math.min(D, start.t + dt))), db: r1(Math.max(DB_MIN, Math.min(DB_MAX, start.db + dd))) } : k));
      setArr({ i, ks: cur });
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); setArr(null); if (cur !== ks) set(cur); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const now = volEm(ks, t);
  return (
    <div className="ws-lg">
      <div className="ws-lg-h">
        <span>{tx("Master volume over time")}</span>
        <span className="muted num">{ks.length ? `${now > 0 ? "+" : ""}${now.toFixed(1)} dB` : ""}</span>
        <span className="grow" />
        <button className="btn sm ghost" title={tx("A key at the playhead with the volume there")} onClick={() => set([...ks.filter((k) => Math.abs(k.t - t) > 0.02), { t: r2(t), db: r1(now) }])}>{tx("Key here")}</button>
        {ks.length > 0 && <button className="btn sm ghost" title={tx("Remove every key: the master volume is flat again")} onClick={() => set([])}>{tx("Flat")}</button>}
      </div>
      <svg ref={sv} viewBox={`0 0 ${W} ${H}`} className="ws-lg-s" onPointerDown={(e) => { if (e.button === 0) { const p = point(e); if (e.altKey || e.detail > 1) return; seek(p.t); } }}
        onDoubleClick={(e) => { const p = point(e); set([...ks, { t: p.t, db: r1(volEm(ks, p.t)) }]); }}>
        <line x1={P} x2={W - P} y1={yDe(0)} y2={yDe(0)} className="zero" />
        <path d={volLine} className="ln" />
        <line x1={xDe(Math.min(t, D))} x2={xDe(Math.min(t, D))} y1={0} y2={H} className="ag" />
        {ks.map((k, i) => <circle key={i} cx={xDe(k.t)} cy={yDe(k.db)} r={arr?.i === i ? 5 : 4} className="k" onPointerDown={(e) => drag(i, e)}
          onDoubleClick={(e) => { e.stopPropagation(); set(ks.filter((_, j) => j !== i)); }}><title>{`${k.t.toFixed(2)} s · ${k.db > 0 ? "+" : ""}${k.db} dB`}</title></circle>)}
      </svg>
      <div className="muted ws-lg-d">{tx("Double-click the line to add a key; drag a dot (Shift locks the direction); double-click a dot to remove it.")}</div>
    </div>
  );
}
