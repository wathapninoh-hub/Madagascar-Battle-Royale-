import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { forestAt, heightAt, mulberry32, riverDist, roadAt, slopeAt, ROADS, POIS, WW, WD, ZONES } from './terrain';
import { ColliderGrid, TreeSpot } from './buildings';
import { grassBladeTexture } from './textures';

const CH = 100;
type Part = { geo: THREE.BufferGeometry; mat: THREE.Material; colored: boolean };
type TType = { name: string; near: Part[]; far: Part[]; collider: number; ctop: number };

function shade(g: THREE.BufferGeometry, y0: number, y1: number, lo = 0.5, noise = 0.12) {
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 12.9 + z * 78.2 + y * 37.7) * 43758.5;
    const k = lo + (1 - lo) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0))) + (n - Math.floor(n) - 0.5) * noise;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const clean = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k);
  return n;
};

function frond(phi: number, bx: number, by: number, bz: number) {
  const segs = 5, pos: number[] = [], col: number[] = [], idx: number[] = [];
  const dx = Math.cos(phi), dz = Math.sin(phi), px = -dz, pz = dx;
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const out = 3.8 * s, y = 1.5 * s - 1.9 * s * s + 0.2;
    const w = 0.07 + 0.55 * Math.pow(Math.sin(Math.PI * Math.min(1, s * 0.95 + 0.05)), 0.8);
    for (const sg of [-1, 1]) {
      pos.push(bx + dx * out + px * w * sg, by + y - Math.abs(sg) * w * 0.25, bz + dz * out + pz * w * sg);
      const k = 0.6 + 0.4 * s; col.push(k, k, k);
    }
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
  return clean(g);
}

function buildTypes() {
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 1 });
  const bark = new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 });
  const palmMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  const T: Record<string, TType> = {};

  const blobs = (sets: number[][], detail: number) => mergeGeometries(sets.map(([x, y, z, r, sy]) => {
    const g = new THREE.IcosahedronGeometry(r, detail).scale(1, sy, 1).translate(x, y, z);
    return clean(shade(g, 3.5, 9.5, 0.45));
  }))!;
  T.broadleaf = {
    name: 'broadleaf', collider: 0.45, ctop: 9,
    near: [
      { geo: clean(new THREE.CylinderGeometry(0.2, 0.38, 5.6, 6).translate(0, 2.8, 0)), mat: trunkMat, colored: false },
      { geo: blobs([[0, 6.4, 0, 2.9, 0.85], [1.8, 5.6, 0.7, 2.1, 0.85], [-1.6, 5.8, -0.9, 2.3, 0.85], [0.2, 7.9, -0.4, 1.9, 0.85]], 1), mat: leafMat, colored: true },
    ],
    far: [{ geo: clean(shade(new THREE.OctahedronGeometry(4.2, 0).scale(1, 0.75, 1).translate(0, 6.6, 0), 3.5, 9.5, 0.55)), mat: leafMat, colored: true }],
  };
  const cone = (r: number, h: number, y: number) => clean(shade(new THREE.ConeGeometry(r, h, 7).translate(0, y + h / 2, 0), y, y + h, 0.4));
  T.pine = {
    name: 'pine', collider: 0.4, ctop: 10,
    near: [
      { geo: clean(new THREE.CylinderGeometry(0.2, 0.35, 4.2, 6).translate(0, 2.1, 0)), mat: trunkMat, colored: false },
      { geo: mergeGeometries([cone(3.0, 4.6, 2.8), cone(2.3, 4.0, 5.2), cone(1.5, 3.4, 7.8)])!, mat: leafMat, colored: true },
    ],
    far: [{ geo: cone(2.6, 9.5, 2.8), mat: leafMat, colored: true }],
  };
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, 4.2, 0.1), new THREE.Vector3(1.3, 8.0, 0.4));
  const palmCrown = mergeGeometries(Array.from({ length: 9 }, (_, i) => frond(i * 0.698 + (i % 2) * 0.2, 1.3, 8.0, 0.4)))!;
  T.palm = {
    name: 'palm', collider: 0.3, ctop: 9,
    near: [
      { geo: clean(new THREE.TubeGeometry(curve, 6, 0.24, 5)), mat: bark, colored: false },
      { geo: palmCrown, mat: palmMat, colored: true },
    ],
    far: [{ geo: palmCrown, mat: palmMat, colored: true }],
  };
  const lathe = new THREE.LatheGeometry([[1.25, 0], [1.9, 0.8], [1.85, 3], [1.4, 6], [1.15, 9], [1.0, 11.5], [0.8, 12.6]].map(([r, y]) => new THREE.Vector2(r, y)), 8);
  const baoCrown = mergeGeometries([[0, 13.2, 0], [2.2, 12.8, 0.4], [-2.2, 12.6, -0.6], [0.6, 13, 2.3], [-0.8, 12.8, -2.2]].map(([x, y, z]) =>
    clean(shade(new THREE.IcosahedronGeometry(1.9, 0).scale(1.2, 0.5, 1.2).translate(x, y, z), 12, 14, 0.5))))!;
  T.baobab = {
    name: 'baobab', collider: 1.8, ctop: 13,
    near: [{ geo: clean(lathe), mat: bark, colored: false }, { geo: baoCrown, mat: leafMat, colored: true }],
    far: [{ geo: clean(lathe), mat: bark, colored: false }, { geo: baoCrown, mat: leafMat, colored: true }],
  };
  const rockG = new THREE.IcosahedronGeometry(1, 0);
  const rp = rockG.getAttribute('position');
  for (let i = 0; i < rp.count; i++) {
    const n = Math.sin(rp.getX(i) * 91.7 + rp.getY(i) * 31.3 + rp.getZ(i) * 57.1) * 43758.5;
    const k = 0.78 + (n - Math.floor(n)) * 0.4;
    rp.setXYZ(i, rp.getX(i) * k, rp.getY(i) * k * 0.8, rp.getZ(i) * k);
  }
  rockG.computeVertexNormals();
  T.rock = {
    name: 'rock', collider: 0.8, ctop: 2.5,
    near: [{ geo: clean(rockG), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), colored: true }],
    far: [{ geo: clean(rockG), mat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), colored: true }],
  };
  return T;
}

