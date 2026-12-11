// the spoken text.
// A tab in the left panel with what the film says, phrase by phrase and word by word: the word being said lights up,
// a click takes the playhead to it, a search finds a word. The text comes, in this order, from the film's own times
// (window.TIMINGS of films made with the film template: the narration measured by Whisper), from the film's words file (Linnea's transcript)
// or from the caption layers. Out of it: the captions as an .srt file (download or copy), one caption per phrase or
// split every N words. Nothing in the film changes.
import type { FilmPage } from "./page";
import { tx } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, RefreshCw, Search, Upload } from "lucide-react";
import { fileUrl } from "./api";

type Json = Record<string, any>;
export type Word = { w: string; s: number; e: number };
export type Phrase = { t0: number; t1: number; text: string; words: Word[] };

const num = (x: any) => (typeof x === "number" && isFinite(x) ? x : NaN);
/** words of a flat list ({w|word|text, s|start, e|end} or [s, e, w]) */
function wordsOf(arr: any[]): Word[] {
  const out: Word[] = [];
  for (const w of arr || []) {
    const p = Array.isArray(w) ? { s: num(w[0]), e: num(w[1]), w: String(w[2] ?? "") } : { s: num(w.s ?? w.start), e: num(w.e ?? w.end), w: String(w.w ?? w.word ?? w.text ?? "") };
    if (isFinite(p.s) && isFinite(p.e) && p.w.trim()) out.push({ w: p.w.trim(), s: p.s, e: p.e });
  }
  return out.sort((a, b) => a.s - b.s);
}
/** flat words into phrases: a phrase ends at . ? ! or at a pause longer than 0.7 s */
export function phrasesOf(ps: Word[]): Phrase[] {
  const out: Phrase[] = [];
  let cur: Word[] = [];
  const dismiss = () => { if (cur.length) out.push({ t0: cur[0].s, t1: cur[cur.length - 1].e, text: cur.map((p) => p.w).join(" "), words: cur }); cur = []; };
  ps.forEach((p, i) => {
    if (cur.length && p.s - cur[cur.length - 1].e > 0.7) dismiss();
    cur.push(p);
    if (/[.?!…]["”')]*$/.test(p.w) || i === ps.length - 1) dismiss();
  });
  return out;
}

/** The film's spoken text and where it came from. */
export async function loadSpoken(page: FilmPage | null, info: Json, items2d: Json[]): Promise<{ phrases: Phrase[]; font: string }> {
  try {
    const T = page ? await page.timings() : null;
    const list = Array.isArray(T) ? T : T && typeof T === "object" ? Object.keys(T).sort((a, b) => +a - +b).map((k) => T[k]) : null;
    if (list?.length && list.some((f: Json) => f?.words?.length)) {
      const phrases = list.filter((f: Json) => f?.words?.length).map((f: Json) => {
        const ps = wordsOf(f.words);
        return { t0: num(f.start) >= 0 ? f.start : ps[0].s, t1: num(f.end) >= 0 ? f.end : ps[ps.length - 1].e, text: ps.map((p) => p.w).join(" "), words: ps };
      });
      return { phrases, font: tx("the narration times of the film") };
    }
  } catch { /* the page may not be ready */ }
  if (info?.words) {
    try {
      const v = await (await fetch(fileUrl(info.words, Date.now()))).json();
      const ps = wordsOf(Array.isArray(v) ? v : v.words || []);
      if (ps.length) return { phrases: phrasesOf(ps), font: tx("the film's transcript") };
    } catch { /* unreadable */ }
  }
  const leg = (items2d || []).filter((x) => x.kind === "text" && (x.caption || x.captions || x.group === "captions") && x.text).sort((a, b) => (a.t0 || 0) - (b.t0 || 0));
  if (leg.length) return { phrases: leg.map((x) => ({ t0: x.t0 || 0, t1: x.t1 ?? (x.t0 || 0) + 2, text: String(x.text).replace(/\s+/g, " "), words: [] })), font: tx("the caption layers") };
  return { phrases: [], font: "" };
}

const srtT = (s: number) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n: number, k = 2) => String(n).padStart(k, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
/** an .srt (or .vtt) file into captions: [{t0, t1, text}]. */
export function loadSrt(s: string): { t0: number; t1: number; text: string }[] {
  const seg = (h: string) => { const m = h.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/); return m ? (+(m[1] || 0)) * 3600 + +m[2] * 60 + +m[3] + +m[4] / 10 ** m[4].length : NaN; };
  const out: { t0: number; t1: number; text: string }[] = [];
  for (const block of s.replace(/^﻿/, "").replace(/\r/g, "").split(/\n\s*\n/)) {
    const ls = block.split("\n").map((x) => x.trim()).filter(Boolean);
    const i = ls.findIndex((x) => x.includes("-->"));
    if (i < 0) continue;
    const [a, b] = ls[i].split("-->");
    const t0 = seg(a), t1 = seg(b.split(/\s+/).filter(Boolean)[0] || "");
    const text = ls.slice(i + 1).join("\n").replace(/<[^>]+>/g, "").trim();
    if (isFinite(t0) && isFinite(t1) && t1 > t0 && text) out.push({ t0, t1, text });
  }
  return out;
}
/** The captions as an .srt: one per phrase, or every `n` words when the phrase has its words. */
export function srtOf(phrases: Phrase[], n0 = 0): string {
  const blocks: [number, number, string][] = [];
  for (const f of phrases) {
    if (n0 > 0 && f.words.length > n0) {
      let n = n0;
      for (let i = 0; i < f.words.length; i += n) {
        // a lone last word joins the caption before it
        if (f.words.length - (i + n) === 1) n = n + 1;
        const g = f.words.slice(i, i + n);
        const end = i + n < f.words.length ? f.words[i + n].s : f.t1;
        blocks.push([g[0].s, Math.max(g[g.length - 1].e, end), g.map((p) => p.w).join(" ")]);
      }
    } else blocks.push([f.t0, f.t1, f.text]);
  }
  return blocks.map(([a, b, s], i) => `${i + 1}\n${srtT(a)} --> ${srtT(Math.max(b, a + 0.3))}\n${s}\n`).join("\n");
}

export function TextSpoken({ getPage, info, items2d, t, seek, say, name, onImport }: { getPage: () => FilmPage | null; info: Json; items2d: Json[]; t: number; seek: (t: number) => void; say: (s: string) => void; name: string; onImport?: (c: { t0: number; t1: number; text: string }[]) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const bringSrt = (f: File) => f.text().then((s) => {
    const c = loadSrt(s);
    if (!c.length) { say(tx("No captions found in {0}", f.name)); return; }
    onImport?.(c);
  });
  const [data, setData] = useState<{ phrases: Phrase[]; font: string } | null>(null);
  const [q, setQ] = useState("");
  const [n, setN] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const le = () => loadSpoken(getPage(), info, items2d).then(setData);
  useEffect(() => { le(); const id = setTimeout(le, 2500); return () => clearTimeout(id); }, [info?.id]);
  const phrases = data?.phrases || [];
  const found = useMemo(() => { const k = q.trim().toLowerCase(); return k ? phrases.filter((f) => f.text.toLowerCase().includes(k)).length : 0; }, [q, phrases]);
  const now = phrases.findIndex((f) => t >= f.t0 && t < f.t1);
  // the phrase being said stays in view
  useEffect(() => { if (now < 0) return; const el = list.current?.querySelector(`[data-f="${now}"]`) as HTMLElement | null; el?.scrollIntoView({ block: "nearest" }); }, [now]);
  const srt = () => srtOf(phrases, n);
  const low = () => {
    const b = new Blob(["﻿" + srt().replace(/\n/g, "\r\n")], { type: "application/x-subrip" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${name || "captions"}.srt`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say(tx("Captions saved as {0}.srt (in Downloads)", name || "captions"));
  };
  const flag = (s: string) => {
    const k = q.trim(); if (!k) return s;
    const i = s.toLowerCase().indexOf(k.toLowerCase()); if (i < 0) return s;
    return <>{s.slice(0, i)}<mark>{s.slice(i, i + k.length)}</mark>{s.slice(i + k.length)}</>;
  };
  return (
    <div className="ws-spoken">
      <div className="ws-spoken-top">
        <label className="ws-spoken-q"><Search size={14} /><input className="input" placeholder={tx("Find a word")} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {q.trim() && <span className="muted">{tx("{0} phrase(s)", found)}</span>}
        <button className="btn icon sm ghost" title={tx("Read the text again")} onClick={() => { le(); say(tx("Spoken text read again")); }}><RefreshCw /></button>
      </div>
      {!data ? <p className="muted">{tx("Reading…")}</p> : !phrases.length ? (
        <p className="muted ws-spoken-v">{tx("This film has no spoken text yet: no narration times, no transcript and no caption layers. \"Captions\" in the timeline makes them from the voice.")}</p>
      ) : <>
        <div className="muted ws-spoken-f">{tx("{0} phrases, from {1}. Click a word to go to it.", phrases.length, data.font)}</div>
        <div className="ws-spoken-l" ref={list}>
          {phrases.map((f, i) => {
            const k = q.trim().toLowerCase();
            if (k && !f.text.toLowerCase().includes(k)) return null;
            return (
              <div key={i} data-f={i} className={`ws-spoken-fr${i === now ? " on" : ""}`}>
                <button className="ws-spoken-tc num" onClick={() => seek(f.t0 + 0.01)}>{f.t0.toFixed(1)}s</button>
                <span className="ws-spoken-tx">{f.words.length && !k
                  ? f.words.map((p, j) => <span key={j} className={t >= p.s && t < p.e ? "w on" : t >= p.e ? "w said" : "w"} onClick={() => seek(p.s + 0.01)}>{p.w} </span>)
                  : flag(f.text)}</span>
              </div>
            );
          })}
        </div>
        <div className="ws-spoken-srt">
          <label title={tx("Words per caption (0 = one caption per phrase)")}>{tx("Words per caption")}
            <select className="select" value={n} onChange={(e) => setN(+e.target.value)}>
              {[0, 3, 4, 5, 6, 8].map((v) => <option key={v} value={v}>{v === 0 ? tx("Whole phrase") : v}</option>)}
            </select>
          </label>
          <button className="btn sm" onClick={low} title={tx("The captions as an .srt file, for YouTube, Instagram or a video editor")}><Download />{tx("Save .srt")}</button>
          <button className="btn sm ghost" onClick={() => { navigator.clipboard.writeText(srt()).then(() => say(tx("Captions copied as .srt"))).catch((e) => say(String(e))); }}><Copy />{tx("Copy")}</button>
        </div>
      </>}
      {onImport && <div className="ws-spoken-srt">
        <input ref={file} type="file" accept=".srt,.vtt,text/plain" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) bringSrt(f); e.target.value = ""; }} />
        <button className="btn sm ghost" title={tx("Captions from an .srt or .vtt file (made elsewhere, or corrected): they become the film's caption layers")} onClick={() => file.current?.click()}><Upload />{tx("Bring an .srt…")}</button>
      </div>}
    </div>
  );
}
