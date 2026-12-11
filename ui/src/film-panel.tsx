// the film's own properties instead of only shortcuts:
// size, speed, length, background colour, scenes and elements, the sounds by kind, the last render and a check
// sheet (check-sheet.json in the film folder, written by any checking script or agent).
import { useEffect, useState } from "react";
import { tx } from "./i18n";
import { fileUrl } from "./api";
import { Section } from "./Inspector";
import { kindOf } from "./sound-lanes";

type Json = any;
const dur = (s: number) => { const m = Math.floor(s / 60), r = Math.round((s - m * 60) * 10) / 10; return m ? `${m} min ${r} s` : `${r} s`; };

export function FilmSummary({ info, W, H, fps, duration, scenes, elements, layers, clips, notes, version, background, hints }: {
  info: Json; W: number; H: number; fps: number; duration: number; scenes: number; elements: number; layers: number;
  clips: Json[]; notes: number; version?: Json; background: () => Promise<string>; hints: any;
}) {
  const [color, setColor] = useState("");
  const [sheet, setSheet] = useState<Json>(null);
  useEffect(() => { let live = true; const k = setTimeout(() => background().then((c) => { if (live) setColor(c); }), 600); return () => { live = false; clearTimeout(k); }; }, [info?.dir]);
  useEffect(() => {
    if (!info?.dir) return;
    fetch(fileUrl(`${info.dir}/check-sheet.json`, Date.now())).then((r) => (r.ok ? r.json() : null)).then(setSheet).catch(() => setSheet(null));
  }, [info?.dir]);
  const byKind: Record<string, number> = {};
  for (const c of clips || []) { const k = kindOf(c) || "other"; byKind[k] = (byKind[k] || 0) + 1; }
  const names: Record<string, string> = { voice: tx("voice"), music: tx("music"), sfx: tx("effects"), ambience: tx("ambience"), other: tx("other") };
  const soundList = Object.entries(byKind).map(([k, n]) => `${n} ${names[k] || k}`).join(" · ");
  const missing = sheet?.sheet ? sheet.sheet.filter((x: Json) => x.note < x.meta) : [];
  return (
    <div className="insp ws-film">
      <div className="insp-h"><span className="tag">{tx("Film")}</span><span className="insp-name">{info?.title}</span></div>
      <Section name="ws-film-frame" title={tx("Frame")}>
        <div className="kv">
          <span>{tx("Size")}</span><span className="num">{W} × {H}{H > W ? ` · ${tx("vertical")}` : W > H ? ` · ${tx("horizontal")}` : ""}</span>
          <span>{tx("Speed")}</span><span className="num">{fps} {tx("fps")}</span>
          <span>{tx("Length")}</span><span className="num">{dur(duration)}</span>
          {color && <><span>{tx("Background")}</span><span className="num"><i className="ws-film-color" style={{ background: color }} />{color}</span></>}
        </div>
      </Section>
      <Section name="ws-film-partes" title={tx("What it has")}>
        <div className="kv">
          <span>{tx("Scenes")}</span><span className="num">{scenes}</span>
          <span>{tx("Code elements")}</span><span className="num">{elements}</span>
          <span>{tx("Layers")}</span><span className="num">{layers}</span>
          <span>{tx("Sounds")}</span><span>{soundList || (info?.audio ? tx("only the film's sound") : tx("none"))}</span>
          <span>{tx("Open notes")}</span><span className="num">{notes}</span>
          <span>{tx("Last render")}</span><span className="num">{version ? `v${version.v}` : tx("not yet")}</span>
        </div>
      </Section>
      <Section name="ws-film-sheet" title={tx("Check sheet")} right={sheet?.total ? <span className="muted num" style={{ fontSize: 11 }}>{sheet.na_meta}/{sheet.total}</span> : null}>
        {!sheet && <span className="muted" style={{ fontSize: 12, lineHeight: "18px" }}>{tx("Not checked yet. A check-sheet.json in the film folder (from your checking script or an agent) shows here.")}</span>}
        {sheet && <>
          <span style={{ fontSize: 12 }}>{tx("{0} of {1} on target", sheet.na_meta, sheet.total)}{sheet.when ? <span className="muted"> · {sheet.when}</span> : null}</span>
          {missing.map((x: Json) => <div key={x.id} className="ws-film-missing"><b className="num">{x.note}/{x.meta}</b><span>{x.criterion}<span className="muted"> · {x.hint}</span></span></div>)}
        </>}
      </Section>
      <Section name="ws-film-hints" title={tx("Shortcuts")} open={false}>{hints}</Section>
    </div>
  );
}