type Inst = { x: number; y: number; z: number; rot: number; s: number; sy: number; c: THREE.Color };
type Chunk = { cx: number; cz: number; x: number; z: number; group: THREE.Group; near: THREE.Group; far: THREE.Group };

export class Vegetation {
  group = new THREE.Group();
  chunks: Chunk[] = [];
  types = buildTypes();
  grass: GrassField;
  uTime = { value: 0 };
  constructor(public scene: THREE.Scene, public cols: ColliderGrid) {
    scene.add(this.group);
    this.grass = new GrassField(scene, cols, this.uTime);
  }

  async build(extra: TreeSpot[], progress: (p: number) => void) {
    const buckets = new Map<string, Record<string, Inst[]>>();
    const add = (type: string, x: number, z: number, s: number, c: THREE.Color) => {
      const cx = Math.floor((x + WW / 2) / CH), cz = Math.floor((z + WD / 2) / CH);
      if (cx < 0 || cz < 0 || cx >= WW / CH || cz >= WD / CH) return;
      const k = cx + ',' + cz;
      let b = buckets.get(k);
      if (!b) { b = {}; buckets.set(k, b); }
      (b[type] ||= []).push({ x, y: heightAt(x, z), z, rot: Math.random() * 6.28, s, sy: 1, c });
      const T = this.types[type];
      this.cols.add({ t: 1, x, z, r: T.collider * Math.max(0.8, s), bot: heightAt(x, z) - 1, top: heightAt(x, z) + T.ctop * s });
    };
    const col = new THREE.Color();
    const treeColor = (type: string, r: () => number, dry = false) => {
      if (type === 'pine') return col.clone().setHSL(0.36 + r() * 0.04, 0.45, 0.17 + r() * 0.06);
      if (type === 'palm') return col.clone().setHSL(0.24 + r() * 0.05, 0.6, 0.3 + r() * 0.08);
      if (type === 'rock') return col.clone().setHSL(0.08 + r() * 0.04, 0.08, 0.32 + r() * 0.2);
      if (dry) return col.clone().setHSL(0.19 + r() * 0.05, 0.45, 0.25 + r() * 0.07);
      return col.clone().setHSL(0.27 + r() * 0.07, 0.5, 0.2 + r() * 0.1);
    };
    const rngAll = mulberry32(2024);
    const nx = WW / CH, nz = WD / CH;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const r = mulberry32(1000 + i * 31 + j * 977);
        for (let a = 0; a < 260; a++) {
          const x = -WW / 2 + (i + r()) * CH, z = -WD / 2 + (j + r()) * CH;
          const h = heightAt(x, z);
          if (h < 1.8 || h > 95) continue;
          const d = forestAt(x, z);
          let scatter = false;
          if (r() > d * d) {
            // sparse scattered trees on open land
            if (d > 0 || r() > 0.025) continue;
            scatter = true;
          }
          if (slopeAt(x, z) > 0.9) continue;
          if (riverDist(x, z) < 16) continue;
          let type = 'broadleaf';
          const q = r();
          const west = x < -90;
          if (h < 7 && q < 0.7) type = 'palm';
          else if (h > 36 && q < 0.8) type = 'pine';
          else if (west && q < 0.07) type = 'baobab';
          else if (!west && q < 0.12) type = 'palm';
          if (scatter && type === 'pine') type = 'broadleaf';
          const s = type === 'baobab' ? 0.8 + r() * 0.5 : type === 'palm' ? 0.85 + r() * 0.4 : (west ? 0.65 : 0.85) + r() * 0.7;
          add(type, x, z, s, treeColor(type, r, west));
        }
        // rocks
        for (let a = 0; a < 10; a++) {
          const x = -WW / 2 + (i + r()) * CH, z = -WD / 2 + (j + r()) * CH;
          const h = heightAt(x, z);
          if (h < 0.5 || roadAt(x, z)) continue;
          if (ZONES.some((zn) => zn.kind !== 'lake' && Math.hypot(x - zn.x, z - zn.z) < zn.r)) continue;
          const sl = slopeAt(x, z);
          if (sl < 0.45 && r() > 0.12) continue;
          const s = 0.7 + r() * (sl > 0.6 ? 3.6 : 1.8);
          add('rock', x, z, s, treeColor('rock', r));
        }
      }
      progress((j + 1) / nz * 0.7);
      if (j % 2 === 1) await new Promise((res) => setTimeout(res, 0));
    }
    for (const t of extra) {
      const type = t.type === 'mango' ? 'broadleaf' : t.type;
      if (heightAt(t.x, t.z) < 2 || riverDist(t.x, t.z) < 14 || roadAt(t.x, t.z)) continue;
      add(type, t.x, t.z, type === 'palm' ? 0.95 + rngAll() * 0.35 : 0.75 + rngAll() * 0.3, treeColor(type, rngAll));
    }
    // baobab avenue along the western highway
    const road = ROADS[2];
    const v4 = POIS.find((p) => p.id === 'v4')!;
    for (let i = 1; i < road.pts.length - 1; i++) {
      const p = road.pts[i], q = road.pts[i + 1];
      const dd = Math.hypot(p[0] - v4.x, p[1] - v4.z);
      if (dd < 60 || dd > 230) continue;
      const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
      for (const sg of [-1, 1]) {
        const x = p[0] - (dz / l) * 13 * sg, z = p[1] + (dx / l) * 13 * sg;
        if (heightAt(x, z) > 2) add('baobab', x, z, 1.0 + rngAll() * 0.3, treeColor('baobab', rngAll, true).setHSL(0.2, 0.4, 0.28));
      }
    }
    // build instanced meshes per chunk
    const dummy = new THREE.Object3D();
    let n = 0;
    for (const [key, b] of buckets) {
      const [cx, cz] = key.split(',').map(Number);
      const chunk: Chunk = {
        cx, cz, x: -WW / 2 + (cx + 0.5) * CH, z: -WD / 2 + (cz + 0.5) * CH,
        group: new THREE.Group(), near: new THREE.Group(), far: new THREE.Group(),
      };
      for (const [type, list] of Object.entries(b)) {
        const T = this.types[type];
        const mk = (parts: Part[], target: THREE.Group, shadow: boolean) => {
          let mats: THREE.InstancedBufferAttribute | null = null;
          let colors: THREE.InstancedBufferAttribute | null = null;
          for (const part of parts) {
            const im = new THREE.InstancedMesh(part.geo, part.mat, list.length);
            if (!mats) {
              list.forEach((it, k) => {
                dummy.position.set(it.x, it.y - 0.15, it.z);
                dummy.rotation.set(0, it.rot, 0);
                dummy.scale.set(it.s, it.s * it.sy, it.s);
                dummy.updateMatrix();
                im.setMatrixAt(k, dummy.matrix);
                im.setColorAt(k, it.c);
              });
              mats = im.instanceMatrix; colors = im.instanceColor;
            } else {
              im.instanceMatrix = mats;
              if (colors) im.instanceColor = colors;
            }
            if (!part.colored) { im.instanceColor = null; }
            im.castShadow = shadow; im.receiveShadow = true;
            target.add(im);
          }
        };
        mk(T.near, chunk.near, type !== 'rock' || true);
        mk(T.far, chunk.far, false);
        n += list.length;
      }
      chunk.group.add(chunk.near, chunk.far);
      this.group.add(chunk.group);
      this.chunks.push(chunk);
    }
    progress(1);
    return n;
  }

  private acc = 0;
  // eff : parametres effectifs (tier + notch d'auto-qualite), calcules par Game.
  update(dt: number, cam: THREE.Vector3, eff: { view: number; lod: number; grass: number; grassR: number }) {
    this.uTime.value += dt;
    this.acc += dt;
    if (this.acc < 0.25) return;
    this.acc = 0;
    const view = eff.view + 80;
    for (const c of this.chunks) {
      const d = Math.hypot(c.x - cam.x, c.z - cam.z);
      c.group.visible = d < view;
      if (c.group.visible) {
        const near = d < eff.lod + 50;
        c.near.visible = near; c.far.visible = !near;
      }
    }
    this.grass.update(cam, eff.grassR, eff.grass);
  }
}

