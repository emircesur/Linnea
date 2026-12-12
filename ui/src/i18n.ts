// The interface language: English, with Turkish, Portuguese and German as options (chosen in the installer and in Settings).
// The source text is English; TR maps it to Turkish. `{0}`, `{1}` are filled from the extra arguments.
import { TR } from "./i18n-tr";
import { PT } from "./i18n-pt";
import { DE } from "./i18n-de";

export type Lang = "en" | "tr" | "pt" | "de";

function stored(): Lang {
  try {
    const l = localStorage.getItem("lang");
    return l === "tr" || l === "pt" || l === "de" ? l : "en";
  } catch {
    return "en";
  }
}

/** Read once at start, before any text is drawn; changing it reloads the page. */
export const lang: Lang = stored();

export function setLang(l: Lang) {
  try {
    localStorage.setItem("lang", l);
  } catch {
    // storage unavailable: a reload could not keep the choice (and would reload again), so stay as we are
    return;
  }
  if (l !== lang) location.reload();
}

export function tx(s: string, ...a: unknown[]): string {
  const base = lang === "tr" ? TR[s] ?? s : lang === "pt" ? PT[s] ?? s : lang === "de" ? DE[s] ?? s : s;
  return a.length ? base.replace(/\{(\d+)\}/g, (m, i) => (a[+i] === undefined ? m : String(a[+i]))) : base;
}

/** The product's name in the interface language. */
/** The decimal mark of the chosen language: a point in English, a comma in Turkish, Portuguese and German. */
export const DEC = lang === "tr" || lang === "pt" || lang === "de" ? "," : ".";
export const BRAND = lang === "tr" ? "Linnea Kesit" : "Linnea";
