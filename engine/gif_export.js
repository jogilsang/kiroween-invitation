// Pure planning helpers for the GIF export (R80, R86-R88). No DOM, no clock, no randomness.
// The browser side (app/gif_export.js) draws and encodes; this file decides:
//   - which device profile to assume (phone Safari fails first),
//   - how to simplify the SVG so Safari can rasterize it (no turbulence, capped blur),
//   - which size / frame count / palette to try, and what to try next on failure.

import { MAX_FRAMES, MAX_PIXELS, MAX_TOTAL_PIXELS, planGifSize } from "./gif.js";

export const GIF_BUDGET_BYTES = 2.5 * 1024 * 1024; // R80
export const GIF_MAX_SIDE = 720; // long side; plenty for chat apps
export const GIF_LOOP_CS = 400; // one loop = 4 s = 400 centiseconds
export const GIF_FRAME_STEPS = [40, 25, 20]; // all divide GIF_LOOP_CS, so the loop length never changes
export const GIF_MAX_ATTEMPTS = 3;
export const GIF_MIN_SIDE = 64;
export const GIF_RAW_LIMIT_BYTES = 128 * 1024 * 1024; // RGBA frames held at once, desktop
export const GIF_RAW_LIMIT_LOW_BYTES = 48 * 1024 * 1024; // phones and low-memory devices
export const GIF_BLUR_CAP = 12; // simple mode: largest feGaussianBlur stdDeviation

const MIB = 1024 * 1024;

/**
 * Guess how careful the export has to be. Every browser on iOS is WebKit, so
 * all of them count as Safari. Unknown input gives the careful profile.
 * @param {{userAgent?:string,platform?:string,maxTouchPoints?:number,deviceMemory?:number,force?:string}} [env]
 * @returns {{simple:boolean,lowMemory:boolean,reason:string}}
 */
export function detectGifProfile(env = {}) {
  const e = env && typeof env === "object" ? env : {};
  if (e.force === "simple") return { simple: true, lowMemory: true, reason: "forced" };
  if (e.force === "full") return { simple: false, lowMemory: false, reason: "forced" };
  const ua = typeof e.userAgent === "string" ? e.userAgent : "";
  if (!ua) return { simple: true, lowMemory: true, reason: "unknown browser" };
  const ios = /iPhone|iPad|iPod/.test(ua) || (e.platform === "MacIntel" && (e.maxTouchPoints || 0) > 1);
  const safari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Android/.test(ua);
  const lowMem = typeof e.deviceMemory === "number" && e.deviceMemory <= 2;
  if (ios) return { simple: true, lowMemory: true, reason: "iOS (WebKit)" };
  if (safari) return { simple: true, lowMemory: lowMem, reason: "Safari" };
  return { simple: false, lowMemory: lowMem, reason: lowMem ? "low-memory device" : "default" };
}

// ---- simple render mode --------------------------------------------------

const numbers = (s) => (s.match(/-?\d*\.?\d+/g) || []).map(Number);
const f3 = (n) => String(Math.round(n * 1000) / 1000);

/**
 * Replace the filters that Safari draws slowly or wrongly with cheap look-alikes:
 *  - feTurbulence fog becomes a soft gradient of the same color,
 *  - film grain (noise that a 256-color GIF would only turn into speckle) is dropped,
 *  - feGaussianBlur glows keep their shape but with a smaller radius.
 * Input is the SVG string from renderSvg; output is the same picture, simpler.
 * @param {string} svg @returns {string}
 */
export function simplifySvg(svg) {
  let out = String(svg);
  // film grain: drop the rect and the filter
  out = out.replace(/<rect\b[^>]*\bfilter="url\(#(?:av-)?grain\)"[^>]*\/>/g, "");
  out = out.replace(/<filter id="(?:av-)?grain"[^>]*>[\s\S]*?<\/filter>/g, "");
  // fog: read the mist color and strength out of the filter, then use a gradient
  for (const id of ["fog", "bk-fog", "av-fog"]) {
    const block = out.match(new RegExp(`<filter id="${id}"[^>]*>([\\s\\S]*?)</filter>`));
    if (!block) continue;
    const m = block[1].match(/<feColorMatrix[^>]*\bvalues="([^"]*)"/);
    const v = m ? numbers(m[1]) : [];
    const [r, g, b, a] = v.length === 20 ? [v[4], v[9], v[14], v[18]] : [0.6, 0.6, 0.7, 0.3];
    const color = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
    const gradId = `gifMist-${id}`;
    const top = id === "bk-fog" ? a * 0.4 : 0;
    const grad = `<linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity="${f3(top)}"/><stop offset="100%" stop-color="${color}" stop-opacity="${f3(a * 0.5)}"/></linearGradient>`;
    out = out.replace(block[0], grad);
    out = out.replace(new RegExp(`(<rect\\b[^>]*?)\\bfilter="url\\(#${id}\\)"([^>]*\\/>)`, "g"), `$1fill="url(#${gradId})"$2`);
  }
  // glows: cap the blur radius
  out = out.replace(/stdDeviation="(\d*\.?\d+)"/g, (all, n) => `stdDeviation="${Math.min(Number(n), GIF_BLUR_CAP)}"`);
  return out;
}

/** True when a captured frame has no visible pixel (a failed SVG draw). Samples the frame, so it is cheap. */
export function isBlankFrame(rgba) {
  if (!rgba || typeof rgba.length !== "number" || rgba.length < 4) return true;
  const n = rgba.length >> 2;
  const step = Math.max(1, Math.floor(n / 2048));
  for (let i = 0; i < n; i += step) if (rgba[i * 4 + 3] !== 0) return false;
  return true;
}

// ---- attempt planning ----------------------------------------------------

