// engine/stickers.js — hand-drawn sticker art, speech bubble and list editing. Pure.
// Every shape below is drawn here from plain paths (no outside artwork). Same
// input, same bytes: no random numbers, no clock, no ids (so several stickers,
// or a sticker inside a thumbnail, never collide on an element id).

import { escapeXml, sanitizeSay, STICKER_KEYS, STICKER_MAX, STICKER_RANGE, SAY_MAX } from "./invite.js";
import { fitAttrs } from "./fit.js";

// Screen space is 1080 wide; sticker coordinates are 0..1000.
const SCALE = 1.08;

export const STICKER_LABELS = Object.freeze({
  bat: "Bat", star: "Star", candy: "Candy", spider: "Spider",
  moon: "Moon", skull: "Skull", heart: "Heart", leaf: "Leaf",
});

// Each drawing fits a box of about 100 x 100 centered on 0,0.
const DRAW = {
  bat: () => `<path d="M0 -12 C-10 -30 -30 -34 -50 -20 C-42 -16 -40 -8 -34 -2 C-28 -8 -22 -6 -16 4 C-10 -2 -6 4 0 16 C6 4 10 -2 16 4 C22 -6 28 -8 34 -2 C40 -8 42 -16 50 -20 C30 -34 10 -30 0 -12 Z" fill="#1a0f2b" stroke="#b14bff" stroke-width="3" stroke-linejoin="round"/>`
    + `<path d="M-8 -14 L-6 -28 L0 -18 L6 -28 L8 -14 Z" fill="#1a0f2b" stroke="#b14bff" stroke-width="3" stroke-linejoin="round"/>`
    + `<circle cx="-4" cy="-8" r="2.4" fill="#ff7a18"/><circle cx="4" cy="-8" r="2.4" fill="#ff7a18"/>`,
  star: () => `<polygon points="0,-46 11.2,-15.4 43.8,-14.2 18.1,5.9 27,37.2 0,19 -27,37.2 -18.1,5.9 -43.8,-14.2 -11.2,-15.4" fill="#ffd23c" stroke="#ff9d3c" stroke-width="3" stroke-linejoin="round"/>`
    + `<circle cx="-5" cy="-4" r="2.2" fill="#3b1d00"/><circle cx="5" cy="-4" r="2.2" fill="#3b1d00"/><path d="M-5 5 Q0 10 5 5" fill="none" stroke="#3b1d00" stroke-width="2" stroke-linecap="round"/>`,
  candy: () => `<path d="M-30 -2 L-48 -18 L-48 18 Z M30 -2 L48 -18 L48 18 Z" fill="#b14bff" stroke="#6a1fb0" stroke-width="2.5" stroke-linejoin="round"/>`
    + `<ellipse cx="0" cy="0" rx="32" ry="22" fill="#ff7a18" stroke="#8f3608" stroke-width="3"/>`
    + `<path d="M-14 -20 L-6 20 M2 -22 L10 22 M18 -18 L24 16" stroke="#fff4e0" stroke-width="5" stroke-linecap="round" fill="none"/>`,
  spider: () => `<path d="M0 -50 L0 -14" stroke="#e9d7ff" stroke-width="1.5" fill="none"/>`
    + `<path d="M-12 -2 C-30 -20 -40 -10 -46 4 M-14 4 C-34 0 -44 14 -46 30 M-12 10 C-28 20 -34 34 -34 44 M-8 14 C-14 28 -16 38 -14 46 M12 -2 C30 -20 40 -10 46 4 M14 4 C34 0 44 14 46 30 M12 10 C28 20 34 34 34 44 M8 14 C14 28 16 38 14 46" stroke="#1a0f2b" stroke-width="3.5" stroke-linecap="round" fill="none"/>`
    + `<ellipse cx="0" cy="12" rx="15" ry="19" fill="#1a0f2b" stroke="#b14bff" stroke-width="2.5"/><circle cx="0" cy="-8" r="10" fill="#1a0f2b" stroke="#b14bff" stroke-width="2.5"/>`
    + `<circle cx="-4" cy="-9" r="2.4" fill="#e0203f"/><circle cx="4" cy="-9" r="2.4" fill="#e0203f"/>`,
  moon: () => `<path d="M8 -43 A44 44 0 1 0 8 43 A50 50 0 0 1 8 -43 Z" fill="#e9dcff" stroke="#b14bff" stroke-width="3" stroke-linejoin="round"/>`
    + `<circle cx="-18" cy="-8" r="4" fill="#cbb8f5"/><circle cx="-24" cy="14" r="3" fill="#cbb8f5"/>`,
  skull: () => `<path d="M-34 -4 C-34 -34 -18 -46 0 -46 C18 -46 34 -34 34 -4 C34 8 28 14 22 18 L22 34 L-22 34 L-22 18 C-28 14 -34 8 -34 -4 Z" fill="#efe6d0" stroke="#8b7b5a" stroke-width="3" stroke-linejoin="round"/>`
    + `<ellipse cx="-14" cy="-4" rx="9" ry="11" fill="#1a0f2b"/><ellipse cx="14" cy="-4" rx="9" ry="11" fill="#1a0f2b"/>`
    + `<path d="M0 8 L-5 18 L5 18 Z" fill="#1a0f2b"/><path d="M-12 24 V34 M-4 24 V34 M4 24 V34 M12 24 V34" stroke="#8b7b5a" stroke-width="2.5"/>`,
  heart: () => `<path d="M0 40 C-54 4 -42 -38 -18 -36 C-8 -35 -2 -28 0 -20 C2 -28 8 -35 18 -36 C42 -38 54 4 0 40 Z" fill="#e0203f" stroke="#7a0f22" stroke-width="3" stroke-linejoin="round"/>`
    + `<path d="M-26 -18 Q-20 -26 -12 -24" stroke="#ff8aa0" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  leaf: () => `<path d="M0 -46 C32 -30 42 10 0 40 C-42 10 -32 -30 0 -46 Z" fill="#ff7a18" stroke="#8f3608" stroke-width="3" stroke-linejoin="round"/>`
    + `<path d="M0 -36 V46 M0 -10 L-16 -22 M0 4 L18 -8 M0 18 L-14 8" stroke="#8f3608" stroke-width="2.5" stroke-linecap="round" fill="none"/>`,
};

/** The drawing of one sticker key at the origin, or "" for an unknown key. */
export function stickerArt(key) {
  return typeof key === "string" && Object.hasOwn(DRAW, key) ? DRAW[key]() : "";
}

/** A small stand-alone SVG of one sticker, for buttons and thumbnails. */
export function stickerIconSvg(key) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="-56 -56 112 112">${stickerArt(key)}</svg>`;
}

