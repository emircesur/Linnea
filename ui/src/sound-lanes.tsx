// sound on the timeline (AniCraft: waveform in the sound layer, volume envelope, audio scrubbing).
// - SomNaBarra: drawn inside a sound clip's bar: the waveform of its file (as trimmed and sped up) and its volume line.
//   Selected, the line can be edited: the two squares at the top corners are the fades (drag sideways), the dots are
//   volume keys (drag; Shift locks the direction; double-click a dot removes it), double-click the bar to add a key.
//   Saved on the clip as vol: [{t: seconds from the clip start, db}], fadeIn, fadeOut (seconds): the mix (studio.rs
//   clip_envelope) plays them, so the preview and the render hear the same thing.
// - useOuvirArrastando: a short piece of the film's sound each time the playhead is dragged or clicked.
// - abaixarSobFalas: keys that lower a clip (the music) under the other clips (the voice), to adjust by hand.
import { tx, DEC } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { fileUrl, Json } from "./api";

export type VolKey = { t: number; db: number };
// the shape of each fade (SoundCraft's five fade curves), as the mix plays it (studio.rs
// fade_curve: ffmpeg afade's tri, qsin, hsin, exp, log). x goes 0..1 through the fade; the gain comes back 0..1.
export const CURVAS: [string, string, string][] = [
  ["reta", "Straight", "The volume changes evenly"],
  ["potencia", "Equal power", "Rises fast and settles: the usual for music and voice; two crossing fades keep the loudness"],
  ["s", "S curve", "Soft at both ends, quicker in the middle"],
  ["exp", "Exponential", "Slow at the start, fast at the end"],
  ["log", "Logarithmic", "Fast at the start, slow at the end"],
];
export function curvaGanho(c: string | undefined, x: number): number {
  x = Math.max(0, Math.min(1, x));
  switch (c) {
    case "potencia": return Math.sin((x * Math.PI) / 2);
    case "s": return (1 - Math.cos(x * Math.PI)) / 2;
    case "exp": return Math.exp(-11.512925464970227 * (1 - x));
    case "log": return x <= 0 ? 0 : Math.max(0, Math.min(1, 1 + 0.2 * Math.log10(x)));
    default: return x;
  }
}
const DB_MIN = -40, DB_MAX = 6;
export const PEAKS_PER_S = 200;

