# Modes: Super fast, Fast, Linnea, Linnea xhigh, Linnea max

Linnea 0.7.0 adds five **modes**. A mode decides how much Linnea checks, how big the frames it shows are, and how
much it says to an AI agent over MCP and to the assistant inside the app. **Linnea** is the default and works exactly
as before, so nothing changes until you pick another one in **Settings → Modes**.

On a sample film session, **Super fast** costs an agent about **half the tokens** of Linnea and **Fast** about
**two thirds**. **Linnea xhigh** and **Linnea max** spend a little more on the agent's side and much more care (and
time) on the checks and on the in-app assistant.

| Mode | For | Agent tokens in the sample session | vs Linnea | One `hub_live` check | Seconds checked | Frame size | Answers |
|---|---|---:|---:|---:|---:|---:|---|
| **Super fast** | quick drafts, small fixes | ~23,900 | 51% | 0.9 s | 3 | 35% | minimal, short replies |
| **Fast** | everyday edits | ~32,700 | 69% | 1.3 s | 5 | 50% | compact, short replies |
| **Linnea** (default) | as Linnea always worked | ~47,100 | 100% | 1.6 s | 9 | 100% | full |
| **Linnea xhigh** | finished work | ~51,000 | 108% | 2.1 s | 15 | 100% | full |
| **Linnea max** | the most careful pass | ~48,400 | 103% | 3.0 s | 24 | 100% | full |

<sub>Measured on Linnea 0.7.0 with [`docs/modes-bench.py`](modes-bench.py): the same 20 steps on a 20-second
1080×1920 film that takes about 60 ms to draw a frame. Text tokens are estimated as characters ÷ 4; picture tokens
follow Claude's rule (width × height ÷ 750, long side fitted into 1568 px). Your films and your agent will differ.</sub>

## What an agent reads in the sample session

```mermaid
xychart-beta
    title "Agent tokens for the same 20 steps (thousands)"
    x-axis ["Super fast", "Fast", "Linnea", "xhigh", "max"]
    y-axis "tokens (k)" 0 --> 55
    bar [23.9, 32.7, 47.1, 51.0, 48.4]
```

The session: connect (instructions and the tool list), `hub_new_film`, then five rounds of `hub_live` → `hub_frame`
(a contact sheet) → `hub_frame t=…` (one frame), with `hub_elements` and `hub_notes` twice. This is the loop the
skill asks for: write, check, look, stop for notes.

| Step (calls) | Super fast | Fast | Linnea | xhigh | max |
|---|---:|---:|---:|---:|---:|
| Instructions (1) | 420 | 420 | 1,220 | 1,260 | 1,260 |
| Tool list (1) | 15,050 | 16,800 | 17,840 | 17,840 | 17,840 |
| `hub_new_film` (1) | 1,990 | 1,990 | 2,240 | 2,240 | 2,230 |
| `hub_live` (5) | 860 | 1,880 | 3,330 | 3,450 | 3,440 |
| `hub_frame` sheets (5): text + pictures | 640 + 1,950 | 940 + 5,690 | 1,660 + 9,250 | 2,270 + 12,340 | 2,770 + 9,250 |
| `hub_frame` one frame (5): text + pictures | 140 + 1,700 | 200 + 3,460 | 250 + 9,220 | 250 + 9,220 | 250 + 9,220 |
| `hub_elements` (2) | 970 | 1,130 | 1,940 | 1,940 | 1,940 |
| `hub_notes` (2) | 160 | 160 | 170 | 170 | 170 |
| **Total** | **~23,900** | **~32,700** | **~47,100** | **~51,000** | **~48,400** |

```mermaid
xychart-beta
    title "Picture tokens vs text tokens (thousands)"
    x-axis ["Super fast", "Fast", "Linnea", "xhigh", "max"]
    y-axis "tokens (k)" 0 --> 32
    bar [3.6, 9.1, 18.5, 21.6, 18.5]
    line [20.2, 23.5, 28.6, 29.4, 29.9]
```

<sub>Bars: pictures. Line: text.</sub>

What the numbers say:

- **Pictures are the biggest lever.** A full 1080×1920 frame costs an agent about 1,800 tokens. Super fast shows it at
  35% (about 340) and draws contact sheets with 200-pixel tiles, so five rounds of looking cost 3,600 picture tokens
  instead of 18,500.
- **The tool list is paid once per session, and it is large.** About 115 tools are around 18,000 tokens. Compact and
  minimal answers shorten their descriptions; the **Films and designs** tool set (Settings → Modes → Tool list) leaves
  out the footage tools: Super fast with it drops to **~18,600** tokens (40% of Linnea). Many agents, Claude Code
  among them, load a long tool list on demand, which lowers this part for every mode.
