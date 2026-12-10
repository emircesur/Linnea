// the film's tree: everything the film has, in one list that folds. Scenes (with the code's
// elements that start in each), layers (groups with their children), sounds (by kind) and markers. A click goes to it:
// it chooses the element or layer and moves the playhead into its time; a sound or marker moves the playhead.
import { tx, DEC } from "./i18n";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Reg } from "./Elements";
import { kindOf, KINDS } from "./sound-lanes";

type Json = any;
const tempo = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0").replace(".", DEC)}`;

export function TreeFilm({ scenes, reg, items, clips, markers, t, seek, pickEl, pickLayer, selEl, chosen }: {
  scenes: Json[]; reg: Reg[]; items: Json[]; clips: Json[]; markers: Json[]; t: number; seek: (t: number) => void;
  pickEl: (id: string, t0: number, t1: number) => void; pickLayer: (id: string, t0: number) => void; selEl: string; chosen: string[];
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({ scenes: true, layers: true, soundList: true, flags: false });
  const [q, setQ] = useState("");
  const turn = (k: string) => setOpen({ ...open, [k]: !open[k] });
  const fits = (s: string) => !q || s.toLowerCase().includes(q.toLowerCase());
  const Group = ({ k, name, n, children }: { k: string; name: string; n: number; children: any }) => (
    <div className="ws-tree-g">
      <button className="ws-tree-h" onClick={() => turn(k)}>{open[k] || q ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<b>{name}</b><span className="muted num">{n}</span></button>
      {(open[k] || q) && <div className="ws-tree-l">{children}</div>}
    </div>
  );
  const Line = ({ name, startT, on, color, level = 0, onClick }: { name: string; startT?: number; on?: boolean; color?: string; level?: number; onClick: () => void }) => (
    <button className={`ws-tree-i${on ? " on" : ""}`} style={{ paddingLeft: 18 + level * 14 }} onClick={onClick} title={name}>
      {color && <i style={{ background: color }} />}<span className="grow">{name}</span>{startT !== undefined && <span className="muted num">{tempo(startT)}</span>}
    </button>
  );
  const els = reg.filter((r) => fits(r.label || r.id));
  const inScene = (s: Json) => els.filter((r) => (r.t0 ?? 0) >= s.t0 - 0.01 && (r.t0 ?? 0) < s.t1);
  const withoutScene = els.filter((r) => !scenes.some((s) => (r.t0 ?? 0) >= s.t0 - 0.01 && (r.t0 ?? 0) < s.t1));
  const root = items.filter((x) => !x.parent && fits(x.label || x.text || x.kind));
  const kids = (id: string) => items.filter((x) => x.parent === id);
  const soundList = clips.filter((c) => fits(c.name || c.file || ""));
  const now = (r: Json) => t >= (r.t0 ?? 0) && t < (r.t1 ?? Infinity);
  return (
    <div className="ws-tree">
      <input className="input ws-tree-q" placeholder={tx("Find in the film")} value={q} onChange={(e) => setQ(e.target.value)} />
      <Group k="scenes" name={tx("Scenes and the code's elements")} n={els.length}>
        {scenes.map((s, i) => {
          const inside = inScene(s);
          if (q && !inside.length && !fits(s.name || "")) return null;
          return (
            <div key={i}>
              <Line name={s.name || tx("Scene {0}", i + 1)} startT={s.t0} on={t >= s.t0 && t < s.t1} color="#5b9dff" onClick={() => seek(s.t0 + 0.01)} />
              {inside.map((r) => <Line key={r.id} level={1} name={r.label || r.id} startT={r.t0} on={selEl === r.id} color={now(r) ? "#9cc3ff" : undefined} onClick={() => pickEl(r.id, r.t0 ?? 0, r.t1 ?? Infinity)} />)}
            </div>
          );
        })}
        {withoutScene.map((r) => <Line key={r.id} name={r.label || r.id} startT={r.t0} on={selEl === r.id} onClick={() => pickEl(r.id, r.t0 ?? 0, r.t1 ?? Infinity)} />)}
      </Group>
      <Group k="layers" name={tx("Layers")} n={items.length}>
        {!root.length && <div className="muted ws-tree-v">{tx("No layers")}</div>}
        {root.map((x) => (
          <div key={x.id}>
            <Line name={x.label || x.text || x.kind} startT={x.t0} on={chosen.includes(x.id)} color={x.kind === "group" ? "#e9c23f" : undefined} onClick={() => pickLayer(x.id, x.t0 ?? 0)} />
            {kids(x.id).map((y) => <Line key={y.id} level={1} name={y.label || y.text || y.kind} startT={y.t0} on={chosen.includes(y.id)} onClick={() => pickLayer(y.id, y.t0 ?? 0)} />)}
          </div>
        ))}
      </Group>
      <Group k="soundList" name={tx("Sounds")} n={clips.length}>
        {[...KINDS, ["", "Other sounds", "#8a93a6"] as const].map(([tp, name, color]) => {
          const cs = soundList.filter((c) => kindOf(c) === tp);
          return cs.length ? <div key={tp}>
            <Line name={`${tx(name)} (${cs.length})`} color={color} onClick={() => seek((cs[0].at || 0) + 0.01)} />
            {cs.map((c, i) => <Line key={c.id || i} level={1} name={c.name || c.file} startT={c.at || 0} on={t >= (c.at || 0) && t < (c.at || 0) + (c.dur || 0)} onClick={() => seek((c.at || 0) + 0.01)} />)}
          </div> : null;
        })}
      </Group>
      <Group k="flags" name={tx("Markers")} n={markers.length}>
        {markers.filter((m) => fits(m.name || "")).map((m) => <Line key={m.id} name={m.name || tx("Marker")} startT={m.t} onClick={() => seek(m.t)} />)}
      </Group>
    </div>
  );
}
