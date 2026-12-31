// a voice-over from a script, in the editor: write the lines (one per paragraph, [12.5] or [Marker] at a line's
// start places it), pick the voice (ElevenLabs, OpenAI or Piper offline) and Speak: each line becomes a voice clip
// on the timeline, one after the other (hub_voiceover). Lines already spoken the same way are kept, so changing one
// line only pays for that line. "On the beats" starts each line on the next beat of the music.
import { tx } from "./i18n";
import { useState } from "react";
import { AudioLines, X } from "lucide-react";
import type { Json } from "./api";

const load = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

export function VoiceOver({ film, t, clips, run, say, close }: {
  film: string; t: number; clips: Json[]; say: (s: string) => void; close: () => void;
  run: (label: string, name: string, args: Json) => Promise<Json | null>;
}) {
  // the script of the voice-over on the timeline, else the last one written here
  // (in the script's order, each with the second or marker it was given)
  const had = clips.filter((c) => c.vo && c.text).sort((a, b) => (a.run ?? 0) - (b.run ?? 0) || (a.line ?? a.at) - (b.line ?? b.at)).map((c) => (c.cue ? `${c.cue} ` : "") + (c.text as string)).join("\n\n");
  const [script, setScript] = useState(() => had || load(`ws.vo.${film}`, ""));
  const [provider, setProvider] = useState(() => load("ws.vo.provider", ""));
  const [voice, setVoice] = useState(() => load("ws.vo.voice", ""));
  const [lang, setLang] = useState(() => load("ws.vo.lang", ""));
  const [fromHere, setFromHere] = useState(false);
  const [onBeats, setOnBeats] = useState(false);
  const [busy, setBusy] = useState(false);
  // as the voice-over reads it: paragraphs when there is a blank line, else one per line
  const trimmed = script.replace(/\r\n/g, "\n").trim();
  const lines = (trimmed.includes("\n\n") ? trimmed.split("\n\n") : trimmed.split("\n")).filter((x) => x.trim()).length;
  const speak = async () => {
    keep(`ws.vo.${film}`, script); keep("ws.vo.provider", provider); keep("ws.vo.voice", voice); keep("ws.vo.lang", lang);
    setBusy(true);
    const r = await run(tx("Voice-over"), "hub_voiceover", { script, ...(provider ? { provider } : {}), ...(voice.trim() ? { voice: voice.trim() } : {}), ...(lang.trim() ? { lang: lang.trim() } : {}), ...(fromHere ? { at: Math.round(t * 100) / 100 } : {}), ...(onBeats ? { on_beats: true } : {}) });
    setBusy(false);
    if (!r) return;
    say(r.warning || tx("Voice-over: {0} lines on the timeline ({1} spoken, {2} kept)", r.clips?.length ?? 0, r.spoken ?? 0, r.kept ?? 0));
    if (!r.warning) close();
  };
  return (
    <div className="ws-narrate ws-vo" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ws-narrate-h"><AudioLines size={14} /><b>{tx("Voice-over from a script")}</b><span className="grow" /><button className="btn icon sm ghost" title={tx("Close (Esc)")} onClick={close}><X /></button></div>
      <textarea className="input" rows={7} style={{ fontFamily: "var(--font)", fontSize: 13 }} value={script} onChange={(e) => setScript(e.target.value)}
        placeholder={tx("One line per paragraph. [12.5] or [Marker name] at the start of a line places it there.")} />
      <div className="grid2">
        <div className="field"><label>{tx("Voice")}</label>
          <select className="select" value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="">{tx("Automatic")}</option><option value="elevenlabs">ElevenLabs</option><option value="openai">OpenAI</option><option value="piper">{tx("Piper (offline)")}</option>
          </select></div>
        <div className="field"><label>{tx("Language")}</label><input className="input" value={lang} placeholder="en, tr, de…" onChange={(e) => setLang(e.target.value)} /></div>
      </div>
      <div className="field">
        <label>{provider === "elevenlabs" ? tx("ElevenLabs voice ID") : tx("Voice ID or name")}</label>
        <input className="input" value={voice} onChange={(e) => setVoice(e.target.value)}
          placeholder={provider === "openai" ? "alloy, nova, verse…" : provider === "piper" ? "en_US-lessac-medium" : tx("For ElevenLabs, enter an ID here or in Settings")} />
      </div>
      <label className="ws-narrate-op"><input type="checkbox" checked={fromHere} onChange={(e) => setFromHere(e.target.checked)} /> {tx("Start at the playhead ({0} s)", t.toFixed(1))}</label>
      <label className="ws-narrate-op"><input type="checkbox" checked={onBeats} onChange={(e) => setOnBeats(e.target.checked)} /> {tx("Start each line on the next beat")}</label>
      <div className="ws-narrate-l"><span className="muted">{tx("{0} lines; the earlier voice-over is replaced", lines)}</span><span className="grow" />
        <button className="btn primary sm" disabled={busy || !script.trim()} onClick={speak}><AudioLines />{busy ? tx("Speaking…") : tx("Speak")}</button></div>
    </div>
  );
}
