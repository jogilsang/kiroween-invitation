// app/motion.js — draws the living ghost. UI only: every number comes from the engine
// (pose(t), the spring, poseAttrs). This file owns the clock (requestAnimationFrame) and
// the DOM writes; the engine never reads time. (R70-R74, steering/motion.md)
import { pose, createSpring, stepSpring, poseAttrs, ghostTapZone } from "../engine/index.js";

const IDS = ["ghostRig", "ghostEyes", "ghostGlowLayer", "ghostBody", "ghostRimStroke", "ghostTail", "ghostClipBody"];
const PRESS_MIN_MS = 140; // a quick tap still shows a visible squash
const TAP_MAX_PX = 8;    // R75: a press that moves more than this is a drag, not a tap
const TAP_MAX_MS = 500;  // ... and so is a long hold
const GHOST_HIT = "#ghostRig, [data-part^=\"costume-\"]";

// R73: the pose shown when motion is off: centred, no squash, eyes open, no tail sway.
const REST_POSE = { bobY: 0, scaleX: 1, scaleY: 1, tailWave: [0, 0, 0], blink: 0, glow: 1, eyeShiftX: 0 };

// R75: where on the ghost a press landed, as fractions of the body's box (see engine/cycle.js).
function zoneAt(st, e) {
  const body = st.nodes.ghostBody;
  if (!body || !body.getBoundingClientRect) return null;
  const r = body.getBoundingClientRect();
  if (!(r.width > 0) || !(r.height > 0)) return null;
  return ghostTapZone((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
}

function write(n_, a) {
  if (n_.ghostRig) n_.ghostRig.setAttribute("transform", a.rig);
  if (n_.ghostEyes) n_.ghostEyes.setAttribute("transform", a.eyes);
  if (n_.ghostGlowLayer) n_.ghostGlowLayer.setAttribute("opacity", String(a.haloOpacity));
  for (const id of ["ghostBody", "ghostRimStroke", "ghostClipBody"]) if (n_[id]) n_[id].setAttribute("d", a.bodyD);
  if (n_.ghostTail) n_.ghostTail.setAttribute("d", a.rimD);
}

/**
 * @param {{ getCfg: () => object, onPress?: () => void }} opts
 * attach(el, { onTap }): onTap("head"|"face") fires on a tap (not a drag) on that part of the ghost (R75).
 * @returns {{ attach: (el: Element, o?: { onTap?: (zone: string) => void }) => void, detach: (el: Element) => void, setReduced: (b: boolean) => void }}
 */
export function createMotion({ getCfg, onPress }) {
  const targets = new Map(); // container -> { nodes, spring, input, pressUntil }
  let reduced = false;
  let raf = 0;
  let last = 0;

  const read = (el) => {
    const nodes = {};
    for (const id of IDS) nodes[id] = el.querySelector("#" + id);
    return nodes;
  };

  function frame(ts) {
    raf = 0;
    if (reduced || targets.size === 0) return;
    if (document.hidden) { last = 0; raf = requestAnimationFrame(frame); return; }
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    const cfg = getCfg();
    const p = pose(ts / 1000, cfg);
    for (const [el, st] of targets) {
      if (!el.isConnected) continue;
      // pressed: squash (1); dragging down squashes more, dragging up stretches (-1..1)
      const input = st.held ? Math.max(-1, Math.min(1, 0.6 + st.dy / 120)) : ts < st.pressUntil ? 1 : 0;
      // the engine clamps dt to 1/30 per call, so a slow frame is stepped in pieces
      let n = Math.max(1, Math.ceil(dt * 30));
      for (let i = 0; i < n; i++) st.spring = stepSpring(st.spring, input, dt / n);
      write(st.nodes, poseAttrs(cfg, p, st.spring));
    }
    raf = requestAnimationFrame(frame);
  }

  function start() { if (!raf && !reduced && targets.size) raf = requestAnimationFrame(frame); }

  function attach(el, { onTap } = {}) {
    const prev = targets.get(el);
    const st = prev || { nodes: {}, spring: createSpring(), held: false, pressUntil: 0, dy: 0, y0: 0 };
    st.nodes = read(el); // the SVG is rebuilt on every render, so look the nodes up again
    st.onTap = onTap || null;
    if (!prev) {
      const down = (e) => {
        if (!e.target.closest || !e.target.closest(GHOST_HIT)) return;
        st.held = true;
        st.y0 = e.clientY; st.dy = 0;
        st.x0 = e.clientX; st.t0 = performance.now(); st.moved = false;
        st.zone = zoneAt(st, e); // measured before the squash changes the box
        st.pressUntil = performance.now() + PRESS_MIN_MS;
        if (onPress) onPress();
        if (typeof navigator.vibrate === "function") navigator.vibrate(10);
      };
      const move = (e) => {
        if (!st.held) return;
        st.dy = e.clientY - st.y0;
        if (Math.hypot(e.clientX - st.x0, st.dy) > TAP_MAX_PX) st.moved = true;
      };
      const up = () => { st.held = false; st.dy = 0; st.zone = null; };
      const release = (e) => { // pointerup only: leave and cancel never count as a tap
        const tap = st.held && !st.moved && st.zone && st.onTap && performance.now() - st.t0 <= TAP_MAX_MS;
        const zone = st.zone;
        up();
        if (tap) st.onTap(zone);
      };
      el.addEventListener("pointerdown", down);
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", release);
      el.addEventListener("pointerleave", up);
      el.addEventListener("pointercancel", up);
      st.cleanup = () => {
        el.removeEventListener("pointerdown", down);
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", release);
        el.removeEventListener("pointerleave", up);
        el.removeEventListener("pointercancel", up);
      };
      targets.set(el, st);
    }
    start();
  }

  function detach(el) {
    const st = targets.get(el);
    if (st && st.cleanup) st.cleanup();
    targets.delete(el);
  }

  function setReduced(b) {
    reduced = !!b;
    if (reduced && raf) { cancelAnimationFrame(raf); raf = 0; }
    if (reduced && targets.size) { // freeze on the rest pose, not on whatever frame was last drawn
      const cfg = getCfg();
      for (const st of targets.values()) { st.spring = createSpring(); write(st.nodes, poseAttrs(cfg, REST_POSE, st.spring)); }
    }
    if (!reduced) { last = 0; start(); }
  }

  return { attach, detach, setReduced };
}
