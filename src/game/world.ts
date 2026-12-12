import * as THREE from 'three';
import {
  initTerrain, heightAt, slopeAt, forestAt, fbm, sm, lerp, clamp, mulberry32,
  POIS, ROADS, RIVERS, LAKES, WW, WD, poi,
} from './terrain';
import { Batch, BuildCtx, ColliderGrid, LootSpot, TreeSpot, buildTown } from './buildings';
import { Vegetation } from './vegetation';
import { Environment } from './environment';
import { detailTexture } from './textures';
import { Quality } from './config';

const PX = 1.92; // pixels per metre on the colour map
const wxp = (x: number) => (x + WW / 2) * PX;
const wzp = (z: number) => (z + WD / 2) * PX;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export type Hit = { dist: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; kind: 'terrain' | 'box' | 'circle' };

export class World {
  scene: THREE.Scene;
  cols = new ColliderGrid();
  env!: Environment;
  veg!: Vegetation;
  loot: LootSpot[] = [];
  footprints: { x: number; z: number; w: number; d: number }[] = [];
  mapCanvas!: HTMLCanvasElement;
  terrain!: THREE.Mesh;
  buildings!: THREE.Group;
  cityMat: THREE.MeshStandardMaterial | null = null;
  rangeTargets: { x: number; z: number; dist: number }[] = [];
  private _q: any[] = [];

  constructor(scene: THREE.Scene) { this.scene = scene; }

  static async create(scene: THREE.Scene, quality: Quality, onProgress: (p: number, msg?: string) => void) {
    const w = new World(scene);
    onProgress(0.02, 'terrain');
    await tick();
    initTerrain();
    onProgress(0.12, 'sky');
    await tick();
    w.env = new Environment(scene);
    w.env.setQuality(quality);
    onProgress(0.16, 'buildings');
    await tick();
    const ctx: BuildCtx = { batch: new Batch(), cols: w.cols, loot: w.loot, trees: [] as TreeSpot[], footprints: w.footprints, rng: mulberry32(4242) };
    buildTown(ctx);
    w.buildings = ctx.batch.build();
    w.cityMat = (ctx.batch as any).cityMat;
    w.env.cityMat = w.cityMat;
    scene.add(w.buildings);
    const rp = poi('range');
    for (const lx of [-18, -6, 6, 18]) for (const dist of [15, 30, 50, 75]) w.rangeTargets.push({ x: rp.x + lx, z: rp.z + 36 - dist, dist });
    onProgress(0.3, 'colormap');
    await tick();
    w.buildTerrain();
    onProgress(0.42, 'vegetation');
    await tick();
    w.veg = new Vegetation(scene, w.cols);
    await w.veg.build(ctx.trees, (p) => onProgress(0.42 + p * 0.45));
    onProgress(0.9, 'water');
    await tick();
    w.env.buildWater();
    // filter loot spots
    w.loot = w.loot.filter((l) => heightAt(l.x, l.z) > 1.6 && !w.insideSolid(l.x, l.z));
    onProgress(0.96, 'done');
    return w;
  }

  insideSolid(x: number, z: number) {
    for (const c of this.cols.query(x, z, 0.5, this._q)) {
      if (c.t === 0 && x > c.x0 - 0.4 && x < c.x1 + 0.4 && z > c.z0 - 0.4 && z < c.z1 + 0.4) return true;
      if (c.t === 1 && Math.hypot(x - c.x, z - c.z) < c.r + 0.4) return true;
    }
    return false;
  }

