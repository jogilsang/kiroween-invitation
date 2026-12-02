// Sticker art, speech bubble, editing helpers and link round trip (R85).
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeConfig, renderSvg, encodeConfig, encodeConfigChecked, decodeConfig,
  STICKER_KEYS, STICKER_MAX, SAY_MAX, STICKER_RANGE, LINK_MAX,
  stickerArt, stickerIconSvg, renderStickerLayer,
  addSticker, updateSticker, removeSticker, checkSay,
  applyPreset, remixConfig,
} from "../engine/index.js";

const base = (extra = {}) => normalizeConfig({ purpose: "join", year: 2026, nick: "boo", ...extra }).value;
const st = (k, x = 500, y = 500, s = 100, r = 0) => ({ k, x, y, s, r });

test("test_all_eight_stickers_are_drawn: every key has art, no outside images or ids", () => {
  assert.ok(STICKER_KEYS.length >= 8);
  for (const k of STICKER_KEYS) {
    const art = stickerArt(k);
    assert.ok(art.length > 40, `${k} has art`);
    assert.doesNotMatch(art, /<image|href=|\sid=|url\(|<script|on\w+=/i, `${k} is plain vector shapes`);
    assert.match(stickerIconSvg(k), /^<svg [^>]*viewBox/);
  }
  assert.equal(stickerArt("nope"), "");
  assert.equal(stickerArt("__proto__"), "");
});

test("test_sticker_render_is_deterministic: same config gives the same bytes", () => {
  const cfg = base({ stickers: STICKER_KEYS.map((k, i) => st(k, 100 + i * 100, 300 + i * 40, 60 + i * 10, i * 20 - 60)), say: "Boo!" });
  assert.equal(renderSvg(cfg), renderSvg(structuredClone(cfg)));
  assert.equal(renderStickerLayer(cfg), renderStickerLayer(structuredClone(cfg)));
  const svg = renderSvg(cfg);
  for (const k of STICKER_KEYS) assert.ok(svg.includes(`data-sticker="${k}"`), k);
  assert.ok(svg.includes('data-part="say"') && svg.includes(">Boo!<"));
});

test("test_no_stickers_leaves_the_render_unchanged: empty layer adds no bytes", () => {
  assert.equal(renderStickerLayer(base()), "");
  assert.doesNotMatch(renderSvg(base()), /data-layer="stickers"/);
});

test("test_stickers_do_not_reshape_the_ghost: the rest of the art is identical", () => {
  const plain = renderSvg(base());
  const withS = renderSvg(base({ stickers: [st("bat")], say: "hi" }));
  const layer = renderStickerLayer(base({ stickers: [st("bat")], say: "hi" }));
  assert.equal(withS.replace(layer, ""), plain);
});

test("test_say_text_is_escaped_in_svg: markup never reaches the bubble", () => {
  const cfg = base({ say: '<b onclick="x">&"' });
  const svg = renderSvg(cfg);
  assert.doesNotMatch(svg, /<b[ >]/);
  assert.doesNotMatch(svg, /<[^>]*onclick=/, "no attribute was injected");
});

test("test_sticker_layer_ignores_hostile_input: no throw, no extra work", () => {
  for (const bad of [null, undefined, 5, "x", { stickers: "no" }, { stickers: [{}], say: 3 }]) {
    assert.doesNotThrow(() => renderStickerLayer(bad));
  }
  const many = { stickers: Array.from({ length: 50 }, () => st("bat")) };
  assert.equal((renderStickerLayer(many).match(/data-sticker=/g) || []).length, STICKER_MAX);
});

test("test_sticker_link_round_trip: edit, encode, decode restores the same config", () => {
  let list = [];
  for (const k of STICKER_KEYS) {
    const r = addSticker(list, k);
    assert.ok(r.ok, k);
    list = r.value;
  }
  list = updateSticker(list, 2, { x: 333, y: 777, s: 150, r: -45 }).value;
  const cfg = base({ stickers: list, say: "Boo! 👻" });
  const enc = encodeConfigChecked(cfg);
  assert.ok(enc.ok);
  assert.ok(enc.value.length <= LINK_MAX);
  const dec = decodeConfig(enc.value);
  assert.ok(dec.ok, dec.reasons && dec.reasons.join());
  assert.deepEqual(dec.value, cfg);
  assert.equal(renderSvg(dec.value), renderSvg(cfg), "the picture is identical after the trip");
});

test("test_sticker_limit_is_rejected_with_a_message: the 9th sticker is refused", () => {
  let list = [];
  for (let i = 0; i < STICKER_MAX; i++) list = addSticker(list, "bat").value;
  const r = addSticker(list, "star");
  assert.equal(r.ok, false);
  assert.match(r.reason, new RegExp(`up to ${STICKER_MAX}`));
  assert.equal(list.length, STICKER_MAX, "the list was not changed");
  assert.equal(addSticker([], "dragon").ok, false);
});

test("test_update_sticker_clamps_and_rejects: values stay inside the ranges", () => {
  const list = [st("bat")];
  const big = updateSticker(list, 0, { x: 99999, y: -5, s: 9999, r: 1000 }).value[0];
  assert.deepEqual(big, { k: "bat", x: STICKER_RANGE.x[1], y: STICKER_RANGE.y[0], s: STICKER_RANGE.s[1], r: STICKER_RANGE.r[1] });
  assert.equal(updateSticker(list, 0, { x: 12.6 }).value[0].x, 13);
  for (const v of [NaN, Infinity, "5", null, {}]) assert.equal(updateSticker(list, 0, { x: v }).ok, false);
  assert.equal(updateSticker(list, 3, { x: 1 }).ok, false);
  assert.equal(removeSticker(list, 0).value.length, 0);
  assert.equal(removeSticker(list, 1).ok, false);
});

test("test_say_length_limit_is_reported: long text is cut and the user is told", () => {
  const long = "a".repeat(SAY_MAX + 10);
  const r = checkSay(long);
  assert.equal(Array.from(r.value).length, SAY_MAX);
  assert.match(r.message, /holds up to 24/);
  assert.equal(checkSay("Boo!").message, "");
  assert.equal(checkSay("  Boo!  ").message, "");
  assert.match(checkSay("a<b>c").message, /removed/);
  assert.equal(checkSay(undefined).value, "");
});

test("test_over_long_link_is_refused_not_truncated", () => {
  const cfg = { ...base(), nick: "x" };
  const long = { ...cfg, event: { date: "d".repeat(16), time: "t".repeat(12), place: "p".repeat(32) } };
  assert.ok(encodeConfigChecked(long).ok, "normal max-size text still fits");
  const huge = { ...long, stickers: Array.from({ length: 3000 }, () => st("bat")) };
  const r = encodeConfigChecked(huge);
  assert.equal(r.ok, false);
  assert.match(r.reason, /too long/);
});

test("test_broken_sticker_links_never_crash: truncated and mistyped data fall back safely", () => {
  const good = encodeConfig(base({ stickers: [st("bat"), st("moon", 10, 20, 70, 30)], say: "Boo!" }));
  // every truncation of a good link
  for (let n = 0; n < good.length; n++) assert.doesNotThrow(() => decodeConfig(good.slice(0, n)), `cut at ${n}`);
  const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
  const bad = [
    { v: 2, st: "bat" }, { v: 2, st: [1] }, { v: 2, st: [[0, "a", 1, 1, 1]] }, { v: 2, st: [[99, 1, 1, 100, 0]] },
    { v: 2, st: [[0, 1e9, 1, 100, 0]] }, { v: 2, st: [null, 5, "x", {}] }, { v: 2, st: [["__proto__", 1, 1, 100, 0]] },
    { v: 2, st: [[0, 1.5, 1, 100, 0]] }, { v: 2, sy: 7 }, { v: 2, sy: { a: 1 } }, { v: 3 }, { v: "2" }, { v: 2, st: {} },
    { v: 2, st: Array.from({ length: 500 }, () => [0, 1, 1, 100, 0]) },
  ].map(b64).concat([b64("null"), b64("[]"), b64('"x"'), b64("{"), "!!!", "", "AAAA"]);
  for (const p of bad) {
    let dec;
    assert.doesNotThrow(() => { dec = decodeConfig(p); }, p);
    assert.ok(dec && dec.value && Array.isArray(dec.value.stickers), "always returns a usable config");
    assert.ok(dec.value.stickers.length <= STICKER_MAX);
    assert.doesNotThrow(() => renderSvg(dec.value));
  }
  assert.equal(decodeConfig("A".repeat(LINK_MAX + 1)).ok, false);
});

test("test_presets_and_remix_keep_stickers: only the look changes", () => {
  const cfg = base({ stickers: [st("star")], say: "Boo!" });
  const p = applyPreset(cfg, "vampire-ball");
  const kept = (c) => assert.deepEqual([c.stickers, c.say], [cfg.stickers, "Boo!"]);
  assert.notEqual(p.palette + p.scene, cfg.palette + cfg.scene, "the look did change");
  kept(p);
  kept(remixConfig(cfg, 7));
});
