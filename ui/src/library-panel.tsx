// the library of movements and text (AniCraft: Motion Presets, text styles, Movie Explorer with find and
// replace;). A tab on the left of the film editor with three parts:
// - Motions: ready movements ("Enter from below", "Stamp"...) and the ones you keep from an element, put on the
//   chosen element (code element: keys in its edit, as offsets; layer: keys in the layer, at its own place). An entrance
//   starts where the element starts, an exit ends where it ends; "na playhead" puts either at the playhead.
// - Styles de text: Title, Caption... and your own, put on the chosen text layers (font, size, colour, shadow...);
//   a text drawn by the code only takes the colour.
// - Find e swap: every text of the film (the code's and the layers'), found by a word, replaced one by one or all.
import { tx, DEC } from "./i18n";
import { useEffect, useMemo, useState } from "react";
import { Bookmark, Captions, Repeat, Replace, Search, Trash2 } from "lucide-react";
import { valorEm } from "./motion-editor";
import { GraphicTemplates } from "./graphic-templates";
import { DadosTable } from "./data-panel";
import { evalItem } from "./Motion";
import type { Reg } from "./Elements";

type Json = any;
const load = (k: string, d: any) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const store = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const ENTER = [0.16, 1, 0.3, 1], EXIT = [0.7, 0, 0.84, 0];

// a movement: keys from t = 0 (entrance: from the element's start) or ending at t = 0 (exit: t <= 0, up to its end);
// values are offsets from where the element is (dx, dy in px; scale and opacity as factors; rot in degrees)
type KM = { t: number; dx?: number; dy?: number; s?: number; o?: number; r?: number; ease?: string; bez?: number[] };
export type Motion = { name: string; kind: "enter" | "exit" | "playhead"; keys: KM[] };
/** Keys that shake around the place: a fixed pattern of offsets, getting smaller at the end, back to zero. */
function shake(dur: number, px: number, gr: number): KM[] {
  const n = Math.round(dur / 0.05), out: KM[] = [{ t: 0 }];
  for (let i = 1; i < n; i++) {
    const f = 1 - i / n;
    out.push({ t: Math.round(i * 0.05 * 1000) / 1000, dx: Math.round(Math.sin(i * 2.7) * px * f), dy: Math.round(Math.cos(i * 1.9) * px * 0.7 * f), r: Math.round(Math.sin(i * 3.3) * gr * f * 10) / 10, ease: "linear" });
  }
  out.push({ t: Math.round(n * 0.05 * 1000) / 1000, dx: 0, dy: 0, r: 0, ease: "out" });
  return out;
}
export const MOV_FACTORY: Motion[] = [
  { name: "Enter from below", kind: "enter", keys: [{ t: 0, dy: 220, o: 0 }, { t: 0.5, bez: ENTER }] },
  { name: "Enter from above", kind: "enter", keys: [{ t: 0, dy: -220, o: 0 }, { t: 0.5, bez: ENTER }] },
  { name: "Enter from the left", kind: "enter", keys: [{ t: 0, dx: -320, o: 0 }, { t: 0.5, bez: ENTER }] },
  { name: "Enter from the right", kind: "enter", keys: [{ t: 0, dx: 320, o: 0 }, { t: 0.5, bez: ENTER }] },
  { name: "Appear", kind: "enter", keys: [{ t: 0, o: 0 }, { t: 0.4, bez: ENTER }] },
  { name: "Grow", kind: "enter", keys: [{ t: 0, s: 0.6, o: 0 }, { t: 0.45, ease: "back" }] },
  { name: "Stamp", kind: "enter", keys: [{ t: 0, s: 1.75, o: 0 }, { t: 0.12, o: 1, ease: "in" }, { t: 0.35, ease: "back" }] },
  { name: "Exit down", kind: "exit", keys: [{ t: -0.45 }, { t: 0, dy: 220, o: 0, bez: EXIT }] },
  { name: "Exit up", kind: "exit", keys: [{ t: -0.45 }, { t: 0, dy: -220, o: 0, bez: EXIT }] },
  { name: "Vanish", kind: "exit", keys: [{ t: -0.4 }, { t: 0, o: 0, bez: EXIT }] },
  { name: "Pulse", kind: "playhead", keys: [{ t: 0 }, { t: 0.15, s: 1.08, ease: "out" }, { t: 0.35, ease: "inOut" }] },
  // shake (EffectCraft's wiggle), the same every time (no random: the film must look the same at each second)
  { name: "Shake", kind: "playhead", keys: shake(0.6, 7, 1.5) },
  { name: "Strong shake", kind: "playhead", keys: shake(0.8, 16, 4) },
];
const NAMES_MOV: Record<string, string> = { Shake: "Shake", "Strong shake": "Strong shake", "Enter from below": "In from below", "Enter from above": "In from above", "Enter from the left": "In from the left", "Enter from the right": "In from the right", Appear: "Fade in", Grow: "Pop in", "Stamp": "Stamp", "Exit down": "Out downwards", "Exit up": "Out upwards", Vanish: "Fade out", Pulse: "Pulse" };
/** movements made for the beat (short, back to where they were) */
const BEAT: Motion[] = [
  { name: "Pulse on the beat", kind: "playhead", keys: [{ t: 0 }, { t: 0.08, s: 1.08, ease: "out" }, { t: 0.3, ease: "inOut" }] },
  { name: "Flash on the beat", kind: "playhead", keys: [{ t: 0 }, { t: 0.06, o: 0.55, ease: "out" }, { t: 0.28, ease: "inOut" }] },
  { name: "Jump on the beat", kind: "playhead", keys: [{ t: 0 }, { t: 0.08, dy: -18, ease: "out" }, { t: 0.3, ease: "bounce" }] },
];
const nameMov = (m: Motion) => (BEAT.includes(m) ? tx(m.name) : NAMES_MOV[m.name] && MOV_FACTORY.includes(m) ? tx(NAMES_MOV[m.name]) : m.name);
const KIND: Record<string, string> = { enter: "starts with the element", exit: "ends with the element", playhead: "at the playhead" };

