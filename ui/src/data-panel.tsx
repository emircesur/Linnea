// values from a table. "Count the number": the numbers of a text count up from zero
// (the box's measures coming in: 0 x 0 x 0 → 170 x 110 x 100 cm). "Every measure counts as it appears": the same on
// every text with a number. "Paste a table": rows of time + values (from a spreadsheet, an order) become keys of
// the elements of the film's code (x, y, size, angle, opacity, number, text).
import { tx } from "./i18n";
import { useState } from "react";
import type { Reg } from "./Elements";
import type { Sample } from "./library-panel";

type Json = any;
const hasNumber = (s?: string) => !!s && /\d/.test(s);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** The keys of `e` with `newKeys` put in (a key at the same second gets the new values on top of its own). */
export function joinKeyList(e: Json, newKeys: Json[]): Json {
  const ks: Json[] = [...(e?.keys || [])].map((k) => ({ ...k }));
  for (const n of newKeys) {
    const k = ks.find((x) => Math.abs(x.t - n.t) < 1e-3);
    if (k) Object.assign(k, n); else ks.push({ ...n });
  }
  return { ...(e || {}), keys: ks.sort((a, b) => a.t - b.t) };
}

/** Counting keys: from `from0` (0..1 of each number) at `a` to the whole number at `a + dur`, slowing at the end. */
export function keyListCount(a: number, dur: number, from0 = 0): Json[] {
  return [{ t: r3(a), prog: from0 }, { t: r3(a + dur), prog: 1, ease: "out" }];
}

const COLS: Record<string, string> = {
  tempo: "t", t: "t", segundo: "t", segundos: "t", time: "t", s: "t",
  elemento: "el", id: "el", element: "el", name: "el",
  x: "dx", y: "dy", dx: "dx", dy: "dy",
  tamanho: "scale", escala: "scale", scale: "scale", size: "scale",
  angulo: "rot", "ângulo": "rot", turn: "rot", rot: "rot", angle: "rot",
  opacidade: "opacity", opacity: "opacity",
  numero: "num", "número": "num", valor: "num", num: "num", value: "num", number: "num",
  texto: "text", text: "text",
};

/** A pasted table (from a spreadsheet: tabs; or ; or , between columns) into rows of {t, el?, dx, …}. */
export function loadTable(s: string): { lines: Json[]; missing: string[] } {
  const ls = s.replace(/\r/g, "").split("\n").map((x) => x.trim()).filter(Boolean);
  if (ls.length < 2) return { lines: [], missing: [] };
  const sep = ls[0].includes("\t") ? "\t" : ls[0].includes(";") ? ";" : ",";
  const cab = ls[0].split(sep).map((x) => x.trim().toLowerCase());
  const map = cab.map((c) => COLS[c] || "");
  const missing = cab.filter((_, i) => !map[i]);
  const num = (v: string) => { const n = +(sep === "," ? v : v.replace(/\./g, "").replace(",", ".")).replace(/[^\d.eE+-]/g, ""); return isFinite(n) && v.trim() !== "" ? n : undefined; };
  const lines = ls.slice(1).map((l) => {
    const c = l.split(sep), o: Json = {};
    map.forEach((k, i) => {
      if (!k || c[i] === undefined || c[i].trim() === "") return;
      if (k === "el" || k === "text") o[k] = c[i].trim();
      else { const n = num(c[i]); if (n !== undefined) o[k] = n; }
    });
    return o;
  }).filter((o) => o.t !== undefined);
  return { lines, missing };
}

