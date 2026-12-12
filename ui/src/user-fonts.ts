// your own fonts: drop a .ttf, .otf, .woff or .woff2 on the frame (or pick one under Font in the Look section) and
// it goes into Linnea's font library and into the film, design or reel that is open (font_add). The film's page
// gets an @font-face for it, so its code and every text layer can use it, and the editor writes and measures in it.
// - Dropped on a text layer: that layer takes the font. Dropped elsewhere: a new text layer in that font.
// - The Font list shows the film's own families, then the fonts of the library (a pick brings one into the film).
import { tool } from "./api";
import type { Json } from "./api";

export type UserFont = { family: string; weight: number; italic: boolean; file: string; css: string };

const EXT = /\.(ttf|otf|woff2?)$/i;
export const FONT_ACCEPT = ".ttf,.otf,.woff,.woff2";
export const isFontFile = (f: File) => EXT.test(f.name) || /^font\//.test(f.type);

/** The CSS value a layer's font takes for a family: the family, then a safe fallback. */
export const cssFont = (family: string) => `"${family.replace(/["\\]/g, "")}", system-ui, sans-serif`;

// the families the open film has (from its @font-face rules) and the library's fonts, for the Font list
const state = { film: [] as string[], library: [] as UserFont[], listeners: new Set<() => void>() };
const emit = () => state.listeners.forEach((f) => f());
export function onFontsChange(f: () => void) { state.listeners.add(f); return () => { state.listeners.delete(f); }; }

// a font was just written into a page ({film} or {project, reel}): a preview that does not reload by itself
// (the reel's layer page) reloads on this
const pageFont = new Set<(target: Json) => void>();
export function onPageFont(f: (target: Json) => void) { pageFont.add(f); return () => { pageFont.delete(f); }; }

/** Families in a list of @font-face rules. */
export function familiesIn(rules: string[]): string[] {
  const out: string[] = [];
  for (const r of rules) {
    // "O'Brien", 'Name' or a bare name
    const m = /font-family\s*:\s*(?:"([^"]*)"|'([^']*)'|([^;}]+))/i.exec(r);
    const fam = (m?.[1] ?? m?.[2] ?? m?.[3])?.trim();
    if (fam && !out.includes(fam)) out.push(fam);
  }
  return out;
}

// counts the film pages shown: an import that finishes after another film was opened leaves its list alone
let shown = 0;
export function setFilmFamilies(rules: string[]) {
  shown++;
  const fams = familiesIn(rules);
  if (fams.join("|") === state.film.join("|")) return;
  state.film = fams;
  emit();
}

export async function loadLibrary(): Promise<UserFont[]> {
  try { state.library = ((await tool("font_list", {})).library || []) as UserFont[]; emit(); } catch { /* an older engine */ }
  return state.library;
}

/** Options for the Font list: the given built-in ones, the film's own families, then the library's (marked). */
export function fontOptions(builtIn: [string, string][], current: string, libraryLabel: string): [string, string][] {
  const out: [string, string][] = [...builtIn];
  const has = (v: string) => out.some(([x]) => x === v);
  for (const f of state.film) if (!has(cssFont(f)) && !builtIn.some(([, l]) => l === f)) out.push([cssFont(f), f]);
  // every face of the library (a family's bold apart from its regular), named with its weight and style
  for (const f of state.library) {
    out.push([`lib:${f.file}`, `${f.family} ${f.weight || 400}${f.italic ? " italic" : ""} · ${libraryLabel}`]);
  }
  if (current && !has(current)) out.push([current, current.replace(/^"([^"]+)".*$/, "$1")]);
  return out;
}

function readData(file: File): Promise<string> {
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });
}

/** Put the font into the editor's own page too, so text is measured and drawn in it before the film reloads. */
function installHere(f: UserFont, url: string) {
  try {
    const face = new FontFace(f.family, `url("${url}")`, { weight: String(f.weight), style: f.italic ? "italic" : "normal" });
    (document.fonts as any).add(face);
    return face.load().then(() => undefined, () => undefined);
  } catch { return Promise.resolve(); }
}

/** Add a dropped or picked font file to the library and to the page `target` names ({film} or {project, reel}). */
export async function addFontFile(file: File, target: Json, pageUrl?: string): Promise<UserFont> {
  if (file.size > 40e6) throw new Error("too big for a font");
  const at = shown;
  const r = await tool("font_add", { ...target, upload: { name: file.name, data: await readData(file) } });
  return finish(r, target, pageUrl, at);
}

/** Bring a font of the library (by its file name) into the page `target` names. */
export async function addLibraryFont(fileName: string, target: Json, pageUrl?: string): Promise<UserFont> {
  const at = shown;
  return finish(await tool("font_add", { ...target, file: fileName }), target, pageUrl, at);
}

async function finish(r: Json, target: Json, pageUrl: string | undefined, at: number): Promise<UserFont> {
  const f: UserFont = { family: r.family, weight: r.weight, italic: !!r.italic, file: r.file, css: r.css };
  if (pageUrl && r.page_file) await installHere(f, pageUrl.replace(/[^/]*$/, "") + r.page_file);
  if (at === shown && !state.film.includes(f.family)) { state.film = [...state.film, f.family]; }
  if (!state.library.some((x) => x.file === f.file)) state.library = [...state.library, f];
  emit();
  pageFont.forEach((fn) => { try { fn(target); } catch { /* a closed view */ } });
  return f;
}
