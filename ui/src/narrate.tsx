// record the narration inside the editor. The microphone records from the playhead while
// the film plays (to speak on the picture; with headphones, so the film's sound does not go into the take), with a
// level meter. Stop: listen to it, then "Use it" puts it on the timeline as a speech clip at the second it started
// (a file in the film's vh2d/ folder), or "Discard". Esc stops.
import { tx, DEC } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { tool } from "./api";

type Json = Record<string, any>;
const r2 = (x: number) => Math.round(x * 100) / 100;

function base64(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(fr.error); fr.readAsDataURL(b); });
}

export function RecordNarration({ film, t, play, onStop, clips, saveClips, say, close }: {
  film: string; t: number; play: (from: number) => void; onStop: () => void; clips: Json[]; saveClips: (c: Json[]) => void; say: (s: string) => void; close: () => void;
}) {
  const [state, setState] = useState<"ready" | "counting" | "recording" | "done">("ready");
  const [count, setCount] = useState(0);
  const [level, setLevel] = useState(0);
  const [seg, setSeg] = useState(0);
  const [withFilm, setWithFilm] = useState(() => { try { return localStorage.getItem("ws.narrate.film") !== "0"; } catch { return true; } });
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const start = useRef(0);
  const deT = useRef(t);   // the second the take starts (the playhead moves while the film plays)
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const raf = useRef(0);
  const ctx = useRef<AudioContext | null>(null);
  const clean = () => {
    cancelAnimationFrame(raf.current);
    stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null;
    ctx.current?.close().catch(() => {}); ctx.current = null;
  };
  useEffect(() => () => { clean(); if (url) URL.revokeObjectURL(url); }, []);
  const starts = async () => {
    let s: MediaStream;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e: any) { say(tx("The microphone could not be opened: {0}", e?.message || String(e))); return; }
    stream.current = s;
    const ac = new AudioContext(); ctx.current = ac;
    const an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(s).connect(an);
    const buf = new Float32Array(an.fftSize);
    const measure = () => { an.getFloatTimeDomainData(buf); let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v)); setLevel(p); if (rec.current?.state === "recording") setSeg((performance.now() - start.current) / 1000); raf.current = requestAnimationFrame(measure); };
    measure();
    // 3, 2, 1: the film starts with the recording
    setState("counting");
    for (let i = 3; i > 0; i--) { setCount(i); await new Promise((r) => setTimeout(r, 600)); }
    const kind = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find((x) => MediaRecorder.isTypeSupported(x)) || "";
    const mr = new MediaRecorder(s, kind ? { mimeType: kind } : undefined);
    const partes: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) partes.push(e.data); };
    mr.onstop = () => { const b = new Blob(partes, { type: mr.mimeType || "audio/webm" }); setBlob(b); setUrl(URL.createObjectURL(b)); setState("done"); clean(); };
    rec.current = mr;
    start.current = performance.now();
    mr.start(250);
    setState("recording");
    deT.current = t;
    if (withFilm) play(t);
  };
  const finish = () => { if (rec.current?.state === "recording") rec.current.stop(); onStop(); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); if (state === "recording") finish(); else close(); } };
    window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true);
  }, [state]);
  const takeIt = async () => {
    if (!blob) return;
    try {
      const n = clips.filter((c) => /^Narration|^Narration/.test(c.name || "")).length + 1;
      const ext = blob.type.includes("ogg") ? "ogg" : "webm";
      const r = await tool("hub_2d", { film, upload: { name: `narration-${Date.now().toString(36)}.${ext}`, data: await base64(blob) } });
      saveClips([...clips, { id: "n" + Date.now().toString(36), file: r.src, name: `${tx("Narration")} ${n}`, at: r2(deT.current), kind: "voice", dur: r2(seg) }]);
      say(tx("Narration {0} placed at {1} s", n, deT.current.toFixed(1).replace(".", DEC)));
      close();
    } catch (e: any) { say(e.message); }
  };
  const db = level > 0 ? 20 * Math.log10(level) : -60;
  return (
    <div className="ws-narrate" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ws-narrate-h"><Mic size={14} /><b>{tx("Record the narration")}</b><span className="grow" /><button className="btn icon sm ghost" title={tx("Close (Esc)")} onClick={() => { finish(); close(); }}><X /></button></div>
      {state === "ready" && <>
        <div className="muted">{tx("From {0} s. Use headphones: the film's sound must not go into the microphone.", t.toFixed(1).replace(".", DEC))}</div>
        <label className="ws-narrate-op"><input type="checkbox" checked={withFilm} onChange={(e) => { setWithFilm(e.target.checked); try { localStorage.setItem("ws.narrate.film", e.target.checked ? "1" : "0"); } catch { /* private */ } }} /> {tx("Play the film while recording")}</label>
        <button className="btn primary sm" onClick={starts}><Mic />{tx("Record")}</button>
      </>}
      {state === "counting" && <div className="ws-narrate-count num">{count}</div>}
      {(state === "recording" || state === "counting") && <>
        <div className="ws-narrate-med"><i style={{ width: `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`, background: db > -3 ? "#e0604f" : db > -12 ? "#e9c23f" : "#3fcf6a" }} /></div>
        {state === "recording" && <div className="ws-narrate-l"><span className="ws-narrate-rec" /> <span className="num">{seg.toFixed(1).replace(".", DEC)} s</span>
          {db > -3 && <span className="muted">{tx("Too loud: move back a little")}</span>}
          <span className="grow" /><button className="btn sm" onClick={finish}><Square />{tx("Stop (Esc)")}</button></div>}
      </>}
      {state === "done" && <>
        <audio src={url} controls style={{ width: "100%" }} />
        <div className="ws-narrate-l">
          <button className="btn primary sm" onClick={takeIt}>{tx("Use it")}</button>
          <button className="btn sm ghost" onClick={() => { setBlob(null); setUrl(""); setSeg(0); setState("ready"); }}>{tx("Record again")}</button>
          <span className="grow" /><button className="btn sm ghost" onClick={close}>{tx("Discard")}</button>
        </div>
      </>}
    </div>
  );
}
