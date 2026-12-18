---
name: linnea
description: "Make videos written as code (motion graphics, explainers, reels, any frame you can draw), in JavaScript or in C++ (use it whenever a video would be made in C++: no own renderer, frame loop or ffmpeg pipe), make pictures written as code the same way (social media posts, carousels, thumbnails, covers, banners, posters in the sizes of Instagram, TikTok, YouTube, X, Facebook, LinkedIn, Pinterest and more), and edit footage into vertical reels with Linnea, a local Rust editor, through its MCP tools (or `linnea <tool> key=value` in a terminal). Use when the user hands over a talking-head recording, a long video or a link and says \"edit this\", \"make a reel\", \"cut clips from this\", \"add captions\", \"remove the pauses\", \"pick the best takes\", names a style (clean, editorial, meme, cinematic, launch, kinetic, pop, or a recipe such as Clean OS, RESULT, Caption News, Swiss Grid) or a look for a film or picture drawn as code (hand-drawn, chalkboard, woodcut, pixel art, low-poly, clay, blueprint, newsreel, an art period or painter's manner such as cave painting, mosaic, baroque, impressionist, pop art, an animation-studio manner, or an explainer / video-essay grammar…), or left review notes in the Linnea window; or asks for a post, a carousel, a cover, a thumbnail or a banner \"in Linnea\"."
---

# Linnea

One recording in, one reel out. The creative work is choosing takes and planning beats; the tools do the
rest the same way every time: cut math, 9:16 framing on the face, captions, sound levels, the render check.
Nothing on screen says anything the speaker did not say. A meme is a reaction: it lands ON or just after
the punchline, never before it.

The planning rules come from ghost-editor (MIT, kurbaitaev); its full skill, playbook and every recipe's
SYSTEM.md are in the library (`library/upstream`, `library/recipes`, `library/references`). The review loop
(notes on frames, the agent fixes and marks them) follows VideoHub (MIT).

## Films written as code (Linnea's film contract)

A film is a folder with `index.html` (a fixed-size canvas) and `film.js`, where `window.renderOut(t)` draws
second `t`. Every second of the picture is code you control: graphics, type, charts, pictures and footage
(seek a `<video>` and return a promise), so nothing is out of reach of an edit.

```
hub_new_film title=... width=1080 height=1920 dur=20   the folder, from the template
  edit film.js (Write/Edit)                            renderOut(t) a pure function of t; READY; VH_SCENES
  audio/mix.wav                                        the sound (optional); the preview plays it
hub_live film=<id>      loads it headless: READY, renderOut errors, console errors; then shows it in Linnea
hub_frame film=<id> t=4.2 | from=2 to=6                look at your own frames (Read the jpg) before handing over
STOP: the user watches live and leaves notes on frames
hub_notes film=<id>     read images.crop, then images.annotated; t, t1, frame, chunks, narration
fix film.js -> hub_frame the same t -> hub_note_update id=... status=fixed reply="what changed"
```

- The picture is a pure function of `t`: no `Date.now()`, no state carried between frames, `rand(seed)`
  instead of `Math.random()`. Then any frame in any order matches, and partial renders join seamlessly.
- Keep `live.dur` in `.videohub/project.json` true (`hub_project set={live:{dur:N}}`).
- Do NOT render. The user renders in the app when they are happy; a partial render redoes only the
  2-second chunks your fixed notes touch. `hub_render` refuses agents unless the user allowed it.
- The preview reloads by itself when a code file changes; the user does not need to do anything.
- Changing film.js? Keep scenes in `window.VH_SCENES` so notes and the timeline stay labelled.

### Edits without code (tweaks.json; never delete them when editing the film)

