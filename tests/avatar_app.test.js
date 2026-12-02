// Profile picture export, app side (R87): pure helpers + wiring in the static page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAvatar, previewBox, avatarFileName, AVATAR_PX } from "../app/avatar.js";
import { formatSize } from "../engine/index.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("test_avatar_preview_is_round_only_for_avatar", () => {
  assert.equal(isAvatar("avatar"), true);
  for (const f of ["square", "story", "wide", "", undefined]) { assert.equal(isAvatar(f), false); assert.equal(previewBox(f), null); }
  assert.match(previewBox("avatar").className, /\bavatar\b/);
});

test("test_avatar_png_size_matches_engine", () => {
  assert.deepEqual(formatSize("avatar"), { width: AVATAR_PX, height: AVATAR_PX });
});

test("test_avatar_filename_is_deterministic_and_safe", () => {
  const cfg = { year: 2026, mood: "wink", palette: "indigo" };
  assert.equal(avatarFileName(cfg), avatarFileName({ ...cfg }));
  assert.match(avatarFileName(cfg), /^kiroween-2026-ghost-wink-indigo-avatar\.png$/);
});

test("test_avatar_ui_wiring_and_no_external_assets", () => {
  assert.match(read("../app/index.html"), /<option value="avatar">/);
  assert.match(read("../app/main.js"), /from "\.\/avatar\.js"/);
  assert.match(read("../app/style.css"), /\.art\.avatar/);
  assert.doesNotMatch(read("../app/avatar.js"), /https?:\/\/|fonts\.googleapis/);
});
