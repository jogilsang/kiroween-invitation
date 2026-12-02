import test from "node:test";
import assert from "node:assert/strict";
import { encodeGif } from "../engine/gif.js";
import { renderSvg, normalizeConfig, pose, LOOP_SECONDS, formatSize, FORMATS } from "../engine/index.js";
import {
  detectGifProfile, simplifySvg, isBlankFrame, planFirstAttempt, nextAttempt, assertAttemptEncodable,
  gifFailureMessage, gifProgressMessage, GIF_BUDGET_BYTES, GIF_LOOP_CS, GIF_BLUR_CAP, GIF_MIN_SIDE,
  GIF_RAW_LIMIT_BYTES, GIF_RAW_LIMIT_LOW_BYTES, GIF_MAX_ATTEMPTS, GIF_FALLBACK_HINT,
} from "../engine/gif_export.js";
import { runGifExport, GifExportError } from "../app/gif_export.js";
import { parseGif } from "./gif_decoder.js";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1";
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

const DESKTOP = { simple: false, lowMemory: false };

test("test_gif_profile_detection: iOS and Safari get the careful path, Chrome does not", () => {
  assert.deepEqual(detectGifProfile({ userAgent: IPHONE }), { simple: true, lowMemory: true, reason: "iOS (WebKit)" });
  assert.equal(detectGifProfile({ userAgent: IPHONE_CHROME }).simple, true, "Chrome on iOS is WebKit too");
  // iPadOS pretends to be a Mac
  const ipad = detectGifProfile({ userAgent: MAC_SAFARI, platform: "MacIntel", maxTouchPoints: 5 });
  assert.equal(ipad.lowMemory, true);
  const mac = detectGifProfile({ userAgent: MAC_SAFARI, platform: "MacIntel", maxTouchPoints: 0 });
  assert.deepEqual([mac.simple, mac.lowMemory], [true, false]);
  assert.deepEqual(detectGifProfile({ userAgent: MAC_CHROME, platform: "MacIntel", maxTouchPoints: 0 }), { simple: false, lowMemory: false, reason: "default" });
  assert.equal(detectGifProfile({ userAgent: ANDROID_CHROME, deviceMemory: 2 }).lowMemory, true);
  assert.equal(detectGifProfile({ userAgent: ANDROID_CHROME, deviceMemory: 2 }).simple, false);
  // unknown input is careful, never a throw
  for (const bad of [undefined, null, {}, { userAgent: 5 }, "x"]) assert.equal(detectGifProfile(bad).simple, true);
  assert.equal(detectGifProfile({ userAgent: IPHONE, force: "full" }).simple, false);
  assert.equal(detectGifProfile({ userAgent: MAC_CHROME, force: "simple" }).simple, true);
});

