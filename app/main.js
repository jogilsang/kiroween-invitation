// app/main.js — UI only. Calls the engine; holds state, SVG preview, PNG export.
// The engine decides everything about the invitation; this file never does.

import {
  normalizeConfig,
  renderSvg,
  encodeConfig,
  decodeConfig,
  scanRaw,
  buildInviteText,
  remixConfig,
  PRESETS,
  applyPreset,
  buildIcs,
  icsReason,
  formatSize,
  PARTS_ALLOW,
  receiverView,
  receiverTitle,
  receiverActions,
  makeYourOwnUrl,
  countdownInfo,
  canNativeShare,
  shareText,
  SWATCHES,
  CANVAS,
  pose,
  cycleOption,
  LOOP_SECONDS,
  encodeConfigChecked,
  dragTipNext,
  hintPlan,
  chipTarget,
} from "../engine/index.js";
import { createMotion } from "./motion.js";
import { createAudioController } from "./audio.js";
import { isAvatar, previewBox, avatarToPng, avatarFileName } from "./avatar.js";
import { createStickerEditor } from "./stickers.js";
import { createStickerDrag } from "./sticker_drag.js";
import { createGifExporter } from "./gif_export.js";
import { gifProgressPercent } from "../engine/gif_export.js";

const LS_KEY = "ascii-invite:config";
const $ = (id) => document.getElementById(id);

// The raw (not yet sanitized) text the user typed. Scanned BEFORE sanitizing so
// an email or markup is blocked instead of being silently rewritten.
// ---- Living ghost (R70-R74) and sound (R81-R84): the app owns the clock and the audio; the engine decides the numbers ----
const audio = createAudioController({ now: () => performance.now() / 1000 });
const motion = createMotion({ getCfg: () => readUi(), onPress: () => audio.playSfx("squish") });
const reducedQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
motion.setReduced(!!(reducedQuery && reducedQuery.matches));
if (reducedQuery && reducedQuery.addEventListener) reducedQuery.addEventListener("change", (e) => motion.setReduced(e.matches));

function syncSound() {
  const on = audio.isOn();
  for (const id of ["soundToggle", "recvSound"]) {
    const b = $(id);
    if (!b) continue;
    b.textContent = on ? "Music: on" : "Music: off";
    b.setAttribute("aria-pressed", String(on));
  }
}
async function toggleSound(hintEl) {
  if (audio.isOn()) await audio.disable();
  else if (!(await audio.enable())) hintEl.textContent = "Could not start the music here.";
  syncSound();
}
function savedTrack() {
  try { const o = JSON.parse(localStorage.getItem("kw:sound") || "null"); return o && typeof o.track === "string" ? o.track : null; } catch { return null; }
}

// First-use tip (R90): shown after the first sticker is added, gone after the first drag.
let tipState = { visible: false, learned: false };
function tip(event) { tipState = dragTipNext(tipState, event); $("dragTip").hidden = !tipState.visible; }
let stickerDrag = null; // set below; the editor calls onSelect once while it is being built
const stickerEditor = createStickerEditor({
  root: $("stickers"), onChange: () => onInput(),
  onSelect: () => stickerDrag && stickerDrag.mark(), onAdd: () => tip("add"), onEmpty: () => tip("cleared"),
});
stickerDrag = createStickerDrag({ art: $("art"), editor: stickerEditor, onDragged: () => tip("dragged") });
if (window.ResizeObserver) new ResizeObserver(() => stickerDrag.sync()).observe($("art"));
// The phone preview is sticky; its height (it grows with messages) feeds scroll-padding-top so focus never hides under it.
const previewEl = document.querySelector(".preview");
const syncPreviewH = () => document.documentElement.style.setProperty("--preview-h", `${Math.ceil(previewEl.getBoundingClientRect().height)}px`);
if (window.ResizeObserver) new ResizeObserver(syncPreviewH).observe(previewEl);

function readRaw() {
  return { nick: $("nick").value, say: stickerEditor.say(), date: $("evDate").value, time: $("evTime").value, place: $("evPlace").value };
}

