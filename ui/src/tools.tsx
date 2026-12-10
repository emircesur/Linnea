// pieces of the editor after FilmCraft (storytold/filmcraft, MIT OR Apache-2.0;
// ): the theme's brightness and accent (theme.rs), the status bar with the tool's hint sentence
// (app/frame.rs hint_text), the tools strip beside the timeline (panels/tools.rs) and the workspaces, with the
// Vertical one for 9:16 films (dock.rs workspace_root). Ideas and sizes only; no code is copied.
import { tx } from "./i18n";
import { useRef, useState } from "react";
import { Menu } from "./LayerPanels";
import { HelpCircle, MousePointer2, Hand, Scissors, Search, Square, StickyNote, Type, X } from "lucide-react";

const ler = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const por = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

// ---------- the Workshop theme: three brightness levels (as FilmCraft) and the accent ----------
export const BRILHOS = ["grafite", "medio", "claro", "contraste", "marinho"] as const;
export const DESTAQUES = ["azul", "dourado"] as const;
export function aplicaAparencia() {
  const r = document.documentElement;
  r.dataset.brilho = ler("ws.brilho3", "grafite");
  r.dataset.destaque = ler("ws.destaque2", "azul");
}
export function AparenciaCampos() {
  const nomeB: Record<string, string> = { grafite: tx("Graphite"), medio: tx("Middle grey"), claro: tx("Light"), contraste: tx("High contrast"), marinho: tx("Navy") };
  const nomeD: Record<string, string> = { azul: tx("Blue"), dourado: tx("Gold") };
  const corD: Record<string, string> = { azul: "#2e66f0", dourado: "#c9962b" };
  const [, refaz] = useState(0);
  const b = ler("ws.brilho3", "grafite"), d = ler("ws.destaque2", "azul");
  const muda = (k: string, v: string) => { por(k, v); aplicaAparencia(); refaz((n) => n + 1); };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="field"><label>{tx("Brightness")}</label>
        <div className="seg">{BRILHOS.map((x) => <button key={x} className={b === x ? "on" : ""} onClick={() => muda("ws.brilho3", x)}>{nomeB[x]}</button>)}</div>
      </div>
      <div className="field"><label>{tx("Accent colour")}</label>
        <div className="seg">{DESTAQUES.map((x) => <button key={x} className={d === x ? "on" : ""} onClick={() => muda("ws.destaque2", x)}><span className="ws-cor" style={{ background: corD[x] }} />{nomeD[x]}</button>)}</div>
      </div>
    </div>
  );
}

