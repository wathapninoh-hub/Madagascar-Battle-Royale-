import * as THREE from 'three';

export type AmmoType = '9mm' | '556' | '762' | 'shell' | '';
export interface WeaponDef {
  id: string; name: string; slot: number; kind: 'melee' | 'pistol' | 'smg' | 'ar' | 'sniper' | 'shotgun';
  ammo: AmmoType; dmg: number; rpm: number; mag: number; reload: number; hip: number; ads: number; recoil: number;
  range: number; pellets: number; auto: boolean; zoom: number; speed: number; tier: number; sightY: number; len: number;
  gripR: [number, number, number]; gripL: [number, number, number]; color: string; desc: string;
}

export const WEAPONS: WeaponDef[] = [
  { id: 'antsy', name: 'Antsy Combat Knife', slot: 0, kind: 'melee', ammo: '', dmg: 58, rpm: 100, mag: 0, reload: 0, hip: 0, ads: 0, recoil: 0, range: 2.4, pellets: 1, auto: false, zoom: 1, speed: 1.12, tier: 0, sightY: 0.06, len: 0.3, gripR: [0, -0.01, 0.07], gripL: [0.3, -0.5, 0.3], color: '#b0b8c0', desc: 'Silent. Fast.' },
  { id: 'vahiny', name: 'VK-9 Vahiny', slot: 1, kind: 'pistol', ammo: '9mm', dmg: 25, rpm: 400, mag: 14, reload: 1.35, hip: 2.2, ads: 0.7, recoil: 1.1, range: 90, pellets: 1, auto: false, zoom: 1.15, speed: 1.0, tier: 0, sightY: 0.062, len: 0.28, gripR: [0, -0.055, 0.02], gripL: [-0.02, -0.075, 0.03], color: '#c0c6cc', desc: 'Reliable sidearm.' },
  { id: 'tsiky', name: 'Tsiky SMG-12', slot: 2, kind: 'smg', ammo: '9mm', dmg: 17, rpm: 800, mag: 32, reload: 1.75, hip: 3.4, ads: 1.3, recoil: 0.9, range: 70, pellets: 1, auto: true, zoom: 1.3, speed: 0.97, tier: 1, sightY: 0.085, len: 0.45, gripR: [0, -0.07, 0.1], gripL: [0, -0.07, -0.2], color: '#6bd36b', desc: 'High rate of fire, close range.' },
  { id: 'fosa12', name: 'Fosa-12 Pump', slot: 2, kind: 'shotgun', ammo: 'shell', dmg: 12, rpm: 75, mag: 6, reload: 2.6, hip: 5.5, ads: 4.2, recoil: 3.2, range: 40, pellets: 9, auto: false, zoom: 1.15, speed: 0.93, tier: 2, sightY: 0.085, len: 0.8, gripR: [0, -0.07, 0.12], gripL: [0, -0.05, -0.28], color: '#4aa3ff', desc: '9 pellets. Devastating up close.' },
  { id: 'zebu7', name: 'Zebu AR-7', slot: 3, kind: 'ar', ammo: '556', dmg: 27, rpm: 640, mag: 30, reload: 2.1, hip: 3.0, ads: 0.9, recoil: 1.3, range: 140, pellets: 1, auto: true, zoom: 1.5, speed: 0.94, tier: 2, sightY: 0.108, len: 0.85, gripR: [0, -0.075, 0.14], gripL: [0, -0.06, -0.3], color: '#4aa3ff', desc: 'All-round assault rifle.' },
  { id: 'vorona', name: 'Vorona SR-50', slot: 3, kind: 'sniper', ammo: '762', dmg: 105, rpm: 52, mag: 5, reload: 2.9, hip: 7, ads: 0.12, recoil: 4.6, range: 400, pellets: 1, auto: false, zoom: 4, speed: 0.88, tier: 3, sightY: 0.1, len: 1.0, gripR: [0, -0.07, 0.15], gripL: [0, -0.04, -0.32], color: '#ff9a2a', desc: '4x scope. One-shot potential.' },
];
export const WBY: Record<string, WeaponDef> = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