const f2 = (n) => Number(n.toFixed(2));

/** One placed sticker as an SVG group. `st` must already be normalized. */
export function stickerSvg(st, index = 0) {
  const label = escapeXml(STICKER_LABELS[st.k] || "Sticker");
  return `<g data-sticker="${escapeXml(st.k)}" data-index="${index}" transform="translate(${f2(st.x * SCALE)} ${f2(st.y * SCALE)}) rotate(${st.r}) scale(${f2(st.s / 100)})"><title>${label}</title>${stickerArt(st.k)}</g>`;
}

// Speech bubble: fixed slot left of the ghost's head, tail pointing at it.
function sayBubble(text) {
  const t = escapeXml(text);
  return `<g data-part="say"><path d="M92 150 H388 Q410 150 410 172 V214 Q410 236 388 236 H364 L432 292 L318 236 H92 Q70 236 70 214 V172 Q70 150 92 150 Z" fill="#fff4e0" stroke="#ff7a18" stroke-width="4" stroke-linejoin="round"/>`
    + `<text x="240" y="205" text-anchor="middle" fill="#1a0f2b" font-size="32" font-weight="bold"${fitAttrs(text, 32, 300)}>${t}</text></g>`;
}

/**
 * The sticker and speech-bubble layer for a normalized config. Empty string
 * when there is nothing to draw, so a config without stickers renders as before.
 * @param {{stickers?: object[], say?: string}} cfg
 * @returns {string}
 */
export function renderStickerLayer(cfg) {
  const list = Array.isArray(cfg && cfg.stickers) ? cfg.stickers.slice(0, STICKER_MAX) : [];
  const say = typeof (cfg && cfg.say) === "string" ? cfg.say : "";
  if (!list.length && !say) return "";
  return `<g data-layer="stickers">${list.map(stickerSvg).join("")}${say ? sayBubble(say) : ""}</g>`;
}

// ---- Editing helpers (pure): the app only calls these and shows `reason` ----

const clampInt = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));

// Where the n-th new sticker lands; spread out so they never pile up.
const SLOTS = [[150, 640], [850, 640], [150, 800], [850, 800], [250, 300], [750, 300], [100, 450], [900, 450]];

/**
 * Add a sticker with default placement. Rejects an unknown key and a full list.
 * @returns {{ok: true, value: object[]} | {ok: false, reason: string}}
 */
export function addSticker(list, key) {
  if (!STICKER_KEYS.includes(key)) return { ok: false, reason: "That sticker does not exist." };
  const cur = Array.isArray(list) ? list : [];
  if (cur.length >= STICKER_MAX) return { ok: false, reason: `You can place up to ${STICKER_MAX} stickers. Remove one to add another.` };
  const [x, y] = SLOTS[cur.length % SLOTS.length];
  return { ok: true, value: [...cur, { k: key, x, y, s: 100, r: 0 }] };
}

