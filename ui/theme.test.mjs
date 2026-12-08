// checks the Workshop theme (src/theme.css), after AniCraft's guidelines_tests and Craft Anything's
// screens_take_sizes_and_colours_from_the_scale. Run: node theme.test.mjs
// 1. Contrast, for every brightness x accent: body text >= 7:1 on panels; dim, faint, accent-coloured, error and
//    ok text >= 4.5:1; text on filled buttons >= 4.5:1; marks on timeline blocks >= 4.5:1; focus rings, field edges
//    and the active panel's outline >= 3:1.
// 2. Below the "rules" marker: no raw colour, and no raw font size, line height or height (only variables).
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("./src/theme.css", import.meta.url), "utf8");
const [tokens, rules] = css.split("/* =================== rules");
if (!rules) throw new Error("the rules marker is missing");

// the token blocks, each with the attributes it needs
const blocks = [];
for (const m of tokens.matchAll(/:root\[data-theme="oficina"\]((?:\[[^\]]+\])*)\s*\{([^}]*)\}/g)) {
  const need = Object.fromEntries([...m[1].matchAll(/\[data-(\w+)="(\w+)"\]/g)].map((x) => [x[1], x[2]]));
  const vars = Object.fromEntries([...m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
  blocks.push({ need, vars });
}
const resolve = (vars, v, depth = 0) => {
  const m = /^var\((--[\w-]+)\)$/.exec(v);
  return m && depth < 9 ? resolve(vars, vars[m[1]], depth + 1) : v;
};
const lum = (hex) => {
  const h = hex.replace("#", "");
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const panels = ["--surface", "--ws-panel-alt", "--raised", "--sunken", "--ws-chrome"];
const pairs = [
  ...panels.map((p) => ["--text", p, 7]),
  ...["--surface", "--ws-panel-alt", "--raised", "--sunken"].flatMap((p) => [["--text-2", p, 4.5], ["--text-3", p, 4.5]]),
  ["--text", "--hover", 4.5], ["--text", "--ws-accent-dim", 4.5],
  ["--accent-ink", "--surface", 4.5], ["--accent-ink", "--sunken", 4.5],
  ["--on-accent", "--accent", 4.5],
  ["--good", "--surface", 4.5], ["--bad", "--surface", 4.5],
  ...["--ws-span", "--ws-tween", "--ws-motion", "--ws-playhead"].map((b) => ["--ws-ink", b, 4.5]),
  ["--text", "--ws-empty", 4.5],
  ["--accent", "--surface", 3], ["--accent", "--sunken", 3],
  ["--line-2", "--sunken", 3], ["--line-2", "--surface", 3],
  ["--ws-focus-panel", "--bg", 3], ["--ws-focus-panel", "--surface", 3],
  ["--ws-playhead", "--surface", 3],
];

let bad = 0, n = 0;
for (const brilho of ["grafite", "medio", "claro", "contraste", "marinho"]) {
  for (const destaque of ["azul", "dourado"]) {
    const on = { brilho, destaque };
    const vars = {};
    // later and more specific blocks win, as in the browser (the file lists them in that order)
    for (const b of blocks) if (Object.entries(b.need).every(([k, v]) => on[k] === v)) Object.assign(vars, b.vars);
    for (const [fg, bg, min] of pairs) {
      const a = resolve(vars, vars[fg]), b = resolve(vars, vars[bg]);
      n++;
      if (!/^#[0-9a-f]{6}$/i.test(a || "") || !/^#[0-9a-f]{6}$/i.test(b || "")) { console.log(`MISSING ${brilho}/${destaque}: ${fg} on ${bg} (${a}, ${b})`); bad++; continue; }
      const r = ratio(a, b);
      if (r < min) { console.log(`LOW ${brilho}/${destaque}: ${fg} ${a} on ${bg} ${b} = ${r.toFixed(2)} (needs ${min})`); bad++; }
    }
  }
}

// raw values in the rules
const lines = rules.split("\n");
lines.forEach((l, i) => {
  const code = l.replace(/\/\*.*?\*\//g, "");
  if (/#[0-9a-f]{3,8}\b/i.test(code)) { console.log(`RAW COLOUR (rules line ${i + 1}): ${l.trim()}`); bad++; }
  for (const m of code.matchAll(/(?:font-size|line-height|(?<![-\w])height|font)\s*:\s*([^;]+);/g)) {
    if (/\d+(\.\d+)?px/.test(m[1].replace(/\b1px\b/g, ""))) { console.log(`RAW SIZE (rules line ${i + 1}): ${l.trim()}`); bad++; }
  }
});

console.log(`${n} contrast pairs in 8 colour sets, ${lines.length} rule lines: ${bad} problems`);
process.exit(bad ? 1 : 0);
