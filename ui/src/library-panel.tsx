// the library of movements and text (AniCraft: Motion Presets, text styles, Movie Explorer with find and
// replace;). A tab on the left of the film editor with three parts:
// - Movimentos: ready movements ("Entra de baixo", "Carimbo"...) and the ones you keep from an element, put on the
//   chosen element (code element: keys in its edit, as offsets; layer: keys in the layer, at its own place). An entrance
//   starts where the element starts, an exit ends where it ends; "na agulha" puts either at the playhead.
// - Estilos de texto: Título, Legenda... and your own, put on the chosen text layers (font, size, colour, shadow...);
//   a text drawn by the code only takes the colour.
// - Achar e trocar: every text of the film (the code's and the layers'), found by a word, replaced one by one or all.
import { tx, DEC } from "./i18n";
import { useEffect, useMemo, useState } from "react";
import { Bookmark, Captions, Repeat, Replace, Search, Trash2 } from "lucide-react";
import { valorEm } from "./motion-editor";
import { GraphicTemplates } from "./graphic-templates";
import { DadosTabela } from "./data-panel";
import { evalItem } from "./Motion";
import type { Reg } from "./Elements";

type Json = any;
const ler = (k: string, d: any) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const por = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const ENTRA = [0.16, 1, 0.3, 1], SAI = [0.7, 0, 0.84, 0];

// a movement: keys from t = 0 (entrance: from the element's start) or ending at t = 0 (exit: t <= 0, up to its end);
// values are offsets from where the element is (dx, dy in px; scale and opacity as factors; rot in degrees)
type KM = { t: number; dx?: number; dy?: number; s?: number; o?: number; r?: number; ease?: string; bez?: number[] };
export type Movimento = { nome: string; tipo: "entra" | "sai" | "agulha"; keys: KM[] };
/** Keys that shake around the place: a fixed pattern of offsets, getting smaller at the end, back to zero. */
function treme(dur: number, px: number, gr: number): KM[] {
  const n = Math.round(dur / 0.05), out: KM[] = [{ t: 0 }];
  for (let i = 1; i < n; i++) {
    const f = 1 - i / n;
    out.push({ t: Math.round(i * 0.05 * 1000) / 1000, dx: Math.round(Math.sin(i * 2.7) * px * f), dy: Math.round(Math.cos(i * 1.9) * px * 0.7 * f), r: Math.round(Math.sin(i * 3.3) * gr * f * 10) / 10, ease: "linear" });
  }
  out.push({ t: Math.round(n * 0.05 * 1000) / 1000, dx: 0, dy: 0, r: 0, ease: "out" });
  return out;
}
export const MOV_FABRICA: Movimento[] = [
  { nome: "Entra de baixo", tipo: "entra", keys: [{ t: 0, dy: 220, o: 0 }, { t: 0.5, bez: ENTRA }] },
  { nome: "Entra de cima", tipo: "entra", keys: [{ t: 0, dy: -220, o: 0 }, { t: 0.5, bez: ENTRA }] },
  { nome: "Entra da esquerda", tipo: "entra", keys: [{ t: 0, dx: -320, o: 0 }, { t: 0.5, bez: ENTRA }] },
  { nome: "Entra da direita", tipo: "entra", keys: [{ t: 0, dx: 320, o: 0 }, { t: 0.5, bez: ENTRA }] },
  { nome: "Aparece", tipo: "entra", keys: [{ t: 0, o: 0 }, { t: 0.4, bez: ENTRA }] },
  { nome: "Cresce", tipo: "entra", keys: [{ t: 0, s: 0.6, o: 0 }, { t: 0.45, ease: "back" }] },
  { nome: "Carimbo", tipo: "entra", keys: [{ t: 0, s: 1.75, o: 0 }, { t: 0.12, o: 1, ease: "in" }, { t: 0.35, ease: "back" }] },
  { nome: "Sai para baixo", tipo: "sai", keys: [{ t: -0.45 }, { t: 0, dy: 220, o: 0, bez: SAI }] },
  { nome: "Sai para cima", tipo: "sai", keys: [{ t: -0.45 }, { t: 0, dy: -220, o: 0, bez: SAI }] },
  { nome: "Some", tipo: "sai", keys: [{ t: -0.4 }, { t: 0, o: 0, bez: SAI }] },
  { nome: "Pulsa", tipo: "agulha", keys: [{ t: 0 }, { t: 0.15, s: 1.08, ease: "out" }, { t: 0.35, ease: "inOut" }] },
  // shake (EffectCraft's wiggle), the same every time (no random: the film must look the same at each second)
  { nome: "Treme", tipo: "agulha", keys: treme(0.6, 7, 1.5) },
  { nome: "Treme forte", tipo: "agulha", keys: treme(0.8, 16, 4) },
];
const NOMES_MOV: Record<string, string> = { Treme: "Shake", "Treme forte": "Strong shake", "Entra de baixo": "In from below", "Entra de cima": "In from above", "Entra da esquerda": "In from the left", "Entra da direita": "In from the right", Aparece: "Fade in", Cresce: "Pop in", "Carimbo": "Stamp", "Sai para baixo": "Out downwards", "Sai para cima": "Out upwards", Some: "Fade out", Pulsa: "Pulse" };
/** movements made for the beat (short, back to where they were) */
const BATIDA: Movimento[] = [
  { nome: "Pulse on the beat", tipo: "agulha", keys: [{ t: 0 }, { t: 0.08, s: 1.08, ease: "out" }, { t: 0.3, ease: "inOut" }] },
  { nome: "Flash on the beat", tipo: "agulha", keys: [{ t: 0 }, { t: 0.06, o: 0.55, ease: "out" }, { t: 0.28, ease: "inOut" }] },
  { nome: "Jump on the beat", tipo: "agulha", keys: [{ t: 0 }, { t: 0.08, dy: -18, ease: "out" }, { t: 0.3, ease: "bounce" }] },
];
const nomeMov = (m: Movimento) => (BATIDA.includes(m) ? tx(m.nome) : NOMES_MOV[m.nome] && MOV_FABRICA.includes(m) ? tx(NOMES_MOV[m.nome]) : m.nome);
const TIPO: Record<string, string> = { entra: "starts with the element", sai: "ends with the element", agulha: "at the playhead" };

