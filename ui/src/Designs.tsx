// Designs: posts, covers, thumbnails, banners and carousels, written as code like films (one picture per page)
// and finished by hand in the same editor. This file holds the list, the size picker, and the parts the film
// editor shows for a design instead of a film's: the page bar, the export menu, the post's text and the exports.
import { tx } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, CopyPlus, Download, FolderOpen, Minus, Pencil, Plus, Scaling, Trash2, X } from "lucide-react";
import { Activity, fileUrl, Json, tool, useLoad } from "./api";
import { arrange, CardActions, deleteItem, ListTools, renameItem, useStars } from "./Manage";
import { LookPicker } from "./look-picker";

type Size = { id: string; platform: string; name: string; width: number; height: number; note: string };

/** A small picture of a size's shape, so a story and a banner look different at a glance. */
function Shape({ w, h, box = 28 }: { w: number; h: number; box?: number }) {
  const k = box / Math.max(w, h);
  return <i style={{ display: "block", width: Math.max(4, w * k), height: Math.max(4, h * k), border: "1.5px solid currentColor", borderRadius: 3 }} />;
}

/** The sizes of the networks, filtered by platform; `custom` adds a free width and height. */
export function SizePicker({ value, onPick, custom }: { value: string; onPick: (s: Size) => void; custom?: { w: number; h: number; set: (w: number, h: number) => void } }) {
  const sizes = useLoad(() => tool("design_sizes"), []);
  const list: Size[] = sizes.data?.sizes || [];
  const platforms = useMemo(() => [...new Set(list.map((s) => s.platform))], [list]);
  const [pf, setPf] = useState("");
  const shown = list.filter((s) => !pf || s.platform === pf);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="rowx" style={{ flexWrap: "wrap", gap: 6 }}>
        <button className={`chip ${pf === "" ? "on" : ""}`} onClick={() => setPf("")}>{tx("All")}</button>
        {platforms.map((p) => <button key={p} className={`chip ${pf === p ? "on" : ""}`} onClick={() => setPf(p)}>{p}</button>)}
        {custom && <button className={`chip ${value === "custom" ? "on" : ""}`} onClick={() => onPick({ id: "custom", platform: "", name: tx("Custom"), width: custom.w, height: custom.h, note: "" })}>{tx("Custom")}</button>}
      </div>
      {value === "custom" && custom ? (
        <div className="rowx" style={{ gap: 8 }}>
          <div className="field"><label>{tx("Width, px")}</label><input className="input num" type="number" min={16} max={8192} style={{ width: 110 }} value={custom.w} onChange={(e) => custom.set(Math.round(+e.target.value) || 0, custom.h)} /></div>
          <div className="field"><label>{tx("Height, px")}</label><input className="input num" type="number" min={16} max={8192} style={{ width: 110 }} value={custom.h} onChange={(e) => custom.set(custom.w, Math.round(+e.target.value) || 0)} /></div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6 }}>
          {shown.map((s) => (
            <button key={s.id} className={`opt ${value === s.id ? "on" : ""}`} title={s.note || undefined} onClick={() => onPick(s)} style={{ alignItems: "center", padding: 8 }}>
              <span style={{ width: 30, height: 30, display: "grid", placeItems: "center", flex: "0 0 30px", color: value === s.id ? "var(--accent)" : "var(--text-3)" }}><Shape w={s.width} h={s.height} /></span>
              <span style={{ minWidth: 0 }}>
                <b style={{ fontSize: 12 }}>{s.platform}</b>
                <span>{tx(s.name)}</span>
                <span className="num">{s.width}×{s.height}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Designs({ act, open, say }: { act: Activity; open: (id: string) => void; say: (s: string) => void }) {
  const designs = useLoad(() => tool("designs"), [act.seen]);
  const [title, setTitle] = useState("");
  const [size, setSize] = useState("instagram-post");
  const [cw, setCw] = useState(1080);
  const [ch, setCh] = useState(1080);
  const [pages, setPages] = useState(1);
  const [look, setLook] = useState("");
  const [busy, setBusy] = useState(false);
  const [fresh, setNew] = useState(false);   // the "new design" box stays closed so the list is at the top of the page
  const [resizing, setResizing] = useState<Json | null>(null);
  const stars = useStars("designs");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("recent");
  const all: Json[] = designs.data?.designs || [];
  const list = arrange(all, q, sort, stars.has, (f) => f.rev || 0);
  const badCustom = size === "custom" && !(cw >= 16 && cw <= 8192 && ch >= 16 && ch <= 8192);
  const make = async () => {
    if (!title.trim() || busy) return;
    if (badCustom) return say(tx("Width and height are 16 to 8192 pixels"));
    setBusy(true);
    try {
      const r = await tool("design_new", { title: title.trim(), pages, ...(size === "custom" ? { width: Math.round(cw), height: Math.round(ch) } : { size }), ...(look ? { look } : {}) });
      open(r.design);
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  const duplicate = async (f: Json) => { try { const r = await tool("film_duplicate", { film: f.id }); say(tx("\"{0}\" created", r.title)); designs.reload(); } catch (e: any) { say(e.message); } };
  return (
    <div className="page">
      <div className="wrap">
        <div className="page-head" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <h1>{tx("Designs")}</h1>
          {all.length > 0 && <button className={`btn ${fresh ? "" : "primary"}`} onClick={() => setNew(!fresh)}>{fresh ? <X /> : <Plus />}{fresh ? tx("Close") : tx("New design")}</button>}
        </div>
        {(fresh || (!all.length && !!designs.data)) && <>
        <div className="card" style={{ padding: 16, marginBottom: 24, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto auto", gap: 12, alignItems: "end" }}>
            <div className="field"><label>{tx("New design")}</label><input className="input" placeholder={tx("Title")} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && make()} /></div>
            <div className="field"><label>{tx("Pages")}</label><input className="input num" style={{ width: 80 }} type="number" min={1} max={50} value={pages} onChange={(e) => setPages(Math.max(1, Math.min(50, Math.round(+e.target.value) || 1)))} title={tx("More than one page makes a carousel")} /></div>
            <div className="field"><label>{tx("Look")}</label><LookPicker value={look} onChange={setLook} /></div>
            <button className="btn primary" disabled={!title.trim() || busy || badCustom} onClick={make}><Plus />{busy ? tx("Creating") : tx("Create")}</button>
          </div>
          <SizePicker value={size} onPick={(s) => setSize(s.id)} custom={{ w: cw, h: ch, set: (w, h) => { setCw(w); setCh(h); } }} />
        </div>
        <p className="sec" style={{ marginBottom: 16, maxWidth: 780 }}>{tx("Designs are pictures written as code, like films: Claude draws each page in")} <span className="num">design.js</span>{tx(", every headline, shape and photo is an element you can move, resize, retype and recolour here, and Export writes PNG, JPG or WebP. Ask Claude Code, for example: \"in Linnea, make an Instagram carousel of five pages about …\".")}</p>
        </>}
        {!all.length && !!designs.data && <div className="empty">{tx("No designs yet. Pick a size above, or ask Claude to make one.")}</div>}
        {all.length > 0 && <div className="rowx" style={{ marginBottom: 16 }}><ListTools q={q} setQ={setQ} sort={sort} setSort={setSort} placeholder={tx("Search designs")} /></div>}
        {all.length > 0 && !list.length && <div className="empty">{tx("Nothing matches")}</div>}
        <div className="proj-grid">
          {list.map((f) => {
            const pic = f.latest?.files?.[0]?.file || f.cover;
            return (
              <button key={f.id} className="card proj" onClick={() => open(f.id)}>
                <CardActions starred={stars.has(f.id)} onStar={() => stars.toggle(f.id)} actions={[
                  { icon: Pencil, label: tx("Rename"), run: () => renameItem("film", f.id, f.title, {}, say, designs.reload) },
                  { icon: Copy, label: tx("Duplicate"), run: () => duplicate(f) },
                  { icon: Scaling, label: tx("Copy at another size"), run: () => setResizing(f) },
                  { icon: FolderOpen, label: tx("Show in folder"), run: () => { tool("reveal", { path: f.dir }).catch((e) => say(e.message)); } },
                  { icon: Trash2, label: tx("Delete"), danger: true, run: () => deleteItem("film", f.id, f.title, {}, say, designs.reload) },
                ]} />
                <div className="thumb" style={{ aspectRatio: "16/10", display: "grid", placeItems: "center", background: "var(--sunken)" }}>
                  {pic && <img src={fileUrl(pic, f.rev)} alt="" style={{ objectFit: "contain", width: "100%", height: "100%" }} />}
                  {f.pages > 1 && <span className="tc">{tx("{0} pages", f.pages)}</span>}
                </div>
                <div className="meta">
                  <b>{f.title}</b>
                  <span>{[`${f.width}×${f.height}`, f.post?.platform || "", f.exports ? tx("{0} exports", f.exports) : tx("Not exported")].filter(Boolean).join(" · ")}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      {resizing && <ResizeDialog design={resizing} close={() => setResizing(null)} done={(r) => { setResizing(null); designs.reload(); say(tx("\"{0}\" created at {1}×{2}", r.design, r.width, r.height)); }} say={say} />}
    </div>
  );
}

/** The same design at another size: a copy, its layers and moves scaled along. */
export function ResizeDialog({ design, close, done, say }: { design: Json; close: () => void; done: (r: Json) => void; say: (s: string) => void }) {
  const [size, setSize] = useState("");
  const [cw, setCw] = useState(design.width || 1080);
  const [ch, setCh] = useState(design.height || 1080);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      done(await tool("design_resize", { design: design.id, ...(size === "custom" ? { width: cw, height: ch } : { size }) }));
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  return (
    <div onClick={close} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", display: "grid", placeItems: "center", zIndex: 50 }}>
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: "min(760px, 92vw)", maxHeight: "86vh", overflow: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="rowx"><h2 style={{ margin: 0 }} className="grow">{tx("Copy \"{0}\" at another size", design.title)}</h2><button className="btn icon sm ghost" onClick={close}><X /></button></div>
        <p className="sec" style={{ fontSize: 12, margin: 0 }}>{tx("A copy is made; the original stays as it is. The code draws relative to the size, and your layers and moves are scaled along. Look over every page afterwards.")}</p>
        <SizePicker value={size} onPick={(s) => setSize(s.id)} custom={{ w: cw, h: ch, set: (w, h) => { setCw(w); setCh(h); } }} />
        <div className="rowx"><span className="grow" /><button className="btn primary" disabled={!size || busy || (size === "custom" && !(cw >= 16 && cw <= 8192 && ch >= 16 && ch <= 8192))} onClick={go}><Scaling />{tx("Make the copy")}</button></div>
      </div>
    </div>
  );
}

/** Instead of the transport: the pages of a design, one picture each. */
export function PageBar({ pages, page, go, design, say, busy }: { pages: number; page: number; go: (i: number) => void; design: string; say: (s: string) => void; busy?: boolean }) {
  const set = async (args: Json) => {
    try {
      const r = await tool("design_pages", { design, ...args });
      if (r.pages > pages) go(r.pages - 1);
      else if (page >= r.pages) go(r.pages - 1);
    } catch (e: any) {
      say(e.message);
    }
  };
  return (
    <div className="transport">
      <div className="tp-g">
        <button className="btn icon sm ghost" disabled={page <= 0} onClick={() => go(page - 1)} title={tx("Previous page (,)")}><ChevronLeft /></button>
        <span className="tc"><b>{tx("Page {0}", page + 1)}</b> <span>/ {pages}</span></span>
        <button className="btn icon sm ghost" disabled={page >= pages - 1} onClick={() => go(page + 1)} title={tx("Next page (.)")}><ChevronRight /></button>
      </div>
      {pages > 1 && (
        <div className="tp-g" style={{ gap: 4, overflow: "auto", maxWidth: 360 }}>
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} className={`chip ${i === page ? "on" : ""}`} style={{ minWidth: 28 }} onClick={() => go(i)}>{i + 1}</button>
          ))}
        </div>
      )}
      <div className="tp-g">
        <button className="btn sm ghost" disabled={busy || pages >= 50} onClick={() => set({ add: true })} title={tx("A new page at the end, with a plain background")}><Plus /><span className="lbl">{tx("Page")}</span></button>
        <button className="btn sm ghost" disabled={busy || pages >= 50} onClick={() => set({ copy: page + 1 })} title={tx("Copy this page's layers onto a new last page")}><CopyPlus /><span className="lbl">{tx("Duplicate")}</span></button>
        <button className="btn icon sm ghost" disabled={busy || pages <= 1} onClick={() => { if (window.confirm(tx("Remove the last page ({0})? Its code and layers stay in the files; adding a page brings it back.", pages))) set({ count: pages - 1 }); }} title={tx("Remove the last page")}><Minus /></button>
      </div>
    </div>
  );
}

/** Export: PNG, JPG or WebP, every page or this one, drawn with every hand edit. */
export function ExportMenu({ design, page, pages, disabled, say, done }: { design: string; page: number; pages: number; disabled?: boolean; say: (s: string) => void; done?: () => void }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState(() => { try { return localStorage.getItem("linnea.export.format") || "png"; } catch { return "png"; } });
  const [which, setWhich] = useState<"all" | "this">("all");
  const [quality, setQuality] = useState(92);
  const [clear, setClear] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { localStorage.setItem("linnea.export.format", format); } catch { /* private window */ } }, [format]);
  const go = async () => {
    setBusy(true);
    try {
      const r = await tool("design_export", { design, format, ...(format !== "png" ? { quality } : {}), ...(which === "this" ? { page: page + 1 } : {}), ...(clear && format !== "jpg" ? { transparent: true } : {}) });
      setOpen(false);
      say(tx("{0} picture(s) exported", r.files?.length || 0));
      if (r.files?.[0]) tool("reveal", { path: r.files[0].file }).catch(() => {});
      done?.();
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  return (
    <div style={{ position: "relative" }}>
      <button className="btn primary" disabled={disabled || busy} onClick={() => setOpen(!open)}><Download />{busy ? tx("Exporting") : tx("Export")}</button>
      {open && (
        <div className="card" style={{ position: "absolute", right: 0, top: 40, width: 300, padding: 12, zIndex: 20, boxShadow: "0 12px 32px rgba(0,0,0,.35)", display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="field"><label>{tx("Format")}</label><div className="seg">{[["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]].map(([k, l]) => <button key={k} className={format === k ? "on" : ""} onClick={() => setFormat(k)}>{l}</button>)}</div></div>
          {pages > 1 && <div className="field"><label>{tx("Pages")}</label><div className="seg"><button className={which === "all" ? "on" : ""} onClick={() => setWhich("all")}>{tx("All {0}", pages)}</button><button className={which === "this" ? "on" : ""} onClick={() => setWhich("this")}>{tx("This page")}</button></div></div>}
          {format !== "png" && <div className="field"><label>{tx("Quality")} <span className="num">{quality}</span></label><input type="range" min={40} max={100} value={quality} onChange={(e) => setQuality(+e.target.value)} /></div>}
          {format !== "jpg" && <label className="rowx" style={{ fontSize: 12, gap: 8 }}><input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} />{tx("Keep see-through parts (when nothing fills the background)")}</label>}
          <p className="sec" style={{ fontSize: 12, margin: 0 }}>{tx("The pictures go to the design's exports folder, with the post's text next to them.")}</p>
          <button className="btn primary" disabled={busy} onClick={go}><Download />{tx("Export")}</button>
        </div>
      )}
    </div>
  );
}

const PLATFORMS: [string, number][] = [["Instagram", 2200], ["TikTok", 4000], ["YouTube", 5000], ["X", 280], ["Facebook", 63206], ["LinkedIn", 3000], ["Pinterest", 500], ["Threads", 500], ["Bluesky", 300]];

/** The post that goes with the picture: caption, hashtags, alt text, where it goes. */
export function PostPanel({ design, say }: { design: string; say: (s: string) => void }) {
  const [post, setPost] = useState<Json | null>(null);
  const [text, setText] = useState("");
  const timer = useRef<any>(0);
  // every change since the last save: a caption typed and then a hashtag within the wait both reach the file
  const pending = useRef<Json>({});
  const send = (d: string) => {
    const patch = pending.current;
    pending.current = {};
    clearTimeout(timer.current);
    timer.current = 0;
    if (!Object.keys(patch).length) return Promise.resolve();
    return tool("design_post", { design: d, ...patch }).then((r) => setText(r.text || "")).catch((e) => say(e.message));
  };
  useEffect(() => {
    tool("design_post", { design }).then((r) => { setPost(r.post || {}); setText(r.text || ""); }).catch((e) => say(e.message));
    return () => { send(design); }; // leaving (or another design) saves what is still waiting
  }, [design]);
  const change = (patch: Json) => {
    setPost((p: Json | null) => ({ ...(p || {}), ...patch }));
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(design), 400);
  };
  if (!post) return <div className="muted" style={{ fontSize: 12 }}>{tx("Loading")}</div>;
  const tags = Array.isArray(post.hashtags) ? post.hashtags.join(" ") : String(post.hashtags || "");
  const limit = PLATFORMS.find(([p]) => p === post.platform)?.[1];
  const n = [...text].length;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <h2>{tx("Post")}</h2>
      <div className="field"><label>{tx("Where")}</label>
        <select className="select" value={post.platform || ""} onChange={(e) => change({ platform: e.target.value })}>
          <option value="">—</option>
          {PLATFORMS.map(([p]) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      <div className="field"><label>{tx("Caption")}</label><textarea className="input" rows={7} style={{ font: "400 13px/19px var(--font)" }} value={post.caption || ""} onChange={(e) => change({ caption: e.target.value })} /></div>
      <div className="field"><label>{tx("Hashtags")}</label><input className="input" placeholder="design launch" value={tags} onChange={(e) => change({ hashtags: e.target.value.split(/[\s,]+/).map((x) => x.replace(/^#/, "")).filter(Boolean) })} /></div>
      <div className="field"><label>{tx("Alt text: what the picture shows")}</label><textarea className="input" rows={3} style={{ font: "400 12px/18px var(--font)" }} value={post.alt || ""} onChange={(e) => change({ alt: e.target.value })} /></div>
      <div className="rowx" style={{ fontSize: 12 }}>
        <span className={`num grow ${limit && n > limit ? "err" : "sec"}`}>{limit ? `${n} / ${limit}` : tx("{0} characters", n)}</span>
        <button className="btn sm" disabled={!text} onClick={() => navigator.clipboard.writeText(text).then(() => say(tx("Post text copied")))}><Copy />{tx("Copy text")}</button>
      </div>
      <p className="sec" style={{ fontSize: 12, lineHeight: "18px", margin: 0 }}>{tx("Claude can write it too: design_post sets the caption, hashtags and alt text.")}</p>
    </div>
  );
}

/** The design's earlier exports, newest first. */
export function ExportsPanel({ design, rev, say }: { design: string; rev: number; say: (s: string) => void }) {
  const [list, setList] = useState<Json[]>([]);
  const [folder, setFolder] = useState("");
  useEffect(() => { tool("design_exports", { design }).then((r) => { setList([...(r.exports || [])].reverse()); setFolder(r.folder); }).catch(() => {}); }, [design, rev]);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="rowx"><h2 className="grow" style={{ margin: 0 }}>{tx("Exports")}</h2>{folder && <button className="btn icon sm ghost" title={tx("Show in folder")} onClick={() => tool("reveal", { path: folder }).catch((e) => say(e.message))}><FolderOpen /></button>}</div>
      {!list.length && <p className="sec" style={{ fontSize: 12 }}>{tx("Nothing exported yet. Press Export when the picture is ready.")}</p>}
      {list.slice(0, 12).map((x) => (
        <div key={x.ts} className="stack" style={{ gap: 6 }}>
          <span className="sec num" style={{ fontSize: 11 }}>{new Date(x.ts).toLocaleString()} · {String(x.format).toUpperCase()} · {x.width}×{x.height}</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {(x.files || []).map((f: Json) => (
              <button key={f.file} className="card" title={f.file} style={{ padding: 0, overflow: "hidden", aspectRatio: `${x.width}/${x.height}`, cursor: "pointer", border: "1px solid var(--line)" }} onClick={() => tool("reveal", { path: f.file }).catch((e) => say(e.message))}>
                <img src={fileUrl(f.file, x.ts)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
