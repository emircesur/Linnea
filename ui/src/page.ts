// The app's side of the link to a film or layer page. Film pages are served from their own origin (see filmUrl), so
// a film's code cannot reach the app or its tools, and the app cannot reach into the page either: it asks, and the
// bridge the server puts in every film page (crates/core/src/film_bridge.js) answers. One link per page load.
import { filmOrigin, Json } from "./api";
import type { Box } from "./Elements";

/** What a page has once it has loaded: whether READY came, and which parts of Linnea's hook it carries. */
export type PageInfo = { ready: boolean; renderOut: boolean; scenes: Json[]; ke: boolean; vh2d: boolean; lang: boolean; audit: boolean; answered: boolean };
/** A small picture of the page's biggest canvas: RGBA pixels, w × h. */
export type Shot = { w: number; h: number; data: Uint8ClampedArray<ArrayBuffer> };
export type PageError = { message: string; file: string; line: number };

const LINKS = new Set<FilmPage>();
const GONE = "the page is gone";

export class FilmPage {
  private n = 0;
  private waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  private closed = false;
  /** Filled in by ready(). */
  info: PageInfo | null = null;
  /** The page's own script errors, from the moment the link asks its first question. */
  onError?: (e: PageError) => void;

  constructor(readonly win: Window) {
    LINKS.add(this);
  }

  call<T = Json>(op: string, a: Json = {}): Promise<T> {
    const origin = filmOrigin();
    if (this.closed || !origin) return Promise.reject(new Error(GONE));
    const id = ++this.n;
    return new Promise<T>((ok, no) => {
      this.waiting.set(id, { ok, no });
      try {
        this.win.postMessage({ linnea: 1, id, op, a }, origin);
      } catch (e: any) {
        this.waiting.delete(id);
        no(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  /** @internal a message from this link's page */
  receive(m: Json) {
    if (m.ev === "error") { this.onError?.(m.v); return; }
    const w = this.waiting.get(m.re);
    if (!w) return;
    this.waiting.delete(m.re);
    if (m.ok) w.ok(m.v);
    else w.no(new Error(String(m.v)));
  }

  /** The page is replaced or removed: every question still open fails. */
  close() {
    this.closed = true;
    LINKS.delete(this);
    for (const w of this.waiting.values()) w.no(new Error(GONE));
    this.waiting.clear();
  }

  /** Wait for READY (up to `timeout` ms), then say what the page has. A page that never answers (no bridge in it)
   *  says so with answered=false. */
  ready(timeout = 30000): Promise<PageInfo> {
    const silent: PageInfo = { ready: false, renderOut: false, scenes: [], ke: false, vh2d: false, lang: false, audit: false, answered: false };
    return new Promise<PageInfo>((ok) => {
      const late = setTimeout(() => ok(silent), timeout + 5000);
      this.call<PageInfo>("ready", { timeout }).then(
        (i) => { clearTimeout(late); this.info = { ...i, scenes: Array.isArray(i?.scenes) ? i.scenes : [], answered: true }; ok(this.info); },
        () => { clearTimeout(late); ok(silent); },
      );
    });
  }
  /** Draw second `t`. `cam`: window.VH2D_CAMERA_OFF for this frame; `boxes`: answer with the element boxes
   *  (KE_BOXES) it drew. A newer draw takes the place of one the page has not started (answered with null). */
  render(t: number, o: { cam?: boolean; boxes?: boolean } = {}): Promise<Box[] | true | null> {
    return this.call("render", { t, ...o });
  }
  /** The element boxes of the frame drawn last (after any draw still running). */
  boxes(): Promise<Box[]> {
    return this.call<Box[]>("boxes").then((b) => (Array.isArray(b) ? b : []));
  }
  set(p: { VH2D_PLAYING?: boolean; VH2D_CAMERA_OFF?: boolean }) {
    return this.call("set", p);
  }
  edits(edits: Json) {
    return this.call("edits", { edits });
  }
  /** Hand-placed layers (VH2D.set); true once their pictures loaded, false for a page without the hook. */
  items(items: Json[]): Promise<boolean> {
    return this.call<boolean>("items", { items });
  }
  lang(code: string, texts?: Json) {
    return this.call("lang", { code, texts });
  }
  audit(times: number[]): Promise<Json | null> {
    return this.call("audit", { times });
  }
  puppet(name: string): Promise<Json | null> {
    return this.call("puppet", { name });
  }
  /** The biggest canvas at w × h (null: the page has none). Fails for a canvas holding pictures from another site. */
  shot(w: number, h: number): Promise<Shot | null> {
    return this.call<Shot | null>("shot", { w, h });
  }
}

window.addEventListener("message", (e) => {
  const m = e.data;
  if (!m || m.linnea !== 1 || e.origin !== filmOrigin()) return;
  for (const l of LINKS) if (l.win === e.source) l.receive(m);
});

/** Make a link for the page now in `frame`, closing the one before it. */
export function linkFrame(frame: HTMLIFrameElement | null, prev: FilmPage | null): FilmPage | null {
  prev?.close();
  return frame?.contentWindow ? new FilmPage(frame.contentWindow) : null;
}

/** The attribute every film iframe carries: scripts run, the page keeps its own origin (not the app's), and it can
 *  neither navigate the app nor open windows or dialogs. */
export const FILM_SANDBOX = "allow-scripts allow-same-origin";