/** Where the movement starts (first key) for an element that lives from t0 to t1, with the playhead at t. */
function begin(m: Motion, t0: number, t1: number, t: number, inPlayhead: boolean) {
  const start = Math.min(...m.keys.map((k) => k.t));
  if (inPlayhead || m.kind === "playhead") return m.kind === "exit" ? t - start : t;
  return m.kind === "exit" ? t1 + start : t0;
}
const inputs = (m: Motion) => ({ dx: m.keys.some((k) => k.dx !== undefined), dy: m.keys.some((k) => k.dy !== undefined), s: m.keys.some((k) => k.s !== undefined), r: m.keys.some((k) => k.r !== undefined), o: m.keys.some((k) => k.o !== undefined) });
const keysOutside = (ks: Json[], a: number, b: number) => ks.filter((k) => k.t < a - 0.005 || k.t > b + 0.005);
/** The element's edit with the movement: keys as offsets from where it is at that second. */
export function movInElement(m: Motion, e: Json, T: number): Json {
  const start = Math.min(...m.keys.map((k) => k.t)), end = Math.max(...m.keys.map((k) => k.t));
  const a = T, b = T + (end - start);
  // where the element is without the keys the movement replaces
  const outside = { ...(e || {}), keys: keysOutside(e?.keys || [], a, b) };
  const base = (p: any, tt: number) => valorEm(outside, p, tt);
  const usa = inputs(m);
  const newKeys = m.keys.map((k, i) => {
    const tt = r3(T + k.t - start);
    // the first and the last key hold every value the movement uses; a key in the middle only its own
    const everything = i === 0 || i === m.keys.length - 1;
    const out: Json = { t: tt };
    if (usa.dx && (everything || k.dx !== undefined)) out.dx = r3(base("dx", tt) + (k.dx || 0));
    if (usa.dy && (everything || k.dy !== undefined)) out.dy = r3(base("dy", tt) + (k.dy || 0));
    if (usa.s && (everything || k.s !== undefined)) out.scale = r3(base("scale", tt) * (k.s ?? 1));
    if (usa.r && (everything || k.r !== undefined)) out.rot = r3(base("rot", tt) + (k.r || 0));
    if (usa.o && (everything || k.o !== undefined)) out.opacity = r3(base("opacity", tt) * (k.o ?? 1));
    if (k.ease) out.ease = k.ease;
    if (k.bez) out.bez = k.bez;
    return out;
  });
  return { ...(e || {}), keys: [...keysOutside(e?.keys || [], a, b), ...newKeys].sort((x, y) => x.t - y.t) };
}
/** A layer with the movement: keys at its own place (x, y, scale, opacity, rot). */
export function movInLayer(m: Motion, items: Json[], it: Json, T: number): Json {
  const start = Math.min(...m.keys.map((k) => k.t)), end = Math.max(...m.keys.map((k) => k.t));
  const outside = { ...it, keys: keysOutside(it.keys || [], T, T + end - start) };
  const list = items.map((x) => (x.id === it.id ? outside : x));
  const usa = inputs(m);
  const newKeys = m.keys.map((k, i) => {
    const tt = r3(T + k.t - start);
    const v = evalItem(list, outside, tt) || {};
    const everything = i === 0 || i === m.keys.length - 1;
    const out: Json = { t: tt };
    if (usa.dx && (everything || k.dx !== undefined)) out.x = r3((v.x ?? it.x ?? 0) + (k.dx || 0));
    if (usa.dy && (everything || k.dy !== undefined)) out.y = r3((v.y ?? it.y ?? 0) + (k.dy || 0));
    if (usa.s && (everything || k.s !== undefined)) out.scale = r3((v.scale ?? 1) * (k.s ?? 1));
    if (usa.r && (everything || k.r !== undefined)) out.rot = r3((v.rot ?? 0) + (k.r || 0));
    if (usa.o && (everything || k.o !== undefined)) out.opacity = r3((v.opacity ?? 1) * (k.o ?? 1));
    if (k.ease) out.ease = k.ease;
    if (k.bez) out.bez = k.bez;
    return out;
  });
  return { ...it, keys: [...keysOutside(it.keys || [], T, T + end - start), ...newKeys].sort((x, y) => x.t - y.t) };
}
/** A movement kept from an element's keys (times from its first key, values as offsets from it). */
export function movOfElement(name: string, e: Json): Motion | null {
  const ks = [...(e?.keys || [])].sort((a, b) => a.t - b.t);
  if (ks.length < 2) return null;
  const k0 = ks[0], v0 = (p: any) => valorEm(e, p, k0.t);
  return { name, kind: "playhead", keys: ks.map((k) => {
    const out: KM = { t: r3(k.t - k0.t) };
    const d = (p: any) => valorEm(e, p, k.t);
    if (Math.abs(d("dx") - v0("dx")) > 1e-3) out.dx = r3(d("dx") - v0("dx"));
    if (Math.abs(d("dy") - v0("dy")) > 1e-3) out.dy = r3(d("dy") - v0("dy"));
    if (Math.abs(d("rot") - v0("rot")) > 1e-3) out.r = r3(d("rot") - v0("rot"));
    if (Math.abs(d("scale") - v0("scale")) > 1e-3) out.s = r3(d("scale") / (v0("scale") || 1));
    if (Math.abs(d("opacity") - v0("opacity")) > 1e-3) out.o = r3(d("opacity") / (v0("opacity") || 1));
    if (k.ease) out.ease = k.ease;
    if (k.bez) out.bez = k.bez;
    return out;
  }) };
}