export function DadosTable({ E, reg, selEl, t, say, sample }: { E: Json; reg: Reg[]; selEl: string; t: number; say: (s: string) => void; sample?: (q: Sample | null) => void }) {
  const [dur, setDur] = useState(0.8);
  const [tab, setTab] = useState("");
  const r = reg.find((x) => x.id === selEl);
  const texto = (E.edits[selEl]?.text ?? r?.text ?? r?.label) as string | undefined;
  const ver = (q: Sample | null) => { if (q) sample?.(q); };
  const strip = () => sample?.(null);

  const oneCount = (): Sample | null => selEl && hasNumber(texto) ? { e: { ...E.edits, [selEl]: joinKeyList(E.edits[selEl], keyListCount(t, dur)) }, a: t, b: t + dur } : null;
  const all = reg.filter((x) => x.kind !== "group" && hasNumber(E.edits[x.id]?.text ?? x.text ?? x.label) && !(E.edits[x.id]?.keys || []).some((k: Json) => k.prog !== undefined));
  const allCount = (): Sample | null => {
    if (!all.length) return null;
    const e = { ...E.edits };
    for (const x of all) { const a = Math.max(0, E.edits[x.id]?.t0 ?? x.t0 ?? 0); e[x.id] = joinKeyList(E.edits[x.id], keyListCount(a, dur)); }
    return { e, a: Math.min(...all.map((x) => x.t0 || 0)), b: Math.max(...all.map((x) => (x.t0 || 0) + dur)) };
  };
  const read = loadTable(tab);
  const ofTable = (): { e: Json; n: number; notFound: string[] } | null => {
    if (!read.lines.length) return null;
    const e = { ...E.edits }, notFound: string[] = [];
    let n = 0;
    const find = (name?: string) => !name ? selEl : (reg.find((x) => x.id === name) || reg.find((x) => x.label.toLowerCase() === name.toLowerCase()) || reg.find((x) => (x.text || "").toLowerCase() === name.toLowerCase()))?.id;
    const store: Record<string, Json[]> = {};
    for (const l of read.lines) {
      const id = find(l.el);
      if (!id) { if (l.el && !notFound.includes(l.el)) notFound.push(l.el); continue; }
      const { el, ...k } = l; void el;
      (store[id] = store[id] || []).push(k); n++;
    }
    for (const [id, ks] of Object.entries(store)) e[id] = joinKeyList(e[id], ks);
    return { e, n, notFound };
  };
  const dt = ofTable();
  return (
    <div className="ws-dados">
      <div className="sec ws-bib-target">{tx("Count the number")}</div>
      <div className="muted ws-dados-hint">{selEl ? (hasNumber(texto) ? tx("“{0}”: its numbers go up from zero, from the playhead", texto) : tx("The chosen element has no number in its text")) : tx("Choose a text with a number (a measure) on the frame")}</div>
      <div className="ws-dados-l">
        <label>{tx("Takes")} <input className="input num" type="number" min={0.1} step={0.1} value={dur} onChange={(e) => setDur(Math.max(0.1, +e.target.value || 0.8))} /> s</label>
        <button className="btn sm" disabled={!oneCount()} onMouseEnter={() => ver(oneCount())} onMouseLeave={strip}
          onClick={() => { const q = oneCount(); strip(); if (q) { E.update(q.e); say(tx("{0} counts up in {1} s", texto || "", dur)); } }}>{tx("Count")}</button>
      </div>
      <button className="btn sm ghost" disabled={!all.length} title={all.map((x) => x.text || x.label).slice(0, 12).join(" · ")} onMouseEnter={() => ver(allCount())} onMouseLeave={strip}
        onClick={() => { const q = allCount(); strip(); if (q) { E.update(q.e); say(tx("{0} texts with numbers count up as they appear", all.length)); } }}>
        {tx("Every measure counts up as it appears ({0})", all.length)}</button>

      <div className="sec ws-bib-target">{tx("Paste a table")}</div>
      <div className="muted ws-dados-hint">{tx("First line: the names of the columns. Time in seconds; element (its name or text; empty = the chosen one); x, y, size, angle, opacity, number, text.")}</div>
      <textarea className="input ws-dados-tab" rows={6} spellCheck={false} value={tab} onChange={(e) => setTab(e.target.value)}
        placeholder={"time;element;number\n0;170 cm;0\n1.5;170 cm;170"} />
      {tab.trim() && <div className="muted ws-dados-hint">
        {dt ? tx("{0} rows become keys", dt.n) : tx("No row with a time")}
        {read.missing.length ? ` · ${tx("columns not used: {0}", read.missing.join(", "))}` : ""}
        {dt?.notFound.length ? ` · ${tx("not found: {0}", dt.notFound.join(", "))}` : ""}
      </div>}
      <button className="btn sm" disabled={!dt?.n} onMouseEnter={() => dt && ver({ e: dt.e, a: Math.min(...read.lines.map((l) => l.t)), b: Math.max(...read.lines.map((l) => l.t)) })} onMouseLeave={strip}
        onClick={() => { strip(); if (dt) { E.update(dt.e); say(tx("{0} keys from the table", dt.n)); } }}>{tx("Make the keys")}</button>
    </div>
  );
}
