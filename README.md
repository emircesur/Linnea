<div align="center">

# Linnea

**Claude writes the video, and the picture. You finish it by hand.**

A local video suite for Windows, macOS and Linux: films and social media pictures written as code by Claude,
edited with drag and drop, rendered on your own machine, and long recordings cut into vertical clips.

<img src="docs/images/02-edit-by-hand.png" alt="A film open in Linnea: a title selected on the frame, its position, size, colour and timing in the panel on the right, every element on the timeline" width="100%">

</div>

---

## Why

Claude can already make a video: it writes the film as code, every second of it. The trouble starts after
the first draft. The title sits two pixels too low, a card shows up half a second late, a colour is wrong.
Each of those fixes means another prompt, another read of the code, another rewrite, and another round of
tokens, for a change you could have made with your mouse in a second.

**Linnea closes that gap.**

- **Edit by hand what Claude made.** Every title, card, character and object the film draws is a box you
  can click. Drag it, resize it, turn it, retype it, recolour it, retime it, keyframe it. No prompt, no tokens.
  Linnea checks that Claude really drew everything as an element: anything left outside the Layers panel is
  marked in red on the frame, Claude is told to fix it before it calls the film done, and one click asks the
  assistant to do it.
- **Your edits survive Claude's rewrites.** They live next to the code, not in it, so when Claude changes
  the film for you, your hand edits stay where you put them.
- **Prompt only for what needs a mind.** Leave a note on a frame, draw a circle on it, and Claude reads the
  close-up. Small fixes stay with you; real changes go to Claude.
- **You render.** Rendering runs on your computer, with your GPU. When only a few seconds changed, only
  those seconds are drawn again.
- **And it is a full video suite.** Drop in an hour-long recording and Linnea finds the moments that stand
  on their own, turns them into 9:16 reels, and lets you cut them by editing the transcript.

| A change like this | With prompts alone | In Linnea |
|---|---|---|
| Move a title, make it bigger | A prompt, a read of `film.js`, a rewrite, a check | Drag it. Zero tokens |
| Fix a typo on screen | The same round trip | Double-click and type |
| A card should appear at 2.5 s, not 2 s | The same round trip | Drag its bar on the timeline |
| Make the final video | Ask the agent to render, wait | Press **Render**; only changed chunks redraw |
| "This frame looks off" | Describe it in words | Draw on the frame; Claude sees the close-up |

---

## What it does

### Films written as code, edited like a design tool

<img src="docs/images/01-films.png" alt="The films page with three films" width="100%">

Claude writes a film as a web page whose `renderOut(t)` draws second `t`. Linnea plays it live, straight
from the code, with no render in between, and reloads the preview the moment Claude saves a change.

- Click any element on the frame to select it: move, scale, rotate, fade, hide, retime, keyframe.
- A layout like a desktop editor: **Layers / Add / Notes** on the left, **Properties** on the right, a
  zoomable timeline below with one lane per layer. Everything is also in the **Edit** and **View** menus,
  on right-click, and in a command palette (`Ctrl+K`).
- Add your own layers on top: titles, subtitles, caption boxes, typewriter text, counters, handwriting,
  boxes, circles, rings, gradients, arrows, progress bars, pictures, a phone, lower thirds and puppets.
  Click a tile to add it at the playhead, or drag it onto the frame.
- On the frame: eight handles and a turn handle, smart guides that snap to the frame and to the other layers,
  Shift-click to select several, align and spread them, arrow keys to nudge.
