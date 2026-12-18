// Films written as code: live preview from the page itself, notes drawn on frames, the check tour, manual renders.
import { OutputsLight } from "./light-exports";
import { HEIGHT_Q, saveModeQ, loadModeQ, flagDrawing, ModeFrames, FramesScene, SelectorFrames, useFrames } from "./scene-thumbs";
import { markerBefore, MARKER_COLOR_NAMES, newMarker, PanelMarkers } from "./markers";
import { lang, tx, DEC } from "./i18n";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Redo2, SendHorizontal } from "lucide-react";
import { ArrowLeftToLine, ArrowRightToLine, FlipHorizontal2, LayoutTemplate, ListTree, Mic, PanelsRightBottom, PictureInPicture2, RotateCw, SkipBack, SkipForward, SquareDashed } from "lucide-react";
import { Outlines } from "./outlines";
import { BarLoose, useDock } from "./dock";
import { TreeFilm } from "./film-tree";
import { RecordNarration } from "./narrate";
import { VoiceOver } from "./voiceover";
import { isTemplate, HomeScreen, swapTemplate } from "./home";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Circle, Copy, FolderOpen, Image as ImageIcon, MousePointer2, Pause, Pen, Play, Plus, RefreshCw, Repeat, Square, Trash2, Undo2, X } from "lucide-react";
import { Activity, dur, fetchJson, fileUrl, filmUrl, Json, runJob, tc, tool, useLoad } from "./api";
import { FILM_SANDBOX, FilmPage, installFilmFonts, linkFrame, shotCanvas } from "./page";
import { SoundPanel } from "./Studio";
import { evalItem, LayerOverlay, useLayerKeys, useLayers } from "./Layers";
import { Scopes } from "./Scopes";
import { AddPanel, Command, LayerStack, Menu, MenuButton, MenuItem, Palette, PuppetGrid } from "./LayerPanels";
import { SceneGrid } from "./Scenes";
import { LayerInspector, MultiInspector } from "./Inspector";
import { onBeats, snapToBeats } from "./LayerOps";
import { baseOf, clipEls, clipKind, copyEls, copySounds, pasteEls, pasteSounds, removeClone } from "./Clip";
import { copyItems, copyStyle, duplicate, group, hasClip, hideThenDeleteEls, hideThenRemove, keyTimes, layerName, moveKeyTime, pasteItems, pasteStyle, r2 as rr2, remove, reorder, replace, split, trim, ungroup, withInside } from "./LayerOps";
import { DROP } from "./Layers";
import { Command as CmdIcon, Grid3x3, Magnet, Scissors, ZoomIn, ZoomOut, MousePointerClick } from "lucide-react";
import { Eye, EyeOff, Bot, ChevronDown, ChevronUp, History, Languages as LanguagesIcon, Layers as LayersIcon, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, SlidersHorizontal, StickyNote, Volume2 } from "lucide-react";
import { createPortal } from "react-dom";
import { actionsOfGroups, closedDefault, lanesOfElements } from "./timeline-lanes";
import { LAYOUTS, BarStatus, hintOf, Tools, saveLayout, saveVariants, loadLayout, loadVariants, VARIANTS, type Layout, type Tool } from "./tools";
import { newItem } from "./Layers";
import { Meter } from "./loudness-meter";
import { nameOfStep, PanelHistory } from "./history";
import { Sample, Library } from "./library-panel";
import { hugItems } from "./auto-label";
import { applyZoomUI, enableHelp } from "./help-panel";
import { Verify } from "./scopes-panel";
import { TextSpoken } from "./speech";
import { Steps } from "./first-steps";
import { VoiceReady } from "./voice-clean";
import { ReportSound } from "./sound-report";
import { GraduationCap } from "lucide-react";
import { MessageSquareText as IcSpoken } from "lucide-react";
import { Activity as IcVerify } from "lucide-react";
import { fitToBeats, eraseClosing, withSpeed, fromHereOn, durOf, pushAfter, loadPush, putPush } from "./sound-edit";
import { BookMarked, Bookmark } from "lucide-react";
import { FilmSummary } from "./film-panel";
import { PHASES, loadPhase, savePhase, type Phase } from "./workspaces";
import { applyCommand, commandBetween, comboDe, EditorShortcuts, isFactory, FACTORY, saveAreaCurrent, saveAreas, saveShortcuts, saveCommands, loadAreaCurrent, loadAreas, loadShortcuts, loadCommands, changedOfFactory, nameArea, allAreas, usePanelActive, type Area } from "./workspaces";
import { ListOrdered } from "lucide-react";
import { Gauge, PanelBottom, AudioLines } from "lucide-react";
import { EditorMotion } from "./motion-editor";
import { SkinOnion, saveGuideLines, loadGuideLines, Rulers } from "./frame-handles";
import type { GuideLines } from "./frame-handles";
import { Ruler, Blend, ImageDown, AudioWaveform } from "lucide-react";
import { Lane, LANE_H, laneH, laneRows, TrackLane } from "./Tracks";
import { lowerUnderVoices, gainEqual, Mixer, redoDucking, SoundEssential, SoundInBar, kindOf, KINDS, useListenDragging, volEm } from "./sound-lanes";
const volEmClip = (c: Json, t: number) => Math.round(volEm(c.vol, t) * 10) / 10;
import { PuppetFields, puppetFromImage } from "./Puppets";
import { Box, ElementOverlay, ElementPanel, Reg, scanRegistry, useElements } from "./Elements";
import { arrange, CardActions, deleteItem, ListTools, renameItem, useStars } from "./Manage";
import { Pencil } from "lucide-react";
import { Keyboard, LayoutGrid, Video as VideoIcon, Music as MusicIcon, Captions as CaptionsIcon } from "lucide-react";
import { LangsPanel, ViewLang } from "./Langs";
import { Shortcuts, Storyboard } from "./Storyboard";
import { ExportMenu, ExportsPanel, PageBar, PostPanel } from "./Designs";
import { STILL } from "./Layers";
import { LookPicker } from "./look-picker";
import { Share2, Images } from "lucide-react";
import { Maximize2, Minimize2 } from "lucide-react";

/** The elements found in each film's code (film id @ revision), so opening Layers again needs no new scan. */
const REGISTRY = new Map<string, Reg[]>();
/** What each film's code paints outside its elements (film id @ revision), found with the same scan. */
const LOOSE = new Map<string, Json[]>();

const STATUS: Record<string, string> = { open: tx("Open"), claude: "Claude'da", fixed: tx("Fixed"), still: tx("Still there"), done: tx("Done"), wontfix: tx("Won't fix") };
const formats: [string, number, number][] = [["9:16", 1080, 1920], ["16:9", 1920, 1080], ["1:1", 1080, 1080], ["4:5", 1080, 1350]];

