// every text the code shows with tx("...") is in each language, and every Turkish text has a Portuguese and a German
// one, with the same {0}-style slots, line breaks and edge spaces.
// Run: node check-i18n.mjs   (exit code 1 when something is missing or different)
import { readdirSync, readFileSync } from "node:fs";
const load = (f, name) => {
  const src = readFileSync(new URL(`./src/${f}`, import.meta.url), "utf8");
  const body = src.slice(src.indexOf("{", src.indexOf(`const ${name}`)), src.lastIndexOf("}") + 1);
  return Function(`"use strict"; return (${body});`)();
};
const TR = load("i18n-tr.ts", "TR");
const slots = s => (s.match(/\{(\d+|in|out)\}|\n/g) || []).sort().join(" ");
const bad = [];
const check = (D, name) => {
  const before = bad.length;
  for (const k of Object.keys(TR)) {
    const v = D[k];
    if (v === undefined) { bad.push(`${name} missing: ${JSON.stringify(k)}`); continue; }
    if (slots(k) !== slots(v)) bad.push(`${name} slots differ: ${JSON.stringify(k)} -> ${JSON.stringify(v)}`);
    if (k.startsWith(" ") !== v.startsWith(" ") || k.endsWith(" ") !== v.endsWith(" ")) bad.push(`${name} edge spaces differ: ${JSON.stringify(k)}`);
  }
  for (const k of Object.keys(D)) if (!(k in TR)) bad.push(`${name}: not in the Turkish list (old text?): ${JSON.stringify(k)}`);
  console.log(`${Object.keys(D).length} ${name} texts, ${Object.keys(TR).length} Turkish texts, ${bad.length - before} problems`);
};
const PT = load("i18n-pt.ts", "PT"), DE = load("i18n-de.ts", "DE");
check(PT, "Portuguese");
check(DE, "German");
// from the code's side: a text missing from every list (or commented out in all of them) would pass the checks above
const used = new Set();
for (const f of readdirSync(new URL("./src/", import.meta.url)).filter(f => /\.tsx?$/.test(f) && !f.startsWith("i18n")))
  for (const m of readFileSync(new URL(`./src/${f}`, import.meta.url), "utf8").matchAll(/\btx\(\s*"((?:[^"\\]|\\.)*)"/g))
    used.add(JSON.parse(`"${m[1]}"`));
const before = bad.length;
for (const [name, D] of [["Turkish", TR], ["Portuguese", PT], ["German", DE]])
  for (const k of used) if (!(k in D)) bad.push(`used in code, missing in ${name}: ${JSON.stringify(k)}`);
console.log(`${used.size} texts used in the code, ${bad.length - before} problems`);
bad.slice(0, 30).forEach(b => console.log("  " + b));
process.exitCode = bad.length ? 1 : 0;
