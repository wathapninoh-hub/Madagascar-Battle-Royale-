import * as THREE from "three";
import { GeoBuilder, clamp, vertexMat } from "./util";
import { weaponGeometry, WEAPONS, type WeaponId } from "./weapons";

export type HairStyle = "short" | "afro" | "ponytail" | "bun" | "buzz" | "bald" | "long";
export type HatStyle = "none" | "cap" | "helmet" | "bandana" | "beanie";

export interface CharLook {
  skin: number;
  hair: number;
  hairStyle: HairStyle;
  shirt: number;
  pants: number;
  vest: number | null;
  hat: HatStyle;
  hatColor: number;
  beard: boolean;
  female: boolean;
  glasses: boolean;
  longSleeve: boolean;
  gloves: boolean;
  backpack: boolean;
  height: number;
}

const pick = <T,>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];

export function randomLook(r: () => number): CharLook {
  const female = r() < 0.32;
  const hairStyle: HairStyle = female
    ? pick(r, ["long", "ponytail", "bun", "afro", "short", "long"] as HairStyle[])
    : pick(r, ["short", "buzz", "afro", "short", "bald", "buzz"] as HairStyle[]);
  const hats: HatStyle[] = ["none", "none", "none", "cap", "cap", "helmet", "bandana", "beanie"];
  return {
    skin: pick(r, [0xc68642, 0x8d5524, 0xe0ac69, 0x6f4a2d, 0xf1c27d, 0x5a3825, 0xa86b3c, 0xb97a4b]),
    hair: pick(r, [0x0e0b0a, 0x15100e, 0x24160d, 0x3a2414, 0x0e0b0a, 0x1d1511]),
    hairStyle,
    shirt: pick(r, [0x2f4f6f, 0xb23a2e, 0xd9d4c5, 0x3f6b3a, 0x2b2b2e, 0xc7882f, 0x6a3a7a, 0x1f7a8c, 0xe8e8e8, 0x7a2f2f, 0x4d5d2a]),
    pants: pick(r, [0x2c3e50, 0x3b3b3b, 0x5b4a32, 0x4a5d3a, 0x1f2a44, 0x6f6a5a, 0x3a4a3a]),
    vest: r() < 0.7 ? pick(r, [0x3d4a35, 0x2a2e33, 0x6b5a3a, 0x30384a, 0x4a3f33]) : null,
    hat: pick(r, hats),
    hatColor: pick(r, [0x3d4a35, 0x1c1c1f, 0x8a2a22, 0x2a3f6a, 0xc8b78a, 0x556b2f, 0xd4a017]),
    beard: !female && r() < 0.3,
    female,
    glasses: r() < 0.22,
    longSleeve: r() < 0.5,
    gloves: r() < 0.4,
    backpack: r() < 0.55,
    height: 0.95 + r() * 0.1 - (female ? 0.04 : 0),
  };
}

const sph = (r: number, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 14);
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k);

