# Looks: the main presets for films and designs

A **look** is a whole visual language for a film or a design written as code: the surface (paper, slate, glass,
a screen), the marks (marker, pencil, carved ink, pixels, flat-shaded polygons), the palette, the type, the
frame rate it moves at, and the two or three signature moves that make a viewer recognise it. Reels cut from
footage have their own presets (`styles`, in `library/styles`); looks are for everything Linnea draws.

Each look is one JSON file here (`<id>.json`), and every look draws with the same kit, `lookkit.js`
(`window.LK`). Both reach the assistant through the MCP tools:

| tool | what it does |
|---|---|
| `looks` | the catalogue: id, name, family, one line, best for (filter `family=`, `query=`) |
| `look name=<id>` | one look in full, plus the shared rules and the kit's functions |
| `look_apply film=<id> look=<id>` | copies `lookkit.js` and the look's fonts into a film or design, links them from the page, makes the loader wait for the fonts, and records the look in `.videohub/project.json` |
| `hub_new_film … look=<id>`, `design_new … look=<id>` | the same, as the film or design is made |

Once a film has a look, the in-app assistant (`hub_ask`) is told about it on every request and keeps to it.

## How the AI should work with a look

1. **Pick.** Match the content and the mood of the voice, not just the topic. A calm reflection wants
   `branching-ink` or `wet-wash`, not `laminate-set`. A 'what if' science short wants `doodle-people` or
   `toybox-3d`. A number that grew wants `rising-line`. A history or culture piece wants the art of its period
   (`ochre-cave`, `black-figure`, `gilt-manuscript`, `candle-chiaroscuro`, `whiplash-poster`); an explainer or
   video essay wants a `video-grammar` look (`ledger-chart` for data, `glow-scale` for scale, `evidence-wall`
   for investigations, `beat-type` for kinetic type). When the person names a look, use it; when they
   describe one in words ("like a chalkboard", "pixel art", "old newsreel"), pick the closest and say which.
   When nothing fits, start from the closest look and change only what the request asks for.
2. **Read** `look name=<id>` before writing a line of code. Keep its palette, type and frame rate.
3. **Plan scenes in the look's grammar.** Its `motion` says how things enter, move and leave; its
   `scene_ideas` show the kind of story it tells best; `elements` lists the el() ids to make.
4. **Build with the kit.** `kit` names the LK helpers the look leans on. Hand-made looks animate on held time
   (`LK.step`) and boil (`LK.boil`); dimensional looks build faces with `LK.box` / `LK.lathe` and draw them with
   `LK.render3d`; pixel looks draw inside `LK.pixel`; painted looks lay a flat underpainting into an `LK.buffer` and cover it
   with `LK.brush` strokes (or `LK.mosaic` stones); explainer looks time words and numbers with `LK.typed`,
   `LK.count` and `LK.spring`.
5. **Every visible thing is still an element.** The look never overrides the film contract: titles, objects,
   characters, labels each go in their own `el()` (or `KE.text` / `KE.puppet`) with an English id and label;
   only a full-frame background (paper, board, sky) may stay outside. Characters and props that could appear
   again become puppets, drawn in the look's technique.
6. **Paint in a manner, never copy a work.** Art looks name a period's technique (its marks, palette and
   composition), not a painting. Make new subjects in that manner; never redraw a known artwork, signature or
   a living artist's characters.
7. **Check against the look.** After `hub_live`, look at frames with `hub_frame` and go through the look's
   `check` list and its `avoid` list. The signature moves must be visible in the first two seconds.

### The rules every look shares

These come back with every `look` call (`rules`):

1. The film contract wins: el() for everything visible, the picture a pure function of t, READY after fonts and
   assets, VH_SCENES on the timeline.
2. Load the fonts before the first frame: `await document.fonts.ready; if (window.LK) await LK.loadFonts();`
   (look_apply patches the starter).
3. Hand-made looks are not smooth: held time on twos or threes, and line boil seeded by `LK.boil`. Never
   `Math.random`, never a frame counter you keep yourself.
4. Stay in the palette; new colours are shades or mixes of it. One accent at a time.
5. The signature moves show in the first two seconds and stay to the end. One look per film; to change look,
   cut.
6. Reusable things become puppets in the look's technique.
7. Few words on screen, inside the safe area, out of the caption band. Every number, fact and scale is true,
   or labelled illustrative.
8. Original work only. A look is a technique, not someone's property: never copy a channel's, studio's or
   game's characters, mascots, logos, textures or shots, and never name them on screen.
