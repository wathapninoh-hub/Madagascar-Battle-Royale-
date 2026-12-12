import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heightAt, mulberry32, riverDist, roadAt, POIS, poi } from './terrain';
import { wallTextures, roofTextures, concreteTextures } from './textures';

export type Col =
  | { t: 0; x0: number; x1: number; z0: number; z1: number; bot: number; top: number }
  | { t: 1; x: number; z: number; r: number; bot: number; top: number };

export class ColliderGrid {
  cell = 24;
  map = new Map<number, Col[]>();
  key(ix: number, iz: number) { return (ix + 200) * 1000 + (iz + 200); }
  add(c: Col) {
    let x0, x1, z0, z1;
    if (c.t === 0) { x0 = c.x0; x1 = c.x1; z0 = c.z0; z1 = c.z1; }
    else { x0 = c.x - c.r; x1 = c.x + c.r; z0 = c.z - c.r; z1 = c.z + c.r; }
    const a = Math.floor(x0 / this.cell), b = Math.floor(x1 / this.cell);
    const e = Math.floor(z0 / this.cell), f = Math.floor(z1 / this.cell);
    for (let i = a; i <= b; i++) for (let j = e; j <= f; j++) {
      const k = this.key(i, j);
      let arr = this.map.get(k);
      if (!arr) { arr = []; this.map.set(k, arr); }
      arr.push(c);
    }
  }
  cellAt(x: number, z: number) {
    return this.map.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
  }
  query(x: number, z: number, r: number, out: Col[] = []) {
    out.length = 0;
    const a = Math.floor((x - r) / this.cell), b = Math.floor((x + r) / this.cell);
    const e = Math.floor((z - r) / this.cell), f = Math.floor((z + r) / this.cell);
    for (let i = a; i <= b; i++) for (let j = e; j <= f; j++) {
      const arr = this.map.get(this.key(i, j));
      if (arr) for (const c of arr) out.push(c);
    }
    return out;
  }
}

export type Kind = 'wall' | 'roof' | 'plain' | 'city';
export type LootSpot = { x: number; z: number; tier: number };
export type TreeSpot = { x: number; z: number; type: string };

const UVS: Record<Kind, number> = { wall: 0.5, roof: 0.5, plain: 0.4, city: 1 / 12.8 };

