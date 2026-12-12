import * as THREE from 'three';
import { mulberry32 } from './terrain';

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function tex(c: HTMLCanvasElement, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

// tileable value noise
function pnoise(period: number, seed: number) {
  const r = mulberry32(seed);
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const m = (v: number) => ((v % period) + period) % period;
    const a = g[m(yi) * period + m(xi)], b = g[m(yi) * period + m(xi + 1)];
    const c = g[m(yi + 1) * period + m(xi)], d = g[m(yi + 1) * period + m(xi + 1)];
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
}

export function normalFromCanvas(src: HTMLCanvasElement, strength = 2) {
  const w = src.width, h = src.height;
  const ctx = src.getContext('2d')!;
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = canvas(w, h);
  const octx = out.getContext('2d')!;
  const o = octx.createImageData(w, h);
  const hv = (x: number, y: number) => d[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (hv(x + 1, y) - hv(x - 1, y)) * strength;
    const dy = (hv(x, y + 1) - hv(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    o.data[i] = (-dx / l * 0.5 + 0.5) * 255;
    o.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    o.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    o.data[i + 3] = 255;
  }
  octx.putImageData(o, 0, 0);
  return tex(out, true, false);
}

export function detailTexture() {
  const S = 512;
  const c = canvas(S);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const n1 = pnoise(8, 3), n2 = pnoise(32, 5), n3 = pnoise(128, 9);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = 0.5 * n1(x / 64, y / 64) + 0.3 * n2(x / 16, y / 16) + 0.2 * n3(x / 4, y / 4);
    const g = 120 + v * 130;
    const i = (y * S + x) * 4;
    img.data[i] = g; img.data[i + 1] = g; img.data[i + 2] = g * 0.97; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c);
}

export function wallTextures() {
  const S = 512;
  const c = canvas(S);
  const ctx = c.getContext('2d')!;
  const r = mulberry32(77);
  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(0, 0, S, S);
  const bh = 32, bw = 96;
  for (let row = 0; row < S / bh; row++) {
    for (let col = -1; col < S / bw + 1; col++) {
      const off = row % 2 ? bw / 2 : 0;
      const g = 175 + r() * 70;
      ctx.fillStyle = `rgb(${g},${g * 0.97},${g * 0.94})`;
      ctx.fillRect(col * bw + off + 4, row * bh + 4, bw - 8, bh - 8);
    }
  }
  const img = ctx.getImageData(0, 0, S, S);
  const n = pnoise(64, 11);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = 0.82 + 0.18 * n(x / 6, y / 6);
    const i = (y * S + x) * 4;
    img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k;
  }
  ctx.putImageData(img, 0, 0);
  return { map: tex(c), normal: normalFromCanvas(c, 2.2) };
}

export function roofTextures() {
  const S = 256;
  const c = canvas(S);
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < S; x++) {
    const v = 0.5 + 0.5 * Math.sin((x / S) * Math.PI * 2 * 8);
    const g = 150 + v * 90;
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(x, 0, 1, S);
  }
  const n = pnoise(32, 21);
  const img = ctx.getImageData(0, 0, S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = 0.75 + 0.25 * n(x / 8, y / 8);
    const i = (y * S + x) * 4;
    img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k;
  }
  ctx.putImageData(img, 0, 0);
  return { map: tex(c), normal: normalFromCanvas(c, 3) };
}

export function concreteTextures() {
  const S = 256;
  const c = canvas(S);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const n1 = pnoise(16, 31), n2 = pnoise(64, 33);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = 0.6 * n1(x / 16, y / 16) + 0.4 * n2(x / 4, y / 4);
    const g = 150 + v * 90;
    const i = (y * S + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { map: tex(c), normal: normalFromCanvas(c, 1.5) };
}

export function grassBladeTexture() {
  const c = canvas(128, 128);
  const ctx = c.getContext('2d')!;
  const r = mulberry32(5);
  for (let i = 0; i < 9; i++) {
    const x = 12 + r() * 104;
    const h = 60 + r() * 64;
    const lean = (r() - 0.5) * 36;
    const g = ctx.createLinearGradient(0, 128, 0, 128 - h);
    g.addColorStop(0, '#5b8a2a');
    g.addColorStop(1, '#d6f08a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - 6, 128);
    ctx.quadraticCurveTo(x, 128 - h * 0.6, x + lean, 128 - h);
    ctx.quadraticCurveTo(x + 2, 128 - h * 0.5, x + 6, 128);
    ctx.fill();
  }
  const t = tex(c, false);
  return t;
}

export function cloudTexture() {
  const S = 512;
  const c = canvas(S);
  const ctx = c.getContext('2d')!;
  const r = mulberry32(99);
  for (let i = 0; i < 38; i++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.7) * 128;
    const x = S / 2 + Math.cos(a) * d * 1.3, y = S / 2 + Math.sin(a) * d * 0.5;
    const rad = 36 + r() * 48;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return tex(c, false);
}

export function sparkTexture() {
  const c = canvas(128);
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return tex(c, false);
}

export function flashTexture() {
  const c = canvas(256);
  const ctx = c.getContext('2d')!;
  ctx.translate(128, 128);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 120);
  g.addColorStop(0, 'rgba(255,255,230,1)');
  g.addColorStop(0.25, 'rgba(255,200,80,0.9)');
  g.addColorStop(1, 'rgba(255,120,0,0)');
  ctx.fillStyle = g;
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.ellipse(0, 0, 120, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();
  return tex(c, false);
}
