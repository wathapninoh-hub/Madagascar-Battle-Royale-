// Pure terrain + world-layout data (no three.js dependency so it can be tested in node)
export const WW = 1200;
export const WD = 1600;
export const CELL = 3;
export const GX = WW / CELL + 1;
export const GZ = Math.ceil(WD / CELL) + 1;
export const H = new Float32Array(GX * GZ);

export function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sm = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const hash = (ix: number, iz: number) => {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
export function vnoise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
export function fbm(x: number, z: number, oct = 4) {
  let a = 0.5, f = 1, s = 0, n = 0;
  for (let i = 0; i < oct; i++) {
    s += vnoise(x * f, z * f) * a; n += a; a *= 0.5; f *= 2.03;
  }
  return s / n;
}
const gauss = (a: number, b: number) => Math.exp(-(a * a + b * b));

export type Zone = { x: number; z: number; r: number; bl: number; h: number; kind: string };
export type POI = { id: string; name: string; kind: string; x: number; z: number; r: number };
export type Lake = { x: number; z: number; r: number; level: number };
export type River = { pts: number[][]; L: number[]; width: number };
export type Road = { pts: number[][]; kind: 'highway' | 'dirt' };

export const POIS: POI[] = [
  { id: 'city', name: 'Antananarivo', kind: 'city', x: 20, z: -40, r: 125 },
  { id: 'v1', name: 'Ambohimanga', kind: 'village', x: -200, z: -200, r: 55 },
  { id: 'v2', name: 'Andasibe', kind: 'village', x: 170, z: -330, r: 55 },
  { id: 'v3', name: 'Ambatolampy', kind: 'village', x: -170, z: 120, r: 55 },
  { id: 'v4', name: 'Morondava', kind: 'village', x: -230, z: 340, r: 55 },
  { id: 'v5', name: 'Mahambo', kind: 'village', x: 235, z: 90, r: 55 },
  { id: 'v6', name: 'Antsirabe', kind: 'village', x: 150, z: 290, r: 55 },
  { id: 'v7', name: 'Sambava', kind: 'village', x: -40, z: -420, r: 55 },
  { id: 'm1', name: 'Fort Vohimasina', kind: 'military', x: 40, z: 450, r: 75 },
  { id: 'm2', name: 'Camp Ankarana', kind: 'military', x: -215, z: -390, r: 70 },
  { id: 'range', name: 'Training Ground', kind: 'range', x: -30, z: 250, r: 55 },
  { id: 'rice1', name: 'Rice Terraces', kind: 'rice', x: -100, z: -20, r: 55 },
  { id: 'rice2', name: 'Rice Fields', kind: 'rice', x: 60, z: -275, r: 55 },
  { id: 'rice3', name: 'Rice Fields', kind: 'rice', x: 115, z: 215, r: 45 },
  { id: 'rice4', name: 'Rice Fields', kind: 'rice', x: -90, z: 220, r: 45 },
];
export const LAKES: Lake[] = [
  { x: -75, z: -300, r: 42, level: 0 },
  { x: 110, z: 20, r: 38, level: 0 },
  { x: -120, z: 440, r: 34, level: 0 },
];
export const ZONES: Zone[] = [];
export const RIVERS: River[] = [];
export const ROADS: Road[] = [];
let ready = false;

const rotC = Math.cos(0.22), rotS = Math.sin(0.22);
export function baseH(x: number, z: number) {
  const wx = x + (fbm(x * 0.0028 + 11.3, z * 0.0028 + 2.1, 3) - 0.5) * 170;
  const wz = z + (fbm(x * 0.0028 + 4.7, z * 0.0028 + 9.9, 3) - 0.5) * 220;
  const u = wx * rotC + wz * rotS, v = -wx * rotS + wz * rotC;
  const d = Math.hypot(u / 385, v / 640);
  const s = 1 - d;
  let h = s < 0 ? -0.6 + s * 75 : -0.6 + 17 * Math.sqrt(s);
  const land = sm(0, 0.12, s);
  h += (fbm(x * 0.006, z * 0.006, 4) - 0.5) * 16 * land;
  const rid = sm(0.66, 0.97, 1 - Math.abs(2 * fbm(x * 0.0036 + 3, z * 0.0036 + 9, 4) - 1));
  const hl = Math.max(
    gauss((x - 30) / 170, (z + 30) / 380),
    gauss((x + 10) / 170, (z + 480) / 150) * 1.2,
    gauss((x - 20) / 150, (z - 390) / 170) * 0.9
  );
  h += 95 * rid * rid * hl * sm(0.05, 0.3, s);
  return h;
}

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
  const cx = ax + dx * t, cz = az + dz * t;
  return { d: Math.hypot(px - cx, pz - cz), t };
}

