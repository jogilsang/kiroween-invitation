// Dragging stickers in the preview (PW10): pure maths, shared state with the sliders, link round trip.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  normalizeConfig, encodeConfig, decodeConfig, STICKER_RANGE,
  pointToStickerCoord, grabOffset, dragStickerTo, stickerHandleBox, updateSticker,
} from "../engine/index.js";

const st = (x = 500, y = 500) => ({ k: "bat", x, y, s: 100, r: 0 });
// A 540 px wide preview at (10, 20) showing the 1080 wide canvas: scale 0.5.
const M = { a: 0.5, d: 0.5, e: 10, f: 20 };

test("test_drag_pixel_to_coord: client pixels map back to 0..1000 sticker space", () => {
  assert.deepEqual(pointToStickerCoord({ x: 10, y: 20 }, M), { x: 0, y: 0 });
  // 270 client px at scale 0.5 = 540 canvas px = sticker coord 500
  assert.ok(Math.abs(pointToStickerCoord({ x: 10 + 270, y: 20 + 270 }, M).x - 500) < 1e-9);
  assert.equal(pointToStickerCoord({ x: NaN, y: 1 }, M), null);
  assert.equal(pointToStickerCoord({ x: 1, y: 1 }, { ...M, a: 0 }), null);
  assert.equal(pointToStickerCoord(null, M), null);
});

test("test_drag_keeps_the_grab_offset: the sticker does not jump to the pointer", () => {
  const list = [st(300, 400)];
  const grab = grabOffset(list, 0, { x: 320, y: 390 });
  assert.deepEqual(grab, { dx: 20, dy: -10 });
  const r = dragStickerTo(list, 0, grab, { x: 520, y: 590 });
  assert.equal(r.ok, true);
  assert.deepEqual([r.value[0].x, r.value[0].y], [500, 600]);
  assert.equal(list[0].x, 300, "input list is not mutated");
});

test("test_drag_is_clamped_to_the_slider_range: far outside the preview stays in range", () => {
  const list = [st()];
  const grab = { dx: 0, dy: 0 };
  const far = dragStickerTo(list, 0, grab, { x: 99999, y: -99999 });
  assert.deepEqual([far.value[0].x, far.value[0].y], [STICKER_RANGE.x[1], STICKER_RANGE.y[0]]);
  const same = updateSticker(list, 0, { x: 99999, y: -99999 });
  assert.deepEqual(far.value, same.value, "drag and slider use one clamp");
});

test("test_drag_rejects_bad_input: no NaN, no unknown index, other fields untouched", () => {
  const list = [{ k: "star", x: 500, y: 500, s: 120, r: 30 }];
  assert.equal(dragStickerTo(list, 0, { dx: 0, dy: 0 }, { x: NaN, y: 1 }).ok, false);
  assert.equal(dragStickerTo(list, 0, null, { x: 1, y: 1 }).ok, false);
  assert.equal(dragStickerTo(list, 3, { dx: 0, dy: 0 }, { x: 1, y: 1 }).ok, false);
  assert.equal(grabOffset(list, 5, { x: 1, y: 1 }), null);
  assert.equal(grabOffset(list, 0, { x: Infinity, y: 1 }), null);
  const r = dragStickerTo(list, 0, { dx: 0, dy: 0 }, { x: 10.6, y: 20.4 });
  assert.deepEqual(r.value[0], { k: "star", x: 11, y: 20, s: 120, r: 30 });
});

test("test_drag_handle_has_a_touch_sized_box: at least 44 px, centred on the sticker", () => {
  assert.deepEqual(stickerHandleBox({ a: 0.2, b: 0, e: 50, f: 60 }), { cx: 50, cy: 60, size: 44 });
  assert.equal(stickerHandleBox({ a: 1, b: 0, e: 0, f: 0 }).size, 100);
  assert.equal(stickerHandleBox({ a: NaN, b: 0, e: 0, f: 0 }), null);
  assert.equal(stickerHandleBox(null), null);
});

test("test_dragged_position_round_trips_through_the_share_link", () => {
  const list = dragStickerTo([st(100, 100)], 0, { dx: 0, dy: 0 }, { x: 733.4, y: 266.6 }).value;
  const cfg = normalizeConfig({ purpose: "join", year: 2026, nick: "boo", stickers: list }).value;
  const back = decodeConfig(encodeConfig(cfg));
  assert.ok(back.ok);
  assert.deepEqual(back.value.stickers, [{ k: "bat", x: 733, y: 267, s: 100, r: 0 }]);
});

test("test_drag_wiring_is_pointer_safe: capture, cancel, no page scroll, hint, keyboard sliders kept", () => {
  const drag = readFileSync(new URL("../app/sticker_drag.js", import.meta.url), "utf8");
  assert.match(drag, /setPointerCapture/);
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) assert.ok(drag.includes(`"${ev}"`), ev);
  assert.match(drag, /touch-action: none/);
  assert.match(drag, /aria-hidden/);
  assert.doesNotMatch(drag, /matchMedia|prefers-reduced-motion/, "dragging does not depend on reduced motion");
  const ed = readFileSync(new URL("../app/stickers.js", import.meta.url), "utf8");
  assert.match(ed, /Drag a sticker in the preview/);
  assert.match(ed, /type: "range"/, "sliders are still there");
  const main = readFileSync(new URL("../app/main.js", import.meta.url), "utf8");
  assert.match(main, /stickerDrag\.sync\(\)/);
});
