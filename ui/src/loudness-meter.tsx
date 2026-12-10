// the sound meter beside the timeline, after FilmCraft's panels/meters.rs (
// 6.5): two bars (left, right) with the peak held, and the loudness numbers of the sound that is playing, measured here
// as ITU-R BS.1770 says: K filter (shelf at 1682 Hz +4 dB, high-pass at 38 Hz), blocks of 100 ms, momentary = 400 ms,
// short = 3 s, integrated = the 400 ms windows of all that played, gated at -70 LUFS and at 10 LU under their mean.
// TP here is the highest sample (not oversampled), so it can read a little under the true peak.
// Only what really played counts, in one run: a jump to another second starts the count again.
// The film's <audio> goes through Web Audio only after the first Play (the browser lets sound start only after a click).
import { tx, DEC } from "./i18n";
import { useEffect, useRef, useState } from "react";

type Leitura = { m: number; s: number; i: number; tp: number; pk: [number, number]; hold: [number, number] };
const VAZIO: Leitura = { m: -Infinity, s: -Infinity, i: -Infinity, tp: -Infinity, pk: [-Infinity, -Infinity], hold: [-Infinity, -Infinity] };
const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const lufs = (ms: number) => (ms > 0 ? -0.691 + 10 * Math.log10(ms) : -Infinity);
const fmt = (v: number) => (isFinite(v) ? v.toFixed(1).replace(".", DEC) : "—");
export const ALVO = -14, PICO = -1;

// one graph per audio element (a media element can be routed into Web Audio only once)
const GRAFOS = new WeakMap<HTMLAudioElement, { ctx: AudioContext; ouvir: (f: (b: number[][]) => void) => () => void }>();
function grafoDe(a: HTMLAudioElement) {
  let g = GRAFOS.get(a);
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
  const mudo = ctx.createGain(); mudo.gain.value = 0;
  mix.connect(proc); proc.connect(mudo); mudo.connect(ctx.destination);
  const quem = new Set<(b: number[][]) => void>();
  proc.onaudioprocess = (ev) => { const ch = [0, 1, 2, 3].map((i) => Array.from(ev.inputBuffer.getChannelData(i))); quem.forEach((f) => f(ch)); };
  g = { ctx, ouvir: (f) => { quem.add(f); return () => quem.delete(f); } };
  GRAFOS.set(a, g);
  return g;
}

export function Medidor({ audio, t, playing }: { audio: React.RefObject<HTMLAudioElement>; t: number; playing: boolean }) {
  const [l, setL] = useState<Leitura>(VAZIO);
  const st = useRef({ blocos: [] as number[], acc: [0, 0], n: 0, por: 4800, tp: -Infinity, pk: [0, 0], hold: [-Infinity, -Infinity], holdT: [0, 0], ultimoT: 0 });
  const zera = () => { st.current = { ...st.current, blocos: [], acc: [0, 0], n: 0, tp: -Infinity, pk: [0, 0], hold: [-Infinity, -Infinity] }; setL(VAZIO); };
  // a jump (more than half a second away from where the sound was) starts the count again
  useEffect(() => { const d = Math.abs(t - st.current.ultimoT); st.current.ultimoT = t; if (!playing && d > 0.5) zera(); }, [t, playing]);
  useEffect(() => {
    const a = audio.current;
    if (!a || !playing) return;
    let off = () => {};
    try {
      const g = grafoDe(a);
      g.ctx.resume().catch(() => {});
      const S = st.current;
      S.por = Math.round(g.ctx.sampleRate / 10);
      off = g.ouvir((ch) => {
        for (let i = 0; i < ch[0].length; i++) {
          S.acc[0] += ch[2][i] * ch[2][i]; S.acc[1] += ch[3][i] * ch[3][i];
          const p0 = Math.abs(ch[0][i]), p1 = Math.abs(ch[1][i]);
          if (p0 > S.pk[0]) S.pk[0] = p0; if (p1 > S.pk[1]) S.pk[1] = p1;
          if (++S.n >= S.por) { S.blocos.push((S.acc[0] + S.acc[1]) / S.n); S.acc = [0, 0]; S.n = 0; }
        }
      });
    } catch { /* no Web Audio: the meter stays empty */ }
    let raf = 0, ultimo = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - ultimo < 100) return;
      ultimo = now;
      const S = st.current, b = S.blocos;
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
  const marcas = [0, -6, -12, -18, -24, -36, -48];
  return (
    <div className="ws-medidor" title={tx("Loudness of what is playing (BS.1770). Target: {0} LUFS, peak {1} dB", ALVO, PICO)}>
      <div className="ws-med-barras">
        <div className="ws-med-escala">{marcas.map((m) => <span key={m} style={{ bottom: y(m) }}>{m}</span>)}</div>
        {[0, 1].map((c) => (
          <div key={c} className="ws-med-barra">
            <i style={{ height: y(l.pk[c]) }} className={l.pk[c] > PICO ? "alto" : ""} />
            {isFinite(l.hold[c]) && <b style={{ bottom: y(l.hold[c]) }} className={l.hold[c] > PICO ? "alto" : ""} />}
            <em style={{ bottom: y(PICO) }} />
          </div>
        ))}
      </div>
      <div className="ws-med-num num">
        <span>M</span><b>{fmt(l.m)}</b>
        <span>S</span><b>{fmt(l.s)}</b>
        <span>I</span><b className={isFinite(l.i) ? (Math.abs(l.i - ALVO) <= 1 ? "bom" : "longe") : ""}>{fmt(l.i)}</b>
        <span>TP</span><b className={l.tp > PICO ? "alto" : ""}>{fmt(l.tp)}</b>
        <span />
        <small>{tx("target {0}", ALVO)}</small>
      </div>
    </div>
  );
}