export function Films({ act, open, say }: { act: Activity; open: (id: string) => void; say: (s: string) => void }) {
  const films = useLoad(() => tool("hub_films"), [act.seen]);
  const [title, setTitle] = useState("");
  const [fmt, setFmt] = useState(0);
  const [len, setLen] = useState(15);
  const [fps, setFps] = useState(30);
  const [look, setLook] = useState("");
  const [busy, setBusy] = useState(false);
  const lenOk = len >= 0.5 && len <= 3 * 3600;
  const make = async (args: Json) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await tool("hub_new_film", args);
      open(r.film);
    } catch (e: any) {
      say(e.message);
    }
    setBusy(false);
  };
  const create = () => title.trim() && lenOk && make({ title: title.trim(), width: formats[fmt][1], height: formats[fmt][2], dur: len, fps, ...(look ? { look } : {}) });
  // designs live on their own page
  const all: Json[] = (films.data?.films || []).filter((f: Json) => f.kind !== "design");
  const stars = useStars("films");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("recent");
  const list = arrange(all, q, sort, stars.has, (f) => f.rev || 0);
  const duplicate = async (f: Json) => { try { const r = await tool("film_duplicate", { film: f.id }); say(tx("\"{0}\" created", r.title)); films.reload(); } catch (e: any) { say(e.message); } };
  return (
    <div className="page">
      <div className="wrap">
        <div className="page-head">
          <h1>{tx("Films")}</h1>
          <span className="grow" />
        </div>
        <div className="card" style={{ padding: 16, marginBottom: 24, display: "grid", gridTemplateColumns: "1fr auto auto auto auto auto", gap: 12, alignItems: "end" }}>
          <div className="field"><label>{tx("New film")}</label><input className="input" placeholder={tx("Title")} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} /></div>
          <div className="field"><label>{tx("Format")}</label><div className="seg">{formats.map((f, i) => <button key={f[0]} className={fmt === i ? "on" : ""} onClick={() => setFmt(i)}>{f[0]}</button>)}</div></div>
          <div className="field"><label>{tx("Length, s")}</label><input className={`input num ${lenOk ? "" : "err"}`} style={{ width: 80 }} type="number" min={1} max={10800} step={1} value={len} onChange={(e) => setLen(+e.target.value)} title={lenOk ? undefined : tx("0.5 s to 3 hours")} /></div>
          <div className="field"><label>{tx("Frames/s")}</label><select className="select" style={{ width: 80 }} value={fps} onChange={(e) => setFps(+e.target.value)}>{[24, 25, 30, 50, 60].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
          <div className="field"><label>{tx("Look")}</label><LookPicker value={look} onChange={setLook} /></div>
          <button className="btn primary" disabled={!title.trim() || !lenOk || busy} onClick={create}><Plus />{busy ? tx("Creating") : tx("Create")}</button>
        </div>
        <p className="sec" style={{ marginBottom: 16, maxWidth: 760 }}>{tx("Films are written as code: Claude draws every second in")} <span className="num">film.js</span> {tx("and Linnea plays it live without rendering. You leave notes on frames, Claude fixes them and the preview reloads by itself. You render when you are ready.")}</p>
        {!all.length && !!films.data && <div className="empty">{tx("No films yet. Ask Claude to \"make a film in Linnea\", or open a blank template here. Folder:")} <span className="num">{films.data?.folder}</span></div>}
        <HomeScreen films={all} open={open} say={say} reload={films.reload} />
        {all.length > 0 && <div className="rowx" style={{ marginBottom: 16 }}><ListTools q={q} setQ={setQ} sort={sort} setSort={setSort} placeholder={tx("Search films")} /></div>}
        {all.length > 0 && !list.length && <div className="empty">{tx("Nothing matches")}</div>}
        <div className="proj-grid">
          {list.map((f) => (
            <button key={f.id} className="card proj" onClick={() => open(f.id)}>
              <CardActions starred={stars.has(f.id)} onStar={() => stars.toggle(f.id)} actions={[
                { icon: Pencil, label: tx("Rename"), run: () => renameItem("film", f.id, f.title, {}, say, films.reload) },
                { icon: Copy, label: tx("Duplicate"), run: () => duplicate(f) },
                { icon: LayoutTemplate, label: isTemplate(f.id) ? tx("Stop being a template") : tx("Use as a template"), run: () => swapTemplate(f.id) },
                { icon: FolderOpen, label: tx("Show in folder"), run: () => { tool("reveal", { path: f.dir }).catch((e) => say(e.message)); } },
                { icon: Trash2, label: tx("Delete"), danger: true, run: () => deleteItem("film", f.id, f.title, {}, say, films.reload) },
              ]} />
              <div className="thumb" style={{ aspectRatio: "16/10" }}>
                {f.cover && <img src={fileUrl(f.cover, f.rev)} alt="" style={{ objectFit: "contain", background: "#000" }} />}
                <span className="tc">{dur(f.dur)}</span>
              </div>
              <div className="meta">
                <b>{f.title}</b>
                <span>{[`${f.width}×${f.height}`, f.open_notes ? tx("{0} open notes", f.open_notes) : "", f.fixed_notes ? tx("{0} fixed", f.fixed_notes) : "", f.versions ? `v${f.versions}` : tx("Not rendered")].filter(Boolean).join(" · ")}</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

type Stroke = { kind: "pen" | "ring" | "box"; pts: [number, number][]; color: string };

export function FilmReview({ id, act, say: say0, back }: { id: string; act: Activity; say: (s: string) => void; back: () => void }) {
  // everything said also goes to the status bar, with "Ctrl+Z undoes" when there is something to undo
  const [wsMsg, setFmMsg] = useState<{ s: string; at: number }>({ s: "", at: 0 });
  const say = (s: string) => { say0(s); setFmMsg({ s, at: Date.now() }); };
  useEffect(() => { if (!wsMsg.s) return; const h = setTimeout(() => setFmMsg({ s: "", at: 0 }), 9000); return () => clearTimeout(h); }, [wsMsg.at]);
  const [info, setInfo] = useState<Json | null>(null);
  const [notes, setNotes] = useState<Json[]>([]);
  const [versions, setVersions] = useState<Json[]>([]);
  // which 2-second pieces are already recorded, and whether the film changed after them
  const [chunks, setChunks] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  // hear the sound while the playhead is dragged
  const [listenOn, setListenOn] = useState(() => localStorage.getItem("ws.listen") !== "0");
  const [ready, setReady] = useState(false);
  const [pageErr, setPageErr] = useState("");
  const [scenes, setScenes] = useState<Json[]>([]);
  const scenesRef = useRef<Json[]>([]);
  // markers: the person's own places on the timeline (M), kept in tweaks.json for the agent to read too
  const [markers, setMarkersS] = useState<Json[]>([]);
  const markersRef = useRef<Json[]>([]);
  markersRef.current = markers;
  // the beat of the film's music (hub_beats): ticks on the ruler, snap points, layers cut on the beat
  const [beats, setBeats] = useState<{ bpm: number; times: number[] } | null>(null);
  useEffect(() => { tool("hub_2d", { film: id }).then((r) => { setMarkersS(r.markers || []); setBeats(r.beats?.times?.length ? r.beats : null); }).catch(() => {}); }, [id]);
  const findBeats = async () => {
    setBusy({ label: tx("Listening for the beat"), p: 0.3 });
    try { const r = await tool("hub_beats", { film: id }); setBeats(r.beats); say(tx("{0} beats at {1} BPM", r.count, r.beats.bpm)); } catch (e: any) { say(e.message); }
    setBusy(null);
  };
  const setMarkers = (m: Json[]) => { const s2 = [...m].sort((a, b) => a.t - b.t); setMarkersS(s2); tool("hub_2d", { film: id, markers: s2 }).catch(() => {}); };
  const [rev, setRev] = useState(0);
  const [exportRev, setExportRev] = useState(0);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [mode, setMode] = useState<"live" | "note" | "check">("live");
  const [watch, setWatch] = useState<Json | null>(null);
  const [busy, setBusy] = useState<{ label: string; p: number } | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  // the link to the page in the preview, made again at each load (the page has its own origin: see page.ts)
  const page = useRef<FilmPage | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const tRef = useRef(0);

  const load = useCallback(async () => {
    try {
      const p = await tool("hub_project", { film: id });
      setInfo(p);
      setVersions(p.versions || []);
      tool("hub_versions", { film: id }).then((r) => setChunks(r.chunks || [])).catch(() => {});
      const n = await tool("hub_notes", { film: id, status: "all" });
      setNotes(n.notes);
      tool("hub_sound", { film: id }).then((r) => { setClips(r.clips || []); setSoundCfg(r.sound || {}); }).catch(() => {});
      setErr("");
    } catch (e: any) {
      setErr(e.message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  // the recorded pieces turn amber as soon as the film changes (an edit here saves tweaks.json): look again now and then
  useEffect(() => {
    const k = setInterval(() => { if (!document.hidden) tool("hub_versions", { film: id }).then((r) => setChunks(r.chunks || [])).catch(() => {}); }, 8000);
    return () => clearInterval(k);
  }, [id]);
  // The preview reloads when the film's code changes (an agent saving film.js, or you).
  useEffect(() => {
    let stop = false;
    let last = 0;
    const tick = async () => {
      try {
        const r = await (await fetch(`/api/film-rev?id=${encodeURIComponent(id)}`)).json();
        if (!stop && r.rev && last && r.rev !== last) {
          setRev(r.rev);
          load();
        }
        last = r.rev || last;
      } catch {}
      if (!stop) setTimeout(tick, 900);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [id, load]);
  const lastEv = useRef(Date.now());
  // what an agent (Claude) changed becomes a step of the history, so Ctrl+Z undoes it, and the status bar says what it was
  const pendClaude = useRef<{ s: Json; at: number } | null>(null);
  useEffect(() => {
    const ev = act.events.filter((e) => e.project === id && e.ts > lastEv.current);
    if (ev.length) {
      lastEv.current = ev[ev.length - 1].ts;
      load();
      // an agent moved, copied or retimed something (hub_edit, hub_2d): the frame and the lists follow
      if (ev.some((e) => e.origin !== "app" && ["hub_edit", "hub_2d", "hub_captions", "hub_beats"].includes(e.tool))) { pendClaude.current = { s: { edits: snap.current.edits, items: snap.current.items }, at: Date.now() }; L.reload(); E.reload(); tool("hub_2d", { film: id }).then((r) => { setMarkersS(r.markers || []); setBeats(r.beats?.times?.length ? r.beats : null); }).catch(() => {}); }
    }
  }, [act.events, id, load]);

  const W = info?.width || 1920, H = info?.height || 1080, FPS = info?.fps || 30, DUR = info?.dur || 10;
  // a design: one still picture per page, page i shown at i + 0.5
  const still = info?.kind === "design";
  const PAGES = still ? Math.max(1, Math.round(DUR)) : 0;
  useEffect(() => { STILL.on = still; return () => { STILL.on = false; }; }, [still]);
  scenesRef.current = scenes.length ? scenes : info?.scenes || [];
  // the camera layer is seen through while playing and in the camera view (C); otherwise it steps aside, so what
  // the person drags on the frame sits where they see it
  const camOff = useRef(true);
  const draw = useCallback((x: number) => {
    const p = page.current;
    if (!p) return;
    const t0 = performance.now();
    p.render(x, { cam: camOff.current }).then(() => flagDrawing(performance.now() - t0, false), (e: any) => { if (page.current === p && e?.message !== "the page is gone") setPageErr(String(e?.message || e)); });
  }, []);
  const [side, setSide] = useState<"props" | "sound" | "langs" | "ai" | "versions" | "post" | "exports">("props");
  const showSide = (k: "props" | "sound" | "langs" | "ai" | "versions" | "post" | "exports") => { setSide(k); setPane((p) => (p.r ? p : { ...p, r: true })); };
  const [left, setLeft] = useState<"layers" | "add" | "notes" | "bib" | "marc" | "spoken" | "tree">(() => { try { return (localStorage.getItem("linnea.left") as any) || "layers"; } catch { return "layers"; } });
  useEffect(() => { try { localStorage.setItem("linnea.left", left); } catch { /* private window */ } }, [left]);
  // the side panels and the timeline open and close; a closed side panel leaves a strip of its tabs' icons
  const [pane, setPane] = useState<{ l: boolean; r: boolean; tl: boolean }>(() => { try { return { l: true, r: true, tl: true, ...JSON.parse(localStorage.getItem("linnea.panes") || "{}") }; } catch { return { l: true, r: true, tl: true }; } });
  // the panels closed by the expanded view are not kept as the user's choice (else the film opens again with them closed)
  const expandedRef = useRef(false);
  useEffect(() => { if (expandedRef.current) return; try { localStorage.setItem("linnea.panes", JSON.stringify(pane)); } catch { /* private window */ } }, [pane]);
  const flip = (k: "l" | "r" | "tl") => setPane((p) => ({ ...p, [k]: !p[k] }));
  const showLeft = (k: "layers" | "add" | "notes" | "bib" | "marc" | "spoken" | "tree") => { setLeft(k); setPane((p) => (p.l ? p : { ...p, l: true })); };
  // expanded view: the picture takes the whole window (no app rail, no side panels, timeline folded); the same button brings it all back
  const [expanded, setExpanded] = useState(false);
  const panesBefore = useRef<{ l: boolean; r: boolean; tl: boolean } | null>(null);
  const flipExpanded = () => setExpanded((f) => {
    expandedRef.current = !f;
    if (!f) { panesBefore.current = pane; setPane({ l: false, r: false, tl: false }); } else if (panesBefore.current) setPane(panesBefore.current);
    setZoom(0); return !f;
  });
  useEffect(() => { document.body.classList.toggle("ws-expanded", expanded); return () => document.body.classList.remove("ws-expanded"); }, [expanded]);
  const [multi, setMulti] = useState<string[]>([]);
  const [zoom, setZoom] = useState(0);
  const [viewScale, setViewScale] = useState(0.3);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; kind?: "el" | "sound" } | null>(null);
  const [palette, setPalette] = useState(false);
  // tools (Selection, Razor, Hand, Zoom, Type, Rectangle, Note) and the workspaces (Vertical for 9:16 films)
  const [currentTool, setCurrentTool] = useState<Tool>("selection");
  const [toolVar, setToolVar0] = useState(loadVariants);
  const setToolVar = (v: Record<string, string>) => { setToolVar0(v); saveVariants(v); };
  const [layout, setLayout0] = useState<Layout>(loadLayout);
  const setLayout = (a: Layout) => { saveLayout(a); setLayout0(a); };
  const [winH, setWinH] = useState(() => window.innerHeight);
  useEffect(() => { const r = () => setWinH(window.innerHeight); window.addEventListener("resize", r); return () => window.removeEventListener("resize", r); }, []);
  const toolAct = useRef<(f: Tool) => void>(() => {});
  // the sound meter beside the timeline (always there in Vertical; a button turns it on in Linnea)
  const [compact, setCompact0] = useState(() => { try { return localStorage.getItem("ws.compact") !== "0"; } catch { return true; } });
  const setCompact = (v: boolean) => { setCompact0(v); try { localStorage.setItem("ws.compact", v ? "1" : "0"); } catch {} };
  useEffect(() => { document.body.classList.toggle("ws-compact", compact); return () => document.body.classList.remove("ws-compact"); }, [compact]);
  // rulers and guides, onion skin
  const [rulersOn, setRulersOn0] = useState(() => { try { return localStorage.getItem("ws.rulers") === "1"; } catch { return false; } });
  const setRulersOn = (v: boolean) => { setRulersOn0(v); try { localStorage.setItem("ws.rulers", v ? "1" : "0"); } catch { /* private window */ } };
  const [onionOn, setOnionOn] = useState(false);
  // look at the picture turned or mirrored (editing rests meanwhile), or only the outlines
  const [turn, setTurn] = useState(0);
  const [mirror, setMirror] = useState(false);
  const [outlines, setOutlines] = useState(false);
  const tilted = turn !== 0 || mirror;
  // compare with the last render and the scopes (scopes-panel.tsx)
  const [checkOn, setCheckOn] = useState(false);
  // first steps (first-steps.tsx)
  const [stepsOn, setStepsOn] = useState(false);
  // the preview at 1/1, 1/2 or 1/4 of the pixels (kept on this computer, ws.preview)
  const [res, setRes] = useState<number>(() => { try { return +(localStorage.getItem("ws.preview") || 1) || 1; } catch { return 1; } });
  const resRef = useRef(res);
  // with no size picked on this computer, the preview starts at the size of the mode (Settings > Modes)
  useEffect(() => {
    let picked = true;
    try { picked = localStorage.getItem("ws.preview") !== null; } catch { /* private window */ }
    if (picked) return;
    tool("mode").then((m) => {
      const v = +m?.settings?.preview || 1;
      if (v === resRef.current) return;
      setRes(v); resRef.current = v;
      page.current?.res(v).then(() => draw(tRef.current), () => {});
    }, () => {});
  }, []);
  const [guideLines, setGuideLines0] = useState<GuideLines>(() => loadGuideLines(id));
  const setGuideLines = (g: GuideLines) => { setGuideLines0(g); saveGuideLines(id, g); };
  // the tab under the frame, the timeline or the motion editor
  const [tabTl, setTabTl0] = useState<"tl" | "mov">(() => { try { return localStorage.getItem("ws.abatl") === "mov" ? "mov" : "tl"; } catch { return "tl"; } });
  const setTabTl = (v: "tl" | "mov") => { setTabTl0(v); try { localStorage.setItem("ws.abatl", v); } catch { /* private window */ } };
  // panels that float or stack (not in the Vertical arrangement nor the expanded view)
  const dock = useDock();
  const edL = useRef<HTMLDivElement>(null), edR = useRef<HTMLDivElement>(null);
  const [narrate, setNarrate] = useState(false);   // recording the narration
  const [voiceOver, setVoiceOver] = useState(false);   // a voice-over from a script
  const [meterOn, setMeterOn0] = useState(() => { try { return localStorage.getItem("ws.meter") === "1"; } catch { return false; } });
  const setMeterOn = (v: boolean) => { try { localStorage.setItem("ws.meter", v ? "1" : "0"); } catch { /* private window */ } setMeterOn0(v); };
  const [guides, setGuides] = useState<"" | "safe" | "thirds">(() => { try { return (localStorage.getItem("linnea.guides") as any) || ""; } catch { return ""; } });
  useEffect(() => { try { localStorage.setItem("linnea.guides", guides); } catch { /* private window */ } }, [guides]);
  const [snapOn, setSnapOn] = useState(() => { try { return localStorage.getItem("linnea.snap") !== "0"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("linnea.snap", snapOn ? "1" : "0"); } catch { /* private window */ } }, [snapOn]);
  // the language shown on the frame (null: the film's own texts), and the extra views
  const [viewLang, setViewLang] = useState<ViewLang>(null);
  // pictures of the film in the Scenes row of the timeline
  const [modeQ, setModeQ0] = useState<ModeFrames>(loadModeQ);
  const setModeQ = (m: ModeFrames) => { setModeQ0(m); saveModeQ(m); };
  const frames = useFrames({ url: info?.url, rev, lang: viewLang?.code || "", W, H, dur: DUR, enabled: !!modeQ && pane.tl });
  const [scopes, setScopes] = useState(() => { try { return localStorage.getItem("linnea.scopes") === "1"; } catch { return false; } });
  useEffect(() => { try { localStorage.setItem("linnea.scopes", scopes ? "1" : "0"); } catch { /* private window */ } }, [scopes]);
  // the thumbnails strip floats over the frame now (the Scenes row already has the pictures), so it
  // always starts closed and is not remembered between openings; B or the "⋯" menu opens it, its X closes it
  const [board, setBoard] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  useEffect(() => { try { localStorage.removeItem("linnea.board"); } catch { /* private window */ } }, []);
  // the app's rail has a slot for this film's panels (App.tsx); found after the first paint
  const [railEl, setRailEl] = useState<HTMLElement | null>(null);
  useEffect(() => { setRailEl(document.getElementById("ws-rail-film")); }, []);
  const [audioV, setAudioV] = useState(0);
  const [selTrack, setSelTrack] = useState("");
  // F1 help and the interface zoom (help-panel.tsx)
  useEffect(() => { applyZoomUI(); return enableHelp((s) => say(s)); }, []);
  const [boxes, setBoxes] = useState<Box[]>([]);
  // puppets as the page knows them (KE_PUPPET), by name; `asked` holds the names already asked for
  const [puppets, setPuppets] = useState<Record<string, Json | null>>({});
  const asked = useRef(new Set<string>());
  const [reg, setReg] = useState<Reg[]>([]);
  const [selEl, setSelEl] = useState("");
  // the boxes of the frame drawn last (the page answers once the draw in progress is done)
  const refreshBoxes = () => { const p = page.current; p?.boxes().then((b) => { if (page.current === p) setBoxes(b); }, () => { /* loading */ }); };
  // undo / redo over both the element edits and the layers
  const hist = useRef<{ past: Json[]; future: Json[] }>({ past: [], future: [] });
  const snap = useRef<{ edits: Json; items: Json[]; ok?: boolean }>({ edits: {}, items: [] });
  const [, setHistV] = useState(0);
  const remember = (s: Json) => {
    hist.current.past.push(s);
    if (hist.current.past.length > 200) hist.current.past.shift();
    hist.current.future = [];
    setHistV((v) => v + 1);
  };
  const E = useElements("hub_2d", { film: id }, () => page.current, () => { draw(tRef.current); refreshBoxes(); }, () => draw(tRef.current),
    (prev) => remember({ edits: prev, items: snap.current.items }));
  const [clips, setClips] = useState<Json[]>([]);
  const [push, setPush] = useState(loadPush);
  const [sel2d, setSel2d] = useState("");
  const [pathFor, setPathFor] = useState("");
  const L = useLayers("hub_2d", { film: id }, (items) => {
    page.current?.items(items).then((has) => { if (has) draw(tRef.current); }, () => {});
  }, (prev) => remember({ edits: snap.current.edits, items: prev }));
  snap.current = { edits: E.edits, items: L.items, ok: E.loaded && L.loaded };
  // labels whose box follows the text, measured in the film's own page (its fonts)
  useEffect(() => {
    const p = page.current; if (!p || !ready || !L.loaded || !L.items.some((x: Json) => x.hug)) return;
    let live = true;
    p.fonts().then(installFilmFonts).then(() => { if (!live || page.current !== p) return; const n = hugItems(document, L.items); if (n) L.update(n, true); });
    return () => { live = false; };
  }, [L.items, L.loaded, ready]);
  // a look before applying (Library hover): the change is drawn, playing around its seconds, and nothing is saved
  const amRaf = useRef(0), amTime = useRef(0), playingRef = useRef(false);
  playingRef.current = playing;
  const sample = (q: Sample | null) => {
    const p = page.current; cancelAnimationFrame(amRaf.current); const time = ++amTime.current;
    if (!p) return;
    if (!q) {
      p.edits(snap.current.edits).catch(() => { /* reloading */ });
      p.items(snap.current.items).then(() => { if (time === amTime.current && !playingRef.current) draw(tRef.current); }, () => {});
      return;
    }
    if (playingRef.current) return;
    if (q.e) p.edits(q.e).catch(() => { /* reloading */ });
    Promise.resolve(q.l ? p.items(q.l) : 0).then(() => {
      if (time !== amTime.current) return;
      if (q.b - q.a < 0.05) { draw(q.a); return; }
      const a = Math.max(0, q.a - 0.25), b = q.b + 0.45, start = performance.now();
      const step = () => { if (time !== amTime.current) return; draw(a + (((performance.now() - start) / 1000) % (b - a))); amRaf.current = requestAnimationFrame(step); };
      step();
    }, () => {});
  };
  const kb = useRef<{ selEl: string; E: typeof E }>({ selEl: "", E });
  const vsRef = useRef(0.3);
  vsRef.current = viewScale;
  kb.current = { selEl, E };
  // one way to choose layers everywhere: the frame, the stack, the timeline
  const select = (ids: string[], primary?: string) => {
    setMulti(ids);
    setSel2d(primary ?? ids[ids.length - 1] ?? "");
    if (ids.length) setSelEl("");
    setPathFor("");
    if (ids.length) setSide("props");
  };
  const travel = (from: Json[], to: Json[]) => {
    const s = from.pop();
    if (!s) return;
    to.push({ edits: E.edits, items: L.items });
    if (JSON.stringify(s.edits) !== JSON.stringify(E.edits)) E.update(s.edits, true);
    if (JSON.stringify(s.items) !== JSON.stringify(L.items)) L.update(s.items, true);
    setHistV((v) => v + 1);
  };
  const undo = () => travel(hist.current.past, hist.current.future);
  // the steps as one list (oldest first, then now, then what can be redone); going to step k jumps there at once
  const [histOn, setHistOn] = useState(false);
  const snapshots = () => [...hist.current.past, { edits: E.edits, items: L.items }, ...hist.current.future.slice().reverse()];
  const irTo = (k: number) => {
    const all = snapshots(), s = all[k];
    if (!s || k === hist.current.past.length) return;
    hist.current.past = all.slice(0, k);
    hist.current.future = all.slice(k + 1).reverse();
    if (JSON.stringify(s.edits) !== JSON.stringify(E.edits)) E.update(s.edits, true);
    if (JSON.stringify(s.items) !== JSON.stringify(L.items)) L.update(s.items, true);
    setHistV((v) => v + 1);
  };
  const redo = () => travel(hist.current.future, hist.current.past);
  const undoRef = useRef({ undo, redo });
  undoRef.current = { undo, redo };
  useEffect(() => {
    const p = page.current;
    if (!ready || !p?.info?.lang) return;
    p.lang(viewLang?.code || "", viewLang?.texts).catch(() => {});
    draw(tRef.current);
    refreshBoxes();
  }, [viewLang, ready]);
  // element editing: boxes of the frame on screen, and once per page load the list of all elements
  const [camView, setCamView] = useState(false);
  const hasCam = L.items.some((x) => x.kind === "camera");
  const editOn = mode === "live" && !playing && !watch && !(camView && hasCam);
  camOff.current = !(playing || (camView && hasCam));
  useEffect(() => { draw(tRef.current); }, [camView, playing, hasCam]);
  useEffect(() => {
    if (editOn) refreshBoxes();
  }, [t, editOn, ready]);
  useLayerKeys({ L, t, sel: sel2d, setSel: setSel2d, multi, setMulti, active: editOn && !palette && !menu && mode === "live", say });
  // The list of all elements comes from drawing the whole film once. That runs on a hidden copy of the page,
  // so the preview on screen never jumps through the film, and it is kept for the film's current code.
  const [scanning, setScanning] = useState(false);
  // what the film paints outside every element, at nine seconds (from the same hidden page as the scan)
  const [loose, setLoose] = useState<{ t: number; loose: number[][]; share: number }[]>([]);
  const scanFrame = useRef<HTMLIFrameElement>(null);
  const scanPage = useRef<FilmPage | null>(null);
  const scanKey = `${id}@${rev}`;
  useEffect(() => {
    if ((left !== "layers" && side !== "langs" && side !== "props") || !ready || !info) return;
    if (!page.current?.info?.ke) return;
    const known = REGISTRY.get(scanKey);
    if (known) { setReg(known); setLoose(LOOSE.get(scanKey) || []); }
    else setScanning(true);
  }, [side, left, ready, rev]);
  const onScanLoad = () => {
    const p = (scanPage.current = linkFrame(scanFrame.current, scanPage.current));
    if (!p) return;
    const key = scanKey;
    const alive = () => scanPage.current === p && key === scanKeyRef.current;
    p.ready().then((i) => {
      if (!alive()) return;
      if (!i.ready) { setScanning(false); return; }
      p.edits(snap.current.edits).catch(() => { /* an older page */ });
      scanRegistry(p, info?.dur || 10, 0.5, (r) => alive() && setReg((prev) => (r.length >= prev.length ? r : prev)), alive).then((r) => {
        if (!alive()) return;
        REGISTRY.set(key, r);
        if (REGISTRY.size > 20) REGISTRY.delete(REGISTRY.keys().next().value!);
        setReg(r);
        const d = info?.dur || 10;
        const times = Array.from({ length: 9 }, (_, k) => Math.round(((d * (k + 0.5)) / 9) * 100) / 100);
        (i.audit ? p.audit(times) : Promise.resolve(null)).catch(() => null).then((a: Json) => {
          const found = ((a?.frames || []) as Json[]).filter((f) => f.loose?.length);
          LOOSE.set(key, found);
          if (alive()) setLoose(found);
          setScanning(false);
        });
      });
    });
  };
  // the hidden copy is gone once the scan ends; so is its link (and the preview's, when the film closes)
  useEffect(() => { if (!scanning) { scanPage.current?.close(); scanPage.current = null; } }, [scanning]);
  useEffect(() => () => { page.current?.close(); scanPage.current?.close(); }, []);
  const scanKeyRef = useRef(scanKey);
  scanKeyRef.current = scanKey;
  const seek = useCallback((x: number) => {
    x = Math.max(0, Math.min(DUR, Math.round(x * FPS) / FPS));
    tRef.current = x;
    setT(x);
    if (audio.current) audio.current.currentTime = x;
    draw(x);
  }, [DUR, FPS, draw]);
  // a design shows the middle of its page, where nothing is on its way in or out
  useEffect(() => { if (still && ready) seek(Math.min(PAGES - 1, Math.floor(tRef.current)) + 0.5); }, [still, ready, PAGES]);
  const onLoad = () => {
    setReady(false);
    setPageErr("");
    const p = (page.current = linkFrame(frame.current, page.current));
    asked.current.clear();
    setPuppets({});
    if (!p) return;
    p.onError = (e) => setPageErr(`${e.message} (${String(e.file || "").split("/").pop()}:${e.line})`);
    p.ready().then((i) => {
      if (page.current !== p) return;
      if (!i.ready) {
        setPageErr(!i.answered ? tx("The film page does not answer") : i.renderOut ? tx("window.READY never became true") : tx("window.renderOut is not defined"));
        return;
      }
      setReady(true);
      // the page read tweaks.json when it loaded; a layer or edit made in the last moment may not be saved
      // yet, so the app's own state (once it has loaded) goes in again
      if (snap.current.ok) {
        if (i.ke) p.edits(snap.current.edits).catch(() => {});
        if (i.vh2d) p.items(snap.current.items).then(() => draw(tRef.current), () => {});
      }
      setScenes(i.scenes);
      if (resRef.current !== 1) p.res(resRef.current).catch(() => {});
      // the film's letters in this page too: writing on the frame and labels that follow their text use them
      p.fonts().then(installFilmFonts);
      draw(tRef.current);
    });
  };
  // Playback: the audio is the clock when there is sound.
  useEffect(() => {
    if (!playing) return;
    const a = audio.current;
    let start = performance.now() - tRef.current * 1000;
    if (a && info?.audio) {
      a.currentTime = tRef.current;
      a.play().catch(() => {});
    }
    // video layers play along while the preview plays, and seek to the exact frame when it stops
    const pw = page.current;
    pw?.set({ VH2D_PLAYING: true }).catch(() => {});
    let raf = 0;
    let pending = false;
    const loopFn = () => {
      let x = a && info?.audio && !a.paused ? a.currentTime : (performance.now() - start) / 1000;
      const end = range ? range[1] : DUR;
      if (x >= end) {
        if (loop) {
          x = range ? range[0] : 0;
          start = performance.now() - x * 1000;
          if (a) a.currentTime = x;
        } else {
          setPlaying(false);
          return;
        }
      }
      tRef.current = x;
      setT(x);
      // one frame at a time: the next second is asked for once the page has drawn this one
      const p = page.current;
      if (p && !pending) {
        pending = true;
        const t0 = performance.now();
        p.render(x, { cam: camOff.current }).catch((e: any) => { if (page.current === p && e?.message !== "the page is gone") setPageErr(String(e?.message || e)); }).finally(() => { pending = false; flagDrawing(performance.now() - t0, true); });
      }
      raf = requestAnimationFrame(loopFn);
    };
    raf = requestAnimationFrame(loopFn);
    return () => {
      cancelAnimationFrame(raf);
      a?.pause();
      if (pw) { pw.set({ VH2D_PLAYING: false }).catch(() => {}); draw(tRef.current); }
    };
    // eslint-disable-next-line
  }, [playing, loop, range, info?.audio, DUR]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K" || (e.shiftKey && (e.key === "p" || e.key === "P")))) {
        e.preventDefault();
        setPalette((p) => !p);
        return;
      }
      const ke = kb.current;
      // the one clipboard: Ctrl+C / X / D on a code element or a sound clip, Ctrl+V for what was copied last
      if ((e.ctrlKey || e.metaKey) && !e.altKey && ["c", "x", "v", "d"].includes(e.key.toLowerCase())) {
        const k = e.key.toLowerCase();
        const c = clipRef.current;
        if (k === "v" && (clipKind() === "el" || clipKind() === "sound")) { e.preventDefault(); c.paste(); return; }
        if (ke.selEl && k !== "v") { e.preventDefault(); if (k === "c") c.elCopy(ke.selEl); else if (k === "x") c.elCut(ke.selEl); else c.elDup(ke.selEl); return; }
        if (c.selTrack.startsWith("c:") && k !== "v") { e.preventDefault(); if (k === "c") c.soundCopy(c.selTrack); else if (k === "x") c.soundCut(c.selTrack); else c.soundDup(c.selTrack); return; }
      }
      // a code element selected on the frame: arrows move it, Delete hides it, Esc lets go
      if (ke.selEl && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const ed = ke.E.edits[ke.selEl] || {};
        if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          const d = e.shiftKey ? 10 : 1;
          ke.E.set(ke.selEl, { dx: (ed.dx || 0) + (e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0), dy: (ed.dy || 0) + (e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0) });
          return;
        }
        if (e.key === "Delete" || e.key === "Backspace") {
          // the first press hides it, the second deletes it (out of the picture and the lists, the code untouched)
          e.preventDefault();
          clipRef.current.elDelete(ke.selEl);
          return;
        }
        if (e.key === "Escape") { e.preventDefault(); setSelEl(""); return; }
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "\\" || e.code === "Backslash")) {
        // Ctrl+\ : both side panels away (or back); with Shift the timeline
        e.preventDefault();
        if (e.shiftKey) flip("tl"); else setPane((p) => { const open = !(p.l || p.r); return { ...p, l: open, r: open }; });
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "F" || e.key === "f")) { e.preventDefault(); flipExpanded(); return; }   // expanded view
      if ((e.ctrlKey || e.metaKey) && ["0", "1", "2", "=", "+", "-"].includes(e.key)) {
        e.preventDefault();
        setZoom((z) => (e.key === "0" ? 0 : e.key === "1" ? 1 : e.key === "2" ? 2 : Math.max(0.05, Math.min(8, (z || vsRef.current) * (e.key === "-" ? 1 / 1.25 : 1.25)))));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) {
        e.preventDefault();
        if (e.shiftKey) undoRef.current.redo(); else undoRef.current.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === "y" || e.key === "Y")) {
        e.preventDefault();
        undoRef.current.redo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "M" || e.key === "m")) {
        // the marker before (back to the last before the first)
        e.preventDefault();
        const pv = markersRef.current.length ? markerBefore(markersRef.current, tRef.current) : null;
        if (pv) seek(pv.t);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const sc = (scenesRef.current || []).map((x: Json) => x.t0).filter((x: any) => typeof x === "number").sort((a: number, b: number) => a - b);
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "ArrowRight") seek(tRef.current + (e.shiftKey ? 1 : 1 / FPS));
      else if (e.code === "ArrowLeft") seek(tRef.current - (e.shiftKey ? 1 : 1 / FPS));
      else if (e.key === "." && STILL.on) seek(Math.min(Math.floor(tRef.current) + 1, Math.max(0, Math.round(DUR) - 1)) + 0.5);
      else if (e.key === "," && STILL.on) seek(Math.max(0, Math.floor(tRef.current) - 1) + 0.5);
      else if (e.key === ".") seek(tRef.current + 1 / FPS);
      else if (e.key === ",") seek(tRef.current - 1 / FPS);
      else if (e.code === "Home") { e.preventDefault(); seek(0); }
      else if (e.code === "End") { e.preventDefault(); seek(DUR); }
      else if (e.code === "PageDown") { e.preventDefault(); const n = sc.find((x: number) => x > tRef.current + 0.01); if (n !== undefined) seek(n); }
      else if (e.code === "PageUp") { e.preventDefault(); const p = sc.filter((x: number) => x < tRef.current - 0.25).pop(); seek(p ?? 0); }
      else if (e.key === "?") setKeysOpen((o) => !o);
      else if (e.key === "b" || e.key === "B") setBoard((b) => !b);
      else if (e.key === "u" || e.key === "U") setScopes((v) => !v);
      else if (e.key === "c" || e.key === "C") setCamView((v) => !v);
      else if (e.key === "M" || (e.key === "m" && e.shiftKey)) {
        // the next marker (back to the first after the last)
        const ms = markersRef.current;
        const nx = ms.find((m) => m.t > tRef.current + 0.01) || ms[0];
        if (nx) seek(nx.t);
      } else if (e.key === "m") {
        const tt = Math.round(tRef.current * 1000) / 1000;
        if (!markersRef.current.some((m) => Math.abs(m.t - tt) < 0.01)) setMarkers([...markersRef.current, { id: "m" + Date.now().toString(36), t: tt, color: "blue" }]);
      }
      else if (/^[1-5]$/.test(e.key)) showSide((["props", "sound", "langs", "ai", "versions"] as const)[+e.key - 1]);
      else if (e.key === "v" || e.key === "V") toolAct.current("selection");   // tools
      else if (e.key === "h" || e.key === "H") toolAct.current("mao");
      else if (e.key === "z" || e.key === "Z") toolAct.current("zoom");
      else if (e.key === "t" || e.key === "T") toolAct.current("text");
      else if (e.key === "r" || e.key === "R") toolAct.current("shape");
      else if (e.key === "a" || e.key === "A") { showLeft("add"); setPlaying(false); }
      else if (e.key === "g" || e.key === "G") setGuides((g) => (g === "" ? "safe" : g === "safe" ? "thirds" : ""));
      else if (e.key === "k" || e.key === "K") setPlaying((p) => !p);
      else if (e.key === "j" || e.key === "J") seek(tRef.current - 1);
      else if (e.key === "l" || e.key === "L") seek(tRef.current + 1);
      else if (e.key === "i" || e.key === "I") setRange((r) => [tRef.current, Math.max(tRef.current + 1 / FPS, r ? r[1] : DUR)]);
      else if (e.key === "o" || e.key === "O") setRange((r) => [Math.min(r ? r[0] : 0, tRef.current - 1 / FPS), tRef.current]);
      else if (e.key === "n" || e.key === "N") {
        setPlaying(false);
        setMode("note");
      } else if (e.key === "Escape") { setMode("live"); setRange(null); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [seek, FPS, DUR]);

  const run = async (label: string, name: string, args: Json) => {
    setBusy({ label, p: 0 });
    try {
      const r = await runJob(name, { film: id, ...args }, (p) => setBusy({ label, p }));
      setBusy(null);
      load();
      return r;
    } catch (e: any) {
      say(e.message);
      setBusy(null);
      return null;
    }
  };
  const captions = async () => {
    const had = items2d.some((x) => x.captions);
    if (had && !window.confirm(tx("Make the captions again? The ones made before (and your changes to them) are replaced."))) return;
    const r = await run(tx("Captions from the voice"), "hub_captions", {});
    if (r) { await L.reload(); select([r.group]); say(tx("{0} captions from {1}", r.captions, r.from === "the voice track" ? tx("the voice track") : tx("the whole mix"))); }
  };
  const copy = (s: string, msg: string) => navigator.clipboard.writeText(s).then(() => say(msg)).catch((e) => say(e.message));
  const lip = () => tool("hub_lipsync", { film: id }).then(() => say(tx("Mouth movement made from the film's sound; the preview reloads"))).catch((e) => say(e.message));
  const sendFrame = async () => {
    const r = await tool("hub_frame", { film: id, ...(range ? { from: range[0], to: range[1], step: Math.max((range[1] - range[0]) / 8, 1 / FPS) } : { t: tRef.current }) });
    const where = range ? tx("range {0}–{1}", tc(range[0], FPS), tc(range[1], FPS)) : tx("{0} (frame {1})", tc(tRef.current, FPS), Math.round(tRef.current * FPS));
    const files = r.sheet ? tx("Contact sheet: {0}\nFrames: {1}", r.sheet, r.frames.map((f: Json) => `${f.t.toFixed(2)}s ${f.file}`).join(", ")) : tx("Frame: {0}", r.frames[0].file);
    copy(tx("Linnea film \"{0}\" ({1}), {2}.\n{3}\nLook at this frame:", info?.title, id, where, files), tx("Frame path copied; paste it to Claude"));
  };
  const openNotes = notes.filter((n) => ["open", "claude", "still"].includes(n.status));
  const toCheck = notes.filter((n) => n.status === "fixed");
  const latest = versions[versions.length - 1];
  const listen = useListenDragging(info?.audio ? fileUrl(info.audio, audioV) : "", listenOn);
  const soundQueue = useRef<{ running: boolean; next: Json[] | null; set: Json | null }>({ running: false, next: null, set: null });
  const [soundCfg, setSoundCfg] = useState<Json>({});
  // the track mixer's settings (sound.groups, sound.master) go through the same queue as the clips
  const saveSound = (patch: Json) => {
    const merge = (a: Json, b: Json): Json => { const o = { ...(a || {}) }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(o[k], v as Json) : v; return o; };
    setSoundCfg((o: Json) => merge(o, patch));
    soundQueue.current.set = merge(soundQueue.current.set || {}, patch);
    saveClips(null);
  };
  const saveClips = async (next0: Json[] | null) => {
    if (next0) {
      // the sounds that lower themselves under others follow them
      const next = redoDucking(next0);
      setClips(next);
      soundQueue.current.next = next;
    }
    // one save at a time: changes made while the mix is being rebuilt wait and go together (two rebuilds at once
    // fought over audio/mix.wav, "os error 32")
    if (soundQueue.current.running) return;
    soundQueue.current.running = true;
    try {
      while (soundQueue.current.next || soundQueue.current.set) {
        const v = soundQueue.current.next, st = soundQueue.current.set;
        soundQueue.current.next = null;
        soundQueue.current.set = null;
        await tool("hub_sound", { film: id, ...(v ? { clips: v } : {}), ...(st ? { set: st } : {}) });
        if (soundQueue.current.next || soundQueue.current.set) continue;
        await tool("hub_sound_apply", { film: id });
        setAudioV(Date.now());
      }
    } catch (e: any) {
      say(e.message);
    } finally {
      soundQueue.current.running = false;
    }
  };
  // ---- a video layer's sound: a clip in the mix that follows the layer (place, trim, speed, hidden) ----
  const linkTimer = useRef<any>(0);
  useEffect(() => {
    if (!L.loaded) return;
    clearTimeout(linkTimer.current);
    linkTimer.current = setTimeout(() => {
      const cur = clips.filter((c) => c.link);
      const want = L.items.filter((v) => v.kind === "video" && v.sound !== false && v.src).map((v) => {
        const old = cur.find((c) => c.link === v.id);
        return { id: old?.id || "v" + v.id, link: v.id, file: v.src, name: layerName(v), at: v.t0, from: v.in || 0, len: rr2((v.t1 - v.t0) * (v.speed || 1)), speed: v.speed && v.speed !== 1 ? v.speed : undefined, gain: v.gain ?? old?.gain ?? 0, mute: v.hidden ? true : old?.mute || undefined };
      });
      const norm = (c: Json) => JSON.stringify([c.link, c.file, c.at, c.from || 0, c.len, c.speed || 1, c.gain || 0, !!c.mute, c.name]);
      if (JSON.stringify(cur.map(norm).sort()) === JSON.stringify(want.map(norm).sort())) return;
      saveClips([...clips.filter((c) => !c.link), ...want]);
    }, 900);
  }, [L.items, clips, L.loaded]);
  const addSound = (path: string, at: number) => tool("hub_sound_clip", { film: id, file: path, at: rr2(at), apply: true }).then(() => { load(); setAudioV(Date.now()); say(tx("Sound added at {0} s", rr2(at))); }).catch((e) => say(e.message));
  useEffect(() => { DROP.sound = (src: string, at: number) => addSound(src, at); return () => { DROP.sound = null; }; });

  // ---- what can be done, in one place: menus, the right-click menu, the command palette ----
  const items2d = L.items;
  const chosen = multi.length ? multi : sel2d ? [sel2d] : [];
  const one = items2d.find((x) => x.id === sel2d);
  const layerOps = (ids: string[]): MenuItem[] => {
    const picked = items2d.filter((x) => ids.includes(x.id));
    const n = picked.length;
    if (!n) return [{ label: tx("Paste"), keys: "Ctrl+V", disabled: !hasClip() && !clipKind(), run: paste }];
    const solo = n === 1 ? picked[0] : null;
    return [
      { label: tx("Duplicate"), keys: "Ctrl+D", run: () => { const r = duplicate(items2d, ids); L.update(r.items); select(r.ids); } },
      { label: tx("Copy"), keys: "Ctrl+C", run: () => { copyItems(picked, items2d); say(tx("{0} layers copied", n)); } },
      { label: tx("Cut"), keys: "Ctrl+X", run: () => { copyItems(picked, items2d); L.update(remove(items2d, ids)); select([]); say(tx("{0} layers cut", n)); } },
      { label: tx("Paste"), keys: "Ctrl+V", disabled: !hasClip() && !clipKind(), run: paste },
      "-",
      { label: tx("Split at the playhead"), keys: "S", disabled: !solo || tRef.current <= solo.t0 || tRef.current >= solo.t1, run: () => { const r = split(items2d, solo!.id, tRef.current); if (r.id) { L.update(r.items); select([r.id]); } } },
      { label: tx("Start at the playhead"), keys: "Alt+[", run: () => L.update(trim(items2d, ids, tRef.current, "start")) },
      { label: tx("End at the playhead"), keys: "Alt+]", run: () => L.update(trim(items2d, ids, tRef.current, "end")) },
      ...(beats ? [
        { label: tx("Cut on the beat, from the playhead"), run: () => L.update(onBeats(items2d, ids, beats.times, tRef.current, 1)) },
        { label: tx("Cut every two beats, from the playhead"), run: () => L.update(onBeats(items2d, ids, beats.times, tRef.current, 2)) },
        { label: tx("Start on the nearest beat"), run: () => L.update(snapToBeats(items2d, ids, beats.times)) },
      ] as MenuItem[] : []),
      { label: tx("Move to the playhead"), run: () => L.update(items2d.map((x) => { if (!ids.includes(x.id)) return x; const d = tRef.current - x.t0; return { ...x, t0: rr2(x.t0 + d), t1: rr2(Math.min(DUR, x.t1 + d)), keys: x.keys?.map((k) => ({ ...k, t: rr2(k.t + d) })), pkeys: x.pkeys?.map((k: Json) => ({ ...k, t: rr2(k.t + d) })) }; })) },
      "-",
      { label: tx("Group"), keys: "Ctrl+G", run: () => { const r = group(items2d, ids, tRef.current); if (r.id) { L.update(r.items); select([r.id]); } } },
      // a group with its own name (groups nest: a group can go inside another)
      { label: tx("Group with a name…"), run: () => { const name = window.prompt(tx("Name of the group"), picked.length === 1 ? layerName(picked[0]) : tx("Group")); if (!name?.trim()) return; const r = group(items2d, ids, tRef.current); if (r.id) { L.update(r.items.map((x) => (x.id === r.id ? { ...x, label: name.trim() } : x))); select([r.id]); say(tx("Group \"{0}\" made", name.trim())); } } },
      ...(picked.some((x) => x.kind === "group") ? [{ label: tx("Ungroup"), keys: "Ctrl+Shift+G", run: () => { let cur = items2d; const out: string[] = []; for (const g of picked.filter((x) => x.kind === "group")) { const r = ungroup(cur, g.id); cur = r.items; out.push(...r.ids); } L.update(cur); select(out); } }] as MenuItem[] : []),
      "-",
      { label: tx("Bring to front"), keys: "Ctrl+Shift+]", run: () => L.update(reorder(items2d, ids, "top")) },
      { label: tx("Bring forward"), keys: "Ctrl+]", run: () => L.update(reorder(items2d, ids, "up")) },
      { label: tx("Send backward"), keys: "Ctrl+[", run: () => L.update(reorder(items2d, ids, "down")) },
      { label: tx("Send to back"), keys: "Ctrl+Shift+[", run: () => L.update(reorder(items2d, ids, "bottom")) },
      "-",
      { label: picked.every((x) => x.hidden) ? tx("Show") : tx("Hide"), keys: "H", run: () => L.update(replace(items2d, ids, (x) => ({ ...x, hidden: !picked.every((y) => y.hidden) || undefined }))) },
      { label: picked.every((x) => x.locked) ? tx("Unlock") : tx("Lock"), keys: "Ctrl+L", run: () => L.update(replace(items2d, ids, (x) => ({ ...x, locked: !picked.every((y) => y.locked) || undefined }))) },
      ...(solo ? [{ label: tx("Copy the look"), run: () => { copyStyle(solo); say(tx("Look copied")); } }, { label: tx("Paste the look"), run: () => L.update(replace(items2d, ids, (x) => pasteStyle(x))) }] as MenuItem[] : []),
      "-",
      { label: n > 1 ? tx("Delete {0} layers", n) : tx("Delete"), keys: "Del", danger: true, run: () => { L.update(remove(items2d, ids)); select([]); } },
    ];
  };
  // ---- the one clipboard: code elements and sound clips (layers have theirs in LayerOps) ----
  const clipOf = (cid: string) => clips.find((c, i) => `c:${c.id || i}` === cid);
  const addReg = (made: string[]) => setReg((prev) => {
    const next = [...prev];
    for (const cid of made) {
      const b = prev.find((r) => r.id === baseOf(cid));
      if (b && !next.some((r) => r.id === cid)) next.push({ ...b, id: cid, label: `${b.label} ${cid.split("~")[1]}` });
    }
    REGISTRY.set(scanKey, next);
    return next;
  });
  const elDelete = (eid: string) => {
    // a copy goes at once (it is only edits); the film's own element is hidden first, deleted on the second press
    if (eid.includes("~")) { E.update(removeClone(E.edits, eid)); setReg((prev) => prev.filter((r) => r.id !== eid)); setSelEl(""); return; }
    const r = hideThenDeleteEls(E.edits, [eid]);
    E.update(r.edits);
    if (r.deleted) setSelEl(""); else say(tx("Hidden: press Delete again to delete"));
  };
  const elCopy = (eid: string) => { copyEls(id, [eid], E.edits); say(tx("Element copied: Ctrl+V pastes a copy")); };
  const elPaste = () => {
    const got = clipEls();
    if (!got) return;
    if (got.film !== id) { say(tx("An element of a film's code pastes into its own film only. To use it elsewhere, ask Claude to make it a puppet.")); return; }
    const r = pasteEls(E.edits, got);
    E.update(r.edits);
    addReg(r.ids);
    setSel2d(""); setMulti([]); setSelEl(r.ids[r.ids.length - 1] || ""); setSide("props");
    say(r.ids.length > 1 ? tx("{0} copies pasted", r.ids.length) : tx("Copy pasted: drawn by the same code, moved and timed by itself"));
  };
  const elCut = (eid: string) => {
    copyEls(id, [eid], E.edits);
    if (eid.includes("~")) elDelete(eid);
    else { E.update({ ...E.edits, [eid]: { ...(E.edits[eid] || {}), hidden: true, deleted: true } }); setSelEl(""); }
    say(tx("Element cut: Ctrl+V pastes it back as a copy"));
  };
  const elDup = (eid: string) => { const r = pasteEls(E.edits, { ids: [eid], edits: E.edits }); E.update(r.edits); addReg(r.ids); setSelEl(r.ids[0]); };
  const soundCopy = (cid: string) => { const c = clipOf(cid); if (c) { copySounds([c]); say(tx("Sound copied")); } };
  const soundCut = (cid: string) => { const c = clipOf(cid); if (!c) return; copySounds([c]); saveClips(clips.filter((x, i) => `c:${x.id || i}` !== cid)); setSelTrack(""); say(tx("Sound cut")); };
  const soundDup = (cid: string) => { const c = clipOf(cid); if (!c) return; const { link: _l, ...rest } = c; saveClips([...clips, { ...rest, id: "s" + Date.now().toString(36), at: Math.round(((c.at || 0) + Math.max(0.3, c.dur || 1)) * 100) / 100 }]); };
  const soundPaste = () => { const got = pasteSounds(tRef.current); if (got.length) { saveClips([...clips, ...got]); setSelTrack(`c:${got[got.length - 1].id}`); say(tx("Sound pasted at the playhead")); } };
  const paste = () => {
    const k = clipKind();
    if (k === "el") return elPaste();
    if (k === "sound") return soundPaste();
    const got = pasteItems(tRef.current);
    if (got.length) { L.update([...L.items, ...got]); select(got.map((x) => x.id)); }
  };
  const clipRef = useRef<Json>({});
  clipRef.current = { paste, elCopy, elCut, elDup, elDelete, soundCopy, soundCut, soundDup, selTrack };
  const elOps = (eid: string): MenuItem[] => {
    const ed = E.edits[eid] || {};
    return [
      { label: tx("Copy"), keys: "Ctrl+C", run: () => elCopy(eid) },
      { label: tx("Cut"), keys: "Ctrl+X", run: () => elCut(eid) },
      { label: tx("Paste"), keys: "Ctrl+V", disabled: !clipKind(), run: paste },
      { label: tx("Duplicate"), keys: "Ctrl+D", run: () => elDup(eid) },
      "-",
      { label: ed.hidden ? tx("Show") : tx("Hide"), run: () => E.set(eid, { hidden: !ed.hidden || undefined }) },
      { label: tx("Back to how the code draws it"), disabled: !Object.keys(ed).some((k) => k !== "clones"), run: () => E.update({ ...E.edits, [eid]: ed.clones ? { clones: ed.clones } : {} }) },
      "-",
      { label: tx("Delete"), keys: "Del", danger: true, run: () => elDelete(eid) },
    ];
  };
  const soundOps = (cid: string): MenuItem[] => {
    const c = clipOf(cid);
    return [
      { label: tx("Copy"), keys: "Ctrl+C", run: () => soundCopy(cid) },
      { label: tx("Cut"), keys: "Ctrl+X", disabled: !!c?.link, run: () => soundCut(cid) },
      { label: tx("Paste at the playhead"), keys: "Ctrl+V", disabled: clipKind() !== "sound", run: soundPaste },
      { label: tx("Duplicate"), keys: "Ctrl+D", run: () => soundDup(cid) },
      "-",
      { label: c?.mute ? tx("Unmute") : tx("Mute"), run: () => saveClips(clips.map((x, i) => (`c:${x.id || i}` === cid ? { ...x, mute: !x.mute || undefined } : x))) },
      { label: tx("Move to the playhead"), disabled: !!c?.link, run: () => saveClips(clips.map((x, i) => (`c:${x.id || i}` === cid ? { ...x, at: Math.round(tRef.current * 100) / 100 } : x))) },
      "-",
      // volume line and loop
      { label: tx("Fade in and out (0.5 s)"), run: () => saveClips(clips.map((x, i) => (`c:${x.id || i}` === cid ? { ...x, fadeIn: 0.5, fadeOut: 0.5 } : x))) },
      { label: tx("Lower it under the other sounds (-12 dB)"), run: () => { const ks = lowerUnderVoices(c, clips); if (!ks.length) { say(tx("No other sound plays at the same time")); return; } saveClips(clips.map((x, i) => (`c:${x.id || i}` === cid ? { ...x, vol: ks } : x))); say(tx("{0} volume keys: drag them to adjust", ks.length)); } },
      { label: tx("Key at the playhead"), disabled: !c || tRef.current < c.at || tRef.current > c.at + (c.dur || 1), run: () => { const tt = Math.round((tRef.current - c.at) * 100) / 100; const db = volEmClip(c, tt); saveClips(clips.map((x, i) => (`c:${x.id || i}` === cid ? { ...x, vol: [...(x.vol || []), { t: tt, db }] } : x))); } },
      { label: tx("Flat volume (no keys, no fades)"), disabled: !c?.vol?.length && !c?.fadeIn && !c?.fadeOut, run: () => saveClips(clips.map((x, i) => (`c:${x.id || i}` === cid ? { ...x, vol: undefined, fadeIn: undefined, fadeOut: undefined } : x))) },
      // the music as long as the film, cut or repeated on its own beats
      { label: tx("Make it as long as the film, on the beat"), disabled: !c || !!c.link || !c.file, run: async () => {
        if (!c) return;
        say(tx("Finding the beats of {0}…", c.name || c.file));
        try {
          const r = await tool("hub_beats", { film: id, file: c.file, save: false });
          const aj = fitToBeats(c, r.beats?.times || [], DUR);
          if (!aj || aj.error) { say(aj?.error === "speed" ? tx("Put the speed back to 1 first") : tx("This sound has no steady beat to cut on")); return; }
          const k = clips.findIndex((x, i) => `c:${x.id || i}` === cid);
          saveClips([...clips.slice(0, k), ...aj.clips, ...clips.slice(k + 1)]);
          say(aj.times ? tx("The music repeats {0} times on its beat ({1} BPM) to the end of the film", aj.times, Math.round(r.beats.bpm)) : tx("The music ends on its beat ({0} BPM) at the end of the film, fading out", Math.round(r.beats.bpm)));
        } catch (e: any) { say(e.message); }
      } },
      { label: tx("Loop this sound"), run: () => { if (!c) return; setRange([c.at, Math.min(DUR, c.at + Math.max(0.3, c.dur || 1))]); setLoop(true); seek(c.at); setPlaying(true); } },
      "-",
      { label: tx("Delete"), keys: "Del", danger: true, disabled: !!c?.link, run: () => { saveClips(clips.filter((x, i) => `c:${x.id || i}` !== cid)); setSelTrack(""); } },
      // ripple delete, push the ones after, everything from here on, speed and length
      { label: tx("Delete and close the gap"), danger: true, disabled: !!c?.link, run: () => { const k = clips.findIndex((x, i) => `c:${x.id || i}` === cid); saveClips(eraseClosing(clips, k)); setSelTrack(""); say(tx("Deleted; the sounds after it moved back {0} s", (c ? durOf(c) : 0).toFixed(1).replace(".", DEC))); } },
      { label: (push ? "✓ " : "") + tx("Dragging a sound pushes the ones after it"), run: () => { putPush(!push); setPush(!push); } },
      { label: tx("Move every sound from the playhead on…"), run: () => {
        const v = window.prompt(tx("Seconds to move every sound that starts at or after {0} s (negative = earlier)", tRef.current.toFixed(2).replace(".", DEC)), "1");
        const d = Number(String(v ?? "").replace(",", ".")); if (!v || !Number.isFinite(d) || !d) return;
        const r = fromHereOn(clips, tRef.current, d); saveClips(r.clips); say(tx("{0} sounds moved {1} s", r.n, String(d).replace(".", DEC)));
      } },
      { label: tx("Speed or length…"), disabled: !c || !!c.link, run: () => {
        const v = window.prompt(tx("Speed (0.25 to 4, e.g. 1.1) or length in seconds followed by s (e.g. 4.5s). Now: {0}× · {1} s", String(c.speed || 1).replace(".", DEC), durOf(c).toFixed(2).replace(".", DEC)), "");
        if (!v) return;
        const txt = v.trim().replace(",", "."); const n = parseFloat(txt); if (!Number.isFinite(n) || n <= 0) return;
        const sp = /s$/i.test(txt) ? (durOf(c) * (c.speed || 1)) / n : n;
        saveClips(clips.map((x, i) => (`c:${x.id || i}` === cid ? withSpeed(x, sp) : x)));
      } },
    ];
  };
  // what the chosen thing is, for the status bar
  const infoSel = (): string => {
    const n = (x: number) => (Math.round(x * 100) / 100).toFixed(2).replace(".", DEC);
    if (selEl) {
      const r = reg.find((x) => x.id === selEl), ed = E.edits[selEl] || {}, b = boxes.find((x) => x.id === selEl);
      const t0 = ed.t0 ?? r?.t0 ?? 0, t1 = ed.t1 ?? r?.t1 ?? t0;
      return `${r?.label || selEl} · ${n(t0)}–${n(t1)} s · ${n(t1 - t0)} s${b ? ` · ${Math.round(b.w)}×${Math.round(b.h)}` : ""}`;
    }
    if (chosen.length === 1) {
      const it = L.items.find((x: Json) => x.id === chosen[0]);
      if (it) return `${layerName(it)} · ${n(it.t0)}–${n(it.t1)} s · ${n(it.t1 - it.t0)} s · ${Math.round(it.w || 0)}×${Math.round(it.h || 0)}${it.src ? " · " + String(it.src).split(/[\\/]/).pop() : ""}`;
    }
    if (selTrack) {
      const c = clips.find((x, i) => `c:${x.id || i}` === selTrack);
      if (c) { const d = durOf(c); return `${c.name || c.file} · ${n(c.at || 0)}–${n((c.at || 0) + d)} s · ${n(d)} s${c.speed ? ` · ${c.speed}×` : ""} · ${String(c.file || "").split(/[\\/]/).pop()}`; }
    }
    return "";
  };
  const go = (k: typeof side) => showSide(k);
  const commands: Command[] = [
    { id: "play", group: tx("Play"), label: tx("Play / pause"), keys: "Space", run: () => setPlaying((p) => !p) },
    { id: "start", group: tx("Play"), label: tx("Go to the start"), keys: "Home", run: () => seek(0) },
    { id: "end", group: tx("Play"), label: tx("Go to the end"), keys: "End", run: () => seek(DUR) },
    { id: "loop", group: tx("Play"), label: loop ? tx("Stop looping") : tx("Loop"), run: () => setLoop(!loop) },
    { id: "in", group: tx("Play"), label: tx("Range starts here"), keys: "I", run: () => setRange((r) => [tRef.current, Math.max(tRef.current + 1 / FPS, r ? r[1] : DUR)]) },
    { id: "out", group: tx("Play"), label: tx("Range ends here"), keys: "O", run: () => setRange((r) => [Math.min(r ? r[0] : 0, tRef.current - 1 / FPS), tRef.current]) },
    { id: "undo", group: lang === "tr" ? "Düzen" : lang === "de" ? "Bearbeiten" : "Edit", label: tx("Undo"), keys: "Ctrl+Z", run: undo, when: () => hist.current.past.length > 0 },
    { id: "redo", group: lang === "tr" ? "Düzen" : lang === "de" ? "Bearbeiten" : "Edit", label: tx("Redo"), keys: "Ctrl+Y", run: redo, when: () => hist.current.future.length > 0 },
    { id: "selall", group: lang === "tr" ? "Düzen" : lang === "de" ? "Bearbeiten" : "Edit", label: tx("Select every layer on screen"), keys: "Ctrl+A", run: () => select(items2d.filter((x) => tRef.current >= x.t0 && tRef.current < x.t1 && !x.locked).map((x) => x.id)) },
    ...layerOps(chosen).filter((m): m is Exclude<MenuItem, "-"> => m !== "-" && !m.disabled).map((m, i) => ({ id: "op" + i, group: tx("Layer"), label: m.label, keys: m.keys, run: m.run, when: () => chosen.length > 0 || m.label === tx("Paste") })),
    ...["text", "subtitle", "caption", "typing", "lower", "counter", "marker", "rect", "ellipse", "arrow", "progress", "gradient", "scrim", "image", "phone"].map((k) => ({ id: "add" + k, group: tx("Add"), label: tx("Add: {0}", ({ text: tx("Title"), subtitle: tx("Subtitle"), caption: tx("Caption box"), typing: tx("Typewriter"), lower: tx("Lower third"), counter: tx("Counter"), marker: tx("Handwriting"), rect: tx("Box"), ellipse: tx("Circle"), arrow: tx("Arrow"), progress: tx("Progress bar"), gradient: tx("Gradient background"), scrim: tx("Shade for text"), image: tx("Picture…"), phone: tx("Phone") } as Json)[k]), run: () => { showLeft("add"); setTimeout(() => (document.querySelector(`[data-add="${k}"]`) as HTMLElement | null)?.click(), 30); } })),
    { id: "note", group: tx("Review"), label: tx("Leave a note on this frame"), keys: "N", run: () => { setPlaying(false); setMode("note"); } },
    { id: "frame", group: tx("Review"), label: range ? tx("Range to Claude") : tx("Frame to Claude"), run: sendFrame },
    { id: "guides", group: tx("View"), label: tx("Safe areas / thirds / none"), keys: "G", run: () => setGuides((g) => (g === "" ? "safe" : g === "safe" ? "thirds" : "")) },
    { id: "board", group: tx("View"), label: tx("Storyboard"), keys: "B", run: () => setBoard(!board) },
    { id: "scopes", group: tx("View"), label: tx("Scopes"), keys: "U", run: () => setScopes(!scopes) },
    { id: "snap", group: tx("View"), label: snapOn ? tx("Turn snapping off") : tx("Turn snapping on"), run: () => setSnapOn(!snapOn) },
    { id: "keys", group: tx("View"), label: tx("Keyboard shortcuts"), keys: "?", run: () => setKeysOpen(true) },
    { id: "tl", group: tx("View"), label: tx("Panel: layers"), run: () => showLeft("layers") },
    { id: "ta", group: tx("View"), label: tx("Panel: add"), keys: "A", run: () => showLeft("add") },
    { id: "tn", group: tx("View"), label: tx("Panel: notes"), run: () => showLeft("notes") },
    { id: "tp", group: tx("View"), label: tx("Panel: properties"), keys: "1", run: () => go("props") },
    { id: "ts", group: tx("View"), label: tx("Panel: sound"), keys: "2", run: () => go("sound") },
    { id: "tg", group: tx("View"), label: tx("Panel: languages"), keys: "3", run: () => go("langs") },
    { id: "tai", group: tx("View"), label: tx("Panel: assistant"), keys: "4", run: () => go("ai") },
    { id: "tv", group: tx("View"), label: tx("Panel: versions"), keys: "5", run: () => go("versions") },
    { id: "pl", group: tx("View"), label: pane.l ? tx("Hide the left panel") : tx("Show the left panel"), run: () => flip("l") },
    { id: "pr", group: tx("View"), label: pane.r ? tx("Hide the right panel") : tx("Show the right panel"), run: () => flip("r") },
    { id: "pb", group: tx("View"), label: tx("Hide / show both side panels"), keys: "Ctrl+\\", run: () => setPane((p) => { const open = !(p.l || p.r); return { ...p, l: open, r: open }; }) },
    { id: "expanded", group: tx("View"), label: expanded ? tx("Leave the expanded view") : tx("Expanded view"), keys: "Ctrl+Shift+F", run: flipExpanded },
    { id: "pt", group: tx("View"), label: pane.tl ? tx("Hide the timeline") : tx("Show the timeline"), keys: "Ctrl+Shift+\\", run: () => flip("tl") },
    { id: "folder", group: tx("Film"), label: tx("Open the film folder"), run: () => tool("reveal", { path: info?.dir }) },
    { id: "lip", group: tx("Film"), label: tx("Make the mouth from the film's sound"), run: lip },
    { id: "claude", group: tx("Film"), label: tx("Introduce the film to Claude"), run: () => copy(tx("claude: open the film \"{0}\" ({1}) in Linnea: look at its state with hub_project and hub_live.", info?.title, id), tx("Copied")) },
  ];
  // ---- workspaces, your own keys, commands made from the history ----
  const [areaCurrent, setAreaCurrent0] = useState(loadAreaCurrent);
  const [tlKey, setTlKey] = useState(0);
  const [shortcutsOn, setShortcutsOn] = useState(false);
  const [, setAreasV] = useState(0);
  const tidy = (a: Area) => {
    setLayout(a.layout); setPane({ ...a.pane }); setSide(a.side as any); setLeft(a.left as any); setTabTl(a.tabTl); setMeterOn(a.meter); setCompact(a.compact);
    try { localStorage.setItem("linnea.tlh", String(a.tlh)); } catch { /* private window */ }
    setTlKey((k) => k + 1);
  };
  const applyArea = (a: Area) => {
    tidy(a); saveAreaCurrent(a.name); setAreaCurrent0(a.name); savePhase(""); setPhase("");
    say(tx("Workspace: {0}", nameArea(a.name)));
  };
  // the step bar in place of Vertical/Linnea and the workspaces menu (which live on in its "⋯")
  const [phase, setPhase] = useState(loadPhase);
  const applyPhase = (e: Phase) => { tidy(e); savePhase(e.name); setPhase(e.name); saveAreaCurrent(""); setAreaCurrent0(""); say(tx("Step: {0}", tx(e.label))); };
  const moreTidying = (): MenuItem[] => [
    { label: (layout === "linnea" ? "✓ " : "") + tx("Linnea arrangement (panels on the sides)"), run: () => setLayout("linnea") },
    { label: (layout === "vertical" ? "✓ " : "") + tx("Vertical arrangement (frame on the right, full height)"), run: () => setLayout("vertical") },
    "-",
    ...areaMenu(),
  ];
  const captureArea = (name: string): Area => ({ name, layout, pane: { ...pane }, side, left, tlh: +(localStorage.getItem("linnea.tlh") || 260), tabTl, meter: meterOn, compact });
  const saveArea = (name: string) => { saveAreas([...loadAreas().filter((m) => m.name !== name), captureArea(name)]); saveAreaCurrent(name); setAreaCurrent0(name); setAreasV((v) => v + 1); say(tx("Workspace \"{0}\" kept", nameArea(name))); };
  const areaMenu = (): MenuItem[] => {
    const at = areaCurrent;
    return [
      ...allAreas().map((a) => ({ label: (a.name === at ? "✓ " : "") + nameArea(a.name) + (changedOfFactory(a.name) ? " *" : ""), run: () => applyArea(a) })),
      "-",
      { label: tx("Keep this arrangement as a new workspace…"), run: () => { const n = prompt(tx("Name of the workspace")); if (n && n.trim()) saveArea(n.trim()); } },
      { label: at ? tx("Keep the changes in \"{0}\"", nameArea(at)) : tx("Keep the changes in the workspace"), disabled: !at, run: () => saveArea(at) },
      { label: tx("Put \"{0}\" back as it came", nameArea(at)), disabled: !changedOfFactory(at), run: () => { saveAreas(loadAreas().filter((m) => m.name !== at)); applyArea(FACTORY.find((f) => f.name === at)!); setAreasV((v) => v + 1); } },
      { label: tx("Delete the workspace \"{0}\"", nameArea(at)), danger: true, disabled: !at || isFactory(at), run: () => { if (!confirm(tx("Delete the workspace \"{0}\"?", at))) return; saveAreas(loadAreas().filter((m) => m.name !== at)); saveAreaCurrent(""); setAreaCurrent0(""); setAreasV((v) => v + 1); } },
      "-",
      { label: tx("Keyboard shortcuts…"), run: () => setShortcutsOn(true) },
    ];
  };
  const [myCmd, setMyCmd0] = useState(loadCommands);
  const setMyCmd = (c: typeof myCmd) => { setMyCmd0(c); saveCommands(c); };
  const saveSteps = (a: number, b: number) => {
    const all = snapshots();
    const name = prompt(tx("Name of the command (steps {0} to {1})", a, b));
    if (!name || !name.trim()) return;
    const c = commandBetween(all[a - 1], all[b], name.trim());
    if (!c) { say(tx("Those steps changed no element of the film's code, so there is nothing to repeat")); return; }
    setMyCmd([...myCmd.filter((x) => x.name !== c.name), c]);
    say(c.mode === "one" ? tx("Command \"{0}\" kept: choose an element and run it from Ctrl+K", c.name) : tx("Command \"{0}\" kept: it changes the same {1} elements again", c.name, Object.keys(c.fixed || {}).length));
  };
  const runCmd = (c: (typeof myCmd)[number]) => {
    if (c.mode === "one") {
      if (!selEl) { say(tx("Choose an element first (click it on the frame or in the timeline)")); return; }
      E.update({ ...E.edits, [selEl]: applyCommand(c, E.edits[selEl], tRef.current) });
    } else {
      const n = { ...E.edits };
      for (const [k, v] of Object.entries(c.fixed || {})) { if (v === null) delete n[k]; else n[k] = v; }
      E.update(n);
    }
    say(tx("Ran \"{0}\"", c.name));
  };
  const [shortcuts, setShortcuts] = useState(loadShortcuts);
  useEffect(() => { if (!shortcutsOn) setShortcuts(loadShortcuts()); }, [shortcutsOn]);
  const commandsAll: Command[] = [
    ...commands,
    ...allAreas().map((a) => ({ id: "area:" + a.name, group: tx("Workspaces"), label: tx("Workspace: {0}", nameArea(a.name)), run: () => applyArea(a) })),
    { id: "shortcuts", group: tx("View"), label: tx("Keyboard shortcuts…"), run: () => setShortcutsOn(true) },
    { id: "steps", group: tx("View"), label: tx("First steps"), run: () => setStepsOn(true) },
    { id: "spoken", group: tx("View"), label: tx("Spoken text: what the film says, word by word; captions as .srt"), run: () => showLeft("spoken") },
    { id: "bib", group: tx("View"), label: tx("Library: movements, text styles, find and replace"), run: () => showLeft("bib") },
    ...myCmd.map((c) => ({ id: "cmd:" + c.name, group: tx("My commands"), label: c.name, run: () => runCmd(c) })),
    ...myCmd.map((c) => ({ id: "cmdx:" + c.name, group: tx("My commands"), label: tx("Delete the command \"{0}\"", c.name), run: () => { if (confirm(tx("Delete the command \"{0}\"?", c.name))) { setMyCmd(myCmd.filter((x) => x !== c)); const at = loadShortcuts(); delete at["cmd:" + c.name]; saveShortcuts(at); setShortcuts(at); } } })),
  ].map((c) => (shortcuts[c.id] ? { ...c, keys: shortcuts[c.id] } : c));
  const cmdRef = useRef(commandsAll);
  cmdRef.current = commandsAll;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName) || document.querySelector(".ws-shortcuts")) return;
      const combo = comboDe(e);
      if (!combo) return;
      const id = Object.keys(shortcuts).find((k) => shortcuts[k] === combo);
      const c = id && cmdRef.current.find((x) => x.id === id);
      if (!c) return;
      e.preventDefault(); e.stopPropagation();
      c.run();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [shortcuts]);
  usePanelActive();
  useEffect(() => {
    const p = pendClaude.current;
    if (!p) return;
    if (Date.now() - p.at > 8000) { pendClaude.current = null; return; }
    const now = { edits: E.edits, items: L.items };
    if (JSON.stringify(now.edits) === JSON.stringify(p.s.edits) && JSON.stringify(now.items) === JSON.stringify(p.s.items)) return;
    pendClaude.current = null;
    remember(p.s);
    say(tx("Claude changed: {0}", nameOfStep(p.s, now, reg)));
    // eslint-disable-next-line
  }, [E.edits, L.items]);
  const editMenu = (): MenuItem[] => [
    { label: tx("Cut"), keys: "Ctrl+X", disabled: !chosen.length && !selEl && !selTrack.startsWith("c:"), run: () => (selEl ? elCut(selEl) : selTrack.startsWith("c:") ? soundCut(selTrack) : (() => { const picked = items2d.filter((x) => chosen.includes(x.id)); copyItems(picked, items2d); L.update(remove(items2d, chosen)); select([]); })()) },
    { label: tx("Copy"), keys: "Ctrl+C", disabled: !chosen.length && !selEl && !selTrack.startsWith("c:"), run: () => (selEl ? elCopy(selEl) : selTrack.startsWith("c:") ? soundCopy(selTrack) : copyItems(items2d.filter((x) => chosen.includes(x.id)), items2d)) },
    { label: tx("Paste"), keys: "Ctrl+V", disabled: !hasClip() && !clipKind(), run: paste },
    "-",
    { label: tx("Captions from the voice…"), run: captions },
    { label: beats ? tx("Find the beat again") : tx("Find the beat of the music"), run: findBeats },
    "-",
    { label: tx("Undo"), keys: "Ctrl+Z", disabled: !hist.current.past.length, run: undo },
    { label: tx("Redo"), keys: "Ctrl+Y", disabled: !hist.current.future.length, run: redo },
    "-",
    { label: tx("Select every layer on screen"), keys: "Ctrl+A", run: () => select(items2d.filter((x) => tRef.current >= x.t0 && tRef.current < x.t1 && !x.locked).map((x) => x.id)) },
    { label: tx("Deselect"), keys: "Esc", disabled: !chosen.length && !selEl, run: () => { select([]); setSelEl(""); } },
    "-",
    ...layerOps(chosen),
  ];
  const viewMenu = (): MenuItem[] => [
    { label: (guides === "safe" ? "✓ " : "") + tx("Safe areas"), keys: "G", run: () => setGuides(guides === "safe" ? "" : "safe") },
    { label: (guides === "thirds" ? "✓ " : "") + tx("Rule of thirds"), run: () => setGuides(guides === "thirds" ? "" : "thirds") },
    { label: (snapOn ? "✓ " : "") + tx("Snapping"), run: () => setSnapOn(!snapOn) },
    { label: (board ? "✓ " : "") + tx("Storyboard"), keys: "B", run: () => setBoard(!board) },
    { label: (scopes ? "✓ " : "") + tx("Scopes"), keys: "U", run: () => setScopes(!scopes) },
    "-",
    { label: tx("Add a marker"), keys: "M", run: () => { const tt = Math.round(tRef.current * 1000) / 1000; if (!markers.some((m) => Math.abs(m.t - tt) < 0.01)) setMarkers([...markers, { id: "m" + Date.now().toString(36), t: tt, color: "blue" }]); } },
    { label: tx("Next marker"), keys: "Shift+M", disabled: !markers.length, run: () => { const nx = markers.find((m) => m.t > tRef.current + 0.01) || markers[0]; if (nx) seek(nx.t); } },
    { label: tx("Marker before"), keys: "Ctrl+Shift+M", disabled: !markers.length, run: () => { const pv = markerBefore(markers, tRef.current); if (pv) seek(pv.t); } },
    { label: tx("Add a range marker (the selected range)"), disabled: !range, run: () => { if (range) setMarkers([...markers, newMarker(range[0], { dur: Math.round((range[1] - range[0]) * 1000) / 1000 })]); } },
    { label: tx("Add a chapter marker"), run: () => setMarkers([...markers, newMarker(tRef.current, { kind: "chapter", name: tx("Chapter {0}", markers.filter((m) => m.kind === "chapter").length + 1) })]) },
    { label: tx("Markers: list, ranges, chapters"), run: () => showLeft("marc") },
    { label: tx("Remove all markers"), disabled: !markers.length, run: () => { if (window.confirm(tx("Remove all {0} markers?", markers.length))) setMarkers([]); } },
    { label: (loop ? "✓ " : "") + tx("Loop"), run: () => setLoop(!loop) },
    "-",
    { label: (pane.l ? "✓ " : "") + tx("Left panel"), run: () => flip("l") },
    { label: (pane.r ? "✓ " : "") + tx("Right panel"), run: () => flip("r") },
    { label: (pane.tl ? "✓ " : "") + tx("Timeline"), keys: "Ctrl+Shift+\\", run: () => flip("tl") },
    { label: (expanded ? "✓ " : "") + tx("Expanded view"), keys: "Ctrl+Shift+F", run: flipExpanded },
    "-",
    { label: tx("All commands…"), keys: "Ctrl+K", run: () => setPalette(true) },
    { label: tx("Keyboard shortcuts"), keys: "?", run: () => setKeysOpen(true) },
  ];

  // ---- the timeline: the film's code elements, one lane per layer (top first), sounds ----
  const laneOf = (it: Json): Lane => {
    const marks = [
      ...keyTimes(it).map((k) => ({ t: k, kind: "key" as const })),
      ...(it.kind === "puppet" ? (it.states || []).map((s: Json) => ({ t: rr2(it.t0 + s.t0), kind: "state" as const, label: s.state })) : []),
    ];
    return {
      key: `l:${it.id}`, group: "layers", groupLabel: tx("Layers"), label: layerName(it), color: it.kind === "puppet" ? "#b79cf2" : it.kind === "image" ? "#d9a66f" : "#86b991", ownKeys: false,
      sel: sel2d ? `l:${sel2d}` : "", selSet: chosen.map((x) => `l:${x}`),
      items: [{ id: `l:${it.id}`, s: it.t0, e: it.t1, label: (it.hidden ? tx("(hidden) ") : "") + layerName(it), locked: !!it.locked, dim: !!it.hidden, marks }],
      onSelect: (lid, e) => {
        const x = lid.slice(2);
        if (e && (e.shiftKey || e.ctrlKey || e.metaKey)) select(chosen.includes(x) ? chosen.filter((y) => y !== x) : [...chosen, x], x);
        else if (!chosen.includes(x) || chosen.length < 2) select([x], x);
        else setSel2d(x);
      },
      onChange: (lid, s, e) => {
        const x = lid.slice(2);
        const it0 = L.items.find((q) => q.id === x);
        if (!it0) return;
        // moving a bar takes its keys along; trimming keeps them where they are
        const d = Math.abs(it0.t1 - it0.t0 - (e - s)) < 1e-3 ? s - it0.t0 : 0;
        // a group moved in time takes what is in it along
        const inner = it0.kind === "group" && d ? withInside(L.items, [x]).filter((y) => y !== x) : [];
        L.update(L.items.map((q) => (inner.includes(q.id) ? { ...q, t0: rr2(q.t0 + d), t1: rr2(q.t1 + d), keys: q.keys?.map((k) => ({ ...k, t: rr2(k.t + d) })), pkeys: q.pkeys?.map((k: Json) => ({ ...k, t: rr2(k.t + d) })) } : q.id === x ? { ...q, t0: s, t1: e, keys: d ? q.keys?.map((k) => ({ ...k, t: rr2(k.t + d) })) : q.keys, pkeys: d ? q.pkeys?.map((k: Json) => ({ ...k, t: rr2(k.t + d) })) : q.pkeys } : q)));
      },
      onDelete: (lid) => { const r = hideThenRemove(L.items, [lid.slice(2)]); L.update(r.items); if (r.removed) select([]); },
      onMark: (lid, from, to) => {
        const x = lid.slice(2);
        L.update(L.items.map((q) => {
          if (q.id !== x) return q;
          const si = (q.states || []).findIndex((s: Json) => Math.abs(q.t0 + s.t0 - from) < 0.011);
          if (q.kind === "puppet" && si >= 0 && !keyTimes(q).some((k) => Math.abs(k - from) < 0.011)) return { ...q, states: q.states.map((s: Json, i: number) => (i === si ? { ...s, t0: rr2(Math.max(0, to - q.t0)) } : s)) };
          return moveKeyTime(q, from, to);
        }));
      },
      onSeek: (x) => { setPlaying(false); seek(x); },
      onMenu: (lid, x, y) => setMenu({ x, y, id: lid.slice(2) }),
    } as Lane;
  };
  const lanes: Lane[] = [
    // one lane per element, grouped by scene (timeline-lanes.tsx)
    ...lanesOfElements({ reg, edits: E.edits, scenes: scenes.length ? scenes : info?.scenes || [], dur: DUR, selEl,
      set: E.set, select: (x) => { setSelEl(x); setSel2d(""); setMulti([]); setSide("props"); }, remove: elDelete,
      menu: (x, mx, my) => setMenu({ x: mx, y: my, id: x, kind: "el" }), seek: (x) => { setPlaying(false); seek(x); } }),
    ...[...L.items].reverse().map(laneOf),
    {
      key: "sound", group: "sound", groupLabel: tx("Sound clips"), label: tx("Sound clips"), color: "#7fa7d9", sel: selTrack, stack: true,
      // each sound at its real length; a muted one says so, and selecting one opens it in the Sound tab
      items: clips.map((c, i) => ({ id: `c:${c.id || i}`, s: c.at, e: c.at + Math.max(0.3, c.dur || 1), locked: !!c.link, color: KINDS.find(([k]) => k === kindOf(c))?.[2], label: (c.link ? "▶ " : "") + (c.mute ? tx("(muted) ") : "") + (c.name || c.file) })),
      onSelect: (cid) => { setSelTrack(cid); setSide("sound"); },
      onChange: (cid, s) => { const k = clips.findIndex((x, i) => `c:${x.id || i}` === cid); saveClips(push ? pushAfter(clips, k, s) : clips.map((x, i) => (i === k ? { ...x, at: Math.round(s * 100) / 100 } : x))); },
      onDelete: (cid) => { saveClips(clips.filter((c, i) => `c:${c.id || i}` !== cid)); setSelTrack(""); },
      onMenu: (cid, x, y) => { setSelTrack(cid); setMenu({ x, y, id: cid, kind: "sound" }); },
      // a taller row with the waveform and the volume line of each clip (sound-lanes.tsx)
      rowH: 46,
      body: (it, on, w, h) => {
        const k = clips.findIndex((c, i) => `c:${c.id || i}` === it.id);
        const c = clips[k];
        return c ? <SoundInBar clip={c} dur={it.e - it.s} w={w} h={h} sx={w / Math.max(0.01, it.e - it.s)} on={on} change={(p) => {
          // a volume key moved by hand: the automatic lowering of that sound stops remaking it
          if (p.vol !== undefined && c.duck?.on) { p = { ...p, duck: { ...c.duck, on: false } }; say(tx("Automatic lowering turned off for this sound: you changed it by hand")); }
          saveClips(clips.map((x, i) => (i === k ? { ...x, ...p } : x)));
        }} /> : null;
      },
    } as Lane,
  ].filter((ln) => ln.key !== "elements" || reg.length > 0);
  // what the page knows of a puppet (KE_PUPPET), asked once per page load and kept; one it did not have yet is
  // asked again after a moment (it may have been linked since)
  const puppetInfo = (name: string) => {
    const p = page.current;
    if (name && p && ready && !asked.current.has(name)) {
      asked.current.add(name);
      p.puppet(name).then((x) => {
        if (page.current !== p) return;
        setPuppets((m) => ({ ...m, [name]: x || null }));
        if (!x) setTimeout(() => asked.current.delete(name), 2000);
      }, () => asked.current.delete(name));
    }
    return puppets[name] || null;
  };
  // where one is, above the frame: Film › Scene › parents › the chosen one.
  // A click goes back up a level (Film = nothing chosen; the scene = its start).
  const motionPath: [string, () => void][] = (() => {
    const c: [string, () => void][] = [[tx("Film"), () => { select([]); setSelEl(""); }]];
    const sc = scenesRef.current, i = sc.findIndex((s: Json) => t >= s.t0 && t < s.t1);
    if (i >= 0) { const n = sc[i].name || tx("Scene"); c.push([/^\s*\d/.test(n) ? n : `${i + 1}. ${n}`, () => { select([]); setSelEl(""); setPlaying(false); seek(sc[i].t0 + 0.01); }]); }
    if (one) {
      const parents: Json[] = []; let p = (one as Json).parent;
      while (p && parents.length < 8) { const it = L.items.find((x) => x.id === p); if (!it) break; parents.unshift(it); p = (it as Json).parent; }
      for (const it of parents) c.push([(it as Json).label || tx(it.kind), () => select([it.id])]);
      c.push([(one as Json).label || (one as Json).text || tx(one.kind), () => {}]);
    } else if (selEl) {
      const label = (x: string) => (E.edits[x]?.text ?? reg.find((r) => r.id === x)?.label) || x;
      const parent = E.edits[selEl]?.parent;
      if (parent) c.push([label(parent), () => setSelEl(parent)]);
      c.push([label(selEl), () => {}]);
    }
    return c;
  })();
  // the left panels, listed once for the rail (and for the header when there is no rail)
  const PANELS_ESQ = ([
    ["layers", tx("Layers"), tx("Layers"), LayersIcon, L.items.length],
    ["add", tx("Add"), tx("Add"), Plus, 0],
    ...(!still ? [["bib", tx("Library"), tx("Library: movements, text styles, find and replace"), BookMarked, 0],
      ["tree", tx("Tree"), tx("Film tree: scenes, the code's elements, layers, sounds and markers in one list"), ListTree, 0],
      ["marc", tx("Markers"), tx("Markers: list, ranges, chapters"), Bookmark, markers.length]] : []),
    ["notes", tx("Notes"), tx("Notes"), StickyNote, openNotes.length],
    ...(!still ? [["spoken", tx("Spoken"), tx("Spoken text: what the film says, word by word; captions as .srt"), IcSpoken, 0]] : []),
  ]) as ["layers" | "add" | "notes" | "bib" | "marc" | "spoken" | "tree", string, string, any, number][];
  const SIDE_TABS = (still
    ? [["props", tx("Properties"), SlidersHorizontal], ["post", tx("Post"), Share2], ["langs", tx("Languages"), LanguagesIcon], ["ai", tx("Assistant"), Bot], ["exports", tx("Exports"), Images]]
    : [["props", tx("Properties"), SlidersHorizontal], ["sound", tx("Sound"), Volume2], ["langs", tx("Languages"), LanguagesIcon], ["ai", tx("Assistant"), Bot], ["versions", tx("Versions"), History]]) as [typeof side, string, any][];

  if (err) return <div className="page"><button className="btn ghost" onClick={back}><ArrowLeft />{tx("Films")}</button><p className="err" style={{ marginTop: 16 }}>{err}</p></div>;
  if (!info) return <div className="page"><span className="muted">{tx("Loading")}</span></div>;
  // Vertical workspace: the picture takes the whole height on the right, the panels sit
  // side by side on the left and the timeline under them. The picture column is as wide as the frame needs at that height.
  const vert = layout === "vertical" && !expanded;
  const floatL = !vert && !expanded && dock.d.esq && pane.l, floatR = !vert && !expanded && dock.d.dir && pane.r;
  const stack = !vert && !expanded && dock.d.stack && pane.l && pane.r && !floatR;
  const vcol = Math.round(Math.max(300, Math.min(window.innerWidth * 0.5, (winH - 44 - 22 - 24 - 64 - 32) * (W / Math.max(1, H)) + 32)));
  toolAct.current = (f: Tool) => {
    if (f === "razor") {
      if (one && t > one.t0 && t < one.t1) { const r = split(L.items, one.id, t); if (r.id) { L.update(r.items); select([r.id]); say(tx("Split at {0}", tc(t, FPS))); } }
      else say(tx("Choose a layer that passes the playhead, then split it"));
      return;
    }
    if (f === "text" || f === "shape") {
      if (!L.installed) { say(tx("Switch on editing first (Layers)")); return; }
      const vs = VARIANTS[f]!, v = vs.find((x) => x[0] === toolVar[f]) || vs[0];
      const it = newItem(v[0], t, DUR, W, H);
      L.update([...L.items, it]); select([it.id]); setSide("props"); setPlaying(false);
      say(v[0] === "text" ? tx("Title added at {0}", tc(t, FPS)) : v[0] === "rect" ? tx("Box added at {0}", tc(t, FPS)) : tx("{0} added at {1}", tx(v[1]), tc(t, FPS)));
      return;
    }
    if (f === "note") { setPlaying(false); setMode(mode === "note" ? "live" : "note"); return; }
    setCurrentTool(f);
  };
  const looseText = () => tx("In the film \"{0}\" ({1}) in Linnea, some drawings are made outside el(), so they show in the preview but not in the Layers panel (at {2} s). Move each into its own el(id, t, {label, x, y, t0, t1}, draw) with an English id and label, keep the existing ids and the user's edits, then hub_live until checks.not_editable is empty.", info.title, id, loose.map((f) => f.t).join(", "));
  const copyLoose = () => copy(looseText(), tx("Message for Claude copied"));
  const fixLoose = async () => {
    setSide("ai");
    const r = await run(tx("Assistant making the drawings editable"), "hub_ask", { prompt: looseText() });
    if (r) say(tx("Done: the drawings are being scanned again"));
  };
  const askEditable = () => navigator.clipboard.writeText(tx("Make the film \"{0}\" ({1}) in Linnea editable: draw every text and element on screen (title frames, caption boxes, characters, objects) with KE.text / KE.group so I can move and resize each as one piece in the app. Keep the current tweaks.json edits. Then hub_live.", info.title, id)).then(() => say(tx("Message for Claude copied")));
  // the compact arrangement. The play controls live in the
  // timeline bar, the note buttons at its end, zoom and guides in a thin strip on the frame: the frame gets the room.
  const cpt = compact && !still;
  const tpPlay = <>
          <div className="tp-g">
            <button className="btn icon sm ghost" onClick={() => seek(0)} title={tx("Start (Home)")}><SkipBack /></button>
            <button className="btn icon sm ghost" onClick={() => seek(t - 1 / FPS)} title={tx("Previous frame (,)")}><ChevronLeft /></button>
            <button className="btn icon tp-play" onClick={() => setPlaying(!playing)} disabled={mode !== "live"} title={tx("Play / pause (Space, K)")}>{playing ? <Pause /> : <Play />}</button>
            <button className="btn icon sm ghost" onClick={() => seek(t + 1 / FPS)} title={tx("Next frame (.)")}><ChevronRight /></button>
            <button className="btn icon sm ghost" onClick={() => seek(DUR)} title={tx("End (End)")}><SkipForward /></button>
          </div>
          <div className="tp-g">
            <span className="tc"><b>{tc(t, FPS)}</b> <span>/ {tc(DUR, FPS)}</span></span>
            <span className="muted num tp-frame" style={{ fontSize: 12 }}>{tx("frame")} {Math.round(t * FPS)}</span>
            <button className={`btn icon sm ${loop ? "" : "ghost"}`} onClick={() => setLoop(!loop)} title={range ? tx("Loop the range") : tx("Loop")}><Repeat /></button>
            <button className={`btn icon sm ${listenOn ? "" : "ghost"}`} style={listenOn ? { color: "var(--accent)" } : undefined} onClick={() => { localStorage.setItem("ws.listen", listenOn ? "0" : "1"); setListenOn(!listenOn); }} title={listenOn ? tx("Hear the sound while dragging the playhead: on") : tx("Hear the sound while dragging the playhead")}><AudioWaveform /></button>
            {hasCam && <button className={`btn icon sm ${camView ? "" : "ghost"}`} style={camView ? { color: "var(--accent)" } : undefined} onClick={() => setCamView(!camView)} title={camView ? tx("Camera view: on. The frame is shown through the camera; press C to edit") : tx("Camera view (C): see the frame through the camera")}><VideoIcon /></button>}
          </div>
  </>;
  const tpNote = (
          <div className="tp-g">
            <button className={`btn sm ${mode === "note" ? "primary" : ""}`} onClick={() => { setPlaying(false); setMode(mode === "note" ? "live" : "note"); }} title={tx("Note (N)")}><Pen /><span className="lbl">{tx("Note")}</span> <span className="kbd lbl">N</span></button>
            <button className="btn sm" onClick={sendFrame} title={tx("Capture the frame (or the selected range) for Claude")}><ImageIcon /><span className="lbl">{range ? tx("Range to Claude") : tx("Frame to Claude")}</span></button>
            {range && <button className="btn icon sm ghost" title={tx("Clear range")} onClick={() => setRange(null)}><X /></button>}
          </div>
  );
  const modifyRes = (v: number) => {
    setRes(v); resRef.current = v;
    try { localStorage.setItem("ws.preview", String(v)); } catch { /* private window */ }
    const p = page.current;
    (p ? p.res(v) : Promise.resolve(false)).then((ok) => { if (!ok && v !== 1) say(tx("This film draws without a 2D canvas: its preview stays at full size")); draw(tRef.current); }, () => {});
  };
  // in the compact arrangement the frame keeps a small pill (zoom, safe areas,
  // rulers) and the other view tools go into its "⋯" menu, so the picture gets the room
  const flag = (on: boolean, l: string) => (on ? "✓ " : "") + l;
  const viewPillMenu = (): MenuItem[] => [
    ...(!still ? [1, 0.5, 0.25].map((v) => ({ label: flag(res === v, tx("Preview at {0}", v === 1 ? "1/1" : v === 0.5 ? "1/2" : "1/4")), run: () => modifyRes(v) })) : []),
    ...(!still ? ["-" as const] : []),
    ...(!still ? [{ label: flag(onionOn, tx("Onion skin")), run: () => setOnionOn(!onionOn) }] : []),
    ...(!watch ? [{ label: flag(!!turn, tx("Turn the view 90°")), run: () => setTurn((turn + 90) % 360) },
      { label: flag(mirror, tx("Mirror the view")), run: () => setMirror(!mirror) },
      { label: flag(outlines, tx("Only the outlines")), run: () => setOutlines(!outlines) }] : []),
    ...(!still ? [{ label: flag(checkOn, tx("Check the frame (last render, scopes)")), run: () => setCheckOn(!checkOn) }] : []),
    { label: tx("Save this frame as a picture (PNG)"), run: async () => { try { const r = await tool("hub_frame", { film: id, t: tRef.current }); const f = r.frames?.[0]?.file; if (f) { await tool("reveal", { path: f }); say(tx("Frame saved as a picture: {0}", f)); } } catch (e: any) { say(e.message); } } },
    "-",
    { label: flag(board, tx("Storyboard")), keys: "B", run: () => setBoard(!board) },
    { label: tx("Keyboard shortcuts"), keys: "?", run: () => setKeysOpen(true) },
    { label: flag(stepsOn, tx("First steps")), run: () => setStepsOn(!stepsOn) },
    ...(!still ? [{ label: flag(compact, tx("Compact arrangement")), run: () => setCompact(!compact) }] : []),
  ];
  const tpPill = (
          <div className="tp-g">
          {viewLang && <button className="btn sm ghost" title={tx("Back to the original texts")} onClick={() => setViewLang(null)} style={{ color: "var(--accent)" }}>{viewLang.code} <X /></button>}
          <select className="select zoomsel" value={zoom ? String(zoom) : "0"} title={tx("Zoom the frame (Ctrl + wheel; Ctrl+0 fits)")} onChange={(e) => setZoom(+e.target.value)}>
            <option value="0">{tx("Fit")}{!zoom ? ` · ${Math.round(viewScale * 100)}%` : ""}</option>
            {[0.25, 0.5, 1, 2, 4].map((z) => <option key={z} value={String(z)}>{z * 100}%</option>)}
            {zoom && ![0.25, 0.5, 1, 2, 4].includes(zoom) ? <option value={String(zoom)}>{Math.round(zoom * 100)}%</option> : null}
          </select>
          <button className={`btn icon sm ${guides ? "" : "ghost"}`} onClick={() => setGuides(guides === "" ? "safe" : guides === "safe" ? "thirds" : "")} title={tx("Safe areas / thirds (G)")} style={guides ? { color: "var(--accent)" } : undefined}><Grid3x3 /></button>
          {!still && <button className={`btn icon sm ${rulersOn ? "" : "ghost"}`} style={rulersOn ? { color: "var(--accent)" } : undefined} title={tx("Rulers and guides: drag out of a ruler for a guide (the magnet pulls to them)")} onClick={() => setRulersOn(!rulersOn)}><Ruler /></button>}
          <MenuButton label="⋯" items={viewPillMenu} />
          </div>
  );
  const tpView = (
          <div className="tp-g">
          {viewLang && <button className="btn sm ghost" title={tx("Back to the original texts")} onClick={() => setViewLang(null)} style={{ color: "var(--accent)" }}>{viewLang.code} <X /></button>}
          <select className="select zoomsel" value={zoom ? String(zoom) : "0"} title={tx("Zoom the frame (Ctrl + wheel; Ctrl+0 fits)")} onChange={(e) => setZoom(+e.target.value)}>
            <option value="0">{tx("Fit")}{!zoom ? ` · ${Math.round(viewScale * 100)}%` : ""}</option>
            {[0.25, 0.5, 1, 2, 4].map((z) => <option key={z} value={String(z)}>{z * 100}%</option>)}
            {zoom && ![0.25, 0.5, 1, 2, 4].includes(zoom) ? <option value={String(zoom)}>{Math.round(zoom * 100)}%</option> : null}
          </select>
          {!still && <select className="select zoomsel ws-res" value={String(res)} title={tx("Preview resolution: less is lighter while playing (renders stay at full size)")} onChange={(e) => {
            modifyRes(+e.target.value);
          }}>
            {[1, 0.5, 0.25].map((v) => <option key={v} value={String(v)}>{v === 1 ? "1/1" : v === 0.5 ? "1/2" : "1/4"}</option>)}
          </select>}
          {!still && <button className={`btn icon sm ${rulersOn ? "" : "ghost"}`} style={rulersOn ? { color: "var(--accent)" } : undefined} title={tx("Rulers and guides: drag out of a ruler for a guide (the magnet pulls to them)")} onClick={() => setRulersOn(!rulersOn)}><Ruler /></button>}
          {!still && <button className={`btn icon sm ${onionOn ? "" : "ghost"}`} style={onionOn ? { color: "var(--accent)" } : undefined} title={tx("Onion skin: what moves a few frames before (red) and after (green), while paused")} onClick={() => setOnionOn(!onionOn)}><Blend /></button>}
          {!watch && <button className={`btn icon sm ${turn ? "" : "ghost"}`} style={turn ? { color: "var(--accent)" } : undefined} title={tx("Turn the view 90° (only to look; editing rests until it is back)")} onClick={() => setTurn((turn + 90) % 360)}><RotateCw /></button>}
          {!watch && <button className={`btn icon sm ${mirror ? "" : "ghost"}`} style={mirror ? { color: "var(--accent)" } : undefined} title={tx("Mirror the view (only to look: a picture seen mirrored shows what is off balance)")} onClick={() => setMirror(!mirror)}><FlipHorizontal2 /></button>}
          {!watch && <button className={`btn icon sm ${outlines ? "" : "ghost"}`} style={outlines ? { color: "var(--accent)" } : undefined} title={tx("Only the outlines: the picture fades and every element and layer shows its box and name")} onClick={() => setOutlines(!outlines)}><SquareDashed /></button>}
          {!still && <button className={`btn icon sm ${checkOn ? "" : "ghost"}`} style={checkOn ? { color: "var(--accent)" } : undefined} title={tx("Check the frame: the last render at the same second, and the scopes (brightness and colour)")} onClick={() => setCheckOn(!checkOn)}><IcVerify /></button>}
          <button className="btn icon sm ghost" title={tx("Save this frame as a picture (PNG)")} onClick={async () => { try { const r = await tool("hub_frame", { film: id, t: tRef.current }); const f = r.frames?.[0]?.file; if (f) { await tool("reveal", { path: f }); say(tx("Frame saved as a picture: {0}", f)); } } catch (e: any) { say(e.message); } }}><ImageDown /></button>
          <button className={`btn icon sm ${guides ? "" : "ghost"}`} onClick={() => setGuides(guides === "" ? "safe" : guides === "safe" ? "thirds" : "")} title={tx("Safe areas / thirds (G)")} style={guides ? { color: "var(--accent)" } : undefined}><Grid3x3 /></button>
          <button className={`btn icon sm ${board ? "" : "ghost"}`} onClick={() => setBoard(!board)} title={tx("Storyboard (B)")}><LayoutGrid /></button>
          <button className="btn icon sm ghost" onClick={() => setKeysOpen(true)} title={tx("Keyboard shortcuts (?)")}><Keyboard /></button>
          <button className={`btn icon sm ${stepsOn ? "" : "ghost"}`} style={stepsOn ? { color: "var(--accent)" } : undefined} onClick={() => setStepsOn(!stepsOn)} title={tx("First steps")}><GraduationCap /></button>
          {!still && <button className={`btn icon sm ${compact ? "" : "ghost"}`} style={compact ? { color: "var(--accent)" } : undefined} title={compact ? tx("Compact arrangement: on. Click to put the play controls back under the frame") : tx("Compact arrangement: play controls in the timeline bar, more room for the frame")} onClick={() => setCompact(!compact)}><PanelBottom /></button>}
          </div>
  );
  return (
    <div className={`ed film-ed${vert ? " ws-vert" : ""}${cpt ? " ws-cpt" : ""}${stack ? " ws-stack" : ""}`} style={{ gridTemplateColumns: expanded ? "0px minmax(0, 1fr) 0px" : vert ? `minmax(0, 1fr) minmax(0, 1fr) ${vcol}px` : `${floatL || stack ? 0 : pane.l ? 288 : 0}px minmax(0, 1fr) ${floatR ? 0 : pane.r ? 320 : 44}px` }}>
      <div className="ed-top">
        <button className="btn icon ghost" onClick={back} title={tx("Films")}><ArrowLeft /></button>
        <span className="title">{info.title}</span>
        <span className="muted num" style={{ fontSize: 12 }}>{still ? `${W}×${H} · ${PAGES > 1 ? tx("{0} pages", PAGES) : tx("1 page")}` : <>{W}×{H} · {FPS} {tx("fps ·")} {dur(DUR)}</>}</span>
        <span className="top-menus">
          <MenuButton label={lang === "tr" ? "Düzen" : lang === "de" ? "Bearbeiten" : "Edit"} items={editMenu} />
          <MenuButton label={tx("View")} items={viewMenu} />
          <button className="btn sm ghost cmdk" onClick={() => setPalette(true)} title={tx("All commands (Ctrl+K)")}><CmdIcon />{tx("Commands")}<span className="kbd">Ctrl K</span></button>
        </span>
        <span className="grow" />
        {busy && (
          <div className="rowx" style={{ width: 260 }}>
            <span className="sec" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{busy.label}</span>
            <div className="meter grow"><i style={{ width: `${busy.p * 100}%` }} /></div>
            <button className="btn icon sm ghost" title={tx("Stop")} onClick={() => act.jobs.filter((j) => j.project === id && j.status === "running").forEach((j) => tool("hub_job", { id: j.id, cancel: true }))}><Square /></button>
          </div>
        )}
        {!expanded && still && <span className="seg ws-arr" title={tx("Workspace")}>{LAYOUTS.map(([k, l]) => <button key={k} className={layout === k ? "on" : ""} title={tx(l)} onClick={() => setLayout(k)}>{k === "vertical" ? tx("Vertical") : "Linnea"}</button>)}</span>}
        {!expanded && !still && <span className="seg ws-phases" title={tx("Steps of the film")}>{PHASES.map((e, i) => <button key={e.name} className={phase === e.name ? "on" : ""} title={tx(e.hint)} onClick={() => applyPhase(e)}><b>{i + 1}</b><span className="ws-et-l">{tx(e.label)}</span></button>)}</span>}
        {!expanded && !still && <span className="ws-phases-more" title={tx("Arrangement and workspaces")}><MenuButton label={(areaCurrent ? nameArea(areaCurrent) + " " : "") + "⋯"} items={moreTidying} /></span>}
        <button className={`btn sm ${expanded ? "primary" : "ghost"}`} title={(expanded ? tx("Leave the expanded view") : tx("Expanded view: the picture takes the whole window")) + " (Ctrl+Shift+F)"} onClick={flipExpanded}>{expanded ? <Minimize2 /> : <Maximize2 />}{expanded ? tx("Back") : tx("Expand")}</button>
        <button className="btn icon sm ghost" title={tx("Undo (Ctrl+Z)")} disabled={!hist.current.past.length} onClick={undo}><Undo2 /></button>
        <button className="btn icon sm ghost" title={tx("Redo (Ctrl+Y)")} disabled={!hist.current.future.length} onClick={redo}><Redo2 /></button>
        <button className={`btn icon sm ws-hist-btn ${histOn ? "" : "ghost"}`} title={tx("History of the changes")} disabled={!hist.current.past.length && !hist.current.future.length} onClick={() => setHistOn(!histOn)}><ListOrdered /></button>
        {histOn && <PanelHistory snapshots={snapshots()} current={hist.current.past.length} reg={reg} irTo={irTo} close={() => setHistOn(false)} save={saveSteps} />}
        <button className="btn ghost icon" title={tx("Film folder")} onClick={() => tool("reveal", { path: info.dir })}><FolderOpen /></button>
        {toCheck.length > 0 && <button className={`btn ${mode === "check" ? "primary" : ""}`} onClick={() => { setMode(mode === "check" ? "live" : "check"); setPlaying(false); }}>{tx("Check the fixes")} {toCheck.length}</button>}
        {openNotes.length > 0 && (
          <button className="btn" disabled={!!busy} title={tx("Let the film assistant fix all open notes")} onClick={async () => {
            setSide("ai");
            const r = await run(tx("Assistant fixing notes"), "hub_ask", { prompt: tx("Fix all open notes one by one: look at each note's picture, make the change in film.js, check that frame and write a short reply with hub_note_update status=fixed. Leave a note open if you cannot fix it, and say why.") });
            if (r) say(tx("The assistant is done: review with \"Check the fixes\""));
          }}><SendHorizontal />{tx("Fix with assistant")}</button>
        )}
        {openNotes.length > 0 && (
          <button className="btn" onClick={() => copy(tx("The film \"{0}\" ({1}) in Linnea has {2} notes. Read them with hub_notes (look at images.crop first), fix them, and for each one write hub_note_update status=fixed with a short reply. Do not render.", info.title, id, openNotes.length), tx("Message for Claude copied"))}><Copy />{tx("Send to Claude")}</button>
        )}
        {still ? <ExportMenu design={id} page={Math.min(PAGES - 1, Math.floor(t))} pages={PAGES} disabled={!!busy} say={say} done={() => setExportRev(Date.now())} /> : <RenderMenu film={id} disabled={!!busy} latest={latest} fixed={toCheck.length + notes.filter((n) => n.status === "done" && !n.version).length} run={run} lang={viewLang?.code || ""} dur={DUR} W={W} H={H} url={info ? filmUrl(info.url) : ""} getPage={() => page.current} t={t} range={range} say={say} />}
      </div>

      {railEl && createPortal(<>
        <button className="ws-rail-begin" title={tx("Back to the start: films, designs, reels and the rest of the app")} onClick={back}>
          <span className="ico"><ArrowLeft /></span><span className="lbl">{tx("Start")}</span>
        </button>
        <span className="ws-rail-sep" />
        {PANELS_ESQ.map(([k, short, l, I, n]) => (
          <button key={k} className={pane.l && left === k ? "on" : ""} title={l} onClick={() => { if (pane.l && left === k && !vert) flip("l"); else { showLeft(k); if (k === "add") setPlaying(false); } }}>
            <span className="ico"><I />{n ? <i className="count num">{n}</i> : null}</span><span className="lbl">{short}</span>
          </button>
        ))}
        {!still && <span className="ws-rail-sep" />}
        {!still && <button className={pane.r && side === "sound" ? "on" : ""} title={tx("Sound: mixer, essential sound, report")} onClick={() => { if (pane.r && side === "sound") flip("r"); else showSide("sound"); }}>
          <span className="ico"><Volume2 /></span><span className="lbl">{tx("Sound")}</span>
        </button>}
      </>, railEl)}
      <div ref={edL} className={`ed-left${floatL ? " ws-floating" : ""}${stack ? " ws-stack-l" : ""}`} style={{ padding: 0, gap: 0, display: pane.l ? undefined : "none", ...(floatL ? dock.style("esq") : {}) }}>
        {floatL && <BarLoose side="esq" name={tx("Left panel")} dock={dock} panel={() => edL.current} />}
        <div className="tabs ws-phead">
          {!railEl && PANELS_ESQ.map(([k, , l, I, n]) => <button key={k} className={left === k ? "on" : ""} title={l} onClick={() => { setLeft(k); if (k === "add") setPlaying(false); }}><I size={14} style={{ verticalAlign: -2 }} />{n ? <span className="tab-n">{n}</span> : null}</button>)}
          {railEl && <span className="ws-pname">{left === "spoken" ? tx("Spoken text") : left === "tree" ? tx("Film tree") : (PANELS_ESQ.find((p) => p[0] === left) || PANELS_ESQ[0])[1]}</span>}
          <span className="tabs-fill" />
          {!vert && !expanded && !floatL && <button className="tabs-x" title={tx("Let this panel float over the editor (the frame gets its room)")} onClick={() => dock.loose("esq")}><PictureInPicture2 /></button>}
          <button className="tabs-x" title={tx("Hide the left panel (Ctrl+\\ hides both)")} onClick={() => flip("l")}><PanelLeftClose /></button>
        </div>
        <div className="tab-body">
          {left !== "notes" && left !== "bib" && left !== "marc" && left !== "spoken" && !L.installed && (
            <div className="card" style={{ padding: 12, marginBottom: 12 }}>
              <p className="sec" style={{ fontSize: 12, marginBottom: 8, lineHeight: "18px" }}>{tx("Editing is not switched on for this film yet. It adds one script line to the page; the film's code stays as it is.")}</p>
              <button className="btn sm primary" onClick={() => L.install().then(() => say(tx("Editing hook added to the film")))}>{tx("Switch on editing")}</button>
            </div>
          )}
          {left === "layers" && <LayerStack L={L} t={t} sel={sel2d} multi={chosen} select={select} seek={(x) => { setPlaying(false); seek(x); }} reg={reg} E={E} selEl={selEl} scanning={scanning}
            pickEl={(x, t0, t1) => { setSelEl(x); setSel2d(""); setMulti([]); setSide("props"); if (tRef.current < t0 || tRef.current >= t1) { setPlaying(false); seek(t0 + 0.05); } }}
            onMenu={(x, y, lid) => setMenu({ x, y, id: lid })} onElMenu={(x, y, eid) => setMenu({ x, y, id: eid, kind: "el" })} onAdd={() => showLeft("add")} askClaude={askEditable}
            loose={loose} onLoose={(x) => { setPlaying(false); seek(x); }} fixLoose={fixLoose} copyLoose={copyLoose} busy={!!busy} />}
          {left === "add" && <AddPanel L={L} t={t} W={W} H={H} dur={DUR} say={say} select={(ids) => { select(ids); }} addSound={addSound}
            scenes={<SceneGrid film={id} L={L} t={t} W={W} H={H} dur={DUR} say={say} select={(ids) => select(ids)} />}
            puppets={(dropRef: any) => <PuppetGrid film={id} L={L} t={t} W={W} H={H} dur={DUR} say={say} select={(ids) => select(ids)} dropRef={dropRef} makeFromImage={puppetFromImage} />} />}
          {left === "spoken" && <TextSpoken getPage={() => page.current} info={info} items2d={items2d} t={t} seek={(x) => { setPlaying(false); seek(x); }} say={say} name={id}
            onImport={(c) => {
              // the .srt becomes caption layers, as "Captions" makes them from the voice (replacing those)
              const had = items2d.some((x) => x.captions);
              if (had && !window.confirm(tx("Replace the captions the film has with the {0} of this file?", c.length))) return;
              const old = items2d.filter((x) => x.captions).map((x) => x.id);
              const rest = items2d.filter((x) => !old.includes(x.id) && !old.includes(x.parent || ""));
              const m = Math.min(W, H), gid = `cap${Date.now() % 1e9}`;
              const wb = Math.round(W * 0.86), hb = Math.round(m * 0.16), x0 = Math.round((W - wb) / 2), y0 = Math.round(H * (H > W ? 0.72 : 0.8));
              const capGroup = { id: gid, kind: "group", label: "Captions", captions: true, t0: 0, t1: Math.round(DUR * 100) / 100, x: x0, y: y0, w: wb, h: hb, opacity: 1, fade: 0 };
              const texts = c.map((k, i) => ({ id: `${gid}-${i}`, kind: "text", parent: gid, label: k.text.slice(0, 40), t0: Math.round(k.t0 * 1000) / 1000, t1: Math.round(k.t1 * 1000) / 1000,
                x: x0, y: y0, w: wb, h: hb, opacity: 1, fade: 0.12, text: k.text, size: Math.round(m * 0.06), weight: 800, color: "#ffffff", stroke: "#000000", strokeWidth: Math.max(4, Math.round(m * 0.008)), shadow: "rgba(0,0,0,0.5)", shadowBlur: 12, shadowY: 3 }));
              L.update([...rest, capGroup, ...texts]);
              select([gid]);
              say(tx("{0} captions brought from the file", c.length));
            }} />}
          {left === "marc" && <PanelMarkers markers={markers} setMarkers={setMarkers} t={t} fps={FPS} range={range} dur={DUR} say={say} seek={(x) => { setPlaying(false); seek(x); }} />}
          {left === "tree" && <TreeFilm scenes={scenesRef.current} reg={reg} items={L.items} clips={clips} markers={markers} t={t} selEl={selEl} chosen={chosen} seek={(x) => { setPlaying(false); seek(x); }}
            pickEl={(x, t0, t1) => { setSelEl(x); setSel2d(""); setMulti([]); setSide("props"); if (tRef.current < t0 || tRef.current >= t1) { setPlaying(false); seek(t0 + 0.05); } }}
            pickLayer={(x, t0) => { select([x]); setSide("props"); if (tRef.current < t0) { setPlaying(false); seek(t0 + 0.05); } }} />}
          {left === "bib" && <Library sample={sample} frame={{ W, H, dur: DUR }} beats={{ times: beats?.times || [], find: findBeats }} reg={reg} E={E} L={L} selEl={selEl} chosen={chosen} t={t} seek={(x) => { setPlaying(false); seek(x); }} say={say} select={(ids) => select(ids)}
            pickEl={(x, t0, t1) => { setSelEl(x); setSel2d(""); setMulti([]); if (tRef.current < t0 || tRef.current >= t1) { setPlaying(false); seek(t0 + 0.05); } }} />}
          {left === "notes" && <NotesList notes={notes} fps={FPS} seek={(n: Json) => { seek(n.t); if (n.t1) setRange([n.t, n.t1]); }} update={async (n: Json, p: Json) => { await tool("hub_note_update", { film: id, id: n.id, ...p }); load(); }} />}
        </div>
      </div>

      {voiceOver && <VoiceOver film={id} t={t} clips={clips} run={async (label, name, args) => { const r = await run(label, name, args); if (r) setAudioV(Date.now()); return r; }} say={say} close={() => setVoiceOver(false)} />}
      {narrate && <RecordNarration film={id} t={t} play={(from) => { seek(from); setPlaying(true); }} onStop={() => setPlaying(false)} clips={clips} saveClips={saveClips} say={say} close={() => setNarrate(false)} />}
      <div className={`stage${cpt ? " ws-cpt" : ""}${H > W ? " ws-alto" : ""}`} onPointerMove={(ev) => { const el = document.getElementById("ws-xy"), fr = frame.current; if (!el || !fr) return; const r = fr.getBoundingClientRect(); const x = Math.round(((ev.clientX - r.left) / r.width) * W), y = Math.round(((ev.clientY - r.top) / r.height) * H); el.textContent = x >= 0 && y >= 0 && x <= W && y <= H ? `x ${x}  y ${y}` : ""; }} onPointerLeave={() => { const el = document.getElementById("ws-xy"); if (el) el.textContent = ""; }}>
        {!vert && !expanded && !watch && <div className="ws-currentTool-stage"><Tools current={mode === "note" ? "note" : currentTool} get={(f) => toolAct.current(f)} vars={toolVar} getVar={(f, k) => { setToolVar({ ...toolVar, [f]: k }); setTimeout(() => toolAct.current(f)); }} /></div>}
        {!watch && !expanded && motionPath.length > 1 && <div className="ws-motionPath" style={vert ? { left: 8 } : undefined}>{motionPath.map(([l, ir], i) => <span key={i} style={{ display: "contents" }}>{i > 0 && <span className="ws-motionPath-s">›</span>}<button className={i === motionPath.length - 1 ? "on" : ""} title={l} onClick={ir}>{l}</button></span>)}</div>}
        {tilted && <div className="ws-tilted">{tx("Turned or mirrored view: only to look")} <button className="btn sm ghost" onClick={() => { setTurn(0); setMirror(false); }}>{tx("Back to normal")}</button></div>}
        <Viewer W={W} H={H} zoom={zoom} setZoom={setZoom} onScale={setViewScale} currentTool={currentTool} turn={turn} mirror={mirror}>
          {watch ? (
            <VersionPlayer v={watch} t={t} onTime={(x: number) => setT(x)} close={() => setWatch(null)} note={async (tt: number, text: string) => { await tool("hub_note_add", { film: id, t: tt, text, video: watch.file }); load(); say(tx("Note left on the version")); }} />
          ) : (
            <>
              <iframe ref={frame} key={rev} src={`${filmUrl(info.url)}?r=${rev}`} sandbox={FILM_SANDBOX} onLoad={onLoad} style={{ width: W, height: H, border: 0, display: "block", background: "#000", pointerEvents: "none", opacity: outlines ? 0.14 : 1 }} title="film" />
              {outlines && <Outlines boxes={boxes.filter((b) => !E.edits[b.id]?.deleted && !E.edits[b.id]?.hidden)} items={L.items} t={t} W={W} H={H} />}
              {stepsOn && <Steps close={() => setStepsOn(false)} />}
              {checkOn && !still && <Verify latest={latest} t={t} canvas={() => (page.current ? page.current.shot(128, Math.max(1, Math.round((H / W) * 128))).then(shotCanvas, () => null) : Promise.resolve(null))} close={() => setCheckOn(false)} />}
              {onionOn && !playing && !still && <SkinOnion url={`${info.url}?r=${rev}`} W={W} H={H} t={t} fps={FPS} edits={E.edits} />}
              {guides && <FrameGuides W={W} H={H} kind={guides} />}
              {mode === "live" && <NotesInFrame notes={notes} t={t} W={W} H={H} openIt={(n) => { setPlaying(false); seek(n.t); showLeft("notes"); }} />}
              {editOn && (() => { const f = loose.find((x) => Math.abs(x.t - t) < 0.02); return f ? <LooseBoxes W={W} H={H} boxes={f.loose} /> : null; })()}
              {mode === "note" && <NoteLayer W={W} H={H} t={t} range={range} fps={FPS} cancel={() => setMode("live")} save={async (p: Json) => { setBusy({ label: tx("Saving the note"), p: 0.5 }); try { await tool("hub_note_add", { film: id, ...p }); setMode("live"); setRange(null); load(); } catch (e: any) { say(e.message); } setBusy(null); }} />}
              {editOn && !tilted && <ElementOverlay boxes={boxes.filter((b) => !E.edits[b.id]?.deleted)} E={E} sel={selEl} setSel={(x) => { setSelEl(x); if (x) { setSel2d(""); setMulti([]); setSide("props"); } else select([]); }} t={t} W={W} H={H} L={L} onMenu={(eid, x, y) => setMenu({ x, y, id: eid, kind: "el" })} snap={snapOn} guideLines={guideLines} say={say} />}
              {rulersOn && <Rulers W={W} H={H} scale={viewScale} guideLines={guideLines} setGuideLines={setGuideLines} />}
              {editOn && !tilted && <LayerOverlay L={L} t={t} sel={sel2d} setSel={(x) => { setSel2d(x); if (x) { setSelEl(""); setSide("props"); } }} multi={chosen} setMulti={setMulti} W={W} H={H} passThrough pathFor={pathFor} snap={snapOn} others={boxes} onMenu={(x, y, lid) => setMenu({ x, y, id: lid })} view={viewScale} />}
              {mode === "check" && <CheckLayer notes={toCheck} seek={seek} update={async (n: Json, p: Json) => { await tool("hub_note_update", { film: id, id: n.id, ...p }); load(); }} done={() => setMode("live")} />}
            </>
          )}
        </Viewer>
        {scopes && !watch && <Scopes film={id} t={t} playing={playing} close={() => setScopes(false)} source={(w, h) => (page.current ? page.current.shot(w, h) : Promise.resolve(null))} />}
        {scanning && info && <iframe ref={scanFrame} key={scanKey} src={`${filmUrl(info.url)}?r=${rev}&scan=1`} sandbox={FILM_SANDBOX} onLoad={onScanLoad} title="scan" aria-hidden tabIndex={-1} style={{ position: "fixed", left: -20000, top: 0, width: W, height: H, border: 0, visibility: "hidden", pointerEvents: "none" }} />}
        <div id="note-host" style={{ width: "100%", maxWidth: 680 }} />
        {!ready && !watch && <div className="muted" style={{ fontSize: 12 }}>{pageErr ? <span className="err">{pageErr}</span> : tx("Loading the page")}</div>}
        {ready && pageErr && <div className="err" style={{ fontSize: 12 }}>{pageErr}</div>}
        {info.code === "cpp" && <CppBar film={id} b={info.cpp_build} say={say} done={load} />}
        {still && <PageBar pages={PAGES} page={Math.min(PAGES - 1, Math.floor(t))} go={(i) => { setPlaying(false); seek(i + 0.5); }} design={id} say={say} busy={!!busy} />}
        {cpt ? <div className="ws-view">{tpNote}<span className="tl-sep" />{tpPill}</div> : <div className="transport">{!still && tpPlay}{tpNote}{tpView}</div>}
        {board && !watch && info && <div className={cpt ? "ws-board" : undefined} style={cpt ? undefined : { display: "contents" }}>{cpt && <button className="btn icon sm ghost ws-board-x" title={tx("Close the thumbnails (B)")} onClick={() => setBoard(false)}><X /></button>}<Storyboard url={info.url} rev={rev} lang={viewLang?.code || ""} W={W} H={H} dur={DUR} scenes={scenesRef.current} t={t} seek={(x) => { setPlaying(false); seek(x); }} /></div>}
        {frames.font}
        {keysOpen && <Shortcuts close={() => setKeysOpen(false)} />}
        {info.audio && <audio ref={audio} src={fileUrl(info.audio, audioV)} preload="auto" />}
      </div>

      {!pane.r && (
        <div className="ed-right prail">
          <button className="prail-b" title={tx("Show the right panel")} onClick={() => flip("r")}><PanelRightOpen /></button>
          <span className="prail-sep" />
          {SIDE_TABS.map(([k, l, I]) => <button key={k} className={`prail-b ${side === k ? "on" : ""}`} title={l} onClick={() => showSide(k)}><I /></button>)}
        </div>
      )}
      <div ref={edR} className={`ed-right${floatR ? " ws-floating" : ""}${stack ? " ws-stack-r" : ""}`} style={{ padding: 0, gap: 0, overflow: "hidden", display: pane.r ? undefined : "none", ...(floatR ? dock.style("dir") : {}) }}>
        {floatR && <BarLoose side="dir" name={tx("Right panel")} dock={dock} panel={() => edR.current} />}
        <div className="tabs side-tabs">
          {!vert && !expanded && !floatR && <button className="tabs-x" title={tx("Let this panel float over the editor (the frame gets its room)")} onClick={() => dock.loose("dir")}><PictureInPicture2 /></button>}
          {!vert && !expanded && !floatR && pane.l && <button className={`tabs-x${stack ? " on" : ""}`} title={stack ? tx("Put the left panel back on the left") : tx("Stack the panels on the right (the frame gets the left column)")} onClick={dock.stack}><PanelsRightBottom /></button>}
          <button className="tabs-x" title={tx("Hide the right panel (Ctrl+\\ hides both)")} onClick={() => flip("r")}><PanelRightClose /></button>
          {SIDE_TABS.map(([k, l, I]) => (
            <button key={k} className={side === k ? "on" : ""} title={l} onClick={() => setSide(k)}><I className="tab-i" /><span className="tab-l">{l}</span></button>
          ))}
        </div>
        <div className="side-body">
        {side === "post" && still && <PostPanel design={id} say={say} />}
        {side === "exports" && still && <ExportsPanel design={id} rev={exportRev} say={say} />}
        {side === "langs" && <LangsPanel film={id} reg={reg} scanning={scanning} t={t} seek={(x) => { setPlaying(false); seek(x); }} say={say} view={viewLang} setView={setViewLang} run={run} copy={copy} />}
        {side === "ai" && <FilmAssistant id={id} dir={info.dir} t={t} fps={FPS} sel={selEl} run={run} busy={!!busy} say={say} />}
        {side === "sound" && <Mixer clips={clips} sound={soundCfg} t={t} playing={playing} modifyClips={saveClips} dur={DUR} seek={(x) => { setPlaying(false); seek(x); }} set={saveSound} match={async () => {
          // every sound with a kind to its kind's target
          const added = await Promise.all(clips.map(async (c) => { const g = await gainEqual(c, soundCfg); return g == null || Math.abs(g - (c.gain || 0)) < 0.1 ? c : { ...c, gain: g }; }));
          const n = added.filter((c, i) => c !== clips[i]).length;
          if (n) saveClips(added);
          say(n ? tx("{0} sounds brought to the target of their kind", n) : tx("All the sounds are already at their target"));
        }} />}
        {side === "sound" && (() => { const k = clips.findIndex((c, i) => `c:${c.id || i}` === selTrack); return k >= 0 ? <SoundEssential clip={clips[k]} clips={clips} sound={soundCfg} change={(p) => saveClips(clips.map((x, i) => (i === k ? { ...x, ...p } : x)))} /> : null; })()}
        {side === "sound" && (() => { const k = clips.findIndex((c, i) => `c:${c.id || i}` === selTrack); return k >= 0 && kindOf(clips[k]) === "voice" ? <VoiceReady key={clips[k].id || k} clip={clips[k]} k={k} clips={clips} save={saveClips} seek={(x) => { setPlaying(false); seek(x); }} play={() => setPlaying(true)} say={say} /> : null; })()}
        {side === "sound" && <ReportSound film={id} latest={latest} say={say} />}
        {side === "sound" && <SoundPanel film={id} t={t} range={range} say={say} rev={audioV} sel={selTrack.startsWith("c:") ? selTrack.slice(2) : ""} seek={(x) => { setPlaying(false); seek(x); }} onApplied={() => { setAudioV(Date.now()); load(); }} />}
        {side === "props" && chosen.length > 1 && <MultiInspector L={L} ids={chosen} t={t} W={W} H={H} dur={DUR} select={(ids) => select(ids)} />}
        {side === "props" && chosen.length <= 1 && one && <LayerInspector L={L} id={one.id} t={t} W={W} H={H} dur={DUR} seek={(x) => { setPlaying(false); seek(x); }} pathFor={pathFor} setPathFor={setPathFor} puppetInfo={puppetInfo} onLipsync={lip} say={say} select={(ids) => select(ids)} />}
        {side === "props" && !one && selEl && <ElementPanel id={selEl} box={boxes.find((b) => b.id === selEl)} reg={reg.find((r) => r.id === selEl)} all={reg.filter((r) => !r.id.includes("~")).map((r) => ({ id: r.id, label: r.label || r.id }))} boxOf={(i) => boxes.find((b) => b.id === i)} E={E} t={t} W={W} H={H} close={() => setSelEl("")} seek={(x) => { setPlaying(false); seek(x); }} />}
        {side === "props" && !one && selEl && (() => {
          const b = boxes.find((x) => x.id === selEl);
          if (b?.kind === "puppet") return <PuppetFields info={puppetInfo(b.puppet || "")} params={E.edits[selEl]?.params ?? b.params ?? {}} states={E.edits[selEl]?.states ?? b.states ?? []} localT={b.pt ?? 0} onParams={(params) => E.set(selEl, { params })} onStates={(states) => E.set(selEl, { states })} onLipsync={lip} />;
          return <button className="btn sm" onClick={() => navigator.clipboard.writeText(tx("In the film \"{0}\" in Linnea, turn the element \"{1}\" (id {2}) into a puppet: save its drawing code to the library with puppet_save (things that may change, like colour or text, become params; if it animates, make it a rich puppet with states), draw it in the film with KE.puppet, keep the current edits, then hub_live.", id, b?.label || selEl, selEl)).then(() => say(tx("Message for Claude copied")))}>{tx("Have Claude make it a puppet")}</button>;
        })()}
        {side === "props" && !one && !selEl && !still && <FilmSummary info={info} W={W} H={H} fps={FPS} duration={DUR} scenes={scenesRef.current.length} elements={reg.filter((r) => !r.id.includes("~")).length} layers={L.items.length}
          clips={clips} notes={openNotes.length} version={latest} background={() => (page.current ? page.current.pixel(2, 2).then((d) => (d ? "#" + d.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase() : "")) : Promise.resolve(""))}
          hints={<div className="kv tips">
              <span className="kbd">A</span><span>{tx("Add a title, shape, picture or puppet")}</span>
              <span className="kbd">Shift</span><span>{tx("Click to select several")}</span>
              <span className="kbd">S</span><span>{tx("Split the selected layer at the playhead")}</span>
              <span className="kbd">Ctrl K</span><span>{tx("Every command, by name")}</span>
              <span className="kbd">G</span><span>{tx("Safe areas and thirds")}</span>
            </div>} />}
        {side === "props" && !one && !selEl && still && (
          <div className="stack empty-props">
            <MousePointerClick size={28} style={{ color: "var(--text-3)" }} />
            <p style={{ margin: 0 }}>{tx("Select something on the frame, in Layers or on the timeline to change it here.")}</p>
            <div className="kv tips">
              <span className="kbd">A</span><span>{tx("Add a title, shape, picture or puppet")}</span>
              <span className="kbd">Shift</span><span>{tx("Click to select several")}</span>
              <span className="kbd">S</span><span>{tx("Split the selected layer at the playhead")}</span>
              <span className="kbd">Ctrl K</span><span>{tx("Every command, by name")}</span>
              <span className="kbd">G</span><span>{tx("Safe areas and thirds")}</span>
            </div>
            <button className="btn sm" onClick={askEditable}>{tx("Have Claude make everything editable")}</button>
          </div>
        )}
        {side === "versions" && <>
        <Versions film={id} say={say} versions={versions} watch={watch} setWatch={setWatch} />
        <Cleanup film={id} say={say} />
        <div className="stack" style={{ gap: 8 }}>
          <h2>{tx("Working with Claude")}</h2>
          <p className="sec" style={{ fontSize: 12, lineHeight: "18px" }}>{tx("Just tell Claude Code \"in Linnea, in the film")} {info.title} {tx("change this\"; the preview reloads when the change is saved. To point at a place in the frame, draw with")} <b>N</b> {tx("and leave a note; you can also capture a moment or a range (Shift-drag on the timeline) and paste it.")}</p>
          <div className="kv">
            <span>{tx("Page")}</span><span className="num" style={{ color: "var(--text-2)" }}>{info.page}</span>
            <span>{tx("Sound")}</span><span className="num" style={{ color: "var(--text-2)" }}>{info.audio ? info.audio.split("/").slice(-2).join("/") : "yok"}</span>
            <span>{tx("Chunks")}</span><span className="num" style={{ color: "var(--text-2)" }}>{info.chunks} × {Math.round(info.chunk_frames / FPS * 10) / 10} {tx("s")}</span>
          </div>
          <button className="btn sm" onClick={() => copy(tx("claude: open the film \"{0}\" ({1}) in Linnea: look at its state with hub_project and hub_live.", info.title, id), tx("Copied"))}><Copy />{tx("Introduce the film to Claude")}</button>
        </div>
        </>}
        </div>
      </div>

      <div className={`dock${(vert || meterOn) && info.audio && pane.tl ? " ws-with-meter" : ""}`}>
        {vert && <Tools current={mode === "note" ? "note" : currentTool} get={(f) => toolAct.current(f)} vars={toolVar} getVar={(f, k) => { setToolVar({ ...toolVar, [f]: k }); setTimeout(() => toolAct.current(f)); }} />}
        <FilmTimeline key={"tl" + tlKey} beats={beats?.times || []} markers={markers} setMarkers={setMarkers} dur={DUR} fps={FPS} t={t} seek={(x: number) => { setPlaying(false); seek(x); listen(x); }} scenes={scenes.length ? scenes : info.scenes || []} notes={notes} range={range} setRange={setRange} changed={latest?.changedRanges || []} chunks={chunks} chunkSec={info.chunk_frames / FPS} lanes={lanes}
          tabs={!still && <span className="seg ws-tl-tabs">{([["tl", tx("Timeline")], ["mov", tx("Motion editor")]] as const).map(([k, l]) => <button key={k} className={tabTl === k ? "on" : ""} title={k === "mov" ? tx("Motion editor: the keys of the chosen element as curves") : tx("Timeline")} onClick={() => { setTabTl(k); if (!pane.tl) flip("tl"); }}>{l}</button>)}</span>}
          swap={!still && tabTl === "mov" ? (() => {
            // a layer in the motion editor: its x / y are the editor's X / Y (dx / dy), and back
            const layer = !selEl && chosen.length === 1 ? L.items.find((x: Json) => x.id === chosen[0]) : null;
            if (layer) {
              const ida = (k: Json) => { const { x, y, ...o } = k; return { ...o, ...(x !== undefined ? { dx: x } : {}), ...(y !== undefined ? { dy: y } : {}) }; };
              const goBack = (k: Json) => { const { dx, dy, ...o } = k; return { ...o, ...(dx !== undefined ? { x: dx } : {}), ...(dy !== undefined ? { y: dy } : {}) }; };
              const eL: Json = { dx: layer.x || 0, dy: layer.y || 0, rot: layer.rot, scale: layer.scale, opacity: layer.opacity, keys: layer.keys?.length ? layer.keys.map(ida) : undefined };
              const comp = (p: Json) => {
                const q: Json = { ...layer };
                for (const [k, v] of Object.entries(p)) {
                  if (k === "keys") { if (v && (v as Json[]).length) q.keys = (v as Json[]).map(goBack); else delete q.keys; continue; }
                  const kk = k === "dx" ? "x" : k === "dy" ? "y" : k;
                  if (v === undefined) { if (kk === "x" || kk === "y") q[kk] = 0; else delete q[kk]; } else q[kk] = v;
                }
                return q;
              };
              return <EditorMotion id={layer.id} label={layer.label || layer.text || layer.kind} e={eL}
                set={(p) => L.update(L.items.map((x: Json) => (x.id === layer.id ? comp(p) : x)))}
                preview={(keys) => L.preview(L.items.map((x: Json) => (x.id === layer.id ? comp({ keys }) : x)))} t={t} seek={(x) => { setPlaying(false); seek(x); }}
                t0={layer.t0 ?? 0} t1={layer.t1 ?? 0} dur={DUR} fps={FPS} />;
            }
            const r = reg.find((x) => x.id === selEl); const e = E.edits[selEl] || {};
            return <EditorMotion id={selEl} label={boxes.find((b) => b.id === selEl)?.label || r?.label || selEl} e={e} set={(p) => E.set(selEl, p)}
              preview={(keys) => { E.preview({ ...E.edits, [selEl]: { ...e, keys } }); }} t={t} seek={(x) => { setPlaying(false); seek(x); }}
              t0={e.t0 ?? r?.t0 ?? 0} t1={e.t1 ?? r?.t1 ?? 0} dur={DUR} fps={FPS} />; })() : null}
          playing={playing} snapOn={snapOn} setSnapOn={setSnapOn} open={pane.tl} setOpen={() => flip("tl")}
          frames={still ? null : { shots: frames.shots, working: frames.working, mode: modeQ, setMode: setModeQ, W, H }}
          groupActs={{
            ...actionsOfGroups(lanes, E.edits, E.update, (ids, hidden) => { if (hidden && !window.confirm(tx("Delete all {0} elements? They leave the picture and the lists; the code is not touched, and Layers › Deleted brings them back.", ids.length))) return; E.update(hideThenDeleteEls(E.edits, ids).edits); }),
            elements: (() => { const ids = reg.filter((r) => !E.edits[r.id]?.deleted).map((r) => r.id); const hidden = ids.length > 0 && ids.every((x) => E.edits[x]?.hidden);
              return { hidden, eye: () => E.update({ ...E.edits, ...Object.fromEntries(ids.map((x) => [x, { ...(E.edits[x] || {}), hidden: !hidden }])) }),
                trash: () => { if (hidden && !window.confirm(tx("Delete all {0} elements? They leave the picture and the lists; the code is not touched, and Layers › Deleted brings them back.", ids.length))) return; E.update(hideThenDeleteEls(E.edits, ids).edits); } }; })(),
            layers: (() => { const ids = L.items.map((x) => x.id); const hidden = ids.length > 0 && L.items.every((x) => x.hidden);
              return { hidden, eye: () => L.update(L.items.map((x) => ({ ...x, hidden: !hidden || undefined }))),
                trash: () => { if (hidden && !window.confirm(tx("Delete all {0} layers? (Ctrl+Z brings them back)", ids.length))) return; const r = hideThenRemove(L.items, ids); L.update(r.items); if (r.removed) select([]); } }; })(),
          }}
          tools={<>
            {cpt && <>{tpPlay}<span className="tl-sep" /></>}
            <button className="btn sm ghost" title={tx("Split the selected layer at the playhead (S)")} disabled={!one || t <= one.t0 || t >= one.t1} onClick={() => { const r = split(L.items, one!.id, t); if (r.id) { L.update(r.items); select([r.id]); } }}><Scissors /><span className="ws-tlb">{tx("Split")}</span></button>
            <button className="btn sm ghost" title={`${tx("Start here")} (Alt+[)`} disabled={!chosen.length} onClick={() => L.update(trim(L.items, chosen, t, "start"))}><ArrowLeftToLine /><span className="ws-tlb">{tx("Start here")}</span></button>
            <button className="btn sm ghost" title={`${tx("End here")} (Alt+])`} disabled={!chosen.length} onClick={() => L.update(trim(L.items, chosen, t, "end"))}><ArrowRightToLine /><span className="ws-tlb">{tx("End here")}</span></button>
            <span className="tl-sep" />
            <button className="btn sm ghost" title={tx("Range starts here (I)")} onClick={() => setRange((r) => [t, Math.max(t + 1 / FPS, r ? r[1] : DUR)])}>I</button>
            <button className="btn sm ghost" title={tx("Range ends here (O)")} onClick={() => setRange((r) => [Math.min(r ? r[0] : 0, t - 1 / FPS), t])}>O</button>
            <span className="tl-sep" />
            <button className="btn sm ghost" title={beats ? tx("{0} BPM: bars snap to the beats. Click to listen again", beats.bpm) : tx("Find the beat of the film's music: the beats show on the ruler, bars snap to them, and layers can be cut on the beat (right-click)")} onClick={findBeats}><MusicIcon /><span className="ws-tlb">{beats ? `${Math.round(beats.bpm)} BPM` : tx("Beats")}</span></button>
            <button className="btn sm ghost" title={tx("Captions from the film's voice, one layer per phrase, word by word")} onClick={captions}><CaptionsIcon /><span className="ws-tlb">{tx("Captions")}</span></button>
            <button className={`btn sm ${narrate ? "" : "ghost"}`} title={tx("Record the narration from the playhead, with the microphone")} onClick={() => setNarrate(!narrate)}><Mic /><span className="ws-tlb">{tx("Narrate")}</span></button>
            <button className={`btn sm ${voiceOver ? "" : "ghost"}`} title={tx("A voice-over from a script: each line spoken by a voice and placed on the timeline")} onClick={() => setVoiceOver(!voiceOver)}><AudioLines /><span className="ws-tlb">{tx("Voice-over")}</span></button>
            {!vert && info.audio && <button className={`btn icon sm ${meterOn ? "" : "ghost"}`} style={meterOn ? { color: "var(--accent)" } : undefined} title={tx("Sound meter (loudness, target {0} LUFS)", -14)} onClick={() => setMeterOn(!meterOn)}><Gauge /></button>}
          </>} />
        {(vert || meterOn) && info.audio && pane.tl && <Meter audio={audio} t={t} playing={playing} />}
      </div>
      <BarStatus hint={hintOf({ currentTool, mode, chosen: !!(selEl || chosen.length) })} msg={wsMsg.s ? wsMsg.s + (hist.current.past.length ? " · " + tx("Ctrl+Z undoes") : "") : ""} busy={busy}
        dir={`${tc(t, FPS)} · ${tx("frame")} ${Math.round(t * FPS)} · ${Math.round(viewScale * 100)}% · ${W}×${H}`} info={infoSel()} />
      {menu && <Menu x={menu.x} y={menu.y} items={menu.kind === "el" ? elOps(menu.id) : menu.kind === "sound" ? soundOps(menu.id) : layerOps(chosen.includes(menu.id) ? chosen : [menu.id])} close={() => setMenu(null)} />}
      {palette && <Palette commands={commandsAll} close={() => setPalette(false)} />}
      {shortcutsOn && <EditorShortcuts commands={commandsAll.filter((c) => c.id !== "shortcuts")} close={() => setShortcutsOn(false)} />}
    </div>
  );
}

/** Where the film paints outside every element, at an audited second: red, so it can be found. */
function LooseBoxes({ W, H, boxes }: { W: number; H: number; boxes: number[][] }) {
  const lw = Math.max(2, W / 400);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {boxes.map((b, i) => <rect key={i} x={b[0]} y={b[1]} width={b[2]} height={b[3]} fill="rgba(229,72,77,0.12)" stroke="#e5484d" strokeWidth={lw} strokeDasharray={`${lw * 4} ${lw * 3}`} />)}
    </svg>
  );
}