function buildHead(look: CharLook) {
  const b = new GeoBuilder();
  const skin = look.skin;
  const darkSkin = shade(skin, 0.78);
  // skull & jaw
  b.add(sph(0.105, 24, 18), skin, { scale: [0.93, 1.15, 1.02], pos: [0, 0, 0] });
  b.add(sph(0.085, 18, 14), skin, { scale: [look.female ? 0.9 : 1, 0.95, 0.98], pos: [0, -0.055, 0.012] });
  // cheeks slightly warmer
  for (const s of [-1, 1]) {
    b.add(sph(0.03, 10, 8), shade(skin, 1.04), { pos: [s * 0.055, -0.03, 0.075], scale: [1, 0.9, 0.7] });
    b.add(sph(0.021, 10, 8), shade(skin, 0.92), { pos: [s * 0.099, -0.002, -0.004], scale: [0.5, 1.1, 0.85] }); // ears
    // eyes
    b.add(sph(0.02, 12, 10), 0xf4f1ec, { pos: [s * 0.04, 0.016, 0.092], scale: [1.2, 0.74, 0.45] });
    b.add(sph(0.0115, 10, 8), 0x2b1a10, { pos: [s * 0.04, 0.016, 0.0985], scale: [1, 1, 0.5] });
    b.add(sph(0.005, 8, 6), 0x000000, { pos: [s * 0.04, 0.016, 0.1015], scale: [1, 1, 0.5] });
    // eyelid shadow & brow
    b.box(0.04, 0.007, 0.012, shade(look.hair, 1.0), { pos: [s * 0.04, 0.043, 0.091], rot: [0.25, 0, -s * 0.12] });
  }
  // nose
  b.add(sph(0.019, 10, 8), darkSkin, { pos: [0, -0.016, 0.104], scale: [0.9, 1.15, 1.05] });
  b.add(sph(0.012, 8, 6), shade(skin, 0.7), { pos: [-0.009, -0.026, 0.108] });
  b.add(sph(0.012, 8, 6), shade(skin, 0.7), { pos: [0.009, -0.026, 0.108] });
  b.box(0.012, 0.04, 0.016, skin, { pos: [0, 0.0, 0.1], rot: [0.2, 0, 0] });
  // lips
  const lip = look.female ? 0xa8404c : shade(skin, 0.6);
  b.box(0.04, 0.007, 0.01, lip, { pos: [0, -0.06, 0.094] });
  b.box(0.032, 0.006, 0.009, shade(lip as number, 0.9), { pos: [0, -0.067, 0.093] });
  // neck is part of torso
  const hr = look.hair;
  const capHair = (R: number, a: number, sx = 0.98, sy = 1.13, sz = 1.06, color: number = hr) =>
    b.add(new THREE.SphereGeometry(R, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), color, {
      scale: [sx, sy, sz],
      rot: [-a, 0, 0],
      pos: [0, 0.0, -0.002],
    });
  switch (look.hairStyle) {
    case "short":
      capHair(0.11, 0.72);
      b.add(sph(0.05, 8, 6), hr, { pos: [0, 0.095, 0.045], scale: [1.5, 0.6, 1] });
      break;
    case "buzz":
      capHair(0.1, 0.78, 0.985, 1.13, 1.04, shade(hr, 1.4) as unknown as number);
      break;
    case "afro":
      b.add(new THREE.SphereGeometry(0.15, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), hr, {
        scale: [1.0, 0.95, 1.0],
        rot: [-0.55, 0, 0],
        pos: [0, 0.035, -0.02],
        jitter: 0.25,
      });
      break;
    case "ponytail":
      capHair(0.11, 0.78);
      b.add(cap(0.03, 0.16), hr, { pos: [0, -0.03, -0.14], rot: [0.5, 0, 0] });
      b.add(new THREE.TorusGeometry(0.03, 0.008, 6, 12), 0xb0242c, { pos: [0, 0.03, -0.115], rot: [0.5, 0, 0] });
      break;
    case "bun":
      capHair(0.11, 0.78);
      b.add(sph(0.05, 12, 10), hr, { pos: [0, 0.12, -0.05] });
      break;
    case "long":
      capHair(0.112, 0.8);
      b.add(sph(0.11, 14, 12), hr, { scale: [1.0, 2.5, 0.55], pos: [0, -0.12, -0.075] });
      for (const s of [-1, 1]) b.add(cap(0.022, 0.2), hr, { pos: [s * 0.1, -0.08, 0.0], rot: [0, 0, s * 0.05] });
      break;
    case "bald":
      break;
  }
  if (look.beard) {
    const bc = shade(hr, 1.1);
    b.add(sph(0.04, 10, 8), bc, { pos: [0, -0.105, 0.055], scale: [1.3, 0.9, 0.9] });
    b.add(new THREE.SphereGeometry(0.095, 16, 10, 0, Math.PI * 2, Math.PI * 0.6, Math.PI * 0.25), bc, {
      scale: [0.97, 1.08, 1.04],
      pos: [0, -0.01, 0.003],
    });
    b.box(0.055, 0.011, 0.014, bc, { pos: [0, -0.048, 0.094] });
  }
  if (look.glasses) {
    for (const s of [-1, 1]) {
      b.box(0.042, 0.026, 0.008, 0x0b0d10, { pos: [s * 0.04, 0.016, 0.1075] });
      b.box(0.004, 0.006, 0.19, 0x0b0d10, { pos: [s * 0.0975, 0.018, 0.0] });
    }
    b.box(0.02, 0.006, 0.008, 0x0b0d10, { pos: [0, 0.022, 0.108] });
  }
  const hc = look.hatColor;
  switch (look.hat) {
    case "cap":
      b.add(new THREE.SphereGeometry(0.117, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), hc, {
        scale: [0.98, 1.1, 1.06],
        rot: [-0.5, 0, 0],
        pos: [0, 0.0, -0.003],
      });
      b.box(0.15, 0.008, 0.09, shade(hc, 0.85), { pos: [0, 0.052, 0.13], rot: [0.14, 0, 0] });
      break;
    case "helmet":
      b.add(new THREE.SphereGeometry(0.128, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), 0x4a5a3a, {
        scale: [1.0, 1.0, 1.1],
        rot: [-0.42, 0, 0],
        pos: [0, 0.005, -0.008],
        jitter: 0.2,
      });
      b.box(0.012, 0.09, 0.012, 0x15171a, { pos: [0.1, -0.04, 0.015] });
      b.box(0.012, 0.09, 0.012, 0x15171a, { pos: [-0.1, -0.04, 0.015] });
      b.box(0.05, 0.03, 0.03, 0x15171a, { pos: [0, 0.085, 0.115] });
      break;
    case "bandana":
      b.add(new THREE.TorusGeometry(0.108, 0.013, 8, 24), hc, { rot: [Math.PI / 2 - 0.2, 0, 0], pos: [0, 0.052, 0.0], scale: [0.95, 1.05, 1.1] });
      b.add(sph(0.025, 8, 6), hc, { pos: [0.03, 0.03, -0.11], scale: [1.4, 1, 0.8] });
      break;
    case "beanie":
      b.add(new THREE.SphereGeometry(0.118, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hc, {
        scale: [0.99, 1.15, 1.07],
        rot: [-0.55, 0, 0],
        pos: [0, 0.0, -0.004],
      });
      b.add(new THREE.TorusGeometry(0.1, 0.014, 6, 20), shade(hc, 0.8), { rot: [Math.PI / 2 - 0.55, 0, 0], pos: [0, 0.06, -0.012], scale: [1, 1.08, 1.12] });
      break;
    default:
      break;
  }
  return b.build();
}

function buildTorso(look: CharLook) {
  const b = new GeoBuilder();
  const f = look.female;
  const sx = f ? 0.9 : 1;
  const shirt = look.shirt;
  const skin = look.skin;
  // chest/abdomen
  b.add(cap(0.145, 0.22), shirt, { pos: [0, 0.37, 0], scale: [1.38 * sx, 1, 0.88] });
  b.add(cap(0.13, 0.14), shirt, { pos: [0, 0.12, 0], scale: [1.25 * (f ? 0.95 : 1), 1, 0.85] });
  if (f) {
    for (const s of [-1, 1]) b.add(sph(0.06, 10, 8), shirt, { pos: [s * 0.065, 0.36, 0.1], scale: [1, 0.95, 0.9] });
  }
  // shoulders (cap joints)
  for (const s of [-1, 1]) b.add(sph(0.062, 12, 10), look.longSleeve ? shirt : shirt, { pos: [s * 0.2 * sx, 0.5, 0] });
  // belt
  b.box(0.36 * sx + 0.02, 0.04, 0.2, 0x1b1b1d, { pos: [0, 0.03, 0] });
  b.box(0.04, 0.035, 0.012, 0xc9a24a, { pos: [0, 0.03, 0.1] });
  // neck
  b.add(new THREE.CylinderGeometry(0.048, 0.055, 0.12, 12), skin, { pos: [0, 0.62, 0.004] });
  // collar
  b.add(new THREE.TorusGeometry(0.068, 0.014, 6, 16), shade(shirt, 0.9), { pos: [0, 0.575, 0.0], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 1.0] });
  // vest
  if (look.vest !== null) {
    const v = look.vest;
    b.add(cap(0.158, 0.2), v, { pos: [0, 0.38, 0.004], scale: [1.38 * sx, 1, 0.98] });
    b.box(0.07, 0.08, 0.05, shade(v, 0.8), { pos: [-0.1, 0.27, 0.15] });
    b.box(0.07, 0.08, 0.05, shade(v, 0.8), { pos: [0.0, 0.27, 0.152] });
    b.box(0.07, 0.08, 0.05, shade(v, 0.8), { pos: [0.1, 0.27, 0.15] });
    b.box(0.2, 0.07, 0.03, shade(v, 1.25), { pos: [0, 0.46, 0.15] });
    for (const s of [-1, 1]) b.box(0.05, 0.07, 0.3, shade(v, 1.1), { pos: [s * 0.13 * sx, 0.55, 0], rot: [0, 0, s * -0.2] });
    b.box(0.05, 0.04, 0.025, 0xd0a030, { pos: [0.1, 0.46, 0.17] });
  }
  if (look.backpack) {
    b.box(0.26, 0.34, 0.14, shade(look.vest ?? 0x3d4a35, 0.9), { pos: [0, 0.37, -0.18] });
    b.box(0.22, 0.12, 0.05, shade(look.vest ?? 0x3d4a35, 1.1), { pos: [0, 0.3, -0.27] });
    b.add(cap(0.05, 0.18), 0x3b3f44, { pos: [0.16, 0.34, -0.2], rot: [0, 0, 0] });
  }
  return b.build();
}

