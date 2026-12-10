// write straight on the frame. A double-click on a text opens a cursor right where it was
// clicked, in the same letter, size, colour and outline as the film draws it; the film's own copy of the text is
// hidden meanwhile, so what is typed is what the frame will show. Enter or a click outside keeps it, Shift+Enter
// makes a new line, Esc gives up.
import { useLayoutEffect, useRef, useState } from "react";

/** How a text looks, in frame pixels (`k` multiplies the font size when the text is drawn scaled). */
export type Visual = { font: string; k?: number; fill?: string; stroke?: string; sw?: number; align?: string; lh?: number; pad?: number; upper?: boolean; spacing?: number; italic?: boolean };

/** The film's own letters (its @font-face rules) copied into the editor page, so the cursor writes in them. */
function fontesDoFilme() {
  try {
    const f = document.querySelector("iframe[title=film]") as HTMLIFrameElement | null;
    const d = f?.contentDocument; if (!d) return;
    const base = d.baseURI, regras: string[] = [];
    for (const ss of Array.from(d.styleSheets)) {
      let rs: CSSRuleList; try { rs = ss.cssRules; } catch { continue; }
      for (const r of Array.from(rs)) if (r instanceof (f!.contentWindow as any).CSSFontFaceRule || r.constructor?.name === "CSSFontFaceRule")
        regras.push(r.cssText.replace(/url\((["']?)([^)"']+)["']?\)/g, (_m: string, _q: string, u: string) => `url("${new URL(u, base).href}")`));
    }
    let el = document.getElementById("ws-fontes-filme");
    if (!el) { el = document.createElement("style"); el.id = "ws-fontes-filme"; document.head.appendChild(el); }
    const txt = regras.join(" ");
    if (el.textContent !== txt) el.textContent = txt;
  } catch { /* the film is reloading */ }
}

/** The font with its size multiplied by k ("800 64px Rubik" → "800 128px Rubik"). */
function escala(font: string, k: number) {
  return font.replace(/(\d+(?:\.\d+)?)px/, (_, n) => `${+n * k}px`);
}

/** Where the cursor goes for a click at (rx, ry) inside a box of size bw × bh: the index in `text`. */
export function caretDe(text: string, font: string, lh: number, align: string, pad: number, bw: number, bh: number, rx: number, ry: number) {
  const c = document.createElement("canvas").getContext("2d")!;
  c.font = font;
  const lines = text.split("\n");
  const top = bh / 2 - (lines.length * lh) / 2;
  const li = Math.max(0, Math.min(lines.length - 1, Math.floor((ry - top) / lh)));
  const ln = lines[li], lw = c.measureText(ln).width;
  const x0 = align === "left" ? pad : align === "right" ? bw - pad - lw : (bw - lw) / 2;
  let i = 0;
  for (; i < ln.length; i++) {
    const a = c.measureText(ln.slice(0, i)).width, b = c.measureText(ln.slice(0, i + 1)).width;
    if (rx - x0 < (a + b) / 2) break;
  }
  return lines.slice(0, li).reduce((s, l) => s + l.length + 1, 0) + i;
}

export function EscreveNoQuadro({ text, look, bw, bh, clique, accent = "#7fb0ff", lw = 2, onLive, onDone }: {
  text: string; look: Visual; bw: number; bh: number; clique?: [number, number] | null; accent?: string; lw?: number;
  onLive?: (s: string) => void; onDone: (s: string | null) => void;
}) {
  const k = look.k || 1;
  const font = escala(look.font, k);
  const size = +((font.match(/(\d+(?:\.\d+)?)px/) || [0, 64])[1]);
  const lh = (look.lh || size / k * 1.2) * k;
  const align = look.align === "left" || look.align === "right" ? look.align : "center";
  const pad = (look.pad || 0) * k;
  const [v, setV] = useState(text);
  const ref = useRef<HTMLTextAreaElement>(null);
  const feito = useRef(false);
  const linhas = v.split("\n").length;
  useLayoutEffect(() => {
    fontesDoFilme();
    const el = ref.current; if (!el) return;
    el.focus();
    const i = clique ? caretDe(text, font, lh, align, pad, bw, bh, clique[0], clique[1]) : text.length;
    el.setSelectionRange(i, i);
  }, []);
  const fim = (s: string | null) => { if (feito.current) return; feito.current = true; onDone(s === text ? null : s); };
  // the box is as wide as the text; the writing area is wider (and see-through) so a longer text never wraps
  const larg = Math.max(bw * 4, 2000);
  const pos = align === "left" ? { left: 0, paddingLeft: pad } : align === "right" ? { right: 0, paddingRight: pad, textAlign: "right" as const } : { left: (bw - larg) / 2, textAlign: "center" as const };
  return (
    <>
      <div style={{ position: "absolute", inset: -lw * 3, outline: `${lw}px dashed ${accent}`, pointerEvents: "none" }} />
      <textarea ref={ref} className="ws-escreve" value={v} spellCheck={false} wrap="off"
        onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
        onChange={(e) => { setV(e.target.value); onLive?.(e.target.value); }}
        onBlur={() => fim(v)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") { e.preventDefault(); fim(null); }
          else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); fim(v); }
        }}
        style={{
          position: "absolute", top: bh / 2 - (linhas * lh) / 2, height: linhas * lh, width: larg, ...pos,
          font, lineHeight: `${lh}px`, letterSpacing: look.spacing ? `${look.spacing * k}px` : undefined,
          textTransform: look.upper ? "uppercase" : undefined, color: look.fill || "#fff",
          WebkitTextStroke: look.stroke ? `${(look.sw || size * 0.12) * k * 0.5}px ${look.stroke}` : undefined,
          paintOrder: "stroke fill", caretColor: accent, background: "transparent", border: 0, outline: "none",
          resize: "none", padding: 0, margin: 0, overflow: "hidden", whiteSpace: "pre", zIndex: 30,
        } as React.CSSProperties} />
    </>
  );
}
