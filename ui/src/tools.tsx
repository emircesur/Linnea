// pieces of the editor after FilmCraft (storytold/filmcraft, MIT OR Apache-2.0;
// ): the theme's brightness and accent (theme.rs), the status bar with the tool's hint sentence
// (app/frame.rs hint_text), the tools strip beside the timeline (panels/tools.rs) and the workspaces, with the
// Vertical one for 9:16 films (dock.rs workspace_root). Ideas and sizes only; no code is copied.
import { tx } from "./i18n";
import { useRef, useState } from "react";
import { Menu } from "./LayerPanels";
import { HelpCircle, MousePointer2, Hand, Scissors, Search, Square, StickyNote, Type, X } from "lucide-react";

const load = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

// ---------- the Workshop theme: three brightness levels (as FilmCraft) and the accent ----------
export const SHADES = ["graphite", "medium", "light", "contrast", "navy"] as const;
export const ACCENTS = ["blue", "gold"] as const;
export function applyLook() {
  const r = document.documentElement;
  r.dataset.shade = load("ws.shade3", "graphite");
  r.dataset.accent = load("ws.accent2", "blue");
}
export function LookCampos() {
  const nameB: Record<string, string> = { graphite: tx("Graphite"), medium: tx("Middle grey"), light: tx("Light"), contrast: tx("High contrast"), navy: tx("Navy") };
  const nameD: Record<string, string> = { blue: tx("Blue"), gold: tx("Gold") };
  const colorD: Record<string, string> = { blue: "#2e66f0", gold: "#c9962b" };
  const [, redo] = useState(0);
  const b = load("ws.shade3", "graphite"), d = load("ws.accent2", "blue");
  const modify = (k: string, v: string) => { store(k, v); applyLook(); redo((n) => n + 1); };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="field"><label>{tx("Brightness")}</label>
        <div className="seg">{SHADES.map((x) => <button key={x} className={b === x ? "on" : ""} onClick={() => modify("ws.shade3", x)}>{nameB[x]}</button>)}</div>
      </div>
      <div className="field"><label>{tx("Accent colour")}</label>
        <div className="seg">{ACCENTS.map((x) => <button key={x} className={d === x ? "on" : ""} onClick={() => modify("ws.accent2", x)}><span className="ws-color" style={{ background: colorD[x] }} />{nameD[x]}</button>)}</div>
      </div>
    </div>
  );
}

