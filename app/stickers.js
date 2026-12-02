// app/stickers.js — sticker and speech-bubble editor panel. UI only.
// Holds the list the user is editing; every rule (limits, clamping, wording of
// the refusal) comes from the engine. Works with mouse, touch and keyboard:
// every control is a real button, range slider or text box.

import {
  STICKER_KEYS, STICKER_MAX, STICKER_RANGE, SAY_MAX,
  STICKER_LABELS, stickerIconSvg, addSticker, updateSticker, removeSticker, checkSay,
} from "../engine/index.js";

const CSS = `
.stk-add { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 0 0 8px; }
.stk-add button, .stk-row button, .stk-del {
  background: #0e0817; color: var(--ink); border: 1px solid var(--line); border-radius: 8px;
  padding: 6px 4px; font: inherit; font-size: 11px; cursor: pointer; min-height: 44px;
}
.stk-add button { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.stk-add button img { width: 28px; height: 28px; display: block; }
.stk-add button:hover, .stk-row button:hover { border-color: var(--neon2); }
.stk-list { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.stk-row { display: flex; gap: 6px; }
.stk-row .stk-pick { flex: 1; text-align: left; padding: 6px 8px; }
.stk-row .stk-pick[aria-pressed="true"] { border-color: var(--neon); border-width: 2px; color: var(--ink); font-weight: 700; }
.stk-row .stk-pick[aria-pressed="true"]::before { content: "\\2713  "; color: var(--neon); }
.stk-del { flex: 0 0 auto; padding: 6px 10px; }
.stk-ctl { display: grid; grid-template-columns: 1fr; gap: 6px; margin: 0 0 8px; }
.stk-ctl label { flex-direction: row; align-items: center; gap: 8px; font-size: 12px; }
.stk-ctl label span { flex: 0 0 76px; }
.stk-ctl input[type=range] { flex: 1; min-width: 0; padding: 0; min-height: 28px; accent-color: var(--neon2); }
.stk-ctl output { flex: 0 0 38px; text-align: right; color: var(--ink); }
.stk-ctl[hidden] { display: none; }
.stk-msg { min-height: 1em; margin: 4px 0 0; font-size: 12px; color: var(--neon); }
.stk-empty, .stk-hint { font-size: 12px; color: var(--muted); margin: 0 0 8px; }
`;

const FIELDS = [
  { f: "x", label: "Left / right", step: 10 },
  { f: "y", label: "Up / down", step: 10 },
  { f: "s", label: "Size %", step: 5 },
  { f: "r", label: "Rotation °", step: 5 },
];

/**
 * @param {{ root: HTMLElement, onChange: () => void, onSelect?: () => void,
 *   onAdd?: () => void, onEmpty?: () => void }} opts onSelect runs after the selection or list changed
 *   (the preview marks the selected sticker); onAdd after a sticker was added; onEmpty when none is left
 * @returns {{ stickers: () => object[], say: () => string, selected: () => number, set: (stickers: object[], say: string) => void }}
 */
