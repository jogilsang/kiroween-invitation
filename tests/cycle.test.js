// R75: tapping the ghost's head or face cycles the costume or expression.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createMotion } from "../app/motion.js";
import {
  cycleOption, ghostTapZone, TAP_ZONES, COSTUMES, MOODS, normalizeConfig,
  encodeConfig, decodeConfig, renderSvg, pose,
} from "../engine/index.js";

const base = (over = {}) => normalizeConfig({ purpose: "join", year: 2026, nick: "Mina", ...over }).value;

test("test_tap_zones_match_the_spec: head dome -> costume, eyes and mouth -> expression, elsewhere nothing", () => {
  assert.equal(ghostTapZone(0.5, 0.1), "head");
  assert.equal(ghostTapZone(0.5, 0.3), "face");
  assert.equal(ghostTapZone(0.5, 0.55), "face");
  assert.equal(ghostTapZone(0.5, 0.8), null, "the lower body does not cycle");
  assert.equal(ghostTapZone(0.05, 0.3), null, "outside the body width");
  assert.equal(ghostTapZone(0.5, -0.1), null);
  assert.equal(ghostTapZone(NaN, 0.3), null);
  assert.equal(TAP_ZONES.head.option, "costume");
  assert.equal(TAP_ZONES.face.option, "mood");
});

test("test_cycle_order_is_the_option_list_order: each tap moves to the next valid value", () => {
  let c = base({ costume: "none", mood: "uneasy" });
  for (const want of COSTUMES.slice(1)) { c = cycleOption(c, "head").cfg; assert.equal(c.costume, want); }
  for (const want of MOODS.slice(1)) { c = cycleOption(c, "face").cfg; assert.equal(c.mood, want); }
});

test("test_cycle_wraps_at_the_end_and_never_leaves_the_list", () => {
  let c = base({ costume: "skeleton", mood: "joy" });
  assert.equal(cycleOption(c, "head").cfg.costume, "none");
  assert.equal(cycleOption(c, "face").cfg.mood, MOODS[0]);
  for (let i = 0; i < COSTUMES.length * MOODS.length; i++) {
    c = cycleOption(cycleOption(c, "head").cfg, "face").cfg;
    assert.ok(COSTUMES.includes(c.costume) && MOODS.includes(c.mood));
  }
});

test("test_cycle_goes_through_the_normalizer: an unknown value restarts the list, other fields are kept", () => {
  const raw = { ...base({ nick: "Mina" }), costume: "wizard", mood: "nope" };
  assert.equal(cycleOption(raw, "head").cfg.costume, COSTUMES[0]);
  assert.equal(cycleOption(raw, "face").cfg.mood, MOODS[0]);
  const r = cycleOption(base({ nick: "Mina", say: "boo" }), "face");
  assert.equal(r.cfg.nick, "Mina");
  assert.equal(r.cfg.say, "boo");
  assert.equal(cycleOption(base(), "tail").option, null, "unknown zone changes nothing");
});

test("test_cycled_state_is_deterministic_and_reaches_link_and_exports", () => {
  const a = cycleOption(cycleOption(base(), "head").cfg, "face").cfg;
  const b = cycleOption(cycleOption(base(), "head").cfg, "face").cfg;
  assert.deepEqual(a, b);
  const back = decodeConfig(encodeConfig(a));
  assert.ok(back.ok);
  assert.equal(back.value.costume, a.costume);
  assert.equal(back.value.mood, a.mood);
  assert.equal(renderSvg(back.value), renderSvg(a));
  // PNG, avatar and every GIF frame are rendered from this SVG
  for (const format of ["square", "avatar"]) {
    assert.equal(renderSvg(a, { format }), renderSvg(b, { format }));
    assert.notEqual(renderSvg(a, { format }), renderSvg(base(), { format }));
  }
  assert.equal(renderSvg(a, { pose: pose(1.3, a) }), renderSvg(b, { pose: pose(1.3, b) }));
});