// ---- waveform peaks of a file, decoded once per file ----
const picosCache = new Map<string, Promise<Float32Array | null>>();
let ctxSom: AudioContext | null = null;
const ctx = () => (ctxSom ||= new AudioContext());
export function picosDe(path: string): Promise<Float32Array | null> {
  let p = picosCache.get(path);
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
    picosCache.set(path, p);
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

export function SomNaBarra({ clip, dur, w, h, sx, on, change }: { clip: Json; dur: number; w: number; h: number; sx: number; on: boolean; change: (p: Json) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [picos, setPicos] = useState<Float32Array | null>(null);
  const [rasc, setRasc] = useState<{ vol: VolKey[]; fadeIn: number; fadeOut: number } | null>(null);
  useEffect(() => {
    let vivo = true;
    if (clip.path) picosDe(clip.path).then((p) => vivo && setPicos(p));
    return () => { vivo = false; };
  }, [clip.path]);
  const vol: VolKey[] = rasc?.vol ?? (clip.vol || []);
  const fi = rasc?.fadeIn ?? (clip.fadeIn || 0);
  const fo = rasc?.fadeOut ?? (clip.fadeOut || 0);
  const H = h, top = 3, bot = H - 3;
  const yDb = (db: number) => top + ((DB_MAX - Math.max(DB_MIN, Math.min(DB_MAX, db))) / (DB_MAX - DB_MIN)) * (bot - top);
  const dbY = (y: number) => DB_MAX - ((y - top) / (bot - top)) * (DB_MAX - DB_MIN);
  // what the mix hears at second t of the clip, as 0..1 of the drawn height (key line x fades)
  const fator = (t: number) => {
    let g = Math.pow(10, volEm(vol, t) / 20);
    if (fi > 0 && t < fi) g *= curvaGanho(clip.fadeInCurva, t / fi);
    if (fo > 0 && t > dur - fo) g *= curvaGanho(clip.fadeOutCurva, (dur - t) / fo);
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
    if (!picos) return;
    const from = clip.from || 0, sp = clip.speed || 1;
    const mid = c.height / 2;
    g.fillStyle = "rgba(127,167,217,.55)";
    for (let x = 0; x < cw; x++) {
      const t0 = (x / cw) * dur, t1 = ((x + 1) / cw) * dur;
      const a = Math.floor((from + t0 * sp) * PEAKS_PER_S), b = Math.max(a + 1, Math.ceil((from + t1 * sp) * PEAKS_PER_S));
      let m = 0;
      for (let i = a; i < b && i < picos.length; i++) if (picos[i] > m) m = picos[i];
      const v = Math.min(1, m * fator((t0 + t1) / 2)) * (mid - 1);
      if (v > 0.3) g.fillRect(x, mid - v, 1, v * 2);
    }
    // eslint-disable-next-line
  }, [picos, cw, H, dur, clip.from, clip.speed, JSON.stringify(vol), fi, fo]);
  // the volume line
  const pts: [number, number][] = [];
  const n = Math.max(2, Math.min(200, Math.round(w / 4)));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * dur;
    const lin = fator(t);
    pts.push([t * sx, yDb(lin > 1e-4 ? 20 * Math.log10(lin) : DB_MIN)]);
  }
  const salva = (p: { vol: VolKey[]; fadeIn: number; fadeOut: number }) => {
    setRasc(null);
    change({ vol: p.vol.length ? p.vol.map((k) => ({ t: r2(k.t), db: r1(k.db) })).sort((a, b) => a.t - b.t) : undefined, fadeIn: p.fadeIn > 0.005 ? r2(p.fadeIn) : undefined, fadeOut: p.fadeOut > 0.005 ? r2(p.fadeOut) : undefined });
  };
  const arrastaFade = (e: React.PointerEvent, lado: "in" | "out") => {
    e.stopPropagation(); e.preventDefault();
    const x0 = e.clientX, v0 = lado === "in" ? fi : fo;
    let cur = { vol, fadeIn: fi, fadeOut: fo };
    const mv = (ev: PointerEvent) => {
      const d = (ev.clientX - x0) / sx;
      const v = Math.max(0, Math.min(dur - (lado === "in" ? fo : fi), v0 + (lado === "in" ? d : -d)));
      cur = { ...cur, [lado === "in" ? "fadeIn" : "fadeOut"]: v };
      setRasc(cur);
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); salva(cur); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const arrastaChave = (e: React.PointerEvent, i: number) => {
    e.stopPropagation(); e.preventDefault();
    if (e.detail === 2) { salva({ vol: vol.filter((_, j) => j !== i), fadeIn: fi, fadeOut: fo }); return; }
    const x0 = e.clientX, y0 = e.clientY, k0 = vol[i];
    const ord = [...vol].sort((a, b) => a.t - b.t);
    const oi = ord.indexOf(k0);
    const lo = oi > 0 ? ord[oi - 1].t + 0.01 : 0, hi = oi < ord.length - 1 ? ord[oi + 1].t - 0.01 : dur;
    let cur = { vol, fadeIn: fi, fadeOut: fo }, trava: "" | "x" | "y" = "";
    const mv = (ev: PointerEvent) => {
      let dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (ev.shiftKey) { if (!trava && Math.hypot(dx, dy) > 4) trava = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; if (trava === "x") dy = 0; if (trava === "y") dx = 0; } else trava = "";
      const k = { t: Math.max(lo, Math.min(hi, k0.t + dx / sx)), db: Math.max(DB_MIN, Math.min(DB_MAX, dbY(yDb(k0.db) + dy))) };
      cur = { ...cur, vol: vol.map((q, j) => (j === i ? k : q)) };
      setRasc(cur);
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); salva(cur); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const poeChave = (e: React.MouseEvent) => {
    if (!on) return;
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const t = Math.max(0, Math.min(dur, (e.clientX - r.left) / sx));
    salva({ vol: [...vol, { t, db: volEm(vol, t) }], fadeIn: fi, fadeOut: fo });
  };
  return (
    <div className="ws-som" onDoubleClick={poeChave}>
      <canvas ref={cv} style={{ width: cw, height: H }} />
      <svg width={Math.max(1, w)} height={H}>
        <line x1={0} x2={w} y1={yDb(0)} y2={yDb(0)} className="ws-som-0" />
        <polyline points={pts.map((p) => p.join(",")).join(" ")} className="ws-som-l" />
      </svg>
      {on && <>
        <span className="ws-som-f" style={{ left: fi * sx - 4 }} title={tx("Fade in: {0} s (drag)", fi.toFixed(2))} onPointerDown={(e) => arrastaFade(e, "in")} />
        <span className="ws-som-f" style={{ left: w - fo * sx - 4 }} title={tx("Fade out: {0} s (drag)", fo.toFixed(2))} onPointerDown={(e) => arrastaFade(e, "out")} />
        {vol.map((k, i) => (
          <span key={i} className="ws-som-k" style={{ left: k.t * sx - 4, top: yDb(k.db) - 4 }} title={tx("{0} dB at {1} s · drag to change, double-click to remove", r1(k.db), k.t.toFixed(2))} onPointerDown={(e) => arrastaChave(e, i)} />
        ))}
      </>}
    </div>
  );
}

/** Keys that lower clip c by db under every other clip that plays at the same time (gaps under 0.6 s are bridged). */
export function abaixarSobFalas(c: Json, outros: Json[], db = -12, rampa = 0.3, juntar = 0.6): VolKey[] {
  const pausa = Math.max(juntar, 2 * rampa + 0.02);
  const len = Math.max(0.3, c.dur || 1);
  const segs = outros.filter((o) => o !== c && !o.mute)
    .map((o) => [Math.max(0, o.at - c.at), Math.min(len, o.at + Math.max(0.3, o.dur || 1) - c.at)] as [number, number])
    .filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  const junto: [number, number][] = [];
  for (const s of segs) { const u = junto[junto.length - 1]; if (u && s[0] - u[1] < pausa) u[1] = Math.max(u[1], s[1]); else junto.push([...s]); }
  const ks: VolKey[] = [];
  for (const [a, b] of junto) {
    if (a - rampa > 0) ks.push({ t: r2(a - rampa), db: 0 });
    ks.push({ t: r2(a), db }, { t: r2(b), db });
    if (b + rampa < len) ks.push({ t: r2(b + rampa), db: 0 });
  }
  return ks;
}

/** A short piece (90 ms) of the sound at second t, at most every 45 ms, while the playhead is dragged. */
export function useOuvirArrastando(url: string, ligado: boolean) {
  const buf = useRef<{ url: string; p: Promise<AudioBuffer | null> } | null>(null);
  const ult = useRef(0);
  return (t: number) => {
    if (!ligado || !url) return;
    const agora = performance.now();
    if (agora - ult.current < 45) return;
    ult.current = agora;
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
export type TipoSom = "fala" | "musica" | "efeito" | "ambiente";
export const TIPOS: [TipoSom, string, string][] = [["fala", "Dialogue", "#5b9dff"], ["musica", "Music", "#5fcf7a"], ["efeito", "Sound effect", "#f08c3a"], ["ambiente", "Ambience", "#b07cf2"]];
/** The kind a clip has, or the one its name and file suggest (films made with the film template: f1.mp3… = the voice, trilha = the music). */
export function tipoDe(c: Json): TipoSom | "" {
  if (c.tipo) return c.tipo;
  const n = `${c.name || ""} ${c.file || ""}`.toLowerCase();
  if (/(^|[\/ ])f\d+\.(mp3|wav)|frase|voz|narra|fala|dialog|voice/.test(n)) return "fala";
  if (/trilha|m[uú]sica|music|song/.test(n)) return "musica";
  if (/ambien|room|chuva|rain/.test(n)) return "ambiente";
  if (/sfx|whoosh|pop|ding|click|carimbo|impact|batida|efeito/.test(n)) return "efeito";
  return "";
}
export type Atenua = { on: boolean; de: TipoSom[]; db: number; fade: number; pausa: number };
export const ATENUA_PADRAO: Atenua = { on: true, de: ["fala"], db: -15, fade: 0.8, pausa: 0.6 };
/** The clips with the automatic lowering on get their volume keys made again from the clips they lower under. */
export function refazAtenuacao(clips: Json[]): Json[] {
  return clips.map((c) => {
    const a: Atenua | undefined = c.duck;
    if (!a?.on) return c;
    const sob = clips.filter((o) => o !== c && !o.mute && a.de.includes(tipoDe(o) as TipoSom));
    const ks = abaixarSobFalas(c, sob, a.db, a.fade, a.pausa);
    return { ...c, vol: ks.length ? ks : undefined };
  });
}

export function SomEssencial({ clip, clips, change, sound }: { clip: Json; clips: Json[]; change: (p: Json) => void; sound?: Json }) {
  const tipo = tipoDe(clip);
  const a: Atenua = { ...ATENUA_PADRAO, ...(clip.duck || {}), on: !!clip.duck?.on };
  const muda = (p: Partial<Atenua>) => change({ duck: { ...a, ...p } });
  const nSob = clips.filter((o) => o !== clip && !o.mute && a.de.includes(tipoDe(o) as TipoSom)).length;
  return (
    <div className="ws-se">
      <div className="ws-se-t">{tx("Essential sound")} <span className="muted">· {clip.name || clip.file}</span></div>
      <div className="ws-se-tipos">
        {TIPOS.map(([k, l, cor]) => (
          <button key={k} className={tipo === k ? "on" : ""} style={tipo === k ? { borderColor: cor, color: cor } : undefined} title={clip.tipo ? undefined : tipo === k ? tx("Guessed from the name; click to confirm") : undefined}
            onClick={() => change({ tipo: k, ...(k === "fala" ? { duck: undefined } : {}) })}>{tx(l)}{tipo === k && !clip.tipo ? " ?" : ""}</button>
        ))}
      </div>
      {tipo && <VolumeDoClip clip={clip} sound={sound || {}} change={change} />}
      <FadesDoClip clip={clip} change={change} />
      {(tipo === "musica" || tipo === "ambiente" || tipo === "efeito") && (
        <div className="ws-se-at">
          <label className="ws-se-l"><input type="checkbox" checked={a.on} onChange={(e) => muda({ on: e.target.checked })} /> <b>{tx("Lower it automatically")}</b></label>
          <div className="ws-se-de">
            <span className="muted">{tx("Under")}</span>
            {TIPOS.filter(([k]) => k !== tipo).map(([k, l]) => (
              <label key={k}><input type="checkbox" checked={a.de.includes(k)} onChange={(e) => muda({ de: e.target.checked ? [...a.de, k] : a.de.filter((x) => x !== k) })} /> {tx(l)}</label>
            ))}
          </div>
          <Deslize rot={tx("Lower by")} v={a.db} min={-30} max={-3} passo={1} fmt={(v) => `${v} dB`} muda={(v) => muda({ db: v })} />
          <Deslize rot={tx("Fades")} v={a.fade} min={0.1} max={2} passo={0.05} fmt={(v) => `${Math.round(v * 1000)} ms`} muda={(v) => muda({ fade: v })} />
          <Deslize rot={tx("Pause that keeps it low")} v={a.pausa} min={0} max={3} passo={0.1} fmt={(v) => `${v.toFixed(1)} s`} muda={(v) => muda({ pausa: v })} />
          <div className="sec" style={{ fontSize: 11.5 }}>{a.on ? tx("Remade by itself when the sounds move ({0} under it now). Dragging a volume key by hand turns it off.", nSob) : tx("Off: the volume line stays as it is.")}</div>
        </div>
      )}
    </div>
  );
}
/** Fade in and out of the clip: length and curve (patch 22). */
function FadesDoClip({ clip, change }: { clip: Json; change: (p: Json) => void }) {
  const lado = (k: "fadeIn" | "fadeOut", rot: string) => {
    const kc = k === "fadeIn" ? "fadeInCurva" : "fadeOutCurva";
    const v = clip[k] || 0, c = clip[kc] || "reta";
    return (
      <div className="ws-fd-l">
        <label>{rot}<input type="number" className="input num" min={0} step={0.1} value={v} onChange={(e) => { const n = Math.max(0, +e.target.value || 0); change({ [k]: n > 0.005 ? Math.round(n * 100) / 100 : undefined }); }} />s</label>
        <span className="ws-fd-cs">{CURVAS.map(([id, nome, dica]) => (
          <button key={id} className={c === id ? "on" : ""} title={`${tx(nome)}: ${tx(dica)}`} onClick={() => change({ [kc]: id === "reta" ? undefined : id, ...(v ? {} : { [k]: 0.5 }) })}>
            <svg viewBox="0 0 20 14"><path d={Array.from({ length: 11 }, (_, i) => { const x = i / 10, g = curvaGanho(id, k === "fadeIn" ? x : 1 - x); return `${i ? "L" : "M"}${(x * 18 + 1).toFixed(1)},${(13 - g * 12).toFixed(1)}`; }).join(" ")} /></svg>
          </button>
        ))}</span>
      </div>
    );
  };
  return (
    <div className="ws-fd">
      <div className="muted" style={{ fontSize: 11.5 }}>{tx("Fade in and out (length and curve)")}</div>
      {lado("fadeIn", tx("In"))}
      {lado("fadeOut", tx("Out"))}
    </div>
  );
}
function Deslize({ rot, v, min, max, passo, fmt, muda }: { rot: string; v: number; min: number; max: number; passo: number; fmt: (v: number) => string; muda: (v: number) => void }) {
  const [x, setX] = useState<number | null>(null);
  return (
    <label className="ws-se-r">
      <span>{rot}</span>
      <input type="range" min={min} max={max} step={passo} value={x ?? v} onChange={(e) => setX(+e.target.value)} onPointerUp={() => { if (x !== null) { muda(x); setX(null); } }} onKeyUp={() => { if (x !== null) { muda(x); setX(null); } }} />
      <span className="num">{fmt(x ?? v)}</span>
    </label>
  );
}

// ---- track mixer (FilmCraft's Audio track mixer; SoundCraft's Mix window) ----
// One strip per kind of sound (Dialogue, Music, Effects, Ambience) and the master: a vertical fader (dB), mute (M),
// solo (S) and a meter. Kept in tweaks sound.grupos = {fala: {db, mute, solo}, ...} and sound.geral (dB); the mix
// (studio.rs grupo_nivel) applies them, so the preview and the render hear the same. The meter is worked out here from
// the waveform peaks of the clips playing at the playhead (gain, volume line and fader included).
export type Grupo = { db?: number; mute?: boolean; solo?: boolean; pan?: number };
const lin = (db: number) => Math.pow(10, db / 20);
const dbDe = (a: number) => (a > 1e-5 ? 20 * Math.log10(a) : -99);
function picoNoClip(c: Json, picos: Float32Array | null, t: number): number {
  if (!picos || c.mute) return 0;
  const local = t - (c.at || 0);
  const dur = c.dur || picos.length / PEAKS_PER_S;
  if (local < 0 || local > dur) return 0;
  const sp = c.speed || 1;
  const i0 = Math.floor(((c.from || 0) + local * sp) * PEAKS_PER_S);
  let m = 0;
  for (let i = i0; i < Math.min(picos.length, i0 + 10); i++) m = Math.max(m, picos[i]);
  let g = (c.gain || 0) + (c.vol?.length ? volEm(c.vol, local) : 0);
  if (c.fadeIn && local < c.fadeIn) m *= local / c.fadeIn;
  if (c.fadeOut && dur - local < c.fadeOut) m *= Math.max(0, dur - local) / c.fadeOut;
  return m * lin(g);
}
/** recorded fader moves ([t of the film, dB relative]) put over a volume line (keys in the line's own time, offset `o`) */
export function gravaSobre(keys: VolKey[] | undefined, pts: [number, number][], o: number, len: number): VolKey[] | null {
  const ps = pts.map(([t, d]) => [t - o, d] as [number, number]).filter(([t]) => t >= -0.05 && t <= len + 0.05);
  if (ps.length < 2) return null;
  const a = ps[0][0], b = ps[ps.length - 1][0];
  const velho = keys || [];
  const fora = velho.filter((k) => k.t < a - 0.01 || k.t > b + 0.01);
  // fewer keys: one when the value moved 0.5 dB or more, or every second, and the last one
  const novos: VolKey[] = [];
  let u: [number, number] | null = null;
  ps.forEach((p, i) => { if (!u || Math.abs(p[1] - u[1]) >= 0.5 || p[0] - u[0] >= 1 || i === ps.length - 1) { novos.push({ t: r2(Math.max(0, p[0])), db: r1(Math.max(DB_MIN, Math.min(DB_MAX, volEm(velho, p[0]) + p[1]))) }); u = p; } });
  // the line before and after the pass stays as it was
  const borda = [{ t: r2(Math.max(0, a - 0.02)), db: r1(volEm(velho, a)) }, { t: r2(b + 0.02), db: r1(volEm(velho, b)) }];
  return [...fora, ...borda, ...novos].sort((x, y) => x.t - y.t);
}

export function Misturador({ clips, sound, t, set, igualar, dur, seek, tocando, mudaClips }: { clips: Json[]; sound: Json; t: number; set: (patch: Json) => void; igualar?: () => void; dur?: number; seek?: (t: number) => void; tocando?: boolean; mudaClips?: (c: Json[]) => void }) {
  const [armado, setArmado] = useState<Record<string, boolean>>({});
  const recDe = (k: string): Rec => ({
    armado: !!armado[k], armar: () => setArmado((o) => ({ ...o, [k]: !o[k] })), t, tocando: !!tocando,
    gravou: (pts) => {
      if (k === "geral") { const n = gravaSobre(sound.geralVol, pts, 0, dur || 1e9); if (n) set({ geralVol: n }); return; }
      if (!mudaClips) return;
      let m = 0;
      const novos = clips.map((c) => { if (tipoDe(c) !== k) return c; const n = gravaSobre(c.vol, pts, c.at || 0, Math.max(0.3, c.dur || 1)); if (!n) return c; m++; return { ...c, vol: n, duck: c.duck ? { ...c.duck, on: false } : c.duck }; });
      if (m) mudaClips(novos);
    },
  });
  const [picos, setPicos] = useState<Record<string, Float32Array | null>>({});
  useEffect(() => {
    let vivo = true;
    for (const c of clips) if (c.path && !(c.path in picos)) picosDe(c.path).then((p) => vivo && setPicos((o) => ({ ...o, [c.path]: p })));
    return () => { vivo = false; };
    // eslint-disable-next-line
  }, [clips]);
  const gs: Record<string, Grupo> = sound.grupos || {};
  const algumSolo = Object.values(gs).some((g) => g?.solo);
  const ouve = (k: string) => !gs[k]?.mute && (!algumSolo || !!gs[k]?.solo);
  const presentes = TIPOS.filter(([k]) => clips.some((c) => tipoDe(c) === k));
  const semTipo = clips.filter((c) => !tipoDe(c)).length;
  const nivel: Record<string, number> = {};
  let geral = 0;
  for (const c of clips) {
    const k = tipoDe(c);
    const a = picoNoClip(c, picos[c.path] ?? null, t);
    if (k) nivel[k] = (nivel[k] || 0) + a;
    if (!k || ouve(k)) geral += a * (k ? lin(gs[k]?.db || 0) : 1);
  }
  const muda = (k: string, p: Grupo) => set({ grupos: { [k]: { ...(gs[k] || {}), ...p } } });
  return (
    <div className="ws-se ws-mix">
      <div className="ws-se-t">{tx("Track mixer")}</div>
      {!clips.length ? <span className="muted" style={{ fontSize: 12 }}>{tx("No sound clips in this film")}</span> : (
        <div className="ws-mix-tiras">
          {presentes.map(([k, l, cor]) => (
            <Tira key={k} nome={tx(l)} cor={cor} db={gs[k]?.db || 0} nivel={ouve(k) ? nivel[k] * lin(gs[k]?.db || 0) : 0} mute={!!gs[k]?.mute} solo={!!gs[k]?.solo}
              setDb={(v) => muda(k, { db: v })} setMute={(v) => muda(k, { mute: v })} setSolo={(v) => muda(k, { solo: v })}
              pan={gs[k]?.pan || 0} setPan={(v) => muda(k, { pan: Math.abs(v) < 0.01 ? 0 : v })} rec={recDe(k)} />
          ))}
          <Tira nome={tx("Master")} cor="var(--text)" db={sound.geral || 0} nivel={geral * lin((sound.geral || 0) + volEm(sound.geralVol, t))} setDb={(v) => set({ geral: v })} rec={recDe("geral")} />
        </div>
      )}
      {dur && seek ? <LinhaGeral keys={sound.geralVol || []} dur={dur} t={t} seek={seek} set={(k) => set({ geralVol: k })} /> : null}
      {presentes.length > 0 && (
        <div className="ws-mix-alvos">
          <span className="muted">{tx("Targets (LUFS)")}</span>
          {presentes.map(([k, l]) => (
            <label key={k}>{tx(l)} <input type="number" className="num" step={1} min={-40} max={-6} defaultValue={alvoDe(sound, k)} key={alvoDe(sound, k)}
              onBlur={(e) => { const v = +e.target.value; if (isFinite(v) && v !== alvoDe(sound, k)) set({ alvos: { [k]: Math.max(-40, Math.min(-6, v)) } }); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></label>
          ))}
          {igualar && <button className="btn sm" title={tx("Sets each sound's gain so it reaches the target of its kind")} onClick={igualar}>{tx("Match all")}</button>}
        </div>
      )}
      {semTipo > 0 && <div className="sec" style={{ fontSize: 11.5 }}>{tx("{0} sounds without a kind follow only the master: choose their kind in Essential sound.", semTipo)}</div>}
    </div>
  );
}
type Rec = { armado: boolean; armar: () => void; t: number; tocando: boolean; gravou: (pts: [number, number][]) => void };
function Tira({ nome, cor, db, nivel, mute, solo, setDb, setMute, setSolo, pan, setPan, rec }: { nome: string; cor: string; db: number; nivel: number; mute?: boolean; solo?: boolean; setDb: (v: number) => void; setMute?: (v: boolean) => void; setSolo?: (v: boolean) => void; pan?: number; setPan?: (v: number) => void; rec?: Rec }) {
  const [x, setX] = useState<number | null>(null);
  // with R armed and the film playing, moving the fader records: each change becomes volume keys
  // (relative to where the fader was), and the fader goes back where it was when let go (touch mode)
  const grav = useRef<{ base: number; pts: [number, number][] } | null>(null);
  useEffect(() => { const g = grav.current; if (g && x !== null && rec) { const u = g.pts[g.pts.length - 1]; if (!u || rec.t - u[0] > 0.04) g.pts.push([rec.t, x - g.base]); } }, [rec?.t, x]);
  const pico = useRef({ v: -99, ate: 0 });
  const d = dbDe(nivel);
  const agora = performance.now();
  if (d >= pico.current.v || agora > pico.current.ate) pico.current = { v: d, ate: agora + 1500 };
  const pos = (v: number) => Math.max(0, Math.min(100, ((v + 60) / 66) * 100));
  const fecha = () => {
    const g = grav.current;
    if (g) { grav.current = null; setX(null); if (g.pts.length > 1) rec!.gravou(g.pts); return; }
    if (x !== null) { setDb(x); setX(null); }
  };
  const v = x ?? db;
  return (
    <div className={`ws-tira${mute ? " off" : ""}`}>
      <div className="ws-tira-bt">
        {setSolo && <button className={solo ? "on s" : ""} title={tx("Solo: hear only this kind")} onClick={() => setSolo(!solo)}>S</button>}
        {setMute && <button className={mute ? "on m" : ""} title={tx("Mute this kind")} onClick={() => setMute(!mute)}>M</button>}
        {rec && <button className={rec.armado ? "on r" : ""} title={tx("Record the fader: with this on, move the fader while the film plays and each move becomes volume keys")} onClick={rec.armar}>R</button>}
      </div>
      <div className="ws-tira-meio">
        <input type="range" className="ws-tira-f" min={-40} max={12} step={0.5} value={v} title={tx("Double-click: back to 0 dB")}
          onPointerDown={() => { if (rec?.armado && rec.tocando) grav.current = { base: db, pts: [[rec.t, 0]] }; }}
          onChange={(e) => setX(+e.target.value)} onPointerUp={fecha} onKeyUp={fecha} onBlur={fecha} onDoubleClick={() => { setX(null); setDb(0); }} />
        <div className="ws-tira-m" title={d > -99 ? `${d.toFixed(1)} dB` : "-∞"}>
          <div className="ws-tira-n" style={{ height: `${pos(d)}%` }} />
          {pico.current.v > -99 && <div className="ws-tira-p" style={{ bottom: `${pos(pico.current.v)}%` }} />}
        </div>
      </div>
      <span className="num ws-tira-v">{v > 0 ? "+" : ""}{v.toFixed(1)}</span>
      {setPan && <input type="range" className="ws-tira-pan" min={-1} max={1} step={0.05} value={pan || 0} title={tx("Left and right: {0} (double-click: centre)", !pan ? tx("centre") : pan < 0 ? tx("{0}% left", Math.round(-pan * 100)) : tx("{0}% right", Math.round(pan * 100)))}
        onChange={(e) => setPan(+e.target.value)} onDoubleClick={() => setPan(0)} />}
      <span className="ws-tira-nome" style={{ borderTopColor: cor }}>{nome}</span>
    </div>
  );
}

// ---- the same loudness for each kind (FilmCraft's Essential sound › Loudness › Auto-match) ----
// Each clip's own loudness (ITU-R BS.1770: K filter, 400 ms blocks with 75% overlap, gated at -70 LUFS and 10 LU under
// the mean; the part of the file the clip plays, without its gain or volume line) is measured here, once per file and
// cut, and "Match" sets the clip's gain so it reaches its kind's target: every phrase of the voice at the same level and
// the music 14 LU under it (a common rule: music 12 dB or more under the voice). The targets can be changed in the mixer
// (sound.alvos). The volume line, the automatic lowering and the faders work on top of that gain, as before.
export const ALVOS_PADRAO: Record<TipoSom, number> = { fala: -16, musica: -30, efeito: -22, ambiente: -32 };
export const alvoDe = (sound: Json, k: TipoSom) => (sound?.alvos?.[k] ?? ALVOS_PADRAO[k]) as number;
const lufsCache = new Map<string, Promise<number | null>>();
export function lufsDoClip(c: Json): Promise<number | null> {
  if (!c.path) return Promise.resolve(null);
  const chave = `${c.path}|${c.from || 0}|${c.len ?? ""}`;
  let p = lufsCache.get(chave);
  if (!p) {
    p = fetch(fileUrl(c.path)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => ctx().decodeAudioData(b)).then(async (buf) => {
      const sr = buf.sampleRate, a = Math.max(0, Math.floor((c.from || 0) * sr));
      const e = c.len != null ? Math.min(buf.length, a + Math.floor(c.len * sr)) : buf.length;
      const n = e - a;
      if (n < sr * 0.4) return null;
      const off = new OfflineAudioContext(buf.numberOfChannels, n, sr);
      const pedaco = off.createBuffer(buf.numberOfChannels, n, sr);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) pedaco.copyToChannel(buf.getChannelData(ch).subarray(a, e), ch);
      const src = off.createBufferSource(); src.buffer = pedaco;
      const shelf = off.createBiquadFilter(); shelf.type = "highshelf"; shelf.frequency.value = 1681.97; shelf.gain.value = 4;
      const hp = off.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 38.13; hp.Q.value = 0.5;
      src.connect(shelf); shelf.connect(hp); hp.connect(off.destination); src.start();
      const k = await off.startRendering();
      const bloco = Math.floor(sr * 0.4), passo = Math.floor(sr * 0.1);
      const ms: number[] = [];
      for (let i = 0; i + bloco <= n; i += passo) {
        let soma = 0;
        for (let ch = 0; ch < k.numberOfChannels; ch++) { const d = k.getChannelData(ch); let s = 0; for (let j = i; j < i + bloco; j++) s += d[j] * d[j]; soma += s / bloco; }
        ms.push(soma);
      }
      const L = (m: number) => -0.691 + 10 * Math.log10(m);
      const abs = ms.filter((m) => m > 0 && L(m) > -70);
      if (!abs.length) return null;
      const lim = L(abs.reduce((x, y) => x + y, 0) / abs.length) - 10;
      const rel = abs.filter((m) => L(m) > lim);
      return Math.round(L(rel.reduce((x, y) => x + y, 0) / rel.length) * 10) / 10;
    }).catch(() => null);
    lufsCache.set(chave, p);
  }
  return p;
}
/** The gain that takes the clip to its kind's target, or null when it has no kind or cannot be measured. */
export async function ganhoIgual(c: Json, sound: Json): Promise<number | null> {
  const k = tipoDe(c);
  if (!k) return null;
  const l = await lufsDoClip(c);
  return l == null ? null : Math.round((alvoDe(sound, k) - l) * 10) / 10;
}
export function VolumeDoClip({ clip, sound, change }: { clip: Json; sound: Json; change: (p: Json) => void }) {
  const [l, setL] = useState<number | null | undefined>(undefined);
  useEffect(() => { let vivo = true; setL(undefined); lufsDoClip(clip).then((v) => vivo && setL(v)); return () => { vivo = false; }; }, [clip.path, clip.from, clip.len]);
  const k = tipoDe(clip);
  if (!k) return null;
  const alvo = alvoDe(sound, k);
  const ganho = clip.gain || 0;
  const novo = l == null ? null : Math.round((alvo - l) * 10) / 10;
  const f1 = (v: number) => v.toFixed(1).replace(".", DEC);
  return (
    <div className="ws-se-vol">
      <span>{tx("Loudness")}</span>
      <span className="num">{l === undefined ? tx("measuring…") : l === null ? "—" : `${f1(l + ganho)} LUFS`}</span>
      <span className="muted num">{tx("target {0}", f1(alvo))}</span>
      <button className="btn sm" disabled={novo == null || Math.abs(novo - ganho) < 0.1} title={novo == null ? undefined : tx("Gain {0} dB", (novo > 0 ? "+" : "") + f1(novo))} onClick={() => novo != null && change({ gain: novo })}>{tx("Match")}</button>
    </div>
  );
}

// the master volume over time (FilmCraft W: the mix's own volume line with keys). Saved in
// the film's sound settings as geralVol: [{t: s of the film, db}], added to the Master fader; the mix (studio.rs
// vol_keys_filter after the amix) plays it, so the preview and the render hear the same thing. Click the line to add
// a key, drag a dot (Shift locks the direction), double-click a dot to remove it.
export function LinhaGeral({ keys, dur, t, seek, set }: { keys: VolKey[]; dur: number; t: number; seek: (t: number) => void; set: (k: VolKey[]) => void }) {
  const W = 280, H = 70, P = 6;
  const sv = useRef<SVGSVGElement>(null);
  const [arr, setArr] = useState<{ i: number; ks: VolKey[] } | null>(null);
  const ks = [...(arr ? arr.ks : keys || [])].sort((a, b) => a.t - b.t);
  const D = Math.max(0.1, dur);
  const xDe = (s: number) => P + (s / D) * (W - 2 * P), yDe = (db: number) => P + ((DB_MAX - db) / (DB_MAX - DB_MIN)) * (H - 2 * P);
  const ponto = (e: { clientX: number; clientY: number }) => {
    const r = sv.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    return { t: r2(Math.max(0, Math.min(D, ((x - P) / (W - 2 * P)) * D))), db: r1(Math.max(DB_MIN, Math.min(DB_MAX, DB_MAX - ((y - P) / (H - 2 * P)) * (DB_MAX - DB_MIN)))) };
  };
  const linha = ks.length ? [`M${P},${yDe(ks[0].db)}`, ...ks.map((k) => `L${xDe(k.t)},${yDe(k.db)}`), `L${W - P},${yDe(ks[ks.length - 1].db)}`].join(" ") : `M${P},${yDe(0)} L${W - P},${yDe(0)}`;
  const arrasta = (i: number, e: React.PointerEvent) => {
    e.stopPropagation(); (e.target as Element).setPointerCapture(e.pointerId);
    const ini = { ...ks[i] }, p0 = ponto(e);
    let cur = ks;
    const mv = (ev: PointerEvent) => {
      const p = ponto(ev);
      let dt = p.t - p0.t, dd = p.db - p0.db;
      if (ev.shiftKey) { if (Math.abs(dt / D) * (W - 2 * P) > Math.abs(dd / (DB_MAX - DB_MIN)) * (H - 2 * P)) dd = 0; else dt = 0; }
      cur = ks.map((k, j) => (j === i ? { t: r2(Math.max(0, Math.min(D, ini.t + dt))), db: r1(Math.max(DB_MIN, Math.min(DB_MAX, ini.db + dd))) } : k));
      setArr({ i, ks: cur });
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); setArr(null); if (cur !== ks) set(cur); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const agora = volEm(ks, t);
  return (
    <div className="ws-lg">
      <div className="ws-lg-h">
        <span>{tx("Master volume over time")}</span>
        <span className="muted num">{ks.length ? `${agora > 0 ? "+" : ""}${agora.toFixed(1)} dB` : ""}</span>
        <span className="grow" />
        <button className="btn sm ghost" title={tx("A key at the playhead with the volume there")} onClick={() => set([...ks.filter((k) => Math.abs(k.t - t) > 0.02), { t: r2(t), db: r1(agora) }])}>{tx("Key here")}</button>
        {ks.length > 0 && <button className="btn sm ghost" title={tx("Remove every key: the master volume is flat again")} onClick={() => set([])}>{tx("Flat")}</button>}
      </div>
      <svg ref={sv} viewBox={`0 0 ${W} ${H}`} className="ws-lg-s" onPointerDown={(e) => { if (e.button === 0) { const p = ponto(e); if (e.altKey || e.detail > 1) return; seek(p.t); } }}
        onDoubleClick={(e) => { const p = ponto(e); set([...ks, { t: p.t, db: r1(volEm(ks, p.t)) }]); }}>
        <line x1={P} x2={W - P} y1={yDe(0)} y2={yDe(0)} className="zero" />
        <path d={linha} className="ln" />
        <line x1={xDe(Math.min(t, D))} x2={xDe(Math.min(t, D))} y1={0} y2={H} className="ag" />
        {ks.map((k, i) => <circle key={i} cx={xDe(k.t)} cy={yDe(k.db)} r={arr?.i === i ? 5 : 4} className="k" onPointerDown={(e) => arrasta(i, e)}
          onDoubleClick={(e) => { e.stopPropagation(); set(ks.filter((_, j) => j !== i)); }}><title>{`${k.t.toFixed(2)} s · ${k.db > 0 ? "+" : ""}${k.db} dB`}</title></circle>)}
      </svg>
      <div className="muted ws-lg-d">{tx("Double-click the line to add a key; drag a dot (Shift locks the direction); double-click a dot to remove it.")}</div>
    </div>
  );
}