function buildPelvis(look: CharLook) {
  const b = new GeoBuilder();
  const w = look.female ? 1.12 : 1.0;
  b.add(sph(0.14, 14, 10), look.pants, { scale: [1.2 * w, 0.78, 0.92], pos: [0, -0.03, 0] });
  return b.build();
}

function buildUpperArm(look: CharLook) {
  const b = new GeoBuilder();
  b.add(cap(0.05, 0.16), look.shirt, { pos: [0, -0.14, 0] });
  if (look.longSleeve) b.add(cap(0.046, 0.05), look.shirt, { pos: [0, -0.22, 0] });
  else b.add(cap(0.044, 0.03), look.skin, { pos: [0, -0.22, 0] });
  return b.build();
}

function buildForeArm(look: CharLook) {
  const b = new GeoBuilder();
  const c = look.longSleeve ? look.shirt : look.skin;
  b.add(cap(0.042, 0.14), c, { pos: [0, -0.13, 0] });
  b.add(sph(0.042, 10, 8), c, { pos: [0, 0.0, 0] });
  const hand = look.gloves ? 0x1a1a1c : look.skin;
  b.add(sph(0.043, 12, 10), hand, { pos: [0, -0.27, 0.008], scale: [0.85, 1.15, 1.0] });
  if (look.gloves) b.add(cap(0.044, 0.03), 0x1a1a1c, { pos: [0, -0.23, 0] });
  b.add(cap(0.012, 0.03), hand, { pos: [0.0, -0.285, 0.04], rot: [0.9, 0, 0] });
  return b.build();
}