// ---------- text styles ----------
export type Style = { name: string; s: Json };
const CAMPOS_TEXT = ["font", "size", "weight", "italic", "align", "spacing", "lineHeight", "upper", "color", "stroke", "strokeWidth", "bg", "bg2", "gradAngle", "radius", "border", "borderWidth", "shadow", "shadowBlur", "shadowX", "shadowY"];
export const STYLES_FACTORY: Style[] = [
  { name: "Title", s: { font: "Rubik", weight: 800, size: 96, color: "#F7F5EF", align: "center", lineHeight: 1.05, shadow: "rgba(0,0,0,0.35)", shadowBlur: 14, shadowY: 4 } },
  { name: "Caption", s: { font: "Rubik", weight: 700, size: 54, color: "#FFFFFF", align: "center", lineHeight: 1.15, shadow: "rgba(0,0,0,0.6)", shadowBlur: 10, shadowY: 2 } },
  { name: "Accent", s: { font: "Rubik", weight: 800, size: 64, color: "#C9962B", align: "center", upper: true, spacing: 1 } },
  { name: "Label", s: { font: "Public Sans", weight: 600, size: 36, color: "#14213D", bg: "#F7F5EF", radius: 10, align: "center" } },
];
const NAMES_STYLE: Record<string, string> = { "Title": "Title", "Caption": "Caption", "Accent": "Highlight", "Label": "Label" };
const nameStyle = (e: Style) => (NAMES_STYLE[e.name] && STYLES_FACTORY.includes(e) ? tx(NAMES_STYLE[e.name]) : e.name);
export const styleOf = (name: string, it: Json): Style => ({ name, s: Object.fromEntries(CAMPOS_TEXT.filter((k) => it[k] !== undefined).map((k) => [k, it[k]])) });
/** The layer with the style: the style's fields set, the other text fields cleared (so it looks the same every time). */
export const withStyle = (it: Json, e: Style) => { const o = { ...it }; for (const k of CAMPOS_TEXT) delete o[k]; return { ...o, ...e.s }; };

