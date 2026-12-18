// __TITLE__: a film written in C++, for Linnea.
//
//   renderOut(g, t)  draws second t on the canvas (__W__x__H__) with the same calls as an HTML canvas:
//                    g.fillRect, g.arc, g.fillText, g.drawImage("pictures/x.png", ...), g.fillLinear(...).
//   setup(film)      once before the first frame: film.scenes({...}) labels Linnea's timeline and every note;
//                    film.font("Inter", "fonts/Inter-ExtraBold.ttf", "800") loads a font file from this folder.
//   W, H, FPS, DUR   the film's size, frame rate and length (from Linnea: hub_project set={live:{dur:N}}).
//   audio/mix.wav    the film's sound; the preview plays it and renders mux it.
//
// Linnea compiles this file (C++20) and runs it whenever it changes; the preview reloads by itself. You do not
// write main(), a frame loop or an encoder: LINNEA_FILM at the bottom does it, and Linnea renders.
//
// RULE 1, never skipped: every visible thing (title, text, card, shape, drawing, character, prop) is drawn inside
// its own g.el(id, {.label, .x, .y, .t0, .t1, .text, .color}, draw) with a readable English id and label. Then
// it is a layer in Linnea: the person can select it, move, resize, turn, fade, retime, re-type and recolour it
// without touching this code. Draw with p.text and p.color so their edits show. Anything drawn outside el()
// is in the picture but NOT in the Layers panel (hub_live lists it under checks.not_editable). Only g.bg() may
// stay outside.
// RULE 2: the picture is a pure function of t. No clocks, no state carried from frame to frame, rand(seed)
// instead of std::rand().
#include "linnea.hpp"
using namespace linnea;

// ---- the film -------------------------------------------------------------------------------------------
// PLACEHOLDERS: the three scenes below only show how el() works. Replace them with the film's own scenes and
// delete every placeholder element you do not use (hub_live lists the ones left under checks.leftovers), so
// the person's Layers panel holds only what the film really shows.
static std::vector<Scene> SCENES;

void setup(Film& film) {
  SCENES = {
      {"Hook", 0, DUR * 0.45},
      {"Point", DUR * 0.45, DUR * 0.8},
      {"End", DUR * 0.8, DUR},
  };
  film.scenes(SCENES);
  // the starter's letters (Linnea brings these two from its own fonts): textWidth() measures them exactly
  film.font("Inter", "fonts/Inter-ExtraBold.ttf", "800");
  film.font("Inter", "fonts/Inter-Medium.ttf", "500");
}

void hook(Canvas& g, double t) {
  g.bg("#121212");
  const double k = ease::out(prog(t, 0.1, 0.9));
  g.el("hook-rule", {.label = "Line", .x = W / 2, .y = H * 0.36}, [&] { g.rect(W * 0.08, H * 0.36, W * 0.84 * k, 10, 5, "#e9b84a"); });
  g.el("hook-title", {.label = "Title", .x = W / 2, .y = H * 0.44, .text = "Start here", .color = "#fff"}, [&](const Def& p) {
    g.text(p.text, W / 2, H * 0.44, {.px = W * 0.11, .color = p.color, .alpha = k, .rise = (1 - k) * 40});
  });
  g.el("hook-sub", {.label = "Subtitle", .x = W / 2, .y = H * 0.52, .text = "edit film.cpp, the preview reloads", .color = "#a4a4a4"}, [&](const Def& p) {
    g.text(p.text, W / 2, H * 0.52, {.px = W * 0.04, .weight = 500, .color = p.color, .alpha = ease::out(prog(t, 0.6, 1.4))});
  });
}

void point(Canvas& g, double t, const Scene& s) {
  g.bg("#f3f1ec");
  const char* words[] = {"One idea", "per scene", "on the word"};
  const char* fills[] = {"#1a1a1a", "#e9b84a", "#1a1a1a"};
  for (int i = 0; i < 3; i++) {
    const double k = ease::back(prog(t, s.t0 + 0.15 + i * 0.25, s.t0 + 0.65 + i * 0.25));
    const double y = H * (0.385 + i * 0.12);
    g.el("card-" + std::to_string(i), {.label = "Card " + std::to_string(i + 1), .x = W / 2, .y = y, .text = words[i], .color = i == 1 ? "#1a1a1a" : "#fff"}, [&](const Def& p) {
      g.rect(W * 0.12, H * (0.34 + i * 0.12), W * 0.76, H * 0.09, 24, fills[i], clamp(k));
      g.text(p.text, W / 2, y, {.px = W * 0.065, .color = p.color, .alpha = clamp(k)});
    });
  }
}

void end(Canvas& g, double t, const Scene& s) {
  g.bg("#121212");
  const double k = ease::inOut(prog(t, s.t0, s.t0 + 0.6));
  g.el("end-title", {.label = "End title", .x = W / 2, .y = H / 2, .text = "__TITLE__", .color = "#fff"}, [&](const Def& p) {
    g.text(p.text, W / 2, H / 2, {.px = W * 0.08, .color = p.color, .alpha = k});
  });
}

void renderOut(Canvas& g, double t) {
  const Scene* s = &SCENES.back();
  for (const auto& x : SCENES)
    if (t < x.t1) { s = &x; break; }
  if (s->name == "Hook") hook(g, t);
  else if (s->name == "Point") point(g, t, *s);
  else end(g, t, *s);
}

LINNEA_FILM(setup, renderOut)