/** Safe areas (action 93 %, title 90 %, and the 9:16 social UI band) or the rule of thirds, over the frame. */
function FrameGuides({ W, H, kind }: { W: number; H: number; kind: "safe" | "thirds" }) {
  const lw = Math.max(1, W / 900);
  const st = { stroke: "rgba(255,255,255,.55)", strokeWidth: lw, fill: "none" } as const;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {kind === "thirds" ? (
        <>
          {[1, 2].map((i) => <line key={"v" + i} x1={(W * i) / 3} x2={(W * i) / 3} y1={0} y2={H} {...st} />)}
          {[1, 2].map((i) => <line key={"h" + i} y1={(H * i) / 3} y2={(H * i) / 3} x1={0} x2={W} {...st} />)}
        </>
      ) : (
        <>
          <rect x={W * 0.035} y={H * 0.035} width={W * 0.93} height={H * 0.93} {...st} strokeDasharray={`${lw * 8} ${lw * 6}`} />
          <rect x={W * 0.05} y={H * 0.05} width={W * 0.9} height={H * 0.9} {...st} />
          {H > W && <rect x={0} y={H * 0.8} width={W} height={H * 0.2} fill="rgba(255,80,120,.10)" stroke="none" />}
          {H > W && <rect x={W * 0.86} y={H * 0.45} width={W * 0.14} height={H * 0.35} fill="rgba(255,80,120,.10)" stroke="none" />}
          <line x1={W / 2 - lw * 12} x2={W / 2 + lw * 12} y1={H / 2} y2={H / 2} {...st} />
          <line y1={H / 2 - lw * 12} y2={H / 2 + lw * 12} x1={W / 2} x2={W / 2} {...st} />
        </>
      )}
    </svg>
  );
}