9. Look before handing over: `hub_live` (clear `checks.not_editable` and `checks.leftovers`), `hub_frame` at the
   look's `check` moments, then stop for the person's notes.
10. Keep frames fast: no caches that change the picture (LK.buffer canvases are fine), under ~4000 particles
    and ~3000 3D faces.

### What a look file holds

| key | meaning |
|---|---|
| `_name`, `_about` | display name and one line |
| `family` | one of the fifteen families below |
| `best_for` | the content it suits |
| `palette` | named hex colours; `canvas.bg` is the background |
| `type` | display / label / numbers fonts and case rules |
| `fonts` | font files from `library/fonts` that `look_apply` copies in and declares in `look.css` |
| `frame_rate` | smooth, on twos (12 fps held), on threes (8 fps held), and so on |
| `technique` | how to draw it, step by step, in canvas 2D with the kit |
| `motion` | how things enter, move and leave |
| `signature` | the moves that make it recognisable; keep them |
| `elements` | the el() layers to make |
| `kit` | the LK helpers it leans on |
| `avoid` | what breaks the look |
| `check` | what to verify on the frames |
| `scene_ideas` | stories it tells well |
| `sound` | the sound and music that fit (add each as its own clip with `hub_sound_clip`) |

## The catalogue

109 looks in fifteen families. `looks` lists them (filter with `family=` or `query=`), `look name=<id>` gives one in full.


### Hand-drawn (`hand-drawn`)

| look | what it looks like | best for |
|---|---|---|
| `inked-cel` **Inked Cel** | Classic cel animation: black-inked, flat-painted characters and props over a static painted gouache background, with the ink lines boiling on twos. | character stories, sketches with dialogue, retro TV feeling |
| `margin-doodle` **Margin Doodle** | Blue ballpoint on a ruled notebook page with a red margin: lines retraced two or three times, scribbled shading, a red pen for the important bit. | relatable, funny, 'when I was bored in class' energy; student topics; quick lists |
| `marker-board` **Marker Board** | A dry-wipe board where one dark marker draws the whole story stroke by stroke, then a few colour markers zigzag the fills in. | explainers, step-by-step processes, 'here is how it works' over a voice |
| `pencil-boil` **Pencil Boil** | Graphite and coloured pencil on warm paper; every line is redrawn on twos so the whole frame shimmers like hand animation. | gentle stories, memories, children's topics, anything that should feel made by hand |
| `section-drawing` **Section Drawing** | A technical blueprint: white hairlines on deep blue with a fine grid, objects shown in orthographic section (cut open), live dimension lines that measure as they draw. | how things are built, engineering, product anatomy, precise comparisons |
| `single-stroke` **Single Stroke** | Everything on screen is one unbroken line in cream on a single bold colour; the line keeps travelling from one object into the next. | manifestos, brand films, one-idea pieces, transitions between topics |
| `sketchbook-wash` **Sketchbook Wash** | Fineliner ink on a sketchbook spread with fast, off-register watercolour washes dropped in behind the lines; lines overshoot their corners. | travel, places, food, architecture, slice-of-life |
| `slate-chalk` **Slate Chalk** | Coloured chalk on a dark green slate, half-wiped smears behind, chalk dust hanging off every line, a wooden ledge with sticks at the bottom. | lessons, formulas, school-style explainers, 'the teacher explains' moments |
| `wax-colouring` **Wax Colouring** | A printed colouring-book page: thick black outlines, and bright wax crayon scribbled inside and over them, with crayons lying on the table. | kids' topics, playful brands, nostalgia, simple step lists |
| `wet-wash` **Wet Wash** | Pure watercolour with no line at all: transparent washes that layer, pigment pooling darker at wet edges, a sky that bleeds from blue to pink. | calm, poetic, emotional pieces; nature; reflective quotes |

### Paper and craft (`paper-craft`)

| look | what it looks like | best for |
|---|---|---|
| `construction-paper` **Construction Paper** | Layered cut construction paper with soft drop shadows between layers, moved on threes like stop motion. | playful explainers, kids, food, warm brand stories |
| `fold-up-book` **Fold-Up Book** | A pop-up book: the page opens and cards rise on folds, parallel to the page, with dashed fold lines, brass split-pins and deep shadows. | storybook intros, step reveals, products that 'pop', origin stories |
| `lamp-shadow` **Lamp Shadow** | A shadow-puppet theatre: black jointed leather figures with their rods pressed against a lamp-lit cloth in a wooden frame. | myths, fables, history, dramatic tales |
| `red-cut` **Red Cut** | A single red paper sheet in which every shape is cut out, with warm candlelight glowing through the holes from behind. | festive, cultural, traditional tales, celebrations, emotional turns |
| `thumbprint-clay` **Thumbprint Clay** | Stop-motion plasticine: lumpy rounded shapes with fingerprints, warm wrap lighting with colour bleeding into the shadow side, boiling on threes. | cute characters, food, playful brand pieces, kids |