/** Where the movement starts (first key) for an element that lives from t0 to t1, with the playhead at t. */
function inicio(m: Movimento, t0: number, t1: number, t: number, naAgulha: boolean) {
  const ini = Math.min(...m.keys.map((k) => k.t));
  if (naAgulha || m.tipo === "agulha") return m.tipo === "sai" ? t - ini : t;
  return m.tipo === "sai" ? t1 + ini : t0;
}
const campos = (m: Movimento) => ({ dx: m.keys.some((k) => k.dx !== undefined), dy: m.keys.some((k) => k.dy !== undefined), s: m.keys.some((k) => k.s !== undefined), r: m.keys.some((k) => k.r !== undefined), o: m.keys.some((k) => k.o !== undefined) });
const sem = (ks: Json[], a: number, b: number) => ks.filter((k) => k.t < a - 0.005 || k.t > b + 0.005);
/** The element's edit with the movement: keys as offsets from where it is at that second. */
export function movNoElemento(m: Movimento, e: Json, T: number): Json {
  const ini = Math.min(...m.keys.map((k) => k.t)), fim = Math.max(...m.keys.map((k) => k.t));
  const a = T, b = T + (fim - ini);
  // where the element is without the keys the movement replaces
  const fora = { ...(e || {}), keys: sem(e?.keys || [], a, b) };
  const base = (p: any, tt: number) => valorEm(fora, p, tt);
  const usa = campos(m);
  const novas = m.keys.map((k, i) => {
    const tt = r3(T + k.t - ini);
    // the first and the last key hold every value the movement uses; a key in the middle only its own
    const tudo = i === 0 || i === m.keys.length - 1;
    const out: Json = { t: tt };
    if (usa.dx && (tudo || k.dx !== undefined)) out.dx = r3(base("dx", tt) + (k.dx || 0));
    if (usa.dy && (tudo || k.dy !== undefined)) out.dy = r3(base("dy", tt) + (k.dy || 0));
    if (usa.s && (tudo || k.s !== undefined)) out.scale = r3(base("scale", tt) * (k.s ?? 1));
    if (usa.r && (tudo || k.r !== undefined)) out.rot = r3(base("rot", tt) + (k.r || 0));
    if (usa.o && (tudo || k.o !== undefined)) out.opacity = r3(base("opacity", tt) * (k.o ?? 1));
    if (k.ease) out.ease = k.ease;
    if (k.bez) out.bez = k.bez;
    return out;
  });
  return { ...(e || {}), keys: [...sem(e?.keys || [], a, b), ...novas].sort((x, y) => x.t - y.t) };
}
/** A layer with the movement: keys at its own place (x, y, scale, opacity, rot). */
export function movNaCamada(m: Movimento, items: Json[], it: Json, T: number): Json {
  const ini = Math.min(...m.keys.map((k) => k.t)), fim = Math.max(...m.keys.map((k) => k.t));
  const fora = { ...it, keys: sem(it.keys || [], T, T + fim - ini) };
  const lista = items.map((x) => (x.id === it.id ? fora : x));
  const usa = campos(m);
  const novas = m.keys.map((k, i) => {
    const tt = r3(T + k.t - ini);
    const v = evalItem(lista, fora, tt) || {};
    const tudo = i === 0 || i === m.keys.length - 1;
    const out: Json = { t: tt };
    if (usa.dx && (tudo || k.dx !== undefined)) out.x = r3((v.x ?? it.x ?? 0) + (k.dx || 0));
    if (usa.dy && (tudo || k.dy !== undefined)) out.y = r3((v.y ?? it.y ?? 0) + (k.dy || 0));
    if (usa.s && (tudo || k.s !== undefined)) out.scale = r3((v.scale ?? 1) * (k.s ?? 1));
    if (usa.r && (tudo || k.r !== undefined)) out.rot = r3((v.rot ?? 0) + (k.r || 0));
    if (usa.o && (tudo || k.o !== undefined)) out.opacity = r3((v.opacity ?? 1) * (k.o ?? 1));
    if (k.ease) out.ease = k.ease;
    if (k.bez) out.bez = k.bez;
    return out;
  });
  return { ...it, keys: [...sem(it.keys || [], T, T + fim - ini), ...novas].sort((x, y) => x.t - y.t) };
}
/** A movement kept from an element's keys (times from its first key, values as offsets from it). */
export function movDoElemento(nome: string, e: Json): Movimento | null {
  const ks = [...(e?.keys || [])].sort((a, b) => a.t - b.t);
  if (ks.length < 2) return null;
  const k0 = ks[0], v0 = (p: any) => valorEm(e, p, k0.t);
  return { nome, tipo: "agulha", keys: ks.map((k) => {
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
export type Estilo = { nome: string; s: Json };
const CAMPOS_TEXTO = ["font", "size", "weight", "italic", "align", "spacing", "lineHeight", "upper", "color", "stroke", "strokeWidth", "bg", "bg2", "gradAngle", "radius", "border", "borderWidth", "shadow", "shadowBlur", "shadowX", "shadowY"];
export const ESTILOS_FABRICA: Estilo[] = [
  { nome: "Título", s: { font: "Rubik", weight: 800, size: 96, color: "#F7F5EF", align: "center", lineHeight: 1.05, shadow: "rgba(0,0,0,0.35)", shadowBlur: 14, shadowY: 4 } },
  { nome: "Legenda", s: { font: "Rubik", weight: 700, size: 54, color: "#FFFFFF", align: "center", lineHeight: 1.15, shadow: "rgba(0,0,0,0.6)", shadowBlur: 10, shadowY: 2 } },
  { nome: "Destaque", s: { font: "Rubik", weight: 800, size: 64, color: "#C9962B", align: "center", upper: true, spacing: 1 } },
  { nome: "Etiqueta", s: { font: "Public Sans", weight: 600, size: 36, color: "#14213D", bg: "#F7F5EF", radius: 10, align: "center" } },
];
const NOMES_EST: Record<string, string> = { "Título": "Title", "Legenda": "Caption", "Destaque": "Highlight", "Etiqueta": "Label" };
const nomeEst = (e: Estilo) => (NOMES_EST[e.nome] && ESTILOS_FABRICA.includes(e) ? tx(NOMES_EST[e.nome]) : e.nome);
export const estiloDe = (nome: string, it: Json): Estilo => ({ nome, s: Object.fromEntries(CAMPOS_TEXTO.filter((k) => it[k] !== undefined).map((k) => [k, it[k]])) });
/** The layer with the style: the style's fields set, the other text fields cleared (so it looks the same every time). */
export const comEstilo = (it: Json, e: Estilo) => { const o = { ...it }; for (const k of CAMPOS_TEXTO) delete o[k]; return { ...o, ...e.s }; };

// ---------- ready text animations (EffectCraft's text animators), on what linnea2d.js already draws:
// `split` {by, anim, dur, stagger, order, out} and `typing` + `reveal`. One click sets them on the chosen text layers.
export type TextoAnim = { nome: string; p: Json | null };
export const TEXTO_ANIM: TextoAnim[] = [
  { nome: "Typewriter", p: { typing: "chars", reveal: 1.2 } },
  { nome: "Letters rising", p: { split: { by: "char", anim: "rise", dur: 0.45, stagger: 0.03, order: "forward" } } },
  { nome: "Words popping", p: { split: { by: "word", anim: "pop", dur: 0.5, stagger: 0.08, order: "forward" } } },
  { nome: "Blur coming in", p: { split: { by: "word", anim: "blur", dur: 0.6, stagger: 0.06, order: "forward" } } },
  { nome: "Lines sliding in", p: { split: { by: "line", anim: "slide", dur: 0.5, stagger: 0.2, order: "forward" } } },
  { nome: "Letters from the middle", p: { split: { by: "char", anim: "fade", dur: 0.35, stagger: 0.035, order: "center" } } },
  { nome: "Letters in a wave", p: { split: { by: "char", anim: "wave", dur: 0.5, stagger: 0.04, order: "forward" } } },
  { nome: "Words dropping, in and out", p: { split: { by: "word", anim: "drop", dur: 0.45, stagger: 0.08, order: "forward", out: true } } },
  { nome: "No text animation", p: null },
];
/** The layer with the text animation (the same fields the Inspector's "By parts" and "Typing" set). */
export function comTextoAnim(it: Json, a: TextoAnim): Json {
  const o = { ...it }; delete o.split; delete o.typing; delete o.reveal;
  if (!a.p) return o;
  if (a.p.split) return { ...o, split: { ...a.p.split }, anim: it.anim || "none", animOut: it.animOut || "none" };
  return { ...o, ...a.p };
}
/** the same look for text drawn by the film's code (linnea2d.js splitAuto): typing becomes letters
 *  fading in one after the other; `base` = when the clock starts if the element has no start of its own. */
export function splitDoCodigo(a: TextoAnim, base: "palavra" | "frase"): Json | undefined {
  if (!a.p) return undefined;
  if (a.p.typing) return { by: a.p.typing === "words" ? "word" : "char", anim: "fade", dur: 0.05, stagger: a.p.typing === "words" ? 0.12 : 0.04, base };
  const { out, ...s } = a.p.split; void out;
  return { ...s, base };
}
/** How long the text takes to come in with it (to play the look before applying). */
export function duracaoTextoAnim(it: Json, a: TextoAnim): number {
  if (!a.p) return 0;
  if (a.p.typing) return a.p.reveal || 1.2;
  const sp = a.p.split, s = String(it.text ?? "");
  const n = sp.by === "char" ? s.replace(/\s/g, "").length : sp.by === "word" ? s.split(/\s+/).filter(Boolean).length : s.split("\n").length;
  return (sp.start || 0) + sp.dur + sp.stagger * Math.max(0, n - 1);
}

// ---------- the panel ----------
type Achado = { tipo: "el" | "camada"; id: string; campo: string; nome: string; texto: string; t0: number };
/** a look at a change before it is made (edits of the code's elements or the layers), playing from a to b. */
export type Amostra = { e?: Json; l?: Json[]; a: number; b: number };
export function Biblioteca({ reg, E, L, selEl, chosen, t, seek, pickEl, select, say, amostra, quadro, batidas }: {
  reg: Reg[]; E: Json; L: Json; selEl: string; chosen: string[]; t: number; seek: (t: number) => void;
  pickEl: (id: string, t0: number, t1: number) => void; select: (ids: string[]) => void; say: (s: string) => void;
  amostra?: (q: Amostra | null) => void; quadro?: { W: number; H: number; dur: number };
  batidas?: { times: number[]; achar: () => void };
}) {
  const [aba, setAba] = useState<"mov" | "est" | "mod" | "dados" | "achar">("mov");
  const [naAgulha, setNaAgulha] = useState(false);
  const [meusMov, setMeusMov0] = useState<Movimento[]>(() => ler("ws.movimentos", []));
  const setMeusMov = (m: Movimento[]) => { setMeusMov0(m); por("ws.movimentos", m); };
  const [meusEst, setMeusEst0] = useState<Estilo[]>(() => ler("ws.estilos", []));
  const setMeusEst = (m: Estilo[]) => { setMeusEst0(m); por("ws.estilos", m); };
  const [q, setQ] = useState("");
  const [troca, setTroca] = useState("");
  const [maiusc, setMaiusc] = useState(false);
  const camadas: Json[] = L.items || [];
  const escolhidas = camadas.filter((x) => chosen.includes(x.id));
  const r = reg.find((x) => x.id === selEl);
  const alvo = selEl ? tx("Element: {0}", r?.label || selEl) : escolhidas.length === 1 ? tx("Layer: {0}", escolhidas[0].label || escolhidas[0].text || escolhidas[0].kind) : escolhidas.length ? tx("{0} layers chosen", escolhidas.length) : "";

  // what a movement or a style would give, without saving it: the hover shows it on the frame
  const comMov = (m: Movimento): Amostra | null => {
    const dur = Math.max(...m.keys.map((k) => k.t)) - Math.min(...m.keys.map((k) => k.t));
    if (selEl) {
      const ed = E.edits[selEl] || {};
      const t0 = ed.t0 ?? r?.t0 ?? 0, t1 = ed.t1 ?? r?.t1 ?? t0 + 1;
      const T = inicio(m, t0, t1, t, naAgulha);
      return { e: { ...E.edits, [selEl]: movNoElemento(m, E.edits[selEl], T) }, a: T, b: T + dur };
    }
    if (!escolhidas.length) return null;
    let a = Infinity, b = -Infinity;
    const l = camadas.map((x) => {
      if (!chosen.includes(x.id)) return x;
      const T = inicio(m, x.t0 ?? 0, x.t1 ?? (x.t0 ?? 0) + 1, t, naAgulha);
      a = Math.min(a, T); b = Math.max(b, T + dur);
      return movNaCamada(m, camadas, x, T);
    });
    return { l, a, b };
  };
  const aplicaMov = (m: Movimento) => {
    amostra?.(null);
    const q = comMov(m);
    if (!q) { say(tx("Choose an element or a layer first")); return; }
    if (q.e) { E.update(q.e); say(tx("{0}: {1}", nomeMov(m), r?.label || selEl)); return; }
    L.update(q.l);
    say(tx("{0}: {1} layers", nomeMov(m), escolhidas.length));
  };
  const comEst = (e: Estilo): Amostra | null => {
    const textos = escolhidas.filter((x) => x.text !== undefined || x.kind === "text");
    if (textos.length) return { l: camadas.map((x) => (textos.some((y) => y.id === x.id) ? comEstilo(x, e) : x)), a: t, b: t };
    if (selEl && e.s.color) return { e: { ...E.edits, [selEl]: { ...(E.edits[selEl] || {}), color: e.s.color } }, a: t, b: t };
    return null;
  };
  const textosEscolhidos = () => escolhidas.filter((x) => x.text !== undefined || x.kind === "text");
  const comAnim = (a: TextoAnim): Amostra | null => {
    const textos = textosEscolhidos();
    if (!textos.length) return null;
    const t0 = Math.min(...textos.map((x) => x.t0 ?? 0));
    const fim = Math.max(...textos.map((x) => Math.min((x.t0 ?? 0) + duracaoTextoAnim(x, a) + 0.3, x.t1 ?? Infinity)));
    return { l: camadas.map((x) => (textos.some((y) => y.id === x.id) ? comTextoAnim(x, a) : x)), a: a.p ? t0 : t, b: a.p ? Math.max(t0 + 0.1, fim) : t };
  };
  // on a text drawn by the code (the Captions), or on every word the narration says
  const [baseFala, setBaseFala] = useState<"palavra" | "frase">("palavra");
  const textoDoCodigo = !!selEl && !escolhidas.length && (r?.kind === "text" || r?.kind === "auto" || r?.text !== undefined);
  const comAnimEl = (a: TextoAnim, todas: boolean): Amostra | null => {
    const k = todas ? "ws:legenda" : selEl;
    if (!k) return null;
    const ed = { ...(E.edits[k] || {}) };
    const sp = splitDoCodigo(a, baseFala);
    if (sp) ed.split = sp; else delete ed.split;
    return { e: { ...E.edits, [k]: ed }, a: Math.max(0, t - 0.2), b: t + 2 };
  };
  const aplicaAnimEl = (a: TextoAnim, todas: boolean) => {
    amostra?.(null);
    const q = comAnimEl(a, todas);
    if (!q?.e) return;
    E.update(q.e);
    say(a.p ? tx(todas ? "{0}: on every word the narration says" : "{0} on {1}", tx(a.nome), r?.label || selEl) : tx("Text animation taken off"));
  };
  const aplicaAnim = (a: TextoAnim) => {
    if (textoDoCodigo) { aplicaAnimEl(a, false); return; }
    amostra?.(null);
    const q = comAnim(a);
    if (!q) { say(selEl ? tx("Text drawn by the code does not animate by parts: use a text layer") : tx("Choose a text layer first")); return; }
    L.update(q.l);
    say(tx("{0}: {1} texts", tx(a.nome), textosEscolhidos().length));
  };
  // the music's beat becomes keys (EffectCraft's audio to keyframes), with the beats Linnea already finds
  const [cada, setCada] = useState(1);
  const naBatida = (m: Movimento): Amostra | null => {
    const bs = (batidas?.times || []).filter((_, i) => i % cada === 0);
    const dur = Math.max(...m.keys.map((k) => k.t)) - Math.min(...m.keys.map((k) => k.t));
    const escolhe = (t0: number, t1: number) => { const out: number[] = []; for (const b of bs) if (b >= t0 && b + dur <= t1 && (!out.length || b - out[out.length - 1] >= dur + 0.02)) out.push(b); return out; };
    if (selEl) {
      const ed = E.edits[selEl] || {};
      const lista = escolhe(ed.t0 ?? r?.t0 ?? 0, ed.t1 ?? r?.t1 ?? Infinity);
      if (!lista.length) return null;
      let e2 = ed; for (const b of lista) e2 = movNoElemento(m, e2, b);
      return { e: { ...E.edits, [selEl]: e2 }, a: lista[0], b: lista[Math.min(3, lista.length - 1)] + dur };
    }
    if (!escolhidas.length) return null;
    let a = Infinity, b = -Infinity, n = 0;
    let l = camadas;
    for (const x0 of escolhidas) {
      const lista = escolhe(x0.t0 ?? 0, x0.t1 ?? Infinity);
      for (const bt of lista) { const x = l.find((y) => y.id === x0.id)!; l = l.map((y) => (y.id === x0.id ? movNaCamada(m, l, x, bt) : y)); n++; }
      if (lista.length) { a = Math.min(a, lista[0]); b = Math.max(b, lista[Math.min(3, lista.length - 1)] + dur); }
    }
    return n ? { l, a, b } : null;
  };
  const aplicaBatida = (m: Movimento) => {
    amostra?.(null);
    if (!batidas?.times.length) { say(tx("Find the music's beat first")); return; }
    const q = naBatida(m);
    if (!q) { say(tx("No beat falls inside the chosen one's time")); return; }
    if (q.e) E.update(q.e); else L.update(q.l);
    say(tx("{0} on the beat", nomeMov(m)));
  };
  const ver = (q: Amostra | null) => { if (q) amostra?.(q); };
  const tira = () => amostra?.(null);
  useEffect(() => () => amostra?.(null), []);
  // repeat the chosen one's movement (its keys, from the first to the last) until it leaves the screen
  const repete = (ks: Json[], t1: number): Json[] | null => {
    const s = (ks || []).slice().sort((a, b) => a.t - b.t);
    if (s.length < 2) return null;
    const a = s[0].t, per = s[s.length - 1].t - a + 1 / 30;
    if (per <= 0.05) return null;
    const out = [...s];
    for (let k = 1; a + k * per + (per - 1 / 30) <= t1 + 1e-6 && k < 200; k++) for (const q of s) out.push({ ...q, t: Math.round((q.t + k * per) * 1000) / 1000 });
    return out.length > s.length ? out : null;
  };
  const repeteMov = () => {
    if (selEl) {
      const ed = E.edits[selEl] || {};
      const ks = repete(ed.keys, ed.t1 ?? r?.t1 ?? 0);
      if (!ks) { say(tx("It needs a movement (two keys or more) with room to repeat before it leaves")); return; }
      E.update({ ...E.edits, [selEl]: { ...ed, keys: ks } }); say(tx("Movement repeated until the end: {0} keys", ks.length)); return;
    }
    let n = 0;
    const l = camadas.map((x) => { if (!chosen.includes(x.id)) return x; const ks = repete(x.keys, x.t1 ?? 0); if (!ks) return x; n++; return { ...x, keys: ks }; });
    if (!n) { say(tx("It needs a movement (two keys or more) with room to repeat before it leaves")); return; }
    L.update(l); say(tx("Movement repeated until the end: {0} layers", n));
  };
  const guardaMov = () => {
    if (!selEl) { say(tx("Choose an element whose movement has keys")); return; }
    const nome = prompt(tx("Name of the movement"));
    if (!nome || !nome.trim()) return;
    const m = movDoElemento(nome.trim(), E.edits[selEl]);
    if (!m) { say(tx("This element needs two keys or more to keep a movement")); return; }
    setMeusMov([...meusMov.filter((x) => x.nome !== m.nome), m]);
    say(tx("Movement \"{0}\" kept", m.nome));
  };
  const aplicaEst = (e: Estilo) => {
    amostra?.(null);
    const textos = escolhidas.filter((x) => x.text !== undefined || x.kind === "text");
    if (textos.length) { L.update(camadas.map((x) => (textos.some((y) => y.id === x.id) ? comEstilo(x, e) : x))); say(tx("{0}: {1} texts", nomeEst(e), textos.length)); return; }
    if (selEl && e.s.color) { E.set(selEl, { color: e.s.color }); say(tx("A text drawn by the code takes only the colour of \"{0}\"", nomeEst(e))); return; }
    say(tx("Choose a text layer first"));
  };
  const guardaEst = () => {
    const it = escolhidas.find((x) => x.text !== undefined || x.kind === "text");
    if (!it) { say(tx("Choose a text layer to keep its style")); return; }
    const nome = prompt(tx("Name of the text style"));
    if (!nome || !nome.trim()) return;
    setMeusEst([...meusEst.filter((x) => x.nome !== nome.trim()), estiloDe(nome.trim(), it)]);
    say(tx("Text style \"{0}\" kept", nome.trim()));
  };
  // every text of the film
  const todos: Achado[] = useMemo(() => {
    const out: Achado[] = [];
    for (const g of reg) {
      const tx0 = E.edits[g.id]?.text ?? g.text;
      if (typeof tx0 === "string" && tx0.trim()) out.push({ tipo: "el", id: g.id, campo: "text", nome: g.label, texto: tx0, t0: g.t0 });
    }
    for (const it of camadas) for (const c of ["text", "sub"]) if (typeof it[c] === "string" && it[c].trim()) out.push({ tipo: "camada", id: it.id, campo: c, nome: it.label || it.kind, texto: it[c], t0: it.t0 ?? 0 });
    return out.sort((a, b) => a.t0 - b.t0);
  }, [reg, E.edits, camadas]);
  const re = useMemo(() => { if (!q) return null; try { return new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), maiusc ? "g" : "gi"); } catch { return null; } }, [q, maiusc]);
  const achados = re ? todos.filter((a) => { re.lastIndex = 0; return re.test(a.texto); }) : todos;
  const trocaEm = (lista: Achado[]) => {
    if (!re || !lista.length) return;
    const ed = { ...E.edits };
    let nEl = 0, nCa = 0;
    for (const a of lista.filter((x) => x.tipo === "el")) { ed[a.id] = { ...(ed[a.id] || {}), text: a.texto.replace(re, troca) }; nEl++; }
    if (nEl) E.update(ed);
    const cs = lista.filter((x) => x.tipo === "camada");
    if (cs.length) { L.update(camadas.map((it) => { const mine = cs.filter((a) => a.id === it.id); if (!mine.length) return it; nCa += mine.length; const o = { ...it }; for (const a of mine) o[a.campo] = a.texto.replace(re, troca); return o; })); }
    say(tx("Replaced in {0} texts", nEl + nCa));
  };
  const vai = (a: Achado) => {
    if (a.tipo === "el") { const g = reg.find((x) => x.id === a.id); pickEl(a.id, g?.t0 ?? a.t0, g?.t1 ?? a.t0 + 1); }
    else { select([a.id]); seek(a.t0 + 0.05); }
  };
  const marca = (s: string) => {
    if (!re) return s;
    const partes: any[] = []; let i = 0; re.lastIndex = 0; let m: RegExpExecArray | null;
    while ((m = re.exec(s)) && m[0]) { partes.push(s.slice(i, m.index), <mark key={m.index}>{m[0]}</mark>); i = m.index + m[0].length; }
    partes.push(s.slice(i));
    return partes;
  };
  const movs = [...MOV_FABRICA, ...meusMov], ests = [...ESTILOS_FABRICA, ...meusEst];
  return (
    <div className="ws-bib">
      <div className="seg ws-bib-abas">
        {([["mov", tx("Movements")], ["est", tx("Text styles")], ["mod", tx("Graphic templates")], ["dados", tx("Data")], ["achar", tx("Find and replace")]] as const).map(([k, l]) => <button key={k} className={aba === k ? "on" : ""} onClick={() => setAba(k)}>{l}</button>)}
      </div>
      {aba === "dados" && <DadosTabela E={E} reg={reg} selEl={selEl} t={t} say={say} amostra={amostra} />}
      {aba !== "achar" && aba !== "mod" && aba !== "dados" && <div className="sec ws-bib-alvo">{alvo || tx("Choose an element or a layer on the frame or in the timeline")}</div>}
      {aba === "mov" && <>
        <label className="ws-bib-op"><input type="checkbox" checked={naAgulha} onChange={(e) => setNaAgulha(e.target.checked)} /> {tx("At the playhead (instead of the element's start or end)")}</label>
        <div className="ws-bib-l">
          {movs.map((m) => (
            <div key={m.nome} className="ws-bib-i">
              <button className="grow ws-bib-b" disabled={!alvo} title={tx(TIPO[m.tipo])} onClick={() => aplicaMov(m)}
                onMouseEnter={() => ver(comMov(m))} onMouseLeave={tira} onFocus={() => ver(comMov(m))} onBlur={tira}>{nomeMov(m)} <span className="muted">· {tx(TIPO[m.tipo])}</span></button>
              {!MOV_FABRICA.includes(m) && <button className="btn icon sm ghost" title={tx("Delete")} onClick={() => setMeusMov(meusMov.filter((x) => x !== m))}><Trash2 /></button>}
            </div>
          ))}
        </div>
        <button className="btn sm ghost" disabled={!alvo} title={tx("The chosen one's movement, from its first key to its last, again and again until it leaves the screen")} onClick={repeteMov}><Repeat />{tx("Repeat the movement to the end")}</button>
        <button className="btn sm ghost" onClick={guardaMov}><Bookmark />{tx("Keep the chosen element's movement…")}</button>
        <div className="sec ws-bib-alvo">{tx("On the music's beat")}</div>
        {!batidas?.times.length
          ? <button className="btn sm ghost" onClick={() => batidas?.achar()}>{tx("Find the music's beat")}</button>
          : <>
            <div className="seg">{[1, 2, 4].map((n) => <button key={n} className={cada === n ? "on" : ""} onClick={() => setCada(n)}>{n === 1 ? tx("Every beat") : tx("Every {0} beats", n)}</button>)}</div>
            <div className="ws-bib-l">
              {BATIDA.map((m) => (
                <div key={m.nome} className="ws-bib-i">
                  <button className="grow ws-bib-b" disabled={!alvo} onClick={() => aplicaBatida(m)} onMouseEnter={() => ver(naBatida(m))} onMouseLeave={tira}>{nomeMov(m)} <span className="muted">· {tx("{0} beats", batidas.times.length)}</span></button>
                </div>
              ))}
            </div>
          </>}
      </>}
      {aba === "est" && <>
        <div className="ws-bib-l">
          {ests.map((e) => (
            <div key={e.nome} className="ws-bib-i">
              <button className="grow ws-bib-b ws-bib-est" disabled={!alvo} onClick={() => aplicaEst(e)}
                onMouseEnter={() => ver(comEst(e))} onMouseLeave={tira} onFocus={() => ver(comEst(e))} onBlur={tira}
                style={{ fontFamily: e.s.font ? `"${e.s.font}", var(--font)` : undefined, fontWeight: e.s.weight, color: e.s.color, background: e.s.bg || "#14213D", textTransform: e.s.upper ? "uppercase" : undefined }}>{nomeEst(e)}</button>
              {!ESTILOS_FABRICA.includes(e) && <button className="btn icon sm ghost" title={tx("Delete")} onClick={() => setMeusEst(meusEst.filter((x) => x !== e))}><Trash2 /></button>}
            </div>
          ))}
        </div>
        <button className="btn sm ghost" onClick={guardaEst}><Bookmark />{tx("Keep the chosen text's style…")}</button>
        <div className="sec ws-bib-alvo">{tx("How the text comes in (letter by letter, word by word…)")}</div>
        <div className="ws-bib-l">
          {TEXTO_ANIM.map((a) => (
            <div key={a.nome} className="ws-bib-i">
              <button className="grow ws-bib-b" disabled={!alvo} onClick={() => aplicaAnim(a)}
                onMouseEnter={() => ver(textoDoCodigo ? comAnimEl(a, false) : comAnim(a))} onMouseLeave={tira} onFocus={() => ver(textoDoCodigo ? comAnimEl(a, false) : comAnim(a))} onBlur={tira}>{tx(a.nome)}</button>
              <button className="btn icon sm ghost" title={tx("On every word the narration says (the Captions)")} onClick={() => aplicaAnimEl(a, true)}
                onMouseEnter={() => ver(comAnimEl(a, true))} onMouseLeave={tira}><Captions /></button>
            </div>
          ))}
        </div>
        <label className="ws-bib-op" title={tx("For text drawn by the film's code: when each part starts coming in")}>{tx("Starts")}
          <select className="select" value={baseFala} onChange={(ev) => setBaseFala(ev.target.value as "palavra" | "frase")}>
            <option value="palavra">{tx("when the word is said")}</option>
            <option value="frase">{tx("when its phrase starts")}</option>
          </select>
        </label>
      </>}
      {aba === "mod" && quadro && <GraphicTemplates items={camadas} t={t} dur={quadro.dur} W={quadro.W} H={quadro.H} amostra={amostra}
        pronto={(items, ids, nome) => { L.update(items); select(ids); say(tx("{0} put at {1} s", nome, t.toFixed(1).replace(".", DEC))); }} />}
      {aba === "achar" && <>
        <div className="search"><Search /><input placeholder={tx("Find a word in the film's texts")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="search"><Replace /><input placeholder={tx("Replace with")} value={troca} onChange={(e) => setTroca(e.target.value)} /></div>
        <div className="rowx" style={{ gap: 8 }}>
          <label className="ws-bib-op"><input type="checkbox" checked={maiusc} onChange={(e) => setMaiusc(e.target.checked)} /> {tx("Match case")}</label>
          <span className="grow" />
          <button className="btn sm" disabled={!re || !achados.length} onClick={() => trocaEm(achados)}>{tx("Replace all ({0})", re ? achados.length : 0)}</button>
        </div>
        <div className="sec" style={{ fontSize: 11.5 }}>{q ? tx("{0} of {1} texts", achados.length, todos.length) : tx("{0} texts in the film", todos.length)}</div>
        <div className="ws-bib-l">
          {achados.map((a, i) => (
            <div key={a.tipo + a.id + a.campo + i} className="ws-bib-i ws-bib-txt">
              <button className="grow ws-bib-b" onClick={() => vai(a)} title={tx("Go to it")}>
                <span className="muted num">{a.t0.toFixed(1)} s · {a.tipo === "el" ? tx("code") : tx("layer")} · {a.nome}</span>
                <span className="ws-bib-t">{marca(a.texto)}</span>
              </button>
              {re && <button className="btn sm ghost" title={tx("Replace here")} onClick={() => trocaEm([a])}>{tx("Replace")}</button>}
            </div>
          ))}
        </div>
      </>}
    </div>
  );
}