export class Batch {
  geos: Record<Kind, THREE.BufferGeometry[]> = { wall: [], roof: [], plain: [], city: [] };
  fx = 0; fy = 0; fz = 0; fr = 0;
  setFrame(x: number, y: number, z: number, rot: number) { this.fx = x; this.fy = y; this.fz = z; this.fr = rot; }
  private put(kind: Kind, g: THREE.BufferGeometry, lx: number, ly: number, lz: number, rot: number) {
    const m = new THREE.Matrix4()
      .makeTranslation(this.fx, this.fy, this.fz)
      .multiply(new THREE.Matrix4().makeRotationY(this.fr))
      .multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz))
      .multiply(new THREE.Matrix4().makeRotationY(rot));
    g.applyMatrix4(m);
    const ng = g.index ? g.toNonIndexed() : g;
    this.geos[kind].push(ng);
  }
  private colorize(g: THREE.BufferGeometry, color: number, ao: boolean, h: number) {
    const c = new THREE.Color(color);
    const pos = g.getAttribute('position');
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = ao ? 0.7 + 0.3 * Math.min(1, Math.max(0, (y + h * 0.0 + (h / 2 - 0.0)) / Math.max(h, 0.001) * 1.0)) : 1;
      arr[i * 3] = c.r * k; arr[i * 3 + 1] = c.g * k; arr[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  box(kind: Kind, lx: number, ly: number, lz: number, w: number, h: number, d: number, color: number, rot = 0, ao = true) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv');
    const s = UVS[kind];
    const sc = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * sc[f][0] * s, uv.getY(i) * sc[f][1] * s);
    }
    this.colorize(g, color, ao, h);
    this.put(kind, g, lx, ly + h / 2, lz, rot);
  }
  cyl(kind: Kind, lx: number, ly: number, lz: number, r: number, h: number, color: number, seg = 10, rTop = r) {
    const g = new THREE.CylinderGeometry(rTop, r, h, seg);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 2.5, uv.getY(i) * h * 0.5);
    this.colorize(g, color, true, h);
    this.put(kind, g, lx, ly + h / 2, lz, 0);
  }
  cone(kind: Kind, lx: number, ly: number, lz: number, r: number, h: number, color: number, seg = 8) {
    const g = new THREE.ConeGeometry(r, h, seg);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 3, uv.getY(i) * h);
    this.colorize(g, color, false, h);
    this.put(kind, g, lx, ly + h / 2, lz, 0);
  }
  gable(kind: Kind, lx: number, ly: number, lz: number, w: number, h: number, d: number, color: number, rot = 0) {
    const P = [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [0, h, -d / 2], [-w / 2, 0, d / 2], [w / 2, 0, d / 2], [0, h, d / 2]];
    const tris = [[0, 2, 1], [3, 4, 5], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 4], [0, 1, 4], [0, 4, 3]];
    const pos: number[] = [], uvs: number[] = [];
    for (const t of tris) for (const i of t) {
      pos.push(...P[i]);
      uvs.push((P[i][2] + d / 2) * 0.5, (P[i][0] + w / 2 + P[i][1]) * 0.5);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    const c = new THREE.Color(color);
    const col: number[] = [];
    for (let i = 0; i < pos.length / 3; i++) { const k = 0.8 + 0.2 * (pos[i * 3 + 1] / h); col.push(c.r * k, c.g * k, c.b * k); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.put(kind, g, lx, ly, lz, rot);
  }
  build(): THREE.Group {
    const group = new THREE.Group();
    const wall = wallTextures(), roof = roofTextures(), conc = concreteTextures();
    // city facade texture with windows
    const fac = facadeTextures();
    const mats: Record<Kind, THREE.MeshStandardMaterial> = {
      wall: new THREE.MeshStandardMaterial({ vertexColors: true, map: wall.map, normalMap: wall.normal, roughness: 0.92, metalness: 0 }),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, map: roof.map, normalMap: roof.normal, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide }),
      plain: new THREE.MeshStandardMaterial({ vertexColors: true, map: conc.map, normalMap: conc.normal, roughness: 0.85, metalness: 0.05 }),
      city: new THREE.MeshStandardMaterial({ vertexColors: true, map: fac.map, emissiveMap: fac.emissive, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.8, metalness: 0.05 }),
    };
    (this as any).cityMat = mats.city;
    for (const k of Object.keys(this.geos) as Kind[]) {
      if (!this.geos[k].length) continue;
      const geo = mergeGeometries(this.geos[k], false)!;
      const mesh = new THREE.Mesh(geo, mats[k]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

function facadeTextures() {
  const S = 512;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const a = mk(), b = mk();
  const x = a.getContext('2d')!, y = b.getContext('2d')!;
  const r = mulberry32(404);
  x.fillStyle = '#d8d4cc'; x.fillRect(0, 0, S, S);
  y.fillStyle = '#000'; y.fillRect(0, 0, S, S);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const px = j * 128, py = i * 128;
    x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(px, py + 120, 128, 8);
    x.fillStyle = '#3a4a5a'; x.fillRect(px + 30, py + 28, 68, 70);
    x.fillStyle = '#9bb5c9'; x.fillRect(px + 34, py + 32, 60, 30);
    x.fillStyle = '#e9e5dc'; x.fillRect(px + 62, py + 28, 4, 70);
    x.fillRect(px + 30, py + 62, 68, 4);
    if (r() < 0.45) { y.fillStyle = r() < 0.5 ? '#ffcf80' : '#ffe9b0'; y.fillRect(px + 34, py + 32, 28, 30); y.fillRect(px + 66, py + 66, 28, 28); }
  }
  const t = (c: HTMLCanvasElement, srgb: boolean) => {
    const tx = new THREE.CanvasTexture(c);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = 4;
    tx.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return tx;
  };
  return { map: t(a, true), emissive: t(b, true) };
}

export type BuildCtx = {
  batch: Batch; cols: ColliderGrid; loot: LootSpot[]; trees: TreeSpot[];
  footprints: { x: number; z: number; w: number; d: number }[];
  rng: () => number;
};
const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length) % a.length];