### Print (`print`)

| look | what it looks like | best for |
|---|---|---|
| `banknote-line` **Banknote Line** | Fine-line engraving like a banknote vignette: tone is carried only by the width of tight parallel lines that follow each form; guilloche rosettes frame it. | money, finance, prestige, history, authority |
| `gilded-fan` **Gilded Fan** | Art deco: gold on black and deep emerald, strict mirror symmetry, stepped arches, sunburst fans and frozen-fountain curves. | luxury, premium launches, celebrations, invitations, the 'golden age' of anything |
| `gouged-block` **Gouged Block** | A woodcut print: one black block on cream paper where every light area is carved away by hand; cuts follow the form of each object. | history, folk tales, serious or dark topics, strong posters |
| `lead-and-light` **Lead and Light** | Stained glass: coloured panes with light shining through, held by thick dark lead came; the light shifts across the panes. | spiritual, historic, hopeful, reverent topics |
| `screen-pull` **Screen Pull** | A silkscreen gig poster: opaque flat inks pulled one screen at a time, slightly misregistered, with a dark shadow ink overprinted last. | events, launches, bold statements, music |
| `woodblock-wave` **Woodblock Wave** | Japanese-style woodblock print: graded bokashi sky, a dark sumi keyline, carved repeat patterns on cloth and water, visible baren rubbing marks. | nature, seasons, craft, calm narratives, travel |

### Toon and vector (`toon-vector`)

| look | what it looks like | best for |
|---|---|---|
| `cosmic-flat` **Cosmic Flat** | Flat-vector science explainer in deep space: navy-purple sky with twinkling stars and sparkles, flat planets lit from one side with a dark crescent and a soft halo, bright rounded label tags. | space, science, scale comparisons, 'did you know' facts |
| `doodle-people` **Doodle People** | A bright cartoon world with thick outlines and stick people with big white round heads and expressive faces; the camera never stops moving; whip transitions; 1-2 word captions. | 'what if' explainers, history facts, myth busting, 30-45 s voice-over shorts |
| `dusk-cel` **Dusk Cel** | 80s cel anime at dusk: a painted sky banded purple to peach, a city of lit windows, hard two-tone cel shadows, airbrush bloom and star glints on metal. | nostalgic, cinematic, emotional or 'epic' beats, music pieces |
| `geo-flat` **Geo Flat** | Clean flat vector: geometric shapes, split-tone shading (one hard darker half), a glowing halo behind the subject, smooth confident easing. | tech and product explainers, startups, apps, 'how it works' in 20 s |
| `laminate-set` **Laminate Set** | A loud little Memphis-style model set: extruded laminate shapes in candy colours, squiggles, terrazzo dots and checkerboards, seen at a slight 3D angle. | fashion, lifestyle, fun brand drops, 'top 5' lists |

### Screens and science (`screen-science`)

| look | what it looks like | best for |
|---|---|---|
| `eyepiece` **Eyepiece** | Looking down a brightfield microscope: a round field with lens falloff and colour fringing, a graticule ruler, cells and globules drifting, focus racking in. | biology, health, materials, 'up close' reveals |
| `point-survey` **Point Survey** | A lidar survey: a scene made only of points, ground rings rippling out, fresh returns glowing then settling, a rotating sweep beam, height-coded colour. | maps, cities, autonomous tech, measuring the world |
| `tile-quest` **Tile Quest** | A retro RPG in pixel art: a tiny frame buffer upscaled with hard pixels, a fixed limited palette, chibi sprites on two-frame idles, and a dialogue box with typed text. | gaming, nostalgia, quests and progress stories, 'level up' moments |
| `trace-current` **Trace Current** | A macro view of a green circuit board: routed copper traces in parallel buses, gold pads, white silkscreen labels; meaning flows as bright current along the traces. | technology, AI, data flow, how systems connect |
| `wire-scan` **Wire Scan** | A sci-fi instrument panel: objects built as glowing cyan wireframes (rings and meridians that spin), amber readouts, corner brackets, scanning lines and data traces. | tech reviews, futures, analysis of an object, 'scanning' reveals |

### Dimensional (3D in canvas 2D) (`dimensional`)