// ---------- ready text animations (EffectCraft's text animators), on what linnea2d.js already draws:
// `split` {by, anim, dur, stagger, order, out} and `typing` + `reveal`. One click sets them on the chosen text layers.
export type TextAnim = { name: string; p: Json | null };
export const TEXT_ANIM: TextAnim[] = [
  { name: "Typewriter", p: { typing: "chars", reveal: 1.2 } },
  { name: "Letters rising", p: { split: { by: "char", anim: "rise", dur: 0.45, stagger: 0.03, order: "forward" } } },
  { name: "Words popping", p: { split: { by: "word", anim: "pop", dur: 0.5, stagger: 0.08, order: "forward" } } },
  { name: "Blur coming in", p: { split: { by: "word", anim: "blur", dur: 0.6, stagger: 0.06, order: "forward" } } },
  { name: "Lines sliding in", p: { split: { by: "line", anim: "slide", dur: 0.5, stagger: 0.2, order: "forward" } } },
  { name: "Letters from the middle", p: { split: { by: "char", anim: "fade", dur: 0.35, stagger: 0.035, order: "center" } } },
  { name: "Letters in a wave", p: { split: { by: "char", anim: "wave", dur: 0.5, stagger: 0.04, order: "forward" } } },
  { name: "Words dropping, in and out", p: { split: { by: "word", anim: "drop", dur: 0.45, stagger: 0.08, order: "forward", out: true } } },
  { name: "No text animation", p: null },
];
/** The layer with the text animation (the same fields the Inspector's "By parts" and "Typing" set). */
export function withTextAnim(it: Json, a: TextAnim): Json {
  const o = { ...it }; delete o.split; delete o.typing; delete o.reveal;
  if (!a.p) return o;
  if (a.p.split) return { ...o, split: { ...a.p.split }, anim: it.anim || "none", animOut: it.animOut || "none" };
  return { ...o, ...a.p };
}
/** the same look for text drawn by the film's code (linnea2d.js splitAuto): typing becomes letters
 *  fading in one after the other; `base` = when the clock starts if the element has no start of its own. */
export function splitOfCode(a: TextAnim, base: "word" | "phrase"): Json | undefined {
  if (!a.p) return undefined;
  if (a.p.typing) return { by: a.p.typing === "words" ? "word" : "char", anim: "fade", dur: 0.05, stagger: a.p.typing === "words" ? 0.12 : 0.04, base };
  const { out, ...s } = a.p.split; void out;
  return { ...s, base };
}
/** How long the text takes to come in with it (to play the look before applying). */
export function durationTextAnim(it: Json, a: TextAnim): number {
  if (!a.p) return 0;
  if (a.p.typing) return a.p.reveal || 1.2;
  const sp = a.p.split, s = String(it.text ?? "");
  const n = sp.by === "char" ? s.replace(/\s/g, "").length : sp.by === "word" ? s.split(/\s+/).filter(Boolean).length : s.split("\n").length;
  return (sp.start || 0) + sp.dur + sp.stagger * Math.max(0, n - 1);
}