function boxCol(c: BuildCtx, x: number, z: number, w: number, d: number, rot: number, y0: number, y1: number) {
  const odd = rot % 2 === 1;
  const hw = (odd ? d : w) / 2, hd = (odd ? w : d) / 2;
  c.cols.add({ t: 0, x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, bot: y0, top: y1 });
  c.footprints.push({ x, z, w: hw * 2, d: hd * 2 });
}
const fwd = (x: number, z: number, rot: number, dist: number): [number, number] => {
  const a = rot * Math.PI / 2;
  return [x + Math.sin(a) * dist, z + Math.cos(a) * dist];
};
function free(c: BuildCtx, x: number, z: number, pad: number) {
  for (const f of c.footprints) if (Math.abs(f.x - x) < f.w / 2 + pad && Math.abs(f.z - z) < f.d / 2 + pad) return false;
  return true;
}

export function house(c: BuildCtx, x: number, z: number, rot: number, tier = 0) {
  const r = c.rng, b = c.batch, y = heightAt(x, z);
  b.setFrame(x, y, z, rot * Math.PI / 2);
  const W = 4.4 + r() * 1.2, D = 5.6 + r() * 1.6, fl = 2.7;
  const brick = pick(r, [0xa4472b, 0x9a4a2e, 0xb5683f, 0xb08050, 0xc9a36a, 0x93503a]);
  const tin = r() < 0.6;
  const roofCol = tin ? pick(r, [0x8c4a34, 0x6e7479, 0x9a5a3a, 0x7a3b2b]) : 0x8b6d3a;
  b.box('wall', 0, -0.5, 0, W, fl * 2 + 0.5, D, brick);
  b.box('plain', 0, fl - 0.08, 0, W + 0.14, 0.18, D + 0.14, 0xe6dbbf);
  b.box('plain', 0, -0.2, 0, W + 0.2, 0.5, D + 0.2, 0x8d8579);
  // veranda + balcony
  const vz = D / 2 + 0.75;
  b.box('plain', 0, fl - 0.1, vz, W, 0.16, 1.5, 0x6b4a2c);
  for (const sx of [-1, 1]) {
    b.box('plain', sx * (W / 2 - 0.1), 0, D / 2 + 1.35, 0.14, fl * 2, 0.14, 0x5b3d24);
    b.box('plain', sx * (W / 2 - 0.1), fl, D / 2 + 1.35, 0.1, 0.1, 1.4, 0x5b3d24);
  }
  b.box('plain', 0, fl + 0.85, D / 2 + 1.35, W - 0.1, 0.07, 0.07, 0x5b3d24);
  b.box('plain', 0, fl + 0.4, D / 2 + 1.35, W - 0.1, 0.06, 0.06, 0x5b3d24);
  b.box('plain', 0, 0.7, D / 2 + 1.35, W - 0.1, 0.07, 0.07, 0x5b3d24);
  // roof
  b.gable('roof', 0, fl * 2, 0.7, W + 1.3, 2.5 + r() * 0.5, D + 2.6, roofCol);
  b.box('wall', W * 0.25, fl * 2 + 1.0, -D * 0.2, 0.5, 1.8, 0.5, 0x8a8076);
  // door + windows
  b.box('plain', 0, 0, D / 2 + 0.03, 1.0, 2.0, 0.1, 0x3b2616);
  for (const sx of [-1, 1]) for (let f = 0; f < 2; f++) {
    const wy = f * fl + 1.0;
    if (!(f === 0 && sx === 0)) {
      b.box('plain', sx * W * 0.3, wy, D / 2 + 0.03, 0.95, 1.2, 0.08, 0x4f86a8);
      b.box('plain', sx * W * 0.3, wy + 0.1, D / 2 + 0.06, 0.65, 0.9, 0.08, 0x1f2326);
    }
    for (const sz of [-1, 1]) {
      b.box('plain', sx * (W / 2 + 0.02), wy, sz * D * 0.2, 0.08, 1.2, 0.95, 0x4f86a8);
      b.box('plain', sx * (W / 2 + 0.05), wy + 0.1, sz * D * 0.2, 0.08, 0.9, 0.65, 0x1f2326);
    }
  }
  boxCol(c, x, z, W, D, rot, y - 1, y + fl * 2 + 1);
  const [lx, lz] = fwd(x, z, rot, D / 2 + 3.2);
  c.loot.push({ x: lx, z: lz, tier });
  if (r() < 0.4) { const [ox, oz] = fwd(x, z, rot, -D / 2 - 2.5); c.loot.push({ x: ox, z: oz, tier }); }
}

