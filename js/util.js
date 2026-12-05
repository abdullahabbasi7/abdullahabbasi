import * as THREE from "three";

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Frame-rate independent exponential smoothing.
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export function dampAngle(a, b, lambda, dt) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-lambda * dt));
}
export function angleDiff(a, b) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
// Envelope that rises over `a`, holds, then falls over `b` (u in 0..1).
export const envelope = (u, a = 0.15, b = 0.2) => clamp(Math.min(u / a, (1 - u) / b), 0, 1);

export const FONT_COND = '"Barlow Condensed", "Arial Narrow", sans-serif';
export const FONT_BODY = '"Barlow", "Segoe UI", sans-serif';

/**
 * Flat text chip rendered to a canvas, used as a camera-facing sprite.
 * Solid colours rather than glow keep it readable against the light sky.
 */
export function makeLabel(text, opts = {}) {
  const {
    bg = "#1E2A36", fg = "#FBFAF7", size = 64, weight = 700, font = FONT_COND,
    padX = 0.45, padY = 0.22, height = 0.32, border = null, radius = 0,
  } = opts;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  ctx.font = `${weight} ${size}px ${font}`;
  const w = Math.ceil(ctx.measureText(text).width + size * padX * 2);
  const h = Math.ceil(size * (1 + padY * 2));
  c.width = w; c.height = h;
  ctx.font = `${weight} ${size}px ${font}`;
  if (bg) {
    ctx.fillStyle = bg;
    if (radius) { roundRect(ctx, 0, 0, w, h, radius * h); ctx.fill(); } else ctx.fillRect(0, 0, w, h);
  }
  if (border) { ctx.strokeStyle = border; ctx.lineWidth = size * 0.08; ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth); }
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, size * padX, h / 2 + size * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(height * (w / h), height, 1);
  sprite.userData.aspect = w / h;
  return sprite;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Canvas-drawn panel texture (documents, dashboards, chat bubbles). */
export function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function panel(w, h, texture, opts = {}) {
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: opts.depthWrite ?? true, opacity: opts.opacity ?? 1, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const m = o.material;
    if (m) (Array.isArray(m) ? m : [m]).forEach((mm) => { mm.map?.dispose(); mm.dispose(); });
  });
}

export const isTouch = () => window.matchMedia("(pointer: coarse)").matches;
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
