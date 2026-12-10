// pictures of the
// film inside the Scenes row of the timeline. FilmCraft keeps them in the clips of its video track, with three ways
// (Start, Start and end, Continuous); here the scenes are those clips. The frames are drawn the way the Storyboard
// draws them (a hidden copy of the page, so the preview never moves), one every half second or so (120 at most),
// kept in memory until the film's code changes; zooming only picks other frames from the same set. Also the time the
// last frame took to draw and the frames per second while playing, in the status bar (#ws-ms), as VectorCraft and
// MaterialCraft show them.
import { tx, DEC } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { Json } from "./api";

export type ModoQuadros = "" | "inicio" | "pontas" | "continuas";
export const MODOS_Q: [ModoQuadros, string][] = [["", "No pictures"], ["inicio", "Pictures: start"], ["pontas", "Pictures: start and end"], ["continuas", "Pictures: continuous"]];
export const lerModoQ = (): ModoQuadros => { try { const v = localStorage.getItem("ws.quadros"); return v === null ? "inicio" : (v as ModoQuadros); } catch { return "inicio"; } };
export const guardarModoQ = (m: ModoQuadros) => { try { localStorage.setItem("ws.quadros", m); } catch { /* private window */ } };
// how much taller the Scenes row gets when it shows pictures
export const ALTURA_Q = 26;

export type Quadro = { t: number; src: string };
const CACHE = new Map<string, Quadro[]>();

export function useQuadros({ url, rev, lang, W, H, dur, ligado }: { url?: string; rev: number; lang: string; W: number; H: number; dur: number; ligado: boolean }) {
  const key = `${url}@${rev}#${lang}#${dur.toFixed(2)}`;
  const [shots, setShots] = useState<Quadro[]>(CACHE.get(key) || []);
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => { const k = CACHE.get(key); setShots(k || []); setWorking(ligado && !!url && dur > 0 && !k); }, [key, ligado]);
  const passo = Math.max(0.5, dur / 120);
  const onLoad = () => {
    const w = ref.current?.contentWindow as any;
    const k = key;
    const alive = () => ref.current?.contentWindow === w;
    const start = Date.now();
    const wait = async () => {
      if (!alive()) return;
      if (w?.READY !== true) { if (Date.now() - start < 30000) setTimeout(wait, 120); else setWorking(false); return; }
      const c = ([...w.document.querySelectorAll("canvas")] as HTMLCanvasElement[]).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (!c) { setWorking(false); return; }
      const th = 64, tw = Math.max(12, Math.round(th * W / H));
      const small = document.createElement("canvas");
      small.width = tw; small.height = th;
      const g = small.getContext("2d")!;
      const out: Quadro[] = [];
      for (let x = Math.min(0.05, dur / 2); x < dur; x += passo) {
        if (!alive()) return;
        try { const r = w.renderOut(x); if (r && r.then) await r; } catch { continue; }
        g.drawImage(c, 0, 0, tw, th);
        out.push({ t: x, src: small.toDataURL("image/jpeg", 0.72) });
        if (out.length % 12 === 0) { setShots([...out]); await new Promise((r) => setTimeout(r, 0)); }
      }
      CACHE.set(k, out);
      if (CACHE.size > 8) CACHE.delete(CACHE.keys().next().value!);
      setShots(out);
      setWorking(false);
    };
    wait();
  };
  const fonte = working && url ? (
    <iframe ref={ref} key={key} src={`${url}?r=${rev}&board=1${lang ? `&lang=${encodeURIComponent(lang)}` : ""}`} onLoad={onLoad} title="timeline pictures" aria-hidden tabIndex={-1}
      style={{ position: "fixed", left: -30000, top: 0, width: W, height: H, border: 0, visibility: "hidden", pointerEvents: "none" }} />
  ) : null;
  return { shots, working, fonte };
}

const perto = (shots: Quadro[], t: number) => {
  let lo = 0, hi = shots.length - 1;
  if (hi < 0) return null;
  while (lo < hi) { const m = (lo + hi) >> 1; if (shots[m].t < t) lo = m + 1; else hi = m; }
  return lo > 0 && Math.abs(shots[lo - 1].t - t) < Math.abs(shots[lo].t - t) ? shots[lo - 1] : shots[lo];
};

// the pictures of one scene, inside its bar (width in pixels as the bar has it; left = where the bar starts on the
// timeline, only to skip the tiles far off screen)
export function QuadrosCena({ s, left, width, top, h, shots, modo, W, H, sx, offC }: { s: Json; left: number; width: number; top: number; h: number; shots: Quadro[]; modo: ModoQuadros; W: number; H: number; sx: number; offC: number }) {
  if (!modo || !shots.length || width < 6) return null;
  const tw = Math.max(8, Math.round(h * W / H));
  const imgs: { x: number; q: Quadro }[] = [];
  const t0 = s.t0 + 0.05, t1 = Math.max(s.t0, s.t1 - 0.06);
  if (modo === "continuas") {
    // only the tiles that are on screen, each one showing its own second
    const first = Math.max(0, Math.floor((offC - s.t0) * sx / tw));
    for (let i = first; i * tw < width && imgs.length < 400; i++) {
      const tt = s.t0 + (i * tw + tw / 2) / sx;
      const q = perto(shots, Math.min(tt, t1));
      if (q) imgs.push({ x: i * tw, q });
      if (left + i * tw > 4000) break;
    }
  } else {
    const a = perto(shots, t0);
    if (a) imgs.push({ x: 0, q: a });
    if (modo === "pontas" && width >= tw * 2 + 4) { const b = perto(shots, t1); if (b) imgs.push({ x: width - tw, q: b }); }
  }
  return (
    <span className="ws-q" style={{ left: 0, width, top, height: h }} aria-hidden>
      {imgs.map(({ x, q }, i) => <img key={i} src={q.src} alt="" style={{ left: x, width: tw, height: h }} draggable={false} />)}
    </span>
  );
}

export function SeletorQuadros({ modo, set, working }: { modo: ModoQuadros; set: (m: ModoQuadros) => void; working: boolean }) {
  return (
    <select className={`select ws-q-sel${working ? " ws-q-busy" : ""}`} value={modo} onChange={(e) => set(e.target.value as ModoQuadros)}
      title={working ? tx("Drawing the pictures of the film…") : tx("Pictures of the film in the Scenes row")}>
      {MODOS_Q.map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}
    </select>
  );
}

// ---- draw time and frames per second in the status bar ----
let ultimos: number[] = [];
export function marcaDesenho(ms: number, tocando: boolean) {
  const el = document.getElementById("ws-ms");
  if (!el) return;
  const agora = performance.now();
  if (tocando) { ultimos.push(agora); while (ultimos.length && agora - ultimos[0] > 1000) ultimos.shift(); } else ultimos = [];
  const fps = tocando && ultimos.length > 2 ? Math.round(((ultimos.length - 1) * 1000) / (agora - ultimos[0])) : 0;
  el.textContent = tx("frame {0} ms", ms < 10 ? ms.toFixed(1).replace(".", DEC) : String(Math.round(ms))) + (fps ? ` · ${fps} ${tx("fps")}` : "");
  el.classList.toggle("lento", ms > 33);
}
