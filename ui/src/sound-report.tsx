// the sound report (SoundCraft's export report and stems). In the Sound
// panel: measure the film's mix (what the next render takes) or the last render: integrated loudness (LUFS), true peak,
// sample peak and loudness range, checked against the usual streaming target (-14 LUFS, true peak at most -1 dBTP). Optionally the
// stems: each kind of sound (voice, music, effects, ambience) written apart in audio/stems/ and measured, with how far
// the music sits under the voice (12 dB or more is a good rule). The measuring is done by the program (hub_sound_report).
import { tx } from "./i18n";
import { useState } from "react";
import { FolderOpen } from "lucide-react";
import { tool, Json } from "./api";
import { TIPOS } from "./sound-lanes";

const f1 = (v: any) => (typeof v === "number" ? v.toFixed(1) : "–");

export function RelatorioSom({ film, latest, say }: { film: string; latest?: Json; say: (s: string) => void }) {
  const [r, setR] = useState<Json | null>(null);
  const [qual, setQual] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [stems, setStems] = useState(false);
  const mede = async (file?: string) => {
    setOcupado(true);
    try { const x = await tool("hub_sound_report", { film, ...(file ? { file } : {}), stems: !file && stems }); setR(x); setQual(file ? tx("last render (v{0})", latest?.v) : tx("the film's mix")); }
    catch (e: any) { say(e.message); }
    setOcupado(false);
  };
  const m = r?.mix;
  const ok = (cond: boolean) => <span className={cond ? "ws-rel-ok" : "ws-rel-av"}>{cond ? "✓" : "!"}</span>;
  const fala = r?.stems?.fala?.lufs, mus = r?.stems?.musica?.lufs;
  return (
    <div className="ws-se ws-rel">
      <div className="ws-se-t">{tx("Sound report")}</div>
      <div className="ws-rel-b">
        <button className="btn sm" disabled={ocupado} onClick={() => mede()}>{ocupado ? tx("Measuring…") : tx("Measure the mix")}</button>
        {latest?.file && <button className="btn sm ghost" disabled={ocupado} onClick={() => mede(latest.file)}>{tx("Measure the last render")}</button>}
      </div>
      <label className="ws-rel-st"><input type="checkbox" checked={stems} onChange={(e) => setStems(e.target.checked)} /> {tx("Also write each kind apart (stems: voice, music, effects) in audio/stems")}</label>
      {m && <>
        <div className="muted" style={{ fontSize: 11.5 }}>{tx("Measured: {0}", qual)}</div>
        <table className="ws-rel-t"><tbody>
          <tr><td>{tx("Loudness")}</td><td className="num">{f1(m.lufs)} LUFS</td><td>{ok(m.lufs != null && Math.abs(m.lufs - r!.target) <= 1)} <span className="muted">{tx("target {0}", r!.target)}</span></td></tr>
          <tr><td>{tx("True peak")}</td><td className="num">{f1(m.true_peak)} dBTP</td><td>{ok(m.true_peak != null && m.true_peak <= -1)} <span className="muted">{tx("at most -1")}</span></td></tr>
          <tr><td>{tx("Sample peak")}</td><td className="num">{f1(m.peak)} dB</td><td /></tr>
          <tr><td>{tx("Loudness range")}</td><td className="num">{f1(m.lra)} LU</td><td /></tr>
        </tbody></table>
        {Object.keys(r!.stems || {}).length > 0 && <>
          <table className="ws-rel-t"><tbody>
            {(Object.entries(r!.stems as Json) as [string, Json][]).map(([k, v]) => (
              <tr key={k}><td><span className="ws-rel-c" style={{ background: TIPOS.find((x) => x[0] === k)?.[2] }} />{tx(TIPOS.find((x) => x[0] === k)?.[1] || k)}</td><td className="num">{f1(v.lufs)} LUFS</td><td className="num muted">{f1(v.true_peak)} dBTP</td></tr>
            ))}
          </tbody></table>
          {typeof fala === "number" && typeof mus === "number" && <div className="ws-rel-d">{ok(fala - mus >= 12)} {tx("Music {0} dB under the voice (12 or more is a good rule)", (fala - mus).toFixed(1))}</div>}
          <button className="btn sm ghost" onClick={() => tool("reveal", { path: (Object.values(r!.stems as Json)[0] as Json).file }).catch((e) => say(e.message))}><FolderOpen />{tx("Show the stems")}</button>
        </>}
      </>}
    </div>
  );
}