export function riverDist(x: number, z: number) {
  let best = 1e9;
  for (const r of RIVERS) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const d = segDist(x, z, a[0], a[1], b[0], b[1]).d;
      if (d < best) best = d;
    }
  }
  return best;
}

function rawH(x: number, z: number) {
  let h = baseH(x, z);
  for (let i = 0; i < ZONES.length; i++) {
    const zn = ZONES[i];
    const dd = Math.hypot(x - zn.x, z - zn.z);
    if (dd < zn.r + zn.bl) {
      const t = 1 - sm(0, 1, (dd - zn.r) / zn.bl);
      h += (zn.h - h) * t;
    }
  }
  // Rova hill in the capital
  const c = POIS[0];
  h += 24 * Math.exp(-(((x - (c.x + 46)) / 38) ** 2 + ((z - (c.z - 46)) / 38) ** 2));
  for (const lk of LAKES) {
    const d = Math.hypot(x - lk.x, z - lk.z);
    if (d < lk.r * 1.1) {
      const t = 1 - sm(lk.r * 0.55, lk.r, d);
      h += (lk.level - 3 - h) * t;
    }
  }
  for (const rv of RIVERS) {
    const P = rv.pts;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1];
      if (x < Math.min(a[0], b[0]) - 20 || x > Math.max(a[0], b[0]) + 20 || z < Math.min(a[1], b[1]) - 20 || z > Math.max(a[1], b[1]) + 20) continue;
      const { d, t } = segDist(x, z, a[0], a[1], b[0], b[1]);
      if (d > 20) continue;
      const L = lerp(rv.L[i], rv.L[i + 1], t);
      const w = 1 - sm(4.5, 19, d);
      const target = L - 1.1;
      if (h > target) h += (target - h) * w;
    }
  }
  return h;
}

function meander(a: number[], b: number[], seed: number, amp: number, step = 28) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(2, Math.round(len / step));
  const nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
  const out: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const off = (fbm(t * 4 + seed, seed * 1.7, 2) - 0.5) * 2 * amp * Math.sin(Math.PI * t);
    out.push([lerp(a[0], b[0], t) + nx * off, lerp(a[1], b[1], t) + nz * off]);
  }
  return out;
}

function polyline(ctrl: number[][], seed: number, amp: number, step?: number) {
  let out: number[][] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const seg = meander(ctrl[i], ctrl[i + 1], seed + i * 3.1, amp, step);
    if (i > 0) seg.shift();
    out = out.concat(seg);
  }
  return out;
}

const roadMask = new Uint8Array(300 * 400);
export function roadAt(x: number, z: number) {
  const i = Math.floor((x + 600) / 4), j = Math.floor((z + 800) / 4);
  if (i < 0 || j < 0 || i >= 300 || j >= 400) return 0;
  return roadMask[j * 300 + i];
}

export function poi(id: string) {
  return POIS.find((p) => p.id === id)!;
}

