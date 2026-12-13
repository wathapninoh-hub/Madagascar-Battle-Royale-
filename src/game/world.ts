import * as THREE from "three";
import { GeoBuilder, fbm, noise2, mulberry32, smoothstep, clamp, lerp, makeCanvas, vertexMat } from "./util";

export const WORLD = 1000;
const HALF = WORLD / 2;
const GRID = 300;
const CELL = WORLD / GRID;
const ISLAND_R = 372;

export interface Town {
  name: string;
  x: number;
  z: number;
  r: number;
  kind: "city" | "town" | "village" | "port";
}

export const TOWNS: Town[] = [
  { name: "Antananarivo", x: 0, z: 10, r: 78, kind: "city" },
  { name: "Toamasina", x: 245, z: -30, r: 62, kind: "port" },
  { name: "Mahajanga", x: -30, z: 245, r: 56, kind: "town" },
  { name: "Toliara", x: -235, z: 60, r: 56, kind: "town" },
  { name: "Antsirabe", x: 125, z: 125, r: 48, kind: "village" },
  { name: "Fianarantsoa", x: 100, z: -135, r: 48, kind: "village" },
  { name: "Antsiranana", x: -35, z: -250, r: 52, kind: "town" },
  { name: "Morondava", x: -130, z: 190, r: 38, kind: "village" },
];

export const POIS = [
  { name: "Tsingy", x: 175, z: -215 },
  { name: "Andringitra", x: -190, z: -150 },
  { name: "Allée des Baobabs", x: -25, z: -120 },
];

const ROAD_EDGES: [number, number, boolean][] = [
  [0, 1, true],
  [0, 4, true],
  [4, 1, false],
  [0, 2, true],
  [0, 3, true],
  [0, 5, false],
  [5, 1, false],
  [0, 6, true],
  [2, 7, false],
  [7, 3, false],
];

export const STAGE = { x: -118, z: 105, yaw: Math.PI / 2 };

const flats: { x: number; z: number; r: number; h: number }[] = [];

function rawHeight(x: number, z: number) {
  const warp = fbm(x * 0.004 + 3.1, z * 0.004 - 7.7, 3) * 48;
  const d = Math.hypot(x, z) + warp;
  const e = 1 - d / ISLAND_R;
  const s = smoothstep(0.0, 0.2, e);
  const hills = fbm(x * 0.007 + 11, z * 0.007 + 5, 4) * 6.5 + fbm(x * 0.035, z * 0.035, 2) * 1.2;
  const mdx = x - POIS[1].x;
  const mdz = z - POIS[1].z;
  const mount = 40 * Math.exp(-(mdx * mdx + mdz * mdz) / (2 * 58 * 58));
  const tdx = x - POIS[0].x;
  const tdz = z - POIS[0].z;
  const plateau = 9 * Math.exp(-(tdx * tdx + tdz * tdz) / (2 * 46 * 46));
  const land = Math.max(1.6, 6 + hills + mount + plateau + e * 3);
  return lerp(-9, land, s);
}

function finalHeight(x: number, z: number) {
  let h = rawHeight(x, z);
  for (const f of flats) {
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r * 1.6) {
      const w = 1 - smoothstep(f.r * 0.75, f.r * 1.6, d);
      h = lerp(h, f.h, w);
    }
  }
  return h;
}

export interface Circle {
  x: number;
  z: number;
  r: number;
  top: number;
}
export interface Box {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}

class ColGrid {
  cs = 20;
  n = Math.ceil(WORLD / 20) + 2;
  circles: Circle[][] = [];
  boxes: Box[][] = [];
  constructor() {
    for (let i = 0; i < this.n * this.n; i++) {
      this.circles.push([]);
      this.boxes.push([]);
    }
  }
  ci(v: number) {
    return clamp(Math.floor((v + HALF) / this.cs), 0, this.n - 1);
  }
  addCircle(c: Circle) {
    const a = this.ci(c.x - c.r);
    const b = this.ci(c.x + c.r);
    const d = this.ci(c.z - c.r);
    const e = this.ci(c.z + c.r);
    for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) this.circles[j * this.n + i].push(c);
  }
  removeCircle(c: Circle) {
    const a = this.ci(c.x - c.r);
    const b = this.ci(c.x + c.r);
    const d = this.ci(c.z - c.r);
    const e = this.ci(c.z + c.r);
    for (let i = a; i <= b; i++)
      for (let j = d; j <= e; j++) {
        const arr = this.circles[j * this.n + i];
        const k = arr.indexOf(c);
        if (k >= 0) arr.splice(k, 1);
      }
  }
  addBox(c: Box) {
    const a = this.ci(c.x0);
    const b = this.ci(c.x1);
    const d = this.ci(c.z0);
    const e = this.ci(c.z1);
    for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) this.boxes[j * this.n + i].push(c);
  }
}

export interface VehicleSpot {
  x: number;
  z: number;
  heading: number;
}

export class World {
  group = new THREE.Group();
  heights = new Float32Array((GRID + 1) * (GRID + 1));
  grid = new ColGrid();
  roads: THREE.Vector3[][] = []; // x, z, heading
  roadGrid = new Map<number, THREE.Vector3[]>();
  lootSpots: { x: number; z: number }[] = [];
  vehicleSpots: VehicleSpot[] = [];
  minimap!: HTMLCanvasElement;
  water!: THREE.Mesh;
  waterNormal!: THREE.CanvasTexture;
  treeMeshes: THREE.InstancedMesh[] = [];
  // v2.0.1 perf: full instance counts + nature colliders, so density steps can
  // thin vegetation AND remove the matching colliders (no invisible obstacles)
  private treeFull: number[] = [];
  private natureCircles: { c: Circle; mesh: number; idx: number }[] = [];
  private natureDensity = 1;
  buildingBoxes: { x: number; z: number; w: number; d: number }[] = [];
  rng = mulberry32(20240607);

