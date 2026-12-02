// R73: under prefers-reduced-motion the ghost does not animate and shows the rest pose.
// app/motion.js is driven with fake DOM and a manual requestAnimationFrame queue.
import test from "node:test";
import assert from "node:assert/strict";
import { createMotion } from "../app/motion.js";
import { poseAttrs, createSpring } from "../engine/index.js";

const CFG = { year: 2026, purpose: "party", nick: "Boo" };
const IDS = ["ghostRig", "ghostEyes", "ghostGlowLayer", "ghostBody", "ghostRimStroke", "ghostTail", "ghostClipBody"];

function env() {
  const log = { writes: 0, raf: [], cancelled: [] };
  let nextId = 1;
  globalThis.document = { hidden: false };
  globalThis.performance = { now: () => 1000 };
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  globalThis.requestAnimationFrame = (cb) => { const id = nextId++; log.raf.push({ id, cb }); return id; };
  globalThis.cancelAnimationFrame = (id) => { log.cancelled.push(id); log.raf = log.raf.filter((r) => r.id !== id); };
  const attrs = {};
  const nodes = Object.fromEntries(IDS.map((id) => [id, { setAttribute: (k, v) => { log.writes++; attrs[id + "." + k] = v; } }]));
  const handlers = {};
  const el = {
    isConnected: true,
    querySelector: (sel) => nodes[sel.slice(1)] || null,
    addEventListener: (t, h) => { handlers[t] = h; },
    removeEventListener() {},
  };
  // run the queued frame callbacks once, at time ts (ms)
  const tick = (ts) => { const q = log.raf; log.raf = []; for (const r of q) r.cb(ts); };
  return { log, attrs, el, handlers, tick };
}

test("test_reduced_motion_never_starts_the_loop: attach under reduced motion asks for no frames", () => {
  const e = env();
  const m = createMotion({ getCfg: () => CFG });
  m.setReduced(true);
  m.attach(e.el);
  assert.equal(e.log.raf.length, 0);
  assert.equal(e.log.writes, 0);
});

test("test_reduced_motion_stops_a_running_loop_on_the_rest_pose (R73)", () => {
  const e = env();
  const m = createMotion({ getCfg: () => CFG });
  m.attach(e.el);
  assert.equal(e.log.raf.length, 1, "loop is running");
  e.tick(500); e.tick(1700); // moving: the pose is not the rest pose
  const moving = e.attrs["ghostRig.transform"];
  m.setReduced(true);
  assert.equal(e.log.raf.length, 0, "frame request cancelled");
  const rest = poseAttrs(CFG, { bobY: 0, scaleX: 1, scaleY: 1, tailWave: [0, 0, 0], blink: 0, glow: 1, eyeShiftX: 0 }, createSpring());
  assert.equal(e.attrs["ghostRig.transform"], rest.rig);
  assert.notEqual(moving, rest.rig, "the loop had moved the ghost before");
  const writes = e.log.writes;
  e.tick(2400); e.tick(3100);
  assert.equal(e.log.writes, writes, "no further DOM writes");
  assert.equal(e.log.raf.length, 0);
});

test("test_reduced_motion_ignores_press_squash (R73, R74)", () => {
  const e = env();
  let pressed = 0;
  const m = createMotion({ getCfg: () => CFG, onPress: () => pressed++ });
  m.setReduced(true);
  m.attach(e.el);
  e.handlers.pointerdown({ target: { closest: () => ({}) }, clientY: 10 });
  e.tick(100); e.tick(300);
  assert.equal(e.log.writes, 0, "the ghost does not squash");
  assert.equal(e.log.raf.length, 0);
  assert.equal(pressed, 1, "the press itself still reports (sound is separate)");
});

test("test_reduced_motion_can_be_turned_off_again: the loop resumes", () => {
  const e = env();
  const m = createMotion({ getCfg: () => CFG });
  m.setReduced(true);
  m.attach(e.el);
  m.setReduced(false);
  assert.equal(e.log.raf.length, 1);
  e.tick(100); e.tick(200);
  assert.ok(e.log.writes > 0);
});