- `hub_sound` / `hub_sound_apply` / `hub_sound_clip`: sound layers (stems voice, music, sfx, stems/*.wav, else
  the mix), levels in dB, mute, solo, removeMusic, ducking ranges, clips on the timeline (copied into
  vhaudio/). Apply rebuilds audio/mix.wav; the original stays as mix.vhorig.wav.
- Sounds you add to a film: put EACH effect, sting, riser and music piece on the timeline as its own clip
  (`hub_sound_clip film=… sound=whoosh at=2.4` for a library sound, `file=audio/pop.wav` for one in the film
  folder; `gain` in dB, `apply=true` rebuilds the mix). Never bake them into audio/mix.wav yourself: the user
  turns each clip up, down, off or solo in the Sound tab, and a sound inside the mix can only change with it.
  `hub_sound` lists the clips with their ids; `hub_sound clip={id, gain, mute, at} apply=true` changes one.
- `hub_2d`: 2D layers over the film (`items2d`: text, image, rect with a time range, px position and size,
  colours, fade). The linnea2d.js hook (in the template; `install=true` adds it) draws them after renderOut
  in the preview and in renders. Good for titles, labels and stickers the user wants to move by hand.
- **Rule, never skipped: every visible thing is an element.** Titles, texts, cards, shapes, drawings,
  characters, animals and props each go inside their own `el()` / `KE.text` / `KE.puppet` with a stable
  English id and label. Raw canvas drawing outside `el()` shows in the preview but NOT in the app's Layers
  panel or on its timeline, so the user cannot select, move or retime it. `hub_live` lists such drawings
  under `checks.not_editable` (boxes and seconds); the film is not done until that list is empty.
  Only a background that fills the frame may stay outside.
- **Rule: no leftovers.** A new film starts from a starter with three placeholder scenes (Start here, One
  idea / per scene / on the word). Replace them with the film's own scenes and delete every placeholder and
  every `el()` that draws nothing: the Layers panel lists only what the film shows. `hub_live` lists what is
  left under `checks.leftovers` (`template`, `empty`); the film is not done until that is gone too.
- Layer looks the user sets by hand, kept in `hub_2d` items: `grade` on picture and video layers
  (`{exposure, contrast, saturation, temp, tint, hue, lift / gamma / gain: {x, y, l}, lut: "vh2d/x.cube",
  lutMix}`: grade only when the user asks), `split` on text layers (`{by: char|word|line, anim:
  rise|drop|pop|fade|blur|slide|spin|wave, dur, stagger, order, out}`: each letter, word or line in its turn).
- Camera: one `{kind: "camera", x, y, w, h, rot, scale, keys, shake, shakeSpeed, bg}` layer in `items2d` is the
  part of the frame the film shows (the box fills the frame); key it to pan, zoom and turn over everything. Use it
  instead of moving every element when the user asks for a push-in, a pan or a camera shake.
- `hub_beats film=…` finds the music's tempo and beats (saved as tweaks.json `beats`); start cards, cuts and
  pops on `beats.times` when the film has music. `hub_captions film=…` (long) transcribes the film's voice into a
  `Captions` group of text layers (style pop | box | plain); run it when the user asks for captions or subtitles.
- Small changes to the frame ("move the title up", "make the logo bigger", "show the card a second later",
  "copy that badge to the right") are edits, not code: `hub_elements film=…` lists every element and layer
  with its id, box and seconds; `hub_edit film=… id=…` takes `dx` / `dy` (or `by: [x, y]`), `scale`, `rot`,
  `opacity`, `hidden`, `t0` / `t1`, `text`, `color`, `size`, `copy=true`, `delete=true` or `reset=true`, the same
  as a drag in the app. The open app shows it at once.
- Never put HTML or SVG over the canvas: hub_live lists it under `checks.not_editable_html`, and the person
  cannot move it.
- Markers: the user drops named markers on the timeline (M). `hub_2d` returns them (`markers: [{id, t, name,
  color}]`); "the Hook marker" means that second.
- Editable elements (KE, also in linnea2d.js): draw EVERY on-screen element of a film (titles, captions,
  cards, frames, characters, objects) through the template's `el(id, t, {label, x, y, t0, t1, text, color}, (p, tt) => ...)`
  or `KE.text(g, id, t, {text, x, y, size, color, bg, ...})`, with a stable id, reading p.text / p.color
  instead of literals. The user then clicks the element in Linnea and moves, resizes, turns, re-types,
  recolours, hides, retimes or keyframes it; edits live in tweaks.json `edits` (`hub_2d` returns and takes
  them) and never touch film.js. Keep those edits when you rewrite the code: same ids, same pivots.
  Plain fillText still works (id `txt:<first 48 characters>`) but moves only the letters, not the box behind
  them; two texts that start alike share one id, and rewording the text loses its edits and translations.
- Puppets (the library of reusable drawings; check it before drawing anything from scratch):
  - `.ppet` = one drawing, `.rppet` = a rich puppet with named animation states (pencil: idle -> write).
    A file is JSON: {label, desc, tags, size: [w, h], params: {key: {type: color|number|text|bool, default,
    label}}, states: {name: {dur, loop, label}}, initial, assets: {key: data URL}, example, draw}. draw is
    the source of `function (g, p, t, s, u)` painting it in its own box 0..size, pure of its inputs:
    p = params, t = seconds since it appeared, s = {name, t, k (0..1), dur} the state playing,
    u = {ease, clamp, rand, img, W, H}.
  - `puppet_list` (query) -> `puppet_link film=… name=…` (copies it into the film's puppets/ and returns the
    line to use) -> in film.js `KE.puppet(g, 'pencil-1', t, {use: 'pencil', x, y (centre), scale, t0, t1,
    params, states: [{state: 'write', t0: 1.5}]})`. State times count from the puppet's t0.
  - Make one: whenever you draw a thing that could appear again (an object, a character, a device, an icon,
    a badge, a frame), write it as a puppet with `puppet_save` (params for what a user would change, states
    for its motions) and draw it with KE.puppet, instead of inline code. A film is then a scene of puppets
    the user can place, recolour and re-time by hand (Layers > Kukla kütüphanesi) and you can reuse anywhere.
  - `puppet_save film=… name=…` alone promotes the film's edited copy back to the library (version +1);
    `puppet_sync film=…` brings library updates into a film, keeping copies the film changed.
    `puppet_get as=js` gives it as an ES module for work outside Linnea; `puppet_get film=… name=…` returns the
    film's own copy. `puppet_save name=new from=old` starts a variant as a copy. Params also take
    `{type: 'select', options: [...]}`; `pivot: [x, y]` is the point KE.puppet's x, y place (default the centre).
    Talking characters: give the puppet `mouth` and `blink` number params (0..1); after `hub_lipsync film=…` the mouth
    follows the film's voice and the eyes blink by themselves (`KE.mouth(t)`, `KE.blink(t, seed)` in code). The `talker`
    puppet is a ready narrator. A state can blend in: `states: [{state, t0, blend: seconds}]`. A layer can follow a path:
    items2d `path: [[x, y], ...]` (centre points), `pathTurn`, `pathEase`. A puppet layer also takes `speed` (state
    motion ×), `fx` / `fy` (mirror) and `pkeys: [{t, p: {param: value}, ease}]` (numeric params animated over film time).
  - Ready rich puppets in the library: `stickman` (idle, walk, wave, cheer, jump, point, think; talks and blinks),
    `talker` (narrator), `check` (tick or cross drawn on), `cursor` (mouse pointer that clicks), `heart` (beat, burst),
    `confetti` (burst, rain; size the layer to the area), `timer` (countdown ring), `sparkle`, `pencil`, `bubble`.
  - Puppets a film keeps only in its own puppets/ folder are saved to the library by `hub_live` (the result
    lists them under `puppets_saved_to_library`); `puppet_harvest film=… all=true` also sends the ones you changed.
- Languages (one film, many versions): draw every on-screen text through KE.text / el() with a stable id (not
  plain fillText: its id is the text itself, so rewording it detaches the translations), then the user (or you)
  can translate it without touching film.js. Set `<html lang>` in index.html to the language the film's own
  texts are written in (`en` by default): the page switches it (and `dir`, right to left for Arabic, Hebrew,
  Persian, Urdu...) to the language being shown, so Chinese and Japanese get their own letter shapes, and the
  motion kit's counter reads "2,4 Mio." in German as 2.4.
  `hub_lang_scan film=… action=texts` lists every text (element id, original, when it shows);
  `hub_lang film=… action=set lang=de name=Deutsch texts={id: "…"}` stores the translations (merged; keep
  each about as long as the original); `audio=audio/mix.de.wav` gives that language its own sound;
  `hub_lang_scan action=check lang=de` reports texts the translation pushed off the frame or made much wider
  (shorten those) and the ones still untranslated. In code, `window.VH_LANG` (or `KE.lang`) is the language
  being drawn ('' or null for the original), for anything that is not plain text. The user renders each
  language from the app; `hub_render lang=de` (when allowed) writes `<name>_de_vN.mp4`.
- Fonts: `font_add film=… file=<path to .ttf/.otf/.woff/.woff2>` copies a font into the film's `fonts/`, links it
  from the page (loaded before READY) and keeps it in the user's library; `font_list` shows what is there. Use
  the family name it returns in `font` / `ctx.font`.
- Voice-over: `hub_voiceover film=… script="…"` speaks each paragraph (ElevenLabs, OpenAI or Piper) and puts it
  on the timeline as its own clip; a line may start with `[12.5]` (a second) or `[Hook]` (a marker), `gap`
  spaces them, `on_beats=true` snaps them. Running it again speaks only the lines that changed.
- Masks, keys, tracking: a layer's `mask: {shape: rect|ellipse, x, y, w, h, feather, invert}` (x..h are 0..1 of
  the layer's box, feather in px) and, on pictures and videos, `key: {color, similarity, smooth, spill}` (chroma key, 0..1).
  `hub_track film=… video=<layer id> layer=<layer id> t=… until=…` follows the point under `layer` in the video
  and writes its x/y keys.
- Delivery files (when the user allowed renders): `hub_render format=hevc|av1|prores|prores4444|webm|png`
  (whole film) writes to `exports/`; `transparent=true` (prores4444, webm, png) drops the page background and
  sets `window.LINNEA_ALPHA`, so a film's own full-frame background should be skipped when it is true.
- Thumbnail Studio: `hub_thumbs`, `hub_thumb_new` (from a template), `hub_thumb_brief` (layers in words,
  positions, a prompt draft, layout.png), make the images, `hub_thumb_variant` each one, read
  `hub_thumb` notes for changes. Never put the title text in the image; the user adds it in Linnea.

## Films written in C++ (hub_new_film code=cpp)

About to make a video in C++? Do not write the renderer: no `main()`, no frame loop, no PPM or raw frames
piped to ffmpeg, no OpenCV / Cairo / SFML window. Make a Linnea C++ film. It is the same film contract with C++
in place of JavaScript, so everything above (elements, hand edits, notes, sound clips, languages, renders)
works the same, and a small change is a `hub_edit` call instead of another rewrite.

```
hub_new_film title=... code=cpp dur=20       film.cpp + linnea.hpp (Linnea's one-header kit) + index.html
  edit film.cpp (Write/Edit)                 renderOut(g, t) draws second t; setup(film) sets the scenes
hub_live film=<id>      compiles (C++20) and runs it over every frame, then checks and shows it;
                        compiler errors come back under checks.cpp (hub_cpp_build builds on its own)
hub_frame / hub_elements / hub_edit / hub_notes ...    exactly as for a JavaScript film
```

```cpp
#include "linnea.hpp"
using namespace linnea;   // W, H, FPS, DUR; clamp, lerp, prog, ease::out / inOut / back, rand(seed)

void setup(Film& film) {
  film.scenes({{"Hook", 0, 3}, {"End", 3, DUR}});
  film.font("Inter", "fonts/Inter-ExtraBold.ttf", "800");      // a font file in the film folder (optional)
}
void renderOut(Canvas& g, double t) {
  g.bg("#121212");                                              // the only drawing allowed outside el()
  const double k = ease::out(prog(t, 0.2, 0.9));
  g.el("title", {.label = "Title", .x = W / 2, .y = H * 0.4, .t0 = 0, .t1 = 3, .text = "Hello", .color = "#fff"},
       [&](const Def& p) { g.text(p.text, p.x, p.y, {.px = 120, .color = p.color, .alpha = k}); });
  g.el("badge", {.label = "Badge", .x = W / 2, .y = H * 0.6}, [&] {
    g.fillLinear(0, 0, W, 0, {{0, "#e9b84a"}, {1, "#ef8a58"}});
    g.beginPath(); g.roundRect(W / 2 - 200, H * 0.6 - 60, 400, 120, 30); g.fill();
  });
}
LINNEA_FILM(setup, renderOut)
```

- `g` has the HTML canvas calls by the same names: `save`, `restore`, `translate`, `rotate` (radians), `scale`,
  `fillStyle`, `strokeStyle`, `lineWidth`, `globalAlpha`, `font`, `textAlign`, `beginPath`, `moveTo`, `lineTo`,
  `bezierCurveTo`, `arc`, `ellipse`, `roundRect`, `fill`, `stroke`, `clip`, `fillRect`, `fillText`,
  `drawImage("pictures/x.png", ...)`, `drawVideo("footage/x.mp4", at, x, y, w, h, {.fit = "cover", .loop})`
  (footage: `at` is the file's second, worked out from t such as `t - 2.0`; renders seek every frame exactly, the
  sound is not used), `fillLinear` / `fillRadial` for gradients, `shadowColor`, `filter`…; and the
  template's helpers `g.bg`, `g.text`, `g.rect`, `g.circle`, `g.line`, `g.puppet(id, {.use = ...})`.
- `Def` fields go in this order (C++20 designated initializers): `label, x, y, t0, t1, text, color`. Draw with
  `p.text` and `p.color`, so the person's re-typing and recolouring show. Without t0 / t1 an element is on screen
  in the seconds it is drawn.
- The same two rules: every visible thing in its own `g.el()` with an English id (raw drawing outside shows up
  under `checks.not_editable`), and the picture a pure function of `t` (no clocks, no state between frames,
  `rand(seed)`).
- Text: `g.text()` takes `\n` for more lines (`lineHeight`). `textWidth(s, px, weight, family)` and
  `g.measureText(s)` use the advance widths of a family loaded with `film.font()` (Linnea reads them out of the
  font file; an estimate: kerning, ligatures and shaping are not applied, and a character the font lacks counts as
  its average width, so leave a little room; a `"fonts/X.ttf"` named in the code that is one of Linnea's own fonts is copied in by itself). Only
  .ttf / .otf files in the film folder and `fonts/` are read; any other family (a .woff2 too) gets an estimate.
  The person's re-typing in Linnea (and a language's texts) replaces the words drawn (inside a longer
  text the code made from them too, such as `"Score: " + p.text`), not what the code drew
  around them: a box sized with `textWidth(p.text)` keeps the size of the code's own text. `globalAlpha` inside an element is kept as a share of the element's own, so the
  opacity the person gives it in Linnea still applies; `g.text` / `g.rect` / `g.circle`'s `alpha` multiplies.
- Linnea builds the film whenever its code changes (film.cpp, any .cpp / .hpp in the folder and anywhere in
  `src/`, `include/`, or its fonts), and when its size, frame rate, length or compiler changes; the preview reloads
  by itself, and a failed build shows the last good frames with the error on top. Hidden folders, links to
  folders, and folders more than 8 down in `src/` / `include/` are not watched (the build's `unwatched` names
  them): a header there is still read when included, but only `hub_cpp_build force=true` rebuilds after editing
  it, and a .cpp file there is not compiled at all. Keep the film's code out of them.
  Compiler: g++, clang++, MSVC `cl` or `zig c++` (`cpp_compiler` says which one, or how to get one; on Windows
  Visual Studio, MSYS2, WinLibs and LLVM are found where their installers put them, and Settings > Tools >
  C++ compiler, or `setup_tools what=["cpp"]`, downloads zig).
- A C++ film runs as a program, so Linnea builds only those made on this computer. A film folder that came
  from elsewhere needs `hub_cpp_build allow=true`, which asks the person in a dialog: call it only when they
  want it. The approval is for that folder: editing its files keeps it, but a copy of it put in its place
  (a restore from a backup, say) asks again. On Windows the folder is known by when it was made, so a copy
  that keeps its folder's creation time (robocopy /DCOPY:T) is taken for the same folder.
- Looks (`look=`) and style kits are JavaScript: for a C++ film read `look name=…` and follow its palette,
  type and motion by hand.

## Looks: the main presets for films and designs

A film or design drawn as code takes a **look**: a whole visual language from `library/looks` (109 of them in
fifteen families: hand-drawn, paper-craft, print, toon-vector, screen-science, dimensional, cinema, info,
quiet-minimal, abstract, art-ancient, art-masters, art-modern, animation, video-grammar; for example
`marker-board`, `pencil-boil`, `gouged-block`, `woodblock-wave`, `cosmic-flat`, `doodle-people`, `tile-quest`,
`wire-scan`, `stud-bricks`, `retro-polygon`, `route-runner`, `silver-intertitle`, `rising-line`,
`branching-ink`, `ochre-cave`, `black-figure`, `gilt-manuscript`, `candle-chiaroscuro`, `swirl-impasto`,
`pointillist-park`, `primary-grid`, `benday-panel`, `meadow-cel`, `rubber-limb`, `ledger-chart`, `glow-scale`,
`evidence-wall`, `beat-type`). Reels cut from footage
use `styles` instead.

```
looks [family=… query=…]            the catalogue
look name=<id>                      the look in full + the shared rules + the drawing kit (window.LK)
hub_new_film … look=<id>            a new film already in the look (design_new … look=<id> for a design)
look_apply film=<id> look=<id>      bring a look into an existing film or design
```

- Pick by the content and the voice's mood. When the person describes a look in words ("chalkboard", "pixel
  art", "old newsreel", "clay"), pick the closest, say which, and read it with `look` before writing code.
- `look_apply` copies `lookkit.js` and the look's fonts in, links them from the page and records the look in
  the project; the in-app assistant then keeps every change in that look.
- Follow the look's `technique`, `motion` and `signature`; make its `elements` as el() layers; finish with its
  `check` list on `hub_frame`. Hand-made looks move on held time (`LK.step`) and boil (`LK.boil`); 3D looks use
  `LK.box` / `LK.lathe` / `LK.render3d`; pixel looks draw in `LK.pixel`; painted
  looks cover a flat underpainting with `LK.brush` (or `LK.mosaic`); explainer looks time words and numbers with
  `LK.typed`, `LK.count`, `LK.spring`, `LK.logZoom`. All of it stays a pure function of t.
- The film contract still wins: every visible thing in its own el(), only a full-frame background outside.
- A look is a technique, never someone's property: no channel's, studio's or game's characters, mascots,
  logos, textures or shots. Art looks give a period's manner: paint new subjects in it, never redraw a known
  artwork. Facts and numbers on screen must be true.
- The full guide and catalogue: `library/looks/README.md`.

## Designs: pictures written as code (posts, carousels, covers, banners)

A design is a film that draws one still picture per page, so everything above applies: el() for every
visible thing, hub_live, hub_frame, hub_elements / hub_edit, hub_2d, notes, puppets, languages. The person
finishes it by hand in the Designs page (move, resize, retype, recolour, add layers) and exports it.

1. `design_sizes` lists the sizes (instagram-post 1080x1080, instagram-portrait 1080x1350, instagram-story
   1080x1920, tiktok-photo, youtube-thumbnail 1280x720, youtube-banner, x-post, x-header, facebook-post,
   linkedin-post, linkedin-banner, pinterest-pin, threads-post, open-graph, slide-16-9, a4-portrait…), each with
   what to keep clear (story bars, banner safe area). Respect that note.
2. `design_new title=… size=<id> pages=N` (or width + height). It makes `index.html` + `design.js`.
3. In `design.js`, PAGES is a list of functions, one per page; page i is drawn for t in [i, i+1) and shown and
   exported at t = i + 0.5. Draw everything through `el(id, {label, x, y, text, color}, p => …)`: it fills in
   the page's t0 / t1 for you. Ids are unique across pages (`p1-title`, `p2-title`). Write sizes relative to
   `S` (1080 px short side) and positions relative to `W` / `H`, so `design_resize` can make the story or banner
   version of the same design. Nothing moves: no time in the drawing. Pictures: put the file in the design
   folder and load it with `loadImage` before READY; `cover(img, x, y, w, h, zoom, radius)` crops it.
   Long text: `text(str, x, y, {px, maxWidth, lineHeight, align, baseline})` wraps it.
4. Replace the placeholder page (hub_live lists leftovers), `hub_live design-id`, then `hub_frame` (no times:
   one picture per page) and LOOK at every page: text fits, nothing sits in a platform's covered area, contrast.
5. `design_post` sets the caption, hashtags (without #) and alt text; it says which networks the text is too
   long for. `design_pages count=N | add=true | copy=N` changes the pages.
6. Stop and let the person review. `design_export` (png | jpg | webp, every page or `page`) is their step:
   run it only when they ask. `design_resize size=<id>` makes a copy at another size.

## Footage reels: pipeline

```
doctor                      once per session: tools, models, fonts, each with its fix
import source=<file|url>    project, preview proxy, voice track            (job)
transcribe project=<id>     word times for the whole source                 (job)
words project=<id>          the sentence table = the take map, in ORIGINAL seconds
  long video:    clips_find -> clip_make clip=c1      (pauses trimmed, face tracked, becomes the active reel)
  one clean take: analyze -> autocut
  with retakes:  analyze -> retakes   (check `dropped` against `words`; fix takes with reel_set)
taste                       the user's standing corrections; read before planning
styles / recipe name=<id>   pick the look; a recipe returns its house look and planning document
style_apply style=<id> captions=<template>
beat_add / reel_set         plan the beats (below); every call returns warnings
build                       timeline, every caption with its placement, the sound table, warnings
snapshot t=<edit seconds>   one exact frame: LOOK at it (Read the file) before saying it is done
open                        show the reel in the Linnea window; the user watches and leaves notes
notes -> fix -> note_update status=fixed reply="..."
render mode=preview         then WAIT for the user's OK
render mode=final           only when the user says so; read the `qa` verdict and fix a FAIL
```

Long tools return `{job}`: call `job id=<id> wait=true` (again if it has not ended).

More footage tools: `export_subs` (SRT/VTT of the reel's captions), `export_timeline` (the edit for Final
Cut Pro, Premiere Pro, DaVinci Resolve or any EDL editor; `film=<id>` sends a film's newest render with each
sound on its own track and the markers), `render_batch` (every clip, in 9:16 /
1:1 / 4:5 / 16:9; only when asked), `reel_undo` (every save keeps the previous version; redo=true),
`style_save` (the reel's look as a brand style), `"voice": {"clean": true}` in a reel (denoise, low cut,
compression on the voice), `setup_tools` (download ffmpeg, yt-dlp, whisper, models on a fresh machine).

AI tools, each with a local and an API choice (nothing leaves the machine unless that provider is picked):
- Person matte (local GPU, ghost-editor's BiRefNet or the faster RVM): `behind` beats put words behind the
  speaker; `cutout` beats with fx bg-blur | selective | spotlight | bg-swap (bg "#hex" or a picture). `matte`
  makes a matte of any stretch. `analyze track=person` + `crop.track: "person"` follows the whole person;
  the default `face` also follows (a smoothed camera with a dead zone), `off` keeps the crop still.
- `translate lang=en` (captions.lang); `dub lang=en provider=elevenlabs-dubbing|elevenlabs|openai|piper`
  (audio.dub); `heygen_translate language="Spanish (Spain)"` (lip-synced, comes back as a new project).
- `broll_search` (Pexels, Pixabay), `broll_gen` (openai, gemini, local Automatic1111), `broll_auto`.
- `speed take=0 speed=1.5` or a ramp (`end_speed`, `from`, `to`); `eye_contact` (a local command, or Sieve).
- Clip scores come with a breakdown: hook, flow, value, and trend (trend only when the assistant picks).
- `publish_youtube` / `publish_tiktok` / `publish_instagram` are the user's step; agents are refused.

Layers and motion (films and footage reels alike): `reel_layers` (a reel) / `hub_2d` (a film) hold items2d:
text, image, rect, counter, marker (handwriting), arrow, phone (mockup with a notification), lower (lower
third), progress, ellipse, puppet. Each can carry `keys: [{t, x, y, w, h, rot, scale, opacity, ease}]` (keyframes; a key
may hold only some properties) and a `parent` (a rig: the child follows the parent's motion). The look: `anim` (way
in) and `animOut` (way out): none|fade|slide-up|slide-down|slide-left|slide-right|pop|zoom|spin|blur|wipe over `fade`
seconds; `shadow` (colour) + `shadowBlur/X/Y`, `blur`, `blend` (canvas composite: multiply, screen, overlay…), `fx`/`fy`,
`border` + `borderWidth`, `bg2` + `gradAngle` (gradient fill). Text: `font, size, weight, italic, align, spacing,
lineHeight, upper, stroke, strokeWidth, typing: 'chars'|'words'` (typed out over `reveal` s). Image: `fit:
cover|contain`, `radius`. `label` names a layer, `locked` keeps it from being dragged in the app.
Keys also animate style numbers (size, blur, shadowBlur, shadowX, shadowY, strokeWidth, borderWidth, radius, spacing,
value, gradAngle, lineHeight) and colours (color, bg, bg2, stroke, shadow, border, accent, subColor); a key's `ease`
(linear|in|out|inOut|back|sine|expo|elastic|bounce|hold) or its own `bez: [x1, y1, x2, y2]` shapes the way into it.
Video: `{kind: 'video', src (hub_2d add_image copies the file into vh2d/), in (s into the file), speed, loop, fit,
sound: true, gain}`; renders show the exact frame, and the app keeps a linked sound clip (hub_sound clip `link`, with
`from`, `len`, `speed`) in the mix. Group: `{kind: 'group', x, y, w, h, t0, t1}`; layers whose `parent` is the group
move, turn, scale and fade with it and hide with it. Puppets can also be built from bones (the app's puppet editor:
`rig` on the puppet, draw generated) or from frames (a flip book); both are ordinary rich puppets. Reel layer times are EDIT seconds; the user drags
and edits them in the editor. Any custom animation can go into the reel's layer page film.js (the folder
`reel_layers` returns), drawn transparent over the reel.

Cues and clips: `signals` (voice energy, pitch movement, picture motion per second), `vision_score` (a vision
model rates one frame a second for expressions, laughter, gestures, graphics); `clips_find` then ranks with an
"emotion" part. `clip_make prepend_hook=true` or `hook_add` puts the strongest 2-3.5 s first with a title and
a whoosh. `speakers` (podcasts, interviews) + `crop.mode: "speaker"` follows whoever talks and splits the
frame top/bottom when two react together.

## Modes (how much Linnea checks and how much it sends back)

The user picks a mode in Settings > Modes: `turbo` (Super fast), `fast`, `linnea` (the default), `xhigh`
and `max`. Your connection starts in that mode. `mode` with no arguments shows it, what it trades away and
the hand changes.
- Change it only when the user asks ("go faster", "be thorough"): `mode preset=fast`, or one knob such as
  `mode checks={"on": false}` or `mode tools=films`. It lasts for this connection only; the saved mode is the
  user's, in Settings. `mode reset=true` drops your changes and goes back to it.
- In the faster modes results are shorter (repeated `fix` hints and long element lists are left out) and some
  tools may be hidden; a hidden tool's error names `mode tools=all`.
- `checks.off` in a `hub_live` result means nothing was checked. Turn the check on (or ask for one
  `hub_live` in `linnea`) before you call a film done.

## Rules

- Every time in a reel is an ORIGINAL-recording second from `words`, except `"end"`, `"outro+N"`,
  `"hold:<take>+<s>"` and `"edit:<s>"`. A time inside cut material snaps to the next kept moment.
- Cut on word times (`words format=words`), never inside a word: `a` = first word - 0.10..0.15,
  `b` = last word + 0.20..0.30. Before a meme, end the take 0.6-1 s later or give it a `hold`.
- Pick the take of each sentence that is fluent and later. Keep one-breath runs as one take. Aim for 45-75 s
  for a talking head; 20-60 s for a clip.
- Hard cuts are the default. A reframe (`zoom.snaps: [[t, 1.1]]`) at a cut or sentence start hides a jump
  cut; at most three punch-ins per reel; 4-6 slow `zoom.pushes` at most.
- Walk the transcript sentence by sentence: what did the speaker just make the viewer imagine? Show it on
  the word. Leave some sentences bare. One card in the band and one thing in the reaction slot at a time.
- Budgets for a talking head: full-screen B-roll under 25 %, at most 3 inserts a minute, audible sounds
  0.4-0.9 per 10 s, memes 1-3 a minute and never the same sound twice.
- The speaker's face keeps its as-shot colour. `look.grade` is ignored unless `look.asked` holds the user's
  own words asking for a grade. Grain and vignette are fine.
- Sound levels are set against the voice by role (ui -14, whoosh -12, impact -8, meme -3 dB). Never
  hand-tune volume and never lift the finished mix. A meme sound never sits on a word.
- No em dashes in on-screen text. Light accents need dark text on them (`brand.onAccent`).
- Fix every warning `build` prints, or say why it stays.
- When the user corrects an edit decision, fix the reel AND record it: `taste add="<their words>"`.
- Tool paths (`tools.*`), API keys, `llm.base_url`, the workspace and the agent switches (`render.agent`,
  `publish.agent`) are the user's to change, in Linnea's Settings or a terminal: `settings` refuses them from
  an agent. Ask the user instead. A film's own code runs in its own origin and cannot call the tools.

## The reel (reel_set patches it; null deletes a key, arrays replace)

```jsonc
{ "title": "...", "width": 1080, "height": 1920, "fps": 30, "platform": "instagram",   // tiktok | shorts | all
  "style": "clean", "takes": [{ "a": 6.58, "b": 10.40, "hold": 0.8 }], "outro": 0,
  "crop": { "mode": "auto" },                 // auto (follow the face) | center | manual + x,y 0..1 | fit (blurred bars)
  "zoom": { "origin": "50% 29%", "base": 1, "snaps": [[10.76, 1.1]], "pushes": [{ "at": 19.8, "z": 1.1, "up": 0.4, "until": 22.4, "down": 0.2 }] },
  "captions": { "style": "hype", "group": 3, "size": 64, "y": 1200, "upper": false, "accent": "#FFD23F",
                "fixes": { "Jithub": "GitHub" }, "phrases": { "many chat": "ManyChat" }, "keywords": ["free", "$20"] },
  "brand": { "accent": "#FFD23F", "ink": "#111111", "font": "Montserrat" },
  "look": { "grain": 0.07, "vignette": 0.45 },  // a grade or "lut": "looks/x.cube" needs "asked": "<the user's words>"
  "music": { "src": "music/bed.mp3", "db": -20 },
  "sfxProfile": "standard",                   // restrained | standard | rich
  "beats": [], "sfx": [{ "at": 24.4, "id": "vinyl-scratch" }] }
```

Caption templates: `clean` `house` `pill` `editorial` `hype` `explosive` `line-focus` `neo-minimal`
`karaoke-fill` `highlighter` `mini` `chest` `none`. Any template field can be overridden in `captions`
(font, weight, size, case, mode phrase|accumulate|karaoke|lines2, active color|pop|box|grow, entry
punch|fade|blur, keyword color|box|marker|underline|serif, bg pill|card|bar, align, x, y, maxw, group).
Captions sit below the chin, else above the head, inside the platform's safe area, and step around cards.

## Beats (`at`, `to`, optional `sfx`: an id, a list, or "none")

| type | fields | use when the speaker says |
|---|---|---|
| `big` | `text`, `sub`, `count` | a number, a duration, a claim |
| `chips` | `items: [{text, at, bg, fg}]` | a list of names, one chip per spoken word |
| `strike` | `text`, `strikeAt` | "not X", a myth they dismiss |
| `quote` | `header`, `lines: [{text, at, big}]` | what someone told them |
| `list` | `lines: [{text, at}]`, `stamp`, `stampAt` | a list they then dismiss |
| `title` | `text` or `words: [{text, at}]`, `y`, `size`, `font`, `anim: pop\|blur` | giant words above the head |
| `emoji` | `emoji` (glyph) or `src` (picture), `size` | a feeling |
| `logo` / `meme` | `src` (file in the project), `w`, `x`, `y`, `audio` | a product; a punchline |
| `broll` | `src`, `in`, `mode: "split"`, `h` | the thing they describe, on the word |
| `endcard` | `title`, `line`, `url` (at `"outro+0"`, with `outro` >= 2) | the close |
| `textfx` | `kind: hook\|headline\|spring`, `key`, `word`, `sub`, `lines` (`*marked*`), `mark: {style, at}`, `bg` | the hook (first 1.5-3 s), the line that carries the idea |
| `scene` | `kind: card\|word\|sentence\|kinetic\|stats\|ui\|device\|image`, `bg`, `lines`, `pill`, `hero`, `badges`, `prompt`, `in`, `captions` | a full-screen graphic over the continuing voice |

Not in this build (the build says so): a person matte (`behind`, `cutout`, the stan `panel` cut-out), shader
backgrounds (drawn flat), `drum` / `scramble` / `flipstack` (drawn as a headline), `fly3d`. The recipe packs
carry each recipe's type, colours and caption system; their bespoke animated scenes are listed per pack in
`_grammar` as not native. Say so when the user asks for one of those, and propose the nearest native beat.