function readUi() {
  const purpose = document.querySelector('#purpose button[aria-checked="true"]')?.dataset.val || "join";
  const parts = [...document.querySelectorAll("#assets input[type=checkbox]:checked")].map((c) => c.value);
  const tints = {};
  for (const sel of document.querySelectorAll("#assets select")) if (sel.value) tints[sel.dataset.asset] = sel.value;
  if ($("costume").value !== "none" && $("costumeTint").value) tints[$("costume").value] = $("costumeTint").value;
  return normalizeConfig({
    purpose,
    year: parseInt($("year").value, 10),
    nick: $("nick").value,
    event: { date: $("evDate").value, time: $("evTime").value, place: $("evPlace").value },
    ghost: { parts },
    tints,
    mood: $("mood").value,
    palette: $("palette").value,
    glow: $("glow").value,
    costume: $("costume").value,
    scene: $("scene").value,
    stickers: stickerEditor.stickers(),
    say: stickerEditor.say(),
  }).value;
}

// Build one row per asset from the engine's allow-list: checkbox + swatch select.
function buildCostumeTint() {
  for (const k of Object.keys(SWATCHES)) $("costumeTint").add(new Option(k, k));
}

const PART_ICON = { hat: "🎩", horns: "😈", moon: "🌙", bats: "🦇", cobweb: "🕸️", crow: "🐦‍⬛", cat: "🐈‍⬛", tombstone: "🪦", skull: "💀", candle: "🕯️", pumpkins: "🎃" };

// One toggle chip per asset from the engine's allow-list. The checkbox stays a real checkbox (Space toggles it,
// a screen reader says checked); the label is drawn as the chip. The color select shows only while the chip is on.
function buildAssetRows() {
  const box = $("assets");
  for (const id of PARTS_ALLOW) {
    const row = document.createElement("div");
    row.className = "asset";
    const label = document.createElement("label");
    label.className = "tog";
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.value = id;
    const ico = document.createElement("span");
    ico.className = "ico"; ico.setAttribute("aria-hidden", "true"); ico.textContent = PART_ICON[id] || "";
    label.append(cb, ico, " " + id);
    const sel = document.createElement("select");
    sel.dataset.asset = id;
    sel.setAttribute("aria-label", `${id} color`);
    sel.add(new Option("default", ""));
    for (const k of Object.keys(SWATCHES)) sel.add(new Option(k, k));
    row.append(label, sel);
    box.append(row);
    cb.addEventListener("change", render);
    sel.addEventListener("change", render);
  }
}

// ---- Choice chips (costume, expression, scene): a radio group of picture buttons that drives the hidden select.
// The select stays the single source of truth, so readUi, writeUi, presets, remix and share links work as before.
const NEUTRAL = { purpose: "join", year: 2026, nick: "" };
const thumbSrc = (over, format) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(renderSvg(normalizeConfig({ ...NEUTRAL, ...over }).value, { format }));
const CHIP_THUMB = {
  mood: (v) => thumbSrc({ mood: v }, "avatar"),
  costume: (v) => thumbSrc({ costume: v }, "avatar"),
  scene: (v) => thumbSrc({ scene: v }, "square"),
};

function buildChoiceChips(id) {
  const group = $(id + "Chips");
  const sel = $(id);
  const chips = [];
  for (const o of sel.options) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.setAttribute("role", "radio");
    b.dataset.val = o.value;
    const img = document.createElement("img");
    img.alt = ""; img.setAttribute("aria-hidden", "true"); img.src = CHIP_THUMB[id](o.value);
    const name = document.createElement("span");
    name.textContent = o.textContent;
    b.append(img, name);
    chips.push(b);
    group.append(b);
  }
  const pick = (b, focus) => {
    sel.value = b.dataset.val;
    sel.dispatchEvent(new Event("input", { bubbles: true }));  // mood listens to input
    sel.dispatchEvent(new Event("change", { bubbles: true })); // costume and scene listen to change
    syncChips();
    if (focus) b.focus();
  };
  for (const b of chips) {
    b.addEventListener("click", () => pick(b, false));
    b.addEventListener("keydown", (e) => {
      const to = chipTarget(chips.indexOf(b), e.key, chips.length);
      if (to >= 0) { e.preventDefault(); pick(chips[to], true); }
    });
  }
}

