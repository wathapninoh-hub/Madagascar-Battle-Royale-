import * as THREE from "three";
import { makeCanvas } from "./util";

export interface SkyPreset {
  horizon: number;
  zenith: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  sun: number;
  sunI: number;
  sunDir: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiI: number;
  cloud: number;
  exposure: number;
}

export const PRESETS: Record<string, SkyPreset> = {
  day: {
    horizon: 0xd2e8f6,
    zenith: 0x3a82d6,
    fog: 0xc9deee,
    fogNear: 180,
    fogFar: 1100,
    sun: 0xfff0d2,
    sunI: 2.6,
    sunDir: [0.45, 0.82, 0.35],
    hemiSky: 0xbfdcff,
    hemiGround: 0x7a7458,
    hemiI: 1.05,
    cloud: 0xffffff,
    exposure: 1.0,
  },
  dawn: {
    horizon: 0xffbe88,
    zenith: 0x3f5f9e,
    fog: 0xf0bd98,
    fogNear: 90,
    fogFar: 1000,
    sun: 0xffb866,
    sunI: 2.9,
    sunDir: [0.85, 0.3, 0.25],
    hemiSky: 0xffc8a0,
    hemiGround: 0x5a4a44,
    hemiI: 0.8,
    cloud: 0xffd2b0,
    exposure: 1.0,
  },
};

