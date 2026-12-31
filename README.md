<div align="center">

<img src="assets/icon96.png" alt="Linnea" width="96">

# Linnea

**Claude writes the video, and the picture. You finish it by hand.**

A local video suite for Windows, macOS and Linux: films and social media pictures written as code by Claude,
edited with drag and drop, rendered on your own machine, and long recordings cut into vertical clips.

**New in 0.8: films written in C++ as well as JavaScript, side by side.** Both are edited by hand the same way,
over MCP too. [C++ films →](#films-in-c)

**Works with any AI that speaks MCP**, not only Claude: Claude Code, Codex, Gemini CLI, Cursor, VS Code, Windsurf,
or a local model in LM Studio. The examples here use Claude Code; [connect yours](#connect-your-ai).

[![Latest release](https://img.shields.io/github/v/release/emircesur/Linnea?style=for-the-badge&label=release&color=e9b84a)](https://github.com/emircesur/Linnea/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/emircesur/Linnea/total?style=for-the-badge&color=ef8a58)](https://github.com/emircesur/Linnea/releases)
[![Stars](https://img.shields.io/github/stars/emircesur/Linnea?style=for-the-badge&color=7cc6e2)](https://github.com/emircesur/Linnea/stargazers)
[![License: MIT](https://img.shields.io/github/license/emircesur/Linnea?style=for-the-badge&color=6f9341)](LICENSE)

![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat-square&logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-Apple%20silicon%20%26%20Intel-000000?style=flat-square&logo=apple&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-x86--64-FCC624?style=flat-square&logo=linux&logoColor=black)
![Rust](https://img.shields.io/badge/Rust-engine-B7410E?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-TypeScript-3178C6?style=flat-square&logo=react&logoColor=white)
[![JavaScript films](https://img.shields.io/badge/JavaScript-films-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](#films-written-as-code-edited-like-a-design-tool)
[![C++ films](https://img.shields.io/badge/C%2B%2B-films-00599C?style=flat-square&logo=cplusplus&logoColor=white)](#films-in-c)
![MCP](https://img.shields.io/badge/MCP-server-6c6fd2?style=flat-square)
![Claude Code](https://img.shields.io/badge/Claude%20Code-ready-d97757?style=flat-square&logo=anthropic&logoColor=white)
![Any MCP client](https://img.shields.io/badge/any%20MCP%20client-works-555?style=flat-square)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-support-FF5E5B?style=flat-square&logo=ko-fi&logoColor=white)](https://ko-fi.com/lvcyffer)

**[Download](https://github.com/emircesur/Linnea/releases/latest)** ·
**[What's new](https://github.com/emircesur/Linnea/releases)** ·
**[Modes](docs/modes.md)** ·
**[Looks](#looks-109-visual-languages)** ·
**[C++ films](#films-in-c)** ·
**[Features](#what-it-does)** ·
**[Install](#install)** ·
**[Build](#build-from-source)** ·
**[Contributors](#contributors)**

<img src="docs/images/02-edit-by-hand.png" alt="A chalkboard film open in Linnea: the red light wave selected on the frame, its place, size and timing in the panel on the right, every element on the timeline" width="100%">

<sub><i>Linnea</i>: a Swedish name after the botanist Carl Linnaeus, and the twinflower (<i>Linnaea borealis</i>) named in his honour.</sub>

</div>

---

<p align="center">
<img src="docs/images/10-edit-demo.gif" alt="Editing a film by hand in Linnea: the flower is dragged to the left, the title is moved beside it, made bigger from its corner and turned pink in the Properties panel" width="100%">
</p>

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
- **Start from a look, not a blank page.** Pick one of 109 looks or the Motion Graphics preset and Claude
  writes the film in that visual language from the first frame.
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

## Looks: 109 visual languages

<img src="docs/images/08-looks.png" alt="Five frames from films made in Linnea: a chalkboard lesson, a blueprint section drawing, a Roman floor mosaic, an impasto night sky and a motion graphics number" width="100%">

<sub>Frames from films written in Linnea with the looks <code>slate-chalk</code>, <code>section-drawing</code>, <code>tessera-floor</code>, <code>swirl-impasto</code> and the <code>motion</code> style, captured by the app itself.</sub>

A **look** is a whole visual language for a film or a design written as code: the surface (paper, slate,
glass, a screen), the marks (marker, pencil, carved ink, pixels, flat-shaded polygons), the palette, the
type, the frame rate it moves at, and the two or three signature moves that make a viewer recognise it.
Every look draws with one shared kit, `lookkit.js` (`window.LK`): seeded noise, line boil, draw-on
strokes, hatching, halftone, paper, film damage, pixel buffers, painterly brush fields, stone mosaics and a
small flat-shaded 3D, all pure functions of time so any frame in any order matches.

| Family | Looks | What it covers |
|---|:-:|---|
| ✏️ **Hand-drawn** | 10 | Marker, pencil, chalk, ballpoint, ink, wash, crayon. Strokes draw on, lines boil. |
| ✂️ **Paper and craft** | 5 | Cut paper, pop-up books, shadow puppets, plasticine, moved on threes. |
| 🖨️ **Print** | 6 | Woodcut, engraving, silkscreen, woodblock, art deco, stained glass. |
| 🟡 **Toon and vector** | 5 | Geometric explainers, dusk anime, stick people, space explainers, Memphis sets. |
| 🔬 **Screens and science** | 5 | Circuit boards, microscopes, wireframe HUDs, pixel RPGs, lidar points. |
| 🧊 **Dimensional** | 8 | Low-poly worlds, bricks, glass, retro consoles, voxels, maps, exploded views. |
| 🎞️ **Cinema** | 2 | Silent-era intertitles and newsreels: gate weave, flicker, scratches. |
| 📊 **Information** | 3 | Stickers, geometry proofs, a rising line graph. |
| ⚫ **Quiet minimal** | 2 | Pure black, hairlines, one dot, one lowercase line. |
| 🌀 **Abstract** | 2 | Goo, vector fields, particles. |
| 🏺 **Ancient and medieval art** | 11 | Cave ochre, tomb registers, black-figure vases, mosaics, illuminated pages, ink splash, Persian miniatures, frescoes. |
| 🖼️ **Old masters to post-impressionism** | 20 | Sfumato, chiaroscuro, baroque ceilings, Venetian light, impressionist dabs, impasto swirls, symbolist gold, pointillism. |
| 🟥 **Modern art and digital eras** | 14 | Art nouveau, cubism, primary grids, constructivism, pop dots, cut-outs, surreal dreams, 8-bit, early CG, Y2K. |
| 🎬 **Animation studios** | 7 | Hand-painted meadows, anime light, rubber-hose cartoons, sitcom wobble, paper-doll towns, soft CG. |
| 🎙️ **Video grammar** | 9 | Black proofs, keynote glass, data charts, scale zooms, evidence boards, cut-and-hold, kinetic type, host explainers. |

Agents reach them over MCP:

```text
looks                                     the catalogue (filter family=…, query=…)
look name=swirl-impasto                   one look in full: palette, type, technique, motion, signature, checks
hub_new_film title="…" look=slate-chalk   a new film that starts in that look
design_new … look=woodblock-wave          the same for a design
look_apply film=<id> look=<id>            bring a look into an existing film or design
```

Once a film has a look, the in-app assistant is told about it on every request and keeps to it. A look is
a technique, never a copy: Linnea paints in a period's manner and never redraws a known artwork, a
studio's characters or a channel's style. The whole catalogue is in [`library/looks`](library/looks/README.md).

---

## Motion Graphics

<img src="docs/images/07-motion-graphics.png" alt="A motion graphics film in Linnea: a bar chart selected on the frame, its keyframes and timing in the panel on the right" width="100%">

Flat geometric shapes and bold Inter type that move on a strict timing grid: everything enters fast and
lands soft, one accent per scene springs, numbers count up, charts build bar by bar, and every cut hides
behind a shape (bar, iris, slanted slab, blinds or a match cut). Music-led, with every hit on a beat.

- **For films:** `film_style film=<id> style=motion` copies the kit (`mg.js`) and the house fonts into the
  film and, on a blank film, writes a starter with four scenes and three different wipes. Every title,
  label, shape, counter, bar chart, dot grid, path, burst and wipe is drawn through `el()`, so each one is
  a layer you can drag, retime and keyframe.
- **For footage reels:** `style_apply style=motion` gives hype captions in Inter 800 with the spoken word
  on a primary box, scenes that wipe in, and an upbeat bed from the tracks tagged `motion`.
- **For agents:** `recipe name=motion` hands over the house look (palette, type, curves, timing grid,
  transitions, sound map) and a planning procedure, so each film gets a new hook, hero shape and ending
  inside one consistent style. See [`library/recipes/motion`](library/recipes/motion/README.md).

---

## Films in C++

An agent that is about to make a video in C++ (its own renderer, a frame loop, raw frames piped to ffmpeg)
can make it in Linnea instead, and the person edits it by hand like any other film. `hub_new_film code=cpp`
makes `film.cpp` with Linnea's one-header kit, `linnea.hpp`: `renderOut(g, t)` draws second `t` with the
same calls as an HTML canvas (`g.fillRect`, `g.arc`, `g.fillText`, `g.drawImage`, gradients, and footage with
`g.drawVideo`), and every
title, card and shape goes through `g.el(id, {.label, .x, .y, .t0, .t1, .text, .color}, draw)`.

```cpp
#include "linnea.hpp"
using namespace linnea;

void renderOut(Canvas& g, double t) {
  g.bg("#121212");
  g.el("title", {.label = "Title", .x = W / 2, .y = H / 2, .text = "Hello from C++", .color = "#fff"}, [&](const Def& p) {
    g.text(p.text, p.x, p.y, {.px = 110, .color = p.color, .alpha = ease::out(prog(t, 0, 0.8))});
  });
}
LINNEA_FILM(nullptr, renderOut)
```

- **No renderer to write.** No `main()`, frame loop, encoder or ffmpeg call: Linnea compiles the film (C++20
  with g++, clang++, MSVC or zig, whichever is on the computer; on Windows it also finds Visual Studio, MSYS2,
  WinLibs and LLVM, and Settings > Tools downloads zig in one click), runs it over every frame, plays it live and
  renders it. Every save rebuilds it and the preview reloads; compiler errors come back to the agent in
  `hub_live` (`checks.cpp`) and show on top of the preview.
- **Edited by hand like a JavaScript film.** Every `g.el()` is a layer: drag, resize, turn, fade, retime,
  re-type and recolour it, leave notes on frames, add sound clips, languages and layers. Agents get the same
  hands over MCP (`hub_elements`, `hub_edit`), so a small change costs a tool call, not another rewrite of the code.
- **Footage, type, puppets and languages.** `g.drawVideo("footage/talk.mp4", t - 2.0, x, y, w, h, {.fit = "cover"})`
  puts any second of a video in a box (cover, contain or fill, looped if you like); the preview plays it along and a
  render seeks every frame to exactly its picture. `textWidth()` and `g.measureText()` read the real advance widths
  out of the film's .ttf / .otf files, and `g.text()` takes `\n` for more lines. Library puppets go in with
  `g.puppet(id, {.use = "stickman", .states = {{"wave", 2}}})`, the same ones a JavaScript film uses (one saved in a
  JavaScript film included). Translations and re-typing reach every element's text, also inside a longer line the
  code made from it (`"Score: " + p.text`).
- **Renders you can trust.** A render keeps the scene of the build it checked, so saving film.cpp while it renders
  changes no frame. A film of 1080x1920, 60 s and 160 moving elements builds in under 5 s and renders in about
  a minute and a half on four cores.
- **Only your own C++ runs.** A C++ film is a program, so Linnea builds the ones made on this computer; a film
  folder that came from elsewhere is built only after you say yes (`hub_cpp_build allow=true`).

---

## What it does

### Films written as code, edited like a design tool

<img src="docs/images/01-films.png" alt="The films page with five films, each in its own look" width="100%">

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
- **Masks, keys and tracking**: a feathered or inverted rectangle or ellipse mask on any layer, a chroma key
  on pictures and videos (pick the colour with the dropper), and **Follow**, which tracks a point in a video and
  keys a layer onto it.
- **Your own fonts**: drop a font file on the frame or on a text layer; it joins your font library and every render.
- **Voice-over from a script**: each paragraph spoken by ElevenLabs, OpenAI or Piper and placed on the
  timeline, after the one before, at a time, at a marker or on the beat. For ElevenLabs, enter a voice ID
  in the Voice-over panel or save one in **Settings > AI and agents > Keys and services**. The saved ID
  also works for sentence-by-sentence dubbing.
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

<img src="docs/images/03-render.png" alt="The render menu: whole film, only the fixes, quick preview, encoder, ready outputs and animated pictures" width="100%">

- **Whole film**, **only the fixes** (just the 2-second chunks your fixed notes touched) or a **quick
  preview** at half size.
- NVIDIA, AMD and Intel hardware encoders, or x264 on the CPU.
- Every version is kept, and you can watch only what changed between two of them.
- **Delivery files** for other editors and the web: HEVC, AV1, ProRes 422 HQ and 4444, WebM or a PNG
  sequence, with a transparent background in ProRes 4444, WebM and PNG.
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
  GitHub from inside the app (Settings → Updates; on Windows it installs and restarts by itself, one Linnea at a time).
- Delete (to the Recycle Bin), rename, duplicate, star, search and sort everything.
- English, Turkish, Portuguese and German interface (in Turkish the app is called **Linnea Kesit**).

---

## How it works

```mermaid
flowchart LR
    C["Claude Code, Codex, Gemini CLI…<br/>(any MCP client)"] -- "MCP: hub_new_film, design_new,<br/>hub_live, hub_frame, hub_notes…" --> K["Linnea<br/>(local tools)"]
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

### Connect your AI

Linnea is an MCP server (`linnea mcp`), so any AI client that speaks MCP can use it. Claude Code:

```bash
claude mcp add linnea -- "%LOCALAPPDATA%\Programs\Linnea\bin\linnea.exe" mcp
```

Codex: `codex mcp add linnea -- "<path to linnea>" mcp`. Gemini CLI: `gemini mcp add linnea "<path to linnea>" mcp`.
Cursor, VS Code, Windsurf, LM Studio and other clients take the usual JSON:

```json
{ "mcpServers": { "linnea": { "command": "<path to linnea>", "args": ["mcp"] } } }
```

On Windows the path is `%LOCALAPPDATA%\Programs\Linnea\bin\linnea.exe`; on macOS the command is inside the app:
`/Applications/Linnea.app/Contents/MacOS/linnea`. On Linux, `install.sh` offers to connect it to Claude Code for you.
Settings → AI and agents shows the exact command for this computer.

To spend fewer tokens or get more careful work, pick a mode in **Settings → Modes** ([comparison](docs/modes.md)).

Copy `skill/linnea` to `~/.claude/skills/linnea` so Claude knows the workflow (other agents can read `skill/linnea/SKILL.md` as their instructions file). Then ask your agent to
"make a film in Linnea" and watch it appear.

For the built-in assistants (film assistant, puppet maker, translation), pick a model under
**Settings → AI and agents**: Claude, OpenAI, or a local server such as Ollama or LM Studio.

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

---

## Contributors

Linnea is better because of every person who sent a fix, a feature, a translation or a bug report.
**Thank you all.** 💛

<a href="https://github.com/emircesur/Linnea/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=emircesur/Linnea" alt="The people who contributed to Linnea" />
</a>

<sub>This wall updates by itself from GitHub's contributor list (via [contrib.rocks](https://contrib.rocks)): your face shows up here after your first merged pull request.
Want to join? Open an issue or a pull request, and see [License & Brand Guidelines](TRADEMARK.md) for forks.</sub>

<div align="center">

<br>

**If Linnea saves you a round of prompts, a ⭐ helps others find it.**

</div>
