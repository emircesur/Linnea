// Settings > Modes: the five presets (Super fast to Linnea max) and every setting inside them, each with a "?" that
// says what it gains and what it gives up. The mode is saved here only; an agent over MCP starts in it and, when the
// person asks, switches for its own connection without changing what is saved.
import { useState } from "react";
import { tx } from "./i18n";
import { Json, saveSettings, tool, useLoad } from "./api";

type Preset = { id: string; name: string; about: string; tokens: string; check: string; speed: number; care: number; gains: string[]; loses: string[] };

// Measured on a sample film session (docs/modes.md): the agent's tokens for the same 20 steps, and one hub_live.
const presets = (): Preset[] => [
  {
    id: "turbo", name: tx("Super fast"), about: tx("The least checking, the smallest pictures and the shortest answers"), tokens: "~24k", check: "0.9 s", speed: 5, care: 1,
    gains: [tx("About half the tokens of Linnea in the sample film"), tx("Checks and frames come back fastest")],
    loses: [tx("Only 3 seconds of the film are checked: drawings outside el() and leftovers can slip through"), tx("Frames at a third of the size: small text and thin lines are hard to judge"), tx("Answers leave out fix texts and long lists; tool descriptions are one sentence"), tx("The in-app assistant thinks little and stops after 10 steps")],
  },
  {
    id: "fast", name: tx("Fast"), about: tx("Lighter checks, half-size frames and compact answers"), tokens: "~33k", check: "1.2 s", speed: 4, care: 2,
    gains: [tx("About two thirds of the tokens of Linnea"), tx("Checks still run, on 5 seconds of the film")],
    loses: [tx("Frames at half size"), tx("Answers leave out fix texts the agent has already seen"), tx("The in-app assistant thinks less and stops after 18 steps")],
  },
  {
    id: "linnea", name: "Linnea", about: tx("The way Linnea always works (the default)"), tokens: "~47k", check: "1.6 s", speed: 3, care: 3,
    gains: [tx("Full checks on 9 seconds, full-size frames, full answers"), tx("Exactly as Linnea worked before modes")],
    loses: [],
  },
  {
    id: "xhigh", name: "Linnea xhigh", about: tx("More of the film checked and a deeper-thinking assistant"), tokens: "~51k", check: "2.2 s", speed: 2, care: 4,
    gains: [tx("15 seconds checked, 8 probes, 12 frames to look at"), tx("The in-app assistant thinks harder (xhigh) and may take 45 steps")],
    loses: [tx("Checks take about a third longer"), tx("More tokens, and a higher bill for the in-app assistant")],
  },
  {
    id: "max", name: "Linnea max", about: tx("Everything at its most careful; slow and costly"), tokens: "~48k", check: "2.9 s", speed: 1, care: 5,
    gains: [tx("24 seconds checked, 12 probes, 16 frames across the film"), tx("The in-app assistant at maximum thinking, 60 steps and the longest answers")],
    loses: [tx("Checks take almost twice as long as Linnea"), tx("The in-app assistant can cost several times more than in Linnea")],
  },
];

function Help({ text }: { text: string }) {
  return <span className="help" tabIndex={0} role="note" aria-label={text} data-tip={text}>?</span>;
}

function Meter({ n, label }: { n: number; label: string }) {
  return (
    <div className="mode-meter" title={label}>
      <div className="ml">{label}</div>
      {[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= n ? "on" : ""} />)}
    </div>
  );
}

const tradeText = (p: Preset) => [...p.gains.map((g) => "+ " + g), ...p.loses.map((l) => "− " + l)].join("\n");

function Seg<T extends string | number | boolean>({ value, options, set }: { value: T; options: [T, string][]; set: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => <button key={String(v)} className={value === v ? "on" : ""} onClick={() => set(v)}>{l}</button>)}
    </div>
  );
}

function Num({ value, min, max, set }: { value: number; min: number; max: number; set: (v: number) => void }) {
  return (
    <input className="input num" type="number" style={{ maxWidth: 96 }} key={value} defaultValue={value} min={min} max={max}
      onBlur={(e) => { const v = Math.round(+e.target.value); if (Number.isFinite(v) && v !== value) set(Math.min(max, Math.max(min, v))); }} />
  );
}

