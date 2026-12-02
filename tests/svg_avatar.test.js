// Profile picture export (R86, R87).
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeConfig, renderSvg, formatSize, MOODS, COSTUMES } from "../engine/index.js";
import { pose } from "../engine/pose.js";

const build = (over = {}) => normalizeConfig({ purpose: "join", year: 2026, nick: "Mina", palette: "magenta", glow: "strong", ...over }).value;
const av = (c, o = {}) => renderSvg(c, { format: "avatar", ...o });

test("test_avatar_is_circle_clipped_and_textless (R86)", () => {
  const s = av(build({ costume: "mummy", ghost: { parts: ["hat", "cat"] } }));
  assert.ok(s.includes("<clipPath id=\"avatarClip\"") && s.includes("clip-path=\"url(#avatarClip)\""));
  assert.ok(!/<text[\s>]/.test(s));
  assert.ok(!s.includes("url(#av-pumpkinFill)") && !s.includes("url(#av-pumpkinGlow)"));
  assert.ok(s.includes('id="av-ghostBody"'));
  const ids = [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((i) => i === "avatarClip" || i.startsWith("av-")));
});

test("test_avatar_is_deterministic (R87)", () => {
  const c = build({ mood: "joy" });
  assert.equal(av(c), av(JSON.parse(JSON.stringify(c))));
  const p = pose(1.7, c);
  assert.equal(av(c, { pose: p }), av(c, { pose: p }));
  assert.ok(!av(c).includes("data-pose"));
  assert.ok(av(c, { pose: p }).includes("data-pose"));
});

test("test_avatar_formatsize_is_square (R86)", () => {
  assert.deepEqual(formatSize("avatar"), { width: 1024, height: 1024 });
  assert.ok(av(build()).includes('width="1024" height="1024" viewBox="0 0 1024 1024"'));
});

test("test_unknown_format_falls_back_to_square (R86)", () => {
  for (const bad of ["avatars", "", null, "__proto__"]) assert.equal(renderSvg(build(), { format: bad }), renderSvg(build()));
});

test("test_avatar_moods_costumes_wellformed (R87)", () => {
  for (const mood of MOODS) for (const costume of COSTUMES) {
    const s = av(build({ mood, costume }));
    assert.ok(!/NaN|undefined|\$\{/.test(s));
    assert.equal((s.match(/<g[\s>]/g) || []).length, (s.match(/<\/g>/g) || []).length);
    assert.equal((s.match(/<svg[\s>]/g) || []).length, 2);
  }
});
