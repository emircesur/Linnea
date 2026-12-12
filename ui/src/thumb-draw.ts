// Drawing a Thumbnail Studio document on a canvas: the layout sketch Claude reads as layout.png, and the
// final picture (the chosen variant with the title text and the marks drawn on top). It follows the template
// format in library/thumbnail-templates/SCHEMA.md: fonts and text presets, size as a share of the height,
// fill, outline, shadow, alignment, capitals, a box behind the text, highlighted words, several lines, and
// the arrow / circle / x-mark / check / badge marks that are drawn here instead of in the image.
import type { Json } from "./api";

export const TYPE_COLOR: Record<string, string> = { background: "#2a2f3a", subject: "#4f7cac", character: "#4f7cac", face: "#4f7cac", object: "#7a6a4f", effect: "#c0392b", text: "#e9b84a", prop: "#6b8f71", zone: "#3f8f6b" };

/** Marks Linnea draws over the image; the image itself is made without them. */
export const MARKS = ["arrow", "circle", "x-mark", "check", "badge"] as const;
export const ARROW_DIRS = ["right", "left", "up", "down", "up-right", "down-right", "down-left", "up-left"] as const;

export const fillSlots = (s: string, v: Json) => String(s ?? "").replace(/\{\{(\w+)\}\}/g, (_, k) => v?.[k] ?? "");

/** The kind of an effect layer: `kind` in the schema, `shape` in some templates. */
export const effectKind = (l: Json): string => l.kind || l.shape || "";
export const isMark = (l: Json) => l.type === "effect" && (MARKS as readonly string[]).includes(effectKind(l));

/** A layer's box in 0..1, with the schema's defaults (SCHEMA.md section 6). */
export function boxOf(l: Json): [number, number, number, number] {
  if (l.type === "background" || l.type === "trace") return [0, 0, 1, 1];
  return [l.x ?? 0.25, l.y ?? 0.25, l.w ?? 0.5, l.h ?? 0.5];
}

/** The text presets of the schema, plus the font names it lists; each with fallbacks for macOS and Linux. */
export const TEXT_PRESETS: Record<string, { family: string; weight: number; lh: number; upper?: boolean; neon?: boolean; box?: string; fill?: string }> = {
  "youtube-bold": { family: `Impact, "Arial Black", "Anton", "Oswald", "Helvetica Neue", system-ui, sans-serif`, weight: 900, lh: 1.02, upper: true },
  "documentary-serif": { family: `Georgia, Cambria, "Times New Roman", serif`, weight: 700, lh: 1.1 },
  "clean-minimal": { family: `"Segoe UI", "Inter", "Helvetica Neue", system-ui, sans-serif`, weight: 600, lh: 1.12 },
  "temiz-modern": { family: `"Segoe UI", "Inter", "Helvetica Neue", system-ui, sans-serif`, weight: 600, lh: 1.12 },
  neon: { family: `"Bahnschrift", "Segoe UI", "Helvetica Neue", system-ui, sans-serif`, weight: 700, lh: 1.08, neon: true },
  "label-box": { family: `"Arial Black", "Segoe UI", system-ui, sans-serif`, weight: 900, lh: 1.08, box: "#ffd400", fill: "#111111" },
};
const FAMILIES: Record<string, string> = {
  Impact: `Impact, "Arial Black", "Anton", "Oswald", system-ui, sans-serif`,
  "Arial Black": `"Arial Black", "Helvetica Neue", system-ui, sans-serif`,
  "Segoe UI": `"Segoe UI", "Inter", "Helvetica Neue", system-ui, sans-serif`,
  Bahnschrift: `Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif`,
  Georgia: `Georgia, "Times New Roman", serif`,
  Cambria: `Cambria, Georgia, serif`,
  Consolas: `Consolas, Menlo, "DejaVu Sans Mono", monospace`,
};
/** [value, label] for the font picker: presets first, then plain fonts. */
export const FONT_CHOICES: [string, string][] = [
  ["youtube-bold", "YouTube bold"], ["documentary-serif", "Documentary serif"], ["clean-minimal", "Clean minimal"], ["neon", "Neon"], ["label-box", "Label box"],
  ...Object.keys(FAMILIES).map((f) => [f, f] as [string, string]),
];