export function ModeSettings({ say }: { say: (s: string) => void }) {
  const m = useLoad<Json>(() => tool("mode"), []);
  const [busy, setBusy] = useState(false);
  const d = m.data;
  const save = async (patch: Json) => {
    setBusy(true);
    try { await saveSettings({ mode: patch }); m.reload(); } catch (e: any) { say(e.message); }
    setBusy(false);
  };
  if (!d) return <div className="muted">{tx("Loading")}</div>;
  const s = d.settings;
  const P = presets();
  const cur = P.find((p) => p.id === d.mode) || P[2];
  const changed: string[] = d.changed_by_hand || [];
  // a preset starts clean: the settings changed by hand go
  const pick = (id: string) => save({ preset: id, checks: null, frames: null, detail: null, reply: null, tools: null, preview: null, assistant: null }).then(() => say(tx("Mode: {0}", P.find((p) => p.id === id)?.name || id)));
  const one = (k: string, v: Json) => save({ [k]: v });
  const mark = (k: string) => changed.some((c) => c === k || c.startsWith(k + ".")) ? <span className="chg" title={tx("Changed by hand")}>●</span> : null;
  const scales: [number, string][] = [[0.25, "25%"], [0.35, "35%"], [0.5, "50%"], [0.75, "75%"], [1, "100%"]];
  return (
    <div className="stack lg">
      <section>
        <h2>{tx("Mode")}</h2>
        <p className="sec" style={{ marginBottom: 12 }}>{tx("How much Linnea checks, how big the frames it shows are and how much it says, to agents over MCP and in the in-app assistant. Linnea is the default and works as it always did.")}</p>
        <div className="mode-cards">
          {P.map((p) => (
            <button key={p.id} disabled={busy} className={`opt mode-card ${d.mode === p.id ? "on" : ""}`} onClick={() => d.mode !== p.id && pick(p.id)}>
              <b>{p.name} <Help text={tradeText(p) || tx("Nothing given up: this is how Linnea always works.")} /></b>
              <span>{p.about}</span>
              <Meter n={p.speed} label={tx("Speed")} />
              <Meter n={p.care} label={tx("Care")} />
              <span className="num mode-fig">{tx("{0} tokens · check {1}", p.tokens, p.check)}</span>
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>{tx("Tokens: what an agent reads in the same sample film session (20 steps). Check: one hub_live on a film that takes 60 ms a frame. Measured on Linnea 0.7.0; your films will differ.")}</p>
        <div className="card box mode-trade">
          <div><b className="good">{tx("Gains")}</b>{cur.gains.map((g, i) => <div key={i}>+ {g}</div>)}</div>
          <div><b className="bad">{tx("Gives up")}</b>{cur.loses.length ? cur.loses.map((l, i) => <div key={i}>− {l}</div>) : <div className="muted">{tx("Nothing: this is how Linnea always works.")}</div>}</div>
        </div>
        {changed.length > 0 && (
          <div className="rowx" style={{ marginTop: 8 }}>
            <span className="sec" style={{ fontSize: 12 }}>{tx("{0} with {1} setting(s) changed by hand", cur.name, changed.length)}</span>
            <button className="btn sm ghost" disabled={busy} onClick={() => pick(d.mode)}>{tx("Back to the preset")}</button>
          </div>
        )}
      </section>

      <section>
        <h2>{tx("Check")} <Help text={tx("hub_live loads the film like the renderer does and reports errors, drawings outside el() and leftovers. More seconds and probes find more, and take longer.")} /></h2>
        <div className="card box list-rows">
          <div className="line">
            <div>{tx("Check")} {mark("checks.on")}<small>hub_live</small></div>
            <Seg value={!!s.checks.on} options={[[true, tx("On")], [false, tx("Off")]]} set={(v) => one("checks", { on: v })} />
            <Help text={tx("+ Off: hub_live answers at once and costs almost nothing.\n− Off: nothing is loaded, so errors and drawings the person cannot select in Layers are not reported. Turn it on before calling a film done.")} />
          </div>
          <div className="line">
            <div>{tx("Seconds checked")} {mark("checks.seconds")}<small>1–60</small></div>
            <Num value={s.checks.seconds} min={1} max={60} set={(v) => one("checks", { seconds: v })} />
            <Help text={tx("The seconds of the film where every drawing is matched to its element (9 in Linnea).\n+ Fewer: a faster check.\n− Fewer: a drawing outside el() that shows only between them is missed.")} />
          </div>
          <div className="line">
            <div>{tx("Probe points")} {mark("checks.probes")}<small>1–30</small></div>
            <Num value={s.checks.probes} min={1} max={30} set={(v) => one("checks", { probes: v })} />
            <Help text={tx("Seconds where renderOut is run to catch errors, first to last (5 in Linnea).\n+ More: an error in one scene is found.\n− More: a slower check.")} />
          </div>
          <div className="line">
            <div>{tx("Cover picture")} {mark("checks.cover")}</div>
            <Seg value={!!s.checks.cover} options={[[true, tx("On")], [false, tx("Off")]]} set={(v) => one("checks", { cover: v })} />
            <Help text={tx("A fresh frame for the film's card in the list after each check.\n− Off: the card keeps an older picture; saves one frame per check.")} />
          </div>
        </div>
      </section>

      <section>
        <h2>{tx("Frames")} <Help text={tx("What hub_frame shows when the agent asks for no particular second, and the size of each picture. Pictures are the largest part of what an agent reads.")} /></h2>
        <div className="card box list-rows">
          <div className="line">
            <div>{tx("Frame size")} {mark("frames.scale")}</div>
            <Seg value={+s.frames.scale} options={scales} set={(v) => one("frames", { scale: v })} />
            <Help text={tx("+ Smaller: far fewer picture tokens (a full 1080×1920 frame is about 1,800).\n− Smaller: small text, thin lines and edges are hard to judge.")} />
          </div>
          <div className="line">
            <div>{tx("Frames across the film")} {mark("frames.count")}<small>1–48</small></div>
            <Num value={s.frames.count} min={1} max={48} set={(v) => one("frames", { count: v })} />
            <Help text={tx("+ More: more of the film is seen at once.\n− More: each frame is smaller on the contact sheet, and it takes longer to draw.")} />
          </div>
          <div className="line">
            <div>{tx("Contact sheet tile")} {mark("frames.tile")}<small>120–960 px</small></div>
            <Num value={s.frames.tile} min={120} max={960} set={(v) => one("frames", { tile: v })} />
            <Help text={tx("The width of each frame on the contact sheet (480 px in Linnea).\n+ Smaller: the sheet costs a fraction of the tokens.\n− Smaller: details are lost; above about 500 px the agent's own resize takes them away anyway.")} />
          </div>
          <div className="line">
            <div>{tx("Preview in the app")} {mark("preview")}</div>
            <Seg value={+s.preview} options={[[1, "1/1"], [0.5, "1/2"], [0.25, "1/4"]]} set={(v) => one("preview", v)} />
            <Help text={tx("The size the live preview starts at on this computer, until you pick one on the frame.\n+ Smaller: smoother playback on a slow computer.\n− Smaller: a softer picture. Renders are never affected.")} />
          </div>
        </div>
      </section>

      <section>
        <h2>{tx("Answers to agents")} <Help text={tx("What Claude Code and other MCP clients read from Linnea. Every token they read is paid for and fills their context.")} /></h2>
        <div className="card box list-rows">
          <div className="line">
            <div>{tx("Detail")} {mark("detail")}</div>
            <Seg value={s.detail} options={[["full", tx("Full")], ["compact", tx("Compact")], ["minimal", tx("Minimal")]]} set={(v) => one("detail", v)} />
            <Help text={tx("Full: every result whole (Linnea).\nCompact: fix texts the agent has seen leave, long element lists become a count, tool descriptions are two sentences, no spaces in JSON.\nMinimal: only problems and the next step, one-sentence tool descriptions.\n− Less detail: the agent may need an extra call to learn what it left out.")} />
          </div>
          <div className="line">
            <div>{tx("Reply length")} {mark("reply")}</div>
            <Seg value={s.reply} options={[["normal", tx("Normal")], ["short", tx("Short")]]} set={(v) => one("reply", v)} />
            <Help text={tx("Short asks the agent and the in-app assistant for one or two sentences.\n+ Fewer output tokens, quicker to read.\n− A request, not a rule: an agent may still write more; you hear less about how a change was made.")} />
          </div>
          <div className="line">
            <div>{tx("Tool list")} {mark("tools")}</div>
            <Seg value={s.tools} options={[["all", tx("All")], ["films", tx("Films and designs")], ["reels", tx("Footage reels")]]} set={(v) => one("tools", v)} />
            <Help text={tx("The tools an agent is shown when it connects (about 115).\n+ Films and designs only: about 30% fewer tokens at the start of each session.\n− A tool outside the set is refused until the agent switches back with mode tools=all.")} />
          </div>
        </div>
      </section>

      <section>
        <h2>{tx("In-app assistant")} <Help text={tx("The assistant inside Linnea (Settings > AI and agents). It runs on your own API key, so these settings change its bill.")} /></h2>
        <div className="card box list-rows">
          <div className="line">
            <div>{tx("Thinking effort")} {mark("assistant.effort")}<small>Claude</small></div>
            <Seg value={s.assistant.effort} options={[["", tx("Model default")], ["low", "low"], ["medium", "medium"], ["high", "high"], ["xhigh", "xhigh"], ["max", "max"]]} set={(v) => one("assistant", { effort: v })} />
            <Help text={tx("How long Claude thinks before it acts (Claude models only).\n+ Higher: better plans on hard changes.\n− Higher: slower answers and more output tokens.")} />
          </div>
          <div className="line">
            <div>{tx("Most steps")} {mark("assistant.steps")}<small>3–100</small></div>
            <Num value={s.assistant.steps} min={3} max={100} set={(v) => one("assistant", { steps: v })} />
            <Help text={tx("Tool calls the assistant may make for one request (30 in Linnea; a footage reel gets four fifths).\n+ More: big changes finish.\n− More: a request can cost more before it stops.")} />
          </div>
          <div className="line">
            <div>{tx("Earlier requests remembered")} {mark("assistant.history")}<small>0–20</small></div>
            <Num value={s.assistant.history} min={0} max={20} set={(v) => one("assistant", { history: v })} />
            <Help text={tx("+ More: \"do the same for the title\" works.\n− More: every request carries them, so each one costs more.")} />
          </div>
          <div className="line">
            <div>{tx("Frames it looks at")} {mark("assistant.frame_scale")}</div>
            <Seg value={+s.assistant.frame_scale} options={scales} set={(v) => one("assistant", { frame_scale: v })} />
            <Help text={tx("The size of the frames the assistant looks at (50% in Linnea).\n+ Smaller: fewer picture tokens.\n− Smaller: it sees less detail.")} />
          </div>
          <div className="line">
            <div>{tx("Tool result it reads")} {mark("assistant.result_chars")}<small>{tx("characters")}</small></div>
            <Num value={s.assistant.result_chars} min={2000} max={200000} set={(v) => one("assistant", { result_chars: v })} />
            <Help text={tx("The most of one tool result the assistant reads (24,000 characters in Linnea).\n+ Less: cheaper steps.\n− Less: the end of a long file or list is cut off.")} />
          </div>
          <div className="line">
            <div>{tx("Longest answer")} {mark("assistant.max_tokens")}<small>tokens</small></div>
            <Num value={s.assistant.max_tokens} min={1024} max={32000} set={(v) => one("assistant", { max_tokens: v })} />
            <Help text={tx("The most one model answer may write (16,000 in Linnea).\n− Too low: a long file write is cut off and the assistant has to ask again.")} />
          </div>
        </div>
      </section>

      <section>
        <h2>{tx("Agents over MCP")}</h2>
        <p className="sec">{tx("An agent starts in the mode saved here. When you ask it (\"switch to super fast\"), it changes the mode for its own connection with the mode tool; what is saved here stays as it is. Only this screen saves a mode.")}</p>
      </section>
    </div>
  );
}