/**
 * @typedef {{n:number,width:number,height:number,frames:number,delayCs:number,maxColors:number,simple:boolean}} GifAttempt
 * n = 0 for the first try. maxColors is the palette size (fewer = smaller file).
 */

function rawLimit(profile) { return profile && profile.lowMemory ? GIF_RAW_LIMIT_LOW_BYTES : GIF_RAW_LIMIT_BYTES; }

function fitMemory(width, height, frames, limit) {
  let w = width, h = height;
  while (w * h * 4 * frames > limit && Math.min(w, h) > GIF_MIN_SIDE) {
    w = Math.max(GIF_MIN_SIDE, Math.floor(w * 0.9));
    h = Math.max(GIF_MIN_SIDE, Math.floor(h * 0.9));
  }
  return { w, h };
}

/** The first thing to try for a format of sourceWidth x sourceHeight. @returns {GifAttempt} */
export function planFirstAttempt(sourceWidth, sourceHeight, profile) {
  const frames = GIF_FRAME_STEPS[0];
  const k = Math.min(1, GIF_MAX_SIDE / Math.max(sourceWidth, sourceHeight));
  const size = planGifSize(Math.round(sourceWidth * k), Math.round(sourceHeight * k), frames, GIF_BUDGET_BYTES);
  const { w, h } = fitMemory(size.width, size.height, frames, rawLimit(profile));
  return { n: 0, width: w, height: h, frames, delayCs: GIF_LOOP_CS / frames, maxColors: 255, simple: !!(profile && profile.simple) };
}

/**
 * What to try after `prev` did not work. `reason` is "oversize" (the file was
 * over budget; pass `bytes`) or "error" (drawing or encoding failed: go simple
 * and smaller). Returns null when there is nothing left to try.
 * @param {GifAttempt} prev
 * @param {"oversize"|"error"} reason
 * @param {{bytes?:number,profile?:object}} [info]
 * @returns {GifAttempt|null}
 */
export function nextAttempt(prev, reason, info = {}) {
  const n = prev.n + 1;
  if (n >= GIF_MAX_ATTEMPTS) return null;
  let scale;
  if (reason === "oversize" && typeof info.bytes === "number" && info.bytes > 0) {
    // bytes grow about with pixel count, so aim a little under the budget
    scale = Math.min(0.85, Math.max(0.5, Math.sqrt(GIF_BUDGET_BYTES / info.bytes) * 0.9));
  } else {
    scale = reason === "error" ? 0.75 : 0.8;
  }
  const frames = n === 1 && reason === "oversize" ? prev.frames : GIF_FRAME_STEPS[Math.min(n, GIF_FRAME_STEPS.length - 1)];
  const maxColors = n === 1 ? 128 : 64;
  let w = Math.max(GIF_MIN_SIDE, Math.floor(prev.width * scale));
  let h = Math.max(GIF_MIN_SIDE, Math.floor(prev.height * scale));
  const fit = fitMemory(w, h, frames, rawLimit(info.profile));
  w = fit.w; h = fit.h;
  if (w >= prev.width && h >= prev.height && frames >= prev.frames && maxColors >= prev.maxColors) return null;
  return { n, width: w, height: h, frames, delayCs: GIF_LOOP_CS / frames, maxColors, simple: reason === "error" || n >= 2 ? true : prev.simple };
}

/** Throws RangeError if an attempt could not be passed to the encoder as it is. */
export function assertAttemptEncodable(a) {
  if (a.frames > MAX_FRAMES || a.width * a.height > MAX_PIXELS || a.width * a.height * a.frames > MAX_TOTAL_PIXELS) {
    throw new RangeError("attempt is larger than the encoder allows");
  }
}

// ---- user-facing text (what the person sees; never a raw exception) -------

export const GIF_FALLBACK_HINT = 'Use "Save as image" to get a PNG instead.';

const MESSAGES = {
  canvas: "This browser would not give us a drawing surface for the GIF.",
  frame: "This browser could not draw one of the GIF frames.",
  blank: "This browser drew empty GIF frames.",
  timeout: "Drawing a GIF frame took too long.",
  worker: "The background GIF helper could not start.",
  encode: "The GIF could not be encoded here (the device may be short on memory).",
  unknown: "Something went wrong while making the GIF.",
};

/** @param {string} code one of canvas|frame|blank|timeout|worker|encode|unknown @returns {string} */
export function gifFailureMessage(code) {
  const why = Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : MESSAGES.unknown;
  return `Could not make the GIF. ${why} ${GIF_FALLBACK_HINT}`;
}

/** Text shown after a successful save. */
export function gifSavedMessage({ width, height, bytes, overBudget, simple }) {
  const mb = (bytes / MIB).toFixed(1);
  let msg = `Saved GIF (${width}x${height}, ${mb} MB).`;
  if (simple) msg += " Made in light mode, so the glow and fog look a little plainer.";
  if (overBudget) msg += ` It is larger than 2.5 MB; some apps may refuse it. ${GIF_FALLBACK_HINT}`;
  return msg;
}

/** The percentage inside a progress line, or null when the text has none (a result or an error). */
export function gifProgressPercent(msg) {
  const m = /^(?:Drawing frames|Encoding) \d+\/\d+ \((\d{1,3})%\)$/.exec(String(msg));
  return m ? Math.min(100, Number(m[1])) : null;
}

/** Progress line with a percentage. phase: "draw" counts for 70%, "encode" for 30%. */
export function gifProgressMessage(phase, done, total) {
  const t = Math.max(1, total);
  const frac = Math.min(1, Math.max(0, done / t));
  const pct = Math.round(phase === "draw" ? frac * 70 : 70 + frac * 30);
  return `${phase === "draw" ? "Drawing frames" : "Encoding"} ${Math.min(done, t)}/${t} (${pct}%)`;
}