- **Checks repeat, so their answers add up.** Compact answers leave out the long fix texts an agent has already seen
  and turn a check's long element list into a count; minimal answers keep only the problems and the next step.
- **xhigh and max are about care, not tokens.** On the agent's side they cost about the same as Linnea (max's 16
  frames fit the same one contact sheet as Linnea's 9, at a smaller size each). The difference is in the checks and in
  the in-app assistant.

## How long the checks take

```mermaid
xychart-beta
    title "Five hub_live checks on a film that draws a frame in 60 ms (seconds)"
    x-axis ["Super fast", "Fast", "Linnea", "xhigh", "max"]
    y-axis "seconds" 0 --> 16
    bar [4.3, 6.3, 8.0, 10.7, 14.9]
```

`hub_live` loads the film headless, runs `renderOut` at a few **probe points** (to catch errors) and matches every
drawing to its element at a number of **checked seconds** (to find drawings outside `el()` and leftovers). Both grow
with the mode, and so does the time: a check in Linnea max takes about twice as long as in Linnea. With the check
**off** (possible in any mode), `hub_live` answers at once and checks nothing.

## Every setting in every preset

| Setting | Super fast | Fast | Linnea | xhigh | max |
|---|---|---|---|---|---|
| Check (`hub_live`) | on | on | on | on | on |
| Seconds checked | 3 | 5 | 9 | 15 | 24 |
| Probe points | 2 | 3 | 5 | 8 | 12 |
| Cover picture after a check | off | on | on | on | on |
| Frame size (`hub_frame`) | 35% | 50% | 100% | 100% | 100% |
| Frames across the film | 4 | 6 | 9 | 12 | 16 |
| Contact sheet tile | 200 px | 280 px | 480 px | 480 px | 480 px |
| Preview in the app | 1/4 | 1/2 | 1/1 | 1/1 | 1/1 |
| Answers to agents | minimal | compact | full | full | full |
| Reply length asked for | short | short | normal | normal | normal |
| Tool list | all | all | all | all | all |
| Assistant thinking effort (Claude) | low | low | model default | xhigh | max |
| Assistant steps per request | 10 | 18 | 30 | 45 | 60 |
| Earlier requests remembered | 1 | 2 | 3 | 5 | 8 |
| Frames the assistant looks at | 35% | 40% | 50% | 75% | 100% |
| Tool result the assistant reads | 8,000 ch | 12,000 ch | 24,000 ch | 48,000 ch | 96,000 ch |
| Longest assistant answer | 8,000 tok | 12,000 tok | 16,000 tok | 24,000 tok | 32,000 tok |

Every one of these can be changed on its own in **Settings → Modes**; a dot marks the ones changed by hand, and
**Back to the preset** drops them. The **?** beside each setting says what it gains and what it gives up.

## What each mode gives up

| Mode | Gains | Gives up |
|---|---|---|
| **Super fast** | About half the tokens; checks and frames come back fastest | Only 3 seconds checked: drawings outside `el()` and leftovers can slip through. Frames at a third of the size: small text and thin lines are hard to judge. Answers drop fix texts and lists; tool descriptions are one sentence. The assistant thinks little and stops after 10 steps |
| **Fast** | About two thirds of the tokens; checks still run on 5 seconds | Frames at half size. Fix texts the agent has seen are left out. The assistant thinks less and stops after 18 steps |
| **Linnea** | Everything as before: 9 seconds checked, full frames, full answers | Nothing |
| **Linnea xhigh** | 15 seconds and 8 probes checked, 12 frames, a deeper-thinking assistant with 45 steps | Checks take about a third longer; more tokens and a higher bill for the in-app assistant |
| **Linnea max** | 24 seconds and 12 probes, 16 frames, the assistant at maximum thinking with 60 steps | Checks take almost twice as long; the in-app assistant can cost several times more than in Linnea |

The **in-app assistant** runs on your own API key, so its settings change your bill directly. Its effort (Claude's
`output_config.effort`) is sent only for Claude models; Linnea's own mode sends none, so the model keeps its
default. A model that takes no effort setting is asked again without it.

## Agents over MCP

- An agent **starts in the mode saved in Settings**. Its instructions name the mode when it is not Linnea.
- When you ask it ("switch to super fast", "turn the check off"), it calls the `mode` tool: `mode preset=turbo`,
  `mode checks={on: false}`, `mode reset=true`. The change lasts for **that connection only**; what is saved in
  Settings stays as it is. Only the Settings screen (or `linnea mode preset=…` in a terminal) saves a mode.
- `mode` with no arguments shows the mode in force, every setting in it and what it gives up.
- A change of tool set tells the agent to fetch the tool list again (`notifications/tools/list_changed`).
- With the check off, `hub_live` says so in its answer (`checks.off`), so the agent knows nothing was checked.
