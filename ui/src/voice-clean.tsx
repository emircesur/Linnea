// ready voice (SoundCraft's voice chain and strip silence).
// - One button on a speech clip turns on a chain the mix plays (studio.rs voice_ready): low cut and presence (EQ), a gate
//   for the noise between words, a gentle compressor, a de-esser; each part can be turned off. Saved as clip.voice.
// - Silences: the quiet stretches inside the clip (below a level, longer than a length) are found from its waveform and
//   drawn as a list to listen to before anything changes; "Take out" splits the clip into pieces that close the gaps
//   (a short margin stays), and can pull the later sounds back by the same amount. One step of undo.
import { tx } from "./i18n";
import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { peaksOf, PEAKS_PER_S } from "./sound-lanes";

type Json = Record<string, any>;
const PARTS: [string, string][] = [["eq", "EQ (low cut and presence)"], ["gate", "Gate (noise between words)"], ["comp", "Compressor"], ["deesser", "De-esser (hard S)"]];

/** Quiet stretches of a clip, in seconds from the clip's start. */
export function silences(peaks: Float32Array, c: Json, limDb: number, minS: number): [number, number][] {
  const from = c.from || 0, len = c.len ?? peaks.length / PEAKS_PER_S - from;
  const lim = Math.pow(10, limDb / 20);
  const a = Math.floor(from * PEAKS_PER_S), b = Math.min(peaks.length, Math.ceil((from + len) * PEAKS_PER_S));
  const out: [number, number][] = [];
  let start = -1;
  for (let i = a; i <= b; i++) {
    const q = i < b && peaks[i] < lim;
    if (q && start < 0) start = i;
    if (!q && start >= 0) {
      const s0 = (start - a) / PEAKS_PER_S, s1 = (i - a) / PEAKS_PER_S;
      // only the gaps between sounds (not the silence before the first word or after the last)
      if (s1 - s0 >= minS && start > a && i < b) out.push([s0, s1]);
      start = -1;
    }
  }
  return out;
}

/** The clip in pieces without the silences (a margin `m` stays on each side); null when there is nothing to take out. */
export function withoutSilences(c: Json, sil: [number, number][], m = 0.12): { pieces: Json[]; removed: number } | null {
  const cut = sil.map(([a, b]) => [a + m, b - m] as [number, number]).filter(([a, b]) => b - a > 0.05);
  if (!cut.length) return null;
  const from = c.from || 0, total = c.len ?? Infinity;
  const pieces: Json[] = [];
  let pos = 0, removed = 0;
  const save = (a: number, b: number, i: number, last: boolean) => {
    const vol = (c.vol || []).filter((k: Json) => k.t >= a && k.t <= b).map((k: Json) => ({ ...k, t: Math.round((k.t - a) * 100) / 100 }));
    const p: Json = { ...c, id: `${c.id || "c"}-${i}`, from: Math.round((from + a) * 1000) / 1000, at: Math.round(((c.at || 0) + a - removed) * 1000) / 1000, vol: vol.length ? vol : undefined };
    if (b !== Infinity) p.len = Math.round((b - a) * 1000) / 1000; else if (c.len != null) p.len = Math.round((c.len - a) * 1000) / 1000; else delete p.len;
    if (c.dur) p.dur = Math.round((b !== Infinity ? b - a : c.dur - a) * 1000) / 1000;
    if (i > 0) delete p.fadeIn;
    if (!last) delete p.fadeOut;
    if (i > 0) p.name = `${c.name || tx("Sound")} (${i + 1})`;
    pieces.push(p);
  };
  cut.forEach(([a, b], i) => { save(pos, a, i, false); removed += b - a; pos = b; });
  save(pos, total, cut.length, true);
  return { pieces, removed };
}

export function VoiceReady({ clip, k, clips, save, seek, play, say }: { clip: Json; k: number; clips: Json[]; save: (c: Json[]) => void; seek: (t: number) => void; play: () => void; say: (s: string) => void }) {
  const v: Json | undefined = clip.voice;
  const enable = () => save(clips.map((x, i) => (i === k ? { ...x, voice: v ? undefined : { on: true } } : x)));
  const part = (p: string, on: boolean) => save(clips.map((x, i) => (i === k ? { ...x, voice: { ...v, [p]: on ? undefined : false } } : x)));
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [lim, setLim] = useState(-40), [min, setMin] = useState(0.45);
  const [together, setTogether] = useState(false);
  useEffect(() => { let live = true; setPeaks(null); if (clip.path) peaksOf(clip.path).then((p) => live && setPeaks(p)); return () => { live = false; }; }, [clip.path]);
  const sp = clip.speed || 1;
  const sil = peaks && Math.abs(sp - 1) < 1e-3 ? silences(peaks, clip, lim, min) : [];
  const strip = () => {
    const r = withoutSilences(clip, sil);
    if (!r) return;
    const end = (clip.at || 0) + (clip.len ?? 0);
    let rest = clips.filter((_, i) => i !== k);
    if (together) rest = rest.map((x) => ((x.at || 0) >= (clip.at || 0) + 0.01 && (clip.len == null || (x.at || 0) >= end - 0.01) ? { ...x, at: Math.max(0, Math.round(((x.at || 0) - r.removed) * 1000) / 1000) } : x));
    save([...rest.slice(0, k), ...r.pieces, ...rest.slice(k)]);
    say(tx("{0} silences taken out ({1} s): the clip is now {2} pieces. Ctrl+Z undoes.", sil.length, r.removed.toFixed(1), r.pieces.length));
  };
  return (
    <div className="ws-voice">
      <label className="ws-se-l"><input type="checkbox" checked={!!v} onChange={enable} /> <b>{tx("Ready voice")}</b></label>
      {v && <div className="ws-voice-p">{PARTS.map(([p, l]) => <label key={p}><input type="checkbox" checked={v[p] !== false} onChange={(e) => part(p, e.target.checked)} /> {tx(l)}</label>)}</div>}
      <div className="ws-voice-s">
        <div className="ws-voice-sh"><b>{tx("Silences inside the clip")}</b>
          <label title={tx("Quieter than this counts as silence")}><input type="number" className="input num" step={2} min={-70} max={-20} value={lim} onChange={(e) => setLim(+e.target.value || -40)} />dB</label>
          <label title={tx("Only gaps longer than this")}><input type="number" className="input num" step={0.05} min={0.15} max={3} value={min} onChange={(e) => setMin(Math.max(0.15, +e.target.value || 0.45))} />s</label>
        </div>
        {Math.abs(sp - 1) > 1e-3 ? <span className="muted">{tx("Only for clips at normal speed.")}</span>
          : !peaks ? <span className="muted">{tx("Reading…")}</span>
          : !sil.length ? <span className="muted">{tx("No silence like that inside this clip.")}</span>
          : <>
            <div className="ws-voice-l">{sil.map(([a, b], i) => (
              <button key={i} className="btn sm ghost" title={tx("Listen from just before it")} onClick={() => { seek(Math.max(0, (clip.at || 0) + a - 0.6)); play(); }}><Play />{((clip.at || 0) + a).toFixed(1)}s · {(b - a).toFixed(2)}s</button>
            ))}</div>
            <label className="ws-voice-j"><input type="checkbox" checked={together} onChange={(e) => setTogether(e.target.checked)} /> {tx("Pull the later sounds back too (the film's pictures do not move)")}</label>
            <button className="btn sm" onClick={strip}>{tx("Take out {0} silences ({1} s)", sil.length, sil.reduce((s, [a, b]) => s + Math.max(0, b - a - 0.24), 0).toFixed(1))}</button>
          </>}
      </div>
    </div>
  );
}