  groundY(x: number, z: number) {
    const gx = clamp((x + HALF) / CELL, 0, GRID - 0.001);
    const gz = clamp((z + HALF) / CELL, 0, GRID - 0.001);
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const w = GRID + 1;
    const h = this.heights;
    const a = h[iz * w + ix];
    const b = h[iz * w + ix + 1];
    const c = h[(iz + 1) * w + ix];
    const d = h[(iz + 1) * w + ix + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }

  isWater(x: number, z: number) {
    return this.groundY(x, z) < -0.7;
  }

  distToRoad(x: number, z: number) {
    const cx = Math.floor(x / 30);
    const cz = Math.floor(z / 30);
    let best = 1e9;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const arr = this.roadGrid.get((cx + i) * 4096 + (cz + j));
        if (!arr) continue;
        for (const p of arr) {
          const d = Math.hypot(p.x - x, p.y - z);
          if (d < best) best = d;
        }
      }
    }
    return best;
  }

  /** push circle (x,z,r) out of obstacles; returns penetration count */
  resolve(p: { x: number; z: number }, r: number, feetY = 0): number {
    let hits = 0;
    const g = this.grid;
    const a = g.ci(p.x - r);
    const b = g.ci(p.x + r);
    const d = g.ci(p.z - r);
    const e = g.ci(p.z + r);
    for (let i = a; i <= b; i++) {
      for (let j = d; j <= e; j++) {
        const k = j * g.n + i;
        for (const c of g.circles[k]) {
          const dx = p.x - c.x;
          const dz = p.z - c.z;
          const rr = r + c.r;
          const dd = dx * dx + dz * dz;
          if (dd < rr * rr) {
            const dist = Math.sqrt(dd) || 0.0001;
            const push = rr - dist;
            p.x += (dx / dist) * push;
            p.z += (dz / dist) * push;
            hits++;
          }
        }
        for (const bx of g.boxes[k]) {
          if (feetY > bx.y1 - 0.2) continue;
          const cx = clamp(p.x, bx.x0, bx.x1);
          const cz = clamp(p.z, bx.z0, bx.z1);
          const dx = p.x - cx;
          const dz = p.z - cz;
          const dd = dx * dx + dz * dz;
          if (dd < r * r) {
            if (dd > 1e-8) {
              const dist = Math.sqrt(dd);
              p.x += (dx / dist) * (r - dist);
              p.z += (dz / dist) * (r - dist);
            } else {
              // inside the box: push out along the nearest face
              const l = p.x - bx.x0;
              const rr = bx.x1 - p.x;
              const t = p.z - bx.z0;
              const bt = bx.z1 - p.z;
              const m = Math.min(l, rr, t, bt);
              if (m === l) p.x = bx.x0 - r;
              else if (m === rr) p.x = bx.x1 + r;
              else if (m === t) p.z = bx.z0 - r;
              else p.z = bx.z1 + r;
            }
            hits++;
          }
        }
      }
    }
    return hits;
  }

  /** returns true if the point is inside any obstacle (3D) */
  pointBlocked(x: number, y: number, z: number) {
    const g = this.grid;
    const k = g.ci(z) * g.n + g.ci(x);
    for (const c of g.circles[k]) {
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r && y < c.top) return true;
    }
    for (const b of g.boxes[k]) {
      if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < b.y1 && y > b.y0 - 1) return true;
    }
    return false;
  }

  /** distance to first obstacle along ray (terrain + colliders). Infinity if none within max. */
  rayDist(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) {
    const step = 0.8;
    for (let t = step; t <= max; t += step) {
      const x = ox + dx * t;
      const y = oy + dy * t;
      const z = oz + dz * t;
      if (x < -HALF || x > HALF || z < -HALF || z > HALF) return Infinity;
      if (y < this.groundY(x, z)) return t;
      if (y < 40 && this.pointBlocked(x, y, z)) return t;
    }
    return Infinity;
  }

  nearestTown(x: number, z: number) {
    let best = TOWNS[0];
    let bd = 1e9;
    for (const t of TOWNS) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < bd) {
        bd = d;
        best = t;
      }
    }
    return { town: best, dist: bd };
  }

  // =============================================================
  async build(progress: (p: number, label: string) => void) {
    const wait = () => new Promise<void>((r) => setTimeout(r, 0));
    progress(0.02, "Mamorona ny nosy…");
    await wait();
    // flats for towns
    for (const t of TOWNS) {
      flats.push({ x: t.x, z: t.z, r: t.r * 0.85, h: Math.max(rawHeight(t.x, t.z), 2.4) });
    }
    flats.push({ x: STAGE.x, z: STAGE.z, r: 20, h: Math.max(rawHeight(STAGE.x, STAGE.z), 2.6) });
    for (let j = 0; j <= GRID; j++) {
      for (let i = 0; i <= GRID; i++) {
        this.heights[j * (GRID + 1) + i] = finalHeight(-HALF + i * CELL, -HALF + j * CELL);
      }
    }
    progress(0.1, "Lalana…");
    await wait();
    this.buildRoads();
    progress(0.16, "Tany sy ranomasina…");
    await wait();
    this.buildTerrain();
    progress(0.36, "Tanàna…");
    await wait();
    this.buildTowns();
    progress(0.6, "Hazo sy vato…");
    await wait();
    this.buildNature();
    progress(0.82, "Fiara…");
    await wait();
    this.buildVehicleSpots();
    this.buildLootSpots();
    progress(0.9, "Rivotra…");
  }

  // ---------------------------------------------------------- roads
  private buildRoads() {
    const r = this.rng;
    for (const [a, b] of ROAD_EDGES) {
      const A = TOWNS[a];
      const B = TOWNS[b];
      const mx = (A.x + B.x) / 2;
      const mz = (A.z + B.z) / 2;
      const dx = B.x - A.x;
      const dz = B.z - A.z;
      const len = Math.hypot(dx, dz);
      const off = (r() - 0.5) * 70;
      const cx = mx + (-dz / len) * off;
      const cz = mz + (dx / len) * off;
      const pts: THREE.Vector3[] = [];
      const n = Math.ceil(len / 5);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const u = 1 - t;
        const x = u * u * A.x + 2 * u * t * cx + t * t * B.x;
        const z = u * u * A.z + 2 * u * t * cz + t * t * B.z;
        const tx = 2 * u * (cx - A.x) + 2 * t * (B.x - cx);
        const tz = 2 * u * (cz - A.z) + 2 * t * (B.z - cz);
        pts.push(new THREE.Vector3(x, z, Math.atan2(tx, tz)));
      }
      this.roads.push(pts);
      for (const p of pts) {
        const key = Math.floor(p.x / 30) * 4096 + Math.floor(p.y / 30);
        const arr = this.roadGrid.get(key);
        if (arr) arr.push(p);
        else this.roadGrid.set(key, [p]);
      }
    }
  }

  // ---------------------------------------------------------- terrain
  private buildTerrain() {
    const N = GRID;
    const pos = new Float32Array((N + 1) * (N + 1) * 3);
    const uv = new Float32Array((N + 1) * (N + 1) * 2);
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const k = j * (N + 1) + i;
        pos[k * 3] = -HALF + i * CELL;
        pos[k * 3 + 1] = this.heights[k];
        pos[k * 3 + 2] = -HALF + j * CELL;
        uv[k * 2] = i / N;
        uv[k * 2 + 1] = 1 - j / N;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let q = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        const b = a + 1;
        const c = a + (N + 1);
        const d = c + 1;
        idx[q++] = a;
        idx[q++] = c;
        idx[q++] = b;
        idx[q++] = b;
        idx[q++] = c;
        idx[q++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();

    // ---- texture painting
    const S = 1024;
    const base = makeCanvas(S, S);
    const bctx = base.getContext("2d")!;
    const img = bctx.createImageData(S, S);
    const mini = makeCanvas(S, S);
    const mctx = mini.getContext("2d")!;
    const mimg = mctx.createImageData(S, S);
    const d = img.data;
    const md = mimg.data;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const x = ((px + 0.5) / S) * WORLD - HALF;
        const z = ((py + 0.5) / S) * WORLD - HALF;
        const h = this.groundY(x, z);
        const n1 = fbm(x * 0.03, z * 0.03, 3);
        const n2 = noise2(x * 0.25, z * 0.25);
        const wet = smoothstep(-200, 160, x + n1 * 70);
        let r = lerp(160, 70, wet);
        let g = lerp(150, 132, wet);
        let b = lerp(82, 56, wet);
        const k = 0.9 + n1 * 0.22 + n2 * 0.06;
        r *= k;
        g *= k;
        b *= k;
        // red laterite near towns
        const { town, dist } = this.nearestTown(x, z);
        const red = (1 - smoothstep(town.r * 0.45, town.r * 1.2, dist)) * (0.55 + n1 * 0.3);
        r = lerp(r, 176 + n2 * 10, red * 0.6);
        g = lerp(g, 104, red * 0.6);
        b = lerp(b, 66, red * 0.6);
        // rock
        const rock = smoothstep(14, 28, h + n1 * 5);
        r = lerp(r, 126 + n2 * 14, rock);
        g = lerp(g, 118 + n2 * 14, rock);
        b = lerp(b, 108 + n2 * 14, rock);
        // beach
        const beach = 1 - smoothstep(0.7, 2.4, h + n1 * 0.6);
        r = lerp(r, 228, beach);
        g = lerp(g, 214, beach);
        b = lerp(b, 165, beach);
        let mr = r;
        let mg = g;
        let mb = b;
        if (h < 0.1) {
          const t = clamp(-h / 8, 0, 1);
          // seabed: sand -> deep teal
          r = lerp(226, 38, Math.pow(t, 0.7));
          g = lerp(212, 110, Math.pow(t, 0.7));
          b = lerp(160, 130, Math.pow(t, 0.7));
          mr = lerp(70, 18, t);
          mg = lerp(165, 80, t);
          mb = lerp(205, 140, t);
          if (h > -0.4) {
            mr = lerp(mr, 225, 0.6);
            mg = lerp(mg, 215, 0.6);
            mb = lerp(mb, 170, 0.6);
          }
        }
        const o = (py * S + px) * 4;
        d[o] = r;
        d[o + 1] = g;
        d[o + 2] = b;
        d[o + 3] = 255;
        md[o] = mr;
        md[o + 1] = mg;
        md[o + 2] = mb;
        md[o + 3] = 255;
      }
    }
    bctx.putImageData(img, 0, 0);
    mctx.putImageData(mimg, 0, 0);

    const T = 2048;
    const tex = makeCanvas(T, T);
    const ctx = tex.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(base, 0, 0, T, T);
    const sc = T / WORLD;
    const W = (x: number) => (x + HALF) * sc;

    // fields near villages
    const r = this.rng;
    for (const t of TOWNS) {
      if (t.kind === "city" || t.kind === "port") continue;
      for (let i = 0; i < 9; i++) {
        const a = r() * Math.PI * 2;
        const dist = t.r * (1.05 + r() * 0.5);
        const fx = t.x + Math.cos(a) * dist;
        const fz = t.z + Math.sin(a) * dist;
        if (this.groundY(fx, fz) < 1.5) continue;
        ctx.save();
        ctx.translate(W(fx), W(fz));
        ctx.rotate(r() * 3.14);
        const w = (14 + r() * 20) * sc;
        const hh = (10 + r() * 14) * sc;
        const cols = ["#6fa13f", "#8cb34a", "#b6b25a", "#5c8f38", "#c4b062"];
        ctx.fillStyle = cols[Math.floor(r() * cols.length)];
        ctx.globalAlpha = 0.85;
        ctx.fillRect(-w / 2, -hh / 2, w, hh);
        ctx.globalAlpha = 0.3;
        ctx.strokeStyle = "#2f5a22";
        ctx.lineWidth = 1;
        for (let k = 0; k < hh; k += 4 * sc) {
          ctx.beginPath();
          ctx.moveTo(-w / 2, -hh / 2 + k);
          ctx.lineTo(w / 2, -hh / 2 + k);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // grass speckle
    for (let i = 0; i < 70000; i++) {
      const x = r() * T;
      const y = r() * T;
      const wx = (x / T) * WORLD - HALF;
      const wz = (y / T) * WORLD - HALF;
      const h = this.groundY(wx, wz);
      if (h < 1.5) continue;
      const v = r();
      ctx.fillStyle = v < 0.5 ? "rgba(30,70,20,0.10)" : "rgba(210,200,120,0.08)";
      ctx.fillRect(x, y, 2 + r() * 3, 2 + r() * 3);
    }
    // roads
    const strokeRoad = (pts: THREE.Vector3[], width: number, color: string, dash?: number[]) => {
      ctx.beginPath();
      pts.forEach((p, i) => {
        if (i === 0) ctx.moveTo(W(p.x), W(p.y));
        else ctx.lineTo(W(p.x), W(p.y));
      });
      ctx.lineWidth = width * sc;
      ctx.strokeStyle = color;
      ctx.setLineDash(dash ? dash.map((v) => v * sc) : []);
      ctx.stroke();
    };
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    this.roads.forEach((pts, i) => {
      const paved = ROAD_EDGES[i][2];
      strokeRoad(pts, paved ? 10.5 : 8.5, paved ? "rgba(110,98,80,0.6)" : "rgba(150,90,55,0.55)");
      strokeRoad(pts, paved ? 7.2 : 6, paved ? "#47474c" : "#b0693f");
      if (paved) {
        ctx.lineCap = "butt";
        strokeRoad(pts, 0.35, "rgba(235,225,150,0.85)", [4, 5]);
        ctx.lineCap = "round";
      }
    });
    ctx.setLineDash([]);
    // plazas
    for (const t of TOWNS) {
      ctx.beginPath();
      ctx.arc(W(t.x), W(t.z), (t.kind === "city" ? 13 : 9) * sc, 0, Math.PI * 2);
      ctx.fillStyle = "#4d4d52";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(W(t.x), W(t.z), (t.kind === "city" ? 5 : 3) * sc, 0, Math.PI * 2);
      ctx.fillStyle = "#6fa05a";
      ctx.fill();
    }
    // stage clearing
    ctx.beginPath();
    ctx.arc(W(STAGE.x), W(STAGE.z), 14 * sc, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(190,150,100,0.6)";
    ctx.fill();

    const map = new THREE.CanvasTexture(tex);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const terr = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0 }));
    terr.receiveShadow = true;
    this.group.add(terr);

    // minimap
    const mm = makeCanvas(512, 512);
    const mmc = mm.getContext("2d")!;
    mmc.imageSmoothingQuality = "high";
    mmc.drawImage(mini, 0, 0, 512, 512);
    const s2 = 512 / WORLD;
    mmc.lineCap = "round";
    this.roads.forEach((pts, i) => {
      mmc.beginPath();
      pts.forEach((p, k) => {
        const x = (p.x + HALF) * s2;
        const y = (p.y + HALF) * s2;
        if (k === 0) mmc.moveTo(x, y);
        else mmc.lineTo(x, y);
      });
      mmc.lineWidth = ROAD_EDGES[i][2] ? 3 : 2;
      mmc.strokeStyle = ROAD_EDGES[i][2] ? "#f0e6b4" : "#d2956a";
      mmc.stroke();
    });
    this.minimap = mm;

    // water
    const nc = makeCanvas(256, 256);
    const nctx = nc.getContext("2d")!;
    const nimg = nctx.createImageData(256, 256);
    const hf = (x: number, y: number) => {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      return Math.sin(u * 3 + v * 2) * 0.5 + Math.sin(u * 5 - v * 4 + 1.3) * 0.3 + Math.sin(u * 9 + v * 7 + 2.1) * 0.15 + Math.sin(v * 12 - u * 6) * 0.08;
    };
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const dx = hf(x + 1, y) - hf(x - 1, y);
        const dy = hf(x, y + 1) - hf(x, y - 1);
        const nx = -dx * 0.6;
        const ny = -dy * 0.6;
        const nz = 1;
        const l = Math.hypot(nx, ny, nz);
        const o = (y * 256 + x) * 4;
        nimg.data[o] = (nx / l * 0.5 + 0.5) * 255;
        nimg.data[o + 1] = (ny / l * 0.5 + 0.5) * 255;
        nimg.data[o + 2] = (nz / l * 0.5 + 0.5) * 255;
        nimg.data[o + 3] = 255;
      }
    }
    nctx.putImageData(nimg, 0, 0);
    const wn = new THREE.CanvasTexture(nc);
    wn.wrapS = wn.wrapT = THREE.RepeatWrapping;
    wn.repeat.set(120, 120);
    this.waterNormal = wn;
    const wm = new THREE.MeshStandardMaterial({
      color: 0x2aa3c4,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.78,
      normalMap: wn,
      normalScale: new THREE.Vector2(0.5, 0.5),
    });
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), wm);
    this.water.position.y = -0.05;
    this.group.add(this.water);
    // deep ocean far
    const deep = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0f5f7e }));
    deep.position.y = -11;
    this.group.add(deep);
  }

  update(dt: number) {
    this.waterNormal.offset.x += dt * 0.006;
    this.waterNormal.offset.y += dt * 0.004;
  }

  /** v2.0.1 auto-quality: thin instanced vegetation and keep colliders in sync. */
  setTreeDensity(factor: number, castShadow: boolean) {
    const f = clamp(factor, 0.05, 1);
    this.treeMeshes.forEach((m, i) => {
      m.count = Math.max(1, Math.floor(this.treeFull[i] * f));
      m.castShadow = castShadow;
    });
    if (f === this.natureDensity) return;
    // rebuild nature colliders: remove all, re-add those whose instance is visible
    for (const nc of this.natureCircles) this.grid.removeCircle(nc.c);
    for (const nc of this.natureCircles) {
      if (nc.idx < this.treeMeshes[nc.mesh].count) this.grid.addCircle(nc.c);
    }
    this.natureDensity = f;
  }

  // ---------------------------------------------------------- towns
  private buildTowns() {
    const b = new GeoBuilder();
    const r = this.rng;
    const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
    const placed: { x: number; z: number; w: number; d: number }[] = this.buildingBoxes;
    const wallCols = [0xe8d9b5, 0xd9a066, 0xc96f5a, 0xa6c3d1, 0xe9e4da, 0xd8b4a0, 0x9db58a, 0xf0d98c];
    const roofCols = [0xa6432f, 0x8a3a2e, 0x4a6a7a, 0x707880, 0xb85c2a, 0x5a3b2b];
    const cityCols = [0xbfc5c9, 0xd8cdb9, 0x9fb0bd, 0xc9b79c, 0xe3dccb];

    const free = (x: number, z: number, w: number, d: number, margin = 3) => {
      if (this.groundY(x, z) < 1.2) return false;
      if (this.distToRoad(x, z) < Math.max(w, d) / 2 + 5) return false;
      if (Math.hypot(x - STAGE.x, z - STAGE.z) < 26) return false;
      for (const p of placed) {
        if (Math.abs(p.x - x) < (p.w + w) / 2 + margin && Math.abs(p.z - z) < (p.d + d) / 2 + margin) return false;
      }
      return true;
    };
    const register = (x: number, z: number, w: number, d: number, y0: number, y1: number) => {
      placed.push({ x, z, w, d });
      this.grid.addBox({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1 });
    };

    const prismGeo = (len: number, width: number, h: number, alongX: boolean) => {
      const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
      g.scale(len, h / 1.5, width / 1.732);
      if (!alongX) g.rotateY(Math.PI / 2);
      return g;
    };

    const windowsOn = (cx: number, y0: number, cz: number, w: number, d: number, floors: number, floorH: number, wall: number, glass: number, door: boolean, wide: number) => {
      for (let f = 0; f < floors; f++) {
        const y = y0 + f * floorH + floorH * 0.55;
        // front/back faces
        const nx = Math.max(1, Math.floor((w - 1.5) / wide));
        for (let i = 0; i < nx; i++) {
          const px = -w / 2 + ((i + 0.5) / nx) * w;
          for (const s of [-1, 1]) {
            if (door && f === 0 && s === 1 && Math.abs(px) < 1.5) continue;
            const gc = r() < 0.12 ? 0x9fc4d6 : glass;
            b.box(wide * 0.45 + 0.35, floorH * 0.42, 0.1, gc, { pos: [cx + px, y, cz + s * (d / 2 + 0.03)], jitter: 0.2 });
            b.box(wide * 0.45 + 0.6, floorH * 0.42 + 0.22, 0.06, shade(wall, 1.15), { pos: [cx + px, y, cz + s * (d / 2 + 0.01)] });
          }
        }
        const nz = Math.max(1, Math.floor((d - 1.5) / wide));
        for (let i = 0; i < nz; i++) {
          const pz = -d / 2 + ((i + 0.5) / nz) * d;
          for (const s of [-1, 1]) {
            b.box(0.1, floorH * 0.42, wide * 0.45 + 0.35, glass, { pos: [cx + s * (w / 2 + 0.03), y, cz + pz], jitter: 0.2 });
            b.box(0.06, floorH * 0.42 + 0.22, wide * 0.45 + 0.6, shade(wall, 1.15), { pos: [cx + s * (w / 2 + 0.01), y, cz + pz] });
          }
        }
      }
    };

    const addHouse = (x: number, z: number, w: number, d: number, floors: number) => {
      const y0 = this.groundY(x, z);
      const gh = Math.max(this.groundY(x - w / 2, z - d / 2), this.groundY(x + w / 2, z + d / 2), this.groundY(x - w / 2, z + d / 2), this.groundY(x + w / 2, z - d / 2));
      const base = Math.max(y0, gh) + 0.25;
      const fh = 3.0;
      const H = floors * fh;
      const wall = pick(wallCols);
      const roof = pick(roofCols);
      b.box(w + 0.3, 3.2, d + 0.3, 0x8d8a84, { pos: [x, base - 1.6 + 0.05, z] });
      b.box(w, H, d, wall, { pos: [x, base + H / 2, z], jitter: 0.06 });
      // skirting
      b.box(w + 0.1, 0.5, d + 0.1, shade(wall, 0.75), { pos: [x, base + 0.25, z] });
      if (floors > 1) b.box(w + 0.15, 0.2, d + 0.15, shade(wall, 0.85), { pos: [x, base + fh, z] });
      const alongX = w >= d;
      const rh = Math.min((alongX ? d : w) * 0.42, 3.2) + (floors > 1 ? 0.8 : 0);
      b.add(prismGeo(alongX ? w + 1.2 : d + 1.2, (alongX ? d : w) + 1.4, rh, alongX), roof, { pos: [x, base + H + rh / 3, z], flat: true, jitter: 0.1 });
      // chimney
      if (r() < 0.5) b.box(0.6, 1.6, 0.6, 0x8a5a48, { pos: [x + w * 0.25, base + H + rh * 0.6, z + (alongX ? 0 : d * 0.2)] });
      // door
      b.box(1.5, 2.3, 0.1, shade(wall, 1.2), { pos: [x, base + 1.15, z + d / 2 + 0.01] });
      b.box(1.1, 2.1, 0.12, 0x4b2e1a, { pos: [x, base + 1.05, z + d / 2 + 0.03] });
      b.box(1.7, 0.1, 0.9, shade(roof, 0.9), { pos: [x, base + 2.55, z + d / 2 + 0.45] });
      windowsOn(x, base, z, w, d, floors, fh, wall, 0x2b4a62, true, 3.4);
      // shutters
      if (r() < 0.6) {
        const sc = pick([0x2f6f4f, 0x2d5d8a, 0x8a2f2f]);
        for (let f = 0; f < floors; f++) {
          for (const s of [-1, 1]) b.box(0.5, 1.2, 0.08, sc, { pos: [x + s * (w / 2 - 0.9), base + f * fh + fh * 0.55, z + d / 2 + 0.05] });
        }
      }
      // balcony
      if (floors > 1) {
        b.box(w * 0.6, 0.15, 1.2, 0x7c6a58, { pos: [x, base + fh + 0.05, z + d / 2 + 0.6] });
        for (let i = -3; i <= 3; i++) b.box(0.06, 0.9, 0.06, 0x3a2b20, { pos: [x + (i / 3) * w * 0.3, base + fh + 0.55, z + d / 2 + 1.15] });
        b.box(w * 0.6, 0.06, 0.06, 0x3a2b20, { pos: [x, base + fh + 1.0, z + d / 2 + 1.15] });
      }
      register(x, z, w, d, base - 1, base + H + rh);
      this.lootSpots.push({ x: x + (r() - 0.5) * 3, z: z + d / 2 + 2.6 });
    };

    const addTower = (x: number, z: number, w: number, d: number, floors: number) => {
      const y0 = this.groundY(x, z);
      const base = y0 + 0.2;
      const fh = 3.5;
      const H = floors * fh;
      const wall = pick(cityCols);
      b.box(w + 0.4, 3, d + 0.4, 0x77777a, { pos: [x, base - 1.3, z] });
      b.box(w, H, d, wall, { pos: [x, base + H / 2, z], jitter: 0.05 });
      for (let f = 1; f <= floors; f++) b.box(w + 0.3, 0.25, d + 0.3, shade(wall, 0.8), { pos: [x, base + f * fh, z] });
      // parapet
      b.box(w + 0.3, 0.9, 0.3, shade(wall, 0.9), { pos: [x, base + H + 0.45, z + d / 2] });
      b.box(w + 0.3, 0.9, 0.3, shade(wall, 0.9), { pos: [x, base + H + 0.45, z - d / 2] });
      b.box(0.3, 0.9, d, shade(wall, 0.9), { pos: [x + w / 2, base + H + 0.45, z] });
      b.box(0.3, 0.9, d, shade(wall, 0.9), { pos: [x - w / 2, base + H + 0.45, z] });
      b.box(w * 0.3, 2.2, d * 0.3, 0x8c9096, { pos: [x + w * 0.15, base + H + 1.1, z - d * 0.1] });
      // water tank
      if (r() < 0.4) b.add(new THREE.CylinderGeometry(1.2, 1.2, 2, 12), 0x6f7b88, { pos: [x - w * 0.25, base + H + 2, z + d * 0.2] });
      windowsOn(x, base + fh * 0.0, z, w, d, floors, fh, wall, 0x22384c, false, 3.6);
      // shop awning
      const ac = pick([0xc0392b, 0x1e8449, 0x2874a6, 0xd4ac0d]);
      b.box(w * 0.7, 0.15, 1.5, ac, { pos: [x, base + 3.0, z + d / 2 + 0.75], rot: [0.2, 0, 0] });
      b.box(w * 0.6, 2.3, 0.1, 0x3b4a5a, { pos: [x, base + 1.15, z + d / 2 + 0.05] });
      register(x, z, w, d, base - 1, base + H + 2.5);
      this.lootSpots.push({ x: x + (r() - 0.5) * 6, z: z + d / 2 + 3.5 });
    };

    const addContainer = (x: number, z: number, alongX: boolean, level: number) => {
      const w = alongX ? 6.1 : 2.5;
      const d = alongX ? 2.5 : 6.1;
      const y0 = this.groundY(x, z) + 0.15;
      const col = pick([0xc0392b, 0x2874a6, 0x1e8449, 0xd4ac0d, 0xca6f1e, 0x7b7d7d, 0x5d4a8a]);
      b.box(w, 2.5, d, col, { pos: [x, y0 + level * 2.55 + 1.25, z], jitter: 0.08 });
      // ribs
      for (let i = -2; i <= 2; i++) {
        if (alongX) b.box(0.08, 2.4, d + 0.06, shade(col, 0.85), { pos: [x + i * 1.1, y0 + level * 2.55 + 1.25, z] });
        else b.box(w + 0.06, 2.4, 0.08, shade(col, 0.85), { pos: [x, y0 + level * 2.55 + 1.25, z + i * 1.1] });
      }
      if (level === 0) register(x, z, w, d, y0 - 1, y0 + 2.5 * (1 + (r() < 0.5 ? 1 : 0)));
    };

    for (const t of TOWNS) {
      const count = t.kind === "city" ? 30 : t.kind === "port" ? 15 : t.kind === "town" ? 20 : 12;
      let tries = 0;
      let made = 0;
      while (made < count && tries < 600) {
        tries++;
        const a = r() * Math.PI * 2;
        const dist = Math.sqrt(r()) * t.r;
        const x = t.x + Math.cos(a) * dist;
        const z = t.z + Math.sin(a) * dist;
        let tall = t.kind === "city" && dist < t.r * 0.62 && r() < 0.62;
        if (t.kind === "port" && r() < 0.15) tall = false;
        let w = 7 + r() * 5;
        let d = 6 + r() * 4;
        if (tall) {
          w = 13 + r() * 7;
          d = 13 + r() * 7;
        }
        if (!free(x, z, w, d, tall ? 5 : 3)) continue;
        if (tall) addTower(x, z, w, d, 4 + Math.floor(r() * 6));
        else addHouse(x, z, w, d, r() < 0.3 ? 2 : 1);
        made++;
      }
      // port containers and crane
      if (t.kind === "port") {
        for (let s = 0; s < 6; s++) {
          const sx = t.x + 18 + (s % 3) * 12;
          const sz = t.z - 30 + Math.floor(s / 3) * 16 + (r() - 0.5) * 3;
          const alongX = true;
          for (let i = 0; i < 3; i++) {
            const lv = Math.floor(r() * 3);
            if (this.groundY(sx, sz + i * 2.6) < 1.5) continue;
            for (let l = 0; l <= lv; l++) addContainer(sx, sz + i * 2.7, alongX, l);
          }
        }
        // crane
        const cx = t.x + 40;
        const cz = t.z + 28;
        if (this.groundY(cx, cz) > 1.5) {
          const y0 = this.groundY(cx, cz);
          const col = 0xe67e22;
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.7, 22, 0.7, col, { pos: [cx + sx * 6, y0 + 11, cz + sz * 5] });
          b.box(14, 1.2, 12, col, { pos: [cx, y0 + 22, cz] });
          b.box(1.5, 1.5, 30, 0xd35400, { pos: [cx, y0 + 23, cz + 10] });
          b.box(0.12, 12, 0.12, 0x222222, { pos: [cx, y0 + 16, cz + 20] });
          this.grid.addCircle({ x: cx - 6, z: cz - 5, r: 0.8, top: 40 });
          this.grid.addCircle({ x: cx + 6, z: cz - 5, r: 0.8, top: 40 });
          this.grid.addCircle({ x: cx - 6, z: cz + 5, r: 0.8, top: 40 });
          this.grid.addCircle({ x: cx + 6, z: cz + 5, r: 0.8, top: 40 });
        }
      }
      // crates & barrels as cover
      for (let i = 0; i < 14; i++) {
        const a = r() * Math.PI * 2;
        const dist = Math.sqrt(r()) * t.r * 0.9;
        const x = t.x + Math.cos(a) * dist;
        const z = t.z + Math.sin(a) * dist;
        if (!free(x, z, 2, 2, 1.5)) continue;
        const y = this.groundY(x, z);
        if (r() < 0.55) {
          const s = 1.1 + r() * 0.7;
          b.box(s, s, s, 0x9b6b3a, { pos: [x, y + s / 2, z], rot: [0, r() * 3, 0], jitter: 0.1 });
          b.box(s + 0.04, 0.08, s + 0.04, 0x6a4824, { pos: [x, y + s * 0.5, z], rot: [0, 0, 0] });
          register(x, z, s * 1.2, s * 1.2, y - 1, y + s);
        } else {
          b.add(new THREE.CylinderGeometry(0.45, 0.45, 1.1, 12), pick([0x2f6f9f, 0xb03a2e, 0x4a7a3a]), { pos: [x, y + 0.55, z] });
          b.add(new THREE.CylinderGeometry(0.46, 0.46, 0.06, 12), 0x333333, { pos: [x, y + 0.9, z] });
          this.grid.addCircle({ x, z, r: 0.55, top: y + 1.1 });
          placed.push({ x, z, w: 1.2, d: 1.2 });
        }
      }
    }
    // stage: rocks podium
    const mesh = new THREE.Mesh(b.build(), vertexMat({ roughness: 0.85 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  // ---------------------------------------------------------- nature
  private buildNature() {
    const r = this.rng;
    const dummy = new THREE.Object3D();
    const placedOk = (x: number, z: number, rad: number) => {
      if (this.distToRoad(x, z) < 6 + rad) return false;
      if (Math.hypot(x - STAGE.x, z - STAGE.z) < 22) return false;
      for (const p of this.buildingBoxes) {
        if (Math.abs(p.x - x) < p.w / 2 + rad + 1 && Math.abs(p.z - z) < p.d / 2 + rad + 1) return false;
      }
      return true;
    };
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, gen: () => { x: number; z: number; s: number; rad: number; top: number } | null) => {
      const items: { x: number; z: number; s: number; rad: number; top: number }[] = [];
      let tries = 0;
      while (items.length < count && tries < count * 40) {
        tries++;
        const it = gen();
        if (it && placedOk(it.x, it.z, it.rad * it.s)) items.push(it);
      }
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      const col = new THREE.Color();
      const localCircles: Circle[] = [];
      items.forEach((it, i) => {
        const y = this.groundY(it.x, it.z);
        dummy.position.set(it.x, y - 0.1, it.z);
        dummy.rotation.set(0, r() * 6.28, 0);
        dummy.scale.setScalar(it.s);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        const k = 0.82 + r() * 0.3;
        col.setRGB(k, k * (0.95 + r() * 0.1), k * (0.9 + r() * 0.1));
        im.setColorAt(i, col);
        const c: Circle = { x: it.x, z: it.z, r: it.rad * it.s, top: y + it.top * it.s };
        localCircles.push(c);
        this.grid.addCircle(c);
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.castShadow = true;
      im.receiveShadow = false;
      im.frustumCulled = false;
      this.group.add(im);
      const meshIdx = this.treeMeshes.length;
      this.treeMeshes.push(im);
      this.treeFull.push(items.length);
      localCircles.forEach((c, i) => this.natureCircles.push({ c, mesh: meshIdx, idx: i }));
      return items;
    };
    const rnd = (a: number, b: number) => a + r() * (b - a);
    const randLand = (hmin: number, hmax: number) => {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 340;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const h = this.groundY(x, z);
      if (h < hmin || h > hmax) return null;
      return { x, z, h };
    };
    const treeMat = vertexMat({ roughness: 0.9 });
    const forest = (x: number, z: number) => fbm(x * 0.012 + 40, z * 0.012 - 9, 3);
    // palms on coast
    make(palmGeo(), treeMat, 240, () => {
      const p = randLand(0.5, 4.6);
      if (!p) return null;
      return { x: p.x, z: p.z, s: rnd(0.8, 1.3), rad: 0.4, top: 9 };
    });
    // leafy trees (wet east)
    make(leafyGeo(), treeMat, 420, () => {
      const p = randLand(3, 26);
      if (!p || forest(p.x, p.z) < -0.05) return null;
      if (p.x < -140 && r() < 0.8) return null;
      return { x: p.x, z: p.z, s: rnd(0.8, 1.5), rad: 0.5, top: 6 };
    });
    // ravenala
    make(ravenalaGeo(), treeMat, 90, () => {
      const p = randLand(2.5, 14);
      if (!p || p.x < 0) return null;
      return { x: p.x, z: p.z, s: rnd(0.9, 1.4), rad: 0.5, top: 5 };
    });
    // baobabs (dry west) + avenue
    const baoPts: { x: number; z: number; s: number; rad: number; top: number }[] = [];
    const avenue = this.roads[7]; // Tana → Antsiranana
    for (let i = Math.floor(avenue.length * 0.3); i < avenue.length * 0.78; i += 3) {
      const p = avenue[i];
      for (const side of [-1, 1]) {
        const nx = Math.cos(p.z);
        const nz = -Math.sin(p.z);
        baoPts.push({ x: p.x + nx * side * 12 + rnd(-1.5, 1.5), z: p.y + nz * side * 12 + rnd(-1.5, 1.5), s: rnd(1.0, 1.4), rad: 1.6, top: 14 });
      }
    }
    let bi = 0;
    make(baobabGeo(), treeMat, 140, () => {
      if (bi < baoPts.length) return baoPts[bi++];
      const p = randLand(2, 15);
      if (!p || p.x > -30 || forest(p.x, p.z) < 0.1) return null;
      return { x: p.x, z: p.z, s: rnd(0.8, 1.35), rad: 1.6, top: 14 };
    });
    // pines on mountains
    make(pineGeo(), treeMat, 170, () => {
      const p = randLand(12, 38);
      if (!p) return null;
      return { x: p.x, z: p.z, s: rnd(0.9, 1.6), rad: 0.5, top: 8 };
    });
    // rocks
    make(rockGeo(), vertexMat({ roughness: 1 }), 150, () => {
      const p = randLand(1.5, 40);
      if (!p) return null;
      return { x: p.x, z: p.z, s: rnd(0.8, 2.6), rad: 1.1, top: 1.8 };
    });
    // tsingy spires
    make(spireGeo(), vertexMat({ roughness: 1 }), 200, () => {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 50;
      const x = POIS[0].x + Math.cos(a) * d;
      const z = POIS[0].z + Math.sin(a) * d;
      if (this.groundY(x, z) < 2) return null;
      return { x, z, s: rnd(0.7, 2.0), rad: 0.8, top: 9 };
    });
    // lighthouse & landmarks could be added here
  }

  // ---------------------------------------------------------- spots
  private buildVehicleSpots() {
    const r = this.rng;
    const kinds = 4;
    void kinds;
    // along roads
    for (let tries = 0; tries < 400 && this.vehicleSpots.length < 30; tries++) {
      const road = this.roads[Math.floor(r() * this.roads.length)];
      const i = 8 + Math.floor(r() * (road.length - 16));
      const p = road[i];
      const lane = r() < 0.5 ? 1 : -1;
      const x = p.x + Math.cos(p.z) * 2.2 * lane;
      const z = p.y - Math.sin(p.z) * 2.2 * lane;
      if (this.groundY(x, z) < 1) continue;
      if (this.vehicleSpots.some((v) => Math.hypot(v.x - x, v.z - z) < 40)) continue;
      this.vehicleSpots.push({ x, z, heading: p.z + (lane > 0 ? 0 : Math.PI) + (r() - 0.5) * 0.2 });
    }
    // in towns
    for (const t of TOWNS) {
      for (let k = 0; k < 2; k++) {
        const road = this.roads.find((_, i) => ROAD_EDGES[i][0] === TOWNS.indexOf(t) || ROAD_EDGES[i][1] === TOWNS.indexOf(t));
        if (!road) continue;
        const from = ROAD_EDGES[this.roads.indexOf(road)][0] === TOWNS.indexOf(t);
        const i = from ? 8 + k * 5 : road.length - 9 - k * 5;
        const p = road[i];
        const x = p.x + Math.cos(p.z) * 3.2 * (k ? -1 : 1);
        const z = p.y - Math.sin(p.z) * 3.2 * (k ? -1 : 1);
        if (this.vehicleSpots.some((v) => Math.hypot(v.x - x, v.z - z) < 14)) continue;
        this.vehicleSpots.push({ x, z, heading: p.z + r() * 0.3 });
      }
    }
  }

  private buildLootSpots() {
    const r = this.rng;
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 320;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      if (this.groundY(x, z) < 1.4) continue;
      if (this.pointBlocked(x, this.groundY(x, z) + 0.5, z)) continue;
      this.lootSpots.push({ x, z });
    }
    // filter spots inside obstacles
    this.lootSpots = this.lootSpots.filter((p) => this.groundY(p.x, p.z) > 1 && !this.pointBlocked(p.x, this.groundY(p.x, p.z) + 0.5, p.z));
  }
}

function shade(c: number, k: number) {
  return new THREE.Color(c).multiplyScalar(k);
}

// ------------------------------------------------------------- tree geometries
function palmGeo() {
  const b = new GeoBuilder();
  const segs = 8;
  const H = 9;
  const lean = 1.6;
  let prev = new THREE.Vector3(0, 0, 0);
  for (let i = 0; i < segs; i++) {
    const t = (i + 1) / segs;
    const p = new THREE.Vector3(lean * t * t, H * t, 0);
    const mid = prev.clone().add(p).multiplyScalar(0.5);
    const len = prev.distanceTo(p);
    const r0 = 0.3 - 0.12 * (i / segs);
    const ang = Math.atan2(p.x - prev.x, p.y - prev.y);
    b.add(new THREE.CylinderGeometry(r0 * 0.9, r0, len * 1.02, 8), i % 2 ? 0x8d7556 : 0x7c6548, { pos: [mid.x, mid.y, 0], rot: [0, 0, -ang] });
    prev = p;
  }
  const top = prev;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    // frond: 4 segments drooping
    let pos = new THREE.Vector3(top.x, top.y, 0);
    let droop = 0.35;
    for (let s = 0; s < 4; s++) {
      const dir = new THREE.Vector3(Math.cos(a), -Math.sin(droop), Math.sin(a)).normalize();
      const len = 1.1;
      const np = pos.clone().addScaledVector(dir, len);
      const mid = pos.clone().add(np).multiplyScalar(0.5);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      b.add(new THREE.BoxGeometry(0.55 - s * 0.1, 0.04, len), s % 2 ? 0x4c9a35 : 0x3f8a2e, { pos: [mid.x, mid.y, mid.z], quat: q, jitter: 0.2 });
      pos = np;
      droop += 0.3;
    }
  }
  for (let i = 0; i < 3; i++) b.add(new THREE.SphereGeometry(0.2, 8, 6), 0x5a4020, { pos: [top.x + Math.cos(i * 2.1) * 0.3, top.y - 0.3, Math.sin(i * 2.1) * 0.3] });
  return b.build();
}

function leafyGeo() {
  const b = new GeoBuilder();
  b.add(new THREE.CylinderGeometry(0.16, 0.28, 3.6, 7), 0x6b4a2e, { pos: [0, 1.8, 0] });
  const greens = [0x3f8a35, 0x4a9a3c, 0x357a2f, 0x58a845];
  const blobs: [number, number, number, number][] = [
    [0, 4.6, 0, 1.9],
    [1.1, 3.9, 0.5, 1.4],
    [-1.0, 4.1, -0.6, 1.5],
    [0.2, 5.5, -0.3, 1.2],
    [-0.5, 3.8, 1.0, 1.2],
  ];
  blobs.forEach(([x, y, z, rr], i) => {
    const g = new THREE.IcosahedronGeometry(rr, 1);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const n = 1 + (Math.sin(k * 12.9898 + i) * 0.5 + 0.5) * 0.22;
      p.setXYZ(k, p.getX(k) * n, p.getY(k) * n * 0.85, p.getZ(k) * n);
    }
    b.add(g, greens[i % greens.length], { pos: [x, y, z], flat: true, jitter: 0.18 });
  });
  return b.build();
}