// ---------- tools ----------
export type Ferramenta = "selecao" | "navalha" | "mao" | "zoom" | "texto" | "forma" | "nota";
export const FERRAMENTAS: [Ferramenta, any, string, string][] = [
  ["selecao", MousePointer2, "Selection", "V"],
  ["navalha", Scissors, "Razor: split the selected layer at the playhead", "S"],
  ["mao", Hand, "Hand: drag the picture", "H"],
  ["zoom", Search, "Zoom: click to zoom in, Alt+click to zoom out", "Z"],
  ["texto", Type, "Type: adds a title at the playhead", "T"],
  ["forma", Square, "Rectangle: adds a box at the playhead", "R"],
  ["nota", StickyNote, "Note on the frame", "N"],
];
/** The status bar's sentence for the tool in use, as FilmCraft's hint_text. */
export function dicaDe(o: { ferr: Ferramenta; mode: string; escolhido: boolean }): string {
  if (o.mode === "note") return tx("Draw on the frame to mark what to fix, write the note and save. Esc cancels.");
  if (o.mode === "check") return tx("Click a fix to check it: accept it or send it back with a new note.");
  switch (o.ferr) {
    case "mao": return tx("Drag the picture to move the view. Ctrl+wheel zooms.");
    case "zoom": return tx("Click the picture to zoom in; Alt+click to zoom out. Ctrl+0 fits.");
    default: return o.escolhido
      ? tx("Drag to move, drag the corner to resize, double-click a text to edit it. S splits, Delete hides, Ctrl+C and Ctrl+V copy.")
      : tx("Click to select, Shift+click to select several. Space plays, N leaves a note, A adds, Ctrl+K finds any command.");
  }
}
// holding the click (or the right button) on Type or Rectangle shows
// the kinds it can add; the one chosen stays as that button's kind (ws.ferrvar)
export const VARIANTES: Partial<Record<Ferramenta, [string, string][]>> = {
  texto: [["text", "Title"], ["subtitle", "Subtitle"], ["lower", "Lower third"], ["caption", "Caption box"], ["typing", "Typewriter"]],
  forma: [["rect", "Box"], ["ellipse", "Circle"], ["arrow", "Arrow"], ["marker", "Handwriting"]],
};
export const lerVariantes = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem("ws.ferrvar") || "{}"); } catch { return {}; } };
export const guardarVariantes = (v: Record<string, string>) => { try { localStorage.setItem("ws.ferrvar", JSON.stringify(v)); } catch { /* private window */ } };
export function Ferramentas({ atual, pega, vars = {}, pegaVar }: { atual: Ferramenta; pega: (f: Ferramenta) => void; vars?: Record<string, string>; pegaVar?: (f: Ferramenta, kind: string) => void }) {
  const [menu, setMenu] = useState<{ f: Ferramenta; x: number; y: number } | null>(null);
  const segura = useRef<{ k: number; aberto: boolean }>({ k: 0, aberto: false });
  const abre = (f: Ferramenta, el: HTMLElement) => { const r = el.getBoundingClientRect(); segura.current.aberto = true; setMenu({ f, x: r.right + 4, y: r.top }); };
  return (
    <div className="ws-ferr" role="toolbar" aria-label={tx("Tools")}>
      {FERRAMENTAS.map(([k, I, l, kk], i) => {
        const vs = pegaVar ? VARIANTES[k] : undefined;
        const v = vs ? vs.find((x) => x[0] === vars[k]) || vs[0] : null;
        return (
          <span key={k} style={{ display: "contents" }}>
            {(i === 4 || i === 6) && <span className="ws-ferr-sep" />}
            <button className={`ws-ferr-b ${atual === k ? "on" : ""}${vs ? " ws-ferr-varios" : ""}`} data-ferr={k}
              title={(v ? `${tx(l)} · ${tx(v[1])}` : tx(l)) + (kk ? ` (${kk})` : "") + (vs ? " · " + tx("hold for more") : "")}
              onPointerDown={(e) => { if (!vs || e.button !== 0) return; const el = e.currentTarget; segura.current.aberto = false; segura.current.k = window.setTimeout(() => abre(k, el), 380); }}
              onPointerUp={() => clearTimeout(segura.current.k)} onPointerLeave={() => clearTimeout(segura.current.k)}
              onContextMenu={(e) => { if (!vs) return; e.preventDefault(); abre(k, e.currentTarget); }}
              onClick={() => { if (segura.current.aberto) { segura.current.aberto = false; return; } pega(k); }}><I /></button>
          </span>
        );
      })}
      {menu && pegaVar && <Menu x={menu.x} y={menu.y} close={() => setMenu(null)}
        items={(VARIANTES[menu.f] || []).map(([kind, l]) => ({ label: ((vars[menu.f] || VARIANTES[menu.f]![0][0]) === kind ? "✓ " : "") + tx(l), run: () => pegaVar(menu.f, kind) }))} />}
    </div>
  );
}

// ---------- the status bar ----------
export function BarraStatus({ dica, msg, busy, parar, dir, info }: { dica: string; msg: string; busy: { label: string; p: number } | null; parar?: () => void; dir?: string; info?: string }) {
  return (
    <div className="ws-status">
      <span className="ws-dica" title={dica}>{dica}</span>
      {busy && <span className="ws-prog"><span>{busy.label}</span><i><b style={{ width: `${Math.round(busy.p * 100)}%` }} /></i>{parar && <button title={tx("Cancel")} onClick={parar}><X /></button>}</span>}
      {msg && <span className="ws-msg" title={msg}>{msg}</span>}
      {info && <span className="ws-dir num ws-info" title={info}>{info}</span>}
      <span id="ws-xy" className="ws-dir num ws-xy" />
      <span id="ws-ms" className="ws-dir num ws-ms" title={tx("Time the last frame took to draw (and frames per second while playing)")} />
      {dir && <span className="ws-dir num">{dir}</span>}
    </div>
  );
}

// ---------- workspaces ----------
export type Arranjo = "linnea" | "vertical";
export const ARRANJOS: [Arranjo, string][] = [["vertical", "Vertical (9:16 films)"], ["linnea", "Linnea (two side panels)"]];
export const lerArranjo = (): Arranjo => (ler("ws.arranjo", "linnea") === "vertical" ? "vertical" : "linnea");
export const guardarArranjo = (a: Arranjo) => por("ws.arranjo", a);
export { HelpCircle };