function syncChips() {
  for (const id of ["mood", "costume", "scene"]) {
    for (const b of $(id + "Chips").children) {
      const on = b.dataset.val === $(id).value;
      b.setAttribute("aria-checked", String(on));
      b.setAttribute("tabindex", on ? "0" : "-1"); // roving tabindex: one Tab stop per group
    }
  }
}

// Preset gallery: one thumbnail per engine preset, rendered from a neutral config.
function buildPresets() {
  const box = $("presets");
  const neutral = normalizeConfig({ purpose: "join", year: 2026, nick: "" }).value;
  for (const p of PRESETS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "preset";
    b.dataset.preset = p.id;
    b.setAttribute("aria-label", `Apply the ${p.name} look`);
    // An <img> keeps each thumbnail's SVG ids (bg, fog, ghostGlow...) out of the page.
    // Inlined, seven SVGs shared one set of ids and every palette looked like the first one.
    const thumb = document.createElement("span");
    thumb.className = "thumb";
    const img = document.createElement("img");
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(renderSvg(applyPreset(neutral, p.id)));
    thumb.append(img);
    const name = document.createElement("span");
    name.className = "pname";
    name.textContent = p.name;
    b.append(thumb, name);
    b.addEventListener("click", () => {
      writeUi(applyPreset(readUi(), p.id));
      render();
      setHint(`${p.name} look applied. Your text stays as it was.`);
    });
    box.append(b);
  }
}

function writeUi(cfg) {
  for (const b of document.querySelectorAll("#purpose button")) {
    const on = b.dataset.val === cfg.purpose;
    b.setAttribute("aria-checked", String(on));
    b.setAttribute("tabindex", on ? "0" : "-1"); // roving tabindex (radiogroup)
  }
  $("year").value = cfg.year;
  $("nick").value = cfg.nick;
  $("mood").value = cfg.mood;
  $("palette").value = cfg.palette;
  $("glow").value = cfg.glow;
  for (const c of document.querySelectorAll("#assets input[type=checkbox]")) {
    c.checked = cfg.ghost.parts.includes(c.value);
  }
  for (const sel of document.querySelectorAll("#assets select")) sel.value = cfg.tints[sel.dataset.asset] || "";
  $("costume").value = cfg.costume;
  $("scene").value = cfg.scene;
  $("costumeTint").value = cfg.costume !== "none" ? (cfg.tints[cfg.costume] || "") : "";
  $("evDate").value = cfg.event.date;
  $("evTime").value = cfg.event.time;
  $("evPlace").value = cfg.event.place;
  stickerEditor.set(cfg.stickers, cfg.say);
}

function setHint(msg) { $("hint").textContent = msg || ""; }

// The result line clears itself after a while (never failures or links), or the close button does it.
// Other modules write #hint directly, so we watch the element instead of wrapping every caller.
let hintTimer;
function syncHint() {
  clearTimeout(hintTimer);
  const el = $("hint");
  const plan = hintPlan(el.textContent, !!el.querySelector("a"));
  $("hintRow").hidden = el.textContent.trim() === "";
  $("hintClose").hidden = !plan.close;
  if (plan.ms !== null) hintTimer = setTimeout(() => setHint(""), plan.ms);
}
new MutationObserver(syncHint).observe($("hint"), { childList: true, characterData: true, subtree: true });
// Closing hides the button that has focus; hand focus back to the last save/share button used (if any) instead of dropping it to <body>.
let lastActionBtn = null;
document.querySelector(".actions.top").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) lastActionBtn = b; });
$("hintClose").addEventListener("click", () => {
  setHint("");
  if (lastActionBtn && !lastActionBtn.disabled && !lastActionBtn.hidden) lastActionBtn.focus();
});

