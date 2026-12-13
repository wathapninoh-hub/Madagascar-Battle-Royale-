import * as THREE from "three";
import { GeoBuilder, vertexMat } from "./util";

export type VehicleKind = "jeep" | "pickup" | "brousse" | "renault";

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  wheelBase: number;
  track: number;
  wheelR: number;
  maxSpeed: number;
  accel: number;
  steerMax: number;
  radius: number;
  open: boolean;
  seat: [number, number, number];
  camDist: number;
  camHeight: number;
}

export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  jeep: { kind: "jeep", name: "Jeep 4x4", wheelBase: 2.4, track: 1.5, wheelR: 0.43, maxSpeed: 27, accel: 15, steerMax: 0.55, radius: 1.15, open: true, seat: [0.4, 0.55, 0.1], camDist: 7.5, camHeight: 2.7 },
  pickup: { kind: "pickup", name: "Pickup", wheelBase: 3.0, track: 1.62, wheelR: 0.47, maxSpeed: 30, accel: 14, steerMax: 0.5, radius: 1.2, open: false, seat: [0.45, 0.6, 0.55], camDist: 8.5, camHeight: 3.0 },
  brousse: { kind: "brousse", name: "Taxi-Brousse", wheelBase: 3.2, track: 1.7, wheelR: 0.45, maxSpeed: 24, accel: 10, steerMax: 0.45, radius: 1.3, open: false, seat: [0.5, 0.7, 1.4], camDist: 9.5, camHeight: 3.8 },
  renault: { kind: "renault", name: "Renault 4L", wheelBase: 2.4, track: 1.3, wheelR: 0.34, maxSpeed: 25, accel: 12, steerMax: 0.6, radius: 1.0, open: false, seat: [0.35, 0.5, 0.2], camDist: 6.8, camHeight: 2.4 },
};

export interface VehicleModel {
  group: THREE.Group;
  steer: THREE.Group[]; // front wheel pivots
  spin: THREE.Object3D[]; // all 4 tyre meshes
  lights: THREE.Mesh[];
  spec: VehicleSpec;
}

const bodyMat = vertexMat({ roughness: 0.38, metalness: 0.45 });
const tireMat = vertexMat({ roughness: 0.9 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f1a24, roughness: 0.08, metalness: 0.8, transparent: true, opacity: 0.88 });
const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff4c8, emissive: 0xffe9a0, emissiveIntensity: 1.2 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2a1a, emissive: 0xff1100, emissiveIntensity: 0.9 });

const wheelGeoCache = new Map<number, THREE.BufferGeometry>();
function wheelGeo(r: number) {
  const hit = wheelGeoCache.get(r);
  if (hit) return hit;
  const b = new GeoBuilder();
  b.add(new THREE.CylinderGeometry(r, r, 0.3, 22), 0x151515, { rot: [0, 0, Math.PI / 2] });
  b.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.32, 14), 0xb8bcc2, { rot: [0, 0, Math.PI / 2] });
  b.add(new THREE.CylinderGeometry(r * 0.18, r * 0.18, 0.34, 8), 0x555a60, { rot: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.box(0.34, r * 0.5, 0.05, 0x333639, { rot: [a, 0, 0], pos: [0, Math.cos(a) * r * 0.28, Math.sin(a) * r * 0.28] });
  }
  const g = b.build();
  wheelGeoCache.set(r, g);
  return g;
}

function taper(w: number, h: number, d: number, topX: number, topZ: number, shiftZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      p.setX(i, p.getX(i) * topX);
      p.setZ(i, p.getZ(i) * topZ + shiftZ);
    }
  }
  g.computeVertexNormals();
  return g;
}

const dk = 0x1b1d20;

