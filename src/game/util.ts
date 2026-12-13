import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const perm = new Uint8Array(512);
(() => {
  const r = mulberry32(1337);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
})();

function h2(ix: number, iy: number) {
  return perm[(perm[ix & 255] + iy) & 255] / 255;
}

export function noise2(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy);
  const b = h2(ix + 1, iy);
  const c = h2(ix, iy + 1);
  const d = h2(ix + 1, iy + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export function fbm(x: number, y: number, oct = 4) {
  let amp = 0.5;
  let f = 1;
  let s = 0;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    s += noise2(x * f, y * f) * amp;
    n += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / n;
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function smoothstep(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function angleDiff(a: number, b: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function lerpAngle(a: number, b: number, t: number) {
  return a + angleDiff(a, b) * t;
}

type V3 = [number, number, number];
export interface AddOpts {
  pos?: V3;
  rot?: V3;
  scale?: V3;
  flat?: boolean;
  jitter?: number;
  quat?: THREE.Quaternion;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Collects vertex-coloured geometry parts and merges them into one mesh geometry. */
export class GeoBuilder {
  parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, color: number | THREE.Color, o: AddOpts = {}) {
    _p.set(...(o.pos ?? [0, 0, 0]));
    _e.set(...(o.rot ?? [0, 0, 0]));
    if (o.quat) _q.copy(o.quat);
    else _q.setFromEuler(_e);
    _s.set(...(o.scale ?? [1, 1, 1]));
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    g.deleteAttribute("uv");
    let geo = g;
    if (g.index) geo = g.toNonIndexed();
    if (o.flat) geo.computeVertexNormals();
    const n = geo.attributes.position.count;
    const arr = new Float32Array(n * 3);
    _c.set(color as number);
    const j = o.jitter ?? 0;
    for (let i = 0; i < n; i++) {
      const k = j ? 1 + (Math.random() - 0.5) * j : 1;
      arr[i * 3] = _c.r * k;
      arr[i * 3 + 1] = _c.g * k;
      arr[i * 3 + 2] = _c.b * k;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    this.parts.push(geo);
    return this;
  }

  box(w: number, h: number, d: number, color: number | THREE.Color, o: AddOpts = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, o);
  }

  build() {
    if (!this.parts.length) return new THREE.BufferGeometry();
    const g = mergeGeometries(this.parts, false)!;
    g.computeBoundingSphere();
    g.computeBoundingBox();
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }
}

export const vertexMat = (opts: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.0, ...opts });

export function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function softDotTexture() {
  const c = makeCanvas(64, 64);
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.4, "rgba(255,255,255,0.6)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
