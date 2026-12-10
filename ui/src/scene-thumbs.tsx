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

export type ModeFrames = "" | "begin" | "ends" | "continuous";
export const MODES_Q: [ModeFrames, string][] = [["", "No pictures"], ["begin", "Pictures: start"], ["ends", "Pictures: start and end"], ["continuous", "Pictures: continuous"]];
export const loadModeQ = (): ModeFrames => { try { const v = localStorage.getItem("ws.frames"); return v === null ? "begin" : (v as ModeFrames); } catch { return "begin"; } };
export const saveModeQ = (m: ModeFrames) => { try { localStorage.setItem("ws.frames", m); } catch { /* private window */ } };
// how much taller the Scenes row gets when it shows pictures
export const HEIGHT_Q = 26;

export type Frame = { t: number; src: string };
const CACHE = new Map<string, Frame[]>();

export function useFrames({ url, rev, lang, W, H, dur, enabled }: { url?: string; rev: number; lang: string; W: number; H: number; dur: number; enabled: boolean }) {
  const key = `${url}@${rev}#${lang}#${dur.toFixed(2)}`;
  const [shots, setShots] = useState<Frame[]>(CACHE.get(key) || []);
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => { const k = CACHE.get(key); setShots(k || []); setWorking(enabled && !!url && dur > 0 && !k); }, [key, enabled]);
  const step = Math.max(0.5, dur / 120);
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
      const out: Frame[] = [];
      for (let x = Math.min(0.05, dur / 2); x < dur; x += step) {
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
  const font = working && url ? (
    <iframe ref={ref} key={key} src={`${url}?r=${rev}&board=1${lang ? `&lang=${encodeURIComponent(lang)}` : ""}`} onLoad={onLoad} title="timeline pictures" aria-hidden tabIndex={-1}
      style={{ position: "fixed", left: -30000, top: 0, width: W, height: H, border: 0, visibility: "hidden", pointerEvents: "none" }} />
  ) : null;
  return { shots, working, font };
}

const near = (shots: Frame[], t: number) => {
  let lo = 0, hi = shots.length - 1;
  if (hi < 0) return null;
  while (lo < hi) { const m = (lo + hi) >> 1; if (shots[m].t < t) lo = m + 1; else hi = m; }
  return lo > 0 && Math.abs(shots[lo - 1].t - t) < Math.abs(shots[lo].t - t) ? shots[lo - 1] : shots[lo];
};

// the pictures of one scene, inside its bar (width in pixels as the bar has it; left = where the bar starts on the
// timeline, only to skip the tiles far off screen)
export function FramesScene({ s, left, width, top, h, shots, mode, W, H, sx, offC }: { s: Json; left: number; width: number; top: number; h: number; shots: Frame[]; mode: ModeFrames; W: number; H: number; sx: number; offC: number }) {
  if (!mode || !shots.length || width < 6) return null;
  const tw = Math.max(8, Math.round(h * W / H));
  const imgs: { x: number; q: Frame }[] = [];
  const t0 = s.t0 + 0.05, t1 = Math.max(s.t0, s.t1 - 0.06);
  if (mode === "continuous") {
    // only the tiles that are on screen, each one showing its own second
    const first = Math.max(0, Math.floor((offC - s.t0) * sx / tw));
    for (let i = first; i * tw < width && imgs.length < 400; i++) {
      const tt = s.t0 + (i * tw + tw / 2) / sx;
      const q = near(shots, Math.min(tt, t1));
      if (q) imgs.push({ x: i * tw, q });
      if (left + i * tw > 4000) break;
    }
  } else {
    const a = near(shots, t0);
    if (a) imgs.push({ x: 0, q: a });
    if (mode === "ends" && width >= tw * 2 + 4) { const b = near(shots, t1); if (b) imgs.push({ x: width - tw, q: b }); }
  }
  return (
    <span className="ws-q" style={{ left: 0, width, top, height: h }} aria-hidden>
      {imgs.map(({ x, q }, i) => <img key={i} src={q.src} alt="" style={{ left: x, width: tw, height: h }} draggable={false} />)}
    </span>
  );
}

export function SelectorFrames({ mode, set, working }: { mode: ModeFrames; set: (m: ModeFrames) => void; working: boolean }) {
  return (
    <select className={`select ws-q-sel${working ? " ws-q-busy" : ""}`} value={mode} onChange={(e) => set(e.target.value as ModeFrames)}
      title={working ? tx("Drawing the pictures of the film…") : tx("Pictures of the film in the Scenes row")}>
      {MODES_Q.map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}
    </select>
  );
}

// ---- draw time and frames per second in the status bar ----
let last: number[] = [];
export function flagDrawing(ms: number, playing: boolean) {
  const el = document.getElementById("ws-ms");
  if (!el) return;
  const now = performance.now();
  if (playing) { last.push(now); while (last.length && now - last[0] > 1000) last.shift(); } else last = [];
  const fps = playing && last.length > 2 ? Math.round(((last.length - 1) * 1000) / (now - last[0])) : 0;
  el.textContent = tx("frame {0} ms", ms < 10 ? ms.toFixed(1).replace(".", DEC) : String(Math.round(ms))) + (fps ? ` · ${fps} ${tx("fps")}` : "");
  el.classList.toggle("slow", ms > 33);
}
