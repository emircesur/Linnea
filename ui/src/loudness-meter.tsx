// the sound meter beside the timeline, after FilmCraft's panels/meters.rs (
// 6.5): two bars (left, right) with the peak held, and the loudness numbers of the sound that is playing, measured here
// as ITU-R BS.1770 says: K filter (shelf at 1682 Hz +4 dB, high-pass at 38 Hz), blocks of 100 ms, momentary = 400 ms,
// short = 3 s, integrated = the 400 ms windows of all that played, gated at -70 LUFS and at 10 LU under their mean.
// TP here is the highest sample (not oversampled), so it can read a little under the true peak.
// Only what really played counts, in one run: a jump to another second starts the count again.
// The film's <audio> goes through Web Audio only after the first Play (the browser lets sound start only after a click).
import { tx, DEC } from "./i18n";
import { useEffect, useRef, useState } from "react";

type Reading = { m: number; s: number; i: number; tp: number; pk: [number, number]; hold: [number, number] };
const EMPTY: Reading = { m: -Infinity, s: -Infinity, i: -Infinity, tp: -Infinity, pk: [-Infinity, -Infinity], hold: [-Infinity, -Infinity] };
const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const lufs = (ms: number) => (ms > 0 ? -0.691 + 10 * Math.log10(ms) : -Infinity);
const fmt = (v: number) => (isFinite(v) ? v.toFixed(1).replace(".", DEC) : "—");
export const TARGET = -14, PEAK = -1;

// one graph per audio element (a media element can be routed into Web Audio only once)
const GRAPHS = new WeakMap<HTMLAudioElement, { ctx: AudioContext; listen: (f: (b: number[][]) => void) => () => void }>();
function graphOf(a: HTMLAudioElement) {
  let g = GRAPHS.get(a);
  if (g) return g;
  const ctx = new AudioContext();
  const src = ctx.createMediaElementSource(a);
  src.connect(ctx.destination);   // the sound still reaches the speakers as before
  const sep = ctx.createChannelSplitter(2), mix = ctx.createChannelMerger(4);
  src.connect(sep);
  const kf = (canal: number) => {
    const shelf = ctx.createBiquadFilter(); shelf.type = "highshelf"; shelf.frequency.value = 1681.97; shelf.gain.value = 4;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 38.13; hp.Q.value = 0.5;
    sep.connect(shelf, canal); shelf.connect(hp); hp.connect(mix, 0, 2 + canal);
    sep.connect(mix, canal, canal);
  };
  kf(0); kf(1);
  const proc = ctx.createScriptProcessor(2048, 4, 1);
  const mute = ctx.createGain(); mute.gain.value = 0;
  mix.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
  const who = new Set<(b: number[][]) => void>();
  proc.onaudioprocess = (ev) => { const ch = [0, 1, 2, 3].map((i) => Array.from(ev.inputBuffer.getChannelData(i))); who.forEach((f) => f(ch)); };
  g = { ctx, listen: (f) => { who.add(f); return () => who.delete(f); } };
  GRAPHS.set(a, g);
  return g;
}

