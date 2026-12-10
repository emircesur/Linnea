// light outputs in the Render menu.
// - Animated GIF, WebP or PNG, or numbered PNG pictures: from the last recorded version (whole film or the selected
//   stretch), by the program (hub_anim), into the film's exports/ folder.
// - This frame as SVG: the second under the playhead redrawn as vector drawing (ws-vetor).
// - Lottie: the selected stretch (or 3 s from the playhead) as a vector flip book a site plays; texts and pictures stay
//   out (a site writes its own text). All into exports/, which never counts as a change to the film.
import { tx, DEC } from "./i18n";
import { useState } from "react";
import { tool } from "./api";
import { abreGravavel, gravaQuadro, paraSVG, paraLottie } from "./svg-export";

type Json = any;
const vg = (x: number) => x.toFixed(1).replace(".", DEC);
const kb = (n: number) => (n > 1e6 ? `${vg(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** The film's own letters, put inside the SVG (only the families its texts use), so it looks the same anywhere. */
async function fontesUsadas(win: any, familias: Set<string>): Promise<string> {
  const out: string[] = [];
  const limpa = (s: string) => s.replace(/["']/g, "").trim().toLowerCase();
  for (const sh of [...win.document.styleSheets]) {
    let regras: any[] = [];
    try { regras = [...sh.cssRules]; } catch { continue; }
    for (const r of regras) {
      if (r.constructor?.name !== "CSSFontFaceRule" && r.type !== 5) continue;
      const fam = limpa(r.style.getPropertyValue("font-family"));
      if (!familias.has(fam)) continue;
      const m = /url\(["']?([^"')]+)["']?\)/.exec(r.style.getPropertyValue("src"));
      if (!m) continue;
      try {
        const url = new URL(m[1], sh.href || win.document.baseURI).href;
        const b = await (await fetch(url)).blob();
        const d = await new Promise<string>((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.readAsDataURL(b); });
        out.push(`@font-face{font-family:'${r.style.getPropertyValue("font-family").replace(/["']/g, "")}';src:url(${d});font-weight:${r.style.getPropertyValue("font-weight") || "normal"};font-style:${r.style.getPropertyValue("font-style") || "normal"}}`);
      } catch { /* that letter stays as the system's */ }
    }
  }
  return out.join("");
}

