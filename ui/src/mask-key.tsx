// mask, chroma key and motion tracking of a layer, in the Inspector. linnea2d.js draws them the same way in the
// preview and in renders.
// - Mask (any layer): it.mask = {shape: rect|ellipse, x, y, w, h (0..1 of the layer's box), radius, feather, invert}.
// - Chroma key (pictures and videos): it.key = {color, similarity, smooth, spill}; the picker on the frame's
//   colour is the eyedropper of the system (where the browser has one).
// - Follow (any layer): put the layer on what it should follow in a video layer, press Follow: Linnea tracks
//   that spot in the video (hub_track) and keys the layer's place on every frame.
import { tx } from "./i18n";
import { useState } from "react";
import { Crosshair, Pipette, RotateCcw } from "lucide-react";
import { Json, runJob } from "./api";
import { Item, Layers } from "./Layers";
import { ColorField, NumField, Section, SelectField } from "./Inspector";

type Mask = { shape?: "rect" | "ellipse"; x?: number; y?: number; w?: number; h?: number; radius?: number; feather?: number; invert?: boolean; off?: boolean };
type Key = { color?: string; similarity?: number; smooth?: number; spill?: number; off?: boolean };

const pct = (v: number | undefined, d: number) => Math.round((v ?? d) * 1000) / 10;

export function MaskSection({ L, it }: { L: Layers; it: Item }) {
  const m: Mask = (it as Json).mask || {};
  const on = m.shape === "rect" || m.shape === "ellipse";
  const put = (p: Partial<Mask> | null, live = false) => {
    const next = p === null ? undefined : { ...m, ...p };
    const items = L.items.map((x) => (x.id === it.id ? { ...x, mask: next } : x));
    if (live) L.preview(items); else L.update(items);
  };
  const frac = (k: "x" | "y" | "w" | "h", label: string, d: number) => (
    <NumField key={k} label={label} value={pct(m[k], d)} step={1} min={k === "w" || k === "h" ? 1 : -100} max={k === "w" || k === "h" ? 300 : 100}
      onLive={(v) => put({ [k]: (v ?? d * 100) / 100 }, true)} onChange={(v) => put({ [k]: (v ?? d * 100) / 100 })} />
  );
  return (
    <Section name="mask" title={tx("Mask")} open={on} right={on ? <button className="btn icon sm ghost" title={tx("Remove the mask")} onClick={() => put(null)}><RotateCcw /></button> : undefined}>
      <SelectField label={tx("Shape")} value={on ? m.shape! : ""} options={[["", tx("None")], ["rect", tx("Rectangle")], ["ellipse", tx("Ellipse")]]}
        onChange={(v) => (v ? put({ shape: v as Mask["shape"], x: m.x ?? 0.1, y: m.y ?? 0.1, w: m.w ?? 0.8, h: m.h ?? 0.8 }) : put(null))} />
      {on && <>
        <div className="g2">
          {frac("x", tx("Left %"), 0)}
          {frac("y", tx("Top %"), 0)}
          {frac("w", tx("Width %"), 1)}
          {frac("h", tx("Height %"), 1)}
          <NumField label={tx("Feather")} value={m.feather ?? 0} step={1} min={0} max={400} title={tx("A soft edge, in pixels")} onLive={(v) => put({ feather: v || undefined }, true)} onChange={(v) => put({ feather: v || undefined })} />
          {m.shape === "rect" && <NumField label={tx("Corners")} value={m.radius ?? 0} step={1} min={0} max={2000} onLive={(v) => put({ radius: v || undefined }, true)} onChange={(v) => put({ radius: v || undefined })} />}
        </div>
        <label className="ws-check"><input type="checkbox" checked={!!m.invert} onChange={(e) => put({ invert: e.target.checked || undefined })} /> {tx("Invert (hide the inside)")}</label>
      </>}
    </Section>
  );
}