| look | what it looks like | best for |
|---|---|---|
| `facet-island` **Facet Island** | Clean low-poly 3D: a faceted island floating in a soft sky, flat-shaded triangles, simple trees and clouds, a slow orbit. | travel, places, games, calm product worlds |
| `parts-float` **Parts Float** | An exploded-view breakdown: a device floats on a dark studio backdrop and comes apart layer by layer, each part with a thin leader line and a numbered label. | 'what's inside' teardowns, product anatomy, feature lists |
| `refraction` **Refraction** | A glass product shot on black: everything is fresnel edges, refraction and light; a slow turn, caustics on a polished floor. | premium product reveals, luxury, minimal tech |
| `retro-polygon` **Retro Polygon** | Late-90s console 3D: chunky low-resolution pixels, wobbly vertices, dithered colour, flat warm lighting and small yellow captions with a thin black outline. | strange true stories, history, animals, eerie or melancholic facts |
| `route-runner` **Route Runner** | A clean 3D map: white city blocks, parks and a river; a coloured route draws itself from start to destination while the camera follows, a red pin drops with a bounce, an ETA card counts down. | journeys, commutes, delivery, 'from A to B', local guides |
| `stud-bricks` **Stud Bricks** | Toy bricks: glossy plastic blocks with studs on top that click together, building a model brick by brick on a baseplate. | building, growth, teamwork, step-by-step progress, kids |
| `toybox-3d` **Toybox 3D** | A 3D cartoon 'what if' short: simple cartoon people with big faces, props in a bright blue studio sky, slow-motion impacts, a red force ripple, quick cuts and 1-3 word captions. | 'could X stop Y' and 'what if' science shorts, physics, history myths |
| `voxel-build` **Voxel Build** | A blocky voxel world: a small build assembles itself block by block on a grassy hill, procedural 16x16 pixel textures, a big pixel-font word slams in at the end. | growth, 'build it' stories, habits stacking up, gaming audiences |

### Cinema (`cinema`)

| look | what it looks like | best for |
|---|---|---|
| `reportage-reel` **Reportage Reel** | A wartime-era newsreel: scratched high-contrast reportage, fast punch-ins, slammed headlines and a spinning newspaper, a confident announcer pace. | news-style takes, 'breaking' reveals, history, dramatic announcements |
| `silver-intertitle` **Silver Intertitle** | Early silent cinema: a stage set in soft silver tones, an oval vignette matte, flicker, gate weave, dust and scratches, and ornate black intertitle cards. | history, comedy, dramatic reveals, 'back in the day' |

### Information (`info`)

| look | what it looks like | best for |
|---|---|---|
| `construction-proof` **Construction Proof** | A geometry diagram on deep navy: construction lines, a compass arc, a marked angle, a plotted curve and points labelled in a clean mono, all drawn on. | maths, physics, logic, 'proof' style reasoning |
| `rising-line` **Rising Line** | A minimal line graph: a smooth line draws itself on white (or white on black) while one big number counts up with the tip and lands on the final value. | growth stories, milestones, results, '0 to 100K' |
| `vinyl-sticker` **Vinyl Sticker** | Die-cut vinyl stickers slapped onto a bold coloured lid: thick white borders, a hard drop shadow, a slight curl and shine; labels and arrows as stickers too. | listicles, tips, product features, playful infographics |

### Quiet minimal (`quiet-minimal`)

| look | what it looks like | best for |
|---|---|---|
| `branching-ink` **Branching Ink** | Pure black, one white dot that grows into a hairline tree splitting in two at every step; the tips light up, a pulse ring and sparks, one quiet lowercase line. | choices, habits, compounding, reflective self-improvement lines |
| `quiet-steps` **Quiet Steps** | Thin outlined steps rise one by one on black and a white dot hops up them; at the top an orbit draws around it and the line of text swaps to its turn. | steady progress, patience, discipline, calm motivational lines |

### Abstract (`abstract`)

| look | what it looks like | best for |
|---|---|---|
| `field-particles` **Field Particles** | Generative art: a lattice of short strokes bending in a vector field, and particle systems that assemble into the subject, burst apart and stream along the field. | AI, data, science intros, music visuals, abstract brand films |
| `goo-flow` **Goo Flow** | Glossy liquid motion: gooey blobs stretch, pinch off and merge, with bright specular highlights on a deep background. | transitions, music visuals, brand moods, abstract intros |

### Ancient and medieval art (`art-ancient`)