- Each property (X, Y, size, angle, scale, opacity, and a puppet's numbers) has its own keyframe diamond;
  numbers scrub by dragging their label. One click adds motion presets (rise, drop, slow zoom, pulse, float,
  shake, wiggle, spin), separate in and out animations (slide, pop, zoom, spin, blur, wipe), shadows, blend
  modes, gradients, borders, mirroring, typewriter text and text looks. Save any layer as your own preset.
- On the timeline: split at the playhead (`S`), trim to the playhead (`Alt+[` / `Alt+]`), drag keyframes and
  puppet states, snapping to the playhead, scene cuts and other bars, `Ctrl` + wheel to zoom, `I` / `O` for a range.
- **Video and sound on the film**: drop a video on the frame (or Add → Video). It plays in the preview and every
  rendered frame shows its exact frame; trim where it starts, speed it up, loop it, crop it, round its corners.
  Its sound goes into the film's mix as a clip that follows the layer. Add sounds from Add → Sound or by dropping them.
- **Groups**: `Ctrl+G` puts layers in a group that moves, turns, scales and fades them together; click once for
  the group, again for the layer inside. Groups fold in the layer stack and take their layers along on the timeline.
- **Curves and colours**: every keyframe has a curve editor (named eases or your own Bézier), and colours, shadows,
  sizes and other style values can be keyed and change smoothly over time.
- **Zoom the frame**: fit, 25–400 % or Ctrl + wheel around the pointer; the middle button drags it around.
- **Colour**: every picture and video layer has its own grade: exposure, warmth, tint, contrast, saturation
  and hue, three colour wheels (shadows, midtones, highlights), ready looks (teal and orange, bleach bypass,
  faded film, day for night…) and your own `.cube` LUT with an amount. One click compares it with the
  original; another gives every other clip the same colour. Previews and renders grade alike.
- **Scopes** (`U`): waveform, RGB parade, vectorscope and histogram of the frame on screen, live while it
  plays and while you drag.
- **Text by parts**: any text layer can come in letter by letter, word by word or line by line, each part
  rising, dropping, popping, blurring, sliding, spinning or waving in its turn, and leave the same way.
- **Camera**: one layer pans, zooms and turns the whole frame, the film's own drawing and every layer with it.
  Drag its box to frame the shot, key it to move, add a handheld shake. While you edit, the camera steps aside;
  playback, the camera view (`C`) and renders go through it.
- **On the beat**: Linnea listens to the film's music and finds its tempo and every beat. The beats show on the
  ruler, bars snap to them, and selected layers can be cut on the beat (or every two) from the playhead.
- **Captions from the voice**: the film's voice is transcribed on your computer and becomes a `Captions` group,
  one text layer per phrase, popping in word by word (or in a box, or plain). Restyle the group to change them all.
- **Markers**: `M` drops a marker at the playhead, `Shift+M` jumps to the next. Name them, colour them, drag
  them; Claude reads them too, so "the Hook marker" means that second.
- **Ready scenes**: a presenter with a speech bubble, like and subscribe, celebration, countdown, checklist,
  callout, quote card, before / after and a title intro, each placed as one group.
- **Copy, cut and paste everything**: layers (even from one film to another), the elements the film's code draws
  (a pasted copy is drawn by the same code and moves and times by itself) and sound clips, from the Layers panel,
  the timeline, the frame's right-click menu, the Edit menu or `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+D`. Copy and
  paste a layer's look too.
- **Nothing is stuck on the frame**: shapes and pictures the code draws outside its elements can still be
  selected, dragged, scaled, hidden and retimed one by one, and an element around others never covers them.
  Agents get the same hands through MCP: `hub_elements` lists everything on the frame and `hub_edit` moves,
  sizes, retimes, re-types, copies or deletes any of it.
- Undo and redo across everything, with `Ctrl+Z` / `Ctrl+Y`.
- **Film assistant**: ask in plain words and the assistant edits `film.js`, checks the page, looks at the
  frames it changed and shows every step. Each request can be shown as a diff and taken back.
- **Notes on frames**: press `N`, draw on the frame, write what is wrong. "Fix with assistant" works
  through all open notes; "Check the fixes" shows each one before and after.

### Designs: posts, carousels, covers and banners, written as code too

Claude codes a picture the way it codes a film, and you finish it by hand in the same editor.

- **The sizes of every network**, ready to pick: Instagram post, portrait, landscape, story and reel cover;
  TikTok photo post; YouTube thumbnail, banner and community post; X post and header; Facebook post, story and
  cover; LinkedIn post, carousel and banner; Pinterest pin; Threads; Bluesky; Twitch; Open Graph link previews;
  16:9 slides; A4 and posters; or any size you type. Each says what to keep clear (a story's bars, a banner's
  safe area).
- **One page or a carousel**: add, duplicate and remove pages; each page is one picture.
- **Everything editable**: every headline, shape, photo and logo the code draws is an element you can move,
  resize, turn, retype and recolour, and you can add your own titles, shapes, pictures and puppets on top.
- **The post with it**: caption, hashtags and alt text, with a character count for the network it goes to.
- **Export** to PNG, JPG or WebP (every page or one, see-through parts kept if you like), with the post's text
  in a file next to the pictures. **Copy at another size** turns a post into a story or a thumbnail into a banner.
- Agents get the same hands through MCP: `design_sizes`, `design_new`, `design_pages`, `design_post`,
  `design_resize`, `design_export`, and every film tool (`hub_live`, `hub_frame`, `hub_elements`, `hub_edit`…).

### Render on your own machine

<img src="docs/images/03-render.png" alt="The render menu: whole film, only the fixes, quick preview, encoder choice" width="100%">

- **Whole film**, **only the fixes** (just the 2-second chunks your fixed notes touched) or a **quick
  preview** at half size.
- NVIDIA, AMD and Intel hardware encoders, or x264 on the CPU.
- Every version is kept, and you can watch only what changed between two of them.
- **Open it in another editor**: the newest render goes to Final Cut Pro, Premiere Pro or DaVinci Resolve
  as a timeline, with each sound it was mixed from on a track of its own and your markers.

### One film, many languages

- Add a language and the film's on-screen texts are listed by element. Translate them yourself, let the
  built-in assistant do it, or hand it to Claude; the frame shows the language as you type.
- **Check layout** draws the film in that language and points at every text that now runs off the frame or
  got much wider, with the second it happens.
- Each language can have its own sound and renders as its own file (`film_de_v3.mp4`).
- Puppets a film made for itself are saved to the puppet library, so the next film can use them.

### Long videos into clips

<img src="docs/images/05-clips.png" alt="Highlights found in a podcast episode, each with a score for hook, flow and value" width="100%">

- Import a file or a link (YouTube and anything yt-dlp reads). Linnea transcribes it locally with
  whisper.cpp, with word timings.
- **Find clips**: every moment is scored for a hook in its first line, a clean ending and pace; an
  assistant can pick instead, and audio energy and visual cues can join the score.
- **Play** a candidate before you commit, then **Make reel**: pauses trimmed, the speaker's face tracked
  into a 9:16 frame, captions placed word by word, the strongest line copied to the front as a hook.
- Batch-render every clip in 9:16, 1:1, 4:5 or 16:9.
- **Finish it elsewhere**: the cut goes to Final Cut Pro or DaVinci Resolve (FCPXML), Premiere Pro (XML) or
  any editor (CMX 3600 EDL): every cut with its speed and hold, framed to the reel's size, the music on its
  own track and the captions as SRT.

### Cut by editing the text

<img src="docs/images/06-cut-by-text.png" alt="The transcript with a selection of words ready to cut" width="100%">

- Drag across words to select them, press `Del`: they are gone from the video, at once.
- `P` plays the selection. `Ctrl+Z` undoes.
- Search the transcript and cut every match. Cut "um" and "uh" in one click.
- Pauses show up as small chips between words: click one to cut it, or shorten every pause to a length
  you choose.
- Remove retakes, keeping the later, fluent attempt of each sentence.

### Puppets: reusable, animated drawings

<img src="docs/images/04-puppets.png" alt="The puppet library with a narrator character waving" width="100%">

- A library of drawings with parameters (colours, text) and named animations (idle, wave, write…).
- **Talking characters**: give a puppet a mouth and it moves with the film's voice and blinks on its own.
- **Puppet with AI**: describe one in words; the assistant draws it, tries it in a browser, looks at its
  own picture, fixes it and saves it.
- Turn any picture into a puppet, with its background removed by a local model.
- States blend smoothly into each other; linked films pick up library updates.
- Ready to use: a stick figure (walk, wave, cheer, jump, point, think, and it talks), a narrator, a tick or
  cross that draws itself, a clicking mouse pointer, a heart, confetti, a countdown ring, sparkles, a pencil
  and a speech bubble.
- **Puppets from bones**: build a skeleton (or start from a person or a chain), pose it by dragging bones and key
  poses for each state; parts can be shapes or cut-out pictures. **Puppets from frames**: pick several pictures
  and they play in turn like a flip book.
- In a film, start a state by clicking it at the playhead, see and drag states on the timeline, key a
  puppet's numbers over time, mirror it, or play it faster or slower.

### And more

- Styles, recipe packs and caption templates for reels; beats (big numbers, quotes, lists, memes, B-roll,
  kinetic text); sound effects levelled against the voice by role.
- Translation and dubbing (ElevenLabs, OpenAI, or Piper fully offline), automatic B-roll from Pexels,
  Pixabay or image models, eye-contact correction, speed ramps.
- Publish to YouTube, TikTok and Instagram from the app.
- Thumbnail studio: lay out a cover from a template, hand the brief to Claude, pick a variant.
- Storyboard strip under the preview (`B`), keyboard shortcuts for everything (`?`), and updates from
  GitHub from inside the app (Settings → Updates; on Windows it installs and restarts by itself).
- Delete (to the Recycle Bin), rename, duplicate, star, search and sort everything.
- English and Turkish interface (in Turkish the app is called **Linnea Kesit**).

---

## How it works

```mermaid
flowchart LR
    C["Claude Code"] -- "MCP: hub_new_film, design_new,<br/>hub_live, hub_frame, hub_notes…" --> K["Linnea<br/>(local tools)"]
    K -- "film.js<br/>window.renderOut(t)" --> F["Live preview"]
    U["You"] -- "drag, resize, retype,<br/>retime, notes" --> F
    F -- "your edits<br/>tweaks.json" --> K
    K -- "Render on your GPU" --> V["MP4"]
    K -- "Export" --> P["PNG / JPG / WebP"]
    R["Long recording"] --> K
    K -- "transcript, clips,<br/>9:16 reels" --> V
```

The app, the terminal (`linnea <tool> key=value`) and agents (over MCP) drive the same set of tools, so
whatever Claude does shows up in the open window, and whatever you do by hand is there for Claude to read.
Everything runs on your computer. Nothing is sent anywhere unless you choose an API service for a task.

---

## Install

Download the latest version from the [Releases](https://github.com/emircesur/Linnea/releases) page.

| System | Download | |
|---|---|---|
| **Windows 10 / 11** | `Linnea-Setup.exe` | Asks for your language, needs no administrator rights, and can connect itself to Claude Code. |
| **macOS** (Apple silicon) | `Linnea-…-macos-arm64.dmg` | Drag Linnea to Applications. Not notarized yet: the first time, right-click it and choose **Open**. |
| **macOS** (Intel) | `Linnea-…-macos-x64.dmg` | The same. |
| **Linux** (x86-64) | `Linnea-…-linux-x64.tar.gz` | Unpack it and run `./install.sh`. Needs WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`). |

Windows is the main platform. On first start there, open **Settings → Tools → Download missing**: it
fetches ffmpeg, yt-dlp, whisper.cpp and its model (about 2.5 GB). On macOS and Linux, install those tools
with your package manager instead (for example `brew install ffmpeg yt-dlp whisper-cpp`); Linnea finds
them on your `PATH`.

### Connect Claude Code

```bash
claude mcp add linnea -- "%LOCALAPPDATA%\Programs\Linnea\bin\linnea.exe" mcp
```

On macOS the command is inside the app: `/Applications/Linnea.app/Contents/MacOS/linnea`. On Linux,
`install.sh` offers to connect it for you.

Copy `skill/linnea` to `~/.claude/skills/linnea` so Claude knows the workflow. Then ask Claude Code to
"make a film in Linnea" and watch it appear.

For the built-in assistants (film assistant, puppet maker, translation), pick a model under
**Settings → Assistant**: Claude, OpenAI, or a local server such as Ollama or LM Studio.

---

## Build from source

Requirements: Rust (stable), Node.js 18 or newer with pnpm, Python 3, and Microsoft Edge or Chrome.

```bash
cd ui && pnpm install && pnpm build && cd ..
cargo build --release -p linnea-cli -p linnea-app
```

```bash
python pack.py
```

On macOS and Linux, `bash packaging/macos.sh` and `bash packaging/linux.sh` turn the same release build
into `Linnea.app` with a disk image, or a `.tar.gz` (Linux also needs `libgtk-3-dev`, `libwebkit2gtk-4.1-dev`
and `libxdo-dev` to build). Pushing a tag such as `v0.2.0` makes GitHub Actions build all three and publish
them as a release (`.github/workflows/release.yml`).

`pack.py` builds the Windows release binaries, packs them with the library and the interface, and writes the
installer to `dist/Linnea-Setup.exe`. If the folder is deep, set `CARGO_TARGET_DIR` to a short path to stay
under Windows' 260-character limit.

| Run | Command |
|---|---|
| The app | `target/release/linnea-app.exe` |
| Check the machine | `linnea doctor` |
| List the tools | `linnea tools` |
| Server only (browser at http://127.0.0.1:7790) | `linnea serve` |
| MCP server | `linnea mcp` |

### Layout

```
crates/core    the engine: import, transcription, analysis, styles, captions, films, puppets, render,
               jobs, the tool registry, MCP and the local server
crates/cli     linnea: the terminal and the MCP server
crates/app     the window (wry) around the same server
crates/setup   the installer
ui             the interface (Vite + React + TypeScript)
library        styles, recipes, sounds, fonts, puppets, film and design templates
skill/linnea   the skill that teaches agents the workflow
```

Settings live in `%APPDATA%\Linnea\config.json`, tools and models in `%LOCALAPPDATA%\Linnea`, and your work in
`Videos\Linnea`. The command and the MCP server are both called `linnea`.

Coming from a version that was still called Kesit? Run the new installer: it removes the old program
files, the `kesit` command and the `kesit` MCP entry, and moves your settings to the new folders. Your work
stays where it is (`Videos\Kesit` keeps working), and old projects and films open as before.
 LINNEA : A Swedish given name derived from the 18th-century Swedish scientist Carl Linnaeus (Carl von Linné) or the twinflower (Linnaea borealis), which was named in his honor.
---

## Credits and license

The code is MIT licensed. The license covers the code, not the Linnea name or logo: see
[License & Brand Guidelines](TRADEMARK.md) for what you may do with the name (say "made with Linnea", fork to
contribute, share unchanged releases) and what needs permission first (a renamed product, the logo, implied
endorsement, official-looking names).

The editing rules, style presets, recipe packs, the `reel.json` format and the CC0 sound pack come from
[ghost-editor](https://github.com/kurbaitaev/ghost-editor) (MIT, kurbaitaev); the originals are in
`library/upstream`, `library/recipes` and `library/references`. The tool registry, the terminal/MCP parity
and the review-note loop follow [VideoHub](https://github.com/TensaikunYT/Videohub) (MIT). The fonts are
under the SIL Open Font License.