/** Lines of a and b as a short diff: only the changed stretches, with two lines around each. */
function lineDiff(a: string, b: string): { t: " " | "+" | "-" | "…"; s: string }[] {
  const A = a.split("\n"), B = b.split("\n");
  let p = 0;
  while (p < A.length && p < B.length && A[p] === B[p]) p++;
  let q = 0;
  while (q < A.length - p && q < B.length - p && A[A.length - 1 - q] === B[B.length - 1 - q]) q++;
  const a2 = A.slice(p, A.length - q), b2 = B.slice(p, B.length - q);
  const n = a2.length, m = b2.length;
  const out: { t: " " | "+" | "-" | "…"; s: string }[] = A.slice(Math.max(0, p - 2), p).map((s) => ({ t: " ", s }));
  if (n * m > 4_000_000) {
    out.push(...a2.map((s) => ({ t: "-" as const, s })), ...b2.map((s) => ({ t: "+" as const, s })));
  } else {
    const L = new Uint32Array((n + 1) * (m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * (m + 1) + j] = a2[i] === b2[j] ? L[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(L[(i + 1) * (m + 1) + j], L[i * (m + 1) + j + 1]);
    let i = 0, j = 0, same: string[] = [];
    const flush = () => { if (same.length > 5) out.push(...same.slice(0, 2).map((s) => ({ t: " " as const, s })), { t: "…", s: tx("{0} lines unchanged", same.length - 4) }, ...same.slice(-2).map((s) => ({ t: " " as const, s }))); else out.push(...same.map((s) => ({ t: " " as const, s }))); same = []; };
    while (i < n || j < m) {
      if (i < n && j < m && a2[i] === b2[j]) { same.push(a2[i]); i++; j++; }
      else { flush(); if (j < m && (i >= n || L[i * (m + 1) + j + 1] >= L[(i + 1) * (m + 1) + j])) { out.push({ t: "+", s: b2[j] }); j++; } else { out.push({ t: "-", s: a2[i] }); i++; } }
    }
    flush();
  }
  out.push(...A.slice(A.length - q, Math.min(A.length, A.length - q + 2)).map((s) => ({ t: " " as const, s })));
  return out;
}

function DiffView({ files, close }: { files: Json[]; close: () => void }) {
  return (
    <div className="card" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="rowx"><b className="grow" style={{ fontWeight: 500, fontSize: 12 }}>{tx("Changes")}</b><button className="btn icon sm ghost" onClick={close}><X /></button></div>
      {files.map((f) => (
        <div key={f.path} className="stack" style={{ gap: 4 }}>
          <span className="num" style={{ fontSize: 11 }}>{f.path}{f.existed ? "" : tx(" (new file)")}</span>
          <pre style={{ margin: 0, maxHeight: 320, overflow: "auto", fontSize: 11, lineHeight: "16px", background: "var(--sunken)", borderRadius: 6, padding: 6 }}>
            {lineDiff(f.before || "", f.after || "").map((l, i) => (
              <div key={i} style={{ whiteSpace: "pre", color: l.t === "+" ? "var(--good)" : l.t === "-" ? "var(--bad)" : l.t === "…" ? "var(--text-3)" : "var(--text-2)" }}>{l.t === "…" ? `   ⋯ ${l.s}` : `${l.t} ${l.s}`}</div>
            ))}
          </pre>
        </div>
      ))}
    </div>
  );
}

/** A film written in C++: how its last build went, and what to do when it did not (fix the code, get a compiler,
 *  or allow a film that was made on another computer, which runs its code as a program here). */
function CppBar({ film, b, say, done }: { film: string; b: Json | null; say: (s: string) => void; done: () => void }) {
  const [busy, setBusy] = useState("");
  const go = async (label: string, name: string, args: Json) => {
    setBusy(label);
    try {
      const r = await runJob(name, args, () => {});
      const ok = name === "setup_tools" || r?.build?.ok;
      say(ok ? tx("Done: {0}", label) : (r?.build?.error || "").split("\n")[0]);
    } catch (e: any) { say(e.message); }
    setBusy("");
    done();
  };
  if (!b) return <div className="muted" style={{ fontSize: 12 }}>{tx("C++ film: building film.cpp")}</div>;
  if (b.ok) {
    return (
      <div className="muted" style={{ fontSize: 12, display: "flex", gap: 10, alignItems: "center" }}>
        <span>{tx("C++ film: built with {0} in {1} s, {2} elements", b.compiler || "C++", ((b.ms || 0) / 1000).toFixed(1), b.elements ?? 0)}</span>
        <button className="btn sm ghost" disabled={!!busy} onClick={() => go(tx("Build film.cpp"), "hub_cpp_build", { film })}>{busy || tx("Build again")}</button>
      </div>
    );
  }
  const first = String(b.error || "").split("\n").slice(0, 8).join("\n");
  return (
    <div className="warn" style={{ fontSize: 12, maxWidth: 760, whiteSpace: "pre-wrap" }}>
      <b>{b.untrusted ? tx("This C++ film was made on another computer.") : b.no_compiler ? tx("No C++ compiler on this computer.") : b.stage === "run" ? tx("film.cpp stopped while drawing:") : tx("film.cpp does not build:")}</b>
      {b.untrusted ? <div>{tx("Building it runs its code as a program on this computer, with your rights. Build it only if you trust where it came from.")}</div>
        : b.no_compiler ? <div>{tx("Download zig (about 100 MB; its first build takes a few minutes), or install Visual Studio's C++, MSYS2's g++ or LLVM.")}</div>
        : <div className="num" style={{ marginTop: 4 }}>{first}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
        {b.untrusted && <button className="btn sm" disabled={!!busy} onClick={() => go(tx("Build and run it"), "hub_cpp_build", { film, allow: true })}>{busy || tx("Build and run it")}</button>}
        {b.no_compiler && <button className="btn sm" disabled={!!busy} onClick={async () => { await go(tx("Download zig"), "setup_tools", { what: ["cpp"] }); await go(tx("Build film.cpp"), "hub_cpp_build", { film }); }}>{busy || tx("Download zig")}</button>}
        {!b.untrusted && !b.no_compiler && <button className="btn sm ghost" disabled={!!busy} onClick={() => go(tx("Build film.cpp"), "hub_cpp_build", { film })}>{busy || tx("Build again")}</button>}
      </div>
    </div>
  );
}

/** Change the film in plain words: the configured model edits film.js, checks the page and looks at its frames.
 *  Its steps show while it works; every request can be looked at as a diff and taken back. */
function FilmAssistant({ id, dir, t, fps, sel, run, busy, say }: Json) {
  const s = useLoad(() => tool("settings"), []);
  const [prompt, setPrompt] = useState("");
  const [hist, setHist] = useState<Json[]>([]);
  const [live, setLive] = useState<Json | null>(null);
  const [diff, setDiff] = useState<Json[] | null>(null);
  const off = !!s.data && (s.data.llm?.provider || "none") === "none";
  const loadHist = () => fetchJson(`${dir}/.videohub/assistant.json`).then((h) => setHist(Array.isArray(h) ? h : []));
  useEffect(() => { loadHist(); }, [dir, busy]);
  // while a request runs, the steps it takes come from the file the assistant writes as it goes
  useEffect(() => {
    if (!busy) return;
    let stop = false;
    const tick = async () => {
      const l = await fetchJson(`${dir}/.videohub/assistant-live.json`);
      if (stop) return;
      setLive(l?.running ? l : null);
      setTimeout(tick, 700);
    };
    tick();
    return () => { stop = true; setLive(null); };
  }, [busy, dir]);
  const send = async () => {
    const q = prompt.trim();
    if (!q) return;
    const r = await run(tx("Assistant working"), "hub_ask", { prompt: q, t, ...(sel ? { element: sel } : {}) });
    if (r) setPrompt("");
    loadHist();
  };
  const undo = (h: Json, latest: boolean) => {
    if (!window.confirm(latest ? tx("Undo this request's changes?") : tx("Return the film to how it was before this request? Changes from later requests are undone too."))) return;
    tool("hub_restore", { film: id, since: h.since, action: "undo" }).then(() => { say(tx("Undone; the preview reloads")); setDiff(null); loadHist(); }).catch((e) => say(e.message));
  };
  const showDiff = (h: Json) => tool("hub_restore", { film: id, since: h.since, action: "diff" }).then((r) => setDiff(r.files || [])).catch((e) => say(e.message));
  const list = hist.slice().reverse();
  const latest = list.find((h) => h.since && h.changed?.length && !h.undone);
  const lastImg = live ? [...(live.steps || [])].reverse().find((x: Json) => x.image)?.image : null;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <h2>{tx("Film assistant")}</h2>
      {off && <div className="warn">{tx("No model chosen: pick Claude, OpenAI or a local server in Settings > Assistant.")}</div>}
      <p className="sec" style={{ fontSize: 12, lineHeight: "18px" }}>{tx("Say what should change. The assistant reads and edits film.js, checks the page and looks at the frames it changed; the preview reloads by itself. The second on screen")}{sel ? tx(" and the selected element") : ""} {tx("are added to the request. It remembers recent requests and never renders.")}</p>
      <textarea className="input" style={{ fontFamily: "var(--font)", fontSize: 13 }} rows={3} placeholder={tx("Make the title yellow and slide it up at 2 s")} value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && !busy && !off && send()} />
      <div className="rowx">
        <span className="grow muted num" style={{ fontSize: 12 }}>{tc(t, fps)}{sel ? ` · ${sel}` : ""}</span>
        <button className="btn sm primary" disabled={!prompt.trim() || busy || off} onClick={send}><SendHorizontal />{tx("Send")}</button>
      </div>
      {live && (
        <div className="card" style={{ padding: 10, fontSize: 12, lineHeight: "18px", display: "flex", flexDirection: "column", gap: 4 }}>
          <b style={{ fontWeight: 500 }}>{live.prompt}</b>
          {(live.steps || []).map((x: Json, i: number) => (
            <div key={i} className="rowx" style={{ gap: 6 }}>
              <span style={{ width: 12, color: x.error ? "var(--bad)" : i === live.steps.length - 1 ? "var(--accent-ink)" : "var(--good)" }}>{x.error ? "✕" : i === live.steps.length - 1 ? "›" : "✓"}</span>
              <span className="grow">{x.text}{x.note ? <span className="muted"> · {x.note}</span> : null}{x.error ? <span className="err"> · {x.error}</span> : null}</span>
            </div>
          ))}
          {!(live.steps || []).length && <span className="muted">{tx("Thinking…")}</span>}
          {lastImg && <img src={fileUrl(lastImg, (live.steps || []).length)} alt="" style={{ width: "100%", borderRadius: 6, marginTop: 4, background: "#000" }} />}
        </div>
      )}
      {diff && <DiffView files={diff} close={() => setDiff(null)} />}
      {list.map((h, i) => (
        <div key={h.ts || i} className="card" style={{ padding: 10, fontSize: 12, lineHeight: "18px", opacity: h.undone ? 0.6 : 1 }}>
          <b style={{ fontWeight: 500 }}>{h.q}</b>
          <div className="sec" style={{ whiteSpace: "pre-wrap", marginTop: 6 }}>{h.a}</div>
          {h.changed?.length > 0 && <div className="muted num" style={{ marginTop: 6 }}>{tx("Changed:")} {h.changed.join(", ")}</div>}
          {h.undone && <span className="tag" style={{ marginTop: 6, display: "inline-block" }}>{tx("Undone")}</span>}
          {h.since && h.changed?.length > 0 && !h.undone && (
            <div className="rowx" style={{ marginTop: 6 }}>
              <button className="btn sm ghost" onClick={() => showDiff(h)}>{tx("Show diff")}</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => undo(h, h === latest)}><Undo2 />{h === latest ? tx("Undo") : tx("Return to before this request")}</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** The frame, fitted to the space (zoom 0) or at a set zoom (1 = one frame pixel per screen pixel), scrolling
 *  when it is bigger. Ctrl + wheel zooms around the pointer, the middle button drags it around. */
function Viewer({ W, H, children, zoom = 0, setZoom, onScale, currentTool = "selection", turn = 0, mirror = false }: { W: number; H: number; children: any; zoom?: number; setZoom?: (z: number) => void; onScale?: (s: number) => void; currentTool?: string; turn?: number; mirror?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.3);
  // the view can be turned (90° steps) or mirrored, only to look at the picture with fresh eyes
  const ofSide = turn % 180 !== 0;
  useEffect(() => {
    const ro = new ResizeObserver((e) => {
      const r = e[0].contentRect;
      setFit(Math.max(0.05, Math.min(r.width / (ofSide ? H : W), r.height / (ofSide ? W : H))));
    });
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [W, H, ofSide]);
  const s = zoom > 0 ? zoom : fit;
  useEffect(() => onScale?.(s), [s]);
  const anchor = useRef<{ fx: number; fy: number; mx: number; my: number } | null>(null);
  // the frame point in the middle of the view, kept as the view scrolls: a zoom from the menu or the keys
  // keeps it there; a zoom with the wheel keeps the point under the pointer
  const mid = useRef({ fx: W / 2, fy: H / 2 });
  const onScroll = () => { const el = box.current; if (!el) return; const m = el.firstElementChild as HTMLElement; mid.current = { fx: (el.scrollLeft + el.clientWidth / 2 - m.offsetLeft) / s, fy: (el.scrollTop + el.clientHeight / 2 - m.offsetTop) / s }; };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const a = anchor.current || { ...mid.current, mx: el.clientWidth / 2, my: el.clientHeight / 2 };
    anchor.current = null;
    const m = el.firstElementChild as HTMLElement;
    el.scrollLeft = m.offsetLeft + a.fx * s - a.mx;
    el.scrollTop = m.offsetTop + a.fy * s - a.my;
  }, [s]);
  useEffect(() => {
    const el = box.current;
    if (!el || !setZoom) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(), m = el.firstElementChild as HTMLElement;
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      anchor.current = { fx: (el.scrollLeft + mx - m.offsetLeft) / s, fy: (el.scrollTop + my - m.offsetTop) / s, mx, my };
      setZoom(Math.max(0.05, Math.min(8, s * Math.exp(-e.deltaY * 0.0025))));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const pan = (e: React.PointerEvent) => {
    if (!(e.button === 1 || (e.button === 0 && currentTool === "mao")) || !box.current) return;
    e.preventDefault();
    const el = box.current, x0 = e.clientX, y0 = e.clientY, l0 = el.scrollLeft, t0 = el.scrollTop;
    const mv = (ev: PointerEvent) => { el.scrollLeft = l0 - (ev.clientX - x0); el.scrollTop = t0 - (ev.clientY - y0); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };
  return (
    <div ref={box} className="ws-viewer" onPointerDown={pan} onScroll={onScroll} style={{ flex: 1, minHeight: 0, width: "100%", display: "flex", overflow: zoom > 0 ? "auto" : "hidden", cursor: currentTool === "mao" ? "grab" : undefined }}>
      <div className="ws-turn" style={{ width: (ofSide ? H : W) * s, height: (ofSide ? W : H) * s, flex: "0 0 auto", margin: "auto", position: "relative" }}>
      <div className="monitor" style={{ width: W * s, height: H * s, maxHeight: "none", position: "absolute", left: "50%", top: "50%",
        transform: `translate(-50%, -50%)${turn ? ` rotate(${turn}deg)` : ""}${mirror ? " scaleX(-1)" : ""}` }}>
        <div style={{ width: W, height: H, transform: `scale(${s})`, transformOrigin: "0 0", position: "absolute", left: 0, top: 0 }}>{children}</div>
        {/* with Hand or Zoom the picture's own clicks rest, so a drag moves the view and a click zooms */}
        {(currentTool === "mao" || currentTool === "zoom") && <div className={`ws-currentTool-cover ws-currentTool-${currentTool}`} onPointerDown={(e) => {
          if (currentTool !== "zoom" || e.button !== 0 || !setZoom || !box.current) return;
          e.stopPropagation();
          const el = box.current, r = el.getBoundingClientRect(), m = el.firstElementChild as HTMLElement;
          const mx = e.clientX - r.left, my = e.clientY - r.top;
          anchor.current = { fx: (el.scrollLeft + mx - m.offsetLeft) / s, fy: (el.scrollTop + my - m.offsetTop) / s, mx, my };
          setZoom(Math.max(0.05, Math.min(8, s * (e.altKey ? 1 / 1.5 : 1.5))));
        }} />}
      </div>
      </div>
    </div>
  );
}

/** the notes of this second as numbered pins on the spot they mark; a click opens the list there. */
function NotesInFrame({ notes, t, W, H, openIt }: { notes: Json[]; t: number; W: number; H: number; openIt: (n: Json) => void }) {
  const every = notes.filter((n) => Array.isArray(n.box) && ["open", "claude", "still", "fixed"].includes(n.status)).sort((a, b) => a.t - b.t);
  const here = every.filter((n) => (n.t1 ? t >= n.t - 0.05 && t <= n.t1 + 0.05 : Math.abs(t - n.t) < 0.6));
  if (!here.length) return null;
  const ui = Math.max(1, Math.min(W, H) / 540);
  return <>{here.map((n) => {
    const [x0, y0, x1, y1] = n.box, num = every.indexOf(n) + 1, color = n.status === "fixed" ? "#3fcf6a" : "#ff3b30";
    return (
      <div key={n.id} style={{ position: "absolute", left: x0, top: y0, width: Math.max(4, x1 - x0), height: Math.max(4, y1 - y0), border: `${2 * ui}px dashed ${color}`, borderRadius: 6 * ui, pointerEvents: "none", zIndex: 7 }}>
        <button className="ws-pin" title={n.text} onPointerDown={(e) => e.stopPropagation()} onClick={() => openIt(n)}
          style={{ position: "absolute", left: -14 * ui, top: -14 * ui, width: 28 * ui, height: 28 * ui, fontSize: 15 * ui, background: color, pointerEvents: "auto" }}>{num}</button>
      </div>
    );
  })}</>;
}

function NoteLayer({ W, H, t, range, fps, save, cancel }: Json) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [tool_, setTool] = useState<"pen" | "ring" | "box">("pen");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [text, setText] = useState("");
  const cur = useRef<Stroke | null>(null);
  const host = useNoteHost();
  const color = "#ff3b30";
  const lw = Math.max(4, Math.round(Math.min(W, H) / 160));
  const paint = useCallback((list: Stroke[]) => {
    const g = cv.current?.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, W, H);
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const s of list) {
      g.strokeStyle = s.color;
      g.lineWidth = lw;
      g.beginPath();
      const [a, b] = [s.pts[0], s.pts[s.pts.length - 1]];
      if (s.kind === "pen") s.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      else if (s.kind === "box") g.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      else g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(Math.abs(b[0] - a[0]) / 2, lw * 4), Math.max(Math.abs(b[1] - a[1]) / 2, lw * 4), 0, 0, Math.PI * 2);
      g.stroke();
    }
  }, [W, H, lw]);
  useEffect(() => paint(strokes), [strokes, paint]);
  const pos = (e: React.PointerEvent): [number, number] => {
    const r = cv.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const down = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    cur.current = { kind: tool_, pts: [pos(e)], color };
  };
  const move = (e: React.PointerEvent) => {
    if (!cur.current) return;
    if (cur.current.kind === "pen") cur.current.pts.push(pos(e));
    else cur.current.pts[1] = pos(e);
    paint([...strokes, cur.current]);
  };
  const up = () => {
    const s = cur.current;
    cur.current = null;
    if (!s) return;
    if (s.pts.length < 2 || (s.kind !== "pen" && Math.hypot(s.pts[1][0] - s.pts[0][0], s.pts[1][1] - s.pts[0][1]) < 6)) {
      // A click marks a spot with a ring.
      const [x, y] = s.pts[0];
      const r = Math.min(W, H) * 0.06;
      setStrokes([...strokes, { kind: "ring", pts: [[x - r, y - r], [x + r, y + r]], color }]);
    } else setStrokes([...strokes, s]);
  };
  const submit = () => {
    const pts = strokes.flatMap((s) => s.pts);
    const box = pts.length ? [Math.min(...pts.map((p) => p[0])) - lw, Math.min(...pts.map((p) => p[1])) - lw, Math.max(...pts.map((p) => p[0])) + lw, Math.max(...pts.map((p) => p[1])) + lw] : null;
    save({ t: range ? range[0] : t, t1: range ? range[1] : undefined, text, drawing: strokes.length ? cv.current!.toDataURL("image/png") : undefined, box: box || undefined });
  };
  const ui = Math.max(1, W / 900);
  return (
    <>
      <canvas ref={cv} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ position: "absolute", inset: 0, width: W, height: H, cursor: "crosshair", touchAction: "none" }} />
      {host && createPortal(<div className="card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
        <div className="rowx">
          <div className="seg">
            {([["pen", Pen, tx("Pen")], ["ring", Circle, tx("Circle")], ["box", Square, tx("Box")]] as const).map(([k, I, l]) => (
              <button key={k} className={tool_ === k ? "on" : ""} onClick={() => setTool(k)} title={l}><I size={14} /></button>
            ))}
          </div>
          <button className="btn icon sm ghost" title={tx("Undo")} onClick={() => setStrokes(strokes.slice(0, -1))}><Undo2 /></button>
          <span className="grow muted num" style={{ fontSize: 12 }}>{range ? `${tc(range[0], fps)} – ${tc(range[1], fps)}` : tx("{0} · frame {1}", tc(t, fps), Math.round(t * fps))}</span>
          <button className="btn icon sm ghost" title={tx("Cancel (Esc)")} onClick={cancel}><X /></button>
        </div>
        <textarea autoFocus className="input" style={{ fontFamily: "var(--font)", fontSize: 13 }} rows={2} placeholder={tx("What should change")} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && text && submit()} />
        <div className="rowx">
          <span className="grow muted" style={{ fontSize: 12 }}>{tx("Draw on the frame or click ·")} <span className="kbd">Ctrl</span>+<span className="kbd">Enter</span></span>
          <button className="btn sm primary" disabled={!text} onClick={submit}>{tx("Save note")}</button>
        </div>
      </div>, host)}
    </>
  );
}

function useNoteHost() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.getElementById("note-host")), []);
  return host;
}