| look | what it looks like | best for |
|---|---|---|
| `black-figure` **Black Figure Ware** | Ancient black-figure pottery painting: glossy black silhouettes on orange clay, details incised through the black as thin clay-coloured lines, touches of purple-red and white, meander bands rolling around. | myths, heroes, sport, ancient stories |
| `civic-panorama` **Civic Panorama** | An early civic fresco: a whole city and its countryside laid out readably, many small people at work, buildings like blocks, a calm order that explains how a society lives. | explainers about systems: cities, economies, supply chains, 'how a town works' |
| `fresco-block` **Fresco Block** | An early fresco storyteller: solid block-like figures with weight, simple stage-like settings, deep blue sky, gestures and glances carrying the drama. | human moments, turning points, emotional beats in a story |
| `gilt-manuscript` **Gilt Manuscript** | A medieval illuminated manuscript page: parchment, burnished gold leaf with a diamond tooling and a light sweep, a big decorated initial, vine borders with tiny creatures, flat-coloured figures. | stories told as chapters, legends, rules and lists, slow storytelling |
| `grotto-mural` **Grotto Mural** | A cave-temple mural at its richest: flying celestial figures with long ribbons streaming, mineral greens and blues, red-brown outlines, halos and flower rain on aged plaster. | spiritual journeys, celebration, flight, music, cultural history |
| `jewel-miniature` **Jewel Miniature** | A Persian-style miniature: stacked tilted spaces, jewel-bright flat colour, gold skies, tiled pavilions and carpets in fine pattern, many small figures each doing something, an ornate border. | court stories, gardens, poetry, rich narratives with many characters |
| `mineral-flight` **Mineral Flight** | An earlier, drier cave-temple mural: earth-red ground, figures sweeping across in fast flying lines, darkened lead-white faces, coarse mineral pigment on dry clay. | energetic history, motion and journeys, ancient dance |
| `ochre-cave` **Ochre Cave** | Prehistoric rock painting: figures in red and yellow ochre and charcoal soaked into a lumpy limestone wall, negative hand stencils, firelight breathing over it all. | origins, deep history, 'the first time humans…', primal stories |
| `splash-ink` **Splash Ink** | Expressive East Asian ink painting: wet and dry brush on rice paper, a few confident strokes for a bird or a branch, big empty space, one red seal stamp. | calm wisdom, nature, minimal stories, reflection |
| `tessera-floor` **Tessera Floor** | A floor mosaic: thousands of small stone tesserae set along the contours of each shape (andamento), grey grout between, colour flowing through the stones while the layout stays put. | heritage, cities, food and daily life of the past, anything 'set in stone' |
| `tomb-register` **Tomb Register** | Ancient tomb wall painting: figures in strict profile on horizontal registers, flat mineral colours on plaster, framing bands in four colours, columns of glyph-like signs that write themselves. | history, rules and hierarchies, step-by-step rituals, 'how it was done' |

### Old masters to post-impressionism (`art-masters`)