export function createStickerEditor({ root, onChange, onSelect = () => {}, onAdd = () => {}, onEmpty = () => {} }) {
  if (!document.getElementById("stk-style")) {
    const style = document.createElement("style");
    style.id = "stk-style";
    style.textContent = CSS;
    document.head.append(style);
  }
  let list = [];
  let say = "";
  let sel = -1;

  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };

  const legend = el("legend", { textContent: "Stickers and speech bubble" });
  const addBox = el("div", { className: "stk-add", role: "group" });
  addBox.setAttribute("aria-label", `Add a sticker (up to ${STICKER_MAX})`);
  for (const k of STICKER_KEYS) {
    const img = el("img", { alt: "", src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(stickerIconSvg(k)) });
    img.setAttribute("aria-hidden", "true");
    const b = el("button", { type: "button" }, img, STICKER_LABELS[k] || k);
    b.setAttribute("aria-label", `Add ${STICKER_LABELS[k] || k} sticker`);
    b.addEventListener("click", () => {
      const r = addSticker(list, k);
      if (!r.ok) { msg(r.reason); return; }
      list = r.value;
      sel = list.length - 1;
      msg(`${STICKER_LABELS[k]} added. Drag it in the preview or use the sliders to move it.`);
      refresh();
      onChange();
      onAdd();
    });
    addBox.append(b);
  }

  const listEl = el("ul", { className: "stk-list" });
  listEl.setAttribute("aria-label", "Placed stickers");
  const empty = el("p", { className: "stk-empty", textContent: "No stickers yet. Pick one above." });

  const hint = el("p", { className: "stk-hint", id: "stkHint", textContent: "Drag a sticker in the preview to move it. With a keyboard, pick a sticker and use the sliders." });

  const ctl = el("div", { className: "stk-ctl", hidden: true, role: "group" });
  const inputs = {};
  const outs = {};
  for (const { f, label, step } of FIELDS) {
    const [min, max] = STICKER_RANGE[f];
    const input = el("input", { type: "range", min, max, step, value: 0 });
    const out = el("output", { textContent: "0" });
    input.setAttribute("aria-label", label);
    input.addEventListener("input", () => {
      const r = updateSticker(list, sel, { [f]: Number(input.value) });
      if (!r.ok) { msg(r.reason); return; }
      list = r.value;
      out.textContent = String(list[sel][f]);
      onChange();
    });
    inputs[f] = input;
    outs[f] = out;
    ctl.append(el("label", {}, el("span", { textContent: label }), input, out));
  }

  const sayInput = el("input", { type: "text", id: "say", maxLength: SAY_MAX * 2, placeholder: "Boo!", autocomplete: "off" });
  sayInput.setAttribute("aria-describedby", "stkMsg");
  const sayLabel = el("label", {}, `Speech bubble text (max ${SAY_MAX} characters, empty = no bubble)`, sayInput);
  sayInput.addEventListener("input", () => {
    say = sayInput.value;
    msg(checkSay(say).message);
    onChange();
  });

  const msgEl = el("p", { className: "stk-msg", id: "stkMsg", role: "status" });
  msgEl.setAttribute("aria-live", "polite");
  function msg(t) { msgEl.textContent = t || ""; }

  root.append(legend, addBox, empty, hint, listEl, ctl, sayLabel, msgEl);

  function refresh() {
    listEl.replaceChildren();
    const counts = {};
    list.forEach((s, i) => {
      counts[s.k] = (counts[s.k] || 0) + 1;
      const name = `${STICKER_LABELS[s.k] || s.k} ${counts[s.k]}`;
      const pick = el("button", { type: "button", className: "stk-pick", textContent: name });
      pick.setAttribute("aria-pressed", String(i === sel));
      pick.addEventListener("click", () => { sel = i; refresh(); inputs.x.focus(); });
      const del = el("button", { type: "button", className: "stk-del", textContent: "Remove" });
      del.setAttribute("aria-label", `Remove ${name}`);
      del.addEventListener("click", () => {
        const r = removeSticker(list, i);
        if (!r.ok) { msg(r.reason); return; }
        list = r.value;
        sel = Math.min(sel, list.length - 1);
        msg(`${name} removed.`);
        refresh();
        onChange();
        if (!list.length) onEmpty();
        (addBox.firstElementChild || root).focus();
      });
      listEl.append(el("li", { className: "stk-row" }, pick, del));
    });
    empty.hidden = list.length > 0;
    hint.hidden = list.length === 0;
    ctl.hidden = sel < 0 || sel >= list.length;
    if (!ctl.hidden) {
      const s = list[sel];
      ctl.setAttribute("aria-label", `Position of ${STICKER_LABELS[s.k] || s.k}`);
      for (const { f } of FIELDS) { inputs[f].value = String(s[f]); outs[f].textContent = String(s[f]); }
    }
    onSelect();
  }

  refresh();

  return {
    stickers: () => list,
    say: () => say,
    selected: () => (sel >= 0 && sel < list.length ? sel : -1),
    // Called when a whole config is loaded (link, preset, remix, saved setup).
    // Preview drag (app/sticker_drag.js): same state and clamp as the sliders.
    select(i) {
      if (!Number.isInteger(i) || i < 0 || i >= list.length || i === sel) return;
      sel = i;
      refresh();
    },
    moveTo(i, patch) {
      const r = updateSticker(list, i, patch);
      if (!r.ok) return false;
      list = r.value;
      sel = i;
      refresh();
      onChange();
      return true;
    },
    // One polite announcement when a drag ends (not on every move).
    movedNote(i) {
      const s = list[i];
      if (s) msg(`${STICKER_LABELS[s.k] || s.k} moved: left ${s.x}, top ${s.y}.`);
    },
    set(stickers, text) {
      list = Array.isArray(stickers) ? stickers : [];
      say = typeof text === "string" ? text : "";
      sayInput.value = say;
      sel = Math.min(sel, list.length - 1);
      if (sel < 0 && list.length) sel = 0;
      refresh();
    },
  };
}
