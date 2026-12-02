// app/sticker_drag.js — drag placed stickers in the preview. UI only: the maths is in
// engine/stickers.js (pointToStickerCoord, grabOffset, dragStickerTo) and the clamp is the
// same one the sliders use. Each sticker gets an invisible round handle laid over it, so
// the ghost's own pointer handling (app/motion.js) never sees a sticker press, and the
// page still scrolls everywhere except under a handle (touch-action: none there only).
// Works with mouse, touch and pen. The sliders stay the keyboard route.

import { pointToStickerCoord, grabOffset, dragStickerTo, stickerHandleBox } from "../engine/index.js";

const CSS = `
.art { position: relative; }
.stk-handle {
  position: absolute; border-radius: 50%; transform: translate(-50%, -50%);
  touch-action: none; cursor: grab; background: transparent;
  -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none;
}
.stk-handle.dragging { cursor: grabbing; outline: 2px dashed var(--neon2); outline-offset: -2px; }
/* the selected sticker always shows a dashed ring and a move mark, not only while it is held */
.stk-handle.selected { outline: 2px dashed var(--neon); outline-offset: -3px; }
.stk-handle.selected::after {
  content: "\\2725"; position: absolute; right: -2px; top: -2px; width: 18px; height: 18px; border-radius: 50%;
  background: #190a02; color: var(--neon); font-size: 12px; line-height: 18px; text-align: center; pointer-events: none;
}
`;

const LAYER = '[data-layer="stickers"]';

/**
 * @param {{ art: HTMLElement, editor: { stickers: () => object[], select: (i: number) => void,
 *   moveTo: (i: number, patch: object) => boolean, movedNote: (i: number) => void,
 *   selected?: () => number }, onDragged?: () => void }} opts
 * @returns {{ sync: () => void, mark: () => void }} call sync() after every render and when the preview
 *   resizes; mark() when only the selection changed
 */
export function createStickerDrag({ art, editor, onDragged = () => {} }) {
  if (!document.getElementById("stk-drag-style")) {
    const style = document.createElement("style");
    style.id = "stk-drag-style";
    style.textContent = CSS;
    document.head.append(style);
  }
  let drag = null;   // { id, index, grab, moved }
  let pending = null;
  let raf = 0;

  const layerMatrix = () => {
    const layer = art.querySelector(LAYER);
    return layer && layer.getScreenCTM ? layer.getScreenCTM() : null;
  };
  const toCoord = (p) => pointToStickerCoord(p, layerMatrix());

  function apply() {
    raf = 0;
    if (!drag || !pending) return;
    const pt = toCoord(pending);
    pending = null;
    if (!pt) return;
    const r = dragStickerTo(editor.stickers(), drag.index, drag.grab, pt);
    if (r.ok) {
      const s = r.value[drag.index];
      drag.moved = true;
      editor.moveTo(drag.index, { x: s.x, y: s.y }); // re-renders the preview; sync() rebuilds the handles
    }
  }

  function end(e) {
    if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (pending) apply();
    const { id, index, moved } = drag;
    drag = null;
    pending = null;
    try { if (art.hasPointerCapture && art.hasPointerCapture(id)) art.releasePointerCapture(id); } catch { /* already released */ }
    editor.movedNote(index);
    if (moved) onDragged(); // a press without a move is not a drag
    sync();
  }

  // pointercancel (browser took the touch), pointerup, capture lost (released off-screen) and
  // window blur all end the drag the same way; nothing is left held.
  art.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    pending = { x: e.clientX, y: e.clientY };
    if (!raf) raf = requestAnimationFrame(apply);
  });
  art.addEventListener("pointerup", end);
  art.addEventListener("pointercancel", end);
  art.addEventListener("lostpointercapture", end);
  window.addEventListener("blur", () => end(null));

  // Only the selection ring changes; the handles stay where they are.
  function mark() {
    const cur = editor.selected ? editor.selected() : -1;
    for (const h of art.querySelectorAll(".stk-handle")) h.classList.toggle("selected", Number(h.dataset.index) === cur);
  }

  function sync() {
    for (const h of art.querySelectorAll(".stk-handle")) h.remove();
    const layer = art.querySelector(LAYER);
    if (!layer) return;
    const rect = art.getBoundingClientRect();
    layer.querySelectorAll("g[data-sticker]").forEach((g) => {
      const index = Number(g.dataset.index);
      const box = g.getScreenCTM ? stickerHandleBox(g.getScreenCTM()) : null;
      if (!box || !Number.isInteger(index)) return;
      const h = document.createElement("div");
      h.className = "stk-handle" + (drag && drag.index === index ? " dragging" : "");
      h.setAttribute("aria-hidden", "true");
      h.dataset.index = String(index);
      Object.assign(h.style, {
        left: `${(box.cx - rect.left).toFixed(1)}px`, top: `${(box.cy - rect.top).toFixed(1)}px`,
        width: `${box.size}px`, height: `${box.size}px`,
      });
      h.addEventListener("pointerdown", (e) => {
        if (drag || (e.pointerType === "mouse" && e.button !== 0)) return;
        const grab = grabOffset(editor.stickers(), index, toCoord({ x: e.clientX, y: e.clientY }));
        if (!grab) return;
        e.preventDefault(); // no text selection, no emulated mouse events
        e.stopPropagation(); // the ghost never sees this press
        drag = { id: e.pointerId, index, grab };
        try { art.setPointerCapture(e.pointerId); } catch { /* not capturable; moves still arrive over the art */ }
        h.classList.add("dragging");
        editor.select(index); // rebuilds the editor list only, not the preview
      });
      art.append(h);
    });
    mark();
  }

  return { sync, mark };
}