function fontOf(l: Json) {
  const p = TEXT_PRESETS[l.font];
  if (p) return p;
  const weight = l.weight ?? (["Impact", "Arial Black"].includes(l.font) ? 900 : 700);
  return { family: FAMILIES[l.font] || (l.font ? `"${l.font}", system-ui, sans-serif` : FAMILIES.Impact), weight, lh: 1.05 } as (typeof TEXT_PRESETS)[string];
}

const norm = (w: string) => w.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Words of the text to paint in the highlight colour: an array or a comma / space separated string. */
export function highlightSet(l: Json, vals: Json): Set<string> {
  const raw = Array.isArray(l.highlightWords) ? l.highlightWords.join(" ") : String(l.highlightWords ?? "");
  return new Set(fillSlots(raw, vals).split(/[\s,]+/).map(norm).filter(Boolean));
}

/** Break the text into lines that fit `maxW` at the current font: its own line breaks first, then words. */
export function wrapLines(g: { measureText: (s: string) => { width: number } }, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(""); continue; }
    let line = words[0];
    for (const w of words.slice(1)) {
      const next = `${line} ${w}`;
      if (g.measureText(next).width <= maxW) line = next;
      else { out.push(line); line = w; }
    }
    out.push(line);
  }
  return out;
}

/** The largest font size (px) at which the wrapped text fits the box, starting from `start`. */
export function fitText(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, start: number, w: number, h: number, lh: number): { px: number; lines: string[] } {
  let px = Math.max(6, start);
  for (let i = 0; i < 80; i++) {
    g.font = font(px);
    const lines = wrapLines(g, text, w);
    const widest = Math.max(0, ...lines.map((s) => g.measureText(s).width));
    if ((lines.length * px * lh <= h * 1.02 && widest <= w * 1.01) || px <= 6) return { px, lines };
    px *= 0.95;
  }
  g.font = font(px);
  return { px, lines: wrapLines(g, text, w) };
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export function drawText(g: CanvasRenderingContext2D, l: Json, doc: Json, W: number, H: number) {
  const vals = doc.values || {};
  const [bx, by, bw, bh] = boxOf(l).map((v, i) => v * (i % 2 ? H : W));
  const f = fontOf(l);
  let text = fillSlots(l.content ?? l.text ?? doc.values?.TITLE ?? l.desc ?? "", vals).trim();
  if (!text) return;
  if (l.uppercase ?? f.upper) text = text.toLocaleUpperCase();
  const lh = l.lineHeight ?? f.lh;
  const box = l.bg === null ? null : l.bg ?? f.box ?? null;
  const pad = box ? 0.22 : 0;
  const style = (px: number) => `${l.italic ? "italic " : ""}${f.weight} ${px}px ${f.family}`;
  const start = l.size ? l.size * H : bh / lh;
  const { px, lines } = fitText(g, text, style, start, bw * (1 - pad * 0.5), bh * (1 - pad * 0.4), lh);
  g.save();
  g.font = style(px);
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const align: "left" | "center" | "right" = l.align || "center";
  const fill = l.fill ?? l.color ?? f.fill ?? "#ffffff";
  const strokeColor = l.stroke ?? "#000000";
  // strokeW: the outline you see, as a share of the font size; strokeWidth (older templates): the pen width
  const lw = l.strokeW != null ? 2 * l.strokeW * px : l.strokeWidth != null ? l.strokeWidth * px : f.neon || box ? 0 : 0.16 * px;
  const hi = highlightSet(l, vals);
  const hiColor = l.highlight || "#ffd400";
  const lineH = px * lh;
  const top = by + bh / 2 - (lines.length * lineH) / 2 + lineH / 2;
  const widths = lines.map((s) => g.measureText(s).width);
  const xOf = (lw2: number) => (align === "left" ? bx : align === "right" ? bx + bw - lw2 : bx + (bw - lw2) / 2);
  if (box) {
    const p = px * pad;
    const wide = Math.max(...widths);
    g.fillStyle = box;
    roundRect(g, xOf(wide) - p, top - lineH / 2 - p * 0.5, wide + 2 * p, lines.length * lineH + p, Math.min(px * 0.18, 18));
    g.fill();
  }
  const words = (s: string) => s.split(/(\s+)/);
  for (const pass of ["shadow", "stroke", "fill"] as const) {
    if (pass === "shadow" && !(l.shadow || f.neon)) continue;
    if (pass === "stroke" && lw <= 0) continue;
    lines.forEach((line, i) => {
      const y = top + i * lineH;
      let x = xOf(widths[i]);
      for (const part of words(line)) {
        const pw = g.measureText(part).width;
        if (part.trim()) {
          const c = hi.has(norm(part)) ? hiColor : fill;
          if (pass === "shadow") {
            g.save();
            g.shadowColor = f.neon ? c : "rgba(0,0,0,.65)";
            g.shadowBlur = f.neon ? px * 0.45 : px * 0.14;
            g.shadowOffsetX = f.neon ? 0 : px * 0.04;
            g.shadowOffsetY = f.neon ? 0 : px * 0.06;
            g.fillStyle = f.neon ? c : "rgba(0,0,0,.65)";
            if (lw > 0) { g.lineWidth = lw; g.strokeStyle = g.fillStyle; g.strokeText(part, x, y); }
            g.fillText(part, x, y);
            g.restore();
          } else if (pass === "stroke") {
            g.lineWidth = lw;
            g.strokeStyle = strokeColor;
            g.strokeText(part, x, y);
          } else {
            g.fillStyle = c;
            g.fillText(part, x, y);
          }
        }
        x += pw;
      }
    });
  }
  g.restore();
}

const ARROW_VEC: Record<string, [number, number]> = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1], "up-right": [1, -1], "down-right": [1, 1], "down-left": [-1, 1], "up-left": [-1, -1] };

