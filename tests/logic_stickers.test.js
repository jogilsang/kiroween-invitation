// R85 — sticker data model (stickers, say) and share link v2. Tests below validate R85 (incl. the property-based ones).
import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import {
  normalizeConfig, STICKER_MAX, STICKER_KEYS, SAY_MAX,
} from "../engine/invite.js";
import {
  encodeConfig, encodeConfigChecked, decodeConfig, serializeConfig, LINK_MAX,
} from "../engine/share.js";
import { scanConfig, scanRaw } from "../engine/scan.js";

const st = (over = {}) => ({ k: "bat", x: 500, y: 400, s: 100, r: 0, ...over });
const cfg = (over = {}) => normalizeConfig({ purpose: "join", year: 2026, nick: "Mina", ...over }).value;

function b64(str) {
  return Buffer.from(str, "utf8").toString("base64url");
}

// --- constants -------------------------------------------------------------
test("sticker constants are the documented ones", () => {
  assert.equal(STICKER_MAX, 8);
  assert.equal(SAY_MAX, 24);
  assert.deepEqual(STICKER_KEYS, ["bat", "star", "candy", "spider", "moon", "skull", "heart", "leaf"]);
  assert.equal(LINK_MAX, 1800);
});

// --- data model ------------------------------------------------------------
test("test_sticker_cap_and_ranges: valid kept, each bad one dropped with a reason, extras dropped", () => {
  const good = st();
  const r = normalizeConfig({
    stickers: [
      good,
      st({ k: "dragon" }), st({ x: -1 }), st({ x: 1001 }), st({ y: 10.5 }),
      st({ s: 49 }), st({ s: 201 }), st({ r: -181 }), st({ r: 181 }),
      st({ x: "5" }), null, 7, "bat",
      st({ x: 0, y: 1000, s: 50, r: -180 }), st({ x: 1000, y: 0, s: 200, r: 180 }),
    ],
  });
  assert.equal(r.value.stickers.length, 3);
  assert.deepEqual(r.value.stickers[0], good);
  assert.ok(r.reasons.some((x) => /sticker/.test(x)));
  assert.equal(r.ok, false);
});

test("test_sticker_cap_and_ranges: more than STICKER_MAX valid are dropped, not truncated silently", () => {
  const nine = Array.from({ length: 9 }, (_, i) => st({ x: i * 10 }));
  const r = normalizeConfig({ stickers: nine });
  assert.equal(r.value.stickers.length, STICKER_MAX);
  assert.equal(r.value.stickers[7].x, 70);
  assert.ok(r.reasons.some((x) => /sticker/.test(x) && /(limit|max|extra|dropped)/i.test(x)));
});

test("test_sticker_cap_and_ranges: non-array stickers become empty; sticker objects are copied", () => {
  for (const bad of ["bat", 5, {}, null, undefined]) {
    assert.deepEqual(normalizeConfig({ stickers: bad }).value.stickers, []);
  }
  const src = st();
  const out = normalizeConfig({ stickers: [{ ...src, extra: "<script>" }] }).value.stickers[0];
  assert.deepEqual(out, src);
});

// --- say -------------------------------------------------------------------
test("test_say_is_sanitized_and_scanned: markup stripped, length clamped, code points kept", () => {
  assert.equal(normalizeConfig({ say: "Boo <b>!</b>" }).value.say, "Boo b!b");
  assert.equal(normalizeConfig({ say: "a".repeat(40) }).value.say.length, SAY_MAX);
  assert.equal(normalizeConfig({ say: "유령이다!" }).value.say, "유령이다!");
  assert.equal(normalizeConfig({ say: { a: 1 } }).value.say, "");
  assert.equal(normalizeConfig({}).value.say, "");
  assert.equal(Array.from(normalizeConfig({ say: "👻".repeat(30) }).value.say).length, 0);
});

test("test_say_is_sanitized_and_scanned: scan blocks email, phone, script in say", () => {
  for (const bad of ["me@evil.com", "010 1234 5678", "<script>x</script>", "javascript:alert", "password1"]) {
    assert.equal(scanRaw({ say: bad }).ok, false, bad);
  }
  assert.equal(scanRaw({ say: "Boo!" }).ok, true);
  assert.equal(scanConfig(cfg({ say: "01012345678" })).ok, false);
  assert.equal(scanConfig(cfg({ say: "Boo!" })).ok, true);
});