export function KeySection({ L, it, say }: { L: Layers; it: Item; say?: (s: string) => void }) {
  const k: Key = (it as Json).key || {};
  const on = !!k.color && !k.off;
  const put = (p: Partial<Key> | null, live = false) => {
    const next = p === null ? undefined : { ...k, ...p };
    const items = L.items.map((x) => (x.id === it.id ? { ...x, key: next } : x));
    if (live) L.preview(items); else L.update(items);
  };
  const pick = async () => {
    const ED = (window as any).EyeDropper;
    if (!ED) { say?.(tx("This window has no colour picker: type the colour instead")); return; }
    try { const r = await new ED().open(); if (r?.sRGBHex) put({ color: r.sRGBHex }); } catch { /* cancelled */ }
  };
  const n = (key: "similarity" | "smooth" | "spill", label: string, d: number, title: string) => (
    <NumField key={key} label={label} value={pct(k[key], d)} step={1} min={0} max={100} title={title} onLive={(v) => put({ [key]: (v ?? d * 100) / 100 }, true)} onChange={(v) => put({ [key]: (v ?? d * 100) / 100 })} />
  );
  return (
    <Section name="key" title={tx("Chroma key")} open={!!k.color} right={k.color ? <button className="btn icon sm ghost" title={tx("Remove the key")} onClick={() => put(null)}><RotateCcw /></button> : undefined}>
      <label className="ws-check"><input type="checkbox" checked={on} onChange={(e) => put(e.target.checked ? { color: k.color || "#00ff00", off: undefined } : { off: true })} /> {tx("Take out a colour (green or blue screen)")}</label>
      {on && <>
        <div className="rowx" style={{ gap: 6 }}>
          <div className="grow"><ColorField label={tx("Colour")} value={k.color} fallback="#00ff00" onChange={(v) => put({ color: v || "#00ff00" })} /></div>
          <button className="btn icon sm ghost" title={tx("Pick the colour on the screen")} onClick={pick}><Pipette /></button>
          <button className="btn sm ghost" onClick={() => put({ color: "#00ff00" })}>{tx("Green")}</button>
          <button className="btn sm ghost" onClick={() => put({ color: "#0047bb" })}>{tx("Blue")}</button>
        </div>
        <div className="g2">
          {n("similarity", tx("Range %"), 0.4, tx("How far from the colour still goes"))}
          {n("smooth", tx("Softness %"), 0.08, tx("How soft the edge between kept and taken out is"))}
          {n("spill", tx("Spill %"), 0.5, tx("Takes the screen's colour off the edges (hair, shoulders)"))}
        </div>
      </>}
    </Section>
  );
}

export function FollowSection({ L, it, film, t, say }: { L: Layers; it: Item; film?: string; t: number; say?: (s: string) => void }) {
  const videos = L.items.filter((x) => x.kind === "video" && x.id !== it.id && t >= (x.t0 ?? 0) && t < (x.t1 ?? Infinity));
  const [src, setSrc] = useState("");
  const [busy, setBusy] = useState("");
  const [size, setSize] = useState(64);
  if (!film || !videos.length || it.kind === "video" || it.kind === "camera" || it.kind === "group") return null;
  const vid = videos.find((v) => v.id === src) || videos[0];
  const follow = async () => {
    setBusy(tx("Tracking…"));
    try {
      // the place on screen must be on disk before the tracker reads it
      await L.flush();
      const r = await runJob("hub_track", { film, video: vid.id, layer: it.id, t, size }, (p) => setBusy(`${tx("Tracking…")} ${Math.round(p * 100)}%`));
      // the new keys into the layer list and the open preview
      await L.reload(true);
      say?.(r.lost ? tx("Followed for {0} s, then lost it at {1} s", r.seconds, r.until) : tx("Following for {0} s ({1} keys)", r.seconds, r.keys));
    } catch (e: any) { say?.(e.message); }
    setBusy("");
  };
  return (
    <Section name="follow" title={tx("Follow motion")} open={false}>
      <div className="muted" style={{ fontSize: 12 }}>{tx("Put the layer's centre on what it should follow, at the playhead, then press Follow.")}</div>
      {videos.length > 1 && <SelectField label={tx("Video")} value={vid.id} options={videos.map((v) => [v.id, v.label || v.id] as [string, string])} onChange={setSrc} />}
      <NumField label={tx("Spot size")} value={size} step={4} min={16} max={256} title={tx("The square, in pixels of the frame, that is looked for on every frame")} onChange={(v) => setSize(v ?? 64)} />
      <button className="btn sm" disabled={!!busy} onClick={follow}><Crosshair />{busy || tx("Follow")}</button>
    </Section>
  );
}