export function Meter({ audio, t, playing }: { audio: React.RefObject<HTMLAudioElement>; t: number; playing: boolean }) {
  const [l, setL] = useState<Reading>(EMPTY);
  const st = useRef({ blocks: [] as number[], acc: [0, 0], n: 0, store: 4800, tp: -Infinity, pk: [0, 0], hold: [-Infinity, -Infinity], holdT: [0, 0], lastT: 0 });
  const reset = () => { st.current = { ...st.current, blocks: [], acc: [0, 0], n: 0, tp: -Infinity, pk: [0, 0], hold: [-Infinity, -Infinity] }; setL(EMPTY); };
  // a jump (more than half a second away from where the sound was) starts the count again
  useEffect(() => { const d = Math.abs(t - st.current.lastT); st.current.lastT = t; if (!playing && d > 0.5) reset(); }, [t, playing]);
  useEffect(() => {
    const a = audio.current;
    if (!a || !playing) return;
    let off = () => {};
    try {
      const g = graphOf(a);
      g.ctx.resume().catch(() => {});
      const S = st.current;
      S.store = Math.round(g.ctx.sampleRate / 10);
      off = g.listen((ch) => {
        for (let i = 0; i < ch[0].length; i++) {
          S.acc[0] += ch[2][i] * ch[2][i]; S.acc[1] += ch[3][i] * ch[3][i];
          const p0 = Math.abs(ch[0][i]), p1 = Math.abs(ch[1][i]);
          if (p0 > S.pk[0]) S.pk[0] = p0; if (p1 > S.pk[1]) S.pk[1] = p1;
          if (++S.n >= S.store) { S.blocks.push((S.acc[0] + S.acc[1]) / S.n); S.acc = [0, 0]; S.n = 0; }
        }
      });
    } catch { /* no Web Audio: the meter stays empty */ }
    let raf = 0, last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 100) return;
      last = now;
      const S = st.current, b = S.blocks;
      const media = (k: number) => (b.length >= k ? b.slice(-k).reduce((x, y) => x + y, 0) / k : -1);
      const m = lufs(media(4)), s = lufs(media(30));
      // integrated: 400 ms windows every 100 ms, gated
      const jan: number[] = [];
      for (let i = 3; i < b.length; i++) jan.push((b[i] + b[i - 1] + b[i - 2] + b[i - 3]) / 4);
      const abs = jan.filter((x) => lufs(x) > -70);
      let i = -Infinity;
      if (abs.length) { const rel = lufs(abs.reduce((x, y) => x + y, 0) / abs.length) - 10; const ok = abs.filter((x) => lufs(x) > rel); if (ok.length) i = lufs(ok.reduce((x, y) => x + y, 0) / ok.length); }
      const pk: [number, number] = [db(S.pk[0]), db(S.pk[1])];
      S.tp = Math.max(S.tp, pk[0], pk[1]);
      for (const c of [0, 1]) { if (pk[c] >= S.hold[c] || now - S.holdT[c] > 1500) { S.hold[c] = pk[c]; S.holdT[c] = now; } }
      S.pk = [0, 0];
      setL({ m, s, i, tp: S.tp, pk, hold: [S.hold[0], S.hold[1]] });
    };
    raf = requestAnimationFrame(tick);
    return () => { off(); cancelAnimationFrame(raf); };
  }, [playing, audio]);
  // the bars: -60 dB at the bottom, +3 at the top
  const y = (v: number) => `${Math.max(0, Math.min(100, ((Math.max(-60, v) + 60) / 63) * 100))}%`;
  const flags = [0, -6, -12, -18, -24, -36, -48];
  return (
    <div className="ws-meter" title={tx("Loudness of what is playing (BS.1770). Target: {0} LUFS, peak {1} dB", TARGET, PEAK)}>
      <div className="ws-med-bars">
        <div className="ws-med-scale">{flags.map((m) => <span key={m} style={{ bottom: y(m) }}>{m}</span>)}</div>
        {[0, 1].map((c) => (
          <div key={c} className="ws-med-bar">
            <i style={{ height: y(l.pk[c]) }} className={l.pk[c] > PEAK ? "alto" : ""} />
            {isFinite(l.hold[c]) && <b style={{ bottom: y(l.hold[c]) }} className={l.hold[c] > PEAK ? "alto" : ""} />}
            <em style={{ bottom: y(PEAK) }} />
          </div>
        ))}
      </div>
      <div className="ws-med-num num">
        <span>M</span><b>{fmt(l.m)}</b>
        <span>S</span><b>{fmt(l.s)}</b>
        <span>I</span><b className={isFinite(l.i) ? (Math.abs(l.i - TARGET) <= 1 ? "good" : "far") : ""}>{fmt(l.i)}</b>
        <span>TP</span><b className={l.tp > PEAK ? "alto" : ""}>{fmt(l.tp)}</b>
        <span />
        <small>{tx("target {0}", TARGET)}</small>
      </div>
    </div>
  );
}
