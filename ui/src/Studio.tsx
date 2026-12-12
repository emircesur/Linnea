// The edits made without code: sound layers, 2D layers over a film, and the Thumbnail Studio.
import { tx } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Eye, EyeOff, FolderOpen, Headphones, Image as ImageIcon, MousePointer2, Pencil, Play, Plus, Square, Trash2, Type, Volume2, VolumeX, X } from "lucide-react";
import { ARROW_DIRS, boxOf, drawThumb, effectKind, FONT_CHOICES, isMark, jpegUnder, MARKS, sizeOf, TYPE_COLOR } from "./thumb-draw";
import { CardActions, deleteItem, renameItem } from "./Manage";
import { fileUrl, Json, tool, useLoad } from "./api";

const r2 = (x: number) => Math.round(x * 100) / 100;

// ---------- sound layers ----------

/** A volume slider in dB that shows its value while it moves and saves when it is let go. */
function Fader({ db, disabled, onSet }: { db: number; disabled?: boolean; onSet: (db: number) => void }) {
  const [v, setV] = useState(db);
  useEffect(() => setV(db), [db]);
  const done = () => { if (v !== db) onSet(v); };
  return (
    <div className="rowx" style={{ gap: 8 }}>
      <input type="range" className="grow" min={-30} max={12} step={1} value={v} disabled={disabled} onChange={(e) => setV(+e.target.value)} onPointerUp={done} onKeyUp={done} onBlur={done} onDoubleClick={() => { setV(0); onSet(0); }} title={tx("Double-click: back to 0 dB")} />
      <span className="num muted" style={{ fontSize: 12, width: 48, textAlign: "right" }}>{v > 0 ? "+" : ""}{v} dB</span>
    </div>
  );
}

/** Plays one sound file by itself, from the start; a second press stops it. */
function useListen() {
  const [on, setOn] = useState("");
  const el = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => el.current?.pause(), []);
  const toggle = (key: string, path: string, db = 0) => {
    el.current?.pause();
    if (on === key) { setOn(""); return; }
    const a = new Audio(fileUrl(path));
    a.volume = Math.max(0, Math.min(1, Math.pow(10, db / 20)));
    a.onended = () => setOn("");
    a.play().catch(() => setOn(""));
    el.current = a;
    setOn(key);
  };
  return { on, toggle };
}