function hut(c: BuildCtx, x: number, z: number) {
  const r = c.rng, b = c.batch, y = heightAt(x, z);
  b.setFrame(x, y, z, 0);
  const rad = 1.6 + r() * 0.5;
  b.cyl('wall', 0, -0.3, 0, rad, 2.5, pick(r, [0xb08a5a, 0xa87c50, 0xc09a68]), 9);
  b.cone('roof', 0, 2.2, 0, rad + 0.7, 1.9, 0x8b6d3a, 9);
  b.box('plain', 0, 0, rad - 0.02, 0.8, 1.6, 0.1, 0x3b2616);
  c.cols.add({ t: 1, x, z, r: rad, bot: y - 1, top: y + 3 });
  c.footprints.push({ x, z, w: rad * 2, d: rad * 2 });
  c.loot.push({ x: x + 2.8, z: z + 2.2, tier: 0 });
}

function granary(c: BuildCtx, x: number, z: number) {
  const b = c.batch, y = heightAt(x, z);
  b.setFrame(x, y, z, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('plain', sx * 1.0, 0, sz * 1.0, 0.2, 1.2, 0.2, 0x5b3d24);
  b.box('wall', 0, 1.2, 0, 2.6, 1.6, 2.6, 0xb08a5a);
  b.gable('roof', 0, 2.8, 0, 3.4, 1.3, 3.4, 0x8b6d3a);
  boxCol(c, x, z, 2.6, 2.6, 0, y, y + 4);
}

function fence(c: BuildCtx, x: number, z: number, len: number, rot: number) {
  const b = c.batch, y = heightAt(x, z);
  b.setFrame(x, y, z, rot * Math.PI / 2);
  b.box('plain', 0, 0.6, 0, len, 0.08, 0.08, 0x6b4a2c);
  b.box('plain', 0, 1.0, 0, len, 0.08, 0.08, 0x6b4a2c);
  for (let i = 0; i <= len; i += 2) b.box('plain', -len / 2 + i, 0, 0, 0.1, 1.2, 0.1, 0x5b3d24);
}

export function village(c: BuildCtx, id: string) {
  const p = poi(id), r = c.rng;
  let placed = 0, tries = 0;
  const target = 10 + Math.floor(r() * 4);
  while (placed < target && tries < 300) {
    tries++;
    const a = r() * Math.PI * 2, d = 10 + Math.sqrt(r()) * (p.r - 12);
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (!free(c, x, z, 4.5) || riverDist(x, z) < 22) continue;
    // face the village centre
    const ang = Math.atan2(p.x - x, p.z - z);
    const rot = ((Math.round(ang / (Math.PI / 2)) % 4) + 4) % 4;
    house(c, x, z, rot, 0);
    placed++;
  }
  for (let i = 0; i < 6; i++) {
    for (let t = 0; t < 20; t++) {
      const a = r() * Math.PI * 2, d = 8 + r() * (p.r - 6);
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (!free(c, x, z, 3.5) || riverDist(x, z) < 20) continue;
      if (i % 3 === 2) granary(c, x, z); else hut(c, x, z);
      break;
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = r() * Math.PI * 2, d = 20 + r() * 25;
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (free(c, x, z, 4)) fence(c, x, z, 8 + r() * 6, Math.floor(r() * 2));
  }
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2, d = 6 + r() * (p.r + 10);
    c.trees.push({ x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, type: r() < 0.65 ? 'palm' : 'mango' });
  }
  // village centre loot
  c.loot.push({ x: p.x + 3, z: p.z + 2, tier: 1 });
}

function tower(c: BuildCtx, x: number, z: number, w: number, d: number, floors: number, color: number) {
  const b = c.batch, y = heightAt(x, z), h = floors * 3.2;
  b.setFrame(x, y, z, 0);
  b.box('city', 0, -0.5, 0, w, h + 0.5, d, color);
  b.box('plain', 0, h, 0, w + 0.5, 0.5, d + 0.5, 0x77746d);
  const r = c.rng;
  if (r() < 0.6) b.cyl('plain', w * 0.2, h + 0.5, d * 0.2, 1.0, 1.6, 0x3d5870, 8);
  if (r() < 0.5) b.box('plain', -w * 0.2, h + 0.5, -d * 0.1, 2.4, 2.2, 2.4, 0x8a867e);
  if (floors >= 6 && r() < 0.5) b.cyl('plain', 0, h + 0.5, 0, 0.12, 6, 0xaa2222, 5);
  boxCol(c, x, z, w, d, 0, y - 1, y + h + 0.5);
}

function rova(c: BuildCtx, x: number, z: number) {
  const b = c.batch, y = heightAt(x, z) + 2;
  b.setFrame(x, y, z, 0);
  b.box('plain', 0, -14, 0, 42, 14.6, 42, 0x8d8272);
  b.box('plain', 0, 0.6, 0, 40, 0.4, 40, 0x9c9a8d);
  b.box('wall', 0, 1, 0, 26, 7, 11, 0xd6c5a0);
  b.box('plain', 0, 1, 5.6, 26.4, 0.5, 0.5, 0xe8dcc0);
  b.gable('roof', 0, 8, 0, 28, 7, 13, 0x6a3a28);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box('wall', sx * 17, 1, sz * 17, 6, 9, 6, 0xa89a7c);
    b.gable('roof', sx * 17, 10, sz * 17, 7, 3.4, 7, 0x6a3a28);
    c.cols.add({ t: 0, x0: x + sx * 17 - 3, x1: x + sx * 17 + 3, z0: z + sz * 17 - 3, z1: z + sz * 17 + 3, bot: y - 1, top: y + 10 });
  }
  b.box('plain', 0, 1, -20, 40, 2.2, 0.8, 0x8d8272);
  b.box('plain', -20, 1, 0, 0.8, 2.2, 40, 0x8d8272);
  b.box('plain', 20, 1, 0, 0.8, 2.2, 40, 0x8d8272);
  b.box('plain', -11, 1, 20, 18, 2.2, 0.8, 0x8d8272);
  b.box('plain', 11, 1, 20, 18, 2.2, 0.8, 0x8d8272);
  b.cyl('plain', 0, 8, 0, 0.1, 12, 0xcccccc, 5);
  const cl = (x0: number, x1: number, z0: number, z1: number) => c.cols.add({ t: 0, x0, x1, z0, z1, bot: y - 1, top: y + 3.4 });
  cl(x - 20.4, x + 20.4, z - 20.4, z - 19.6);
  cl(x - 20.4, x - 19.6, z - 20.4, z + 20.4);
  cl(x + 19.6, x + 20.4, z - 20.4, z + 20.4);
  cl(x - 20, x - 2, z + 19.6, z + 20.4);
  cl(x + 2, x + 20, z + 19.6, z + 20.4);
  c.cols.add({ t: 0, x0: x - 13, x1: x + 13, z0: z - 5.5, z1: z + 5.5, bot: y - 1, top: y + 15 });
  c.footprints.push({ x, z, w: 44, d: 44 });
  c.loot.push({ x: x, z: z + 12, tier: 3 }, { x: x - 8, z: z + 14, tier: 3 }, { x: x + 8, z: z + 14, tier: 3 });
}