function CheckLayer({ notes, seek, update, done }: Json) {
  const [i] = useState(0);
  const [busy, setBusy] = useState(false);
  // every hook runs on every render, also on the one where the last note was checked
  const host = useNoteHost();
  const n = notes[Math.min(i, notes.length - 1)];
  useEffect(() => {
    if (n) seek(n.t);
    else done();
  }, [n?.id]);
  if (!n) return null;
  const before = n.images?.annotated || n.images?.frame;
  const mark = async (p: Json) => {
    setBusy(true);
    try { await update(n, p); } finally { setBusy(false); }
  };
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {before && <img src={fileUrl(before)} alt="" style={{ position: "absolute", right: "3%", top: "3%", width: "34%", border: "2px solid #fff", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,.4)" }} />}
      {host && createPortal(<div className="card" style={{ padding: 16, width: "100%" }}>
        <div className="rowx" style={{ marginBottom: 8 }}>
          <span className="muted num">{i + 1}/{notes.length}</span>
          <b className="grow" style={{ fontWeight: 500 }}>{n.text}</b>
        </div>
        {n.reply && <div className="sec" style={{ marginBottom: 12 }}>{tx("Claude:")} {n.reply}</div>}
        <div className="rowx">
          <span className="grow muted" style={{ fontSize: 12 }}>{tx("Before, top right; now, behind")}</span>
          <button className="btn sm" disabled={busy} onClick={() => mark({ status: "still", reply: "" })}>{tx("Still there")}</button>
          <button className="btn sm primary" disabled={busy} onClick={() => mark({ status: "done" })}><Check />{tx("Done")}</button>
        </div>
      </div>, host)}
    </div>
  );
}

function NotesList({ notes, fps, seek, update }: Json) {
  const [show, setShow] = useState<"open" | "all">("open");
  const list: Json[] = notes.filter((n: Json) => show === "all" || ["open", "claude", "still", "fixed"].includes(n.status)).slice().reverse();
  return (
    <div className="stack">
      <div className="seg" style={{ alignSelf: "flex-start" }}>
        <button className={show === "open" ? "on" : ""} onClick={() => setShow("open")}>{tx("Pending")}</button>
        <button className={show === "all" ? "on" : ""} onClick={() => setShow("all")}>{tx("All")}</button>
      </div>
      {!list.length && <p className="sec">{tx("No notes. Pause playback, press")} <span className="kbd">N</span> {tx("to draw on the frame and write what should change.")}</p>}
      {list.map((n) => (
        <div key={n.id} className="card" style={{ padding: 8, display: "grid", gridTemplateColumns: "72px 1fr", gap: 10, cursor: "pointer" }} onClick={() => seek(n)}>
          <div style={{ width: 72, height: 72, borderRadius: 6, overflow: "hidden", background: "var(--sunken)" }}>
            {(n.images?.crop || n.images?.frame) && <img src={fileUrl(n.images.crop || n.images.frame)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
          </div>
          <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
            <div className="rowx">
              <span className="num muted" style={{ fontSize: 11 }}>{tc(n.t, fps)}{n.t1 ? `–${tc(n.t1, fps)}` : ""}</span>
              <span className="grow" />
              <span className="tag" style={n.status === "fixed" ? { color: "var(--good)" } : n.status === "still" ? { color: "var(--bad)" } : undefined}>{STATUS[n.status] || n.status}</span>
            </div>
            <div style={{ fontSize: 12, lineHeight: "18px" }}>{n.text}</div>
            {n.reply && <div className="sec" style={{ fontSize: 12, lineHeight: "16px" }}>{n.reply}</div>}
            <div className="rowx" onClick={(e) => e.stopPropagation()}>
              {n.status !== "done" && n.status !== "fixed" && <button className="btn icon sm ghost" title={tx("Done")} onClick={() => update(n, { status: "done" })}><Check /></button>}
              {(n.status === "done" || n.status === "fixed") && <button className="btn icon sm ghost" title={tx("Reopen")} onClick={() => update(n, { status: "open" })}><RefreshCw /></button>}
              <button className="btn icon sm ghost" title={tx("Delete")} onClick={() => update(n, { delete: true })}><Trash2 /></button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function RenderMenu({ film, disabled, latest, fixed, run, lang, dur = 0, W = 1080, H = 1920, url = "", getPage = () => null, t = 0, range = null, say = () => {} }: Json) {
  const [open, setOpen] = useState(false);
  // the picture's quality (high, medium, light) and other films in the same queue
  const [level, setLevel] = useState<string>(() => { try { return localStorage.getItem("ws.level") || "high"; } catch { return "high"; } });
  const putLevel = (v: string) => { setLevel(v); try { localStorage.setItem("ws.level", v); } catch { /* private window */ } };
  const [others, setOthers] = useState<Json[] | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const openOthers = () => { if (others) { setOthers(null); return; } tool("hub_films", {}).then((r: Json) => setOthers((r.films || []).filter((x: Json) => x.id !== film && x.kind !== "design"))).catch(() => setOthers([])); };
  const recordQueue = async () => {
    setOpen(false);
    const ids = queue.slice(); setQueue([]); setOthers(null);
    for (const f2 of ids) await run(tx("Whole film: {0}", f2), "hub_render", { film: f2, mode: "full", encoder: enc, level: level });
  };
  // ready outputs: several sizes one after the other,
  // with the size of each and an estimate of the file
  const [outputs, setOutputs] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("ws.outputs") || '["reels"]'); } catch { return ["reels"]; } });
  const flagOutput = (k: string) => { const n = outputs.includes(k) ? outputs.filter((x) => x !== k) : [...outputs, k]; setOutputs(n); try { localStorage.setItem("ws.outputs", JSON.stringify(n)); } catch { /* private window */ } };
  const recordOutputs = async () => {
    setOpen(false);
    for (const k of OUTPUTS.filter((x) => outputs.includes(x[0]))) {
      const [, name, sc, nv] = k;
      await run(`${tx(name)}${lang ? ` (${lang})` : ""}`, "hub_render", { mode: "full", encoder: enc, level: nv, ...(sc !== 1 ? { scale: sc } : {}), ...(lang ? { lang } : {}) });
    }
  };
  const [enc, setEnc] = useState("auto");
  const [scale, setScale] = useState(1);
  // a delivery file: HEVC, AV1, ProRes, or an overlay with transparency (ProRes 4444, WebM, PNG sequence)
  const [fmt, setFmt] = useState<string>(() => { try { return localStorage.getItem("ws.delivery") || "prores4444"; } catch { return "prores4444"; } });
  const [alpha, setAlpha] = useState(true);
  const putFmt = (v: string) => { setFmt(v); try { localStorage.setItem("ws.delivery", v); } catch { /* private window */ } };
  const dv = DELIVERIES.find((d) => d[0] === fmt) || DELIVERIES[0];
  const deliver = async () => {
    setOpen(false);
    const r = await run(`${tx(dv[1])}${lang ? ` (${lang})` : ""}`, "hub_render", { mode: "full", format: fmt, level, ...(dv[2] && alpha ? { transparent: true } : {}), ...(lang ? { lang } : {}) });
    if (r?.file) { say(tx("Saved: {0}", String(r.file).split("/").pop())); tool("reveal", { path: r.file }).catch(() => {}); }
  };
  const go = (mode: string) => {
    setOpen(false);
    const label = mode === "preview" ? tx("Preview render") : mode === "partial" ? tx("Changed chunks") : tx("Full render");
    run(lang ? `${label} (${lang})` : label, "hub_render", { mode, encoder: enc, ...(mode === "full" ? { level: level } : {}), ...(mode === "full" && scale !== 1 ? { scale } : {}), ...(lang ? { lang } : {}) });
  };
  return (
    <div style={{ position: "relative" }}>
      <button className="btn primary" disabled={disabled} onClick={() => setOpen(!open)}>{tx("Render")}</button>
      {open && (
        <div className="card" style={{ position: "absolute", right: 0, top: 40, width: 400, maxHeight: "calc(100vh - 90px)", overflow: "auto", padding: 8, zIndex: 20, boxShadow: "0 12px 32px rgba(0,0,0,.35)" }}>
          <button className="opt" onClick={() => go("full")}><span><b>{tx("Whole film")}</b><span>{tx("Every chunk is drawn again, the sound added, and saved as a new version")}</span></span></button>
          <button className="opt" disabled={!latest} style={!latest ? { opacity: 0.45 } : undefined} onClick={() => latest && go("partial")}><span><b>{tx("Only the fixes")}</b><span>{latest ? tx("The 2-second chunks touched by {0} fixed notes", fixed) : tx("Needs a full render first")}</span></span></button>
          <button className="opt" onClick={() => go("preview")}><span><b>{tx("Quick preview")}</b><span>{tx("Half size, for a look on the phone")}</span></span></button>
          {lang && <div className="sec" style={{ fontSize: 12, padding: "4px 8px" }}>{tx("Renders the language on screen: {0}", lang)}</div>}
          <div className="grid2" style={{ padding: 8 }}>
            <div className="field"><label>{tx("Encoder")}</label><select className="select" value={enc} onChange={(e) => setEnc(e.target.value)}><option value="auto">{tx("Automatic")}</option><option value="nvenc">NVIDIA (NVENC)</option><option value="amf">AMD (AMF)</option><option value="qsv">Intel (QSV)</option><option value="x264">{tx("CPU (x264)")}</option></select></div>
            <div className="field"><label>{tx("Size (whole film)")}</label><select className="select" value={scale} onChange={(e) => setScale(+e.target.value)}><option value={1}>%100</option><option value={0.75}>%75</option><option value={0.5}>%50</option></select></div>
            <div className="field"><label>{tx("Quality (whole film)")}</label><select className="select" value={level} onChange={(e) => putLevel(e.target.value)}>{LEVELS.map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}</select></div>
          </div>
          <div className="ws-outputs">
            <b>{tx("Ready outputs")}</b>
            {OUTPUTS.map(([k2, name, sc, nv]) => (
              <label key={k2}><input type="checkbox" checked={outputs.includes(k2)} onChange={() => flagOutput(k2)} />
                <span className="grow">{tx(name)}</span><span className="muted num">{Math.round(W * sc)}×{Math.round(H * sc)} · {tx(LEVEL_SHORT[nv])} · ~{Math.max(1, Math.round((dur * 9 * sc * sc * LEVEL_MB[nv]) / 8))} MB</span></label>
            ))}
            <button className="btn sm" disabled={!outputs.length} onClick={recordOutputs}>{tx("Render the chosen ones ({0}), one after the other", outputs.length)}</button>
          </div>
          <div className="ws-outputs">
            <b>{tx("Delivery file")}</b>
            <div className="grid2">
              <div className="field"><label>{tx("Format")}</label><select className="select" value={fmt} onChange={(e) => putFmt(e.target.value)}>{DELIVERIES.map(([k, l]) => <option key={k} value={k}>{tx(l)}</option>)}</select></div>
              <label style={{ alignSelf: "end", opacity: dv[2] ? 1 : 0.45 }}><input type="checkbox" disabled={!dv[2]} checked={dv[2] && alpha} onChange={(e) => setAlpha(e.target.checked)} /> {tx("Transparent background")}</label>
            </div>
            <span className="muted" style={{ fontSize: 12 }}>{tx(dv[3])}{dv[2] && alpha ? ` ${tx("The film's background is left out (window.LINNEA_ALPHA).")}` : ""}</span>
            <button className="btn sm" onClick={deliver}>{tx("Render the whole film as {0}", dv[1])}</button>
          </div>
          <OutputsLight film={film} latest={latest} run={run} url={url} getPage={getPage} W={W} H={H} t={t} range={range} dur={dur} say={say} dismiss={() => setOpen(false)} />
          <div className="ws-outputs">
            <button className="btn sm ghost" onClick={openOthers}>{others ? tx("Hide the other films") : tx("Other films in the queue…")}</button>
            {others && (!others.length ? <span className="muted">{tx("No other films")}</span> : <>
              <div className="ws-queue">{others.map((x) => (
                <label key={x.id}><input type="checkbox" checked={queue.includes(x.id)} onChange={() => setQueue(queue.includes(x.id) ? queue.filter((y) => y !== x.id) : [...queue, x.id])} />
                  <span className="grow">{x.title || x.id}</span><span className="muted num">{x.dur ? `${Math.round(x.dur)} s` : ""}</span></label>
              ))}</div>
              <button className="btn sm" disabled={!queue.length} onClick={recordQueue}>{tx("Render these {0} films, whole, one after the other", queue.length)}</button>
            </>)}
          </div>
        </div>
      )}
    </div>
  );
}

function Versions({ versions, watch, setWatch, film, say }: Json) {
  const list: Json[] = versions.slice().reverse();
  return (
    <div className="stack" style={{ gap: 8 }}>
      <h2>{tx("Versions")}</h2>
      {!list.length && <p className="sec" style={{ fontSize: 12 }}>{tx("No renders yet. The film plays live; press Render when you are ready.")}</p>}
      {list.length > 0 && film && (
        <div className="rowx" style={{ gap: 4, flexWrap: "wrap" }}>
          <span className="muted grow" style={{ fontSize: 12 }}>{tx("Open in another editor")}</span>
          {([["fcpxml", "Final Cut", tx("Final Cut Pro and DaVinci Resolve (FCPXML)")], ["premiere", "Premiere", tx("Premiere Pro and DaVinci Resolve (XML), with the markers")]] as const).map(([f, l, title]) => (
            <button key={f} className="btn sm ghost" title={title} onClick={() => tool("export_timeline", { film, format: f }).then((r) => { say?.(tx("Timeline written: {0}", r.files.map((x: Json) => String(x.file).split("/").pop()).join(", "))); tool("reveal", { path: r.files[0].file }).catch(() => {}); }).catch((e) => say?.(e.message))}>{l}</button>
          ))}
        </div>
      )}
      <div className="list-rows">
        {list.map((v) => (
          <div key={v.v} className="rowx" style={{ padding: "8px 0" }}>
            <b className="num" style={{ fontWeight: 500, width: 36 }}>v{v.v}</b>
            <span className="grow sec" style={{ fontSize: 12 }}>{v.lang && <span className="kbd" style={{ marginRight: 6 }}>{v.lang}</span>}{v.kind === "preview" ? tx("Preview") : v.mode === "partial" ? tx("{0} chunks redrawn", (v.chunks || []).length) : v.mode === "outside" ? tx("External") : tx("Full")}</span>
            <button className={`btn icon sm ${watch?.v === v.v ? "" : "ghost"}`} title={tx("Watch")} onClick={() => setWatch(watch?.v === v.v ? null : v)}><Play /></button>
            {v.mode === "partial" && <button className="btn sm ghost" title={tx("Watch only the changes")} onClick={() => setWatch({ ...v, only: true })}>{tx("Changes")}</button>}
            <button className="btn icon sm ghost" title={tx("Show in folder")} onClick={() => tool("reveal", { path: v.file })}><FolderOpen /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

function VersionPlayer({ v, onTime, close, note }: Json) {
  const ref = useRef<HTMLVideoElement>(null);
  const ranges: [number, number][] = v.only ? v.changedRanges || [] : [];
  const idx = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    idx.current = 0; // another version, or the same one again: its changed ranges start from the first
    if (ranges.length) el.currentTime = ranges[0][0];
    el.play().catch(() => {});
    const tick = () => {
      onTime(el.currentTime);
      if (ranges.length) {
        const r = ranges[idx.current];
        if (r && el.currentTime >= r[1]) {
          idx.current += 1;
          const n = ranges[idx.current];
          if (n) el.currentTime = n[0];
          else el.pause();
        }
      }
    };
    el.addEventListener("timeupdate", tick);
    return () => el.removeEventListener("timeupdate", tick);
  }, [v]);
  return (
    <>
      <video ref={ref} src={fileUrl(v.file)} controls style={{ width: "100%", height: "100%", background: "#000" }} />
      <button className="btn sm" style={{ position: "absolute", left: 24, top: 24, transform: "scale(2)", transformOrigin: "0 0" }} onClick={close}><MousePointer2 />{tx("Back to live")}</button>
      <button className="btn sm" style={{ position: "absolute", right: 24, top: 24, transform: "scale(2)", transformOrigin: "100% 0" }} onClick={() => { const el = ref.current; if (!el) return; el.pause(); const text = window.prompt(tx("What should change in this frame")); if (text) note(el.currentTime, text); }}><Pen />{tx("Note on this frame")}</button>
    </>
  );
}

/** [id, name, scale, quality level (block 1)] */
const OUTPUTS: [string, string, number, string][] = [["reels", "Reels, TikTok and Shorts", 1, "high"], ["youtube", "YouTube (best picture)", 1, "high"], ["whats", "WhatsApp and Status", 0.75, "medium"], ["light", "Light, for the phone", 0.5, "light"]];
// [format, name, can be transparent, what it is for]
const DELIVERIES: [string, string, boolean, string][] = [
  ["prores4444", "ProRes 4444 (MOV)", true, "A master with transparency for Premiere, Final Cut, Resolve and CapCut."],
  ["webm", "WebM VP9", true, "A light overlay with transparency, for the web and editors that read WebM."],
  ["png", "PNG sequence", true, "One picture per frame in a folder, with the sound as WAV."],
  ["prores", "ProRes 422 HQ (MOV)", false, "A master for editing: large, without generation loss."],
  ["hevc", "HEVC / H.265 (MP4)", false, "The same picture as H.264 in about half the size."],
  ["av1", "AV1 (MP4)", false, "The smallest file for the web; slow to encode."],
];
const LEVELS: [string, string][] = [["high", "High"], ["medium", "Medium (smaller file)"], ["light", "Light (smallest file)"]];
/** about how much of the high-quality file each level makes */
const LEVEL_MB: Record<string, number> = { high: 1, medium: 0.6, light: 0.35 };
const LEVEL_SHORT: Record<string, string> = { high: "High", medium: "Medium", light: "Light file" };
// the names column of the timeline is a state of FilmTimeline now (it can be widened)
/** The film's timeline: ruler, render chunks, scenes, notes and one lane per layer, grouped and foldable.
 *  Ctrl + wheel zooms around the pointer, Shift + wheel (or a trackpad swipe) scrolls; bars snap. */
const MARKER_COLORS: Record<string, string> = { blue: "#5b9dff", green: "#5fcf7a", yellow: "#e9c84a", orange: "#f08c3a", red: "#ef5b5b", purple: "#b07cf2" };
/** A marker on the ruler: drag it along, double-click to name it, right-click for its colour or to remove it. */
function MarkerFlag({ m, X, at, fps, seek, change, remove }: Json) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const down = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (e.detail === 2) {
      const name = window.prompt(tx("Marker name"), m.name || "");
      if (name !== null) change({ ...m, name: name.trim() || undefined });
      return;
    }
    let moved = false, tt = m.t;
    const mv = (ev: MouseEvent) => { moved = true; tt = Math.round(at(ev) * fps) / fps; (e.target as HTMLElement).style.left = X(tt) + "px"; };
    const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); if (moved) change({ ...m, t: Math.round(tt * 1000) / 1000 }); else seek(m.t); };
    window.addEventListener("mousemove", mv);
    window.addEventListener("mouseup", up);
  };
  return (
    <>
      {m.dur ? <span className="tl-mark-int" style={{ left: X(m.t), width: Math.max(2, X(m.t + m.dur) - X(m.t)), ["--mc" as any]: MARKER_COLORS[m.color] || MARKER_COLORS.blue }} /> : null}
      <span className={`tl-mark${m.kind === "chapter" ? " cap" : ""}`} style={{ left: X(m.t), ["--mc" as any]: MARKER_COLORS[m.color] || MARKER_COLORS.blue }} title={`${m.kind === "chapter" ? tx("Chapter") : tx("Marker")}${m.name ? ": " + m.name : ""} · ${tc(m.t, fps)}${m.dur ? ` → ${tc(m.t + m.dur, fps)}` : ""}${m.note ? "\n" + m.note : ""}\n${tx("Drag to move, double-click to name, right-click for more")}`}
        onMouseDown={down} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setMenu({ x: e.clientX, y: e.clientY }); }}>{m.name ? <b>{m.name}</b> : null}</span>
      {menu && <Menu x={menu.x} y={menu.y} close={() => setMenu(null)} items={[
        { label: tx("Name…"), run: () => { const name = window.prompt(tx("Marker name"), m.name || ""); if (name !== null) change({ ...m, name: name.trim() || undefined }); } },
        "-",
        ...Object.keys(MARKER_COLORS).map((c) => ({ label: (m.color === c ? "✓ " : "") + tx(c[0].toUpperCase() + c.slice(1)), run: () => change({ ...m, color: c }) })),
        "-",
        { label: (m.kind === "chapter" ? "✓ " : "") + tx("Chapter"), run: () => change({ ...m, kind: m.kind === "chapter" ? undefined : "chapter" }) },
        ...(m.dur ? [{ label: tx("Only the point (no range)"), run: () => { const { dur: _d, ...rest } = m; change(rest); } }] : []),
        { label: tx("Comment…"), run: () => { const n = window.prompt(tx("A comment on this marker"), m.note || ""); if (n !== null) change({ ...m, note: n.trim() || undefined }); } },
        "-",
        { label: tx("Remove the marker"), run: remove },
      ]} />}
    </>
  );
}

function FilmTimeline({ beats = [], markers = [], setMarkers, dur: D, fps, t, seek, scenes, notes, range, setRange, changed, chunks = [], chunkSec, lanes, playing, snapOn, setSnapOn, tools, open = true, setOpen, groupActs, tabs, swap, frames }: Json) {
  // with pictures on, the Scenes row grows and everything under it moves down by QH
  const QH = frames?.mode ? HEIGHT_Q : 0;
  const box = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState(0);
  const [snapLine, setSnapLine] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  // the timeline's height: drag its top edge
  // on a short screen the timeline starts lower, so the frame gets the room (drag the edge to change it)
  const tlDefault = Math.round(Math.max(170, Math.min(260, window.innerHeight * 0.25)));
  const [tlH, setTlH] = useState(() => { try { return +(localStorage.getItem("linnea.tlh") || 0) || tlDefault; } catch { return tlDefault; } });
  useEffect(() => { try { localStorage.setItem("linnea.tlh", String(Math.round(tlH))); } catch { /* private window */ } }, [tlH]);
  const resize = (e: React.PointerEvent) => {
    const y0 = e.clientY, h0 = tlH;
    const mv = (ev: PointerEvent) => setTlH(Math.max(120, Math.min(window.innerHeight * 0.7, h0 - (ev.clientY - y0))));
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); document.body.style.cursor = ""; };
    document.body.style.cursor = "ns-resize";
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };
  const [shut, setShut] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem("linnea.tlshut") || "{}"); } catch { return {}; } });
  // the names column widens by dragging its edge (kept on this computer), and an
  // element opens with its arrow to show, under it, each value that has keys (X, Y, Scale, Angle, Opacity)
  const head = (v: number) => Math.max(120, Math.min(420, Math.round(v)));
  const [HEAD, setHEAD] = useState(() => { try { return head(+(localStorage.getItem("ws.tlhead") || 0) || 176); } catch { return 176; } });
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const pullHead = (e: any) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, h0 = HEAD;
    const mv = (ev: PointerEvent) => setHEAD(head(h0 + ev.clientX - x0));
    const up = (ev: PointerEvent) => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); try { localStorage.setItem("ws.tlhead", String(head(h0 + ev.clientX - x0))); } catch { /* private window */ } };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  useEffect(() => { try { localStorage.setItem("linnea.tlshut", JSON.stringify(shut)); } catch { /* private window */ } }, [shut]);
  useEffect(() => {
    const ro = new ResizeObserver((e) => setW(e[0].contentRect.width));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const padR = 16;
  const span = Math.max(1, w - HEAD - padR);
  const sx = (span / Math.max(D, 0.1)) * zoom;
  const vis = span / sx;
  const offC = Math.max(0, Math.min(Math.max(0, D - vis), off));
  const X = (x: number) => HEAD + (x - offC) * sx;
  const at = (e: { clientX: number }) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(D, (e.clientX - r.left - HEAD) / sx + offC));
  };
  // keep the playhead in view while playing
  useEffect(() => { if (playing && (t > offC + vis * 0.95 || t < offC)) setOff(Math.max(0, t - vis * 0.1)); }, [t, playing]);
  const zoomAt = (z: number, anchor: number) => {
    const nz = Math.max(1, Math.min(200, z));
    const nsx = (span / Math.max(D, 0.1)) * nz;
    setZoom(nz);
    setOff(anchor - (X(anchor) - HEAD) / nsx);
  };
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomAt(zoom * Math.exp(-e.deltaY * 0.0025), at(e)); }
      else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { if (zoom > 1) { e.preventDefault(); setOff((o) => Math.max(0, Math.min(D - vis, o + ((e.deltaX || e.deltaY) / sx)))); } }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const down = (e: React.MouseEvent) => {
    const r = box.current!.getBoundingClientRect();
    if (e.clientX - r.left < HEAD) return;
    const x0 = at(e);
    if (e.shiftKey) setRange([x0, x0]);
    else {
      setRange(null);
      seek(x0);
    }
    const move = (ev: MouseEvent) => (e.shiftKey ? setRange([Math.min(x0, at(ev)), Math.max(x0, at(ev))]) : seek(at(ev)));
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  const steps = [1 / fps, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
  const step = steps.find((s) => s * sx >= 64) || 300;
  const ticks = useMemo(() => { const a = Math.floor(offC / step); return Array.from({ length: Math.ceil(vis / step) + 2 }, (_, i) => (a + i) * step).filter((x) => x <= D + 1e-6); }, [offC, vis, step, D]);
  const label = (x: number) => (step < 1 ? `${Math.floor(x / 60)}:${(x % 60).toFixed(step < 0.1 ? 2 : 1).padStart(step < 0.1 ? 5 : 4, "0")}` : `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`);
  // the lanes, in groups that fold
  const TOP = 98 + QH, GH = 20;
  let y = TOP;
  const rows: { kind: "group" | "lane" | "sub"; key: string; label: string; y: number; h: number; lane?: Lane; n?: number; color?: string; ts?: number[] }[] = [];
  const groups: string[] = [];
  for (const ln of lanes as Lane[]) { const g = (ln as Json).group || ln.key; if (!groups.includes(g)) groups.push(g); }
  for (const g of groups) {
    const ls = (lanes as Lane[]).filter((ln) => ((ln as Json).group || ln.key) === g);
    const n = ls.reduce((a, ln) => a + ln.items.length, 0);
    rows.push({ kind: "group", key: g, label: (ls[0] as Json).groupLabel || ls[0].label, y, h: GH, n, color: ls[0].color });
    y += GH;
    if (shut[g] ?? closedDefault(g)) continue;
    for (const ln of ls) {
      const h = laneH(ln); rows.push({ kind: "lane", key: ln.key, label: ln.label, y, h, lane: ln }); y += h;
      const pr = (ln as Json).props as { label: string; ts: number[] }[] | undefined;
      if (pr?.length && opened[ln.key]) for (const q of pr) { rows.push({ kind: "sub", key: `${ln.key}:${q.label}`, label: q.label, y, h: 18, ts: q.ts }); y += 18; }
    }
  }
  const height = y + 6;
  const snaps = useMemo(() => !snapOn ? undefined : [0, D, t, ...markers.map((m: Json) => m.t), ...beats, ...scenes.flatMap((s: Json) => [s.t0, s.t1]), ...(range || []), ...(lanes as Lane[]).flatMap((ln) => ln.items.flatMap((i) => [i.s, i.e]))], [snapOn, D, t, markers, beats, scenes, range, lanes]);
  return (
    <>
      {open && <div className="tl-resize" onPointerDown={resize} title={tx("Drag to make the timeline taller or shorter")} />}
      <div className="tl-bar">
        {setOpen && <button className="btn icon sm ghost" title={open ? tx("Hide the timeline (Ctrl+Shift+\\)") : tx("Show the timeline (Ctrl+Shift+\\)")} onClick={setOpen}>{open ? <ChevronDown /> : <ChevronUp />}</button>}
        {tabs}
        {tools}
        <span className="tl-sep" />
        <button className={`btn icon sm ${snapOn ? "" : "ghost"}`} style={snapOn ? { color: "var(--accent)" } : undefined} title={tx("Snapping (bars stick to the playhead, cuts and each other; hold Alt to drag freely)")} onClick={() => setSnapOn(!snapOn)}><Magnet /></button>
        {frames && <SelectorFrames mode={frames.mode} set={frames.setMode} working={frames.working} />}
        <span className="grow" />
        {hover !== null && <span className="num muted" style={{ fontSize: 11 }}>{tc(hover, fps)}</span>}
        <button className="btn icon sm ghost" title={tx("Zoom out (Ctrl + wheel)")} onClick={() => zoomAt(zoom / 1.5, t)}><ZoomOut /></button>
        <input type="range" className="tl-zoom" min={0} max={100} value={Math.round((Math.log(zoom) / Math.log(200)) * 100)} onChange={(e) => zoomAt(Math.exp((+e.target.value / 100) * Math.log(200)), t)} title={tx("Zoom")} />
        <button className="btn icon sm ghost" title={tx("Zoom in (Ctrl + wheel)")} onClick={() => zoomAt(zoom * 1.5, t)}><ZoomIn /></button>
        <button className="btn sm ghost" title={tx("Show the whole film")} onClick={() => { setZoom(1); setOff(0); }}>{tx("Fit")}</button>
      </div>
      {open && D > 0 && <div className="ws-viewMode" style={{ marginLeft: HEAD }} title={tx("The whole film: click to go there; drag the window to move the view")} onPointerDown={(e) => {
        // the whole film always in sight, to jump between scenes without zooming
        const r = e.currentTarget.getBoundingClientRect(), fr = (x: number) => Math.max(0, Math.min(1, (x - r.left) / r.width)) * D;
        const x0 = fr(e.clientX), inside = zoom > 1 && x0 >= offC && x0 <= offC + vis;
        if (!inside) { seek(x0); if (zoom > 1) setOff(Math.max(0, x0 - vis / 2)); return; }
        const o0 = offC;
        const mv = (ev: PointerEvent) => setOff(Math.max(0, Math.min(D - vis, o0 + fr(ev.clientX) - x0)));
        const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
        window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
      }}>
        {scenes.map((s: Json, i: number) => <span key={i} className="ws-viewMode-c" style={{ left: `${(s.t0 / D) * 100}%`, width: `${((s.t1 - s.t0) / D) * 100}%` }} title={s.name} />)}
        {zoom > 1 && <span className="ws-viewMode-j" style={{ left: `${(offC / D) * 100}%`, width: `${Math.min(1, vis / D) * 100}%` }} />}
        <span className="ws-viewMode-a" style={{ left: `${(t / D) * 100}%` }} />
      </div>}
      {swap && open && <div className="ws-mov-wrap" style={{ height: tlH }}>{swap}</div>}
      <div className="tl-wrap" ref={wrap} style={{ height: tlH, maxHeight: "none", display: open && !swap ? undefined : "none" }}>
        <div className="tl" ref={box} onMouseDown={down} onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setHover(e.clientX - r.left > HEAD ? at(e) : null); }} onMouseLeave={() => setHover(null)} style={{ height }}>
          {rows.filter((r) => r.kind === "sub").map((r) => <div key={r.key} className="ws-sub" style={{ top: r.y, height: r.h, left: HEAD }}>{r.ts!.map((x, i) => <span key={i} className="ws-sub-k" style={{ left: X(x) - HEAD }} title={`${r.label} · ${tc(x, fps)}`} onMouseDown={(e) => { e.stopPropagation(); seek(x); }} />)}</div>)}
          {rows.filter((r) => r.kind === "lane").map((r) => <TrackLane key={r.key} lane={r.lane!} top={r.y} sx={sx} pad={HEAD - offC * sx} total={D} snaps={snaps} onSnap={setSnapLine} />)}
          {ticks.map((x) => (
            <span key={x} className="num" style={{ position: "absolute", left: X(x), top: 0, fontSize: 10, color: "var(--text-3)", borderLeft: "1px solid var(--line-2)", paddingLeft: 4, height: 14, lineHeight: "12px" }}>{label(x)}</span>
          ))}
          {Array.from({ length: Math.ceil(D / chunkSec) }, (_, i) => (
            <span key={`c${i}`} style={{ position: "absolute", left: X(i * chunkSec), top: 20, height: 4, width: Math.max(1, chunkSec * sx - 1), background: chunks[i] === "ok" ? "#3fcf6a" : chunks[i] === "stale" ? "#e9a23f" : "var(--line)", boxShadow: changed.some((r: number[]) => r[0] <= i * chunkSec + 1e-3 && r[1] >= (i + 1) * chunkSec - 1e-3 - 1 / fps) ? "0 -2px 0 var(--accent)" : undefined }}
              title={chunks[i] === "ok" ? tx("Piece {0}: recorded", i + 1) : chunks[i] === "stale" ? tx("Piece {0}: recorded before the last change (record again)", i + 1) : tx("Piece {0}: not recorded yet", i + 1)} />
          ))}
          {scenes.map((s: Json, i: number) => (
            <span key={i} onMouseDown={(e) => { if (e.detail === 2) { e.stopPropagation(); setRange([s.t0, s.t1]); } }} title={tx("{0} · double-click: select this scene", s.name)} style={{ position: "absolute", left: X(s.t0), width: Math.max(2, (s.t1 - s.t0) * sx - 2), top: 30, height: 32 + QH, borderRadius: 6, background: "var(--take)", border: "1px solid var(--line)", fontSize: 11, lineHeight: "30px", padding: "0 8px", overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", color: "var(--text-2)" }}>
              {QH ? <><FramesScene s={s} left={X(s.t0)} width={Math.max(2, (s.t1 - s.t0) * sx - 2)} top={0} h={30 + QH} shots={frames.shots} mode={frames.mode} W={frames.W} H={frames.H} sx={sx} offC={offC} /><b className="ws-q-name">{s.name}</b></> : s.name}</span>
          ))}
          {range && <span style={{ position: "absolute", left: X(range[0]), width: Math.max(2, (range[1] - range[0]) * sx), top: 26, bottom: 4, background: "color-mix(in srgb, var(--accent) 12%, transparent)", border: "1px solid var(--accent)", borderRadius: 4, pointerEvents: "none" }} />}
          {notes.filter((n: Json) => n.status !== "done" && n.status !== "wontfix").map((n: Json) => (
            <span key={n.id} className="marker note" style={{ left: X(n.t), top: 70 + QH, borderColor: n.status === "fixed" ? "var(--good)" : undefined }} title={n.text} onMouseDown={(e) => { e.stopPropagation(); seek(n.t); }}>{n.text}</span>
          ))}
          {beats.length > 0 && beats.filter((b: number) => b >= offC - 1 && b <= offC + vis + 1).map((b: number, i: number) => <span key={"b" + i} className="tl-beat" style={{ left: X(b) }} />)}
          {markers.map((m: Json) => <MarkerFlag key={m.id} m={m} X={X} at={at} fps={fps} seek={seek} change={(n: Json) => setMarkers?.(markers.map((x: Json) => (x.id === m.id ? n : x)))} remove={() => setMarkers?.(markers.filter((x: Json) => x.id !== m.id))} />)}
          {snapLine !== null && <div style={{ position: "absolute", left: X(snapLine), top: 0, bottom: 0, width: 1, background: "#ff4fa3", pointerEvents: "none", zIndex: 4 }} />}
          <div className="playhead" style={{ left: X(t), zIndex: 4 }} />
          <div className="tl-head" style={{ width: HEAD, height }}>
            <span className="muted" style={{ position: "absolute", left: 10, top: 34, fontSize: 11 }}>{tx("Scenes")}</span>
            <span className="muted" style={{ position: "absolute", left: 10, top: 72 + QH, fontSize: 11 }}>{tx("Notes")}</span>
            <span className="ws-head-pull" title={tx("Drag to widen the names column")} onPointerDown={pullHead} onMouseDown={(e) => e.stopPropagation()} />
            {rows.map((r) => r.kind === "sub" ? (
              <div key={"s" + r.key} className="tl-l ws-sub-l" style={{ top: r.y, height: r.h }} onMouseDown={(e) => e.stopPropagation()}>{r.label}<span className="muted num">{r.ts!.length}</span></div>
            ) : r.kind === "group" ? (
              <button key={"g" + r.key} className="tl-g" style={{ top: r.y, height: r.h }} onMouseDown={(e) => e.stopPropagation()} onClick={() => setShut({ ...shut, [r.key]: !(shut[r.key] ?? closedDefault(r.key)) })}>
                <ChevronRight size={12} style={{ transform: (shut[r.key] ?? closedDefault(r.key)) ? undefined : "rotate(90deg)", transition: "transform .12s", flex: "none" }} /><i style={{ background: r.color }} /><span>{r.label}</span><span className="muted">{r.n}</span>
                {groupActs?.[r.key] && r.n ? (
                  <span className="tl-g-b" onClick={(e) => e.stopPropagation()}>
                    <span role="button" title={groupActs[r.key].hidden ? tx("Show them all") : tx("Hide them all")} onClick={groupActs[r.key].eye}>{groupActs[r.key].hidden ? <EyeOff size={12} /> : <Eye size={12} />}</span>
                    <span role="button" className={groupActs[r.key].hidden ? "armed" : ""} title={groupActs[r.key].hidden ? tx("Delete them all") : tx("Hide them all (press again to delete)")} onClick={groupActs[r.key].trash}><Trash2 size={12} /></span>
                  </span>
                ) : null}
              </button>
            ) : (
              <div key={"h" + r.key} className={`tl-l ${r.lane!.items.some((i) => i.id === r.lane!.sel || r.lane!.selSet?.includes(i.id)) ? "on" : ""}`} style={{ top: r.y, height: r.h }} onMouseDown={(e) => { e.stopPropagation(); const it = r.lane!.items[0]; if (it && r.lane!.items.length === 1) r.lane!.onSelect?.(it.id, e); }} title={r.label}><span className="ws-col">{(r.lane as Json).props?.length ? <span role="button" className="ws-openIt" title={opened[r.key] ? tx("Close the values") : tx("Open the values with keys")} onMouseDown={(e) => { e.stopPropagation(); setOpened({ ...opened, [r.key]: !opened[r.key] }); }}><ChevronRight size={11} style={{ transform: opened[r.key] ? "rotate(90deg)" : undefined }} /></span> : null}</span><span className="ws-col">{(r.lane as Json).eye && <span role="button" className={`tl-eye ${(r.lane as Json).eye.hidden ? "off" : ""}`} title={(r.lane as Json).eye.hidden ? tx("Show") : tx("Hide")} onMouseDown={(e) => { e.stopPropagation(); (r.lane as Json).eye.flip(); }}>{(r.lane as Json).eye.hidden ? <EyeOff size={12} /> : <Eye size={12} />}</span>}</span>{r.label}</div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function Cleanup({ film, say }: { film: string; say: (s: string) => void }) {
  const r = useLoad(() => tool("hub_cleanup", { film }), [film]);
  const items: Json[] = r.data?.items || [];
  if (!items.length) return null;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <h2>{tx("Cleanup")}</h2>
      {items.map((x) => (
        <div key={x.path} className="rowx" style={{ fontSize: 12 }}>
          <span className="grow sec" title={x.path}>{x.why}</span>
          <span className="num muted">{(x.bytes / 1e6).toFixed(0)} MB</span>
          <button className="btn sm ghost" onClick={() => tool("trash", { path: x.path }).then(() => { say(tx("Moved to the Recycle Bin")); r.reload(); }).catch((e) => say(e.message))}>{tx("To Recycle Bin")}</button>
        </div>
      ))}
    </div>
  );
}