function cloudTexture() {
  const c = makeCanvas(256, 256);
  const g = c.getContext("2d")!;
  for (let i = 0; i < 26; i++) {
    const x = 70 + Math.random() * 116;
    const y = 100 + Math.random() * 70 - (i % 3) * 10;
    const r = 30 + Math.random() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(255,255,255,0.55)");
    gr.addColorStop(0.6, "rgba(255,255,255,0.22)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // flat darker base for volume
  const gr2 = g.createLinearGradient(0, 100, 0, 200);
  gr2.addColorStop(0, "rgba(120,140,170,0)");
  gr2.addColorStop(1, "rgba(120,140,170,0.25)");
  g.globalCompositeOperation = "source-atop";
  g.fillStyle = gr2;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sunTexture() {
  const c = makeCanvas(256, 256);
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.06, "rgba(255,250,230,1)");
  gr.addColorStop(0.12, "rgba(255,230,170,0.55)");
  gr.addColorStop(0.4, "rgba(255,200,130,0.12)");
  gr.addColorStop(1, "rgba(255,200,130,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Sky {
  dome: THREE.Mesh;
  sun: THREE.Sprite;
  hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  light = new THREE.DirectionalLight(0xffffff, 2);
  clouds = new THREE.Group();
  cloudMats: THREE.SpriteMaterial[] = [];
  fog = new THREE.Fog(0xc9deee, 180, 1100);
  preset: SkyPreset = PRESETS.day;
  sunDir = new THREE.Vector3();
  private cloudData: { s: THREE.Sprite; sp: number }[] = [];
  // v2.0.1 perf: effective-quality levers driven by Game.applyEffective()
  private fogScale = 1;
  private baseFogNear = PRESETS.day.fogNear;
  private baseFogFar = PRESETS.day.fogFar;
  private lastSnapX = Number.NaN;
  private lastSnapZ = Number.NaN;
  private lastSunDir = new THREE.Vector3(0, 0, 0);

  constructor(scene: THREE.Scene) {
    const geo = new THREE.SphereGeometry(3400, 24, 16);
    const cols = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    this.dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);
    this.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture(), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    this.sun.scale.setScalar(900);
    this.sun.renderOrder = -9;
    scene.add(this.sun);
    scene.add(this.hemi);
    this.light.castShadow = true;
    this.light.shadow.camera.left = -60;
    this.light.shadow.camera.right = 60;
    this.light.shadow.camera.top = 60;
    this.light.shadow.camera.bottom = -60;
    this.light.shadow.camera.near = 1;
    this.light.shadow.camera.far = 400;
    this.light.shadow.bias = -0.0004;
    this.light.shadow.normalBias = 0.04;
    scene.add(this.light);
    scene.add(this.light.target);
    scene.fog = this.fog;

    const tex = cloudTexture();
    for (let i = 0; i < 42; i++) {
      const cx = (Math.random() - 0.5) * 3000;
      const cz = (Math.random() - 0.5) * 3000;
      const cy = 170 + Math.random() * 300;
      const n = 4 + Math.floor(Math.random() * 6);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85, fog: true });
      this.cloudMats.push(mat);
      const sp = 1.5 + Math.random() * 2.5;
      for (let k = 0; k < n; k++) {
        const s = new THREE.Sprite(mat);
        const sc = 150 + Math.random() * 190;
        s.scale.set(sc * 1.5, sc * 0.75, 1);
        s.position.set(cx + (Math.random() - 0.5) * 220, cy + (Math.random() - 0.5) * 30, cz + (Math.random() - 0.5) * 120);
        this.clouds.add(s);
        this.cloudData.push({ s, sp });
      }
    }
    scene.add(this.clouds);
    this.setPreset("day");
  }

  setPreset(name: string, k = 1, from?: string) {
    const p = PRESETS[name];
    if (from && k < 1) {
      const a = PRESETS[from];
      const lerpC = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), k);
      this.apply({
        horizon: lerpC(a.horizon, p.horizon).getHex(),
        zenith: lerpC(a.zenith, p.zenith).getHex(),
        fog: lerpC(a.fog, p.fog).getHex(),
        fogNear: a.fogNear + (p.fogNear - a.fogNear) * k,
        fogFar: a.fogFar + (p.fogFar - a.fogFar) * k,
        sun: lerpC(a.sun, p.sun).getHex(),
        sunI: a.sunI + (p.sunI - a.sunI) * k,
        sunDir: [0, 0, 0].map((_, i) => a.sunDir[i] + (p.sunDir[i] - a.sunDir[i]) * k) as [number, number, number],
        hemiSky: lerpC(a.hemiSky, p.hemiSky).getHex(),
        hemiGround: lerpC(a.hemiGround, p.hemiGround).getHex(),
        hemiI: a.hemiI + (p.hemiI - a.hemiI) * k,
        cloud: lerpC(a.cloud, p.cloud).getHex(),
        exposure: 1,
      });
      return;
    }
    this.apply(p);
  }

  private apply(p: SkyPreset) {
    this.preset = p;
    const geo = this.dome.geometry as THREE.BufferGeometry;
    const pos = geo.attributes.position;
    const col = geo.attributes.color as THREE.BufferAttribute;
    const h = new THREE.Color(p.horizon);
    const z = new THREE.Color(p.zenith);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 3400;
      const t = Math.pow(Math.max(0, y), 0.55);
      c.copy(h).lerp(z, t);
      if (y < 0) c.copy(h).multiplyScalar(0.95);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
    this.fog.color.set(p.fog);
    this.baseFogNear = p.fogNear;
    this.baseFogFar = p.fogFar;
    this.fog.near = p.fogNear * this.fogScale;
    this.fog.far = p.fogFar * this.fogScale;
    this.light.color.set(p.sun);
    this.light.intensity = p.sunI;
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiI;
    this.sunDir.set(...p.sunDir).normalize();
    this.cloudMats.forEach((m) => m.color.set(p.cloud));
  }

  /** returns true when the shadow map must be re-rendered (snapped centre or sun moved) */
  update(dt: number, cam: THREE.Vector3, focus: THREE.Vector3): boolean {
    this.dome.position.copy(cam);
    this.sun.position.copy(cam).addScaledVector(this.sunDir, 3000);
    // shadows follow focus (snap to texel grid-ish)
    const sx = Math.round(focus.x / 2) * 2;
    const sz = Math.round(focus.z / 2) * 2;
    this.light.target.position.set(sx, focus.y, sz);
    this.light.position.set(sx + this.sunDir.x * 150, focus.y + this.sunDir.y * 150, sz + this.sunDir.z * 150);
    for (const c of this.cloudData) {
      c.s.position.x += c.sp * dt;
      if (c.s.position.x > 1800) c.s.position.x -= 3600;
    }
    // sun drift accumulates against lastSunDir (only refreshed on a move) so the
    // shadow map re-renders when the sun has visibly moved (~1.1 deg), not every frame
    const sunMoved = this.sunDir.distanceToSquared(this.lastSunDir) > 0.0004;
    const moved = sx !== this.lastSnapX || sz !== this.lastSnapZ || sunMoved;
    this.lastSnapX = sx;
    this.lastSnapZ = sz;
    if (sunMoved) this.lastSunDir.copy(this.sunDir);
    return moved;
  }

  setFogScale(f: number) {
    this.fogScale = f;
    this.fog.near = this.baseFogNear * f;
    this.fog.far = this.baseFogFar * f;
  }

  setCloudFraction(f: number) {
    const n = Math.floor(this.cloudData.length * f);
    this.cloudData.forEach((c, i) => (c.s.visible = i < n));
  }

  setShadowQuality(size: number, enabled: boolean) {
    this.light.castShadow = enabled;
    if (this.light.shadow.mapSize.x !== size) {
      this.light.shadow.mapSize.set(size, size);
      this.light.shadow.map?.dispose();
      this.light.shadow.map = null;
    }
  }
}