| look | what it looks like | best for |
|---|---|---|
| `baroque-ceiling` **Baroque Ceiling** | Baroque ceiling painting: figures swirling upward into a bright sky in flowing groups, dramatic foreshortening, gilded frames and painted architecture opening to heaven. | triumph, celebration, big reveals, glory moments |
| `blue-melancholy` **Blue Melancholy** | A blue period mood: everything in blues and blue-greens, elongated thin figures with bowed heads, sparse settings, sorrow and quiet. | grief, loneliness, hard times, honest stories |
| `boulevard-life` **Boulevard Life** | Impressionist street life: a boulevard or village road seen from a window, crowds and carriages as quick dabs, weather and season carried by the light. | cities, daily routines, time passing, crowds |
| `candle-chiaroscuro` **Candle Chiaroscuro** | Golden-age chiaroscuro: deep brown darkness, one warm light raking across faces and hands, thick lit impasto against thin dark glazes, gold and umber. | drama, confessions, portraits, 'the truth came out' moments |
| `dappled-party` **Dappled Party** | Warm impressionist figure painting: people at ease in dappled sunlight, warm and cool colours woven together, soft feathery brushwork, glowing skin. | community, friendship, lifestyle, joyful moments |
| `fever-sky` **Fever Sky** | Expressionist anxiety: a sky of blood-orange waves, wavy lines flowing through land and water, a figure distorted by emotion, a diagonal bridge rushing away. | anxiety, overwhelm, burnout, inner states |
| `floating-memory` **Floating Memory** | Dream-memory painting: villagers, animals, lovers and houses floating freely in the sky, upside-down rooftops, deep blues and violets with jewel accents, a childlike lyric logic. | memories, love stories, nostalgia, imagination |
| `garden-light` **Garden Light** | Plein-air impressionism: visible dabs of broken colour catching the light of a moment, pastel pinks and lilacs, shadows that are coloured, edges dissolving. | moods, moments, travel, nature, lifestyle |
| `gold-leaf-pattern` **Gold Leaf Pattern** | Golden-period decoration: figures dissolving into flat gold fields full of spirals, eyes, squares and circles; only faces and hands painted naturally; ornament as emotion. | love, luxury, celebration, intimate stories |
| `harmonic-group` **Harmonic Group** | High renaissance harmony: groups arranged in pyramids and arcs, graceful poses linked by glances, soft modelling, a calm landscape or arched hall behind. | teams, communities, school or teaching scenes, balanced compositions |
| `island-symbol` **Island Symbol** | Post-impressionist symbolism: flat areas of bold unnatural colour, dark contour lines, simplified figures, decorative patterns, a dreamlike tropical calm. | symbolic stories, identity, dreams, travel |
| `lily-pond` **Lily Pond** | Late water-garden impressionism: a pond seen from above filled with reflections of sky and willow, floating lily pads, an arched footbridge, layered blues, greens and violets. | calm, meditation, nature, slow beauty, endings |
| `lonely-light` **Lonely Light** | American realism of solitude: hard flat blocks of light through windows, simplified architecture, a single figure in a diner or office at night, quiet and still. | solitude, city nights, work life, waiting |
| `pointillist-park` **Pointillist Park** | Pointillism: the whole picture built from small dots of pure colour placed side by side so they mix in the eye; a sunny park, figures in stiff profile, calm geometry. | science of perception, patience, careful process, leisure |
| `sculpted-pose` **Sculpted Pose** | Sculptural painting: muscular, twisting bodies with strong modelling like carved marble, dramatic poses full of tension, monumental scale against plain grounds. | strength, struggle, effort, decisive moments |
| `silver-lagoon` **Silver Lagoon** | Airy view painting: a low horizon under a huge silver-grey sky, buildings and boats with loose broken edges, tiny figures as a dark mark with a fleck of white or red, flickering highlights. | places, travel, atmosphere, reflective city stories |
| `smoke-veil` **Smoke Veil** | High renaissance oil: soft smoky transitions with no hard edges, a warm dim room with one pool of window light, a misty blue distance through the window. | portraits, mystery, timeless stories, quiet authority |
| `still-geometry` **Still Geometry** | Early renaissance clarity: calm pale light, figures as clear volumes placed in a measured perspective space, columns and floors with exact geometry, everything still and ordered. | calm logic, architecture, mathematics, balanced arguments |
| `swirl-impasto` **Swirl Impasto** | Post-impressionist impasto: thick directional strokes that swirl around stars and lamps, a night sky in a dozen blues, complementary oranges and yellows, everything moving with the brush. | emotion, wonder, night scenes, art and creativity |
| `weather-river` **Weather River** | Impressionist landscape of weather: a river under big moving skies, floods, snow, mist; quiet harmonious greys, blues and greens with continuous space. | weather, seasons, climate, calm narration |

### Modern art and digital eras (`art-modern`)

