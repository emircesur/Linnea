// the film's own properties instead of only shortcuts:
// size, speed, length, background colour, scenes and elements, the sounds by kind, the last render and a check
// sheet (check-sheet.json in the film folder, written by any checking script or agent).
import { useEffect, useState } from "react";
import { tx } from "./i18n";
import { fileUrl } from "./api";
import { Section } from "./Inspector";
import { tipoDe } from "./sound-lanes";

type Json = any;
const dur = (s: number) => { const m = Math.floor(s / 60), r = Math.round((s - m * 60) * 10) / 10; return m ? `${m} min ${r} s` : `${r} s`; };

export function FilmeResumo({ info, W, H, fps, duracao, cenas, elementos, camadas, clips, notas, versao, fundo, dicas }: {
  info: Json; W: number; H: number; fps: number; duracao: number; cenas: number; elementos: number; camadas: number;
  clips: Json[]; notas: number; versao?: Json; fundo: () => string; dicas: any;
}) {
  const [cor, setCor] = useState("");
  const [ficha, setFicha] = useState<Json>(null);
  useEffect(() => { const k = setTimeout(() => setCor(fundo()), 600); return () => clearTimeout(k); }, [info?.dir]);
  useEffect(() => {
    if (!info?.dir) return;
    fetch(fileUrl(`${info.dir}/check-sheet.json`, Date.now())).then((r) => (r.ok ? r.json() : null)).then(setFicha).catch(() => setFicha(null));
  }, [info?.dir]);
  const porTipo: Record<string, number> = {};
  for (const c of clips || []) { const k = tipoDe(c) || "outro"; porTipo[k] = (porTipo[k] || 0) + 1; }
  const nomes: Record<string, string> = { fala: tx("voice"), musica: tx("music"), efeito: tx("effects"), ambiente: tx("ambience"), outro: tx("other") };
  const sons = Object.entries(porTipo).map(([k, n]) => `${n} ${nomes[k] || k}`).join(" · ");
  const falta = ficha?.ficha ? ficha.ficha.filter((x: Json) => x.nota < x.meta) : [];
  return (
    <div className="insp ws-filme">
      <div className="insp-h"><span className="tag">{tx("Film")}</span><span className="insp-name">{info?.title}</span></div>
      <Section name="ws-filme-quadro" title={tx("Frame")}>
        <div className="kv">
          <span>{tx("Size")}</span><span className="num">{W} × {H}{H > W ? ` · ${tx("vertical")}` : W > H ? ` · ${tx("horizontal")}` : ""}</span>
          <span>{tx("Speed")}</span><span className="num">{fps} {tx("fps")}</span>
          <span>{tx("Length")}</span><span className="num">{dur(duracao)}</span>
          {cor && <><span>{tx("Background")}</span><span className="num"><i className="ws-filme-cor" style={{ background: cor }} />{cor}</span></>}
        </div>
      </Section>
      <Section name="ws-filme-partes" title={tx("What it has")}>
        <div className="kv">
          <span>{tx("Scenes")}</span><span className="num">{cenas}</span>
          <span>{tx("Code elements")}</span><span className="num">{elementos}</span>
          <span>{tx("Layers")}</span><span className="num">{camadas}</span>
          <span>{tx("Sounds")}</span><span>{sons || (info?.audio ? tx("only the film's sound") : tx("none"))}</span>
          <span>{tx("Open notes")}</span><span className="num">{notas}</span>
          <span>{tx("Last render")}</span><span className="num">{versao ? `v${versao.v}` : tx("not yet")}</span>
        </div>
      </Section>
      <Section name="ws-filme-ficha" title={tx("Check sheet")} right={ficha?.total ? <span className="muted num" style={{ fontSize: 11 }}>{ficha.na_meta}/{ficha.total}</span> : null}>
        {!ficha && <span className="muted" style={{ fontSize: 12, lineHeight: "18px" }}>{tx("Not checked yet. A check-sheet.json in the film folder (from your checking script or an agent) shows here.")}</span>}
        {ficha && <>
          <span style={{ fontSize: 12 }}>{tx("{0} of {1} on target", ficha.na_meta, ficha.total)}{ficha.quando ? <span className="muted"> · {ficha.quando}</span> : null}</span>
          {falta.map((x: Json) => <div key={x.id} className="ws-filme-falta"><b className="num">{x.nota}/{x.meta}</b><span>{x.criterio}<span className="muted"> · {x.dica}</span></span></div>)}
        </>}
      </Section>
      <Section name="ws-filme-dicas" title={tx("Shortcuts")} open={false}>{dicas}</Section>
    </div>
  );
}
