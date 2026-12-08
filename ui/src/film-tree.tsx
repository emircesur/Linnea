// the film's tree: everything the film has, in one list that folds. Scenes (with the code's
// elements that start in each), layers (groups with their children), sounds (by kind) and markers. A click goes to it:
// it chooses the element or layer and moves the playhead into its time; a sound or marker moves the playhead.
import { tx, DEC } from "./i18n";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Reg } from "./Elements";
import { tipoDe, TIPOS } from "./sound-lanes";

type Json = any;
const tempo = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0").replace(".", DEC)}`;

export function ArvoreFilme({ scenes, reg, items, clips, markers, t, seek, pickEl, pickLayer, selEl, chosen }: {
  scenes: Json[]; reg: Reg[]; items: Json[]; clips: Json[]; markers: Json[]; t: number; seek: (t: number) => void;
  pickEl: (id: string, t0: number, t1: number) => void; pickLayer: (id: string, t0: number) => void; selEl: string; chosen: string[];
}) {
  const [aberto, setAberto] = useState<Record<string, boolean>>({ cenas: true, camadas: true, sons: true, marcas: false });
  const [q, setQ] = useState("");
  const vira = (k: string) => setAberto({ ...aberto, [k]: !aberto[k] });
  const cabe = (s: string) => !q || s.toLowerCase().includes(q.toLowerCase());
  const Grupo = ({ k, nome, n, children }: { k: string; nome: string; n: number; children: any }) => (
    <div className="ws-arv-g">
      <button className="ws-arv-h" onClick={() => vira(k)}>{aberto[k] || q ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<b>{nome}</b><span className="muted num">{n}</span></button>
      {(aberto[k] || q) && <div className="ws-arv-l">{children}</div>}
    </div>
  );
  const Linha = ({ nome, de, on, cor, nivel = 0, onClick }: { nome: string; de?: number; on?: boolean; cor?: string; nivel?: number; onClick: () => void }) => (
    <button className={`ws-arv-i${on ? " on" : ""}`} style={{ paddingLeft: 18 + nivel * 14 }} onClick={onClick} title={nome}>
      {cor && <i style={{ background: cor }} />}<span className="grow">{nome}</span>{de !== undefined && <span className="muted num">{tempo(de)}</span>}
    </button>
  );
  const els = reg.filter((r) => cabe(r.label || r.id));
  const naCena = (s: Json) => els.filter((r) => (r.t0 ?? 0) >= s.t0 - 0.01 && (r.t0 ?? 0) < s.t1);
  const semCena = els.filter((r) => !scenes.some((s) => (r.t0 ?? 0) >= s.t0 - 0.01 && (r.t0 ?? 0) < s.t1));
  const raiz = items.filter((x) => !x.parent && cabe(x.label || x.text || x.kind));
  const filhos = (id: string) => items.filter((x) => x.parent === id);
  const sons = clips.filter((c) => cabe(c.name || c.file || ""));
  const agora = (r: Json) => t >= (r.t0 ?? 0) && t < (r.t1 ?? Infinity);
  return (
    <div className="ws-arv">
      <input className="input ws-arv-q" placeholder={tx("Find in the film")} value={q} onChange={(e) => setQ(e.target.value)} />
      <Grupo k="cenas" nome={tx("Scenes and the code's elements")} n={els.length}>
        {scenes.map((s, i) => {
          const dentro = naCena(s);
          if (q && !dentro.length && !cabe(s.name || "")) return null;
          return (
            <div key={i}>
              <Linha nome={s.name || tx("Scene {0}", i + 1)} de={s.t0} on={t >= s.t0 && t < s.t1} cor="#5b9dff" onClick={() => seek(s.t0 + 0.01)} />
              {dentro.map((r) => <Linha key={r.id} nivel={1} nome={r.label || r.id} de={r.t0} on={selEl === r.id} cor={agora(r) ? "#9cc3ff" : undefined} onClick={() => pickEl(r.id, r.t0 ?? 0, r.t1 ?? Infinity)} />)}
            </div>
          );
        })}
        {semCena.map((r) => <Linha key={r.id} nome={r.label || r.id} de={r.t0} on={selEl === r.id} onClick={() => pickEl(r.id, r.t0 ?? 0, r.t1 ?? Infinity)} />)}
      </Grupo>
      <Grupo k="camadas" nome={tx("Layers")} n={items.length}>
        {!raiz.length && <div className="muted ws-arv-v">{tx("No layers")}</div>}
        {raiz.map((x) => (
          <div key={x.id}>
            <Linha nome={x.label || x.text || x.kind} de={x.t0} on={chosen.includes(x.id)} cor={x.kind === "group" ? "#e9c23f" : undefined} onClick={() => pickLayer(x.id, x.t0 ?? 0)} />
            {filhos(x.id).map((y) => <Linha key={y.id} nivel={1} nome={y.label || y.text || y.kind} de={y.t0} on={chosen.includes(y.id)} onClick={() => pickLayer(y.id, y.t0 ?? 0)} />)}
          </div>
        ))}
      </Grupo>
      <Grupo k="sons" nome={tx("Sounds")} n={clips.length}>
        {[...TIPOS, ["", "Other sounds", "#8a93a6"] as const].map(([tp, nome, cor]) => {
          const cs = sons.filter((c) => tipoDe(c) === tp);
          return cs.length ? <div key={tp}>
            <Linha nome={`${tx(nome)} (${cs.length})`} cor={cor} onClick={() => seek((cs[0].at || 0) + 0.01)} />
            {cs.map((c, i) => <Linha key={c.id || i} nivel={1} nome={c.name || c.file} de={c.at || 0} on={t >= (c.at || 0) && t < (c.at || 0) + (c.dur || 0)} onClick={() => seek((c.at || 0) + 0.01)} />)}
          </div> : null;
        })}
      </Grupo>
      <Grupo k="marcas" nome={tx("Markers")} n={markers.length}>
        {markers.filter((m) => cabe(m.name || "")).map((m) => <Linha key={m.id} nome={m.name || tx("Marker")} de={m.t} onClick={() => seek(m.t)} />)}
      </Grupo>
    </div>
  );
}
