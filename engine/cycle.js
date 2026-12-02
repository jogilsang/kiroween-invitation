// engine/cycle.js — tap-to-cycle for the ghost (R75). Pure: no DOM, no clock, no randomness.
// The app turns a tap into (u, v) inside the ghost body's bounding box, asks which zone it is,
// then asks for the next option. The next value always goes through normalizeConfig, the same
// normalizer the form controls use, so a cycled config is a valid config.
import { COSTUMES, MOODS, normalizeConfig } from "./invite.js";

// Zones are fractions of the ghost body's bounding box, so they hold for every format and
// while the ghost squashes. u: 0 left .. 1 right, v: 0 top .. 1 hem.
// Head dome (above the eyes) cycles the costume; face (eyes and mouth) cycles the expression.
export const TAP_ZONES = Object.freeze({
  head: Object.freeze({ u: [0.2, 0.8], v: [0, 0.2], option: "costume" }),
  face: Object.freeze({ u: [0.17, 0.83], v: [0.2, 0.66], option: "mood" }),
});

const LISTS = { costume: COSTUMES, mood: MOODS };
const inside = (x, [a, b]) => x >= a && x < b;

/**
 * Which part of the ghost a point is on.
 * @param {number} u 0..1 across the body box
 * @param {number} v 0..1 down the body box
 * @returns {"head"|"face"|null}
 */
export function ghostTapZone(u, v) {
  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  for (const [name, z] of Object.entries(TAP_ZONES)) if (inside(u, z.u) && inside(v, z.v)) return name;
  return null;
}

/**
 * Next value of the option behind a zone, wrapping at the end. An unknown current value
 * counts as the step before the first one.
 * @param {object} cfg normalized config
 * @param {"head"|"face"} zone
 * @returns {{ cfg: object, option: "costume"|"mood", value: string }}
 */
export function cycleOption(cfg, zone) {
  const z = TAP_ZONES[zone];
  if (!z) return { cfg, option: null, value: null };
  const list = LISTS[z.option];
  const value = list[(list.indexOf(cfg[z.option]) + 1) % list.length];
  return { cfg: normalizeConfig({ ...cfg, [z.option]: value }).value, option: z.option, value };
}