export function SoundPanel({ film, t, range, onApplied, say, rev, sel, seek }: { film: string; t: number; range: [number, number] | null; onApplied: () => void; say: (s: string) => void; rev?: number; sel?: string; seek?: (t: number) => void }) {
  const s = useLoad(() => tool("hub_sound", { film }), [film, rev]);
  const listen = useListen();
  const lib = useLoad(() => tool("library"), []);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState("");
  const sound: Json = s.data?.sound || {};
  const apply = async (patch?: Json, clips?: Json[]) => {
    setBusy(true);
    try {
      if (patch || clips) await tool("hub_sound", { film, ...(patch ? { set: patch } : {}), ...(clips ? { clips } : {}) });
      await tool("hub_sound_apply", { film });
      s.reload();
      onApplied();
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  const mute: string[] = sound.mute || [];
  const clips: Json[] = s.data?.clips || [];
  // one clip changed by its id; the mix is rebuilt in the same call
  const setClip = async (id: string, p: Json) => {
    setBusy(true);
    try {
      await tool("hub_sound", { film, clip: { id, ...p }, apply: true });
      s.reload();
      onApplied();
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  const allMuted = clips.length > 0 && clips.every((c) => c.mute);
  if (s.error) return <p className="err" style={{ fontSize: 12 }}>{s.error}</p>;
  return (
    <div className="stack" style={{ gap: 12 }}>
      {!s.data?.layers?.length && <p className="sec" style={{ fontSize: 12 }}>{tx("The film has no sound.")} <span className="num">audio/mix.wav</span> {tx("or")} <span className="num">stems/*.wav</span> {tx("or put a sound clip below.")}</p>}
      {(s.data?.layers || []).map((l: Json) => {
        const db = sound.levels?.[l.id] ?? 0;
        const off = mute.includes(l.id);
        return (
          <div key={l.id} className="stack" style={{ gap: 4 }}>
            <div className="rowx">
              <b className="grow" style={{ fontWeight: 500 }}>{({ voice: tx("Sound"), music: tx("Music"), sfx: tx("Effects"), mix: tx("Mix") } as Json)[l.kind] || l.id}</b>
              <button className={`btn icon sm ${off ? "" : "ghost"}`} title={off ? tx("Unmute") : tx("Mute")} onClick={() => apply({ mute: off ? mute.filter((m) => m !== l.id) : [...mute, l.id] })}>{off ? <VolumeX /> : <Volume2 />}</button>
              <button className={`btn sm ${sound.solo === l.id ? "primary" : "ghost"}`} onClick={() => apply({ solo: sound.solo === l.id ? null : l.id })}>{tx("Solo")}</button>
            </div>
            <Fader db={db} disabled={busy || off} onSet={(v) => apply({ levels: { [l.id]: v } })} />
          </div>
        );
      })}
      {(s.data?.layers || []).some((l: Json) => l.kind === "music") && (
        <label className="rowx sec" style={{ fontSize: 12 }}><input type="checkbox" checked={!!sound.removeMusic} onChange={(e) => apply({ removeMusic: e.target.checked })} />{tx("Remove music")}</label>
      )}
      <div className="stack" style={{ gap: 4 }}>
        <div className="rowx">
          <h2 className="grow">{tx("Ducking")}</h2>
          <button className="btn sm" disabled={!range || busy} title={tx("Select a range on the timeline with Shift")} onClick={() => range && apply({ duck: [...(sound.duck || []), { from: r2(range[0]), to: r2(range[1]), db: -10 }] })}><Plus />{tx("Selected range")}</button>
        </div>
        {(sound.duck || []).map((d: Json, i: number) => (
          <div key={i} className="rowx" style={{ fontSize: 12 }}>
            <span className="num grow">{d.from}–{d.to} {tx("s")}</span>
            <span className="num muted">{d.db} dB</span>
            <button className="btn icon sm ghost" onClick={() => apply({ duck: (sound.duck || []).filter((_: Json, k: number) => k !== i) })}><Trash2 /></button>
          </div>
        ))}
        {!sound.duck?.length && <span className="muted" style={{ fontSize: 12 }}>{tx("Music (or the single mix) is turned down in these ranges")}</span>}
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <div className="rowx">
          <h2 className="grow">{tx("Sounds")}{clips.length ? <span className="muted num" style={{ marginLeft: 6, fontWeight: 400 }}>{clips.length}</span> : null}</h2>
          {clips.length > 1 && <button className="btn sm ghost" disabled={busy} onClick={() => apply(undefined, clips.map((c) => ({ ...c, mute: !allMuted })))}>{allMuted ? <Volume2 /> : <VolumeX />}{allMuted ? tx("Turn all on") : tx("Mute all")}</button>}
        </div>
        <div className="rowx">
          <select className="select grow" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{tx("Sound from the library")}</option>
            {(lib.data?.sounds || []).filter((x: Json) => x.path).map((x: Json) => <option key={x.id} value={x.path}>{x.id}</option>)}
          </select>
          <button className="btn sm" disabled={!pick || busy} onClick={async () => { await tool("hub_sound_clip", { film, file: pick, at: r2(t) }); apply(); }}><Plus />{r2(t)} {tx("s")}</button>
          <button className="btn sm ghost" disabled={busy} title={tx("From file")} onClick={async () => { const r = await tool("pick_file"); if (r.path) { await tool("hub_sound_clip", { film, file: r.path, at: r2(t) }); apply(); } }}>{tx("File")}</button>
        </div>
        {!clips.length && <span className="muted" style={{ fontSize: 12, lineHeight: "18px" }}>{tx("Each sound added here (by you or by Claude) gets its own volume, mute and solo. Sounds already mixed into the film's audio file can only be changed together, as a layer above.")}</span>}
        {clips.map((c, i) => {
          const id = c.id || `c${i}`;
          const solo = sound.solo === c.id;
          const here = t >= c.at && t < c.at + (c.dur || 1);
          return (
            <div key={id} className="stack" style={{ gap: 2, padding: "6px 8px", margin: "0 -8px", borderRadius: 8, background: sel === id ? "var(--bg-2, rgba(127,167,217,.12))" : undefined, opacity: c.mute ? 0.55 : 1 }}>
              <div className="rowx" style={{ fontSize: 12, gap: 4 }}>
                <button className="grow" onClick={() => seek?.(c.at)} title={tx("Go to {0} s", r2(c.at))} style={{ textAlign: "left", background: "none", border: 0, padding: 0, cursor: "pointer", color: here ? "var(--accent)" : "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>{c.name || c.file}</button>
                <input className="input num" style={{ width: 62, height: 26 }} type="number" step={0.1} defaultValue={c.at} key={`${id}@${c.at}`} title={tx("Starts at (s)")} onBlur={(e) => +e.target.value !== c.at && setClip(c.id, { at: r2(+e.target.value) })} />
                <button className={`btn icon sm ${listen.on === id ? "" : "ghost"}`} title={tx("Listen to this sound alone")} onClick={() => listen.toggle(id, c.path, c.gain || 0)}>{listen.on === id ? <Square /> : <Play />}</button>
                <button className={`btn icon sm ${c.mute ? "" : "ghost"}`} disabled={busy} title={c.mute ? tx("Unmute") : tx("Mute")} onClick={() => setClip(c.id, { mute: !c.mute })}>{c.mute ? <VolumeX /> : <Volume2 />}</button>
                <button className={`btn icon sm ${solo ? "primary" : "ghost"}`} disabled={busy} title={tx("Solo: only this sound in the film")} onClick={() => apply({ solo: solo ? null : c.id })}><Headphones /></button>
                <button className="btn icon sm ghost" disabled={busy} title={tx("Remove")} onClick={() => apply(undefined, clips.filter((_, k) => k !== i))}><Trash2 /></button>
              </div>
              <Fader db={c.gain || 0} disabled={busy || c.mute} onSet={(v) => setClip(c.id, { gain: v })} />
            </div>
          );
        })}
      </div>
      <p className="muted" style={{ fontSize: 12, lineHeight: "18px" }}>{tx("Every change rebuilds")} <span className="num">audio/mix.wav</span> {tx("and keeps the original as")} <span className="num">mix.vhorig.wav</span> {tx("— the preview and renders use the new mix.")}</p>
    </div>
  );
}

// ---------- 2D layers ----------

export type Item = { anim?: string; id: string; kind: "text" | "image" | "rect"; t0: number; t1: number; x: number; y: number; w: number; h: number; text?: string; size?: number; weight?: number; color?: string; bg?: string; stroke?: string; radius?: number; opacity?: number; fade?: number; rot?: number; src?: string; align?: string; font?: string };

export function useLayers(film: string, push: (items: Item[]) => void) {
  const [items, setItems] = useState<Item[]>([]);
  const [installed, setInstalled] = useState(true);
  const timer = useRef<any>(0);
  const load = () => tool("hub_2d", { film }).then((r) => { setItems(r.items || []); setInstalled(r.installed); });
  useEffect(() => {
    load();
  }, [film]);
  const update = (next: Item[]) => {
    setItems(next);
    push(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => tool("hub_2d", { film, items: next }), 350);
  };
  const install = () => tool("hub_2d", { film, install: true }).then(load);
  return { items, update, installed, install, reload: load };
}

export function LayersPanel({ film, L, t, W, H, sel, setSel, dur }: Json) {
  const items: Item[] = L.items;
  const it = items.find((x) => x.id === sel);
  const set = (p: Partial<Item>) => L.update(items.map((x) => (x.id === sel ? { ...x, ...p } : x)));
  const add = async (kind: Item["kind"]) => {
    const id = "l" + Date.now().toString(36);
    const base: Item = { id, kind, t0: r2(t), t1: r2(Math.min(dur, t + 3)), x: W * 0.1, y: H * 0.7, w: W * 0.8, h: H * 0.1, opacity: 1, fade: 0.25 };
    if (kind === "text") Object.assign(base, { text: tx("Title"), size: Math.round(Math.min(W, H) * 0.08), color: "#ffffff", weight: 800, stroke: "#000000" });
    if (kind === "rect") Object.assign(base, { bg: "#e9b84a", radius: 24 });
    if (kind === "image") {
      const r = await tool("pick_file");
      if (!r.path) return;
      const c = await tool("hub_2d", { film, add_image: r.path });
      Object.assign(base, { src: c.src, h: W * 0.5, w: W * 0.5, x: W * 0.25 });
    }
    L.update([...items, base]);
    setSel(id);
  };
  const num = (k: keyof Item, label: string, step = 1) => (
    <div className="field"><label>{label}</label><input className="input num" type="number" step={step} key={`${sel}${k}${(it as any)?.[k]}`} defaultValue={(it as any)?.[k] ?? ""} onBlur={(e) => set({ [k]: e.target.value === "" ? undefined : +e.target.value } as any)} /></div>
  );
  const color = (k: keyof Item, label: string) => (
    <div className="field"><label>{label}</label><div className="rowx"><input className="input" type="color" style={{ padding: 2, width: 40 }} value={((it as any)?.[k] as string) || "#000000"} onChange={(e) => set({ [k]: e.target.value } as any)} /><button className="btn icon sm ghost" title={tx("None")} onClick={() => set({ [k]: undefined } as any)}><Trash2 /></button></div></div>
  );
  return (
    <div className="stack" style={{ gap: 12 }}>
      {!L.installed && (
        <div className="card" style={{ padding: 12 }}>
          <p className="sec" style={{ fontSize: 12, marginBottom: 8 }}>{tx("This film's page has no layer hook. Once installed, layers are drawn in the preview and in renders.")}</p>
          <button className="btn sm" onClick={L.install}>{tx("Install hook")}</button>
        </div>
      )}
      <div className="rowx">
        <button className="btn sm" onClick={() => add("text")}><Type />{tx("Text")}</button>
        <button className="btn sm" onClick={() => add("image")}><ImageIcon />{tx("Picture")}</button>
        <button className="btn sm" onClick={() => add("rect")}><Square />{tx("Box")}</button>
      </div>
      <div className="list-rows">
        {items.map((x) => (
          <div key={x.id} className="rowx" style={{ padding: "6px 0", cursor: "pointer", color: x.id === sel ? "var(--text)" : "var(--text-2)" }} onClick={() => setSel(x.id)}>
            <span className="tag">{x.kind === "text" ? tx("Text") : x.kind === "image" ? tx("Picture") : tx("Box")}</span>
            <span className="grow" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12 }}>{x.text || x.src || x.bg}</span>
            <span className="num muted" style={{ fontSize: 11 }}>{x.t0}–{x.t1}</span>
          </div>
        ))}
      </div>
      {it && (
        <div className="stack" style={{ gap: 8 }}>
          {it.kind === "text" && <textarea className="input" style={{ fontFamily: "var(--font)", fontSize: 13 }} rows={2} key={sel} defaultValue={it.text} onChange={(e) => set({ text: e.target.value })} />}
          <div className="grid2">{num("t0", tx("Start, s"), 0.1)}{num("t1", tx("End, s"), 0.1)}</div>
          {it.kind === "text" && <div className="grid2">{num("size", tx("Size, px"))}{num("weight", tx("Weight"), 100)}</div>}
          <div className="grid2">{it.kind === "text" && color("color", tx("Colour"))}{color("bg", tx("Background"))}{it.kind === "text" && color("stroke", tx("Outline"))}</div>
          <div className="grid2">{num("radius", tx("Corner"))}{num("rot", tx("Angle"))}</div>
          <div className="grid2">{num("opacity", tx("Opacity"), 0.05)}{num("fade", tx("Transition, s"), 0.05)}</div>
          <div className="field"><label>{tx("In / out")}</label><select className="select" value={it.anim || "fade"} onChange={(e) => set({ anim: e.target.value })}><option value="fade">{tx("Fade")}</option><option value="slide-up">{tx("Slide up")}</option><option value="slide-left">{tx("Slide in")}</option><option value="pop">{tx("Pop")}</option></select></div>
          <button className="btn sm ghost" onClick={() => { L.update(items.filter((x) => x.id !== sel)); setSel(""); }}><Trash2 />{tx("Delete layer")}</button>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, lineHeight: "18px" }}>{tx("Layers")} <span className="num">tweaks.json</span> {tx("keeps them. Drag a layer to move it, resize it from the bottom-right corner. Claude can also change them with")} <span className="num">hub_2d</span> {tx("too.")}</p>
    </div>
  );
}

/** Boxes over the preview for the layers shown at t: drag to move, corner to resize. */
export function LayerOverlay({ items, t, sel, setSel, update, W }: { items: Item[]; t: number; sel: string; setSel: (s: string) => void; update: (i: Item[]) => void; W: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const start = (e: React.PointerEvent, it: Item, mode: "move" | "size") => {
    e.stopPropagation();
    setSel(it.id);
    const r = ref.current!.getBoundingClientRect();
    const k = W / r.width;
    const [x0, y0] = [e.clientX, e.clientY];
    const orig = { ...it };
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) * k, dy = (ev.clientY - y0) * k;
      const next = mode === "move" ? { x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) } : { w: Math.max(20, Math.round(orig.w + dx)), h: Math.max(20, Math.round(orig.h + dy)) };
      update(items.map((x) => (x.id === it.id ? { ...x, ...next } : x)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const hs = W / 60;
  return (
    <div ref={ref} style={{ position: "absolute", inset: 0 }} onPointerDown={() => setSel("")}>
      {items.filter((x) => t >= x.t0 && t < x.t1).map((x) => (
        <div key={x.id} onPointerDown={(e) => start(e, x, "move")} style={{ position: "absolute", left: x.x, top: x.y, width: x.w, height: x.h, outline: `${W / 400}px ${x.id === sel ? "solid" : "dashed"} ${x.id === sel ? "var(--accent)" : "rgba(255,255,255,.5)"}`, cursor: "move", transform: x.rot ? `rotate(${x.rot}deg)` : undefined }}>
          {x.id === sel && <div onPointerDown={(e) => start(e, x, "size")} style={{ position: "absolute", right: -hs / 2, bottom: -hs / 2, width: hs, height: hs, background: "var(--accent)", borderRadius: hs / 4, cursor: "nwse-resize" }} />}
        </div>
      ))}
    </div>
  );
}

// ---------- Thumbnail Studio ----------

const FORMATS: [string, string][] = [["16:9", "16:9 YouTube"], ["9:16", "9:16 Shorts"]];
const YT_MAX = 2 * 1024 * 1024;
const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`);

export function ThumbStudio({ say }: { say: (s: string) => void }) {
  const all = useLoad(() => tool("hub_thumbs"), []);
  const [id, setId] = useState("");
  const [tpl, setTpl] = useState("");
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState("16:9");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await tool("hub_thumb_new", { title: title.trim() || tx("Thumbnail"), template: tpl || undefined, ...(tpl ? {} : { format }) });
      all.reload();
      setTitle("");
      setId(r.id);
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  if (id) return <ThumbEditor id={id} back={() => { setId(""); all.reload(); }} say={say} />;
  const tpls: Json[] = all.data?.templates || [];
  const chosen = tpls.find((x) => x.id === tpl);
  const words = q.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const thumbs: Json[] = [...(all.data?.thumbnails || [])]
    .filter((th) => words.every((w) => `${th.title} ${th.template || ""}`.toLocaleLowerCase().includes(w)))
    .sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return (
    <div className="page">
      <div className="wrap">
        <div className="page-head"><h1>{tx("Thumbnail studio")}</h1></div>
        <p className="sec" style={{ marginBottom: 16, maxWidth: 760 }}>{tx("Build a layout from a template, rough in the layers and give the brief to Claude. Claude makes the images and adds them with")} <span className="num">hub_thumb_variant</span> {tx("and they show up here at once. Pick one and add the title last yourself.")}</p>
        <div className="card" style={{ padding: 16, marginBottom: 24, display: "grid", gridTemplateColumns: "1fr 1fr auto auto", gap: 12, alignItems: "end" }}>
          <div className="field"><label>{tx("Title")}</label><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} placeholder={tx("Video title")} /></div>
          <div className="field"><label>{tx("Template")}</label><select className="select" value={tpl} onChange={(e) => setTpl(e.target.value)}><option value="">{tx("Blank")}</option>{tpls.map((x) => <option key={x.id} value={x.id}>{x.name} · {x.format}</option>)}</select></div>
          <div className="field"><label>{tx("Format")}</label><div className="seg">{FORMATS.map(([k]) => <button key={k} disabled={!!chosen} className={(chosen?.format || format) === k ? "on" : ""} onClick={() => setFormat(k)}>{k}</button>)}</div></div>
          <button className="btn primary" disabled={busy} onClick={create}><Plus />{tx("Create")}</button>
        </div>
        {chosen && (
          <div className="rowx" style={{ marginTop: -12, marginBottom: 24, gap: 6, flexWrap: "wrap" }}>
            <span className="sec" style={{ fontSize: 12 }}>{chosen.desc}</span>
            {(chosen.tags || []).map((t: string) => <span key={t} className="tag">{t}</span>)}
            {Object.keys(chosen.slots || {}).length > 0 && <span className="muted" style={{ fontSize: 12 }}>{tx("Fill in: {0}", Object.values(chosen.slots).map((s: any) => s.label).join(", "))}</span>}
          </div>
        )}
        {(all.data?.thumbnails || []).length > 3 && <div className="rowx" style={{ marginBottom: 16 }}><input className="input" style={{ maxWidth: 320 }} placeholder={tx("Search thumbnails")} value={q} onChange={(e) => setQ(e.target.value)} /></div>}
        {!!all.data && !(all.data.thumbnails || []).length && <div className="empty">{tx("No thumbnails yet. Pick a template above, or ask Claude to start one.")}</div>}
        <div className="proj-grid">
          {thumbs.map((th: Json) => {
            const pic = th.final || th.variants?.[0];
            return (
              <button key={th.id} className="card proj" onClick={() => setId(th.id)}>
                <CardActions actions={[{ icon: Pencil, label: tx("Rename"), run: () => renameItem("thumb", th.id, th.title || th.id, {}, say, all.reload) }, { icon: Trash2, label: tx("Delete"), danger: true, run: () => deleteItem("thumb", th.id, th.title || th.id, {}, say, all.reload) }]} />
                <div className="thumb" style={{ aspectRatio: "16/10", display: "grid", placeItems: "center", background: "var(--sunken)" }}>
                  {pic && <img src={fileUrl(pic, th.updated || th.final_bytes)} alt="" style={{ objectFit: "contain", width: "100%", height: "100%" }} />}
                  {th.final && <span className="tc">{tx("Final")}</span>}
                </div>
                <div className="meta"><b>{th.title}</b><span>{[th.format, th.variants?.length ? tx("{0} variants", th.variants.length) : tx("No variants"), th.final ? tx("Final ready") : ""].filter(Boolean).join(" · ")}</span></div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
};

function ThumbEditor({ id, back, say }: { id: string; back: () => void; say: (s: string) => void }) {
  const [data, setData] = useState<Json | null>(null);
  const [pick, setPick] = useState("");
  const [sel, setSel] = useState(-1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const [bg, setBg] = useState<HTMLImageElement | null>(null);
  const saveT = useRef<any>(0);
  // edits not on disk yet: the poll below must not put the old document back while they are on their way
  const dirty = useRef(false);
  const load = () => tool("hub_thumb", { id }).then((r) => setData((prev: Json | null) => (dirty.current && prev?.doc ? { ...r, doc: prev.doc } : r))).catch(() => {});
  useEffect(() => {
    load();
    const iv = setInterval(load, 3000); // variants an agent adds show up by themselves
    return () => clearInterval(iv);
  }, [id]);
  const doc = data?.doc;
  const [W, H] = sizeOf(doc?.format);
  useEffect(() => {
    if (!pick) return setBg(null);
    const im = new Image();
    im.onload = () => setBg(im);
    im.onerror = () => { setPick(""); say(tx("The picture could not be opened")); };
    im.src = fileUrl(pick);
  }, [pick]);
  // a variant taken away (here or by hand) is no longer the picked one
  useEffect(() => { if (pick && data && !(data.variants || []).includes(pick)) setPick(""); }, [data?.variants?.join("|")]);
  useEffect(() => {
    const g = cv.current?.getContext("2d");
    if (g && doc) drawThumb(g, doc, W, H, bg, !bg);
  }, [doc, bg, W, H]);
  const flush = (next: Json) => {
    const c = document.createElement("canvas");
    c.width = W2(next);
    c.height = H2(next);
    drawThumb(c.getContext("2d")!, next, c.width, c.height, null, true);
    return tool("hub_thumb", { id, set: { values: next.values, layers: next.layers, format: next.format }, layout: c.toDataURL("image/png") })
      .catch((e) => say(e.message))
      .finally(() => { if (saveT.current === 0) dirty.current = false; });
  };
  const save = (next: Json) => {
    dirty.current = true;
    setData((d: Json | null) => ({ ...d, doc: next }));
    clearTimeout(saveT.current);
    saveT.current = setTimeout(() => { saveT.current = 0; flush(next); }, 500);
  };
  const layers: Json[] = doc?.layers || [];
  const setLayer = (i: number, patch: Json) => save({ ...doc, layers: layers.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const addLayer = (l: Json) => { save({ ...doc, layers: [...layers, l] }); setSel(layers.length); };
  const removeLayer = (i: number) => { save({ ...doc, layers: layers.filter((_, k) => k !== i) }); setSel(-1); };
  const duplicateLayer = (i: number) => {
    const l = layers[i];
    const [x, y] = boxOf(l);
    addLayer({ ...l, id: undefined, name: `${l.name || l.type} 2`, x: r2(Math.min(0.95, x + 0.03)), y: r2(Math.min(0.95, y + 0.03)) });
  };
  // keys: Delete removes the selected layer, arrows nudge it (Shift: ten times more), Ctrl+D copies it, Esc lets go
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (sel < 0 || !layers[sel] || isTyping(e)) return;
      const step = e.shiftKey ? 0.05 : 0.005;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mv[e.key] && layers[sel].type !== "background") {
        e.preventDefault();
        const [x, y] = boxOf(layers[sel]);
        setLayer(sel, { x: r3(x + mv[e.key][0]), y: r3(y + mv[e.key][1]) });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeLayer(sel);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateLayer(sel);
      } else if (e.key === "Escape") setSel(-1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });
  const drag = (e: React.PointerEvent, i: number, mode: "move" | "size") => {
    e.stopPropagation();
    e.preventDefault();
    setSel(i);
    const r = cv.current!.getBoundingClientRect();
    const [x0, y0] = [e.clientX, e.clientY];
    const [ox, oy, ow, oh] = boxOf(doc.layers[i]);
    const mv = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / r.width, dy = (ev.clientY - y0) / r.height;
      const l = mode === "move" ? { x: r3(ox + dx), y: r3(oy + dy) } : { w: Math.max(0.03, r3(ow + dx)), h: Math.max(0.03, r3(oh + dy)) };
      save({ ...doc, layers: doc.layers.map((x: Json, k: number) => (k === i ? { ...x, ...l } : x)) });
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };
  const exportFinal = async () => {
    if (!bg) return say(tx("Choose a variant first"));
    setBusy(true);
    try {
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      drawThumb(c.getContext("2d")!, doc, W, H, bg, false);
      // PNG for the best copy, and a JPEG small enough for YouTube (2 MB at most)
      const jpg = jpegUnder(c, YT_MAX);
      await tool("hub_thumb", { id, final: c.toDataURL("image/png"), final_jpg: jpg.url, set: { status: "final", final_from: pick.split("/").pop() } });
      await load();
      say(jpg.bytes <= YT_MAX ? tx("final.png and final.jpg saved ({0})", kb(jpg.bytes)) : tx("final.jpg is {0}, more than YouTube's 2 MB", kb(jpg.bytes)));
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  const removeVariant = async (v: string) => {
    try {
      if (pick === v) setPick("");
      await tool("hub_thumb", { id, remove_variant: v.split("/").pop() });
      load();
      say(tx("Variant removed (kept in variants/removed)"));
    } catch (e: any) {
      say(e.message);
    }
  };
  if (!doc) return <div className="page"><span className="muted">{tx("Loading")}</span></div>;
  const L = layers[sel];
  const tall = H > W;
  const openNotes: Json[] = (data.notes || []).filter((n: Json) => n.status === "open");
  const brief = tx("Make variants for \"{0}\" (id {1}) in the Linnea thumbnail studio: read the brief with hub_thumb_brief id={2}, look at layout_png, make the images and add each with hub_thumb_variant. No text in the images.", doc.title, id, id);
  return (
    <div className="ed" style={{ gridTemplateColumns: "300px minmax(0, 1fr) 320px", gridTemplateRows: "48px minmax(0, 1fr)" }}>
      <div className="ed-top">
        <button className="btn ghost" onClick={back}>{tx("Thumbnails")}</button>
        <span className="title">{doc.title}</span>
        <span className="muted" style={{ fontSize: 12 }}>{doc.name || tx("Blank template")}</span>
        <div className="seg" title={tx("Format")}>{FORMATS.map(([k, l]) => <button key={k} className={(doc.format || "16:9") === k ? "on" : ""} onClick={() => k !== doc.format && save({ ...doc, format: k })}>{l}</button>)}</div>
        <span className="grow" />
        <button className="btn" onClick={() => navigator.clipboard.writeText(openNotes.length ? `${brief} ${tx("Also read the {0} open notes on the variants (open_variant_notes) and answer them with hub_thumb_note.", openNotes.length)}` : brief).then(() => say(tx("Message for Claude copied")))}><Copy />{tx("Send the brief to Claude")}</button>
        <button className="btn primary" disabled={!bg || busy} onClick={exportFinal} title={bg ? undefined : tx("Choose a variant first")}><Download />{busy ? tx("Saving") : tx("Save final")}</button>
      </div>
      <div className="ed-left" style={{ overflow: "auto", padding: 16, gap: 12 }}>
        {Object.keys(doc.slots || {}).length > 0 && <h2>{tx("Slots")}</h2>}
        {Object.entries(doc.slots || {}).map(([k, s]: [string, any]) => (
          <div className="field" key={k}><label>{s.label}</label><input className="input" defaultValue={doc.values?.[k]} onBlur={(e) => e.target.value !== (doc.values?.[k] ?? "") && save({ ...doc, values: { ...doc.values, [k]: e.target.value } })} /></div>
        ))}
        <h2>{tx("Layers")}</h2>
        <div className="rowx" style={{ flexWrap: "wrap", gap: 4, marginTop: -4 }}>
          <button className="btn sm" title={tx("A title, drawn by Linnea on top of the picture")} onClick={() => addLayer({ type: "text", name: tx("Title"), content: "{{TITLE}}", font: "youtube-bold", size: 0.14, fill: "#ffffff", stroke: "#000000", strokeW: 0.05, shadow: true, x: 0.06, y: 0.7, w: 0.88, h: 0.22, depth: 0 })}><Type />{tx("Text")}</button>
          <button className="btn sm" title={tx("Something the picture must show, described for Claude")} onClick={() => addLayer({ type: "object", name: tx("Object"), desc: "", x: 0.35, y: 0.3, w: 0.3, h: 0.35, depth: 40 })}><Square />{tx("Object")}</button>
          <button className="btn sm" title={tx("An arrow, circle, cross, tick or badge, drawn by Linnea on top")} onClick={() => addLayer({ type: "effect", kind: "arrow", name: tx("Arrow"), stroke: "#ef2b2b", dir: "right", x: 0.4, y: 0.42, w: 0.2, h: 0.14, depth: 2 })}><MousePointer2 />{tx("Mark")}</button>
        </div>
        <div className="list-rows">
          {layers.map((l: Json, i: number) => (
            <div key={i} className="rowx" style={{ padding: "6px 0", cursor: "pointer", color: i === sel ? "var(--text)" : "var(--text-2)" }} onClick={() => setSel(i)}>
              <span className="tag" style={{ background: (TYPE_COLOR[l.type] || "#555555") + "44" }}>{isMark(l) ? effectKind(l) : l.type}</span>
              <span className="grow" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", opacity: l.hidden ? 0.45 : 1 }}>{l.name}</span>
              <button className="btn icon sm ghost" title={l.hidden ? tx("Show") : tx("Hide")} onClick={(e) => { e.stopPropagation(); setLayer(i, { hidden: !l.hidden || undefined }); }}>{l.hidden ? <EyeOff /> : <Eye />}</button>
            </div>
          ))}
        </div>
        {L && <LayerFields key={sel} L={L} doc={doc} set={(p) => setLayer(sel, p)} remove={() => removeLayer(sel)} copy={() => duplicateLayer(sel)} />}
        <p className="muted" style={{ fontSize: 11, lineHeight: "16px", margin: 0 }}>{tx("Arrows move the selected layer (Shift: farther), Delete removes it, Ctrl+D copies it.")}</p>
      </div>
      <div className="stage">
        <div style={{ position: "relative", maxWidth: "100%", maxHeight: "100%", aspectRatio: `${W}/${H}`, height: tall ? "100%" : undefined, width: tall ? undefined : "100%" }}>
          <canvas ref={cv} width={W} height={H} style={{ width: "100%", height: "100%", borderRadius: 10, boxShadow: "0 0 0 1px var(--line-2)" }} onPointerDown={() => setSel(-1)} />
          {layers.map((l: Json, i: number) => {
            if (l.type === "background" || l.hidden) return null;
            const [x, y, w, h] = boxOf(l);
            return (
              <div key={i} onPointerDown={(e) => drag(e, i, "move")} title={l.name} style={{ position: "absolute", left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, outline: i === sel ? "2px solid var(--accent)" : bg ? "none" : "1px dashed rgba(255,255,255,.35)", cursor: "move", touchAction: "none" }}>
                {i === sel && <div onPointerDown={(e) => drag(e, i, "size")} style={{ position: "absolute", right: -6, bottom: -6, width: 12, height: 12, background: "var(--accent)", borderRadius: 3, cursor: "nwse-resize" }} />}
              </div>
            );
          })}
        </div>
        <span className="muted" style={{ fontSize: 12 }}>{bg ? tx("Selected variant + title layers (a preview of the final)") : tx("Layout sketch: Claude sees this as layout.png")}</span>
      </div>
      <div className="ed-right">
        <h2>{tx("Variants")}</h2>
        {!data.variants?.length && <p className="sec" style={{ fontSize: 12 }}>{tx("No variants yet. Send the brief to Claude; what it makes lands here by itself. You can also add a picture you have.")}</p>}
        <button className="btn sm" onClick={async () => { const r = await tool("pick_file"); if (r.path) { try { await tool("hub_thumb_variant", { id, file: r.path }); load(); } catch (e: any) { say(e.message); } } }}><Plus />{tx("Add image")}</button>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {(data.variants || []).map((v: string) => {
            const open = openNotes.filter((n) => n.variant === v).length;
            return (
              <div key={v} style={{ position: "relative" }}>
                <button className="card" title={v.split("/").pop()} style={{ padding: 0, overflow: "hidden", width: "100%", outline: pick === v ? "2px solid var(--accent)" : undefined, cursor: "pointer" }} onClick={() => setPick(pick === v ? "" : v)}>
                  <img src={fileUrl(v)} alt="" style={{ width: "100%", display: "block", aspectRatio: `${W}/${H}`, objectFit: "cover" }} />
                </button>
                {open > 0 && <span className="tag" style={{ position: "absolute", left: 4, bottom: 4, background: "var(--accent)", color: "#000" }}>{open}</span>}
                <button className="btn icon sm" title={tx("Remove this variant")} style={{ position: "absolute", right: 4, top: 4, opacity: 0.85 }} onClick={() => removeVariant(v)}><X /></button>
              </div>
            );
          })}
        </div>
        {pick && (
          <div className="stack" style={{ gap: 8 }}>
            <textarea className="input" style={{ fontFamily: "var(--font)", fontSize: 13 }} rows={2} placeholder={tx("What should change in this variant")} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn sm" disabled={!note.trim()} onClick={async () => { await tool("hub_thumb_note", { id, variant: pick, text: note.trim() }); setNote(""); load(); }}>{tx("Leave a note")}</button>
          </div>
        )}
        {(data.notes || []).filter((n: Json) => n.status === "open" || n.reply).map((n: Json) => (
          <div key={n.id} className="stack" style={{ gap: 4, fontSize: 12, padding: "6px 0", borderTop: "1px solid var(--line)" }}>
            <div className="rowx" style={{ gap: 6 }}>
              <span className="tag">{String(n.variant || "").split("/").pop() || "—"}</span>
              <span className={n.status === "open" ? "grow" : "grow muted"} style={{ textDecoration: n.status === "open" ? undefined : "line-through" }}>{n.text}</span>
              {n.status === "open" && <button className="btn icon sm ghost" title={tx("Mark as fixed")} onClick={async () => { await tool("hub_thumb_note", { id, note: n.id, status: "fixed" }); load(); }}><Check /></button>}
            </div>
            {n.reply && <span className="sec">↳ {n.reply}</span>}
          </div>
        ))}
        {data.final && (
          <>
            <h2>{tx("Final")}</h2>
            <img src={fileUrl(data.final, data.final_bytes)} alt="" style={{ width: "100%", borderRadius: 8 }} />
            <div className="sec num" style={{ fontSize: 11 }}>
              PNG {data.final_bytes ? kb(data.final_bytes) : ""}
              {data.final_jpg && <> · JPG {kb(data.final_jpg_bytes || 0)} {data.final_jpg_fits_youtube ? <span>· {tx("fits YouTube")}</span> : <span className="err">· {tx("over 2 MB")}</span>}</>}
            </div>
            <div className="rowx" style={{ gap: 4 }}>
              <button className="btn sm ghost" onClick={() => tool("reveal", { path: data.final_jpg || data.final })}><FolderOpen />{tx("Show in folder")}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const W2 = (d: Json) => sizeOf(d?.format)[0];
const H2 = (d: Json) => sizeOf(d?.format)[1];
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** The fields of one layer: words for Claude, or the look of a title, or a mark's kind and colour. */
function LayerFields({ L, doc, set, remove, copy }: { L: Json; doc: Json; set: (p: Json) => void; remove: () => void; copy: () => void }) {
  const text = L.type === "text";
  const mark = isMark(L);
  const color = (k: string, label: string, dflt: string) => (
    <div className="field"><label>{label}</label><input type="color" className="input" style={{ padding: 2, height: 30 }} value={/^#[0-9a-f]{6}$/i.test(L[k] || "") ? L[k] : dflt} onChange={(e) => set({ [k]: e.target.value })} /></div>
  );
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="field"><label>{tx("Name")}</label><input className="input" defaultValue={L.name} onBlur={(e) => e.target.value !== L.name && set({ name: e.target.value })} /></div>
      {!mark && (
        <div className="field"><label>{text ? tx("Text") : tx("Description (for Claude)")}</label><textarea className="input" style={{ fontFamily: "var(--font)", fontSize: 13 }} rows={3} defaultValue={text ? L.content ?? L.text ?? "" : L.desc} placeholder={text ? tx("{{TITLE}} uses the slot; Enter starts a new line") : undefined} onBlur={(e) => set(text ? { content: e.target.value, text: undefined } : { desc: e.target.value })} /></div>
      )}
      {text && (
        <>
          <div className="field"><label>{tx("Font")}</label><select className="select" value={L.font || "youtube-bold"} onChange={(e) => set({ font: e.target.value })}>{(FONT_CHOICES.some(([v]) => v === L.font) || !L.font ? FONT_CHOICES : [...FONT_CHOICES, [L.font, L.font] as [string, string]]).map(([v, l]) => <option key={v} value={v}>{tx(l)}</option>)}</select></div>
          <div className="g2">
            <div className="field"><label>{tx("Size, % of the height")}</label><input className="input num" type="number" min={2} max={60} step={0.5} value={r2((L.size ?? 0.14) * 100)} onChange={(e) => +e.target.value > 0 && set({ size: r3(+e.target.value / 100) })} /></div>
            <div className="field"><label>{tx("Outline, % of the size")}</label><input className="input num" type="number" min={0} max={20} step={0.5} value={r2((L.strokeW ?? (L.strokeWidth != null ? L.strokeWidth / 2 : 0.08)) * 100)} onChange={(e) => set({ strokeW: Math.max(0, r3(+e.target.value / 100)), strokeWidth: undefined })} /></div>
          </div>
          <div className="g2">{color("fill", tx("Text"), L.color && /^#/.test(L.color) ? L.color : "#ffffff")}{color("stroke", tx("Outline"), "#000000")}</div>
          <div className="rowx" style={{ gap: 4, flexWrap: "wrap" }}>
            <div className="seg">{(["left", "center", "right"] as const).map((a) => <button key={a} className={(L.align || "center") === a ? "on" : ""} onClick={() => set({ align: a })}>{a === "left" ? tx("Left") : a === "center" ? tx("Centre") : tx("Right")}</button>)}</div>
            <button className={`chip ${L.uppercase ? "on" : ""}`} onClick={() => set({ uppercase: !L.uppercase })}>AA</button>
            <button className={`chip ${L.shadow ? "on" : ""}`} onClick={() => set({ shadow: !L.shadow })}>{tx("Shadow")}</button>
            <button className={`chip ${L.bg ? "on" : ""}`} onClick={() => set({ bg: L.bg ? null : "#111111" })}>{tx("Box")}</button>
          </div>
          {L.bg && color("bg", tx("Box colour"), "#111111")}
          <div className="g2">
            <div className="field"><label>{tx("Highlighted words")}</label><input className="input" defaultValue={Array.isArray(L.highlightWords) ? L.highlightWords.join(", ") : L.highlightWords || ""} onBlur={(e) => set({ highlightWords: e.target.value.split(/[,]+/).map((s) => s.trim()).filter(Boolean) })} /></div>
            {color("highlight", tx("Highlight"), "#ffd400")}
          </div>
        </>
      )}
      {mark && (
        <>
          <div className="field"><label>{tx("Mark")}</label><div className="seg" style={{ flexWrap: "wrap" }}>{MARKS.map((k) => <button key={k} className={effectKind(L) === k ? "on" : ""} onClick={() => set({ kind: k, shape: undefined })}>{tx(MARK_NAMES[k])}</button>)}</div></div>
          <div className="g2">
            {color("stroke", tx("Colour"), L.color && /^#/.test(L.color) ? L.color : "#ef2b2b")}
            <div className="field"><label>{tx("Turn, °")}</label><input className="input num" type="number" step={5} value={L.rot ?? 0} onChange={(e) => set({ rot: +e.target.value || undefined })} /></div>
          </div>
          {effectKind(L) === "arrow" && <div className="field"><label>{tx("Points")}</label><select className="select" value={L.dir || "right"} onChange={(e) => set({ dir: e.target.value })}>{ARROW_DIRS.map((d) => <option key={d} value={d}>{tx(DIR_NAMES[d])}</option>)}</select></div>}
          {effectKind(L) === "badge" && <div className="field"><label>{tx("Badge text")}</label><input className="input" defaultValue={L.content ?? L.text ?? ""} onBlur={(e) => set({ content: e.target.value })} /></div>}
        </>
      )}
      {!text && !mark && L.type !== "background" && (
        <div className="field"><label>{tx("Depth: 0 front, 100 back")}</label><input type="range" min={0} max={100} value={L.depth ?? 50} onChange={(e) => set({ depth: +e.target.value })} /></div>
      )}
      <div className="rowx" style={{ gap: 4 }}>
        <button className="btn sm ghost" onClick={copy}><Copy />{tx("Duplicate")}</button>
        <button className="btn sm ghost" onClick={remove}><Trash2 />{tx("Delete")}</button>
      </div>
      <span className="muted" style={{ fontSize: 11 }}>{doc.format} · {L.type}</span>
    </div>
  );
}

const MARK_NAMES: Record<string, string> = { arrow: "Arrow", circle: "Circle", "x-mark": "Cross", check: "Tick", badge: "Badge" };
const DIR_NAMES: Record<string, string> = { right: "Right", left: "Left", up: "Up", down: "Down", "up-right": "Up and right", "down-right": "Down and right", "down-left": "Down and left", "up-left": "Up and left" };