function render() {
  const cfg = readUi();
  const format = $("format").value;
  const { width, height } = formatSize(format);
  $("art").style.aspectRatio = `${width} / ${height}`;
  $("art").style.setProperty("--ar", String(width / height)); // the phone layout sizes the picture from its height (style.css)
  const box = previewBox(format); // avatar: round preview
  $("art").className = box ? box.className : "art";
  $("art").style.maxWidth = box ? box.maxWidth : format === "story" ? "304px" : format === "wide" ? "760px" : "540px";
  $("art").innerHTML = renderSvg(cfg, { format });
  motion.attach($("art"), { onTap: cycleGhost });
  stickerDrag.sync();
  const meta = buildInviteText(cfg).meta;
  $("art").setAttribute("aria-label", `${meta.purpose} invitation, ${meta.banner}${cfg.nick ? ", " + cfg.nick : ""}`);
  syncIcsButton(cfg);
  syncCycleButtons(cfg);
  syncChips();
  return cfg;
}

// ---- Tap the ghost to change it (R75): head -> costume, face -> expression. The two buttons
// are the keyboard and screen reader route; both go through cycleOption and the same form fields.
const CYCLE_LABEL = { head: ["costume", "costume"], face: ["mood", "expression"] };

function cycleGhost(zone) {
  const r = cycleOption(readUi(), zone);
  if (!r.option) return;
  writeUi(r.cfg);
  render();
  if (zone === "head") audio.playSfx("creak"); // a new costume: the wardrobe door creaks (R84); silent unless sound is on
  setHint(`${CYCLE_LABEL[zone][1][0].toUpperCase()}${CYCLE_LABEL[zone][1].slice(1)}: ${r.value}.`);
}

function syncCycleButtons(cfg) {
  const set = (id, zone) => {
    const [key, name] = CYCLE_LABEL[zone];
    const b = $(id);
    if (!b) return;
    b.textContent = `Next ${name}`;
    b.setAttribute("aria-label", `Next ${name}, now ${cfg[key]}`);
  };
  set("cycleCostume", "head");
  set("cycleMood", "face");
}

// The calendar button is enabled only when the date (and time, if given) can be read.
// The reason is always written on the page (a tooltip never shows on a phone); the engine words it.
function syncIcsButton(cfg) {
  const reason = icsReason(cfg);
  const btn = $("saveIcs");
  // aria-disabled, not disabled: the button stays focusable so a keyboard user reaches it and hears the reason (aria-describedby).
  btn.setAttribute("aria-disabled", String(reason !== ""));
  btn.title = reason || "Download a calendar entry";
  $("icsNote").textContent = reason;
}

let debounce;
function onInput() { clearTimeout(debounce); debounce = setTimeout(render, 60); }

// Rasterize the current SVG to PNG via an Image + canvas.
function savePng() {
  const cfg = readUi();
  if (!scanRaw(readRaw()).ok) { setHint("Blocked: the text contains an email, phone number or unsafe content."); return; }
  const format = $("format").value;
  const { width, height } = formatSize(format);
  const svg = renderSvg(cfg, { format });
  if (isAvatar(format)) { // transparent 1024 px PNG, see app/avatar.js
    avatarToPng(svg).then(({ blob }) => {
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = u; a.download = avatarFileName(cfg); a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
      setHint("Saved profile picture (1024x1024 PNG, transparent outside the circle).");
    }).catch(() => setHint("Could not make the profile picture here."));
    return;
  }
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, width, height);
    URL.revokeObjectURL(url);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `kiroween-${cfg.year}-${cfg.purpose}-${format}.png`;
    a.click();
    setHint("Saved PNG.");
  };
  img.onerror = () => { URL.revokeObjectURL(url); setHint("Could not rasterize image."); };
  img.src = url;
}


// ---- GIF export (R77-R80, R86-R88): all the work is in gif_export.js; this only wires the button ----
// The progress bar follows the percentage in the progress text; before the first number it just spins (no value).
function gifHint(msg) {
  const pct = gifProgressPercent(msg);
  const bar = $("gifBar");
  if (pct !== null) { bar.hidden = false; bar.value = pct; }
  setHint(msg);
}
const gifExporter = createGifExporter({ renderSvg, pose, formatSize, loopSeconds: LOOP_SECONDS, hintEl: $("hint"), setHint: gifHint });

