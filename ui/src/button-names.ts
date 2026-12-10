// a fixed name on every button, so a test (or an agent) finds it in any language.
// Each button, link, field and tab gets `data-cmd="<english words>"`, taken from its own words (or, for an icon, its label or tooltip)
// and turned back into the English source text (the interface may be in Portuguese or Turkish). Names stay the same
// when the language changes. In the page: `wsBotoes()` lists the names on screen, `wsClica("render")` clicks the one with that
// name (or else the first that starts with, or has, the words).
import { lang } from "./i18n";
import { PT } from "./i18n-pt";
import { TR } from "./i18n-tr";

const T: Record<string, string> = lang === "pt" ? PT : lang === "tr" ? TR : {};
const exato = new Map<string, string>();
const moldes: [RegExp, string][] = [];
for (const [en, dito] of Object.entries(T)) {
  if (!dito) continue;
  if (/\{\d+\}/.test(dito)) {
    if (dito.replace(/\{\d+\}/g, "").replace(/[\s\W]/g, "").length < 4) continue;   // "{0}", "{0} s": would match anything
    const esc = dito.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{\d+\\\}/g, ".*?");
    try { moldes.push([new RegExp("^" + esc + "$"), en]); } catch { /* odd text: no template */ }
  } else if (!exato.has(dito)) exato.set(dito, en);
}

const limpa = (s: string) => s.replace(/\s+/g, " ").trim();
/** The English source of a text on screen (the same text when it is already English or not translated). */
export function ingles(s: string): string {
  s = limpa(s);
  if (!s || !moldes.length) return s;
  const e = exato.get(s);
  if (e) return e;
  for (const [re, en] of moldes) if (re.test(s)) return en;
  // a tooltip with a shortcut or a second sentence after ": " or " (": the first part
  const p = s.split(/: | \(| · /)[0];
  return p !== s ? ingles(p) : s;
}
const nomeDe = (s: string) => ingles(s).toLowerCase().replace(/\{\d+\}/g, "").replace(/[^a-z0-9à-ú]+/gi, " ").trim().split(" ").slice(0, 8).join(" ");

const ALVO = "button, a[href], [role=button], [role=tab], input, select, textarea, [role=menuitem]";
function nomeia(el: HTMLElement) {
  // the words on the button when it has some; an icon button by its label or tooltip
  const txt = (el.textContent || "").trim();
  const fonte = (/[a-zà-ú]{2}/i.test(txt) && el.tagName !== "SELECT" ? txt : "") || el.getAttribute("aria-label") || el.getAttribute("title") || (el as HTMLInputElement).placeholder || txt;
  const k = limpa(fonte).slice(0, 160);
  if (el.dataset.cmdOf === k) return;
  el.dataset.cmdOf = k;
  const n = nomeDe(k);
  if (n) el.dataset.cmd = n; else delete el.dataset.cmd;
}
function passa(raiz: ParentNode) {
  raiz.querySelectorAll<HTMLElement>(ALVO).forEach(nomeia);
}

let pend = 0;
const mo = new MutationObserver(() => {
  if (pend) return;
  pend = window.setTimeout(() => { pend = 0; passa(document); }, 250);
});
mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["title", "aria-label"] });
window.setTimeout(() => passa(document), 500);

const visivel = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
Object.assign(window as any, {
  wsBotoes: () => { passa(document); return [...document.querySelectorAll<HTMLElement>("[data-cmd]")].filter(visivel).map((e) => e.dataset.cmd); },
  wsClica: (q: string) => {
    passa(document);
    const w = q.toLowerCase();
    const todos = [...document.querySelectorAll<HTMLElement>("[data-cmd]")].filter(visivel);
    // the exact name first, then one that starts with the words, then one that has them
    const el = todos.find((e) => e.dataset.cmd === w) || todos.find((e) => e.dataset.cmd!.startsWith(w)) || todos.find((e) => e.dataset.cmd!.includes(w));
    if (!el) return false;
    el.click(); return el.dataset.cmd;
  },
});