| look | what it looks like | best for |
|---|---|---|
| `benday-panel` **Ben-Day Panel** | Pop-art comic panel: thick black ink lines, Ben-Day dot skin and skies, flat primary colour, speech balloons and lettering, repeated silkscreen grids in candy colours. | bold claims, drama, product pop, entertainment |
| `cartridge-8` **Cartridge Eight** | 8-bit console graphics: a very small palette, chunky pixels at a low resolution, black outlines, tiled backgrounds, sprites limited to a few colours, blinking text. | gaming nostalgia, levels, achievements, retro fun |
| `cosmic-crackle` **Cosmic Crackle** | Silver-age cosmic comic: black dot clusters crackling with energy, massive machines with circuitry panels, heroic foreshortening, four-colour print on yellowed paper. | power, technology, epic stakes, superhero energy |
| `early-render` **Early Render** | Early ray-traced computer graphics: shiny plastic and chrome on a checkerboard floor, perfect spheres, hard shadows and reflections, teal and magenta gradients. | tech nostalgia, the history of computers, 90s vibes |
| `endless-dots` **Endless Dots** | Infinity dot installations: polka dots covering everything (walls, objects, people), mirror-like repetition into infinity, red on white or white on black. | obsession, infinity, scale, immersive moods |
| `faceted-still` **Faceted Still** | Analytic cubism: subjects broken into translucent overlapping planes in browns, ochres and greys, seen from several sides at once, stencilled letters floating in the composition. | complex ideas seen from many angles, analysis, art and thinking |
| `gouache-cutout` **Gouache Cutout** | Painted-paper cut-outs: shapes cut freehand from sheets painted with gouache (cobalt, green, red, yellow), seaweed and star forms, bold collage on white or colour. | joy, creativity, music, simple bold explainers |
| `grain-flat` **Grain Flat** | Contemporary flat vector illustration with grain: soft rounded shapes, warm coral and amber palette, noise texture in the shadows, friendly characters with tiny faces. | startups, apps, lifestyle, modern friendly explainers |
| `melting-dream` **Melting Dream** | Surrealist dreamscape: a vast flat plain under a clear sky, hard long shadows, impossible objects (soft melting things), smooth illusionistic painting. | time, dreams, paradoxes, strange ideas |
| `neon-mall` **Neon Mall** | Vaporwave: a purple-to-pink sunset, a neon grid floor running to the horizon, classical busts and palm trees, chromatic aberration, VHS scanlines and glitch. | nostalgia, internet culture, music, irony |
| `primary-grid` **Primary Grid** | Modernist school poster: primary red, yellow and blue on off-white, black bars, circles, squares and triangles, bold sans type set sideways, figures built from geometry. | design, education, architecture, clear structured explainers |
| `radiant-line` **Radiant Line** | Bold street-mural line art: thick black outlines, simple figures with radiating motion marks, solid flat colour fields, dancing and hugging figures in a repeating rhythm. | energy, community, music, social messages, love |
| `red-wedge` **Red Wedge** | Constructivist propaganda-style poster: diagonal compositions, red and black on cream, photo-montage fragments in greyscale, a loudspeaker shout of huge type, wedges and circles. | calls to action, revolutions in an industry, bold announcements |
| `whiplash-poster` **Whiplash Poster** | Art nouveau poster: a figure framed by a halo disc, whiplash curves with swelling line weight, flowing hair ending in spirals, flowers, a decorative banner, muted greens, peaches and gold. | beauty, products, events, elegant brands |

### Animation studios (`animation`)

| look | what it looks like | best for |
|---|---|---|
| `leather-lantern` **Leather Lantern** | Colourful shadow-puppet theatre: translucent dyed leather figures with carved patterns, jointed limbs on rods, a warm lamp-lit screen, bright reds, greens and golds glowing through. | folk tales, cultural heritage, legends, festive stories |
| `meadow-cel` **Meadow Cel** | Hand-painted animated film look: watercolour backgrounds with real observed detail, two-tone cel characters with warm brown lines, wind moving grass, curtains and hair, huge clouds. | warm stories, daily life, nature, coming of age |
| `paper-doll-town` **Paper Doll Town** | Cut-out sitcom animation: flat construction-paper characters with round heads, minimal limbs, mouths that flap, limited jerky movement, simple flat backgrounds. | satire, quick comedy, commentary, low-budget charm |
| `rubber-limb` **Rubber Limb** | Early sound-era cartoon: black-and-white characters with rubber-hose limbs, pie-cut eyes and white gloves, everything bouncing to the beat, film grain and vignette. | fun, music, retro comedy, mascots |
| `sky-glare` **Sky Glare** | Photoreal anime light: hyper-detailed skies with towering clouds, lens flares and light leaks, glowing city lights, rain drops catching light, deep blue dusk to warm sunset gradients. | longing, distance, love stories, cinematic emotional peaks |
| `soft-cg` **Soft CG** | Feature-film CG family style: appealing rounded shapes, soft subsurface-like skin, warm key and cool rim light, shallow depth of field, expressive acting with clear silhouettes. | emotional brand films, family stories, product mascots |
| `wobble-sitcom` **Wobble Sitcom** | Adult sci-fi sitcom cartoon: flat colours, uniform dark outlines, characters with wobbly lines and bulging eyes, sci-fi gadgets and portals, deadpan timing. | comedy, sci-fi ideas, tech satire |

### Video grammar (explainers and essays) (`video-grammar`)