class GrassField {
  group = new THREE.Group();
  pool: THREE.InstancedMesh[] = [];
  active = new Map<number, THREE.InstancedMesh>();
  geo: THREE.BufferGeometry;
  mat: THREE.MeshStandardMaterial;
  cell = 24; maxPer = 800;
  lastKey = '';
  constructor(scene: THREE.Scene, public cols: ColliderGrid, uTime: { value: number }) {
    scene.add(this.group);
    const a = new THREE.PlaneGeometry(1.5, 0.95).translate(0, 0.45, 0);
    const b = a.clone().rotateY(Math.PI / 2);
    const c = a.clone().rotateY(Math.PI / 4);
    this.geo = mergeGeometries([a, b, c])!;
    this.mat = new THREE.MeshStandardMaterial({ map: grassBladeTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = uTime;
      s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float sw = sin(uTime * 1.9 + instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.23) * 0.14 * position.y;
        transformed.x += sw; transformed.z += sw * 0.6;`);
    };
  }
  private fill(m: THREE.InstancedMesh, ix: number, iz: number, density: number) {
    const r = mulberry32(ix * 7919 + iz * 104729 + 13);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const N = Math.floor(this.maxPer * density);
    let n = 0;
    for (let k = 0; k < this.maxPer && n < N; k++) {
      const x = (ix + r()) * this.cell, z = (iz + r()) * this.cell;
      const rr = r(), rr2 = r(), rr3 = r();
      const h = heightAt(x, z);
      if (h < 2.2 || h > 60) continue;
      if (roadAt(x, z)) continue;
      let inCity = false, rice = false;
      for (const zn of ZONES) {
        const d = Math.hypot(x - zn.x, z - zn.z);
        if (zn.kind === 'city' && d < zn.r + 10) inCity = true;
        if (zn.kind === 'range' && d < zn.r) inCity = true;
        if (zn.kind === 'rice' && d < zn.r * 0.9) rice = true;
        if (zn.kind === 'military' && d < zn.r && rr > 0.2) inCity = true;
      }
      if (inCity) continue;
      if (slopeAt(x, z) > 0.8) continue;
      const f = forestAt(x, z);
      if (f > 0.7 && rr > 0.35) continue;
      dummy.position.set(x, h - 0.02, z);
      dummy.rotation.set(0, rr2 * 6.28, 0);
      const s = (rice ? 0.7 : 0.8) + rr3 * 0.9;
      dummy.scale.set(s, s * (rice ? 1.0 : 0.8 + rr * 0.8), s);
      dummy.updateMatrix();
      m.setMatrixAt(n, dummy.matrix);
      const dry = x < -80;
      if (rice) col.setHSL(0.24 + rr2 * 0.03, 0.55, 0.62 + rr3 * 0.25);
      else if (dry) col.setHSL(0.13 + rr2 * 0.05, 0.4, 0.62 + rr3 * 0.3);
      else col.setHSL(0.22 + rr2 * 0.07, 0.4, 0.55 + rr3 * 0.35);
      m.setColorAt(n, col);
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.boundingSphere = null;
    if (n) m.computeBoundingSphere();
    m.visible = n > 0;
  }
  update(cam: THREE.Vector3, radius: number, density: number) {
    if (density <= 0) { this.group.visible = false; return; }
    this.group.visible = true;
    const cx = Math.floor(cam.x / this.cell), cz = Math.floor(cam.z / this.cell);
    const key = cx + ',' + cz + ',' + radius + ',' + density;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const R = Math.ceil(radius / this.cell) + 1;
    const need = new Set<number>();
    for (let i = cx - R; i <= cx + R; i++) for (let j = cz - R; j <= cz + R; j++) {
      const dx = (i + 0.5) * this.cell - cam.x, dz = (j + 0.5) * this.cell - cam.z;
      if (Math.hypot(dx, dz) < radius + this.cell * 0.7) need.add((i + 500) * 1000 + (j + 500));
    }
    for (const [k, m] of this.active) {
      if (!need.has(k)) { m.visible = false; this.pool.push(m); this.active.delete(k); }
    }
    for (const k of need) {
      if (this.active.has(k)) continue;
      let m = this.pool.pop();
      if (!m) {
        m = new THREE.InstancedMesh(this.geo, this.mat, this.maxPer);
        m.setColorAt(0, new THREE.Color(1, 1, 1));
        m.castShadow = false; m.receiveShadow = false;
        this.group.add(m);
      }
      this.active.set(k, m);
      this.fill(m, Math.floor(k / 1000) - 500, (k % 1000) - 500, density);
    }
  }
}
