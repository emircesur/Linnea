# Motion Graphics as a system

The invariants and the house look make it Motion Graphics; the slots follow the content; catalog.json records what each
film used so the next one does not repeat it. Written for Linnea's films (film.js drawn on a canvas, every element
editable by hand), with a reel preset (`styles/motion.json`) for footage reels. Original to Linnea.

## Thesis
**One idea per scene, said by shapes and type that move on a strict timing grid: everything enters fast and lands
soft, one accent per scene is allowed to bounce, numbers count, charts build, and every cut hides behind a shape.**
The viewer should be able to follow the film with the sound off and feel the rhythm with it on.

## When to pick it
- Explainers, product or feature launches without footage, data stories, "3 reasons / 5 steps" lists, app promos,
  event announcements, channel intros and outros, social ads, title sequences.
- A voice-over (or no voice at all) over designed pictures. For a talking head, use the reel preset (`style_apply
  style=motion`) or a recipe built for faces (Swiss Grid, Clean OS, Step Deck).
- Not for: emotional stories (cinematic), archive documentaries (kinetic doc), hand-drawn explainers (vector
  explainer), memes.

## Invariants (never change: this is the style)
1. **Flat and geometric.** Solid fills, circles, bars, pills, rings, lines, plus signs, triangles. No gradients, no
   drop shadows, no glow, no 3D, no textures, no stock photos (a product screenshot or logo only when the film is about
   that product, placed flat on a card).
2. **One palette.** Ground #101014 or paper #F4F1EA, white or ink type, secondary blue #2E5BFF, tertiary yellow
   #FFC93C, and the primary #FF4D2E for THE thing to look at (60/30/10). At most three colours in a scene besides
   ground and type. Ground and paper may swap between scenes, never inside one. A brand may change the primary only.
3. **One family.** Inter (800 display and headlines, 500 body), JetBrains Mono 500 uppercase for small labels and
   units. Nothing under 36 px. At most 6 words on screen at once in 9:16 (9 in 16:9). One display line per scene.
4. **Four curves.** outExpo to enter or arrive, inExpo to leave, inOutCubic to travel between two rests, and ONE
   accent per scene on outBack / spring. Linear only for lines drawing, counters' last digits, constant spins and
   progress bars. Never the browser's default `ease`, never linear for an entrance.
5. **A timing grid.** snap 0.2 s, move 0.4 s, settle 0.6 s, transition 0.5 s, stagger 0.06 s, at 30 fps on whole
   frames. Exits take 70 % of their entrance. A scene lasts 1.5-4 s. Text holds at least max(1 s, 0.3 s per word)
   after it settles.
6. **Everything moves in and out.** No element appears or vanishes in one frame unless a transition covers it or it is
   a deliberate hard cut on a beat. Groups overlap: 2 frames apart, in reading order or outward from the cause.
