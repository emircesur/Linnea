// a lighter preview, as FilmCraft's "1/2" beside "Fit": the film's canvas in the
// preview gets 1/2 or 1/4 of the pixels on each side, while the film's code still sees its full size (width and height
// read the same, the drawing is scaled down by the context), so nothing in the code changes. Only the live preview:
// renders, saved frames and the onion skin draw the page again elsewhere, at full size. Blur filters look a little
// stronger at 1/2 and 1/4, and a camera layer or colour grading are best seen at 1/1.
type Hook = { s: number; W: number; H: number; cv: HTMLCanvasElement; g: CanvasRenderingContext2D; set: (...a: number[]) => void };
const desc = (p: "width" | "height") => Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, p)!;

/** Puts the preview's film canvas at scale s (1, 0.5, 0.25). false when the page has no 2D canvas to scale. */
export function resolutionPreview(w: any, s: number): boolean {
  let d: Document;
  try { d = w.document; } catch { return false; }
  if (!d) return false;
  let h: Hook | undefined = w.__wsRes;
  if (!h) {
    if (s === 1) return true;
    const cvs = [...d.querySelectorAll("canvas")] as HTMLCanvasElement[];
    const cv = cvs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (!cv) return false;
    let g: CanvasRenderingContext2D | null = null;
    try { g = cv.getContext("2d"); } catch { /* a WebGL canvas */ }
    if (!g) return false;
    const P = w.HTMLCanvasElement?.prototype || HTMLCanvasElement.prototype;
    const dw = Object.getOwnPropertyDescriptor(P, "width") || desc("width"), dh = Object.getOwnPropertyDescriptor(P, "height") || desc("height");
    const set0 = g.setTransform.bind(g) as (...a: number[]) => void, get0 = g.getTransform.bind(g);
    const hh: Hook = { s: 1, W: cv.width, H: cv.height, cv, g, set: set0 };
    const background = () => { dw.set!.call(cv, Math.max(1, Math.round(hh.W * hh.s))); dh.set!.call(cv, Math.max(1, Math.round(hh.H * hh.s))); set0(hh.s, 0, 0, hh.s, 0, 0); };
    Object.defineProperty(cv, "width", { configurable: true, get: () => hh.W, set: (v) => { hh.W = +v; background(); } });
    Object.defineProperty(cv, "height", { configurable: true, get: () => hh.H, set: (v) => { hh.H = +v; background(); } });
    (g as any).setTransform = function (a: any, b?: number, c?: number, dd?: number, e?: number, f?: number) {
      if (typeof a === "object" && a) { b = a.b ?? a.m12; c = a.c ?? a.m21; dd = a.d ?? a.m22; e = a.e ?? a.m41; f = a.f ?? a.m42; a = a.a ?? a.m11; }
      const k = hh.s;
      return set0(a * k, b! * k, c! * k, dd! * k, e! * k, f! * k);
    };
    (g as any).resetTransform = function () { return set0(hh.s, 0, 0, hh.s, 0, 0); };
    (g as any).getTransform = function () { const m = get0(), k = hh.s; return new DOMMatrix([m.a / k, m.b / k, m.c / k, m.d / k, m.e / k, m.f / k]); };
    (hh as any).background = background;
    w.__wsRes = h = hh;
  }
  if (h.s === s) return true;
  // what was drawn keeps its place: the context's own transform is taken to the new scale
  const m = h.g.getTransform();
  h.s = s;
  (h as any).background();
  h.g.setTransform(m);
  return true;
}
