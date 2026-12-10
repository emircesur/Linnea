// small screen things from FilmCraft (P interface zoom, Q Info, X F1 help;
//). Ctrl+Shift+= / Ctrl+Shift+- / Ctrl+Shift+0 make the whole app bigger or smaller (good on
// 1366x768); F1 says in a short sentence what the panel under the mouse does.
import { tx } from "./i18n";

const load = () => { try { const v = Number(localStorage.getItem("ws.uizoom")); return v >= 0.6 && v <= 1.6 ? v : 1; } catch { return 1; } };
export function applyZoomUI(v = load()) {
  (document.documentElement.style as any).zoom = v === 1 ? "" : String(v);
  try { localStorage.setItem("ws.uizoom", String(v)); } catch { /* private window */ }
  return v;
}
export const zoomUI = (d: number) => applyZoomUI(d === 0 ? 1 : Math.round(Math.max(0.6, Math.min(1.6, load() + d)) * 100) / 100);

/** [selector of the panel, what it does] — the first that holds the element under the mouse wins */
const HELP: [string, string][] = [
  [".ws-action", "Quick actions for the chosen element: how it comes in and goes out, centre it, a key, hide it, its menu."],
  [".ws-mov", "Motion editor: the chosen element's values as curves. Drag a key sideways for time, up and down for value; F9 smooths."],
  [".ws-bib", "Library: ready movements, text styles and Graphic templates. Hover to see it on the frame, click to apply."],
  [".ws-outputs", "Ready outputs: tick the sizes you want and they are recorded one after the other."],
  [".ws-sound", "Sound clip: its waveform and volume line. Drag the dots for volume, the top corners for fades."],
  [".ws-marc", "Markers: places and chapters on the timeline; they can go out as YouTube chapters or a spreadsheet."],
  [".tl", "Timeline: scenes, notes, the film's elements, your layers and the sound clips. Drag to move, edges to trim."],
  [".ws-status", "Status bar: the hint for the tool in use, the last message, the frame's draw time and where the playhead is."],
  [".ed-right", "Properties: the chosen element's or layer's place, size, look, effects and animation; or the sound, languages and versions."],
  [".ed-left", "Left panel: layers of the film, things to add, notes and the library."],
  [".stage, canvas, iframe", "The frame: click to choose, drag to move, the corner to resize, the dot above to turn. Space plays."],
];
let mx = 0, my = 0;
export function enableHelp(say: (s: string) => void) {
  const mv = (e: MouseEvent) => { mx = e.clientX; my = e.clientY; };
  const key = (e: KeyboardEvent) => {
    if (e.key === "F1") {
      e.preventDefault();
      const el = document.elementFromPoint(mx, my);
      const hit = el && HELP.find(([s]) => el.closest(s));
      say(hit ? tx(hit[1]) : tx("Point at a panel and press F1 to know what it does."));
      return;
    }
    if (e.ctrlKey && e.shiftKey && !e.altKey) {
      if (e.code === "Equal" || e.code === "NumpadAdd") { e.preventDefault(); say(tx("Interface at {0}%", Math.round(zoomUI(0.1) * 100))); }
      else if (e.code === "Minus" || e.code === "NumpadSubtract") { e.preventDefault(); say(tx("Interface at {0}%", Math.round(zoomUI(-0.1) * 100))); }
      else if (e.code === "Digit0" || e.code === "Numpad0") { e.preventDefault(); zoomUI(0); say(tx("Interface at {0}%", 100)); }
    }
  };
  window.addEventListener("mousemove", mv, true); window.addEventListener("keydown", key, true);
  return () => { window.removeEventListener("mousemove", mv, true); window.removeEventListener("keydown", key, true); };
}
export const textsHelp = HELP.map((x) => x[1]);