export function city(c: BuildCtx) {
  const p = POIS[0], r = c.rng, P = 46;
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
    const bx = p.x + i * P, bz = p.z + j * P;
    const dist = Math.hypot(i * P, j * P);
    if (dist > 128) continue;
    if (i === 1 && j === -1) { rova(c, bx, bz); continue; }
    const pal = [0xe8c9b0, 0xf0d8a8, 0xd9a58e, 0xc8d5c0, 0xe9e1d3, 0xb7c4d4, 0xd8b6c0, 0xcfa35f];
    for (const lx of [-1, 1]) for (const lz of [-1, 1]) {
      const x = bx + lx * 8.5, z = bz + lz * 8.5;
      if (dist > 92) {
        for (const ox of [-3.5, 3.5]) {
          const hx = x + ox * 1.2, hz = z;
          if (r() < 0.8 && free(c, hx, hz, 1)) house(c, hx, hz, Math.floor(r() * 4), 1);
        }
        continue;
      }
      const near = 1 - dist / 100;
      const floors = Math.max(2, Math.round(2 + near * 6 * r() + r() * 2));
      const w = 11 + r() * 3, d = 11 + r() * 3;
      tower(c, x, z, w, d, floors, pick(r, pal));
      if (r() < 0.55) c.loot.push({ x: x + (lx > 0 ? w / 2 + 2.5 : -w / 2 - 2.5), z, tier: 2 });
    }
  }
  for (let k = 0; k < 10; k++) {
    const a = r() * 6.28, d = 20 + r() * 80;
    c.loot.push({ x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, tier: 2 });
  }
}