function buildBody(kind: VehicleKind, color: number) {
  const b = new GeoBuilder();
  const g = new GeoBuilder(); // glass
  const spec = VEHICLE_SPECS[kind];
  const wr = spec.wheelR;
  if (kind === "jeep") {
    b.box(1.78, 0.55, 3.7, color, { pos: [0, wr + 0.3, 0] });
    b.box(1.7, 0.14, 1.4, color, { pos: [0, wr + 0.62, 1.2] });
    b.box(1.74, 0.5, 0.2, shade(color, 0.7), { pos: [0, wr + 0.42, 1.88] });
    b.box(1.2, 0.34, 0.1, dk, { pos: [0, wr + 0.5, 1.99] });
    for (let i = -2; i <= 2; i++) b.box(0.05, 0.3, 0.04, 0x9aa0a6, { pos: [i * 0.22, wr + 0.5, 2.05] });
    for (const s of [-1, 1]) {
      b.add(new THREE.SphereGeometry(0.17, 12, 10), 0xfff4c8, { pos: [s * 0.65, wr + 0.62, 1.93], scale: [1, 1, 0.6] });
      b.box(0.9, 0.08, 0.6, shade(color, 0.85), { pos: [s * 0.85, wr + 0.04 + 0.42, 1.4] });
      b.box(0.2, 0.05, 1.0, shade(color, 0.85), { pos: [s * 0.88, wr + 0.62, -1.2] });
    }
    b.box(1.84, 0.16, 0.18, 0x303438, { pos: [0, wr + 0.12, 2.0] });
    b.box(1.84, 0.16, 0.18, 0x303438, { pos: [0, wr + 0.12, -1.95] });
    // seats
    b.box(0.5, 0.15, 0.5, 0x2a2420, { pos: [0.4, wr + 0.62, 0.2] });
    b.box(0.5, 0.5, 0.12, 0x2a2420, { pos: [0.4, wr + 0.86, -0.12], rot: [-0.15, 0, 0] });
    b.box(0.5, 0.15, 0.5, 0x2a2420, { pos: [-0.4, wr + 0.62, 0.2] });
    b.box(0.5, 0.5, 0.12, 0x2a2420, { pos: [-0.4, wr + 0.86, -0.12], rot: [-0.15, 0, 0] });
    b.box(1.4, 0.15, 0.7, 0x2a2420, { pos: [0, wr + 0.62, -1.2] });
    // dash + wheel
    b.box(1.6, 0.25, 0.25, dk, { pos: [0, wr + 0.78, 0.82] });
    b.add(new THREE.TorusGeometry(0.17, 0.02, 6, 16), dk, { pos: [0.4, wr + 0.95, 0.68], rot: [0.6, 0, 0] });
    // windshield frame
    for (const s of [-1, 1]) b.box(0.05, 0.6, 0.05, dk, { pos: [s * 0.82, wr + 1.05, 0.85], rot: [-0.25, 0, 0] });
    b.box(1.7, 0.05, 0.05, dk, { pos: [0, wr + 1.34, 0.76] });
    g.box(1.6, 0.5, 0.02, 0x0f1a24, { pos: [0, wr + 1.07, 0.8], rot: [-0.25, 0, 0] });
    // roll bar
    for (const s of [-1, 1]) {
      b.add(new THREE.CylinderGeometry(0.035, 0.035, 1.2, 8), dk, { pos: [s * 0.8, wr + 1.15, -0.65], rot: [0.0, 0, 0] });
    }
    b.add(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 8), dk, { pos: [0, wr + 1.75, -0.65], rot: [0, 0, Math.PI / 2] });
    // spare wheel
    b.add(new THREE.CylinderGeometry(0.4, 0.4, 0.26, 16), 0x151515, { pos: [0, wr + 0.65, -2.07], rot: [Math.PI / 2, 0, 0] });
    b.add(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 12), 0x9aa0a6, { pos: [0, wr + 0.65, -2.07], rot: [Math.PI / 2, 0, 0] });
    for (const s of [-1, 1]) b.box(0.18, 0.1, 0.04, 0xcc1a10, { pos: [s * 0.75, wr + 0.55, -1.87] });
  } else if (kind === "pickup") {
    b.box(1.9, 0.55, 5.0, color, { pos: [0, wr + 0.18, 0] });
    b.box(1.86, 0.5, 1.5, color, { pos: [0, wr + 0.62, 1.7] });
    b.box(1.8, 0.14, 1.35, shade(color, 1.05), { pos: [0, wr + 0.9, 1.7] });
    b.add(taper(1.84, 0.74, 1.8, 0.88, 0.8, -0.1), color, { pos: [0, wr + 1.15, 0.2] });
    b.box(1.5, 0.06, 1.3, shade(color, 1.1), { pos: [0, wr + 1.55, 0.05] });
    g.add(taper(1.9, 0.5, 1.84, 0.9, 0.82, -0.1), 0x0f1a24, { pos: [0, wr + 1.17, 0.2] });
    // bed
    b.box(1.8, 0.08, 1.9, 0x2b2b2d, { pos: [0, wr + 0.5, -1.55] });
    for (const s of [-1, 1]) b.box(0.08, 0.42, 1.95, color, { pos: [s * 0.92, wr + 0.72, -1.55] });
    b.box(1.84, 0.42, 0.08, color, { pos: [0, wr + 0.72, -2.52] });
    b.box(1.84, 0.42, 0.08, color, { pos: [0, wr + 0.72, -0.6] });
    // roll bar w/ lights
    b.box(0.06, 0.6, 0.06, dk, { pos: [0.85, wr + 1.0, -0.65] });
    b.box(0.06, 0.6, 0.06, dk, { pos: [-0.85, wr + 1.0, -0.65] });
    b.box(1.78, 0.06, 0.06, dk, { pos: [0, wr + 1.3, -0.65] });
    for (let i = -1; i <= 1; i++) b.add(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10), 0xfff4c8, { pos: [i * 0.4, wr + 1.38, -0.65], rot: [Math.PI / 2, 0, 0] });
    // sacks
    b.add(new THREE.CapsuleGeometry(0.28, 0.4, 4, 8), 0xd8c59a, { pos: [0.4, wr + 0.86, -1.7], rot: [0, 0, 1.2], scale: [1, 1, 1] });
    b.add(new THREE.CapsuleGeometry(0.26, 0.4, 4, 8), 0xc9b283, { pos: [-0.35, wr + 0.84, -1.3], rot: [0.3, 0, 1.3] });
    // front
    b.box(1.5, 0.3, 0.1, dk, { pos: [0, wr + 0.45, 2.48] });
    b.box(1.94, 0.2, 0.2, 0xb8bcc2, { pos: [0, wr + 0.14, 2.52] });
    b.box(1.94, 0.2, 0.2, 0xb8bcc2, { pos: [0, wr + 0.14, -2.52] });
    for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(0.15, 12, 10), 0xfff4c8, { pos: [s * 0.72, wr + 0.6, 2.46], scale: [1, 0.8, 0.5] });
  } else if (kind === "brousse") {
    b.box(2.0, 0.7, 5.3, color, { pos: [0, wr + 0.28, 0] });
    b.add(taper(2.0, 1.15, 4.0, 0.94, 0.98, -0.35), color, { pos: [0, wr + 1.2, -0.5] });
    b.add(taper(1.98, 0.85, 1.4, 0.94, 0.55, 0), color, { pos: [0, wr + 1.05, 2.2] });
    g.add(taper(2.03, 0.52, 4.0, 0.94, 0.98, -0.35), 0x0f1a24, { pos: [0, wr + 1.32, -0.5] });
    g.add(taper(1.98, 0.5, 1.2, 0.94, 0.5, 0), 0x0f1a24, { pos: [0, wr + 1.25, 2.28] });
    b.box(2.04, 0.12, 5.3, 0x1f4aa8, { pos: [0, wr + 0.5, 0] });
    b.box(2.06, 0.06, 5.3, 0xf2c230, { pos: [0, wr + 0.38, 0] });
    b.box(1.9, 0.12, 4.0, shade(color, 1.1), { pos: [0, wr + 1.85, -0.5] });
    // roof rack & luggage
    b.box(1.9, 0.05, 3.6, dk, { pos: [0, wr + 1.95, -0.5] });
    for (let i = 0; i < 4; i++) b.box(1.9, 0.18, 0.05, dk, { pos: [0, wr + 2.02, -2.0 + i * 1.0] });
    b.box(1.0, 0.5, 0.8, 0x7a4a2a, { pos: [-0.3, wr + 2.25, -1.4], rot: [0, 0.2, 0] });
    b.box(0.8, 0.4, 0.7, 0x2d6a8a, { pos: [0.4, wr + 2.2, -0.2], rot: [0, -0.3, 0] });
    b.add(new THREE.CapsuleGeometry(0.28, 0.5, 4, 8), 0xe0d2a8, { pos: [-0.1, wr + 2.3, 0.8], rot: [0, 0, 1.4] });
    b.add(new THREE.CapsuleGeometry(0.25, 0.4, 4, 8), 0xc86a3a, { pos: [0.3, wr + 2.2, -2.0], rot: [0.2, 0, 1.2] });
    b.box(1.9, 0.2, 0.2, 0x303438, { pos: [0, wr + 0.12, 2.75] });
    b.box(1.9, 0.2, 0.2, 0x303438, { pos: [0, wr + 0.12, -2.75] });
    b.box(1.3, 0.3, 0.06, dk, { pos: [0, wr + 0.5, 2.7] });
    for (const s of [-1, 1]) {
      b.add(new THREE.SphereGeometry(0.16, 12, 10), 0xfff4c8, { pos: [s * 0.75, wr + 0.55, 2.68], scale: [1, 1, 0.5] });
      b.box(0.15, 0.1, 0.04, 0xcc1a10, { pos: [s * 0.8, wr + 0.6, -2.66] });
    }
    // door line
    b.box(0.02, 0.9, 0.03, dk, { pos: [1.01, wr + 1.0, 0.5] });
    b.box(0.02, 0.9, 0.03, dk, { pos: [-1.01, wr + 1.0, 0.5] });
  } else {
    // renault 4L
    b.box(1.48, 0.55, 3.7, color, { pos: [0, wr + 0.28, 0] });
    b.box(1.44, 0.12, 1.1, shade(color, 1.06), { pos: [0, wr + 0.6, 1.2] });
    b.add(taper(1.44, 0.6, 2.1, 0.92, 0.8, -0.15), color, { pos: [0, wr + 0.85, -0.35] });
    g.add(taper(1.48, 0.36, 2.15, 0.92, 0.82, -0.15), 0x0f1a24, { pos: [0, wr + 0.92, -0.35] });
    b.box(1.3, 0.04, 1.6, shade(color, 1.12), { pos: [0, wr + 1.16, -0.45] });
    b.box(1.52, 0.1, 0.12, 0xc8ccd0, { pos: [0, wr + 0.2, 1.9] });
    b.box(1.52, 0.1, 0.12, 0xc8ccd0, { pos: [0, wr + 0.2, -1.9] });
    b.box(0.9, 0.2, 0.05, 0x9aa0a6, { pos: [0, wr + 0.42, 1.86] });
    for (const s of [-1, 1]) {
      b.add(new THREE.SphereGeometry(0.15, 12, 10), 0xfff4c8, { pos: [s * 0.52, wr + 0.5, 1.82], scale: [1, 1, 0.5] });
      b.box(0.12, 0.1, 0.04, 0xcc1a10, { pos: [s * 0.6, wr + 0.55, -1.86] });
    }
    b.box(1.46, 0.07, 0.04, 0xb83a28, { pos: [0, wr + 0.38, 0] });
  }
  return { body: b.build(), glass: g.build() };
}