function ravenalaGeo() {
  const b = new GeoBuilder();
  b.add(new THREE.CylinderGeometry(0.15, 0.22, 2.6, 7), 0x7b6244, { pos: [0, 1.3, 0] });
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = -1.35 + (i / (n - 1)) * 2.7;
    // petiole + blade in the XY plane (fan)
    const cx = Math.sin(a);
    const cy = Math.cos(a);
    b.add(new THREE.CylinderGeometry(0.03, 0.04, 1.6, 5), 0x7fa04a, { pos: [cx * 0.8, 2.4 + cy * 0.8, 0], rot: [0, 0, -a] });
    b.add(new THREE.BoxGeometry(0.7, 2.0, 0.04), i % 2 ? 0x4aa03a : 0x3f9433, { pos: [cx * 2.4, 2.4 + cy * 2.4, 0], rot: [0, 0, -a], jitter: 0.2 });
  }
  return b.build();
}

function baobabGeo() {
  const b = new GeoBuilder();
  const prof = [
    [1.9, 0],
    [1.75, 1.0],
    [1.45, 3.5],
    [1.4, 6],
    [1.6, 8.5],
    [1.7, 10.5],
    [1.35, 12.2],
    [0.9, 13],
  ];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const trunk = new THREE.LatheGeometry(pts, 14);
  b.add(trunk, 0x8d7b68, { jitter: 0.12 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const L = 3.2 + (i % 2) * 1.2;
    const up = 0.9;
    const dir = new THREE.Vector3(dx, up, dz).normalize();
    const base = new THREE.Vector3(dx * 0.6, 12.4, dz * 0.6);
    const mid = base.clone().addScaledVector(dir, L / 2);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    b.add(new THREE.CylinderGeometry(0.2, 0.4, L, 6), 0x7d6c5a, { pos: [mid.x, mid.y, mid.z], quat: q });
    const tip = base.clone().addScaledVector(dir, L);
    const g = new THREE.IcosahedronGeometry(1.5, 1);
    b.add(g, 0x5a9a3a, { pos: [tip.x, tip.y + 0.4, tip.z], scale: [1.2, 0.55, 1.2], flat: true, jitter: 0.2 });
  }
  return b.build();
}

function pineGeo() {
  const b = new GeoBuilder();
  b.add(new THREE.CylinderGeometry(0.15, 0.25, 2.6, 6), 0x5a3f28, { pos: [0, 1.3, 0] });
  const cols = [0x2a6a3a, 0x2f7541, 0x246034];
  for (let i = 0; i < 5; i++) {
    const rr = 2.0 - i * 0.35;
    b.add(new THREE.ConeGeometry(rr, 2.0, 8), cols[i % 3], { pos: [0, 2.6 + i * 1.15, 0], flat: true, jitter: 0.12 });
  }
  return b.build();
}

function rockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const n = 0.75 + (Math.sin(i * 78.233) * 0.5 + 0.5) * 0.5;
    p.setXYZ(i, p.getX(i) * n * 1.15, p.getY(i) * n * 0.75, p.getZ(i) * n);
  }
  const b = new GeoBuilder();
  b.add(g, 0x858078, { flat: true, jitter: 0.25, pos: [0, 0.35, 0] });
  return b.build();
}

function spireGeo() {
  const b = new GeoBuilder();
  const g = new THREE.CylinderGeometry(0.15, 1.1, 9, 6, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + Math.sin(i * 3.17) * 0.25;
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * (2 - k));
  }
  b.add(g, 0x8f8c85, { pos: [0, 4.4, 0], flat: true, jitter: 0.3 });
  b.add(new THREE.CylinderGeometry(0.1, 0.5, 4.5, 5), 0x7d7a73, { pos: [0.9, 2.2, 0.4], rot: [0.1, 0, -0.15], flat: true, jitter: 0.3 });
  return b.build();
}
