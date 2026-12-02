// Round 4 UI work (R88 and up). Pure logic is tested directly; markup and CSS are checked as text
// (they prove the rule exists, not how it looks; the look was checked in a real browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeConfig, icsReason } from "../engine/index.js";

const css = readFileSync(new URL("../app/style.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");

const cfg = (event) => normalizeConfig({ purpose: "join", year: 2026, nick: "Mina", event }).value;

// R88
test("test_ics_reason_missing_date: no date -> the note tells the user to add one", () => {
  assert.match(icsReason(cfg({})), /Add a date/);
  assert.match(icsReason(cfg({ date: "", time: "7 PM", place: "" })), /Add a date/);
});

test("test_ics_reason_unreadable_date: a date that cannot be read -> the note shows the accepted shapes", () => {
  const r = icsReason(cfg({ date: "soon", time: "", place: "" }));
  assert.match(r, /Oct 31/);
  assert.doesNotMatch(r, /Add a date/);
});

test("test_ics_reason_empty_when_ready: a readable date -> no reason", () => {
  assert.equal(icsReason(cfg({ date: "Oct 31", time: "7:00 PM", place: "" })), "");
});

test("test_disabled_buttons_look_off: :disabled has its own style and the calendar note is wired to the button", () => {
  assert.match(css, /\.actions button:disabled, \.actions button\[aria-disabled="true"\]\s*\{[^}]*dashed/);
  assert.match(html, /id="saveIcs"[^>]*aria-describedby="icsNote"/);
  // R88: aria-disabled (not the native attribute) so the button can take keyboard focus and read its reason; the handler blocks the press
  assert.match(html, /id="saveIcs"[^>]*aria-disabled="true"/);
  assert.doesNotMatch(html.match(/<button[^>]*id="saveIcs"[^>]*>/)[0], /\sdisabled[\s>]/);
  assert.match(main, /btn\.setAttribute\("aria-disabled", String\(reason !== ""\)\)/);
  assert.doesNotMatch(main, /btn\.disabled = reason/);
  assert.match(main, /function saveIcs\(\) \{\s*if \(\$\("saveIcs"\)\.getAttribute\("aria-disabled"\) === "true"\) return;/);
  assert.match(main, /icsReason\(cfg\)/);
  assert.match(html, /id="saveIcs"[^>]*>[^<]*<\/button>\s*<p class="ics-note" id="icsNote"/); // the reason sits right under the button
});

// R89
import { gifProgressPercent, gifProgressMessage } from "../engine/gif_export.js";

test("test_gif_progress_percent: reads the percentage the engine wrote; results and errors give null", () => {
  assert.equal(gifProgressPercent(gifProgressMessage("draw", 12, 40)), 21);
  assert.equal(gifProgressPercent(gifProgressMessage("encode", 40, 40)), 100);
  assert.equal(gifProgressPercent("Saved GIF (720x720, 1.3 MB)."), null);
  assert.equal(gifProgressPercent("Drawing frames 1/2 (999%)x"), null);
  assert.equal(gifProgressPercent(undefined), null);
});

test("test_action_hierarchy_markup: one primary, outlined secondaries, a tertiary link-style button", () => {
  assert.equal((html.match(/class="primary"/g) || []).length, 1);
  assert.match(html, /id="savePng" class="primary"/);
  for (const id of ["saveGif", "copyLink", "saveIcs"]) assert.match(html, new RegExp(`id="${id}" class="secondary"`));
  assert.match(html, /id="saveCfg" class="tertiary"/);
  assert.match(css, /\.actions button\.secondary\s*\{[^}]*border: 1px solid/);
  // a disabled secondary must still look off: the off rule comes after the secondary rule
  assert.ok(css.indexOf(".actions button:disabled") > css.indexOf(".actions button.secondary"));
});

test("test_result_message_sits_under_the_preview: #hint is inside the sticky preview section, after the art", () => {
  const prev = html.slice(html.indexOf('<section class="preview"'));
  assert.ok(prev.indexOf('id="art"') >= 0 && prev.indexOf('id="hint"') > prev.indexOf('id="art"'));
  assert.match(prev, /id="hint"[^>]*role="status"/);
  assert.ok(html.indexOf('id="hint"') > html.indexOf('<section class="preview"'));
});

import { hintPlan, HINT_KEEP_MS } from "../engine/index.js";

test("test_hint_plan: success clears after the keep time; failures, links and progress never auto-clear; role=status stays", () => {
  assert.deepEqual(hintPlan("Saved PNG."), { close: true, ms: HINT_KEEP_MS });
  assert.ok(HINT_KEEP_MS >= 6000 && HINT_KEEP_MS <= 8000);
  for (const bad of ["Blocked: the text contains an email.", "Could not make the GIF. Try again.", "Copy this link: https://x/#i=1", "This invitation is too big to share as a link."]) {
    assert.equal(hintPlan(bad).ms, null, bad);
    assert.equal(hintPlan(bad).close, true, bad);
  }
  assert.equal(hintPlan("Saved GIF (1080x1080, 1.0 MB).", true).ms, null, "a line with an Open link stays until closed");
  assert.deepEqual(hintPlan("Drawing frames 19/40 (33%)"), { close: false, ms: null });
  assert.deepEqual(hintPlan("Making the GIF…"), { close: false, ms: null });
  assert.deepEqual(hintPlan(""), { close: false, ms: null });
  assert.match(html, /id="hint"[^>]*role="status"/);
  assert.match(html, /id="hintClose"[^>]*aria-label=/);
  assert.match(main, /lastActionBtn\.focus\(\)/); // closing returns focus to the last save/share button
});

test("test_gif_bar_is_wired: a progress element exists and main.js drives it from the progress text", () => {
  assert.match(html, /<progress[^>]*id="gifBar"/);
  assert.match(main, /gifProgressPercent\(msg\)/);
  assert.match(main, /bar\.hidden = true/);
});

// R90
import { dragTipNext } from "../engine/index.js";

test("test_drag_tip_state: shown after add, gone after the first drag, never back, not shown by loading", () => {
  let s = { visible: false, learned: false };
  assert.equal(dragTipNext(s, "none").visible, false, "loading a setup does not show it");
  s = dragTipNext(s, "add");
  assert.equal(s.visible, true);
  s = dragTipNext(s, "add");
  assert.equal(s.visible, true);
  assert.equal(dragTipNext(s, "cleared").visible, false);
  s = dragTipNext(s, "dragged");
  assert.deepEqual(s, { visible: false, learned: true });
  assert.equal(dragTipNext(s, "add").visible, false, "learned: stays away");
  assert.deepEqual(dragTipNext(undefined, "add"), { visible: true, learned: false }, "hostile state does not throw");
});

test("test_selected_sticker_is_marked: ring + move mark in the preview, border + check on the list row", () => {
  const drag = readFileSync(new URL("../app/sticker_drag.js", import.meta.url), "utf8");
  const ed = readFileSync(new URL("../app/stickers.js", import.meta.url), "utf8");
  assert.match(drag, /\.stk-handle\.selected\s*\{[^}]*dashed/);
  assert.match(drag, /classList\.toggle\("selected"/);
  assert.doesNotMatch(ed, /aria-pressed="true"\]\s*\{[^}]*background: var\(--neon\)/, "the selected row is no longer a filled block");
  assert.match(ed, /aria-pressed="true"\]::before\s*\{\s*content/);
});

test("test_drag_tip_is_wired: the tip element exists, starts hidden, and drag behaviour code is unchanged in kind", () => {
  assert.match(html, /id="dragTip" hidden/);
  assert.match(main, /dragTipNext\(tipState, event\)/);
  assert.match(main, /onDragged: \(\) => tip\("dragged"\)/);
  const drag = readFileSync(new URL("../app/sticker_drag.js", import.meta.url), "utf8");
  assert.match(drag, /if \(moved\) onDragged\(\)/);
});

// A CSS string inside a JS template once hid a syntax error (an octal escape) that no text test caught.
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
test("test_app_scripts_parse: every app/*.js passes a syntax check", () => {
  for (const f of readdirSync(new URL("../app/", import.meta.url)).filter((n) => n.endsWith(".js"))) {
    const path = new URL(`../app/${f}`, import.meta.url);
    execFileSync(process.execPath, ["--check", path.pathname]);
  }
});

// R91
const lumOf = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0); };
const ratio = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const phoneBlock = () => css.slice(css.lastIndexOf("@media (max-width: 760px)"));

