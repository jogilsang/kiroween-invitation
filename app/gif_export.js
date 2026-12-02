// GIF export controller (R80, R86-R88): draws frames from pose(t), encodes them (in a
// worker when one works, on the main thread otherwise), keeps the file under the size
// budget, and turns every failure into a plain sentence plus a way out (PNG).
// The decisions live in the pure engine/gif_export.js; this file only does the I/O.
// runGifExport takes its browser pieces as `deps`, so tests can break each of them.
import { encodeGif } from "../engine/gif.js";
import {
  GIF_BUDGET_BYTES, detectGifProfile, simplifySvg, isBlankFrame, planFirstAttempt, nextAttempt,
  gifFailureMessage, gifSavedMessage, gifProgressMessage,
} from "../engine/gif_export.js";

const FRAME_TIMEOUT_MS = 20000;
const PING_TIMEOUT_MS = 4000;

export class GifExportError extends Error {
  constructor(code, detail) { super(detail || code); this.name = "GifExportError"; this.code = code; }
}

// ---- browser pieces (the defaults for `deps`) ---------------------------------

function makeContext(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new GifExportError("canvas", "no 2d context");
  return ctx;
}

async function rasterFrame(svg, w, h, ctx) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new GifExportError("timeout", "frame load timed out")), FRAME_TIMEOUT_MS);
      img.onload = () => { clearTimeout(timer); resolve(); };
      img.onerror = () => { clearTimeout(timer); reject(new GifExportError("frame", "image failed to load")); };
      img.src = url;
    });
    // Safari can fire onload before an SVG with filters is ready to draw
    if (typeof img.decode === "function") { try { await img.decode(); } catch { /* drawing below is the real test */ } }
    try {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data.buffer.slice(0);
    } catch (e) {
      throw new GifExportError("frame", e && e.message);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Opens an encoder: the worker if it answers a ping, else the main thread. */
async function openEncoder() {
  let worker = null;
  if (typeof Worker === "function") {
    try {
      worker = new Worker("./gif_worker.js", { type: "module" });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("no answer")), PING_TIMEOUT_MS);
        worker.onmessage = (e) => { if (e.data && e.data.type === "pong") { clearTimeout(timer); resolve(); } };
        worker.onerror = () => { clearTimeout(timer); reject(new Error("worker error")); };
        worker.postMessage({ type: "ping" });
      });
    } catch {
      if (worker) worker.terminate();
      worker = null;
    }
  }
  if (!worker) {
    return {
      kind: "main-thread",
      async encode(p, frames, onProgress) {
        await new Promise((r) => setTimeout(r, 0)); // let the progress text paint first
        try {
          return encodeGif({ ...p, frames: frames.map((b) => new Uint8Array(b)), onProgress });
        } catch (e) { throw new GifExportError("encode", e && e.message); }
      },
      close() {},
    };
  }
  return {
    kind: "worker",
    encode(p, frames, onProgress) {
      return new Promise((resolve, reject) => {
        worker.onmessage = (e) => {
          const m = e.data;
          if (m.type === "progress") onProgress(m.done, m.total);
          else if (m.type === "done") resolve(m.bytes);
          else if (m.type === "error") reject(new GifExportError("encode", m.message));
        };
        worker.onerror = () => reject(new GifExportError("encode", "worker crashed"));
        worker.postMessage({ type: "encode", ...p, frames }, frames);
      });
    },
    close() { worker.terminate(); },
  };
}

export const browserDeps = { makeContext, rasterFrame, openEncoder };

// ---- the export loop -----------------------------------------------------------

/**
 * @param {{cfg:object,format:string,renderSvg:Function,pose:Function,formatSize:Function,loopSeconds:number,
 *   profile:object,onProgress?:(msg:string)=>void,deps?:object}} o
 * @returns {Promise<{ok:true,bytes:Uint8Array,attempt:object,overBudget:boolean,log:object[]}
 *   |{ok:false,code:string,message:string,log:object[]}>}
 */