/** One of the marks Linnea draws on top: arrow, circle, x-mark, check, badge. */
export function drawMark(g: CanvasRenderingContext2D, l: Json, doc: Json, W: number, H: number) {
  const [x, y, w, h] = boxOf(l).map((v, i) => v * (i % 2 ? H : W));
  const kind = effectKind(l);
  const dflt = kind === "check" ? "#22c55e" : kind === "badge" ? "#ef4444" : "#ef2b2b";
  const color = l.stroke || l.color || l.fill || dflt;
  const cx = x + w / 2, cy = y + h / 2;
  const lw = Math.max(3, Math.min(W, H) * (l.thick ?? 0.014));
  g.save();
  g.translate(cx, cy);
  if (l.rot) g.rotate((l.rot * Math.PI) / 180);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.shadowColor = "rgba(0,0,0,.55)";
  g.shadowBlur = lw * 1.2;
  g.shadowOffsetY = lw * 0.25;
  const outlined = (draw: () => void) => {
    g.strokeStyle = "rgba(0,0,0,.85)";
    g.lineWidth = lw * 1.7;
    draw();
    g.stroke();
    g.shadowColor = "transparent";
    g.strokeStyle = color;
    g.lineWidth = lw;
    draw();
    g.stroke();
  };
  if (kind === "circle") {
    outlined(() => { g.beginPath(); g.ellipse(0, 0, Math.max(1, w / 2 - lw), Math.max(1, h / 2 - lw), 0, 0, Math.PI * 2); });
  } else if (kind === "x-mark") {
    const r = Math.min(w, h) / 2 - lw;
    outlined(() => { g.beginPath(); g.moveTo(-r, -r); g.lineTo(r, r); g.moveTo(r, -r); g.lineTo(-r, r); });
  } else if (kind === "check") {
    const r = Math.min(w, h) / 2 - lw;
    outlined(() => { g.beginPath(); g.moveTo(-r, 0); g.lineTo(-r * 0.25, r * 0.7); g.lineTo(r, -r * 0.75); });
  } else if (kind === "badge") {
    const r = Math.min(w, h) / 2;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.shadowColor = "transparent";
    g.lineWidth = Math.max(2, r * 0.1);
    g.strokeStyle = "#ffffff";
    g.stroke();
    const label = fillSlots(l.content ?? l.text ?? String(l.name || "").match(/\d+/)?.[0] ?? "", doc.values || {});
    if (label) {
      const style = (px: number) => `900 ${px}px Impact, "Arial Black", system-ui, sans-serif`;
      const { px } = fitText(g, label, style, r * 1.1, r * 1.4, r * 1.3, 1);
      g.font = style(px);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = l.textColor || "#ffffff";
      g.fillText(label, 0, r * 0.04);
    }
  } else if (kind === "arrow") {
    const [vx, vy] = ARROW_VEC[l.dir || "right"] || ARROW_VEC.right;
    const half = Math.hypot((vx * w) / 2, (vy * h) / 2) || w / 2;
    const n = Math.hypot(vx, vy);
    const [ux, uy] = [vx / n, vy / n];
    const len = half * 2 - lw * 2;
    const head = Math.min(len * 0.45, Math.max(lw * 3.2, Math.min(w, h) * 0.45));
    const [sx, sy, ex, ey] = [-ux * len / 2, -uy * len / 2, ux * len / 2, uy * len / 2];
    const [bx2, by2] = [ex - ux * head * 0.8, ey - uy * head * 0.8];
    const tip = () => {
      g.beginPath();
      g.moveTo(ex, ey);
      g.lineTo(ex - ux * head - uy * head * 0.6, ey - uy * head + ux * head * 0.6);
      g.lineTo(ex - ux * head + uy * head * 0.6, ey - uy * head - ux * head * 0.6);
      g.closePath();
    };
    // outline, then colour: shaft and head
    g.strokeStyle = "rgba(0,0,0,.85)";
    g.lineWidth = lw * 2.2;
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(bx2, by2); g.stroke();
    tip(); g.lineWidth = lw * 0.7; g.stroke();
    g.shadowColor = "transparent";
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = lw * 1.5;
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(bx2, by2); g.stroke();
    tip(); g.fill();
  }
  g.restore();
}