// ---- the app side: fake DOM, like tests/motion_reduced.test.js ----
function env() {
  let id = 1;
  const raf = [];
  let clock = 1000;
  globalThis.document = { hidden: false };
  globalThis.performance = { now: () => clock };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  globalThis.requestAnimationFrame = (cb) => { raf.push(cb); return id++; };
  globalThis.cancelAnimationFrame = () => {};
  const handlers = {};
  const box = { left: 100, top: 100, width: 200, height: 400 };
  const node = { setAttribute() {}, getBoundingClientRect: () => box };
  const el = {
    isConnected: true,
    querySelector: (sel) => (sel === "#ghostBody" ? node : { setAttribute() {} }),
    addEventListener: (t, h) => { handlers[t] = h; },
    removeEventListener() {},
  };
  const hit = { closest: () => ({}) };
  const at = (u, v) => ({ target: hit, clientX: 100 + u * 200, clientY: 100 + v * 400 });
  return { el, handlers, at, wait: (ms) => { clock += ms; }, frames: () => raf.length };
}

test("test_tap_on_head_and_face_calls_back_with_the_zone_and_press_still_squishes", () => {
  const e = env();
  const taps = []; let pressed = 0;
  const m = createMotion({ getCfg: () => base(), onPress: () => pressed++ });
  m.attach(e.el, { onTap: (z) => taps.push(z) });
  for (const [u, v] of [[0.5, 0.1], [0.5, 0.35], [0.5, 0.8]]) { e.handlers.pointerdown(e.at(u, v)); e.handlers.pointerup(e.at(u, v)); }
  assert.deepEqual(taps, ["head", "face"]);
  assert.equal(pressed, 3, "every press squishes, tapped zone or not");
});

test("test_drag_or_long_hold_is_not_a_tap", () => {
  const e = env();
  const taps = [];
  createMotion({ getCfg: () => base() }).attach(e.el, { onTap: (z) => taps.push(z) });
  e.handlers.pointerdown(e.at(0.5, 0.35));
  e.handlers.pointermove(e.at(0.5, 0.6));
  e.handlers.pointerup(e.at(0.5, 0.6));
  e.handlers.pointerdown(e.at(0.5, 0.35));
  e.wait(900);
  e.handlers.pointerup(e.at(0.5, 0.35));
  e.handlers.pointerdown(e.at(0.5, 0.35));
  e.handlers.pointerleave({});
  e.handlers.pointerup(e.at(0.5, 0.35));
  assert.deepEqual(taps, []);
});

test("test_tap_still_changes_state_under_reduced_motion: no animation frames are requested", () => {
  const e = env();
  const taps = [];
  const m = createMotion({ getCfg: () => base() });
  m.setReduced(true);
  m.attach(e.el, { onTap: (z) => taps.push(z) });
  e.handlers.pointerdown(e.at(0.5, 0.35));
  e.handlers.pointerup(e.at(0.5, 0.35));
  assert.deepEqual(taps, ["face"]);
  assert.equal(e.frames(), 0, "reduced motion: no loop, no squash");
});

test("test_cycle_buttons_have_labels: keyboard and screen reader route exists and is wired", () => {
  const html = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
  const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  assert.match(html, /<button type="button" id="cycleCostume">Next costume<\/button>/);
  assert.match(html, /<button type="button" id="cycleMood">Next expression<\/button>/);
  assert.ok(main.includes("`Next ${name}, now ${cfg[key]}`"));
  assert.ok(main.includes('$("cycleCostume").addEventListener("click", () => cycleGhost("head"))'));
  assert.ok(main.includes("onTap: cycleGhost"));
});

test("test_overlay_rects_let_presses_reach_the_ghost: full-canvas rects ignore the pointer (R74, R75)", () => {
  const css = readFileSync(new URL("../app/style.css", import.meta.url), "utf8");
  assert.match(css, /\.art svg > rect \{ pointer-events: none; \}/);
});
