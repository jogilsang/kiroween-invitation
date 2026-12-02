// app/avatar.js — profile-picture (avatar) export helpers. UI only (R86, R87).
// The engine draws the circle; this file rasterizes it to a transparent PNG and
// tells the page when to show the round preview. No time, no randomness.

export const AVATAR_FORMAT = "avatar";
export const AVATAR_PX = 1024;

/** @param {string} format */
export const isAvatar = (format) => format === AVATAR_FORMAT;

/** Preview box for a format: avatars get a round, border-less preview on a checkerboard. */
export function previewBox(format) {
  return isAvatar(format) ? { className: "art avatar", maxWidth: "360px" } : null;
}

/** @param {{year:number,mood:string,palette:string}} cfg */
export const avatarFileName = (cfg) => `kiroween-${cfg.year}-ghost-${cfg.mood}-${cfg.palette}-avatar.png`;

/**
 * Rasterize an avatar SVG string to a 1024x1024 PNG with a transparent outside.
 * @param {string} svg
 * @returns {Promise<{ blob: Blob, canvas: HTMLCanvasElement }>}
 */
export function avatarToPng(svg) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_PX; canvas.height = AVATAR_PX;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, AVATAR_PX, AVATAR_PX); // keep alpha: no background fill
      ctx.drawImage(img, 0, 0, AVATAR_PX, AVATAR_PX);
      URL.revokeObjectURL(url);
      canvas.toBlob((blob) => (blob ? resolve({ blob, canvas }) : reject(new Error("PNG encoding failed"))), "image/png");
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("could not draw the avatar")); };
    img.src = url;
  });
}