7. **One direction is forward.** "Next" moves right-to-left or bottom-to-top for the whole film; "back" is the reverse.
8. **Shapes are the transitions.** Bar, iris, slab, blinds or a match cut (the outgoing scene's shape grows into the
   next scene's ground). The scene changes on the frame the cover is complete. Never a crossfade, page curl or cube.
9. **One focal point at a time.** When the accent moves, everything else holds still or drifts at 0.3-0.5 x.
10. **Music-led.** A bed under everything, the big hits (transitions, the accent pop, a counter landing) on its beats
    (`MG.beat(bpm, offset)`) or on the spoken word; SFX only where something lands or moves fast; never meme sounds.
11. **Every element is editable.** Every visible thing is an mg component or its own el() with an English id and label;
    only the ground (`mg.bg`) is drawn outside. The person will move, retype and retime things by hand.

## House look (fixed: house.json, the kit: mg.js)
`house.json` holds the frame (margins, 12 columns, the safe area), the palette, the type scale, the curves, the
durations, the principles, the transitions, the sound map and the budgets. `mg.js` implements them: `MG.kit(g, el)`
gives the components below, `MG.C` the colours, `MG.D` the durations, `MG.ease` the curves, `MG.beat` and `MG.frame`
the timing helpers, `MG.ready()` loads the fonts. Install both into a film with the `film_style` tool.

| component | what it is | main fields |
|---|---|---|
| `mg.bg(t, color)` | a full-frame ground (the only paint outside el()) | colour |
| `mg.title(id, t, def)` | words rise out of a mask one by one (or rise / scale / type / slide) and leave by mask or fade; `mark` puts a primary block behind one word | `text` (`\n` = line), `x`, `y`, `size`, `weight`, `color`, `align`, `enter`, `exit`, `stagger`, `font` (`mono`), `mark: {word, color}` |
| `mg.label(id, t, def)` | small uppercase mono label | `text`, `x`, `y`, `size` |
| `mg.shape(id, t, def)` | rect, pill, circle, ring, line, plus, tri; enters by scale, pop (spring), draw, wipe or drop; `to` travels to a second rest | `kind`, `x`, `y`, `w`, `h`, `r`, `stroke`, `color`, `enter`, `exit`, `from`, `spin`, `angle`, `to: {x, y, w, h, color, at, dur}` |
| `mg.counter(id, t, def)` | counts up to the number in its text ("87%", "$2.4M", "1,200 users"); the person can retype the target | `text`, `at`, `dur`, `from`, `size`, `color` |
| `mg.bars(id, t, def)` | a bar chart that builds bar by bar, one accent bar in the primary | `values`, `labels`, `accent`, `x`, `y` (baseline), `w`, `h`, `stagger` |
| `mg.dots(id, t, def)` | a dot grid that lights n of total ("3 in 10") | `total`, `on`, `cols`, `gap`, `r`, `onColor` |
| `mg.path(id, t, def)` | a line or route that draws itself, with an arrow head | `points`, `width`, `color`, `at`, `dur`, `arrow` |
| `mg.burst(id, t, def)` | accent lines fly out from a point (on a pop or a landing) | `x`, `y`, `at`, `n`, `r0`, `r1` |
| `mg.wipe(id, t, def)` | a shape transition; the frame is covered on `at` | `at`, `kind` (`bar` `iris` `slab` `blinds`), `dir`, `color`, `x`, `y` |

Every def also takes `label`, `t0`, `t1` (the element's life; its exit plays before `t1`), `delay`, `inDur`, `outDur`
and `exit: 'none'` (stay until the scene cut covers it). Ids stay the same across rewrites: the person's edits are kept
by id. For anything the kit does not draw (an icon, a product card, a character), write your own `el()` with the same
curves (`MG.ease`, `MG.life`) or link a puppet (`puppet_list`, `puppet_link`, `KE.puppet`).

## Slots and their generators (the components are new every film)

The last column illustrates a 20 s film for a budgeting app ("where your money goes"), not a build.

| slot | its job | generator: the question that fills it from a new script | e.g. the budgeting app |
|---|---|---|---|
| S0 rhythm | the film's tempo | what is the bed's bpm, and how many scenes fit the voice? scenes on beats (2 or 4 bars each) | 120 bpm, 7 scenes of 2-4 beats |
| S1 hook (0-2 s) | stop the scroll | what is the one surprising claim or number? show it in the first 0.5 s, big, with the accent pop | "You spend **$340** a month on things you forgot" with a counter |
| S2 hero shape | a shape that stands for the subject and comes back | what simple shape is the subject (a coin = circle, a plan = bar, a path = line)? it returns in at least 3 scenes | a primary coin circle |
| S3 the problem | make the pain visible | is it too much (overflow), too many (a crowd of dots), too slow (a long bar) or a mess (shapes out of the grid)? | 30 dots, 11 lit: subscriptions you forgot |
| S4 the turn | the product or the idea arrives | which transition carries "but now"? usually the match cut: the hero shape grows into the next ground | the coin grows into the blue ground |
| S5 the proof | numbers or steps | counter, bars, dots or a path? one device per number, never two charts in one scene | bars Jan-Apr, April in the primary |
| S6 the list | 3-5 items | stacked titles with a plus or number shape each, staggered, the active one in the primary | 3 steps, each with a numbered circle |
| S7 the payoff | the result or the promise, slammed | the one line the viewer should remember, with a `mark` on its key word | "Know where **every** dollar goes" |
| S8 end | logo, name or call to action | what should they do? one line + one shape, held 1.5 s | the app name on the coin, "Try it free" |

## Planning procedure
1. Read the brief and the voice-over script (or write it with the person). Time the voice (transcribe it, or `words`
   on a recording) and pick the bed and its bpm. Every scene boundary goes on a beat or on a spoken word.
2. Write the scene list as a comment at the top of film.js: scene name, seconds, the slot, what is on screen, the one
   accent, the transition out, the SFX. Check the budgets: scenes 1.5-4 s, at most 6 words on screen, one accent per
   scene, at most 3 transitions per 10 s, at most 2 slams per film.
3. Fill each slot from its generator with a component not in catalog.json for the last films.
4. `hub_new_film` (size, fps, dur), then `film_style film=<id> style=motion`: the film gets mg.js, the fonts and the
   starter. Replace the starter's scenes with yours; keep the shape of renderOut (scenes, then the wipes on top).
5. `hub_live` (no leftovers, nothing outside el()), `hub_frame` at 0.3 s, the middle of every transition, every accent
   and the last second: LOOK at them. Fix overlaps, text under 36 px, text outside the safe area, two accents at once.
6. Sound: `hub_sound_clip` for the bed and each SFX (house.json `sound.map`), every clip on its own track.
7. STOP and let the person review. Their hand edits live in tweaks.json: keep every id when you rewrite.

## Reels (footage) in this style
`style_apply style=motion`: hype captions (Inter 800, 2 words, the spoken word on a primary box, the keyword in
yellow), scenes entering with `wipe`, dark sentence scenes, an upbeat electronic or percussive bed. Native beats that
fit: `big` with `count` for numbers, `chips` for lists, `scene` `stats` for two or three numbers, `kinetic` for a
quote, `textfx` `headline` (mark `box`) and `spring` for section titles. Keep the speaker as shot; at most 2 scene
beats per 15 s.

## Rejected (do not copy)
- Gradients, glow, drop shadows, bevels, lens flares, particle storms, 3D text: they read as a template pack.
- Crossfades, page curls, cubes, spins between scenes.
- Bounce on every element: the spring is for ONE accent per scene.
- Linear entrances, the browser's default `ease`, durations off the grid.
- Stock motion packs, a known brand's look, a TV channel's package: the house look is Linnea's own.

## Changelog
- First edition: house.json, mg.js (title, label, shape, counter, bars, dots, path, burst, wipe), the starter film,
  the reel preset and the `film_style` tool.