function buildThigh(look: CharLook) {
  const b = new GeoBuilder();
  b.add(cap(0.085, 0.26), look.pants, { pos: [0, -0.215, 0], scale: [1, 1, 1] });
  if (look.pants === 0x4a5d3a || look.pants === 0x3a4a3a) b.box(0.04, 0.12, 0.1, shade(look.pants, 0.8), { pos: [0.085, -0.22, 0.02] });
  return b.build();
}

function buildShin(look: CharLook) {
  const b = new GeoBuilder();
  b.add(sph(0.075, 10, 8), look.pants, { pos: [0, 0, 0] });
  b.add(cap(0.065, 0.27), look.pants, { pos: [0, -0.22, 0], scale: [1, 1, 1] });
  // boot
  b.add(new THREE.CylinderGeometry(0.07, 0.068, 0.15, 12), 0x1c1a19, { pos: [0, -0.36, 0] });
  b.add(cap(0.05, 0.08), 0x1c1a19, { pos: [0, -0.455, 0.07], rot: [Math.PI / 2, 0, 0], scale: [1.2, 1, 1.0] });
  b.box(0.115, 0.025, 0.27, 0x0d0c0c, { pos: [0, -0.488, 0.06] });
  return b.build();
}

export interface PoseState {
  speed: number; // horizontal m/s
  aim: boolean;
  crouch: boolean;
  pitch: number; // + = looking up
  mode: "stand" | "dive" | "chute" | "sit" | "dead";
  reload?: boolean;
}