export function military(c: BuildCtx, id: string) {
  const p = poi(id), r = c.rng, b = c.batch;
  const y0 = heightAt(p.x, p.z);
  const wallC = 0x8d8a82, olive = 0x5a6247, rust = 0x7a4a2e;
  const HX = 55, HZ = 48;
  // perimeter wall (some sections collapsed)
  const seg = 9;
  const wallSeg = (x: number, z: number, along: 'x' | 'z') => {
    if (r() < 0.22) return;
    const w = along === 'x' ? seg : 0.5, d = along === 'x' ? 0.5 : seg;
    b.setFrame(x, y0, z, 0);
    b.box('plain', 0, -0.3, 0, w, 2.8, d, wallC);
    c.cols.add({ t: 0, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, bot: y0 - 1, top: y0 + 2.5 });
  };
  for (let x = -HX; x < HX; x += seg) {
    wallSeg(p.x + x + seg / 2, p.z - HZ, 'x');
    if (Math.abs(x + seg / 2) > 10) wallSeg(p.x + x + seg / 2, p.z + HZ, 'x');
  }
  for (let z = -HZ; z < HZ; z += seg) {
    wallSeg(p.x - HX, p.z + z + seg / 2, 'z');
    wallSeg(p.x + HX, p.z + z + seg / 2, 'z');
  }
  const bld = (x: number, z: number, w: number, d: number, h: number, col: number, roofCol: number, gab: boolean, tier = 2) => {
    const X = p.x + x, Z = p.z + z, y = heightAt(X, Z);
    b.setFrame(X, y, Z, 0);
    b.box('plain', 0, -0.4, 0, w, h + 0.4, d, col);
    if (gab) b.gable('roof', 0, h, 0, w + 1, 2.2, d + 1, roofCol, 0);
    else b.box('plain', 0, h, 0, w + 0.4, 0.4, d + 0.4, 0x6e6c66);
    for (let i = -w / 2 + 3; i < w / 2 - 1; i += 4) b.box('plain', i, 1.4, d / 2 + 0.02, 1.1, 1.0, 0.06, 0x1f2326);
    b.box('plain', 0, 0, d / 2 + 0.03, 1.6, 2.2, 0.1, 0x3a3a34);
    boxCol(c, X, Z, w, d, 0, y - 1, y + h + 1);
    c.loot.push({ x: X, z: Z + d / 2 + 2.5, tier }, { x: X + w / 2 + 2.5, z: Z, tier });
  };
  bld(-8, -8, 22, 12, 4.5, 0x9a978d, 0x555a50, false, 3);
  bld(-35, -30, 24, 8, 3.6, olive, 0x6e7479, true);
  bld(-35, -12, 24, 8, 3.6, olive, 0x6e7479, true);
  bld(30, -28, 18, 14, 6, 0x7f8a7a, 0x6e7479, true);
  bld(30, 10, 22, 9, 3.6, olive, 0x7a3b2b, true);
  bld(-30, 22, 14, 10, 3.6, 0x8a8f7e, 0x555a50, false);
  // watch towers
  for (const [tx, tz] of [[-HX + 6, -HZ + 6], [HX - 6, -HZ + 6], [-HX + 6, HZ - 6], [HX - 6, HZ - 6]]) {
    const X = p.x + tx, Z = p.z + tz, y = heightAt(X, Z);
    b.setFrame(X, y, Z, 0);
    b.box('plain', 0, -0.4, 0, 3.2, 8.4, 3.2, 0x7f7d75);
    b.box('plain', 0, 8, 0, 5, 0.4, 5, 0x6e6c66);
    b.box('plain', 0, 8.4, 0, 4.2, 2.4, 4.2, olive);
    b.box('plain', 0, 9.2, 2.12, 3.4, 0.9, 0.1, 0x1a1c1a);
    b.box('plain', 0, 10.8, 0, 5.4, 0.35, 5.4, 0x4a4f44);
    boxCol(c, X, Z, 3.2, 3.2, 0, y - 1, y + 11);
    c.loot.push({ x: X + 3.5, z: Z, tier: 3 });
  }
  // containers
  const cc = [0xb5502a, 0x2f5f8f, 0x5a7a3a, 0xc9a02e, 0x8a3a2a];
  for (let i = 0; i < 9; i++) {
    const X = p.x - 20 + (i % 3) * 7 + (r() - 0.5) * 2 + 40, Z = p.z + 34 + Math.floor(i / 3) * 3.2 - 12;
    const y = heightAt(X, Z), rot = i % 2;
    if (!free(c, X, Z, 0.5)) continue;
    b.setFrame(X, y, Z, rot * Math.PI / 2);
    b.box('plain', 0, 0, 0, 2.4, 2.6, 6, pick(r, cc));
    if (r() < 0.5) b.box('plain', 0, 2.6, 0, 2.4, 2.6, 6, pick(r, cc));
    boxCol(c, X, Z, 2.4, 6, rot, y, y + (r() < 0.5 ? 5.2 : 2.6));
  }
  // sandbag walls + bunkers
  for (let i = 0; i < 8; i++) {
    const X = p.x + (r() - 0.5) * 80, Z = p.z + (r() - 0.5) * 70, y = heightAt(X, Z);
    if (!free(c, X, Z, 3)) continue;
    const rot = Math.floor(r() * 2);
    b.setFrame(X, y, Z, rot * Math.PI / 2);
    b.box('plain', 0, -0.2, 0, 4.5, 1.3, 0.9, 0x9a8a62);
    boxCol(c, X, Z, 4.5, 0.9, rot, y - 1, y + 1.1);
    c.loot.push({ x: X + 2, z: Z + 2, tier: 1 });
  }
  for (let i = 0; i < 2; i++) {
    const X = p.x + (i ? 42 : -42), Z = p.z + 30, y = heightAt(X, Z);
    b.setFrame(X, y, Z, 0);
    b.box('plain', 0, -0.4, 0, 7, 3.2, 6, 0x7f7d75);
    b.box('plain', 0, 2.8, 0, 7.6, 0.6, 6.6, 0x6a6862);
    b.box('plain', 0, 1.3, 3.02, 3.6, 0.5, 0.1, 0x111);
    boxCol(c, X, Z, 7, 6, 0, y - 1, y + 3.4);
    c.loot.push({ x: X, z: Z - 5, tier: 3 });
  }
  // burnt vehicles
  for (let i = 0; i < 3; i++) {
    const X = p.x + (r() - 0.5) * 60, Z = p.z + (r() - 0.5) * 40, y = heightAt(X, Z);
    if (!free(c, X, Z, 3)) continue;
    b.setFrame(X, y, Z, Math.floor(r() * 4) * Math.PI / 2);
    b.box('plain', 0, 0.5, 0, 2.2, 0.9, 5, rust);
    b.box('plain', 0, 1.4, 1.3, 2.1, 1.2, 1.8, 0x2a2623);
    b.box('plain', 0, 1.4, -0.9, 2.0, 0.6, 2.6, 0x3a3328);
    boxCol(c, X, Z, 2.2, 5, 0, y, y + 2.3);
    c.loot.push({ x: X + 2.5, z: Z, tier: 2 });
  }
}