async function saveGif() {
  const cfg = readUi();
  if (!scanRaw(readRaw()).ok) { setHint("Blocked: the text contains an email, phone number or unsafe content."); return; }
  const btn = $("saveGif");
  btn.disabled = true;
  const format = $("format").value;
  const bar = $("gifBar");
  bar.removeAttribute("value"); // indeterminate until the first percentage arrives
  bar.hidden = false;
  setHint("Making the GIF…");
  try {
    const r = await gifExporter.save(cfg, format, `kiroween-${cfg.year}-${cfg.purpose}-${format}.gif`);
    if (r.ok) audio.playSfx("pop");
  } finally {
    btn.disabled = false;
    bar.hidden = true;
  }
}

async function copyLink() {
  const cfg = readUi();
  if (!scanRaw(readRaw()).ok) { setHint("Blocked: the text contains an email, phone number or unsafe content."); return; }
  const enc = encodeConfigChecked(cfg);
  if (!enc.ok) { setHint("This invitation is too big to share as a link. Remove a sticker or shorten the text."); return; }
  const link = `${location.origin}${location.pathname}?i=${enc.value}`;
  try { await navigator.clipboard.writeText(link); setHint("Share link copied."); audio.playSfx("chime"); }
  catch { setHint("Copy this link: " + link); }
}

// Remix: the ENGINE is pure and takes a seed; only the app picks a random one.
// The result is an ordinary config, so the share link reproduces it exactly.
function remix() {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  writeUi(remixConfig(readUi(), seed));
  render();
  setHint("New look. Copy the share link to keep this exact one.");
}