// ---------- tools ----------
export type Tool = "selection" | "razor" | "mao" | "zoom" | "text" | "shape" | "note";
export const TOOLS: [Tool, any, string, string][] = [
  ["selection", MousePointer2, "Selection", "V"],
  ["razor", Scissors, "Razor: split the selected layer at the playhead", "S"],
  ["mao", Hand, "Hand: drag the picture", "H"],
  ["zoom", Search, "Zoom: click to zoom in, Alt+click to zoom out", "Z"],
  ["text", Type, "Type: adds a title at the playhead", "T"],
  ["shape", Square, "Rectangle: adds a box at the playhead", "R"],
  ["note", StickyNote, "Note on the frame", "N"],
];
/** The status bar's sentence for the tool in use, as FilmCraft's hint_text. */
export function hintOf(o: { currentTool: Tool; mode: string; chosen: boolean }): string {
  if (o.mode === "note") return tx("Draw on the frame to mark what to fix, write the note and save. Esc cancels.");
  if (o.mode === "check") return tx("Click a fix to check it: accept it or send it back with a new note.");
  switch (o.currentTool) {
    case "mao": return tx("Drag the picture to move the view. Ctrl+wheel zooms.");
    case "zoom": return tx("Click the picture to zoom in; Alt+click to zoom out. Ctrl+0 fits.");
    default: return o.chosen
      ? tx("Drag to move, drag the corner to resize, double-click a text to edit it. S splits, Delete hides, Ctrl+C and Ctrl+V copy.")
      : tx("Click to select, Shift+click to select several. Space plays, N leaves a note, A adds, Ctrl+K finds any command.");
  }
}
// holding the click (or the right button) on Type or Rectangle shows
// the kinds it can add; the one chosen stays as that button's kind (ws.toolvar)
export const VARIANTS: Partial<Record<Tool, [string, string][]>> = {
  text: [["text", "Title"], ["subtitle", "Subtitle"], ["lower", "Lower third"], ["caption", "Caption box"], ["typing", "Typewriter"]],
  shape: [["rect", "Box"], ["ellipse", "Circle"], ["arrow", "Arrow"], ["marker", "Handwriting"]],
};
export const loadVariants = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem("ws.toolvar") || "{}"); } catch { return {}; } };
export const saveVariants = (v: Record<string, string>) => { try { localStorage.setItem("ws.toolvar", JSON.stringify(v)); } catch { /* private window */ } };
export function Tools({ current, get, vars = {}, getVar }: { current: Tool; get: (f: Tool) => void; vars?: Record<string, string>; getVar?: (f: Tool, kind: string) => void }) {
  const [menu, setMenu] = useState<{ f: Tool; x: number; y: number } | null>(null);
  const hold = useRef<{ k: number; open: boolean }>({ k: 0, open: false });
  const openIt = (f: Tool, el: HTMLElement) => { const r = el.getBoundingClientRect(); hold.current.open = true; setMenu({ f, x: r.right + 4, y: r.top }); };
  return (
    <div className="ws-currentTool" role="toolbar" aria-label={tx("Tools")}>
      {TOOLS.map(([k, I, l, kk], i) => {
        const vs = getVar ? VARIANTS[k] : undefined;
        const v = vs ? vs.find((x) => x[0] === vars[k]) || vs[0] : null;
        return (
          <span key={k} style={{ display: "contents" }}>
            {(i === 4 || i === 6) && <span className="ws-currentTool-sep" />}
            <button className={`ws-currentTool-b ${current === k ? "on" : ""}${vs ? " ws-currentTool-several" : ""}`} data-currentTool={k}
              title={(v ? `${tx(l)} · ${tx(v[1])}` : tx(l)) + (kk ? ` (${kk})` : "") + (vs ? " · " + tx("hold for more") : "")}
              onPointerDown={(e) => { if (!vs || e.button !== 0) return; const el = e.currentTarget; hold.current.open = false; hold.current.k = window.setTimeout(() => openIt(k, el), 380); }}
              onPointerUp={() => clearTimeout(hold.current.k)} onPointerLeave={() => clearTimeout(hold.current.k)}
              onContextMenu={(e) => { if (!vs) return; e.preventDefault(); openIt(k, e.currentTarget); }}
              onClick={() => { if (hold.current.open) { hold.current.open = false; return; } get(k); }}><I /></button>
          </span>
        );
      })}
      {menu && getVar && <Menu x={menu.x} y={menu.y} close={() => setMenu(null)}
        items={(VARIANTS[menu.f] || []).map(([kind, l]) => ({ label: ((vars[menu.f] || VARIANTS[menu.f]![0][0]) === kind ? "✓ " : "") + tx(l), run: () => getVar(menu.f, kind) }))} />}
    </div>
  );
}

// ---------- the status bar ----------
export function BarStatus({ hint, msg, busy, stop, dir, info }: { hint: string; msg: string; busy: { label: string; p: number } | null; stop?: () => void; dir?: string; info?: string }) {
  return (
    <div className="ws-status">
      <span className="ws-hint" title={hint}>{hint}</span>
      {busy && <span className="ws-prog"><span>{busy.label}</span><i><b style={{ width: `${Math.round(busy.p * 100)}%` }} /></i>{stop && <button title={tx("Cancel")} onClick={stop}><X /></button>}</span>}
      {msg && <span className="ws-msg" title={msg}>{msg}</span>}
      {info && <span className="ws-dir num ws-info" title={info}>{info}</span>}
      <span id="ws-xy" className="ws-dir num ws-xy" />
      <span id="ws-ms" className="ws-dir num ws-ms" title={tx("Time the last frame took to draw (and frames per second while playing)")} />
      {dir && <span className="ws-dir num">{dir}</span>}
    </div>
  );
}

// ---------- workspaces ----------
export type Layout = "linnea" | "vertical";
export const LAYOUTS: [Layout, string][] = [["vertical", "Vertical (9:16 films)"], ["linnea", "Linnea (two side panels)"]];
export const loadLayout = (): Layout => (load("ws.layout", "linnea") === "vertical" ? "vertical" : "linnea");
export const saveLayout = (a: Layout) => store("ws.layout", a);
export { HelpCircle };
