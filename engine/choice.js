// engine/choice.js — keyboard rules for a row of choice chips (a radio group). Pure.

/**
 * Which chip a key moves to, or -1 when the key is not a navigation key.
 * Arrows wrap around (like the Purpose buttons); Home and End jump to the ends.
 * @param {number} index current chip
 * @param {string} key KeyboardEvent.key
 * @param {number} count number of chips
 * @returns {number}
 */
export function chipTarget(index, key, count) {
  if (!Number.isInteger(index) || !Number.isInteger(count) || count < 1 || index < 0 || index >= count) return -1;
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return -1;
}

export const HINT_KEEP_MS = 7000;

/**
 * What the result line under the picture should do with a message.
 * Progress ("Making the GIF…", "... (33%)") stays and gets replaced. Failures, "Copy this link" and
 * messages that carry a link stay until closed. Anything else is cleared after HINT_KEEP_MS (also with reduced motion).
 * @param {string} msg
 * @param {boolean} [hasLink] the line holds a link the user may still need
 * @returns {{close:boolean, ms:number|null}} close: show the close button; ms: auto-clear delay or null
 */
export function hintPlan(msg, hasLink = false) {
  const t = String(msg ?? "").trim();
  if (!t) return { close: false, ms: null };
  if (/\d+%|…$/.test(t)) return { close: false, ms: null };
  if (hasLink || /^(Blocked|Could not|This invitation is too big|Copy this link|Share link was corrupt)/.test(t)) return { close: true, ms: null };
  return { close: true, ms: HINT_KEEP_MS };
}