export function SaidasLeves({ film, latest, run, win, t, range, dur, say, fecha }: {
  film: string; latest: Json; run: (label: string, name: string, args: Json) => Promise<Json>; win: () => any; t: number;
  range: [number, number] | null; dur: number; say: (s: string) => void; fecha: () => void;
}) {
  const [fmt, setFmt] = useState(() => { try { return localStorage.getItem("ws.anim.fmt") || "gif"; } catch { return "gif"; } });
  const [larg, setLarg] = useState(480);
  const [fps, setFps] = useState(12);
  const [ocupado, setOcupado] = useState("");
  const de = range ? range[0] : 0, ate = range ? range[1] : dur;
  const anim = async () => {
    try { localStorage.setItem("ws.anim.fmt", fmt); } catch { /* private window */ }
    fecha();
    const r = await run(tx("Animated picture ({0})", fmt.toUpperCase()), "hub_anim", { format: fmt, from: de, to: ate, width: larg, fps });
    if (r) say(tx("Saved: {0} ({1})", r.file.split("/").pop(), kb(r.bytes)));
  };
  const salva = async (name: string, text: string) => tool("hub_2d", { film, export: { name, text } });
  const svg = async () => {
    const w = win(); if (!w?.renderOut) { say(tx("The preview is not ready")); return; }
    setOcupado("svg");
    let g: { win: any; fecha: () => void } | null = null;
    try {
      g = await abreGravavel(w.location.href);
      const q = await gravaQuadro(g.win, t);
      const fams = new Set<string>();
      const junta = (fs: any[]) => fs.forEach((f) => { if (f.k === "grupo") junta(f.formas); else if (f.k === "text") { const m = /\d(?:\.\d+)?px(?:\s*\/\s*\S+)?\s+(.+)$/.exec(f.font); m?.[1].split(",").forEach((x: string) => fams.add(x.replace(/["']/g, "").trim().toLowerCase())); } });
      junta(q.formas);
      const r = await salva(`quadro_${vg(t)}s.svg`, paraSVG(q, await fontesUsadas(g.win, fams)));
      say(tx("Saved: {0} ({1}, {2} drawings)", r.file.split("/").pop(), kb(r.bytes), q.formas.length) + (q.fora.length ? " · " + tx("left out: {0}", q.fora.join(", ")) : ""));
    } catch (e: any) { console.error("ws-saidas", e); say(e?.message || String(e)); }
    g?.fecha();
    setOcupado("");
  };
  const lottie = async () => {
    const w = win(); if (!w?.renderOut) { say(tx("The preview is not ready")); return; }
    const a = range ? range[0] : t, b = range ? range[1] : Math.min(dur, t + 3);
    const f = Math.min(fps, 24), n = Math.max(1, Math.round((b - a) * f));
    if (n > 240) { say(tx("Too long for a Lottie: choose up to {0} s (Shift+drag on the ruler)", Math.floor(240 / f))); return; }
    setOcupado("lottie");
    let g: { win: any; fecha: () => void } | null = null;
    try {
      g = await abreGravavel(w.location.href);
      const qs = [];
      for (let i = 0; i < n; i++) qs.push(await gravaQuadro(g.win, a + i / f));
      const L = paraLottie(qs, f, film);
      const r = await salva(`${film}_${vg(a)}-${vg(b)}s.lottie.json`, JSON.stringify(L.json));
      say(tx("Saved: {0} ({1}, {2} frames)", r.file.split("/").pop(), kb(r.bytes), n) + (L.textos || L.imagens ? " · " + tx("texts and pictures left out ({0})", L.textos + L.imagens) : ""));
    } catch (e: any) { console.error("ws-saidas", e); say(e?.message || String(e)); }
    g?.fecha();
    setOcupado("");
  };
  return (
    <div className="ws-saidas" data-cmd-bloco="saidas-leves">
      <b>{tx("Pictures and light animation")}</b>
      <div className="muted" style={{ fontSize: 11 }}>{range ? tx("The selected stretch: {0} to {1} s", vg(de), vg(ate)) : tx("The whole film (Shift+drag on the ruler picks a stretch)")}</div>
      <div className="ws-saidas-l">
        <select className="select" value={fmt} onChange={(e) => setFmt(e.target.value)} title={tx("Kind of file")}>
          <option value="gif">GIF</option><option value="webp">WebP</option><option value="apng">{tx("Animated PNG")}</option><option value="png-seq">{tx("PNG pictures, one per frame")}</option>
        </select>
        <select className="select" value={larg} onChange={(e) => setLarg(+e.target.value)} title={tx("Width")}>{[320, 480, 720, 1080].map((x) => <option key={x} value={x}>{x} px</option>)}</select>
        <select className="select" value={fps} onChange={(e) => setFps(+e.target.value)} title={tx("Pictures per second")}>{[8, 12, 15, 24, 30].map((x) => <option key={x} value={x}>{x} fps</option>)}</select>
      </div>
      <button className="btn sm" disabled={!latest} title={latest ? "" : tx("Record the film first: it is made from the last recorded version")} onClick={anim}>{tx("Make the animated picture")}</button>
      <div className="ws-saidas-l">
        <button className="btn sm ghost" disabled={!!ocupado} onClick={svg}>{ocupado === "svg" ? tx("Drawing…") : tx("This frame as SVG")}</button>
        <button className="btn sm ghost" disabled={!!ocupado} title={tx("A vector animation a site plays light (texts and pictures stay out)")} onClick={lottie}>{ocupado === "lottie" ? tx("Drawing…") : tx("Lottie for the site")}</button>
      </div>
    </div>
  );
}
