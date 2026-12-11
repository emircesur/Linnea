// light outputs in the Render menu.
// - Animated GIF, WebP or PNG, or numbered PNG pictures: from the last recorded version (whole film or the selected
//   stretch), by the program (hub_anim), into the film's exports/ folder.
// - This frame as SVG: the second under the playhead redrawn as vector drawing (ws-vector).
// - Lottie: the selected stretch (or 3 s from the playhead) as a vector flip book a site plays; texts and pictures stay
//   out (a site writes its own text). All into exports/, which never counts as a change to the film.
import type { FilmPage } from "./page";
import { tx, DEC } from "./i18n";
import { useState } from "react";
import { tool } from "./api";
import { openRecordable, recordFrame, toSVG, toLottie } from "./svg-export";

type Json = any;
const vg = (x: number) => x.toFixed(1).replace(".", DEC);
const kb = (n: number) => (n > 1e6 ? `${vg(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

export function OutputsLight({ film, latest, run, url, getPage, W, H, t, range, dur, say, dismiss }: {
  film: string; latest: Json; run: (label: string, name: string, args: Json) => Promise<Json>; url: string; getPage: () => FilmPage | null; W: number; H: number; t: number;
  range: [number, number] | null; dur: number; say: (s: string) => void; dismiss: () => void;
}) {
  const [fmt, setFmt] = useState(() => { try { return localStorage.getItem("ws.anim.fmt") || "gif"; } catch { return "gif"; } });
  const [width, setWidth] = useState(480);
  const [fps, setFps] = useState(12);
  const [busy, setBusy] = useState("");
  const startS = range ? range[0] : 0, endS = range ? range[1] : dur;
  const anim = async () => {
    try { localStorage.setItem("ws.anim.fmt", fmt); } catch { /* private window */ }
    dismiss();
    const r = await run(tx("Animated picture ({0})", fmt.toUpperCase()), "hub_anim", { format: fmt, from: startS, to: endS, width: width, fps });
    if (r) say(tx("Saved: {0} ({1})", r.file.split("/").pop(), kb(r.bytes)));
  };
  const save = async (name: string, text: string) => tool("hub_2d", { film, export: { name, text } });
  const svg = async () => {
    if (!getPage()?.info?.renderOut) { say(tx("The preview is not ready")); return; }
    setBusy("svg");
    let g: { page: FilmPage; dismiss: () => void } | null = null;
    try {
      g = await openRecordable(url, W, H);
      const q = await recordFrame(g.page, t);
      const fams = new Set<string>();
      const join = (fs: any[]) => fs.forEach((f) => { if (f.k === "group") join(f.shapes); else if (f.k === "text") { const m = /\d(?:\.\d+)?px(?:\s*\/\s*\S+)?\s+(.+)$/.exec(f.font); m?.[1].split(",").forEach((x: string) => fams.add(x.replace(/["']/g, "").trim().toLowerCase())); } });
      join(q.shapes);
      const r = await save(`frame_${vg(t)}s.svg`, toSVG(q, await g.page.fontsUsed([...fams])));
      say(tx("Saved: {0} ({1}, {2} drawings)", r.file.split("/").pop(), kb(r.bytes), q.shapes.length) + (q.outside.length ? " · " + tx("left out: {0}", q.outside.join(", ")) : ""));
    } catch (e: any) { console.error("ws-outputs", e); say(e?.message || String(e)); }
    g?.dismiss();
    setBusy("");
  };
  const lottie = async () => {
    if (!getPage()?.info?.renderOut) { say(tx("The preview is not ready")); return; }
    const a = range ? range[0] : t, b = range ? range[1] : Math.min(dur, t + 3);
    const f = Math.min(fps, 24), n = Math.max(1, Math.round((b - a) * f));
    if (n > 240) { say(tx("Too long for a Lottie: choose up to {0} s (Shift+drag on the ruler)", Math.floor(240 / f))); return; }
    setBusy("lottie");
    let g: { page: FilmPage; dismiss: () => void } | null = null;
    try {
      g = await openRecordable(url, W, H);
      const qs = [];
      for (let i = 0; i < n; i++) qs.push(await recordFrame(g.page, a + i / f));
      const L = toLottie(qs, f, film);
      const r = await save(`${film}_${vg(a)}-${vg(b)}s.lottie.json`, JSON.stringify(L.json));
      say(tx("Saved: {0} ({1}, {2} frames)", r.file.split("/").pop(), kb(r.bytes), n) + (L.texts || L.images ? " · " + tx("texts and pictures left out ({0})", L.texts + L.images) : ""));
    } catch (e: any) { console.error("ws-outputs", e); say(e?.message || String(e)); }
    g?.dismiss();
    setBusy("");
  };
  return (
    <div className="ws-outputs" data-cmd-block="outputs-light">
      <b>{tx("Pictures and light animation")}</b>
      <div className="muted" style={{ fontSize: 11 }}>{range ? tx("The selected stretch: {0} to {1} s", vg(startS), vg(endS)) : tx("The whole film (Shift+drag on the ruler picks a stretch)")}</div>
      <div className="ws-outputs-l">
        <select className="select" value={fmt} onChange={(e) => setFmt(e.target.value)} title={tx("Kind of file")}>
          <option value="gif">GIF</option><option value="webp">WebP</option><option value="apng">{tx("Animated PNG")}</option><option value="png-seq">{tx("PNG pictures, one per frame")}</option>
        </select>
        <select className="select" value={width} onChange={(e) => setWidth(+e.target.value)} title={tx("Width")}>{[320, 480, 720, 1080].map((x) => <option key={x} value={x}>{x} px</option>)}</select>
        <select className="select" value={fps} onChange={(e) => setFps(+e.target.value)} title={tx("Pictures per second")}>{[8, 12, 15, 24, 30].map((x) => <option key={x} value={x}>{x} fps</option>)}</select>
      </div>
      <button className="btn sm" disabled={!latest} title={latest ? "" : tx("Record the film first: it is made from the last recorded version")} onClick={anim}>{tx("Make the animated picture")}</button>
      <div className="ws-outputs-l">
        <button className="btn sm ghost" disabled={!!busy} onClick={svg}>{busy === "svg" ? tx("Drawing…") : tx("This frame as SVG")}</button>
        <button className="btn sm ghost" disabled={!!busy} title={tx("A vector animation a site plays light (texts and pictures stay out)")} onClick={lottie}>{busy === "lottie" ? tx("Drawing…") : tx("Lottie for the site")}</button>
      </div>
    </div>
  );
}