| look | what it looks like | best for |
|---|---|---|
| `beat-type` **Beat Type** | A kinetic typography grammar: one huge main word per screen slammed onto the beat, a supporting line below, an evidence object beside, a flat colour per chapter, zoom-through transitions into a shape's colour. | hooks, lists, product steps, lyric videos, manifesto reels |
| `black-proof` **Black Proof** | A maths-visualisation grammar: pure black ground, saturated thin lines in 3-4 meaning colours, one subject centred, objects that transform into the next object instead of cutting. | maths, machine learning, physics, any concept built step by step |
| `cut-and-hold` **Cut and Hold** | A storytime animation grammar: simple characters with thick outlines in plain rooms, quick cuts then still holds, reaction close-ups in silence, wide shots for comic smallness, smash cuts to faces. | personal stories, funny anecdotes, relatable life moments |
| `evidence-wall` **Evidence Wall** | An editorial collage grammar: a near-black desk, paper-white clippings and photos with sticker edges, one red in two tones for lines and circles, a fluorescent yellow highlighter, a smooth camera over elements that move on twos. | investigations, history explained, politics, 'how did this happen' |
| `glow-scale` **Glow Scale** | A flat science-explainer grammar in its modern dark era: deep navy-violet grounds with 2-3 glowing accent colours, shapes shaded in the same hue (no outlines), and scale journeys that zoom logarithmically through worlds. | science, scale (atoms to galaxies), biology, big systems, long explainers |
| `host-explainer` **Host Explainer** | A presenter explainer grammar: a cartoon host walks between paper pages, charts and keywords, points, reacts, and leads the viewer through a business or history story; a top bar keeps the year. | business history, how companies work, product mechanics with emotion |
| `ledger-chart` **Ledger Chart** | A financial-press chart grammar: white or salmon ground, horizontal gridlines only, a black zero line, one red story colour against greys, a headline that states the conclusion, a source line. | finance, economics, company results, market moves, data journalism |
| `scroll-board` **Scroll Board** | A big-whiteboard explainer grammar: one long board drawn live by a visible hand, black lines plus one orange, writing at the speed of speech, the camera gliding a quarter-frame at a time, a final pull-back over the whole scroll. | talks turned into visuals, ideas and arguments, education |
| `stage-glass` **Stage Glass** | A product-keynote grammar: near-black stage, big tight headline type, frosted glass cards over soft colourful light blobs, spring-eased cards, blur-push transitions, numbers that land as they are said. | product launches, feature reveals, SaaS demos, announcements |

## The kit (`lookkit.js`, `window.LK`)

Every helper is a pure function of its inputs, so any frame in any order looks the same.

| group | helpers |
|---|---|
| time | `step(t, fps)` held time, `boil(t, fps, n)` which redrawing shows, `prog(t, a, b)`, `ease.{out,in,inOut,back,elastic,bounce,steps}`, `land(t, a, b)` an overshooting 0..1 |
| randomness | `hash(a, b, c)`, `rng(seed)()`, `noise1(x, seed)`, `noise2(x, y, seed)`, `fbm(x, y, seed, octaves)` |
| points | `ellipsePts`, `linePts`, `resample`, `wobble(pts, seed, amp, wave)`, `partial(pts, k)` (the first k of a line and its tip), `pathLen` |
| strokes | `poly`, `smoothPoly`, `drawOn(g, pts, k, {color, width, pen})`, `sketchLine(g, pts, seed, {passes, amp})` |
| fills | `scribble` (crayon, ballpoint), `hatch` (engraving, pencil; tone by line width), `halftone` (print dots), `bayer` (ordered dither) |
| surfaces | `paper`, `grain`, `vignette`, `filmDamage`, `weave` (gate weave), `scanlines`, `glow` |
| pixel | `pixel(g, W, H, lowW, lowH, draw, {palette, dither})`: draw small, show big, snap to a palette |
| 3D | `camera`, `box`, `lathe`, `face`, `rotY`, `rotX`, `render3d` (flat shading, painter's sort, outlines, fog) |
| paint | `brush(g, box, colourAt, {gap, len, width, angleAt, seed})` a stroke field coloured from a function or an underpainting canvas; `mosaic(g, box, colourAt, {tile, grout, angleAt})` stone tiles set along a flow, layout cached |
| explainer timing | `spring(dt, d, bounce)` settle 0..1, `logZoom(z0, z1, k)` even zoom across scales, `typed(str, t, t0, cps)` typewriter text, `count(t, a, b, from, to, dec)` a number that lands |
| colour | `rgb`, `hex`, `shade`, `mix`, `alpha` |
| type | `fitText` (shrink to one line), `pill` (rounded label), `loadFonts` |

## Adding a look

1. Copy the closest `<id>.json`, give it a new id (lowercase letters, digits and dashes) and a name of its own.
2. Fill every key in the table above. `technique` must be doable in canvas 2D with the kit (or a few lines of
   your own); `signature` is two or three moves, no more.
3. Fonts: only files that are in `library/fonts` (add the file there first, with its licence).
4. Run `cargo test -p linnea-core looks` (every key present, fonts and kit helpers exist), then make a short
   film with `hub_new_film … look=<id>` and look at its frames.
5. Add its row to the catalogue above.
