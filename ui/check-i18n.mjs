// every Turkish text has a Portuguese one, with the same {0}-style slots, line breaks and edge spaces.
// Run: node check-i18n.mjs   (exit code 1 when something is missing or different)
import { readFileSync } from "node:fs";
const load = (f, name) => {
  const src = readFileSync(new URL(`./src/${f}`, import.meta.url), "utf8");
  const body = src.slice(src.indexOf("{", src.indexOf(`const ${name}`)), src.lastIndexOf("}") + 1);
  return Function(`"use strict"; return (${body});`)();
};
const TR = load("i18n-tr.ts", "TR"), PT = load("i18n-pt.ts", "PT");
const slots = s => (s.match(/\{(\d+|in|out)\}|\n/g) || []).sort().join(" ");
const bad = [];
for (const k of Object.keys(TR)) {
  const v = PT[k];
  if (v === undefined) { bad.push(`missing: ${JSON.stringify(k)}`); continue; }
  if (slots(k) !== slots(v)) bad.push(`slots differ: ${JSON.stringify(k)} -> ${JSON.stringify(v)}`);
  if (k.startsWith(" ") !== v.startsWith(" ") || k.endsWith(" ") !== v.endsWith(" ")) bad.push(`edge spaces differ: ${JSON.stringify(k)}`);
}
for (const k of Object.keys(PT)) if (!(k in TR)) bad.push(`not in the Turkish list (old text?): ${JSON.stringify(k)}`);
console.log(`${Object.keys(PT).length} Portuguese texts, ${Object.keys(TR).length} Turkish texts, ${bad.length} problems`);
bad.slice(0, 30).forEach(b => console.log("  " + b));
process.exitCode = bad.length ? 1 : 0;
