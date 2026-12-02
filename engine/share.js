// engine/share.js — config <-> URL param. Pure, cross-environment.
// No server storage. Corrupt/forged params fall back to a safe default (R17).

import { normalizeConfig, STICKER_KEYS, STICKER_MAX, SAY_MAX } from "./invite.js";

// Longest encoded link we will hand out or accept (R85).
export const LINK_MAX = 1800;

// --- base64url over UTF-8, works in Node and browsers without btoa/atob ---
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function utf8Bytes(str) {
  // encodeURIComponent gives %XX for non-ASCII; turn that into raw bytes.
  const esc = encodeURIComponent(str);
  const bytes = [];
  for (let i = 0; i < esc.length; i++) {
    if (esc[i] === "%") {
      bytes.push(parseInt(esc.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(esc.charCodeAt(i));
    }
  }
  return bytes;
}

function bytesToUtf8(bytes) {
  let esc = "";
  for (const b of bytes) esc += "%" + b.toString(16).padStart(2, "0");
  return decodeURIComponent(esc);
}

function b64urlEncode(str) {
  const bytes = utf8Bytes(str);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;
    out += B64[b0 >> 2];
    out += B64[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += b1 === undefined ? "" : B64[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    out += b2 === undefined ? "" : B64[b2 & 63];
  }
  return out;
}

function b64urlDecode(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9\-_]*$/.test(s)) {
    throw new Error("invalid base64url");
  }
  const bytes = [];
  for (let i = 0; i < s.length; i += 4) {
    const c0 = B64.indexOf(s[i]);
    const c1 = B64.indexOf(s[i + 1]);
    const c2 = i + 2 < s.length ? B64.indexOf(s[i + 2]) : -1;
    const c3 = i + 3 < s.length ? B64.indexOf(s[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) throw new Error("invalid base64url");
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2));
    if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
  }
  return bytesToUtf8(bytes);
}

/**
 * Serialize a normalized config to a compact JSON string.
 * @param {object} config
 * @returns {string}
 */
export function serializeConfig(config) {
  const o = {
    p: config.purpose,
    y: config.year,
    n: config.nick,
    pa: config.ghost.parts,
    t: config.tints,
    e: [config.event.date, config.event.time, config.event.place],
    m: config.mood,
    c: config.palette,
    g: config.glow,
    k: config.costume,
    s: config.scene,
  };
  // v2 fields (R85): omitted when empty, so a config without stickers or say
  // gives the same bytes as a v1 link did.
  const list = Array.isArray(config.stickers) ? config.stickers : [];
  const say = typeof config.say === "string" ? config.say : "";
  if (list.length || say) {
    o.v = 2;
    if (list.length) o.st = list.map((x) => [STICKER_KEYS.indexOf(x.k), x.x, x.y, x.s, x.r]);
    if (say) o.sy = say;
  }
  return JSON.stringify(o);
}

/**
 * Parse a serialized string back into a RAW config shape (pre-normalize).
 * @param {string} json
 * @returns {object}
 */
function deserializeRaw(json) {
  const o = JSON.parse(json);
  // R17: a forged event field of the wrong shape is reported, not silently emptied.
  if (Array.isArray(o && o.e)) {
    for (const v of o.e.slice(0, 3)) {
      if (v !== undefined && v !== null && typeof v !== "string") throw new Error("invalid event field");
    }
  }
  const raw = {
    purpose: o.p,
    year: o.y,
    nick: o.n,
    ghost: { parts: o.pa },
    tints: o.t,
    event: Array.isArray(o.e) ? { date: o.e[0], time: o.e[1], place: o.e[2] } : {},
    mood: o.m,
    palette: o.c,
    glow: o.g,
    costume: o.k,
    scene: o.s,
  };
  // v1 has no "v"; v2 adds stickers and say. Anything else is not ours.
  if (o.v !== undefined && o.v !== 1 && o.v !== 2) throw new Error("unsupported link version");
  if (o.v === 2) {
    if (o.st !== undefined) {
      if (!Array.isArray(o.st)) throw new Error("invalid stickers");
      // Over-long lists are cut before work is done; normalize drops the rest.
      raw.stickers = o.st.slice(0, STICKER_MAX + 1).map((t) => {
        if (!Array.isArray(t) || t.length !== 5) return null;
        return { k: STICKER_KEYS[t[0]], x: t[1], y: t[2], s: t[3], r: t[4] };
      });
    }
    if (o.sy !== undefined) {
      if (typeof o.sy !== "string") throw new Error("invalid say");
      raw.say = o.sy.slice(0, SAY_MAX * 4);
    }
  }
  return raw;
}

/**
 * Encode a normalized config into a URL-safe param value.
 * @param {object} config
 * @returns {string}
 */
export function encodeConfig(config) {
  return b64urlEncode(serializeConfig(config));
}

/**
 * Like encodeConfig, but refuses a link longer than LINK_MAX instead of
 * returning it. Nothing is trimmed to make it fit.
 * @param {object} config
 * @returns {{ ok: true, value: string } | { ok: false, reason: string }}
 */
export function encodeConfigChecked(config) {
  try {
    const value = encodeConfig(config);
    if (value.length > LINK_MAX) return { ok: false, reason: `link too long (${value.length} > ${LINK_MAX})` };
    return { ok: true, value };
  } catch (e) {
    return { ok: false, reason: "config could not be encoded" };
  }
}

/**
 * Decode a URL param into a NORMALIZED config. Any failure (bad base64, bad
 * JSON, forged fields) yields a safe default config and never throws.
 * @param {string} param
 * @returns {{ ok: boolean, value: object, reason: string|null }}
 */
export function decodeConfig(param) {
  try {
    if (typeof param === "string" && param.length > LINK_MAX) throw new Error("link too long");
    const json = b64urlDecode(param);
    const raw = deserializeRaw(json);
    const norm = normalizeConfig(raw); // clamps/sanitizes/falls back
    return { ok: true, value: norm.value, reason: null };
  } catch (e) {
    return { ok: false, value: normalizeConfig({}).value, reason: String(e && e.message || e) };
  }
}