export function initTerrain() {
  if (ready) return;
  // zones
  for (const p of POIS) {
    const bh = baseH(p.x, p.z);
    const bl = p.kind === 'city' ? 90 : 55;
    ZONES.push({ x: p.x, z: p.z, r: p.r, bl, h: Math.max(bh, p.kind === 'rice' ? 7 : 5), kind: p.kind });
  }
  for (const lk of LAKES) {
    const h0 = Math.max(baseH(lk.x, lk.z), 5);
    lk.level = h0 - 1;
    ZONES.push({ x: lk.x, z: lk.z, r: lk.r * 1.3, bl: 45, h: h0, kind: 'lake' });
  }
  // rivers (source -> mouth)
  const rdefs = [
    [[-30, -170], [40, -110], [120, -80], [190, -40], [250, 0], [330, 30], [430, 50]],
    [[-40, 90], [-80, 190], [-60, 300], [-130, 400], [-200, 470], [-290, 520], [-420, 560]],
  ];
  rdefs.forEach((c, k) => {
    const pts = polyline(c, 5 + k * 9, 14, 24);
    const L: number[] = [];
    let prev = 1e9;
    for (const p of pts) {
      const bh = baseH(p[0], p[1]);
      prev = Math.min(prev, bh - 0.5);
      L.push(Math.max(0.35, prev));
    }
    RIVERS.push({ pts, L, width: 22 });
  });
  const cx = (id: string) => { const p = poi(id); return [p.x, p.z]; };
  const hw = (ids: string[], seed: number) => ROADS.push({ pts: polyline(ids.map(cx), seed, 22, 30), kind: 'highway' });
  const dt = (ids: string[], seed: number) => ROADS.push({ pts: polyline(ids.map(cx), seed, 18, 26), kind: 'dirt' });
  hw(['v7', 'city', 'range', 'm1'], 21);
  hw(['city', 'v5'], 33);
  hw(['city', 'v3', 'v4'], 41);
  dt(['v7', 'v2', 'rice2', 'city'], 52);
  dt(['v1', 'rice1', 'city'], 63);
  dt(['v6', 'rice3', 'city'], 74);
  dt(['v1', 'm2', 'v7'], 85);
  dt(['range', 'v6'], 96);
  dt(['v3', 'rice4', 'range'], 107);
  dt(['v2', 'v5'], 118);
  // road mask
  for (const r of ROADS) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
      for (let k = 0; k <= n; k++) {
        const x = lerp(a[0], b[0], k / n), z = lerp(a[1], b[1], k / n);
        const rad = r.kind === 'highway' ? 7 : 5;
        for (let dx = -rad; dx <= rad; dx += 2) for (let dz = -rad; dz <= rad; dz += 2) {
          if (dx * dx + dz * dz > rad * rad) continue;
          const ii = Math.floor((x + dx + 600) / 4), jj = Math.floor((z + dz + 800) / 4);
          if (ii >= 0 && jj >= 0 && ii < 300 && jj < 400) roadMask[jj * 300 + ii] = 1;
        }
      }
    }
  }
  for (let j = 0; j < GZ; j++) {
    for (let i = 0; i < GX; i++) {
      H[j * GX + i] = rawH(i * CELL - WW / 2, j * CELL - WD / 2);
    }
  }
  ready = true;
}

export function heightAt(x: number, z: number) {
  const fx = (x + WW / 2) / CELL, fz = (z + WD / 2) / CELL;
  const ix = clamp(Math.floor(fx), 0, GX - 2), iz = clamp(Math.floor(fz), 0, GZ - 2);
  const tx = clamp(fx - ix, 0, 1), tz = clamp(fz - iz, 0, 1);
  const o = iz * GX + ix;
  const a = H[o], b = H[o + 1], c = H[o + GX], d = H[o + GX + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
export function slopeAt(x: number, z: number) {
  const e = 3;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}
export function forestAt(x: number, z: number) {
  const h = heightAt(x, z);
  if (h < 2.6 || h > 90) return 0;
  for (const zn of ZONES) {
    if (zn.kind === 'rice' || zn.kind === 'lake') { if (Math.hypot(x - zn.x, z - zn.z) < zn.r * 1.05) return 0; continue; }
    if (Math.hypot(x - zn.x, z - zn.z) < zn.r * 0.95) return 0;
  }
  if (roadAt(x, z)) return 0;
  const n = fbm(x * 0.009 + 50, z * 0.009 + 20, 4) + 0.14 * (x / 400) + 0.05;
  return clamp((n - 0.5) * 4, 0, 1) * (1 - sm(60, 90, h) * 0.8);
}