const steel = () => new THREE.MeshStandardMaterial({ color: 0x2d3035, metalness: 0.85, roughness: 0.38 });
const poly = () => new THREE.MeshStandardMaterial({ color: 0x17191c, metalness: 0.1, roughness: 0.72 });
const wood = () => new THREE.MeshStandardMaterial({ color: 0x6a4328, metalness: 0, roughness: 0.55 });
const accent = () => new THREE.MeshStandardMaterial({ color: 0xe8742a, metalness: 0.3, roughness: 0.5 });
const green = () => new THREE.MeshStandardMaterial({ color: 0x1f7a3c, metalness: 0.2, roughness: 0.6 });
const lens = () => new THREE.MeshStandardMaterial({ color: 0x0a2438, metalness: 1, roughness: 0.05, emissive: 0x0a3a66, emissiveIntensity: 0.6 });

export function makeWeaponModel(id: string): THREE.Group {
  const g = new THREE.Group();
  const S = steel(), P = poly(), W = wood(), A = accent(), G = green();
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = false; g.add(m); return m;
  };
  const cyl = (r: number, len: number, x: number, y: number, z: number, mat: THREE.Material, seg = 10) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
    m.rotation.x = Math.PI / 2; m.position.set(x, y, z); g.add(m); return m;
  };
  const ud = g.userData;
  switch (id) {
    case 'antsy': {
      box(0.012, 0.045, 0.2, 0, 0.0, -0.13, S);
      box(0.014, 0.012, 0.2, 0, 0.022, -0.13, new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 1, roughness: 0.15 }));
      box(0.03, 0.03, 0.11, 0, 0, 0.0, P);
      box(0.014, 0.05, 0.02, 0, 0, -0.04, A);
      ud.muzzle = new THREE.Vector3(0, 0, -0.3);
      break;
    }
    case 'vahiny': {
      ud.slide = box(0.036, 0.045, 0.19, 0, 0.035, -0.07, S);
      box(0.03, 0.03, 0.17, 0, 0.0, -0.065, P);
      box(0.034, 0.1, 0.05, 0, -0.05, 0.015, P, -0.12);
      ud.mag = box(0.026, 0.07, 0.04, 0, -0.1, 0.02, S, -0.12);
      cyl(0.008, 0.04, 0, 0.035, -0.18, S);
      box(0.01, 0.012, 0.012, 0, 0.065, -0.15, A);
      box(0.01, 0.012, 0.012, 0, 0.065, 0.01, A);
      ud.muzzle = new THREE.Vector3(0, 0.035, -0.2);
      break;
    }
    case 'tsiky': {
      box(0.05, 0.065, 0.3, 0, 0.0, -0.1, S);
      box(0.052, 0.025, 0.16, 0, 0.04, -0.14, P);
      box(0.04, 0.12, 0.045, 0, -0.07, 0.03, P, -0.15);
      ud.mag = box(0.032, 0.17, 0.045, 0, -0.14, -0.08, S, 0.05);
      cyl(0.011, 0.16, 0, 0.005, -0.32, S);
      cyl(0.017, 0.07, 0, 0.005, -0.4, P);
      box(0.02, 0.025, 0.1, 0, 0.062, -0.06, S);
      box(0.012, 0.03, 0.012, 0, 0.088, -0.2, S);
      box(0.012, 0.025, 0.012, 0, 0.08, 0.0, S);
      box(0.036, 0.04, 0.12, 0, 0.0, 0.17, P);
      box(0.054, 0.01, 0.2, 0, 0.034, -0.12, G);
      ud.muzzle = new THREE.Vector3(0, 0.005, -0.44);
      break;
    }
    case 'zebu7': {
      box(0.056, 0.08, 0.38, 0, 0, -0.1, S);
      box(0.064, 0.062, 0.26, 0, 0.0, -0.4, P);
      box(0.05, 0.02, 0.26, 0, 0.042, -0.4, S);
      cyl(0.011, 0.25, 0, 0.012, -0.68, S);
      cyl(0.018, 0.06, 0, 0.012, -0.8, P);
      ud.mag = box(0.036, 0.15, 0.06, 0, -0.12, -0.12, P, 0.2);
      box(0.04, 0.11, 0.05, 0, -0.085, 0.07, P, -0.25);
      box(0.045, 0.09, 0.26, 0, -0.01, 0.28, W);
      box(0.044, 0.1, 0.03, 0, -0.01, 0.42, P);
      box(0.03, 0.03, 0.14, 0, 0.065, -0.04, S);
      box(0.026, 0.045, 0.05, 0, 0.1, -0.02, P);
      const rl = new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), new THREE.MeshBasicMaterial({ color: 0xff3030 }));
      rl.position.set(0, 0.105, -0.046); rl.rotation.y = Math.PI; g.add(rl);
      box(0.058, 0.012, 0.3, 0, 0.012, -0.12, G);
      box(0.012, 0.04, 0.012, 0, 0.065, -0.74, S);
      ud.muzzle = new THREE.Vector3(0, 0.012, -0.85);
      break;
    }
    case 'vorona': {
      box(0.052, 0.075, 0.42, 0, 0, -0.1, S);
      cyl(0.0125, 0.62, 0, 0.012, -0.62, S);
      cyl(0.02, 0.09, 0, 0.012, -0.98, P);
      box(0.05, 0.1, 0.3, 0, -0.015, 0.3, W);
      box(0.05, 0.04, 0.12, 0, -0.06, 0.12, W);
      box(0.04, 0.1, 0.045, 0, -0.08, 0.06, P, -0.2);
      ud.mag = box(0.034, 0.07, 0.07, 0, -0.065, -0.1, S);
      ud.bolt = box(0.012, 0.012, 0.07, 0.04, 0.02, 0.0, S);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), P); knob.position.set(0.06, 0.02, 0.03); ud.bolt.add(knob);
      cyl(0.026, 0.26, 0, 0.088, -0.12, P, 12);
      cyl(0.034, 0.04, 0, 0.088, -0.27, P, 12);
      cyl(0.03, 0.04, 0, 0.088, 0.02, P, 12);
      const l1 = new THREE.Mesh(new THREE.CircleGeometry(0.03, 14), lens()); l1.position.set(0, 0.088, -0.292); g.add(l1);
      const l2 = new THREE.Mesh(new THREE.CircleGeometry(0.026, 14), lens()); l2.position.set(0, 0.088, 0.041); l2.rotation.y = Math.PI; g.add(l2);
      box(0.012, 0.03, 0.03, 0, 0.056, -0.05, S);
      box(0.012, 0.03, 0.03, 0, 0.056, -0.2, S);
      box(0.054, 0.01, 0.18, 0, 0.03, -0.1, A);
      ud.muzzle = new THREE.Vector3(0, 0.012, -1.02);
      break;
    }
    case 'fosa12': {
      box(0.054, 0.07, 0.3, 0, 0, -0.08, S);
      cyl(0.017, 0.55, 0, 0.02, -0.5, S);
      cyl(0.015, 0.44, 0, -0.022, -0.45, S);
      ud.pump = box(0.056, 0.045, 0.16, 0, -0.03, -0.4, W);
      box(0.045, 0.1, 0.04, 0, -0.07, 0.07, P, -0.2);
      box(0.05, 0.1, 0.28, 0, -0.02, 0.3, W);
      box(0.052, 0.12, 0.03, 0, -0.03, 0.45, P);
      box(0.012, 0.02, 0.012, 0, 0.045, -0.76, A);
      box(0.014, 0.012, 0.1, 0, 0.042, -0.4, S);
      ud.mag = box(0.0001, 0.0001, 0.0001, 0, 0, 0, S);
      ud.muzzle = new THREE.Vector3(0, 0.02, -0.8);
      break;
    }
  }
  g.traverse((o) => { o.frustumCulled = false; });
  return g;
}

export const ITEMS = {
  bandage: { heal: 20, time: 1.6, max: 90 },
  medkit: { heal: 75, time: 3.6, max: 100 },
  vest: { armor: 50 },
  vest2: { armor: 100 },
};