// --- link v1 / v2 ----------------------------------------------------------
test("test_default_config_has_no_stickers_and_same_link_as_before", () => {
  const c = cfg({ ghost: { parts: ["moon"] } });
  assert.deepEqual(c.stickers, []);
  assert.equal(c.say, "");
  const json = serializeConfig(c);
  assert.ok(!json.includes('"v"') && !json.includes('"st"') && !json.includes('"sy"'));
  const expected = JSON.stringify({
    p: c.purpose, y: c.year, n: c.nick, pa: c.ghost.parts, t: c.tints,
    e: [c.event.date, c.event.time, c.event.place],
    m: c.mood, c: c.palette, g: c.glow, k: c.costume, s: c.scene,
  });
  assert.equal(json, expected);
  assert.equal(encodeConfig(c), b64(expected));
});

test("test_share_v1_links_still_decode", () => {
  const v1 = JSON.stringify({
    p: "recruit", y: 2027, n: "Ana", pa: ["bats"], t: { bats: "ice" },
    e: ["Oct 31", "7 PM", "Seoul"], m: "hollow", c: "indigo", g: "soft", k: "mummy", s: "house",
  });
  const d = decodeConfig(b64(v1));
  assert.equal(d.ok, true);
  assert.equal(d.value.purpose, "recruit");
  assert.equal(d.value.nick, "Ana");
  assert.equal(d.value.costume, "mummy");
  assert.deepEqual(d.value.stickers, []);
  assert.equal(d.value.say, "");
  // a v1 link that smuggles v2 fields without v:2 does not get them
  const sneaky = JSON.stringify({ ...JSON.parse(v1), st: [[0, 1, 2, 100, 0]], sy: "hi" });
  const d2 = decodeConfig(b64(sneaky));
  assert.deepEqual(d2.value.stickers, []);
  assert.equal(d2.value.say, "");
});

test("test_share_v2_roundtrip: stickers and say survive, tuple form is compact", () => {
  const c = cfg({
    say: "Boo!",
    stickers: [st({ k: "leaf", x: 0, y: 1000, s: 50, r: -180 }), st({ k: "star", x: 321, y: 654, s: 150, r: 33 })],
  });
  assert.equal(c.stickers.length, 2);
  const json = serializeConfig(c);
  const o = JSON.parse(json);
  assert.equal(o.v, 2);
  assert.deepEqual(o.st, [[7, 0, 1000, 50, -180], [1, 321, 654, 150, 33]]);
  assert.equal(o.sy, "Boo!");
  const d = decodeConfig(encodeConfig(c));
  assert.equal(d.ok, true);
  assert.deepEqual(d.value, c);
});

test("test_share_v2_roundtrip: say only, and stickers only", () => {
  const a = cfg({ say: "Hi" });
  assert.deepEqual(decodeConfig(encodeConfig(a)).value, a);
  const b = cfg({ stickers: [st()] });
  assert.deepEqual(decodeConfig(encodeConfig(b)).value, b);
});

// --- link cap --------------------------------------------------------------
test("test_link_over_cap_is_rejected", () => {
  const small = encodeConfigChecked(cfg({ stickers: [st()], say: "Hi" }));
  assert.equal(small.ok, true);
  assert.equal(small.value, encodeConfig(cfg({ stickers: [st()], say: "Hi" })));
  assert.ok(small.value.length <= LINK_MAX);

  // a hand-built config (not normalized) that is far over the cap
  const huge = { ...cfg({ stickers: Array.from({ length: 8 }, () => st()) }), nick: "x".repeat(3000) };
  const r = encodeConfigChecked(huge);
  assert.equal(r.ok, false);
  assert.match(r.reason, /long|cap|limit|max/i);
  assert.equal(r.value, undefined);
  assert.equal(encodeConfigChecked(null).ok, false);
});

