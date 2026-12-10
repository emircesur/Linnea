// markers with a menu and a panel. On top of Linnea's own
// markers (M adds one at the playhead, Shift+M goes to the next, drag to move, double-click to name, right-click for
// the colour): a range marker (dur: from the timeline's selection, Shift+drag), a chapter marker (kind "chapter",
// for the YouTube chapters of patch G), a comment on each one (note), Ctrl+Shift+M to the one before, and this list in
// the left panel. Kept in tweaks.json `markers`, as before, so Claude reads them too.
import { tx, DEC } from "./i18n";
import { useState } from "react";
import { Bookmark, BookmarkPlus, Copy, ListOrdered, Trash2 } from "lucide-react";
import { Json } from "./api";

export const MARKER_COLOR_NAMES: Record<string, string> = { blue: "#4c8dff", green: "#3fcf8e", yellow: "#f5c84a", orange: "#f08c3a", red: "#e5484d", purple: "#b48cff" };
const NAMES_COLOR: Record<string, string> = { blue: "Blue", green: "Green", yellow: "Yellow", orange: "Orange", red: "Red", purple: "Purple" };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
export const newMarker = (t: number, extra: Json = {}): Json => ({ id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: r3(t), color: extra.kind === "chapter" ? "purple" : "blue", ...extra });
export const markerBefore = (ms: Json[], t: number) => [...ms].reverse().find((m) => m.t < t - 0.01) || ms[ms.length - 1];
export function timeText(t: number, fps = 30) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60), f = Math.round((t - Math.floor(t)) * fps);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}:${String(Math.min(f, fps - 1)).padStart(2, "0")}`;
}

export function PanelMarkers({ markers, setMarkers, t, fps, seek, range, dur, say }: { markers: Json[]; setMarkers: (m: Json[]) => void; t: number; fps: number; seek: (t: number) => void; range: [number, number] | null; dur: number; say: (s: string) => void }) {
  const [filter, setFilter] = useState<"" | "chapter" | "range" | string>("");
  const [open, setOpen] = useState("");
  const modify = (id: string, p: Json) => setMarkers(markers.map((m) => (m.id === id ? Object.fromEntries(Object.entries({ ...m, ...p }).filter(([, v]) => v !== undefined && v !== "")) : m)));
  const list = markers.filter((m) => !filter || (filter === "chapter" ? m.kind === "chapter" : filter === "range" ? !!m.dur : m.color === filter));
  const putMarker = (m: Json) => { setMarkers([...markers.filter((x) => Math.abs(x.t - m.t) > 0.01 || x.kind !== m.kind), m]); setOpen(m.id); };
  return (
    <div className="ws-marc">
      <div className="ws-marc-actions">
        <button className="btn sm" title={tx("A marker at the playhead (M)")} onClick={() => putMarker(newMarker(t))}><BookmarkPlus />{tx("Marker")}</button>
        <button className="btn sm" disabled={!range} title={range ? tx("A marker over the selected range") : tx("Select a range on the timeline first (Shift+drag on the ruler)")} onClick={() => range && putMarker(newMarker(range[0], { dur: r3(range[1] - range[0]) }))}><BookmarkPlus />{tx("Range")}</button>
        <button className="btn sm" title={tx("A chapter at the playhead (for the YouTube chapters)")} onClick={() => putMarker(newMarker(t, { kind: "chapter", name: tx("Chapter {0}", markers.filter((m) => m.kind === "chapter").length + 1) }))}><ListOrdered />{tx("Chapter")}</button>
      </div>
      <div className="ws-marc-filter">
        <select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">{tx("All ({0})", markers.length)}</option>
          <option value="chapter">{tx("Chapters")}</option>
          <option value="range">{tx("Ranges")}</option>
          {Object.keys(MARKER_COLOR_NAMES).map((c) => <option key={c} value={c}>{tx(NAMES_COLOR[c])}</option>)}
        </select>
        <span className="muted" style={{ fontSize: 11 }}>{tx("Shift+M next · Ctrl+Shift+M before")}</span>
      </div>
      <ToOutside markers={markers} dur={dur} say={say} />
      {!list.length && <p className="muted" style={{ fontSize: 12, margin: "8px 2px" }}>{markers.length ? tx("No marker of this kind") : tx("No markers yet: M puts one at the playhead.")}</p>}
      {list.map((m) => {
        const inside = m.dur ? t >= m.t - 0.01 && t <= m.t + m.dur + 0.01 : Math.abs(t - m.t) < 0.02;
        return (
          <div key={m.id} className={`ws-marc-i${inside ? " here" : ""}`}>
            <div className="ws-marc-l">
              <button className="ws-marc-color" style={{ background: MARKER_COLOR_NAMES[m.color] || MARKER_COLOR_NAMES.blue }} title={tx("Colour: click for the next")}
                onClick={() => { const cs = Object.keys(MARKER_COLOR_NAMES); modify(m.id, { color: cs[(cs.indexOf(m.color) + 1) % cs.length] }); }}>{m.kind === "chapter" ? <ListOrdered size={10} /> : <Bookmark size={10} />}</button>
              <button className="linkish num" onClick={() => seek(m.t)} title={tx("Go to it")}>{timeText(m.t, fps)}</button>
              <input className="input ws-marc-n" placeholder={m.kind === "chapter" ? tx("Chapter name") : tx("Marker name")} defaultValue={m.name || ""} key={m.id + (m.name || "")}
                onBlur={(e) => e.target.value.trim() !== (m.name || "") && modify(m.id, { name: e.target.value.trim() || undefined })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
              <button className="btn icon sm ghost" title={tx("Remove the marker")} onClick={() => setMarkers(markers.filter((x) => x.id !== m.id))}><Trash2 /></button>
            </div>
            <div className="ws-marc-s">
              <select className="select" value={m.kind === "chapter" ? "chapter" : ""} onChange={(e) => modify(m.id, { kind: e.target.value || undefined })}>
                <option value="">{tx("Marker")}</option>
                <option value="chapter">{tx("Chapter")}</option>
              </select>
              {m.dur ? <span className="num muted">{tx("for {0} s", String(m.dur).replace(".", DEC))} → {timeText(m.t + m.dur, fps)}</span>
                : <button className="linkish" disabled={!(t > m.t)} title={tx("The marker becomes a range up to the playhead")} onClick={() => modify(m.id, { dur: r3(t - m.t) })}>{tx("Range up to the playhead")}</button>}
              {m.dur ? <button className="linkish" onClick={() => modify(m.id, { dur: undefined })}>{tx("Only the point")}</button> : null}
              <button className="linkish" onClick={() => setOpen(open === m.id ? "" : m.id)}>{m.note ? tx("Comment ✓") : tx("Comment")}</button>
            </div>
            {open === m.id && <textarea className="input ws-marc-note" rows={2} placeholder={tx("A comment on this marker")} defaultValue={m.note || ""} key={m.id + "n" + (m.note || "")}
              onBlur={(e) => e.target.value.trim() !== (m.note || "") && modify(m.id, { note: e.target.value.trim() || undefined })} />}
          </div>
        );
      })}
    </div>
  );
}

// markers out of the film. The chapters become the text YouTube reads in a video's
// description ("0:00 Opening" one per line; YouTube wants the first at 0:00, at least 3, each 10 s or longer: the
// panel says what is missing and adds 0:00 when the first chapter starts later). With no chapter, the named markers
// are used. All markers also go out as a spreadsheet (cells split by tabs and a decimal comma, as the Brazilian
// Excel pastes it). Both are copied to the clipboard: paste in YouTube Studio or in Excel.
export function timeYT(t: number, long = false) {
  const s = Math.max(0, Math.floor(t + 1e-6)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return (h || long ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(ss).padStart(2, "0");
}
export function chaptersYT(markers: Json[], dur: number, begin = "Opening") {
  const caps = markers.filter((m) => m.kind === "chapter");
  const base = (caps.length ? caps : markers.filter((m) => (m.name || "").trim())).slice().sort((a, b) => a.t - b.t);
  const items = base.map((m) => ({ t: Math.floor(m.t + 1e-6), name: (m.name || "").trim() }));
  const warnings: string[] = [];
  if (items.length && items[0].t > 0) { items.unshift({ t: 0, name: begin }); warnings.push("zero"); }
  const long = dur >= 3600;
  const lines = items.map((c, i) => `${timeYT(c.t, long)} ${c.name || "Part " + (i + 1)}`);
  if (items.length < 3) warnings.push("three");
  const short = items.filter((c, i) => (i + 1 < items.length ? items[i + 1].t : dur) - c.t < 10).length;
  if (short) warnings.push("short:" + short);
  return { text: lines.join("\n"), n: items.length, warnings, deCap: !!caps.length };
}
// tab between the cells: Excel and Google Sheets split a pasted text by tabs (a ";" would stay in one cell)
const csvCell = (v: any) => { const x = String(v ?? "").replace(/[\t\r\n]+/g, " "); return /"/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
const COLOR_PT: Record<string, string> = { blue: "Blue", green: "Green", yellow: "Yellow", orange: "Orange", red: "Red", purple: "Purple" };
const comma = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", DEC);
export function markersCSV(markers: Json[], fps: number) {
  const cab = ["Name", "Start", "Start (s)", "End", "Duration (s)", "Kind", "Color", "Comment"];
  const lines = markers.slice().sort((a, b) => a.t - b.t).map((m) => [m.name || "", timeText(m.t, fps), comma(m.t), m.dur ? timeText(m.t + m.dur, fps) : "", m.dur ? comma(m.dur) : "",
    m.kind === "chapter" ? "Chapter" : m.dur ? "Range" : "Marker", COLOR_PT[m.color] || "Blue", m.note || ""].map(csvCell).join("\t"));
  return [cab.join("\t"), ...lines].join("\r\n");
}
function ToOutside({ markers, dur, say }: { markers: Json[]; dur: number; say: (s: string) => void }) {
  const [open, setOpen] = useState(false);
  const yt = chaptersYT(markers, dur, tx("Opening"));
  const copy = (s: string, msg: string) => navigator.clipboard.writeText(s).then(() => say(msg)).catch((e) => say(e.message));
  return (
    <div className="ws-marc-outside">
      <button className="linkish" onClick={() => setOpen(!open)}>{open ? "▾ " : "▸ "}{tx("Take out of the film")}</button>
      {open && <>
        <div className="ws-marc-actions">
          <button className="btn sm" disabled={!yt.n} title={tx("The chapters as YouTube reads them in the description")} onClick={() => copy(yt.text, tx("YouTube chapters copied: paste them in the video's description"))}><Copy />{tx("Copy YouTube chapters")}</button>
          <button className="btn sm" disabled={!markers.length} title={tx("All markers as a spreadsheet (paste in Excel)")} onClick={() => copy(markersCSV(markers, 30), tx("Markers copied as a spreadsheet: paste them in Excel"))}><Copy />{tx("Copy as a spreadsheet")}</button>
        </div>
        {yt.n ? <pre className="ws-marc-yt">{yt.text}</pre> : <p className="muted" style={{ fontSize: 11.5, margin: 0 }}>{tx("No chapter yet: the Chapter button puts one at the playhead.")}</p>}
        {yt.n > 0 && !yt.deCap && <p className="muted ws-marc-av">{tx("No chapter markers: the named markers were used.")}</p>}
        {yt.warnings.map((a) => <p key={a} className="ws-marc-av">{a === "zero" ? tx("YouTube needs a chapter at 0:00: \"Opening\" was added.") : a === "three" ? tx("YouTube shows chapters only with 3 or more.") : tx("{0} chapter(s) shorter than 10 s: YouTube may ignore them.", a.split(":")[1])}</p>)}
      </>}
    </div>
  );
}
