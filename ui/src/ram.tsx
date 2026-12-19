// The RAM readout in the rail, above Settings: how much memory Linnea holds right now (the program, this window,
// the browser that draws film frames, ffmpeg and the other tools it started). Shown when turned on in Settings.
import { BRAND, tx } from "./i18n";
import { useEffect, useState } from "react";

type Part = { kind: "app" | "window" | "browser" | "tools"; bytes: number; count: number };
type Usage = { total: number; parts: Part[] };

export const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`);

const NAMES: Record<Part["kind"], () => string> = {
  app: () => BRAND,
  window: () => tx("Window"),
  browser: () => tx("Frame browser"),
  tools: () => tx("Tools (ffmpeg and others)"),
};

/** The reading, asked again every few seconds while the window is on screen. */
export function useRam(on: boolean): Usage | null {
  const [u, setU] = useState<Usage | null>(null);
  useEffect(() => {
    if (!on) { setU(null); return; }
    let alive = true;
    const read = () => {
      if (document.hidden) return;
      // a failed reading is not shown as the current one: the readout hides until the next one comes back
      fetch("/api/memory").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((j) => alive && setU(j)).catch(() => alive && setU(null));
    };
    read();
    const k = setInterval(read, 3000);
    document.addEventListener("visibilitychange", read);
    return () => { alive = false; clearInterval(k); document.removeEventListener("visibilitychange", read); };
  }, [on]);
  return u;
}

/** One line per part, for a tooltip or the Settings screen. */
export const ramLines = (u: Usage) => u.parts.map((p) => `${NAMES[p.kind]()}: ${mb(p.bytes)}${p.count > 1 ? ` (${tx("{0} processes", p.count)})` : ""}`);

export function RamMeter({ on }: { on: boolean }) {
  const u = useRam(on);
  if (!on || !u || !u.total) return null;
  return (
    <div className="rail-ram num" title={[tx("RAM in use"), ...ramLines(u)].join("\n")}>
      <span>RAM</span>
      <b>{mb(u.total)}</b>
    </div>
  );
}