const bodyMat = vertexMat({ roughness: 0.82 });
const gunMat = vertexMat({ roughness: 0.45, metalness: 0.5 });
const flashMat = new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const flashGeo = (() => {
  const g = new THREE.PlaneGeometry(0.28, 0.28);
  const g2 = new THREE.PlaneGeometry(0.28, 0.28).rotateZ(Math.PI / 4);
  const g3 = new THREE.PlaneGeometry(0.28, 0.28).rotateY(Math.PI / 2);
  const merged = new THREE.BufferGeometry();
  const pos: number[] = [];
  for (const gg of [g, g2, g3]) {
    const ng = gg.toNonIndexed();
    pos.push(...Array.from(ng.attributes.position.array));
  }
  merged.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return merged;
})();

export class Humanoid {
  root = new THREE.Group();
  pose = new THREE.Group();
  hips = new THREE.Group();
  spine = new THREE.Group();
  headG = new THREE.Group();
  shL = new THREE.Group();
  shR = new THREE.Group();
  elL = new THREE.Group();
  elR = new THREE.Group();
  thL = new THREE.Group();
  thR = new THREE.Group();
  knL = new THREE.Group();
  knR = new THREE.Group();
  gun = new THREE.Group();
  gunMesh: THREE.Mesh | null = null;
  flash: THREE.Mesh;
  meshes: THREE.Mesh[] = [];
  phase = Math.random() * 6;
  aimK = 0;
  weapon: WeaponId | null = null;
  flashT = 0;
  private geos: THREE.BufferGeometry[] = [];
  private cur: Record<string, number> = {};
  look: CharLook;

  constructor(look: CharLook) {
    this.look = look;
    const mk = (g: THREE.BufferGeometry, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(g, bodyMat);
      m.castShadow = true;
      parent.add(m);
      this.meshes.push(m);
      this.geos.push(g);
      return m;
    };
    this.root.add(this.pose);
    this.pose.add(this.hips);
    this.pose.scale.setScalar(look.height);
    this.hips.position.y = 0.93;
    mk(buildPelvis(look), this.hips);
    this.hips.add(this.spine);
    mk(buildTorso(look), this.spine);
    this.spine.add(this.headG);
    this.headG.position.set(0, 0.74, 0.012);
    mk(buildHead(look), this.headG);

    const sx = look.female ? 0.9 : 1;
    this.shL.position.set(0.2 * sx, 0.5, 0);
    this.shR.position.set(-0.2 * sx, 0.5, 0);
    this.spine.add(this.shL, this.shR);
    for (const [sh, el] of [
      [this.shL, this.elL],
      [this.shR, this.elR],
    ] as const) {
      mk(buildUpperArm(look), sh);
      sh.add(el);
      el.position.y = -0.27;
      mk(buildForeArm(look), el);
    }
    const hw = look.female ? 0.095 : 0.09;
    this.thL.position.set(hw, -0.02, 0);
    this.thR.position.set(-hw, -0.02, 0);
    this.hips.add(this.thL, this.thR);
    for (const [th, kn] of [
      [this.thL, this.knL],
      [this.thR, this.knR],
    ] as const) {
      mk(buildThigh(look), th);
      th.add(kn);
      kn.position.y = -0.43;
      mk(buildShin(look), kn);
    }
    this.spine.add(this.gun);
    this.flash = new THREE.Mesh(flashGeo, flashMat);
    this.flash.visible = false;
    this.gun.add(this.flash);
  }