// ---------- the panel ----------
type Found = { kind: "el" | "layer"; id: string; field: string; name: string; text: string; t0: number };
/** a look at a change before it is made (edits of the code's elements or the layers), playing from a to b. */
export type Sample = { e?: Json; l?: Json[]; a: number; b: number };
export function Library({ reg, E, L, selEl, chosen, t, seek, pickEl, select, say, sample, frame, beats }: {
  reg: Reg[]; E: Json; L: Json; selEl: string; chosen: string[]; t: number; seek: (t: number) => void;
  pickEl: (id: string, t0: number, t1: number) => void; select: (ids: string[]) => void; say: (s: string) => void;
  sample?: (q: Sample | null) => void; frame?: { W: number; H: number; dur: number };
  beats?: { times: number[]; find: () => void };
}) {
  const [tab, setTab] = useState<"mov" | "style" | "mod" | "dados" | "find">("mov");
  const [inPlayhead, setInPlayhead] = useState(false);
  const [myMov, setMyMov0] = useState<Motion[]>(() => load("ws.motions", []));
  const setMyMov = (m: Motion[]) => { setMyMov0(m); store("ws.motions", m); };
  const [myStyle, setMyStyle0] = useState<Style[]>(() => load("ws.styles", []));
  const setMyStyle = (m: Style[]) => { setMyStyle0(m); store("ws.styles", m); };
  const [q, setQ] = useState("");
  const [swap, setSwap] = useState("");
  const [upper, setUpper] = useState(false);
  const layers: Json[] = L.items || [];
  const picked = layers.filter((x) => chosen.includes(x.id));
  const r = reg.find((x) => x.id === selEl);
  const target = selEl ? tx("Element: {0}", r?.label || selEl) : picked.length === 1 ? tx("Layer: {0}", picked[0].label || picked[0].text || picked[0].kind) : picked.length ? tx("{0} layers chosen", picked.length) : "";

  // what a movement or a style would give, without saving it: the hover shows it on the frame
  const withMov = (m: Motion): Sample | null => {
    const dur = Math.max(...m.keys.map((k) => k.t)) - Math.min(...m.keys.map((k) => k.t));
    if (selEl) {
      const ed = E.edits[selEl] || {};
      const t0 = ed.t0 ?? r?.t0 ?? 0, t1 = ed.t1 ?? r?.t1 ?? t0 + 1;
      const T = begin(m, t0, t1, t, inPlayhead);
      return { e: { ...E.edits, [selEl]: movInElement(m, E.edits[selEl], T) }, a: T, b: T + dur };
    }
    if (!picked.length) return null;
    let a = Infinity, b = -Infinity;
    const l = layers.map((x) => {
      if (!chosen.includes(x.id)) return x;
      const T = begin(m, x.t0 ?? 0, x.t1 ?? (x.t0 ?? 0) + 1, t, inPlayhead);
      a = Math.min(a, T); b = Math.max(b, T + dur);
      return movInLayer(m, layers, x, T);
    });
    return { l, a, b };
  };
  const applyMov = (m: Motion) => {
    sample?.(null);
    const q = withMov(m);
    if (!q) { say(tx("Choose an element or a layer first")); return; }
    if (q.e) { E.update(q.e); say(tx("{0}: {1}", nameMov(m), r?.label || selEl)); return; }
    L.update(q.l);
    say(tx("{0}: {1} layers", nameMov(m), picked.length));
  };
  const styled = (e: Style): Sample | null => {
    const texts = picked.filter((x) => x.text !== undefined || x.kind === "text");
    if (texts.length) return { l: layers.map((x) => (texts.some((y) => y.id === x.id) ? withStyle(x, e) : x)), a: t, b: t };
    if (selEl && e.s.color) return { e: { ...E.edits, [selEl]: { ...(E.edits[selEl] || {}), color: e.s.color } }, a: t, b: t };
    return null;
  };
  const textsChosen = () => picked.filter((x) => x.text !== undefined || x.kind === "text");
  const withAnim = (a: TextAnim): Sample | null => {
    const texts = textsChosen();
    if (!texts.length) return null;
    const t0 = Math.min(...texts.map((x) => x.t0 ?? 0));
    const end = Math.max(...texts.map((x) => Math.min((x.t0 ?? 0) + durationTextAnim(x, a) + 0.3, x.t1 ?? Infinity)));
    return { l: layers.map((x) => (texts.some((y) => y.id === x.id) ? withTextAnim(x, a) : x)), a: a.p ? t0 : t, b: a.p ? Math.max(t0 + 0.1, end) : t };
  };
  // on a text drawn by the code (the Captions), or on every word the narration says
  const [baseVoice, setBaseVoice] = useState<"word" | "phrase">("word");
  const textOfCode = !!selEl && !picked.length && (r?.kind === "text" || r?.kind === "auto" || r?.text !== undefined);
  const withAnimEl = (a: TextAnim, every: boolean): Sample | null => {
    const k = every ? "ws:caption" : selEl;
    if (!k) return null;
    const ed = { ...(E.edits[k] || {}) };
    const sp = splitOfCode(a, baseVoice);
    if (sp) ed.split = sp; else delete ed.split;
    return { e: { ...E.edits, [k]: ed }, a: Math.max(0, t - 0.2), b: t + 2 };
  };
  const applyAnimEl = (a: TextAnim, every: boolean) => {
    sample?.(null);
    const q = withAnimEl(a, every);
    if (!q?.e) return;
    E.update(q.e);
    say(a.p ? tx(every ? "{0}: on every word the narration says" : "{0} on {1}", tx(a.name), r?.label || selEl) : tx("Text animation taken off"));
  };
  const applyAnim = (a: TextAnim) => {
    if (textOfCode) { applyAnimEl(a, false); return; }
    sample?.(null);
    const q = withAnim(a);
    if (!q) { say(selEl ? tx("Text drawn by the code does not animate by parts: use a text layer") : tx("Choose a text layer first")); return; }
    L.update(q.l);
    say(tx("{0}: {1} texts", tx(a.name), textsChosen().length));
  };
  // the music's beat becomes keys (EffectCraft's audio to keyframes), with the beats Linnea already finds
  const [each, setEach] = useState(1);
  const inBeat = (m: Motion): Sample | null => {
    const bs = (beats?.times || []).filter((_, i) => i % each === 0);
    const dur = Math.max(...m.keys.map((k) => k.t)) - Math.min(...m.keys.map((k) => k.t));
    const pick = (t0: number, t1: number) => { const out: number[] = []; for (const b of bs) if (b >= t0 && b + dur <= t1 && (!out.length || b - out[out.length - 1] >= dur + 0.02)) out.push(b); return out; };
    if (selEl) {
      const ed = E.edits[selEl] || {};
      const list = pick(ed.t0 ?? r?.t0 ?? 0, ed.t1 ?? r?.t1 ?? Infinity);
      if (!list.length) return null;
      let e2 = ed; for (const b of list) e2 = movInElement(m, e2, b);
      return { e: { ...E.edits, [selEl]: e2 }, a: list[0], b: list[Math.min(3, list.length - 1)] + dur };
    }
    if (!picked.length) return null;
    let a = Infinity, b = -Infinity, n = 0;
    let l = layers;
    for (const x0 of picked) {
      const list = pick(x0.t0 ?? 0, x0.t1 ?? Infinity);
      for (const bt of list) { const x = l.find((y) => y.id === x0.id)!; l = l.map((y) => (y.id === x0.id ? movInLayer(m, l, x, bt) : y)); n++; }
      if (list.length) { a = Math.min(a, list[0]); b = Math.max(b, list[Math.min(3, list.length - 1)] + dur); }
    }
    return n ? { l, a, b } : null;
  };
  const applyBeat = (m: Motion) => {
    sample?.(null);
    if (!beats?.times.length) { say(tx("Find the music's beat first")); return; }
    const q = inBeat(m);
    if (!q) { say(tx("No beat falls inside the chosen one's time")); return; }
    if (q.e) E.update(q.e); else L.update(q.l);
    say(tx("{0} on the beat", nameMov(m)));
  };
  const ver = (q: Sample | null) => { if (q) sample?.(q); };
  const strip = () => sample?.(null);
  useEffect(() => () => sample?.(null), []);
  // repeat the chosen one's movement (its keys, from the first to the last) until it leaves the screen
  const repeat = (ks: Json[], t1: number): Json[] | null => {
    const s = (ks || []).slice().sort((a, b) => a.t - b.t);
    if (s.length < 2) return null;
    const a = s[0].t, per = s[s.length - 1].t - a + 1 / 30;
    if (per <= 0.05) return null;
    const out = [...s];
    for (let k = 1; a + k * per + (per - 1 / 30) <= t1 + 1e-6 && k < 200; k++) for (const q of s) out.push({ ...q, t: Math.round((q.t + k * per) * 1000) / 1000 });
    return out.length > s.length ? out : null;
  };
  const repeatMov = () => {
    if (selEl) {
      const ed = E.edits[selEl] || {};
      const ks = repeat(ed.keys, ed.t1 ?? r?.t1 ?? 0);
      if (!ks) { say(tx("It needs a movement (two keys or more) with room to repeat before it leaves")); return; }
      E.update({ ...E.edits, [selEl]: { ...ed, keys: ks } }); say(tx("Movement repeated until the end: {0} keys", ks.length)); return;
    }
    let n = 0;
    const l = layers.map((x) => { if (!chosen.includes(x.id)) return x; const ks = repeat(x.keys, x.t1 ?? 0); if (!ks) return x; n++; return { ...x, keys: ks }; });
    if (!n) { say(tx("It needs a movement (two keys or more) with room to repeat before it leaves")); return; }
    L.update(l); say(tx("Movement repeated until the end: {0} layers", n));
  };
  const saveMov = () => {
    if (!selEl) { say(tx("Choose an element whose movement has keys")); return; }
    const name = prompt(tx("Name of the movement"));
    if (!name || !name.trim()) return;
    const m = movOfElement(name.trim(), E.edits[selEl]);
    if (!m) { say(tx("This element needs two keys or more to keep a movement")); return; }
    setMyMov([...myMov.filter((x) => x.name !== m.name), m]);
    say(tx("Movement \"{0}\" kept", m.name));
  };
  const applyStyle = (e: Style) => {
    sample?.(null);
    const texts = picked.filter((x) => x.text !== undefined || x.kind === "text");
    if (texts.length) { L.update(layers.map((x) => (texts.some((y) => y.id === x.id) ? withStyle(x, e) : x))); say(tx("{0}: {1} texts", nameStyle(e), texts.length)); return; }
    if (selEl && e.s.color) { E.set(selEl, { color: e.s.color }); say(tx("A text drawn by the code takes only the colour of \"{0}\"", nameStyle(e))); return; }
    say(tx("Choose a text layer first"));
  };
  const saveStyle = () => {
    const it = picked.find((x) => x.text !== undefined || x.kind === "text");
    if (!it) { say(tx("Choose a text layer to keep its style")); return; }
    const name = prompt(tx("Name of the text style"));
    if (!name || !name.trim()) return;
    setMyStyle([...myStyle.filter((x) => x.name !== name.trim()), styleOf(name.trim(), it)]);
    say(tx("Text style \"{0}\" kept", name.trim()));
  };
  // every text of the film
  const all: Found[] = useMemo(() => {
    const out: Found[] = [];
    for (const g of reg) {
      const tx0 = E.edits[g.id]?.text ?? g.text;
      if (typeof tx0 === "string" && tx0.trim()) out.push({ kind: "el", id: g.id, field: "text", name: g.label, text: tx0, t0: g.t0 });
    }
    for (const it of layers) for (const c of ["text", "sub"]) if (typeof it[c] === "string" && it[c].trim()) out.push({ kind: "layer", id: it.id, field: c, name: it.label || it.kind, text: it[c], t0: it.t0 ?? 0 });
    return out.sort((a, b) => a.t0 - b.t0);
  }, [reg, E.edits, layers]);
  const re = useMemo(() => { if (!q) return null; try { return new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), upper ? "g" : "gi"); } catch { return null; } }, [q, upper]);
  const found = re ? all.filter((a) => { re.lastIndex = 0; return re.test(a.text); }) : all;
  const swapAt = (list: Found[]) => {
    if (!re || !list.length) return;
    const ed = { ...E.edits };
    let nEl = 0, nCa = 0;
    for (const a of list.filter((x) => x.kind === "el")) { ed[a.id] = { ...(ed[a.id] || {}), text: a.text.replace(re, swap) }; nEl++; }
    if (nEl) E.update(ed);
    const cs = list.filter((x) => x.kind === "layer");
    if (cs.length) { L.update(layers.map((it) => { const mine = cs.filter((a) => a.id === it.id); if (!mine.length) return it; nCa += mine.length; const o = { ...it }; for (const a of mine) o[a.field] = a.text.replace(re, swap); return o; })); }
    say(tx("Replaced in {0} texts", nEl + nCa));
  };
  const jump = (a: Found) => {
    if (a.kind === "el") { const g = reg.find((x) => x.id === a.id); pickEl(a.id, g?.t0 ?? a.t0, g?.t1 ?? a.t0 + 1); }
    else { select([a.id]); seek(a.t0 + 0.05); }
  };
  const flag = (s: string) => {
    if (!re) return s;
    const pieces: any[] = []; let i = 0; re.lastIndex = 0; let m: RegExpExecArray | null;
    while ((m = re.exec(s)) && m[0]) { pieces.push(s.slice(i, m.index), <mark key={m.index}>{m[0]}</mark>); i = m.index + m[0].length; }
    pieces.push(s.slice(i));
    return pieces;
  };
  const movs = [...MOV_FACTORY, ...myMov], styleList = [...STYLES_FACTORY, ...myStyle];
  return (
    <div className="ws-bib">
      <div className="seg ws-bib-tabs">
        {([["mov", tx("Movements")], ["style", tx("Text styles")], ["mod", tx("Graphic templates")], ["dados", tx("Data")], ["find", tx("Find and replace")]] as const).map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === "dados" && <DadosTable E={E} reg={reg} selEl={selEl} t={t} say={say} sample={sample} />}
      {tab !== "find" && tab !== "mod" && tab !== "dados" && <div className="sec ws-bib-target">{target || tx("Choose an element or a layer on the frame or in the timeline")}</div>}
      {tab === "mov" && <>
        <label className="ws-bib-op"><input type="checkbox" checked={inPlayhead} onChange={(e) => setInPlayhead(e.target.checked)} /> {tx("At the playhead (instead of the element's start or end)")}</label>
        <div className="ws-bib-l">
          {movs.map((m) => (
            <div key={m.name} className="ws-bib-i">
              <button className="grow ws-bib-b" disabled={!target} title={tx(KIND[m.kind])} onClick={() => applyMov(m)}
                onMouseEnter={() => ver(withMov(m))} onMouseLeave={strip} onFocus={() => ver(withMov(m))} onBlur={strip}>{nameMov(m)} <span className="muted">· {tx(KIND[m.kind])}</span></button>
              {!MOV_FACTORY.includes(m) && <button className="btn icon sm ghost" title={tx("Delete")} onClick={() => setMyMov(myMov.filter((x) => x !== m))}><Trash2 /></button>}
            </div>
          ))}
        </div>
        <button className="btn sm ghost" disabled={!target} title={tx("The chosen one's movement, from its first key to its last, again and again until it leaves the screen")} onClick={repeatMov}><Repeat />{tx("Repeat the movement to the end")}</button>
        <button className="btn sm ghost" onClick={saveMov}><Bookmark />{tx("Keep the chosen element's movement…")}</button>
        <div className="sec ws-bib-target">{tx("On the music's beat")}</div>
        {!beats?.times.length
          ? <button className="btn sm ghost" onClick={() => beats?.find()}>{tx("Find the music's beat")}</button>
          : <>
            <div className="seg">{[1, 2, 4].map((n) => <button key={n} className={each === n ? "on" : ""} onClick={() => setEach(n)}>{n === 1 ? tx("Every beat") : tx("Every {0} beats", n)}</button>)}</div>
            <div className="ws-bib-l">
              {BEAT.map((m) => (
                <div key={m.name} className="ws-bib-i">
                  <button className="grow ws-bib-b" disabled={!target} onClick={() => applyBeat(m)} onMouseEnter={() => ver(inBeat(m))} onMouseLeave={strip}>{nameMov(m)} <span className="muted">· {tx("{0} beats", beats.times.length)}</span></button>
                </div>
              ))}
            </div>
          </>}
      </>}
      {tab === "style" && <>
        <div className="ws-bib-l">
          {styleList.map((e) => (
            <div key={e.name} className="ws-bib-i">
              <button className="grow ws-bib-b ws-bib-style" disabled={!target} onClick={() => applyStyle(e)}
                onMouseEnter={() => ver(styled(e))} onMouseLeave={strip} onFocus={() => ver(styled(e))} onBlur={strip}
                style={{ fontFamily: e.s.font ? `"${e.s.font}", var(--font)` : undefined, fontWeight: e.s.weight, color: e.s.color, background: e.s.bg || "#14213D", textTransform: e.s.upper ? "uppercase" : undefined }}>{nameStyle(e)}</button>
              {!STYLES_FACTORY.includes(e) && <button className="btn icon sm ghost" title={tx("Delete")} onClick={() => setMyStyle(myStyle.filter((x) => x !== e))}><Trash2 /></button>}
            </div>
          ))}
        </div>
        <button className="btn sm ghost" onClick={saveStyle}><Bookmark />{tx("Keep the chosen text's style…")}</button>
        <div className="sec ws-bib-target">{tx("How the text comes in (letter by letter, word by word…)")}</div>
        <div className="ws-bib-l">
          {TEXT_ANIM.map((a) => (
            <div key={a.name} className="ws-bib-i">
              <button className="grow ws-bib-b" disabled={!target} onClick={() => applyAnim(a)}
                onMouseEnter={() => ver(textOfCode ? withAnimEl(a, false) : withAnim(a))} onMouseLeave={strip} onFocus={() => ver(textOfCode ? withAnimEl(a, false) : withAnim(a))} onBlur={strip}>{tx(a.name)}</button>
              <button className="btn icon sm ghost" title={tx("On every word the narration says (the Captions)")} onClick={() => applyAnimEl(a, true)}
                onMouseEnter={() => ver(withAnimEl(a, true))} onMouseLeave={strip}><Captions /></button>
            </div>
          ))}
        </div>
        <label className="ws-bib-op" title={tx("For text drawn by the film's code: when each part starts coming in")}>{tx("Starts")}
          <select className="select" value={baseVoice} onChange={(ev) => setBaseVoice(ev.target.value as "word" | "phrase")}>
            <option value="word">{tx("when the word is said")}</option>
            <option value="phrase">{tx("when its phrase starts")}</option>
          </select>
        </label>
      </>}
      {tab === "mod" && frame && <GraphicTemplates items={layers} t={t} dur={frame.dur} W={frame.W} H={frame.H} sample={sample}
        ready={(items, ids, name) => { L.update(items); select(ids); say(tx("{0} put at {1} s", name, t.toFixed(1).replace(".", DEC))); }} />}
      {tab === "find" && <>
        <div className="search"><Search /><input placeholder={tx("Find a word in the film's texts")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="search"><Replace /><input placeholder={tx("Replace with")} value={swap} onChange={(e) => setSwap(e.target.value)} /></div>
        <div className="rowx" style={{ gap: 8 }}>
          <label className="ws-bib-op"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} /> {tx("Match case")}</label>
          <span className="grow" />
          <button className="btn sm" disabled={!re || !found.length} onClick={() => swapAt(found)}>{tx("Replace all ({0})", re ? found.length : 0)}</button>
        </div>
        <div className="sec" style={{ fontSize: 11.5 }}>{q ? tx("{0} of {1} texts", found.length, all.length) : tx("{0} texts in the film", all.length)}</div>
        <div className="ws-bib-l">
          {found.map((a, i) => (
            <div key={a.kind + a.id + a.field + i} className="ws-bib-i ws-bib-txt">
              <button className="grow ws-bib-b" onClick={() => jump(a)} title={tx("Go to it")}>
                <span className="muted num">{a.t0.toFixed(1)} s · {a.kind === "el" ? tx("code") : tx("layer")} · {a.name}</span>
                <span className="ws-bib-t">{flag(a.text)}</span>
              </button>
              {re && <button className="btn sm ghost" title={tx("Replace here")} onClick={() => swapAt([a])}>{tx("Replace")}</button>}
            </div>
          ))}
        </div>
      </>}
    </div>
  );
}