export function rangeSite(c: BuildCtx) {
  const p = poi('range'), b = c.batch;
  const y = heightAt(p.x, p.z);
  const fz = p.z + 38;
  b.setFrame(p.x, y, fz, 0);
  // roofed firing shelter
  b.box('plain', 0, 0, 3, 46, 0.3, 4, 0x77746d);
  for (const sx of [-22, -8, 8, 22]) b.box('plain', sx, 0, 4.2, 0.4, 3.2, 0.4, 0x5b3d24);
  b.box('roof', 0, 3.2, 3.2, 48, 0.2, 6, 0x6e7479);
  b.box('plain', 0, 0, 5.2, 46, 1.0, 0.3, 0x8d8579);
  // back berm
  b.setFrame(p.x, y, p.z - 52, 0);
  b.box('plain', 0, -2, 0, 56, 7, 3, 0x6a5a3a);
  c.cols.add({ t: 0, x0: p.x - 28, x1: p.x + 28, z0: p.z - 53.5, z1: p.z - 50.5, bot: y - 3, top: y + 5 });
  // office
  const X = p.x + 42, Z = p.z + 40, yy = heightAt(X, Z);
  b.setFrame(X, yy, Z, 0);
  b.box('wall', 0, -0.4, 0, 7, 3.4, 5, 0xc9b38a);
  b.gable('roof', 0, 3, 0, 8, 1.8, 6, 0x6e7479);
  boxCol(c, X, Z, 7, 5, 0, yy - 1, yy + 4);
  c.loot.push({ x: X - 5, z: Z, tier: 1 }, { x: p.x, z: fz + 3, tier: 1 });
}

export function buildTown(c: BuildCtx) {
  for (const p of POIS) {
    if (p.kind === 'village') village(c, p.id);
    else if (p.kind === 'military') military(c, p.id);
    else if (p.kind === 'rice') {
      const r = c.rng;
      for (let i = 0; i < 2; i++) {
        const a = r() * 6.28, d = p.r * (0.85 + r() * 0.3);
        const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        if (free(c, x, z, 4) && riverDist(x, z) > 20 && !roadAt(x, z)) hut(c, x, z);
      }
    }
  }
  city(c);
  rangeSite(c);
}