test("test_simplify_svg_drops_turbulence_and_keeps_every_reference_valid", () => {
  for (const format of FORMATS) {
    for (const glow of ["soft", "strong"]) {
      const cfg = normalizeConfig({ nick: "Mina", glow, costume: "dracula", scene: "graveyard" }).value;
      const full = renderSvg(cfg, { format, pose: pose(1.3, cfg) });
      const lite = simplifySvg(full);
      assert.ok(full.includes("feTurbulence"), "precondition: the full render uses turbulence");
      assert.ok(!lite.includes("feTurbulence"), `${format}/${glow}: turbulence left`);
      assert.ok(!lite.includes("#grain"), "grain reference left");
      assert.ok(lite.length < full.length);
      // every url(#x) must point at an id that exists, or Safari draws nothing for that element
      const ids = new Set([...lite.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
      for (const m of lite.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.has(m[1]), `${format}/${glow}: dangling url(#${m[1]})`);
      for (const m of lite.matchAll(/stdDeviation="([\d.]+)"/g)) assert.ok(Number(m[1]) <= GIF_BLUR_CAP);
      assert.equal(lite, simplifySvg(full), "deterministic");
      assert.equal(simplifySvg(lite), lite, "idempotent");
      assert.ok(lite.startsWith("<svg") && lite.trimEnd().endsWith("</svg>"));
    }
  }
  assert.equal(simplifySvg("<svg/>"), "<svg/>", "an SVG with nothing to change is returned as is");
});

test("test_gif_blank_frame_detection", () => {
  assert.equal(isBlankFrame(new Uint8Array(4 * 100)), true);
  assert.equal(isBlankFrame(new Uint8Array(4 * 100).fill(255)), false);
  assert.equal(isBlankFrame(undefined), true);
  assert.equal(isBlankFrame(new Uint8Array(2)), true);
});

test("test_gif_attempt_plan_respects_memory_and_loop_length", () => {
  for (const format of FORMATS) {
    const { width, height } = formatSize(format);
    for (const [profile, limit] of [[DESKTOP, GIF_RAW_LIMIT_BYTES], [{ simple: true, lowMemory: true }, GIF_RAW_LIMIT_LOW_BYTES]]) {
      const a = planFirstAttempt(width, height, profile);
      assert.ok(a.width * a.height * 4 * a.frames <= limit, `${format}: raw frames ${a.width}x${a.height}x${a.frames} over ${limit}`);
      assert.equal(a.delayCs * a.frames, GIF_LOOP_CS);
      assert.equal(a.simple, profile.simple);
      assert.equal(a.n, 0);
      assert.doesNotThrow(() => assertAttemptEncodable(a));
    }
  }
  const phone = planFirstAttempt(1080, 1080, { simple: true, lowMemory: true });
  const desk = planFirstAttempt(1080, 1080, DESKTOP);
  assert.ok(phone.width < desk.width, "phones draw smaller frames");
});

test("test_gif_attempt_ladder_always_ends_and_never_grows", () => {
  for (const reason of ["oversize", "error"]) {
    let a = planFirstAttempt(1080, 1920, DESKTOP);
    let steps = 0;
    while (a) {
      steps++;
      assert.ok(steps <= GIF_MAX_ATTEMPTS, "ladder too long");
      assert.ok(Math.min(a.width, a.height) >= GIF_MIN_SIDE);
      assert.equal(a.delayCs * a.frames, GIF_LOOP_CS, "loop stays 4 s");
      assert.ok(a.maxColors >= 2 && a.maxColors <= 255);
      const n = nextAttempt(a, reason, { bytes: 4 * 1024 * 1024, profile: DESKTOP });
      if (n) {
        assert.ok(n.width <= a.width && n.height <= a.height && n.frames <= a.frames && n.maxColors <= a.maxColors);
        assert.equal(n.n, a.n + 1);
      }
      a = n;
    }
    assert.equal(steps, GIF_MAX_ATTEMPTS);
  }
  const err = nextAttempt(planFirstAttempt(1080, 1080, DESKTOP), "error", {});
  assert.equal(err.simple, true, "an error switches to light mode");
  // a tiny frame at the floor has nowhere to go
  assert.equal(nextAttempt({ n: 0, width: 64, height: 64, frames: 20, delayCs: 20, maxColors: 64, simple: true }, "oversize", {}), null);
});

test("test_gif_user_messages_always_offer_png", () => {
  for (const code of ["canvas", "frame", "blank", "timeout", "worker", "encode", "unknown", "nonsense", undefined]) {
    const m = gifFailureMessage(code);
    assert.ok(m.startsWith("Could not make the GIF."));
    assert.ok(m.includes(GIF_FALLBACK_HINT) && m.includes("Save as image"));
    assert.ok(!/undefined|\[object|Error:/.test(m), m);
  }
  assert.equal(gifProgressMessage("draw", 0, 40), "Drawing frames 0/40 (0%)");
  assert.equal(gifProgressMessage("draw", 40, 40), "Drawing frames 40/40 (70%)");
  assert.equal(gifProgressMessage("encode", 40, 40), "Encoding 40/40 (100%)");
  assert.equal(gifProgressMessage("encode", 1, 0), "Encoding 1/1 (100%)");
});

test("test_gif_max_colors_makes_a_smaller_valid_deterministic_file", () => {
  const w = 96, h = 96;
  const frames = [];
  for (let n = 0; n < 6; n++) {
    const f = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      f[i] = (x * 2 + n * 9) & 255; f[i + 1] = (y * 2) & 255; f[i + 2] = ((x + y) * 3) & 255; f[i + 3] = 255;
    }
    frames.push(f);
  }
  const base = { width: w, height: h, frames, delayCs: 10 };
  const big = encodeGif(base);
  const small = encodeGif({ ...base, maxColors: 16 });
  assert.ok(small.length < big.length, `${small.length} should be < ${big.length}`);
  assert.deepEqual(encodeGif({ ...base, maxColors: 16 }), small, "same input, same bytes");
  assert.deepEqual(parseGif(small).errors, []);
  assert.equal(parseGif(small).frames.length, 6);
  assert.deepEqual(encodeGif({ ...base, maxColors: 255 }), big, "default is unchanged");
  for (const bad of [1, 0, 256, 2.5, "8", NaN]) assert.throws(() => encodeGif({ ...base, maxColors: bad }), RangeError);
});

// ---- the export loop with broken pieces ---------------------------------------

const cfg = normalizeConfig({ nick: "Mina", mood: "sleepy" }).value;
const baseRun = (extra) => ({ cfg, format: "square", renderSvg, pose, formatSize, loopSeconds: LOOP_SECONDS, profile: DESKTOP, ...extra });

function fnv(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
// Stand-in for the browser: a fixed, svg-dependent picture (static gradient + a block that moves with the frame text).
function fakeRaster(svg, w, h) {
  const f = new Uint8ClampedArray(w * h * 4);
  const bx = fnv(svg) % Math.max(1, w - 8), by = (fnv(svg) >>> 8) % Math.max(1, h - 8);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, inBlock = x >= bx && x < bx + 8 && y >= by && y < by + 8;
    f[i] = inBlock ? 255 : (x * 255 / w) | 0; f[i + 1] = inBlock ? 255 : (y * 255 / h) | 0; f[i + 2] = inBlock ? 255 : 90; f[i + 3] = 255;
  }
  return Promise.resolve(f.buffer);
}
const fakeCtx = () => ({});
const mainThreadEncoder = (counter) => async () => ({
  kind: "main-thread",
  encode: async (p, frames, onProgress) => { if (counter) counter.encodes.push(p); return encodeGif({ ...p, frames: frames.map((b) => new Uint8Array(b)), onProgress }); },
  close() { if (counter) counter.closed++; },
});

test("test_gif_export_is_byte_identical_for_same_settings", async () => {
  const run = () => runGifExport(baseRun({ deps: { makeContext: fakeCtx, rasterFrame: fakeRaster, openEncoder: mainThreadEncoder() } }));
  const a = await run(), b = await run();
  assert.equal(a.ok, true);
  assert.deepEqual(a.bytes, b.bytes);
  assert.ok(a.bytes.length < GIF_BUDGET_BYTES);
  const g = parseGif(a.bytes);
  assert.equal(g.frames.length, 40);
  assert.equal(g.loop, 0);
  assert.deepEqual(g.errors, []);
  // another look gives another file
  const other = await runGifExport(baseRun({ cfg: normalizeConfig({ nick: "Mina", mood: "screaming" }).value, deps: { makeContext: fakeCtx, rasterFrame: fakeRaster, openEncoder: mainThreadEncoder() } }));
  assert.notDeepEqual(a.bytes, other.bytes);
});

test("test_gif_export_failure_shows_png_message_and_does_not_throw", async () => {
  const cases = {
    canvas: { makeContext: () => { throw new GifExportError("canvas", "no ctx"); } },
    frame: { rasterFrame: () => Promise.reject(new GifExportError("frame", "tainted")) },
    plainError: { rasterFrame: () => Promise.reject(new Error("boom")) },
    worker: { openEncoder: async () => { throw new GifExportError("worker", "nope"); } },
    encode: { openEncoder: async () => ({ kind: "worker", encode: async () => { throw new GifExportError("encode", "out of memory"); }, close() {} }) },
    timeout: { rasterFrame: () => Promise.reject(new GifExportError("timeout", "slow")) },
  };
  for (const [name, broken] of Object.entries(cases)) {
    const counter = { closed: 0, encodes: [] };
    const deps = { makeContext: fakeCtx, rasterFrame: fakeRaster, openEncoder: mainThreadEncoder(counter), ...broken };
    const r = await runGifExport(baseRun({ deps }));
    assert.equal(r.ok, false, name);
    assert.ok(r.message.includes("Save as image"), `${name}: ${r.message}`);
    assert.ok(!/boom|tainted|out of memory|no ctx/.test(r.message), `${name}: raw error leaked`);
    assert.equal(r.log.length, GIF_MAX_ATTEMPTS, `${name}: gave up after ${r.log.length}`);
    assert.equal(r.log.at(-1).n, GIF_MAX_ATTEMPTS - 1);
  }
});

test("test_gif_export_recovers_with_light_mode_after_blank_frames", async () => {
  const seen = [];
  const deps = {
    makeContext: fakeCtx, openEncoder: mainThreadEncoder(),
    rasterFrame: (svg, w, h) => {
      seen.push(svg.includes("feTurbulence"));
      // like Safari drawing the filtered picture as nothing; the light picture is fine
      return svg.includes("feTurbulence") ? Promise.resolve(new ArrayBuffer(w * h * 4)) : fakeRaster(svg, w, h);
    },
  };
  const r = await runGifExport(baseRun({ deps, profile: DESKTOP }));
  assert.equal(r.ok, true);
  assert.equal(r.attempt.simple, true);
  assert.equal(r.log[0].error, "blank");
  assert.equal(r.log.length, 2);
  assert.equal(seen.at(-1), false, "the retry used the light render");
});

test("test_gif_export_shrinks_when_over_budget_then_keeps_smallest", async () => {
  const sizes = [];
  const deps = {
    makeContext: fakeCtx, rasterFrame: fakeRaster,
    openEncoder: async () => ({
      kind: "main-thread", close() {},
      encode: async (p) => { sizes.push([p.width, p.maxColors]); return new Uint8Array(p.width * p.height * 400); }, // always too big
    }),
  };
  const r = await runGifExport(baseRun({ deps }));
  assert.equal(r.ok, true);
  assert.equal(r.overBudget, true, "still over: say so, do not hide it");
  assert.equal(sizes.length, GIF_MAX_ATTEMPTS);
  assert.ok(sizes[1][0] < sizes[0][0] && sizes[2][0] < sizes[1][0], "each try is smaller");
  assert.ok(sizes[2][1] < sizes[0][1], "and uses a smaller palette");
  assert.equal(r.bytes.length, Math.min(...r.log.map((l) => l.bytes)));
});

test("test_gif_export_fits_budget_after_one_shrink", async () => {
  let calls = 0;
  const deps = {
    makeContext: fakeCtx, rasterFrame: fakeRaster,
    openEncoder: async () => ({ kind: "main-thread", close() {}, encode: async (p) => new Uint8Array(++calls === 1 ? GIF_BUDGET_BYTES + 1 : 1000) }),
  };
  const r = await runGifExport(baseRun({ deps }));
  assert.equal(r.ok, true);
  assert.equal(r.overBudget, false);
  assert.equal(r.log.length, 2);
  assert.ok(r.log[1].width < r.log[0].width);
});

test("test_gif_export_closes_the_encoder_on_every_path", async () => {
  const counter = { closed: 0, encodes: [] };
  await runGifExport(baseRun({ deps: { makeContext: fakeCtx, rasterFrame: () => Promise.reject(new Error("x")), openEncoder: mainThreadEncoder(counter) } }));
  assert.equal(counter.closed, GIF_MAX_ATTEMPTS);
});