  buildTerrain() {
    const cw = 2304, ch = 3072;
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d')!;
    // ---- biome pass (low-res) ----
    const bw = 480, bh = 640;
    const low = document.createElement('canvas');
    low.width = bw; low.height = bh;
    const lctx = low.getContext('2d')!;
    const img = lctx.createImageData(bw, bh);
    const col = new THREE.Color();
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const x = -WW / 2 + (i + 0.5) * 2.5, z = -WD / 2 + (j + 0.5) * 2.5;
      const h = heightAt(x, z), sl = slopeAt(x, z);
      const n = fbm(x * 0.02, z * 0.02, 3), n2 = fbm(x * 0.07 + 9, z * 0.07, 2);
      let r: number, g: number, b: number;
      // lowland grass by region
      const dry = sm(-40, -160, x);
      const gc = col.setRGB(0.28 + 0.1 * n2, 0.48 + 0.1 * n2, 0.2).lerp(new THREE.Color(0.6, 0.55, 0.27), dry * 0.8);
      r = gc.r; g = gc.g; b = gc.b;
      // laterite red earth
      const red = sm(0.58, 0.68, n) * sm(8, 14, h);
      r = lerp(r, 0.55, red * 0.7); g = lerp(g, 0.27, red * 0.7); b = lerp(b, 0.14, red * 0.7);
      // highlands
      const hi = sm(40, 75, h);
      r = lerp(r, 0.42, hi); g = lerp(g, 0.42, hi); b = lerp(b, 0.3, hi);
      // rock on slopes
      const rk = sm(0.45, 0.85, sl) + sm(80, 100, h);
      r = lerp(r, 0.38, clamp(rk, 0, 1)); g = lerp(g, 0.36, clamp(rk, 0, 1)); b = lerp(b, 0.33, clamp(rk, 0, 1));
      // forest darkening
      const f = forestAt(x, z);
      r = lerp(r, r * 0.55, f); g = lerp(g, g * 0.72, f); b = lerp(b, b * 0.5, f);
      // beach & seabed
      const sand = 1 - sm(1.4, 3.4, h);
      r = lerp(r, 0.85, sand); g = lerp(g, 0.78, sand); b = lerp(b, 0.58, sand);
      const sea = 1 - sm(-6, 0.0, h);
      r = lerp(r, 0.42, sea); g = lerp(g, 0.58, sea); b = lerp(b, 0.55, sea);
      const o = (j * bw + i) * 4;
      img.data[o] = r * 255; img.data[o + 1] = g * 255; img.data[o + 2] = b * 255; img.data[o + 3] = 255;
    }
    lctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(low, 0, 0, cw, ch);
    // speckle for texture richness
    const rr = mulberry32(55);
    for (let k = 0; k < 24000; k++) {
      ctx.fillStyle = rr() < 0.5 ? 'rgba(20,40,10,0.07)' : 'rgba(255,255,210,0.05)';
      const s = (2 + rr() * 6) * PX / 1.28;
      ctx.fillRect(rr() * cw, rr() * ch, s, s);
    }
    // rivers & lakes beds
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const rv of RIVERS) {
      ctx.strokeStyle = '#7a6d4e'; ctx.lineWidth = 34 * PX / 1.28 * 1.1;
      ctx.beginPath();
      rv.pts.forEach((p, i) => (i ? ctx.lineTo(wxp(p[0]), wzp(p[1])) : ctx.moveTo(wxp(p[0]), wzp(p[1]))));
      ctx.stroke();
      ctx.strokeStyle = '#5e5a45'; ctx.lineWidth = 16 * PX;
      ctx.stroke();
    }
    for (const lk of LAKES) {
      const g = ctx.createRadialGradient(wxp(lk.x), wzp(lk.z), lk.r * 0.3 * PX, wxp(lk.x), wzp(lk.z), lk.r * 1.15 * PX);
      g.addColorStop(0, '#4d5a48'); g.addColorStop(0.75, '#6e684e'); g.addColorStop(1, 'rgba(110,104,78,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(wxp(lk.x), wzp(lk.z), lk.r * 1.2 * PX, 0, 7); ctx.fill();
    }
    // zone grounds
    for (const p of POIS) {
      const x = wxp(p.x), y = wzp(p.z);
      if (p.kind === 'village') {
        const g = ctx.createRadialGradient(x, y, 5, x, y, p.r * PX * 0.95);
        g.addColorStop(0, 'rgba(165,122,78,0.95)'); g.addColorStop(0.6, 'rgba(150,115,72,0.55)'); g.addColorStop(1, 'rgba(150,115,72,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, p.r * PX, 0, 7); ctx.fill();
      } else if (p.kind === 'rice') this.paintRice(ctx, p.x, p.z, p.r, mulberry32(p.x * 7 + p.z));
      else if (p.kind === 'city') this.paintCity(ctx, p);
      else if (p.kind === 'military') {
        ctx.fillStyle = 'rgba(112,108,94,0.9)'; ctx.fillRect(x - 60 * PX, y - 52 * PX, 120 * PX, 104 * PX);
        ctx.fillStyle = 'rgba(70,70,66,0.9)'; ctx.fillRect(x - 60 * PX, y - 6 * PX, 120 * PX, 9 * PX); ctx.fillRect(x - 5 * PX, y - 52 * PX, 9 * PX, 104 * PX);
        const g = ctx.createRadialGradient(x, y, 40 * PX, x, y, 85 * PX);
        g.addColorStop(0, 'rgba(120,100,70,0.6)'); g.addColorStop(1, 'rgba(120,100,70,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 85 * PX, 0, 7); ctx.fill();
      } else if (p.kind === 'range') {
        const g = ctx.createRadialGradient(x, y, 10, x, y, p.r * PX);
        g.addColorStop(0, 'rgba(150,125,80,0.9)'); g.addColorStop(1, 'rgba(150,125,80,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, p.r * PX, 0, 7); ctx.fill();
        for (const lx of [-18, -6, 6, 18]) {
          ctx.fillStyle = 'rgba(190,160,100,0.85)'; ctx.fillRect(x + (lx - 2.2) * PX, y - 50 * PX, 4.4 * PX, 88 * PX);
        }
        ctx.fillStyle = 'rgba(230,230,220,0.9)';
        for (const d of [15, 30, 50, 75]) ctx.fillRect(x - 24 * PX, y + (36 - d) * PX, 48 * PX, 0.5 * PX);
      }
    }
    // roads
    for (const kind of ['dirt', 'highway'] as const) {
      for (const rd of ROADS) {
        if (rd.kind !== kind) continue;
        const path = () => { ctx.beginPath(); rd.pts.forEach((p, i) => (i ? ctx.lineTo(wxp(p[0]), wzp(p[1])) : ctx.moveTo(wxp(p[0]), wzp(p[1])))); };
        if (kind === 'dirt') {
          ctx.strokeStyle = 'rgba(120,84,50,0.65)'; ctx.lineWidth = 7.4 * PX; path(); ctx.stroke();
          ctx.strokeStyle = '#b48554'; ctx.lineWidth = 5.4 * PX; path(); ctx.stroke();
          ctx.strokeStyle = 'rgba(120,84,50,0.55)'; ctx.lineWidth = 0.7 * PX;
          for (const o of [-1.2, 1.2]) { ctx.save(); ctx.translate(o * PX, 0); path(); ctx.stroke(); ctx.restore(); }
        } else {
          ctx.strokeStyle = 'rgba(70,60,50,0.55)'; ctx.lineWidth = 10 * PX; path(); ctx.stroke();
          ctx.strokeStyle = '#3d3d41'; ctx.lineWidth = 8 * PX; path(); ctx.stroke();
          ctx.strokeStyle = 'rgba(235,225,150,0.85)'; ctx.lineWidth = 0.35 * PX; ctx.setLineDash([3 * PX, 5 * PX]); path(); ctx.stroke(); ctx.setLineDash([]);
        }
      }
    }
    // building contact shadows (ambient occlusion approximation)
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (const f of this.footprints) ctx.fillRect(wxp(f.x - f.w / 2 - 0.9), wzp(f.z - f.d / 2 - 0.9), (f.w + 1.8) * PX, (f.d + 1.8) * PX);
    ctx.fillStyle = 'rgba(30,25,20,0.35)';
    for (const f of this.footprints) ctx.fillRect(wxp(f.x - f.w / 2), wzp(f.z - f.d / 2), f.w * PX, f.d * PX);

    // ---- minimap ----
    const mc = document.createElement('canvas');
    mc.width = 600; mc.height = 800;
    const mctx = mc.getContext('2d')!;
    mctx.fillStyle = '#12394f'; mctx.fillRect(0, 0, 600, 800);
    mctx.drawImage(canvas, 0, 0, 600, 800);
    const mp = mctx.getImageData(0, 0, 600, 800);
    for (let j = 0; j < 800; j++) for (let i = 0; i < 600; i++) {
      const h = heightAt(-600 + (i + 0.5) * 2, -800 + (j + 0.5) * 2);
      if (h < 0) {
        const d = clamp(-h / 14, 0, 1);
        const o = (j * 600 + i) * 4;
        mp.data[o] = lerp(40, 14, d); mp.data[o + 1] = lerp(120, 52, d); mp.data[o + 2] = lerp(140, 82, d);
      }
    }
    mctx.putImageData(mp, 0, 0);
    mctx.strokeStyle = '#3d8fc0'; mctx.lineCap = 'round'; mctx.lineWidth = 6;
    for (const rv of RIVERS) { mctx.beginPath(); rv.pts.forEach((p, i) => (i ? mctx.lineTo((p[0] + 600) / 2, (p[1] + 800) / 2) : mctx.moveTo((p[0] + 600) / 2, (p[1] + 800) / 2))); mctx.stroke(); }
    mctx.fillStyle = '#3d8fc0';
    for (const lk of LAKES) { mctx.beginPath(); mctx.arc((lk.x + 600) / 2, (lk.z + 800) / 2, lk.r / 2 * 1.05, 0, 7); mctx.fill(); }
    this.mapCanvas = mc;

    // ---- mesh ----
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
    const geo = new THREE.PlaneGeometry(WW, WD, 300, 400);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const detail = detailTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.detailMap = { value: detail };
      s.fragmentShader = 'uniform sampler2D detailMap;\n' + s.fragmentShader.replace('#include <map_fragment>', `
        vec4 sampledDiffuseColor = texture2D( map, vMapUv );
        float dd = texture2D(detailMap, vMapUv * vec2(260.0, 347.0)).r * texture2D(detailMap, vMapUv * vec2(41.0, 55.0)).g * 1.9;
        sampledDiffuseColor.rgb *= mix(1.0, dd, 0.7);
        diffuseColor *= sampledDiffuseColor;`);
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    this.terrain = mesh;
    this.scene.add(mesh);
  }

  private paintRice(ctx: CanvasRenderingContext2D, cx: number, cz: number, R: number, r: () => number) {
    ctx.save();
    ctx.beginPath(); ctx.arc(wxp(cx), wzp(cz), R * PX * 1.05, 0, 7); ctx.clip();
    ctx.translate(wxp(cx), wzp(cz)); ctx.rotate(r() * 1.5);
    ctx.fillStyle = '#6c8a3a'; ctx.fillRect(-R * PX * 1.2, -R * PX * 1.2, R * 2.4 * PX, R * 2.4 * PX);
    const cell = 9 * PX;
    for (let i = -8; i < 8; i++) for (let j = -8; j < 8; j++) {
      const t = r();
      ctx.fillStyle = t < 0.4 ? '#86b04a' : t < 0.7 ? '#a5c65a' : t < 0.85 ? '#5f9a3d' : '#c3b863';
      ctx.fillRect(i * cell + 1.5, j * cell + 1.5, cell - 3, cell * (0.9 + r() * 0.1));
    }
    ctx.strokeStyle = 'rgba(100,82,50,0.9)'; ctx.lineWidth = 2.2;
    for (let i = -8; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(i * cell, -9 * cell); ctx.lineTo(i * cell, 9 * cell); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-9 * cell, i * cell); ctx.lineTo(9 * cell, i * cell); ctx.stroke(); }
    ctx.restore();
  }

  private paintCity(ctx: CanvasRenderingContext2D, p: { x: number; z: number }) {
    const x = wxp(p.x), y = wzp(p.z);
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, 150 * PX, 0, 7);
    const g = ctx.createRadialGradient(x, y, 90 * PX, x, y, 150 * PX);
    g.addColorStop(0, 'rgba(128,122,112,1)'); g.addColorStop(0.7, 'rgba(128,122,112,0.8)'); g.addColorStop(1, 'rgba(128,122,112,0)');
    ctx.fillStyle = g; ctx.fill();
    ctx.clip();
    const P = 46;
    for (let i = -4; i <= 3; i++) {
      const o = (i + 0.5) * P;
      ctx.fillStyle = '#4a4a4c'; ctx.fillRect(wxp(p.x + o - 5.5), y - 150 * PX, 11 * PX, 300 * PX);
      ctx.fillRect(x - 150 * PX, wzp(p.z + o - 5.5), 300 * PX, 11 * PX);
      ctx.fillStyle = 'rgba(220,210,140,0.8)';
      ctx.fillRect(wxp(p.x + o - 0.15), y - 150 * PX, 0.3 * PX, 300 * PX);
      ctx.fillRect(x - 150 * PX, wzp(p.z + o - 0.15), 300 * PX, 0.3 * PX);
    }
    ctx.restore();
  }

  // ---------- gameplay queries ----------
  groundAt(x: number, z: number, feetY: number) {
    let h = heightAt(x, z);
    for (const c of this.cols.query(x, z, 0.5, this._q)) {
      if (c.t === 0) {
        if (x > c.x0 - 0.15 && x < c.x1 + 0.15 && z > c.z0 - 0.15 && z < c.z1 + 0.15 && c.top <= feetY + 0.62 && c.top > h) h = c.top;
      }
    }
    return h;
  }

  resolve(p: { x: number; y: number; z: number }, radius: number, height: number) {
    for (let it = 0; it < 2; it++) {
      for (const c of this.cols.query(p.x, p.z, radius + 1, this._q)) {
        if (c.bot >= p.y + height || c.top <= p.y + 0.55) continue;
        if (c.t === 0) {
          const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1);
          const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
          if (d2 >= radius * radius) continue;
          if (d2 > 1e-8) { const d = Math.sqrt(d2), push = radius - d; p.x += dx / d * push; p.z += dz / d * push; }
          else {
            const l = p.x - c.x0, r = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, r, t, b);
            if (m === l) p.x = c.x0 - radius; else if (m === r) p.x = c.x1 + radius; else if (m === t) p.z = c.z0 - radius; else p.z = c.z1 + radius;
          }
        } else {
          const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), rr = c.r + radius;
          if (d >= rr) continue;
          if (d < 1e-5) { p.x += rr; continue; }
          p.x = c.x + dx / d * rr; p.z = c.z + dz / d * rr;
        }
      }
    }
  }

  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxD: number): Hit | null {
    let best: Hit | null = null;
    // terrain march
    let t = 0, prevT = 0;
    const step = 1.5;
    let hitT = -1;
    while (t < maxD) {
      t = Math.min(maxD, t + step);
      const y = oy + dy * t, h = heightAt(ox + dx * t, oz + dz * t);
      if (y < h) {
        let a = prevT, b = t;
        for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (oy + dy * m < heightAt(ox + dx * m, oz + dz * m)) b = m; else a = m; }
        hitT = b; break;
      }
      prevT = t;
      if (t >= maxD) break;
    }
    if (hitT >= 0) {
      const x = ox + dx * hitT, z = oz + dz * hitT;
      const e = 1.5;
      const nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e);
      const nl = Math.hypot(nx, 2 * e, nz);
      best = { dist: hitT, x, y: oy + dy * hitT, z, nx: nx / nl, ny: 2 * e / nl, nz: nz / nl, kind: 'terrain' };
    }
    const lim = best ? best.dist : maxD;
    const seen = new Set<any>();
    const cell = this.cols.cell;
    for (let s = 0; s <= lim + cell * 0.5; s += cell * 0.45) {
      const px = ox + dx * Math.min(s, lim), pz = oz + dz * Math.min(s, lim);
      const list = this.cols.cellAt(px, pz);
      if (!list) continue;
      for (const c of list) {
        if (seen.has(c)) continue;
        seen.add(c);
        if (c.t === 0) {
          let t0 = 0, t1 = lim, nx = 0, ny = 0, nz = 0;
          const slab = (o: number, d: number, lo: number, hi: number, axis: number) => {
            if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
            let a = (lo - o) / d, b = (hi - o) / d, sg = -1;
            if (a > b) { const tt = a; a = b; b = tt; sg = 1; }
            if (a > t0) { t0 = a; nx = ny = nz = 0; if (axis === 0) nx = sg; else if (axis === 1) ny = sg; else nz = sg; }
            if (b < t1) t1 = b;
            return t0 <= t1;
          };
          if (slab(ox, dx, c.x0, c.x1, 0) && slab(oy, dy, c.bot, c.top, 1) && slab(oz, dz, c.z0, c.z1, 2) && t0 > 0 && t0 < (best ? best.dist : maxD)) {
            best = { dist: t0, x: ox + dx * t0, y: oy + dy * t0, z: oz + dz * t0, nx, ny, nz, kind: 'box' };
          }
        } else {
          const fx = ox - c.x, fz = oz - c.z;
          const a = dx * dx + dz * dz;
          if (a < 1e-9) continue;
          const bq = fx * dx + fz * dz, cq = fx * fx + fz * fz - c.r * c.r;
          const disc = bq * bq - a * cq;
          if (disc < 0) continue;
          const t0 = (-bq - Math.sqrt(disc)) / a;
          if (t0 > 0 && t0 < (best ? best.dist : maxD)) {
            const y = oy + dy * t0;
            if (y >= c.bot && y <= c.top) {
              const x = ox + dx * t0, z = oz + dz * t0;
              best = { dist: t0, x, y, z, nx: (x - c.x) / c.r, ny: 0, nz: (z - c.z) / c.r, kind: 'circle' };
            }
          }
        }
      }
    }
    return best;
  }

  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    return !this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.6);
  }

  update(dt: number, cam: THREE.Camera, focus: THREE.Vector3, eff: { view: number; lod: number; grass: number; grassR: number }, advanceTime: boolean) {
    this.env.update(dt, cam, focus, advanceTime);
    this.veg.update(dt, cam.position, eff);
  }
}
