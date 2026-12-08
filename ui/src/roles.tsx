// colours and type by role (FigCraft's variables and text styles).
// The brand's colours with a name for what they are for (Marca · Principal, Marca · Destaque, Fundo · Creme, Texto ·
// Claro, Texto · Apoio) as dots beside every colour field, and text roles (Título, Subtítulo, Corpo, Legenda, Etiqueta)
// that set font, weight, size and line height in one click, sized for the film's frame. The same values the
// graphic templates (patch 9) and the Library's text styles use.
import { tx } from "./i18n";

type Json = Record<string, any>;
export const PAPEIS_COR: [string, string][] = [
  ["Brand · Main", "#14213D"],
  ["Brand · Highlight", "#C9962B"],
  ["Background · Cream", "#F7F5EF"],
  ["Text · Light", "#FFFFFF"],
  ["Text · Support", "#8A93A6"],
];
export const FONTE_TITULOS = "Rubik";
/** [name, weight, size as a share of the frame's short side, line height, extra] */
export const PAPEIS_TEXTO: [string, number, number, number, Json][] = [
  ["Role: title", 800, 0.09, 1.1, {}],
  ["Role: subtitle", 700, 0.06, 1.15, {}],
  ["Role: body", 500, 0.042, 1.3, {}],
  ["Role: caption", 700, 0.05, 1.2, {}],
  ["Role: tag", 700, 0.035, 1.1, { upper: true, spacing: 2 }],
];
export const papelTexto = (n: string, W: number, H: number): Json => {
  const p = PAPEIS_TEXTO.find((x) => x[0] === n);
  if (!p) return {};
  return { font: FONTE_TITULOS, weight: p[1], size: Math.round(Math.min(W, H) * p[2]), lineHeight: p[3], upper: undefined, spacing: undefined, ...p[4] };
};

/** The dots beside a colour field. */
export function PontosCor({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const v = (value || "").toLowerCase();
  return (
    <span className="ws-pap">
      {PAPEIS_COR.map(([n, c]) => <button key={n} className={v === c.toLowerCase() ? "on" : ""} style={{ background: c }} title={`${tx(n)} ${c}`} onClick={() => onChange(c)} />)}
    </span>
  );
}

/** The row of text roles in a text layer's Look. */
export function PapeisTexto({ W, H, set }: { W: number; H: number; set: (p: Json) => void }) {
  return (
    <div className="ws-pap-t">
      <span className="muted">{tx("Text role")}</span>
      {PAPEIS_TEXTO.map(([n]) => <button key={n} className="btn sm ghost" title={tx("Font, weight, size and line height for: {0}", tx(n))} onClick={() => set(papelTexto(n, W, H))}>{tx(n)}</button>)}
    </div>
  );
}
