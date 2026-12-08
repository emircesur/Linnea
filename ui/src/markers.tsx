// markers as FilmCraft has them (Markers menu and panel). On top of Linnea's own
// markers (M adds one at the playhead, Shift+M goes to the next, drag to move, double-click to name, right-click for
// the colour): a range marker (dur: from the timeline's selection, Shift+drag), a chapter marker (tipo "capitulo",
// for the YouTube chapters of patch G), a comment on each one (nota), Ctrl+Shift+M to the one before, and this list in
// the left panel. Kept in tweaks.json `markers`, as before, so Claude reads them too.
import { tx, DEC } from "./i18n";
import { useState } from "react";
import { Bookmark, BookmarkPlus, Copy, ListOrdered, Trash2 } from "lucide-react";
import { Json } from "./api";

export const CORES_MARC: Record<string, string> = { blue: "#4c8dff", green: "#3fcf8e", yellow: "#f5c84a", orange: "#f08c3a", red: "#e5484d", purple: "#b48cff" };
const NOMES_COR: Record<string, string> = { blue: "Blue", green: "Green", yellow: "Yellow", orange: "Orange", red: "Red", purple: "Purple" };
const r3 = (x: number) => Math.round(x * 1000) / 1000;
export const novoMarcador = (t: number, extra: Json = {}): Json => ({ id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: r3(t), color: extra.tipo === "capitulo" ? "purple" : "blue", ...extra });
export const anterior = (ms: Json[], t: number) => [...ms].reverse().find((m) => m.t < t - 0.01) || ms[ms.length - 1];
export function tempoTexto(t: number, fps = 30) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60), f = Math.round((t - Math.floor(t)) * fps);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}:${String(Math.min(f, fps - 1)).padStart(2, "0")}`;
}

export function PainelMarcadores({ markers, setMarkers, t, fps, seek, range, dur, say }: { markers: Json[]; setMarkers: (m: Json[]) => void; t: number; fps: number; seek: (t: number) => void; range: [number, number] | null; dur: number; say: (s: string) => void }) {
  const [filtro, setFiltro] = useState<"" | "capitulo" | "intervalo" | string>("");
  const [aberto, setAberto] = useState("");
  const muda = (id: string, p: Json) => setMarkers(markers.map((m) => (m.id === id ? Object.fromEntries(Object.entries({ ...m, ...p }).filter(([, v]) => v !== undefined && v !== "")) : m)));
  const lista = markers.filter((m) => !filtro || (filtro === "capitulo" ? m.tipo === "capitulo" : filtro === "intervalo" ? !!m.dur : m.color === filtro));
  const poe = (m: Json) => { setMarkers([...markers.filter((x) => Math.abs(x.t - m.t) > 0.01 || x.tipo !== m.tipo), m]); setAberto(m.id); };
  return (
    <div className="ws-marc">
      <div className="ws-marc-acoes">
        <button className="btn sm" title={tx("A marker at the playhead (M)")} onClick={() => poe(novoMarcador(t))}><BookmarkPlus />{tx("Marker")}</button>
        <button className="btn sm" disabled={!range} title={range ? tx("A marker over the selected range") : tx("Select a range on the timeline first (Shift+drag on the ruler)")} onClick={() => range && poe(novoMarcador(range[0], { dur: r3(range[1] - range[0]) }))}><BookmarkPlus />{tx("Range")}</button>
        <button className="btn sm" title={tx("A chapter at the playhead (for the YouTube chapters)")} onClick={() => poe(novoMarcador(t, { tipo: "capitulo", name: tx("Chapter {0}", markers.filter((m) => m.tipo === "capitulo").length + 1) }))}><ListOrdered />{tx("Chapter")}</button>
      </div>
      <div className="ws-marc-filtro">
        <select className="select" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">{tx("All ({0})", markers.length)}</option>
          <option value="capitulo">{tx("Chapters")}</option>
          <option value="intervalo">{tx("Ranges")}</option>
          {Object.keys(CORES_MARC).map((c) => <option key={c} value={c}>{tx(NOMES_COR[c])}</option>)}
        </select>
        <span className="muted" style={{ fontSize: 11 }}>{tx("Shift+M next · Ctrl+Shift+M before")}</span>
      </div>
      <ParaFora markers={markers} dur={dur} say={say} />
      {!lista.length && <p className="muted" style={{ fontSize: 12, margin: "8px 2px" }}>{markers.length ? tx("No marker of this kind") : tx("No markers yet: M puts one at the playhead.")}</p>}
      {lista.map((m) => {
        const dentro = m.dur ? t >= m.t - 0.01 && t <= m.t + m.dur + 0.01 : Math.abs(t - m.t) < 0.02;
        return (
          <div key={m.id} className={`ws-marc-i${dentro ? " aqui" : ""}`}>
            <div className="ws-marc-l">
              <button className="ws-marc-cor" style={{ background: CORES_MARC[m.color] || CORES_MARC.blue }} title={tx("Colour: click for the next")}
                onClick={() => { const cs = Object.keys(CORES_MARC); muda(m.id, { color: cs[(cs.indexOf(m.color) + 1) % cs.length] }); }}>{m.tipo === "capitulo" ? <ListOrdered size={10} /> : <Bookmark size={10} />}</button>
              <button className="linkish num" onClick={() => seek(m.t)} title={tx("Go to it")}>{tempoTexto(m.t, fps)}</button>
              <input className="input ws-marc-n" placeholder={m.tipo === "capitulo" ? tx("Chapter name") : tx("Marker name")} defaultValue={m.name || ""} key={m.id + (m.name || "")}
                onBlur={(e) => e.target.value.trim() !== (m.name || "") && muda(m.id, { name: e.target.value.trim() || undefined })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
              <button className="btn icon sm ghost" title={tx("Remove the marker")} onClick={() => setMarkers(markers.filter((x) => x.id !== m.id))}><Trash2 /></button>
            </div>
            <div className="ws-marc-s">
              <select className="select" value={m.tipo === "capitulo" ? "capitulo" : ""} onChange={(e) => muda(m.id, { tipo: e.target.value || undefined })}>
                <option value="">{tx("Marker")}</option>
                <option value="capitulo">{tx("Chapter")}</option>
              </select>
              {m.dur ? <span className="num muted">{tx("for {0} s", String(m.dur).replace(".", DEC))} → {tempoTexto(m.t + m.dur, fps)}</span>
                : <button className="linkish" disabled={!(t > m.t)} title={tx("The marker becomes a range up to the playhead")} onClick={() => muda(m.id, { dur: r3(t - m.t) })}>{tx("Range up to the playhead")}</button>}
              {m.dur ? <button className="linkish" onClick={() => muda(m.id, { dur: undefined })}>{tx("Only the point")}</button> : null}
              <button className="linkish" onClick={() => setAberto(aberto === m.id ? "" : m.id)}>{m.nota ? tx("Comment ✓") : tx("Comment")}</button>
            </div>
            {aberto === m.id && <textarea className="input ws-marc-nota" rows={2} placeholder={tx("A comment on this marker")} defaultValue={m.nota || ""} key={m.id + "n" + (m.nota || "")}
              onBlur={(e) => e.target.value.trim() !== (m.nota || "") && muda(m.id, { nota: e.target.value.trim() || undefined })} />}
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
export function tempoYT(t: number, longo = false) {
  const s = Math.max(0, Math.floor(t + 1e-6)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return (h || longo ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + ":" + String(ss).padStart(2, "0");
}
export function capitulosYT(markers: Json[], dur: number, inicio = "Abertura") {
  const caps = markers.filter((m) => m.tipo === "capitulo");
  const base = (caps.length ? caps : markers.filter((m) => (m.name || "").trim())).slice().sort((a, b) => a.t - b.t);
  const itens = base.map((m) => ({ t: Math.floor(m.t + 1e-6), nome: (m.name || "").trim() }));
  const avisos: string[] = [];
  if (itens.length && itens[0].t > 0) { itens.unshift({ t: 0, nome: inicio }); avisos.push("zero"); }
  const longo = dur >= 3600;
  const linhas = itens.map((c, i) => `${tempoYT(c.t, longo)} ${c.nome || "Parte " + (i + 1)}`);
  if (itens.length < 3) avisos.push("tres");
  const curtos = itens.filter((c, i) => (i + 1 < itens.length ? itens[i + 1].t : dur) - c.t < 10).length;
  if (curtos) avisos.push("curtos:" + curtos);
  return { texto: linhas.join("\n"), n: itens.length, avisos, deCap: !!caps.length };
}
// tab between the cells: Excel and Google Sheets split a pasted text by tabs (a ";" would stay in one cell)
const csvCel = (v: any) => { const x = String(v ?? "").replace(/[\t\r\n]+/g, " "); return /"/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
const COR_PT: Record<string, string> = { blue: "Azul", green: "Verde", yellow: "Amarelo", orange: "Laranja", red: "Vermelho", purple: "Roxo" };
const virg = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", DEC);
export function marcadoresCSV(markers: Json[], fps: number) {
  const cab = ["Nome", "Início", "Início (s)", "Fim", "Duração (s)", "Tipo", "Cor", "Comentário"];
  const linhas = markers.slice().sort((a, b) => a.t - b.t).map((m) => [m.name || "", tempoTexto(m.t, fps), virg(m.t), m.dur ? tempoTexto(m.t + m.dur, fps) : "", m.dur ? virg(m.dur) : "",
    m.tipo === "capitulo" ? "Capítulo" : m.dur ? "Intervalo" : "Marcador", COR_PT[m.color] || "Azul", m.nota || ""].map(csvCel).join("\t"));
  return [cab.join("\t"), ...linhas].join("\r\n");
}
function ParaFora({ markers, dur, say }: { markers: Json[]; dur: number; say: (s: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const yt = capitulosYT(markers, dur, tx("Opening"));
  const copia = (s: string, msg: string) => navigator.clipboard.writeText(s).then(() => say(msg)).catch((e) => say(e.message));
  return (
    <div className="ws-marc-fora">
      <button className="linkish" onClick={() => setAberto(!aberto)}>{aberto ? "▾ " : "▸ "}{tx("Take out of the film")}</button>
      {aberto && <>
        <div className="ws-marc-acoes">
          <button className="btn sm" disabled={!yt.n} title={tx("The chapters as YouTube reads them in the description")} onClick={() => copia(yt.texto, tx("YouTube chapters copied: paste them in the video's description"))}><Copy />{tx("Copy YouTube chapters")}</button>
          <button className="btn sm" disabled={!markers.length} title={tx("All markers as a spreadsheet (paste in Excel)")} onClick={() => copia(marcadoresCSV(markers, 30), tx("Markers copied as a spreadsheet: paste them in Excel"))}><Copy />{tx("Copy as a spreadsheet")}</button>
        </div>
        {yt.n ? <pre className="ws-marc-yt">{yt.texto}</pre> : <p className="muted" style={{ fontSize: 11.5, margin: 0 }}>{tx("No chapter yet: the Chapter button puts one at the playhead.")}</p>}
        {yt.n > 0 && !yt.deCap && <p className="muted ws-marc-av">{tx("No chapter markers: the named markers were used.")}</p>}
        {yt.avisos.map((a) => <p key={a} className="ws-marc-av">{a === "zero" ? tx("YouTube needs a chapter at 0:00: \"Opening\" was added.") : a === "tres" ? tx("YouTube shows chapters only with 3 or more.") : tx("{0} chapter(s) shorter than 10 s: YouTube may ignore them.", a.split(":")[1])}</p>)}
      </>}
    </div>
  );
}