test("test_link_over_cap_is_rejected: decode refuses an over-long param without throwing", () => {
  const d = decodeConfig("A".repeat(LINK_MAX + 1));
  assert.equal(d.ok, false);
  assert.deepEqual(d.value, normalizeConfig({}).value);
});

// --- forged v2 -------------------------------------------------------------
test("test_forged_v2_never_throws: handpicked forgeries fall back safely", () => {
  const base = { p: "join", y: 2026, n: "A", pa: [], t: {}, e: ["", "", ""], m: "joy", c: "magenta", g: "soft", k: "none", s: "sky" };
  const forged = [
    { st: "bat" }, { st: {} }, { st: [1, 2, 3] }, { st: [[0, 1, 2, 3]] }, { st: [[0, 1, 2, 3, 4, 5]] },
    { st: [[99, 1, 2, 100, 0]] }, { st: [[-1, 1, 2, 100, 0]] }, { st: [[0, 5000, 2, 100, 0]] },
    { st: [[0, 1.5, 2, 100, 0]] }, { st: [["0", 1, 2, 100, 0]] }, { st: [[null, null, null, null, null]] },
    { st: Array.from({ length: 500 }, () => [0, 1, 2, 100, 0]) },
    { sy: 5 }, { sy: { a: 1 } }, { sy: "<script>alert(1)</script>" }, { sy: "x".repeat(500) },
    { v: 3 }, { v: "2" }, { v: null }, { v: -1 },
  ];
  for (const f of forged) {
    const d = decodeConfig(b64(JSON.stringify({ ...base, v: 2, ...f })));
    assert.equal(typeof d.ok, "boolean");
    assert.ok(d.value.stickers.length <= STICKER_MAX);
    assert.ok(Array.from(d.value.say).length <= SAY_MAX);
    for (const s of d.value.stickers) {
      assert.ok(STICKER_KEYS.includes(s.k));
      for (const [key, lo, hi] of [["x", 0, 1000], ["y", 0, 1000], ["s", 50, 200], ["r", -180, 180]]) {
        assert.ok(Number.isInteger(s[key]) && s[key] >= lo && s[key] <= hi);
      }
    }
    assert.ok(!/[<>]/.test(d.value.say));
  }
});

test("test_forged_v2_never_throws: property over arbitrary JSON", () => {
  fc.assert(
    fc.property(fc.jsonValue(), fc.jsonValue(), fc.jsonValue(), (v, st_, sy) => {
      const d = decodeConfig(b64(JSON.stringify({ p: "join", y: 2026, n: "A", v, st: st_, sy })));
      assert.equal(typeof d.ok, "boolean");
      assert.ok(d.value.stickers.length <= STICKER_MAX);
      assert.ok(Array.from(d.value.say).length <= SAY_MAX);
    }),
    { numRuns: 300 },
  );
  fc.assert(
    fc.property(fc.string({ maxLength: 300 }), (s) => {
      const d = decodeConfig(s);
      assert.equal(typeof d.ok, "boolean");
    }),
    { numRuns: 200 },
  );
  fc.assert(
    fc.property(
      fc.array(fc.tuple(fc.anything(), fc.anything(), fc.anything(), fc.anything(), fc.anything()), { maxLength: 12 }),
      (tuples) => {
        const d = decodeConfig(b64(JSON.stringify({ v: 2, st: tuples })));
        assert.ok(d.value.stickers.length <= STICKER_MAX);
      },
    ),
    { numRuns: 200 },
  );
});

test("test_forged_v2_never_throws: any valid stickers round-trip exactly", () => {
  const sticker = fc.record({
    k: fc.constantFrom(...STICKER_KEYS),
    x: fc.integer({ min: 0, max: 1000 }), y: fc.integer({ min: 0, max: 1000 }),
    s: fc.integer({ min: 50, max: 200 }), r: fc.integer({ min: -180, max: 180 }),
  });
  fc.assert(
    fc.property(fc.array(sticker, { maxLength: STICKER_MAX }), (list) => {
      const c = cfg({ stickers: list });
      const enc = encodeConfigChecked(c);
      assert.equal(enc.ok, true);
      assert.deepEqual(decodeConfig(enc.value).value, c);
    }),
    { numRuns: 200 },
  );
});
