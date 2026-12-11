# Motion Graphics

Flat geometric shapes and bold Inter type that move on a strict timing grid: everything enters fast and lands soft
(expo), one accent per scene springs, numbers count up, charts build bar by bar, and every cut hides behind a shape
(bar, iris, slanted slab, blinds or a match cut). Music-led, with every hit on a beat. Made for Linnea's films (a film
written as code, every element editable by hand) and available as a reel preset for footage.

Read SYSTEM.md first (thesis, invariants, house look, components, slots and generators, planning procedure).
house.json is the fixed look, mg.js the kit that draws it, catalog.json what each film used.

## Calls

- "motion graphics", "motion graphic", "MG"
- "an explainer / promo / launch video without footage"
- "animated stats", "kinetic shapes", "flat animation"

## Films

```
hub_new_film title="Where your money goes" dur=20          # 1080x1920, 30 fps by default
film_style film=where-your-money-goes style=motion         # mg.js + Inter / JetBrains Mono + the starter film.js
recipe name=motion                                         # this guide and the house look
hub_live film=...  ->  hub_frame film=... t=...  ->  STOP for the person's review
```

`film_style` copies `mg.js` and the house fonts into the film, loads them before film.js and, when film.js is still
the blank template, replaces it with `starter/film.js` (four placeholder scenes with three different wipes). Run it
again to refresh the kit; it never overwrites a film.js that already holds the film's own code.

## Footage reels

`style_apply style=motion` (styles/motion.json): hype captions in Inter 800 with the spoken word on a primary box,
scenes that wipe in, and an upbeat electronic or percussive bed: the tracks tagged `motion` in library/music/manifest.json fit it.

## Files

- `house.json` the look: palette, type, curves, durations, transitions, sound map, budgets
- `mg.js` the kit (window.MG): components that draw through el(), so each one is editable in Linnea
- `starter/film.js` the starter film for `film_style`
- `catalog.json` the components and what each film used