/**
 * Change x, y, s (size %) or r (rotation) of one sticker. Numbers are rounded and
 * clamped into STICKER_RANGE; anything that is not a finite number is rejected.
 */
export function updateSticker(list, index, patch) {
  const cur = Array.isArray(list) ? list : [];
  if (!Number.isInteger(index) || index < 0 || index >= cur.length) return { ok: false, reason: "No sticker is selected." };
  const next = { ...cur[index] };
  for (const f of ["x", "y", "s", "r"]) {
    if (!patch || !(f in patch)) continue;
    if (typeof patch[f] !== "number" || !Number.isFinite(patch[f])) return { ok: false, reason: "That value is not a number." };
    next[f] = clampInt(patch[f], STICKER_RANGE[f]);
  }
  return { ok: true, value: cur.map((s, i) => (i === index ? next : s)) };
}

// ---- Dragging in the preview (pure) ----
// The app reads the screen matrix of the sticker layer and the pointer position, and
// these functions do the maths. Moves go through updateSticker, so the same rounding and
// STICKER_RANGE clamp apply as for the sliders.

const finite = (...v) => v.every((n) => typeof n === "number" && Number.isFinite(n));

/**
 * Pointer position (client px) -> sticker coordinates (0..1000 space, not yet rounded or clamped).
 * `m` is the layer's screen matrix ({a, d, e, f}: scale and offset, no rotation). Null if unusable.
 */
export function pointToStickerCoord(p, m) {
  if (!p || !m || !finite(p.x, p.y, m.a, m.d, m.e, m.f) || m.a === 0 || m.d === 0) return null;
  return { x: (p.x - m.e) / m.a / SCALE, y: (p.y - m.f) / m.d / SCALE };
}

/** Pointer-to-sticker-origin offset at the start of a drag, so the sticker does not jump to the finger. */
export function grabOffset(list, index, pt) {
  const cur = Array.isArray(list) ? list : [];
  if (!pt || !finite(pt.x, pt.y) || !Number.isInteger(index) || index < 0 || index >= cur.length) return null;
  return { dx: pt.x - cur[index].x, dy: pt.y - cur[index].y };
}

/** Move one sticker so the pointer keeps its grab offset. Same result shape as updateSticker. */
export function dragStickerTo(list, index, grab, pt) {
  if (!grab || !pt || !finite(grab.dx, grab.dy, pt.x, pt.y)) return { ok: false, reason: "That position is not a number." };
  return updateSticker(list, index, { x: pt.x - grab.dx, y: pt.y - grab.dy });
}

/**
 * Where to put the invisible drag handle of a sticker. `m` is the sticker group's screen
 * matrix ({a, b, e, f}); the box is centred on the sticker origin and never smaller than `minPx`.
 */
export function stickerHandleBox(m, minPx = 44) {
  if (!m || !finite(m.a, m.b, m.e, m.f)) return null;
  return { cx: m.e, cy: m.f, size: Math.max(minPx, Math.round(100 * Math.hypot(m.a, m.b))) };
}

/** Remove one sticker by index. */
export function removeSticker(list, index) {
  const cur = Array.isArray(list) ? list : [];
  if (!Number.isInteger(index) || index < 0 || index >= cur.length) return { ok: false, reason: "No sticker is selected." };
  return { ok: true, value: cur.filter((_, i) => i !== index) };
}

/**
 * Check speech-bubble text as typed. `value` is what will be used; `message`
 * says in words what was cut or removed (empty when nothing changed).
 */
export function checkSay(raw) {
  const s = typeof raw === "string" ? raw : "";
  const clean = sanitizeSay(s);
  const tooLong = Array.from(s.trim()).length > SAY_MAX;
  const message = tooLong
    ? `The speech bubble holds up to ${SAY_MAX} characters. The rest was cut.`
    : clean.value !== s.trim().replace(/\s+/g, " ") ? "Some characters are not allowed in the speech bubble and were removed." : "";
  return { value: clean.value, message };
}

/**
 * First-use drag tip. Pure state machine: `state` is `{ visible, learned }`.
 * "add" shows the tip until the user has dragged once; "dragged" hides it for good (this visit);
 * "cleared" (no stickers left) hides it. Loading a saved setup is none of these, so it never shows it.
 */
export function dragTipNext(state, event) {
  const cur = state && typeof state === "object" ? state : {};
  const learned = !!cur.learned;
  if (event === "add") return { visible: !learned, learned };
  if (event === "dragged") return { visible: false, learned: true };
  if (event === "cleared") return { visible: false, learned };
  return { visible: !!cur.visible && !learned, learned };
}