/** Draw the document: with `bg` (a chosen variant) it is the final picture; without, a layout sketch where every
 *  layer the image must show is a labelled block. Layers go far to near (depth 100 .. 0). */
export function drawThumb(g: CanvasRenderingContext2D, doc: Json, W: number, H: number, bg: HTMLImageElement | null, sketch: boolean) {
  g.clearRect(0, 0, W, H);
  if (bg) {
    const s = Math.max(W / bg.width, H / bg.height);
    g.drawImage(bg, (W - bg.width * s) / 2, (H - bg.height * s) / 2, bg.width * s, bg.height * s);
  } else {
    g.fillStyle = "#16181d";
    g.fillRect(0, 0, W, H);
  }
  const layers: Json[] = (doc.layers || []).map((l: Json, i: number) => [l, i] as const)
    .filter(([l]: any) => !l.hidden)
    .sort((a: any, b: any) => (b[0].depth ?? 50) - (a[0].depth ?? 50) || a[1] - b[1])
    .map(([l]: any) => l);
  for (const l of layers) {
    if (l.type === "text") drawText(g, l, doc, W, H);
    else if (isMark(l)) drawMark(g, l, doc, W, H);
    else if (sketch && l.type !== "background") {
      const [x, y, w, h] = boxOf(l).map((v, i) => v * (i % 2 ? H : W));
      const base = TYPE_COLOR[l.type] || "#555555";
      g.save();
      g.fillStyle = base + "55";
      g.strokeStyle = l.color || base;
      g.lineWidth = Math.max(2, W / 400);
      if (l.type === "zone") g.setLineDash([W / 120, W / 160]);
      g.beginPath();
      const shape = l.shape || l.kind;
      if (shape === "circle" || shape === "ellipse" || l.kind === "glow") g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      else g.rect(x, y, w, h);
      g.fill();
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "#fff";
      g.font = `600 ${Math.max(14, W / 70)}px "Segoe UI", system-ui, sans-serif`;
      g.textAlign = "left";
      g.textBaseline = "top";
      g.fillText(l.name || l.type, x + 8, y + 6);
      g.restore();
    }
  }
}

/** The pixel size of a thumbnail format. */
export const sizeOf = (format: string): [number, number] => (format === "9:16" ? [1080, 1920] : format === "1:1" ? [1080, 1080] : [1280, 720]);

/** A JPEG data URL under `max` bytes when it can be, lowering the quality step by step. */
export function jpegUnder(c: HTMLCanvasElement, max: number): { url: string; bytes: number; quality: number } {
  let best = { url: "", bytes: Infinity, quality: 0 };
  for (const q of [0.92, 0.86, 0.8, 0.72, 0.62]) {
    const url = c.toDataURL("image/jpeg", q);
    const bytes = Math.floor(((url.length - url.indexOf(",") - 1) * 3) / 4);
    best = { url, bytes, quality: q };
    if (bytes <= max) break;
  }
  return best;
}
