// a fixed name on every button, so a test (or an agent) finds it in any language.
// Each button, link, field and tab gets `data-cmd="<english words>"`, taken from its own words (or, for an icon, its label or tooltip)
// and turned back into the English source text (the interface may be in Portuguese or Turkish). Names stay the same
// when the language changes. In the page: `wsButtons()` lists the names on screen, `wsClick("render")` clicks the one with that
// name (or else the first that starts with, or has, the words).
import { lang } from "./i18n";
import { PT } from "./i18n-pt";
import { DE } from "./i18n-de";
import { TR } from "./i18n-tr";

const T: Record<string, string> = lang === "pt" ? PT : lang === "tr" ? TR : lang === "de" ? DE : {};
const exact = new Map<string, string>();
const patterns: [RegExp, string][] = [];
for (const [en, said] of Object.entries(T)) {
  if (!said) continue;
  if (/\{\d+\}/.test(said)) {
    if (said.replace(/\{\d+\}/g, "").replace(/[\s\W]/g, "").length < 4) continue;   // "{0}", "{0} s": would match anything
    const esc = said.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{\d+\\\}/g, ".*?");
    try { patterns.push([new RegExp("^" + esc + "$"), en]); } catch { /* odd text: no template */ }
  } else if (!exact.has(said)) exact.set(said, en);
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
/** The English source of a text on screen (the same text when it is already English or not translated). */
export function english(s: string): string {
  s = clean(s);
  if (!s || !patterns.length) return s;
  const e = exact.get(s);
  if (e) return e;
  for (const [re, en] of patterns) if (re.test(s)) return en;
  // a tooltip with a shortcut or a second sentence after ": " or " (": the first part
  const p = s.split(/: | \(| · /)[0];
  return p !== s ? english(p) : s;
}
const nameOf = (s: string) => english(s).toLowerCase().replace(/\{\d+\}/g, "").replace(/[^a-z0-9à-ú]+/gi, " ").trim().split(" ").slice(0, 8).join(" ");

const TARGET = "button, a[href], [role=button], [role=tab], input, select, textarea, [role=menuitem]";
function label(el: HTMLElement) {
  // the words on the button when it has some; an icon button by its label or tooltip
  const txt = (el.textContent || "").trim();
  const font = (/[a-zà-ú]{2}/i.test(txt) && el.tagName !== "SELECT" ? txt : "") || el.getAttribute("aria-label") || el.getAttribute("title") || (el as HTMLInputElement).placeholder || txt;
  const k = clean(font).slice(0, 160);
  if (el.dataset.cmdOf === k) return;
  el.dataset.cmdOf = k;
  const n = nameOf(k);
  if (n) el.dataset.cmd = n; else delete el.dataset.cmd;
}
function pass(root: ParentNode) {
  root.querySelectorAll<HTMLElement>(TARGET).forEach(label);
}

let pend = 0;
const mo = new MutationObserver(() => {
  if (pend) return;
  pend = window.setTimeout(() => { pend = 0; pass(document); }, 250);
});
mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["title", "aria-label"] });
window.setTimeout(() => pass(document), 500);

const visible = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
Object.assign(window as any, {
  wsButtons: () => { pass(document); return [...document.querySelectorAll<HTMLElement>("[data-cmd]")].filter(visible).map((e) => e.dataset.cmd); },
  wsClick: (q: string) => {
    pass(document);
    const w = q.toLowerCase();
    const all = [...document.querySelectorAll<HTMLElement>("[data-cmd]")].filter(visible);
    // the exact name first, then one that starts with the words, then one that has them
    const el = all.find((e) => e.dataset.cmd === w) || all.find((e) => e.dataset.cmd!.startsWith(w)) || all.find((e) => e.dataset.cmd!.includes(w));
    if (!el) return false;
    el.click(); return el.dataset.cmd;
  },
});