function saveIcs() {
  if ($("saveIcs").getAttribute("aria-disabled") === "true") return; // click, Enter and Space all arrive here
  const cfg = readUi();
  if (!scanRaw(readRaw()).ok) { setHint("Blocked: the text contains an email, phone number or unsafe content."); return; }
  const text = buildIcs(cfg);
  if (!text) { setHint("Could not read that date. Try Oct 31, 10/31 or 10월 31일."); return; }
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `kiroween-${cfg.year}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setHint("Calendar file saved."); audio.playSfx("chime");
}

function saveCfg() {
  localStorage.setItem(LS_KEY, encodeConfig(readUi()));
  setHint("Config saved on this device.");
}

function initialConfig() {
  const param = new URLSearchParams(location.search).get("i");
  if (param) {
    const dec = decodeConfig(param);
    if (!dec.ok) setHint("Share link was corrupt — showing a default invitation.");
    return dec.value;
  }
  const saved = localStorage.getItem(LS_KEY);
  if (saved) { const dec = decodeConfig(saved); if (dec.ok) return dec.value; }
  return normalizeConfig({ purpose: "join", year: 2026, nick: "" }).value;
}

// ---- Receiver view (R60-R65): someone who opened a share link sees the card, not the tool ----
const BASE_TITLE = document.title;

function shareUrl(cfg) { return `${location.origin}${location.pathname}?i=${encodeConfig(cfg)}`; }

async function nativeShare(cfg, hintEl) {
  try { await navigator.share({ title: shareText(cfg), text: shareText(cfg), url: shareUrl(cfg) }); }
  catch (e) { if (!e || e.name !== "AbortError") hintEl.textContent = "Sharing did not work here. Use Copy link."; }
}

function showReceiver(cfg) {
  const now = new Date();
  const info = countdownInfo(cfg, { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });
  const acts = receiverActions(cfg);
  const hint = $("recvHint");
  document.title = receiverTitle(cfg);
  $("recvTitle").textContent = cfg.nick ? `${cfg.nick} invites you` : "You are summoned";
  $("recvCount").textContent = info ? info.text : "";
  const meta = buildInviteText(cfg).meta;
  $("recvArt").innerHTML = renderSvg(cfg, { format: "square" });
  motion.attach($("recvArt"));
  $("recvArt").setAttribute("aria-label", `${meta.purpose} invitation, ${meta.banner}${cfg.nick ? ", " + cfg.nick : ""}`);
  $("recvOwn").href = makeYourOwnUrl(location.origin, location.pathname);
  $("recvCal").hidden = !acts.calendar;
  $("recvShare").hidden = !canNativeShare(navigator);
  $("recvCal").addEventListener("click", () => {
    const text = buildIcs(cfg);
    if (!text) { hint.textContent = "Could not read that date."; return; }
    const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `kiroween-${cfg.year}.ics`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    hint.textContent = "Calendar file saved."; audio.playSfx("chime");
  });
  $("recvShare").addEventListener("click", () => nativeShare(cfg, hint));
  $("recvCopy").addEventListener("click", async () => {
    const link = shareUrl(cfg);
    try { await navigator.clipboard.writeText(link); hint.textContent = "Link copied."; audio.playSfx("chime"); }
    catch { hint.textContent = "Copy this link: " + link; }
  });
  $("recvEdit").addEventListener("click", () => {
    $("recv").hidden = true;
    $("app").hidden = false;
    document.title = BASE_TITLE;
    render();
    $("nick").focus(); // keyboard users land in the editor, not on a removed button
  });
  $("recv").hidden = false;
  $("recvTitle").focus({ preventScroll: true });
}

function boot() {
  const view = receiverView(location.search);
  $("app").hidden = view.mode === "receiver";
  if ($("shareNative")) $("shareNative").hidden = !canNativeShare(navigator);
  const radios = [...document.querySelectorAll("#purpose button")];
  const select = (b, focus) => {
    for (const o of radios) { o.setAttribute("aria-checked", "false"); o.setAttribute("tabindex", "-1"); }
    b.setAttribute("aria-checked", "true");
    b.setAttribute("tabindex", "0");
    if (focus) b.focus();
    render();
  };
  for (const b of radios) {
    b.addEventListener("click", () => select(b, false));
    // Keyboard navigation for the radiogroup (found by the Crew review).
    b.addEventListener("keydown", (e) => {
      const i = radios.indexOf(b);
      let next = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = radios[(i + 1) % radios.length];
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = radios[(i - 1 + radios.length) % radios.length];
      if (next) { e.preventDefault(); select(next, true); }
    });
  }
  buildPresets();
  buildAssetRows();
  buildCostumeTint();
  for (const id of ["mood", "costume", "scene"]) buildChoiceChips(id);
  for (const el of ["costume", "costumeTint", "scene", "format"]) $(el).addEventListener("change", render);
  for (const el of ["year", "nick", "evDate", "evTime", "evPlace", "mood", "palette", "glow"]) $(el).addEventListener("input", onInput);
  $("savePng").addEventListener("click", savePng);
  $("saveGif").addEventListener("click", saveGif);
  $("soundToggle").addEventListener("click", () => toggleSound($("hint")));
  $("trackSel").addEventListener("change", () => { audio.setTrack($("trackSel").value); audio.playSfx("tick"); });
  const st = savedTrack();
  if (st && [...$("trackSel").options].some((o) => o.value === st)) $("trackSel").value = st;
  if ($("recvSound")) $("recvSound").addEventListener("click", () => toggleSound($("recvHint")).then(() => audio.playSfx("open"))); // turning sound on opens the invitation
  $("copyLink").addEventListener("click", copyLink);
  $("saveCfg").addEventListener("click", saveCfg);
  $("saveIcs").addEventListener("click", saveIcs);
  $("remix").addEventListener("click", remix);
  $("cycleCostume").addEventListener("click", () => cycleGhost("head"));
  $("cycleMood").addEventListener("click", () => cycleGhost("face"));

  $("shareNative").addEventListener("click", () => nativeShare(readUi(), $("hint")));

  writeUi(initialConfig());
  const cfgNow = render();
  if (view.mode === "receiver") showReceiver(cfgNow);
}

boot();
