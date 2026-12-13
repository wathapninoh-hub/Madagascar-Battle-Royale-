import * as THREE from "three";
import { GeoBuilder } from "./util";

export type WeaponId = "pistol" | "smg" | "ar" | "shotgun" | "sniper";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  dmg: number;
  pellets: number;
  interval: number;
  mag: number;
  auto: boolean;
  spread: number;
  range: number;
  reload: number;
  zoom: number; // fov when scoped
  muzzleZ: number;
  color: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: { id: "pistol", name: "G18 Pistol", dmg: 17, pellets: 1, interval: 0.17, mag: 15, auto: false, spread: 0.012, range: 80, reload: 1.3, zoom: 50, muzzleZ: 0.21, color: 0xcfd3d8 },
  smg: { id: "smg", name: "MP5 SMG", dmg: 13, pellets: 1, interval: 0.075, mag: 30, auto: true, spread: 0.026, range: 90, reload: 1.7, zoom: 48, muzzleZ: 0.4, color: 0x59b8ff },
  ar: { id: "ar", name: "AK-47", dmg: 22, pellets: 1, interval: 0.105, mag: 30, auto: true, spread: 0.018, range: 150, reload: 2.0, zoom: 42, muzzleZ: 0.82, color: 0xffa23a },
  shotgun: { id: "shotgun", name: "M1887 Shotgun", dmg: 10, pellets: 8, interval: 0.85, mag: 5, auto: false, spread: 0.075, range: 45, reload: 2.2, zoom: 52, muzzleZ: 0.86, color: 0xff5a4a },
  sniper: { id: "sniper", name: "AWM Sniper", dmg: 88, pellets: 1, interval: 1.25, mag: 5, auto: false, spread: 0.002, range: 320, reload: 2.5, zoom: 18, muzzleZ: 1.15, color: 0xc77dff },
};

const geoCache = new Map<WeaponId, THREE.BufferGeometry>();
const HALF = Math.PI / 2;

export function weaponGeometry(id: WeaponId) {
  const hit = geoCache.get(id);
  if (hit) return hit;
  const b = new GeoBuilder();
  const metal = 0x25282d;
  const dark = 0x121417;
  const wood = 0x704a28;
  const cyl = (r: number, len: number) => new THREE.CylinderGeometry(r, r, len, 10);
  switch (id) {
    case "pistol":
      b.box(0.036, 0.05, 0.2, metal, { pos: [0, 0.03, 0.1] });
      b.box(0.03, 0.045, 0.19, 0x3a3f46, { pos: [0, 0.028, 0.1] });
      b.box(0.032, 0.11, 0.045, dark, { pos: [0, -0.035, 0.035], rot: [0.2, 0, 0] });
      b.box(0.012, 0.016, 0.1, dark, { pos: [0, -0.008, 0.12] });
      break;
    case "smg":
      b.box(0.048, 0.075, 0.32, metal, { pos: [0, 0.03, 0.17] });
      b.add(cyl(0.013, 0.14), dark, { pos: [0, 0.035, 0.37], rot: [HALF, 0, 0] });
      b.box(0.03, 0.15, 0.05, dark, { pos: [0, -0.07, 0.2], rot: [0.12, 0, 0] });
      b.box(0.034, 0.1, 0.045, dark, { pos: [0, -0.04, 0.06], rot: [0.25, 0, 0] });
      b.box(0.03, 0.04, 0.2, metal, { pos: [0, 0.03, -0.1] });
      b.box(0.04, 0.05, 0.12, 0x333840, { pos: [0, 0.04, 0.3] });
      break;
    case "ar":
      b.box(0.05, 0.08, 0.38, metal, { pos: [0, 0.03, 0.2] });
      b.add(cyl(0.013, 0.4), dark, { pos: [0, 0.045, 0.62], rot: [HALF, 0, 0] });
      b.box(0.056, 0.06, 0.26, wood, { pos: [0, 0.025, 0.5] });
      b.box(0.036, 0.17, 0.06, dark, { pos: [0, -0.1, 0.27], rot: [0.35, 0, 0] });
      b.box(0.034, 0.11, 0.045, wood, { pos: [0, -0.05, 0.07], rot: [0.25, 0, 0] });
      b.box(0.042, 0.095, 0.3, wood, { pos: [0, 0.0, -0.13], rot: [-0.12, 0, 0] });
      b.box(0.012, 0.03, 0.012, dark, { pos: [0, 0.095, 0.8] });
      break;
    case "shotgun":
      b.box(0.05, 0.08, 0.3, metal, { pos: [0, 0.03, 0.15] });
      b.add(cyl(0.017, 0.62), dark, { pos: [0, 0.05, 0.55], rot: [HALF, 0, 0] });
      b.add(cyl(0.015, 0.5), 0x33373d, { pos: [0, 0.01, 0.5], rot: [HALF, 0, 0] });
      b.box(0.058, 0.055, 0.2, wood, { pos: [0, 0.0, 0.5] });
      b.box(0.04, 0.1, 0.3, wood, { pos: [0, -0.005, -0.12], rot: [-0.15, 0, 0] });
      b.box(0.034, 0.1, 0.045, wood, { pos: [0, -0.05, 0.05], rot: [0.25, 0, 0] });
      break;
    case "sniper":
      b.box(0.05, 0.08, 0.5, 0x2c3a2a, { pos: [0, 0.03, 0.25] });
      b.add(cyl(0.014, 0.65), dark, { pos: [0, 0.045, 0.82], rot: [HALF, 0, 0] });
      b.add(cyl(0.032, 0.3), 0x15171a, { pos: [0, 0.115, 0.28], rot: [HALF, 0, 0] });
      b.add(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), 0x1b2a3a, { pos: [0, 0.115, 0.44], rot: [HALF, 0, 0] });
      b.box(0.03, 0.04, 0.03, dark, { pos: [0, 0.075, 0.2] });
      b.box(0.034, 0.14, 0.05, dark, { pos: [0, -0.08, 0.25], rot: [0.1, 0, 0] });
      b.box(0.044, 0.11, 0.34, 0x2c3a2a, { pos: [0, -0.005, -0.15], rot: [-0.1, 0, 0] });
      b.box(0.03, 0.05, 0.05, dark, { pos: [0, -0.045, 0.1] });
      break;
  }
  const g = b.build();
  geoCache.set(id, g);
  return g;
}