function shade(c: number, k: number) {
  return new THREE.Color(c).multiplyScalar(k);
}

export function buildVehicle(kind: VehicleKind, color: number): VehicleModel {
  const spec = VEHICLE_SPECS[kind];
  const group = new THREE.Group();
  const { body, glass } = buildBody(kind, color);
  const bm = new THREE.Mesh(body, bodyMat);
  bm.castShadow = true;
  bm.receiveShadow = true;
  group.add(bm);
  if (glass.attributes.position) {
    const gm = new THREE.Mesh(glass, glassMat);
    group.add(gm);
  }
  const steer: THREE.Group[] = [];
  const spin: THREE.Object3D[] = [];
  const wg = wheelGeo(spec.wheelR);
  const wz = spec.wheelBase / 2;
  const wx = spec.track / 2;
  for (const fz of [1, -1]) {
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * wx, spec.wheelR, fz * wz);
      const m = new THREE.Mesh(wg, tireMat);
      m.castShadow = true;
      if (sx < 0) m.rotation.y = Math.PI;
      const holder = new THREE.Group();
      holder.add(m);
      pivot.add(holder);
      group.add(pivot);
      spin.push(holder);
      if (fz > 0) steer.push(pivot);
    }
  }
  // lights (glowing)
  const lights: THREE.Mesh[] = [];
  void lightMat;
  void tailMat;
  return { group, steer, spin, lights, spec };
}

export const VEHICLE_COLORS: Record<VehicleKind, number[]> = {
  jeep: [0x4a5d3a, 0x8a6a2a, 0x2f4a6a],
  pickup: [0xb3261e, 0x1d4e89, 0xdcdcdc],
  brousse: [0xf1f1ec, 0xe8e0c8, 0xd9e6f2],
  renault: [0xe8c547, 0xc0392b, 0x3a7ca5, 0xf1f1ec],
};