  setWeapon(id: WeaponId | null) {
    if (this.gunMesh) {
      this.gun.remove(this.gunMesh);
      this.gunMesh = null;
    }
    this.weapon = id;
    if (!id) return;
    const m = new THREE.Mesh(weaponGeometry(id), gunMat);
    m.castShadow = true;
    this.gun.add(m);
    this.gunMesh = m;
    this.flash.position.set(0, 0.04, WEAPONS[id].muzzleZ + 0.08);
  }

  muzzleWorld(out: THREE.Vector3) {
    this.flash.getWorldPosition(out);
    return out;
  }

  fireFlash() {
    this.flashT = 0.05;
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * 6;
    this.flash.scale.setScalar(0.7 + Math.random() * 0.6);
  }

  private ease(key: string, target: number, k: number) {
    const c = this.cur[key] ?? target;
    const v = c + (target - c) * k;
    this.cur[key] = v;
    return v;
  }

  update(dt: number, s: PoseState) {
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0) this.flash.visible = false;
    }
    const k = 1 - Math.exp(-dt * 13);
    const kSlow = 1 - Math.exp(-dt * 7);
    const e = this.ease.bind(this);
    this.aimK += ((s.aim || s.reload ? 1 : 0) - this.aimK) * k;
    const aimK = this.aimK;
    const stand = s.mode === "stand";
    const moving = clamp(s.speed / 3.2, 0, 1.3);
    if (stand || s.mode === "chute") this.phase += dt * (2.5 + s.speed * 1.5);
    const p = this.phase;
    const crouch = stand && s.crouch ? 1 : 0;
    const amp = stand ? moving * (1 - crouch * 0.45) : 0;

    // targets
    let hipY = 0.93;
    let rootX = 0;
    let spineX = 0;
    let thLx = -Math.sin(p) * 0.85 * amp;
    let thRx = Math.sin(p) * 0.85 * amp;
    let knLx = (0.08 + Math.max(0, Math.cos(p)) * 1.1) * amp + (stand ? 0.06 : 0);
    let knRx = (0.08 + Math.max(0, -Math.cos(p)) * 1.1) * amp + (stand ? 0.06 : 0);
    let thZ = 0;
    // arms: swing
    const swing = Math.sin(p) * 0.75 * amp;
    let shLx = swing * (1 - aimK) - 0.05;
    let shRx = -swing * (1 - aimK) - 0.05;
    let shLz = -0.08;
    let shRz = 0.08;
    let shLy = 0;
    let shRy = 0;
    let elLx = -0.25 - amp * 0.5;
    let elRx = -0.25 - amp * 0.5;
    const hasGun = !!this.weapon;
    if (hasGun && stand) {
      // low-ready to aim
      const lr = 1 - aimK;
      shRx = lerpN(-0.7 * lr - 0.1, -1.0, aimK) - amp * 0.0;
      shLx = lerpN(-0.75, -1.2, aimK);
      shRz = lerpN(0.12, 0.02, aimK);
      shLz = lerpN(-0.28, -0.62, aimK);
      shLy = lerpN(0.1, 0.0, aimK);
      elRx = lerpN(-1.0, -1.4, aimK);
      elLx = lerpN(-1.1, -1.35, aimK);
      spineX += amp * 0.08;
    } else {
      spineX += amp * 0.1;
    }
    let headX = 0;
    if (crouch) {
      hipY = 0.6;
      thLx = -1.0 + thLx * 0.3;
      thRx = -1.0 + thRx * 0.3;
      knLx = 1.9 + knLx * 0.2;
      knRx = 1.9 + knRx * 0.2;
      spineX += 0.25;
    }
    const gunAim = aimK;
    switch (s.mode) {
      case "dive":
        rootX = 1.25;
        hipY = 0.93;
        thLx = 0.35;
        thRx = 0.15;
        knLx = 0.5;
        knRx = 0.7;
        thZ = 0.18;
        shLx = -0.4;
        shRx = -0.4;
        shLz = -1.3;
        shRz = 1.3;
        elLx = -0.3;
        elRx = -0.3;
        spineX = -0.35;
        headX = -0.4;
        break;
      case "chute":
        thLx = -0.15;
        thRx = -0.05;
        knLx = 0.25;
        knRx = 0.45;
        thZ = 0.1;
        shLx = -2.9;
        shRx = -2.9;
        shLz = -0.25;
        shRz = 0.25;
        elLx = -0.3;
        elRx = -0.3;
        spineX = 0;
        break;
      case "sit":
        hipY = 0.5;
        thLx = -1.45;
        thRx = -1.45;
        knLx = 1.5;
        knRx = 1.5;
        shLx = -1.0;
        shRx = -1.0;
        shLz = -0.15;
        shRz = 0.15;
        elLx = -0.75;
        elRx = -0.75;
        spineX = -0.05;
        break;
      case "dead":
        rootX = -1.5;
        thLx = 0.1;
        thRx = -0.2;
        knLx = 0.2;
        knRx = 0.5;
        shLx = 0.3;
        shRx = -0.2;
        shLz = -0.6;
        shRz = 0.9;
        elLx = -0.2;
        elRx = -0.4;
        break;
      default:
        break;
    }
    const pitchK = s.mode === "stand" ? clamp(s.pitch, -1.2, 1.2) : 0;
    spineX += -pitchK * 0.45 * (hasGun ? 0.9 + aimK * 0.3 : 0.5);
    headX += -pitchK * 0.35;

    const ks = s.mode === "dead" ? kSlow * 0.8 : k;
    this.hips.position.y = e("hipY", hipY, k);
    this.pose.rotation.x = e("rootX", rootX, ks);
    this.pose.position.y = e("poseY", s.mode === "dead" ? 0.2 : s.mode === "dive" ? 0.9 : 0, kSlow);
    this.spine.rotation.x = e("spineX", spineX, k);
    this.headG.rotation.x = e("headX", headX, k);
    this.thL.rotation.set(e("thLx", thLx, k), 0, e("thZ", thZ, k));
    this.thR.rotation.set(e("thRx", thRx, k), 0, -this.cur["thZ"]);
    this.knL.rotation.x = e("knLx", knLx, k);
    this.knR.rotation.x = e("knRx", knRx, k);
    this.shL.rotation.set(e("shLx", shLx, k), e("shLy", shLy, k), e("shLz", shLz, k));
    this.shR.rotation.set(e("shRx", shRx, k), e("shRy", shRy, k), e("shRz", shRz, k));
    this.elL.rotation.x = e("elLx", elLx, k);
    this.elR.rotation.x = e("elRx", elRx, k);
    // gun transform
    const gx = lerpN(-0.13, -0.1, gunAim);
    const gy = lerpN(0.33, 0.5, gunAim);
    const gz = lerpN(0.2, 0.3, gunAim);
    this.gun.position.set(gx, gy, gz);
    this.gun.rotation.set(lerpN(0.5, 0, gunAim) + (s.reload ? 0.3 : 0), lerpN(0.15, 0, gunAim), 0);
    this.gun.visible = hasGun && (s.mode === "stand" || s.mode === "sit" || s.mode === "chute" || s.mode === "dead");
    if (s.mode === "sit" || s.mode === "chute") {
      this.gun.position.set(-0.16, 0.2, 0.1);
      this.gun.rotation.set(1.3, 0.1, 0);
    }
  }

  dispose() {
    this.geos.forEach((g) => g.dispose());
  }
}

function lerpN(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