export async function runGifExport(o) {
  const deps = o.deps || browserDeps;
  const progress = o.onProgress || (() => {});
  const full = o.formatSize(o.format);
  const log = [];
  let best = null; // smallest over-budget result so far
  let attempt = planFirstAttempt(full.width, full.height, o.profile);
  let lastCode = "unknown";

  while (attempt) {
    let encoder = null;
    try {
      const ctx = deps.makeContext(attempt.width, attempt.height);
      encoder = await deps.openEncoder();
      const frames = [];
      for (let k = 0; k < attempt.frames; k++) {
        progress(gifProgressMessage("draw", k, attempt.frames));
        let svg = o.renderSvg(o.cfg, { format: o.format, pose: o.pose((k * o.loopSeconds) / attempt.frames, o.cfg) });
        if (attempt.simple) svg = simplifySvg(svg);
        const buf = await deps.rasterFrame(svg, attempt.width, attempt.height, ctx);
        if (isBlankFrame(new Uint8Array(buf))) throw new GifExportError("blank", `frame ${k} is empty`);
        frames.push(buf);
      }
      const bytes = await encoder.encode(
        { width: attempt.width, height: attempt.height, delayCs: attempt.delayCs, maxColors: attempt.maxColors },
        frames,
        (d, t) => progress(gifProgressMessage("encode", d, t)),
      );
      log.push({ n: attempt.n, width: attempt.width, height: attempt.height, frames: attempt.frames, simple: attempt.simple, encoder: encoder.kind, bytes: bytes.length });
      if (bytes.length <= GIF_BUDGET_BYTES) return { ok: true, bytes, attempt, overBudget: false, log };
      if (!best || bytes.length < best.bytes.length) best = { bytes, attempt };
      attempt = nextAttempt(attempt, "oversize", { bytes: bytes.length, profile: o.profile });
    } catch (e) {
      lastCode = e && typeof e.code === "string" ? e.code : "unknown";
      log.push({ n: attempt.n, error: lastCode, detail: String(e && e.message).slice(0, 120) });
      attempt = nextAttempt(attempt, "error", { profile: o.profile });
    } finally {
      if (encoder) encoder.close();
    }
  }
  if (best) return { ok: true, bytes: best.bytes, attempt: best.attempt, overBudget: true, log };
  return { ok: false, code: lastCode, message: gifFailureMessage(lastCode), log };
}

// ---- the button's controller ---------------------------------------------------

/** Profile from the real browser; `?gif=simple` or `?gif=full` forces one (for checking Safari's path elsewhere). */
export function browserProfile() {
  let force;
  try { force = new URLSearchParams(location.search).get("gif") || undefined; } catch { /* no location */ }
  return detectGifProfile({
    userAgent: navigator.userAgent, platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints, deviceMemory: navigator.deviceMemory, force,
  });
}

/**
 * @param {{renderSvg:Function,pose:Function,formatSize:Function,loopSeconds:number,hintEl:HTMLElement,
 *   setHint:(msg:string)=>void,deps?:object,profile?:object}} c
 */
export function createGifExporter(c) {
  let lastUrl = null;
  return {
    /** Makes and hands over the GIF. Never throws; returns the runGifExport result. */
    async save(cfg, format, fileName) {
      let r;
      try {
        r = await runGifExport({
          cfg, format, renderSvg: c.renderSvg, pose: c.pose, formatSize: c.formatSize, loopSeconds: c.loopSeconds,
          profile: c.profile || browserProfile(), onProgress: c.setHint, deps: c.deps,
        });
      } catch (e) {
        r = { ok: false, code: "unknown", message: gifFailureMessage("unknown"), log: [] };
      }
      if (!r.ok) { c.setHint(r.message); return r; }
      try {
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = URL.createObjectURL(new Blob([r.bytes], { type: "image/gif" }));
        const a = document.createElement("a");
        a.href = lastUrl; a.download = fileName; a.click();
        c.setHint(gifSavedMessage({ width: r.attempt.width, height: r.attempt.height, bytes: r.bytes.length, overBudget: r.overBudget, simple: r.attempt.simple }));
        // Some phones ignore a script-started download, so the GIF is also one tap away.
        const open = document.createElement("a");
        open.href = lastUrl; open.target = "_blank"; open.rel = "noopener"; open.textContent = "Open the GIF";
        c.hintEl.append(" ", open);
      } catch (e) {
        r = { ok: false, code: "unknown", message: gifFailureMessage("unknown"), log: r.log };
        c.setHint(r.message);
      }
      return r;
    },
  };
}
