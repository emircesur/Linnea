// checking the frame (FilmCraft R compare and S scopes;). A small
// window beside the frame with two views: the last render at the same second (to see what changed since it was
// recorded) and the frame's scopes (waveform: how bright each column is, 0 at the bottom to 100 at the top;
// vectorscope: which colours and how strong). Read from the film's own canvas; nothing is saved.
import { tx } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { fileUrl, Json } from "./api";

export function Verify({ latest, t, canvas, close }: { latest?: Json; t: number; canvas: () => HTMLCanvasElement | null; close: () => void }) {
  const [tab, setTab] = useState<"recorder" | "esc">(() => (latest ? "recorder" : "esc"));
  const vid = useRef<HTMLVideoElement>(null);
  const wave = useRef<HTMLCanvasElement>(null), vet = useRef<HTMLCanvasElement>(null);
  // the render follows the playhead
  useEffect(() => { const v = vid.current; if (v && Math.abs(v.currentTime - t) > 0.04) v.currentTime = t; }, [t, tab, latest?.file]);
  // the scopes, at most ~4 times a second
  useEffect(() => {
    if (tab !== "esc") return;
    const id = setTimeout(() => scopes(canvas(), wave.current, vet.current), 60);
    return () => clearTimeout(id);
  }, [t, tab]);
  return createPortal(
    <div className="ws-check" onPointerDown={(e) => e.stopPropagation()}>
      <div className="ws-check-h">
        <div className="seg">
          <button className={tab === "recorder" ? "on" : ""} onClick={() => setTab("recorder")}>{tx("Last render")}</button>
          <button className={tab === "esc" ? "on" : ""} onClick={() => setTab("esc")}>{tx("Scopes")}</button>
        </div>
        <span className="grow" />
        <button className="btn icon sm ghost" title={tx("Close")} onClick={close}><X /></button>
      </div>
      {tab === "recorder" && (latest
        ? <><video ref={vid} src={fileUrl(latest.file)} muted preload="auto" onLoadedData={(e) => { (e.target as HTMLVideoElement).currentTime = t; }} />
          <div className="muted ws-check-p">{tx("v{0} at the same second: compare with the frame", latest.v)}</div></>
        : <div className="muted ws-check-p">{tx("No render yet: record the film once to compare.")}</div>)}
      {tab === "esc" && <>
        <canvas ref={wave} width={256} height={128} className="ws-check-c" title={tx("Waveform: brightness of each column, black at the bottom, white at the top")} />
        <canvas ref={vet} width={128} height={128} className="ws-check-c vet" title={tx("Vectorscope: the colours of the frame; further from the middle = stronger")} />
        <div className="muted ws-check-p">{tx("Waveform (brightness) and vectorscope (colour) of this frame")}</div>
      </>}
    </div>,
    document.body,
  );
}

/** Waveform and vectorscope of the frame, drawn in the two small canvases. */
export function scopes(src: HTMLCanvasElement | null, wave: HTMLCanvasElement | null, vet: HTMLCanvasElement | null) {
  if (!src || !wave || !vet) return;
  const w = 128, h = Math.max(1, Math.round((src.height / Math.max(1, src.width)) * 128));
  const tmp = document.createElement("canvas"); tmp.width = w; tmp.height = h;
  const g = tmp.getContext("2d", { willReadFrequently: true })!;
  try { g.drawImage(src, 0, 0, w, h); } catch { return; }
  const px = g.getImageData(0, 0, w, h).data;
  const W1 = wave.width, H1 = wave.height, a = new Float32Array(W1 * H1);
  const N = vet.width, b = new Float32Array(N * N);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = px[i], gg = px[i + 1], bb = px[i + 2];
    const Y = 0.2126 * r + 0.7152 * gg + 0.0722 * bb;
    const cx = Math.floor((x / w) * W1), cy = H1 - 1 - Math.floor((Y / 256) * H1);
    a[cy * W1 + cx] += 1; if (cx + 1 < W1) a[cy * W1 + cx + 1] += 1;
    const cb = -0.1146 * r - 0.3854 * gg + 0.5 * bb, cr = 0.5 * r - 0.4542 * gg - 0.0458 * bb;
    const vx = Math.round(N / 2 + (cb / 256) * N * 0.95), vy = Math.round(N / 2 - (cr / 256) * N * 0.95);
    if (vx >= 0 && vx < N && vy >= 0 && vy < N) b[vy * N + vx] += 1;
  }
  const paint = (c: HTMLCanvasElement, v: Float32Array, color: [number, number, number], gain: number, grade: (g2: CanvasRenderingContext2D) => void) => {
    const g2 = c.getContext("2d")!, im = g2.createImageData(c.width, c.height);
    for (let i = 0; i < v.length; i++) { const k = Math.min(1, Math.sqrt(v[i] * gain)); im.data[i * 4] = color[0] * k; im.data[i * 4 + 1] = color[1] * k; im.data[i * 4 + 2] = color[2] * k; im.data[i * 4 + 3] = 255; }
    g2.putImageData(im, 0, 0); grade(g2);
  };
  paint(wave, a, [120, 255, 140], 0.35, (g2) => { g2.strokeStyle = "rgba(255,255,255,.18)"; for (const f of [0.25, 0.5, 0.75]) { g2.beginPath(); g2.moveTo(0, H1 * f); g2.lineTo(W1, H1 * f); g2.stroke(); } });
  paint(vet, b, [255, 255, 255], 0.6, (g2) => {
    g2.strokeStyle = "rgba(255,255,255,.2)"; g2.beginPath(); g2.arc(N / 2, N / 2, N * 0.45, 0, Math.PI * 2); g2.moveTo(0, N / 2); g2.lineTo(N, N / 2); g2.moveTo(N / 2, 0); g2.lineTo(N / 2, N); g2.stroke();
    // where the Navy and gold fall, as two small rings
    for (const [r, gg, bb] of [[0x14, 0x21, 0x3d], [0xc9, 0x96, 0x2b]]) {
      const cb = -0.1146 * r - 0.3854 * gg + 0.5 * bb, cr = 0.5 * r - 0.4542 * gg - 0.0458 * bb;
      g2.strokeStyle = "#C9962B"; g2.beginPath(); g2.arc(N / 2 + (cb / 256) * N * 0.95, N / 2 - (cr / 256) * N * 0.95, 4, 0, Math.PI * 2); g2.stroke();
    }
  });
}