test("test_field_border_contrast: input and select borders reach 3:1 on the panel", () => {
  const field = css.match(/--field-line:\s*(#[0-9a-fA-F]{6})/)[1];
  const panel = css.match(/--panel:\s*(#[0-9a-fA-F]{6})/)[1];
  assert.ok(ratio(field, panel) >= 3, `field border ${ratio(field, panel).toFixed(2)}`);
  assert.match(css, /input, select \{[^}]*border: 1px solid var\(--field-line\)/);
});

test("test_phone_layout_rules: short picture, 44 px targets, 16 px fields", () => {
  const b = phoneBlock();
  assert.match(b, /\.preview \.art \{[^}]*calc\(24vh \* var\(--ar, 1\)\)/);
  assert.match(b, /button \{ min-height: 44px; \}/);
  assert.match(b, /select \{ min-height: 44px; font-size: 16px; \}/);
  assert.match(b, /\.controls \.stk-ctl input\[type=range\] \{ min-height: 44px; \}/);
  assert.match(main, /setProperty\("--ar"/);
  assert.match(css, /\.preview \.art \{ max-height: 38vh; \}\s*html \{ scroll-padding-top: calc\(var\(--preview-h/); // focus stays below the sticky preview
  assert.match(main, /setProperty\("--preview-h"/);
});

test("test_phone_rules_stay_inside_the_media_query: the 44 px / 16 px rules are not in the desktop part of the sheet", () => {
  const desktop = css.slice(0, css.lastIndexOf("@media (max-width: 760px)"));
  assert.doesNotMatch(desktop, /min-height: 44px; font-size: 16px/);
  assert.doesNotMatch(desktop, /24vh/);
});

// R92
import { chipTarget } from "../engine/index.js";

test("test_chip_keyboard_target: arrows wrap, Home and End jump, other keys and bad input give -1", () => {
  assert.equal(chipTarget(0, "ArrowRight", 4), 1);
  assert.equal(chipTarget(3, "ArrowRight", 4), 0);
  assert.equal(chipTarget(0, "ArrowLeft", 4), 3);
  assert.equal(chipTarget(2, "ArrowDown", 4), 3);
  assert.equal(chipTarget(2, "ArrowUp", 4), 1);
  assert.equal(chipTarget(2, "Home", 4), 0);
  assert.equal(chipTarget(1, "End", 4), 3);
  assert.equal(chipTarget(1, "a", 4), -1);
  assert.equal(chipTarget(5, "ArrowRight", 4), -1);
  assert.equal(chipTarget(0, "ArrowRight", 0), -1);
  assert.equal(chipTarget(NaN, "End", 4), -1);
});

test("test_choice_chips_are_radio_groups_over_the_same_selects: state still lives in the selects", () => {
  for (const id of ["mood", "costume", "scene"]) {
    assert.match(html, new RegExp(`id="${id}Chips" role="radiogroup" aria-labelledby="${id}Label"`));
    assert.match(html, new RegExp(`id="${id}Label"`));
    assert.match(html, new RegExp(`<select id="${id}" hidden>`), `${id} select keeps the state`);
  }
  assert.match(html, /<select id="costumeTint"/);
  assert.match(main, /setAttribute\("role", "radio"\)/);
  assert.match(main, /setAttribute\("aria-checked"/);
  assert.match(main, /chipTarget\(chips\.indexOf\(b\), e\.key, chips\.length\)/);
  assert.match(main, /sel\.value = b\.dataset\.val/);
  assert.match(main, /syncChips\(\);\s*return cfg;/, "render() keeps the chips in step with the selects");
  assert.match(css, /\.chip\[aria-checked="true"\]\s*\{[^}]*border: 2px solid var\(--neon\)/);
  assert.match(css, /\.chip\[aria-checked="true"\]::after\s*\{\s*content/, "selected also shows a check, not only a colour");
});

test("test_prop_chips_keep_real_checkboxes: every prop is still a checkbox inside a chip-shaped label", () => {
  assert.match(main, /label\.className = "tog"/);
  assert.match(main, /cb\.type = "checkbox"/);
  assert.match(css, /\.asset label\.tog input \{[^}]*opacity: 0/);
  // every width: the color select keeps its height (visibility, never display:none) so turning a chip on does not move the rows below
  assert.match(css, /\.asset select \{ visibility: hidden; \}/);
  assert.match(css, /\.asset:has\(input:checked\) select \{ visibility: visible; \}/);
  assert.doesNotMatch(css, /\.asset select \{[^}]*display: none/);
  assert.match(css, /label\.tog:has\(input:checked\)\s*\{[^}]*border: 2px solid var\(--neon\)/);
  assert.match(css, /label\.tog:has\(input:focus-visible\)/);
});
