// __TITLE__: a motion graphics film written as code, for Linnea (style: motion, library/recipes/motion).
//
//   window.renderOut(t)  draws second t on the fixed-size canvas #c. window.READY = true once fonts are loaded.
//   window.VH_SCENES     [{name, t0, t1}]: shown on Linnea's timeline and in every note.
//   mg.js (window.MG)    the Motion Graphics kit: MG.kit(g, el) gives title, label, shape, counter, bars, dots,
//                        path, burst and wipe, each drawn through el() so the person can edit it in Linnea.
//                        Curves and durations come from the house look (house.json): read `recipe name=motion`.
//
// RULE 1, never skipped: every visible thing is drawn inside its own el(id, t, {label, ...}, draw), or through an
// mg component (which calls el() for you), with a readable English id and label. Only a ground that fills the
// frame (mg.bg) may stay outside.
// RULE 2: the picture is a pure function of t. No Date.now(), no state carried between frames, no unseeded random.
//
// PLACEHOLDERS: the four scenes below only show the kit. Replace them with the film's own scenes (SYSTEM.md, the
// planning procedure) and delete every placeholder element you do not use.
(function () {
  'use strict';
  const cv = document.getElementById('c'), g = cv.getContext('2d');
  const W = cv.width, H = cv.height, DUR = __DUR__, FPS = __FPS__;
  const el = (id, t, def, draw) => window.KE ? window.KE.group(g, id, t, def, draw)
    : (t >= (def.t0 ?? -Infinity) && t < (def.t1 ?? Infinity) ? draw(def, t) : undefined);
  const { C, D, frame } = window.MG;
  const mg = window.MG.kit(g, el, { W, H });
  const u = Math.min(W, H) / 1080;               // 1 at 1080 px wide (vertical) or 1080 px high (landscape)
  const f = k => frame(DUR * k, FPS);            // a time as a share of the film, on a whole frame

  // Scenes cut on the frame a transition covers the screen (the wipe's `at`).
  const SCENES = [
    { name: 'Hook', t0: 0, t1: f(0.3) },
    { name: 'Number', t0: f(0.3), t1: f(0.55) },
    { name: 'Chart', t0: f(0.55), t1: f(0.8) },
    { name: 'End', t0: f(0.8), t1: DUR },
  ];
  window.VH_SCENES = SCENES;

  function hook(t, s) {
    mg.bg(t, C.ground);
    mg.shape('hook-hero', t, { label: 'Hero circle', kind: 'circle', x: W / 2, y: H * 0.62, w: 300 * u, color: C.primary, t0: s.t0 + 0.5, t1: s.t1, enter: 'pop', exit: 'none' });
    mg.burst('hook-burst', t, { label: 'Hero burst', x: W / 2, y: H * 0.62, at: s.t0 + 0.6, r0: 190 * u, r1: 300 * u, width: 10 * u });
    mg.title('hook-title', t, { label: 'Title', text: 'Start here', x: W / 2, y: H * 0.4, size: 148 * u, t0: s.t0 + 0.15, t1: s.t1, exit: 'none' });
  }
  function number(t, s) {
    mg.bg(t, C.paper);
    mg.counter('number-value', t, { label: 'Number', text: '87%', x: W / 2, y: H * 0.45, size: 300 * u, color: C.ink, t0: s.t0, t1: s.t1, at: s.t0 + 0.2, dur: 1.2, exit: 'none' });
    mg.shape('number-rule', t, { label: 'Rule', kind: 'line', x: W / 2, y: H * 0.54, w: 420 * u, stroke: 12 * u, color: C.primary, t0: s.t0 + 0.6, t1: s.t1, enter: 'draw', exit: 'none' });
    mg.label('number-label', t, { label: 'Label', text: 'One idea', x: W / 2, y: H * 0.59, size: 40 * u, t0: s.t0 + 0.8, t1: s.t1, exit: 'none' });
  }
  function chart(t, s) {
    mg.bg(t, C.ground);
    mg.title('chart-title', t, { label: 'Chart title', text: 'per scene', x: W / 2, y: H * 0.3, size: 96 * u, t0: s.t0 + 0.1, t1: s.t1, exit: 'none' });
    mg.bars('chart-bars', t, { label: 'Bars', values: [3, 5, 4, 9], labels: ['Q1', 'Q2', 'Q3', 'Q4'], accent: 3, x: W / 2, y: H * 0.7, w: 720 * u, h: 600 * u, t0: s.t0 + 0.3, t1: s.t1, exit: 'none' });
  }
  function end(t, s) {
    mg.bg(t, C.primary);
    mg.title('end-title', t, { label: 'End title', text: 'on the word', x: W / 2, y: H / 2, size: 120 * u, color: C.white, t0: s.t0 + 0.1, t1: DUR + 1, mark: { word: 2, color: C.ink } });
  }

  window.renderOut = function (t) {
    t = Math.max(0, Math.min(DUR, +t || 0));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    const s = SCENES.find(x => t < x.t1) || SCENES[SCENES.length - 1];
    ({ Hook: hook, Number: number, Chart: chart, End: end })[s.name](t, s);
    // the transitions sit over every scene; each covers the frame on the cut between two scenes
    mg.wipe('wipe-hook-number', t, { label: 'Wipe 1', at: SCENES[1].t0, kind: 'bar', dir: 'left', color: C.primary });
    mg.wipe('wipe-number-chart', t, { label: 'Wipe 2', at: SCENES[2].t0, kind: 'iris', x: W / 2, y: H * 0.45, color: C.secondary });
    mg.wipe('wipe-chart-end', t, { label: 'Wipe 3', at: SCENES[3].t0, kind: 'slab', dir: 'up', color: C.tertiary });
  };

  (async () => {
    await window.MG.ready();
    window.renderOut(0);
    window.READY = true;
  })();
})();
