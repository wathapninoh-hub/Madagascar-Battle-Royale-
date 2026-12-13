import * as THREE from "three";
import { WEAPONS, type WeaponId } from "./weapons";

export type LootKind = "weapon" | "medkit" | "armor" | "ammo";

export interface LootItem {
  kind: LootKind;
  weapon?: WeaponId;
  x: number;
  y: number;
  z: number;
  active: boolean;
  idx: number;
  color: number;
}

const CAP = 320;
const KIND_COLOR: Record<LootKind, number> = { weapon: 0xffffff, medkit: 0xff4d5e, armor: 0x3aa0ff, ammo: 0xffd24a };

export class LootField {
  crates: THREE.InstancedMesh;
  beams: THREE.InstancedMesh;
  items: LootItem[] = [];
  private dummy = new THREE.Object3D();
  private free: number[] = [];
  private t = 0;

  constructor(scene: THREE.Scene) {
    const cg = new THREE.BoxGeometry(0.75, 0.42, 0.55);
    this.crates = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.3, emissive: 0x333333 }), CAP);
    const bg = new THREE.CylinderGeometry(0.42, 0.42, 7, 10, 1, true);
    bg.translate(0, 3.5, 0);
    this.beams = new THREE.InstancedMesh(
      bg,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }),
      CAP,
    );
    this.crates.frustumCulled = false;
    this.beams.frustumCulled = false;
    this.crates.count = 0;
    this.beams.count = 0;
    scene.add(this.crates, this.beams);
    for (let i = CAP - 1; i >= 0; i--) this.free.push(i);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < CAP; i++) {
      this.crates.setMatrixAt(i, zero);
      this.beams.setMatrixAt(i, zero);
      this.crates.setColorAt(i, new THREE.Color(1, 1, 1));
      this.beams.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    this.crates.count = CAP;
    this.beams.count = CAP;
  }

  add(kind: LootKind, x: number, y: number, z: number, weapon?: WeaponId) {
    const idx = this.free.pop();
    if (idx === undefined) return null;
    const color = kind === "weapon" && weapon ? WEAPONS[weapon].color : KIND_COLOR[kind];
    const it: LootItem = { kind, weapon, x, y, z, active: true, idx, color };
    this.items.push(it);
    const c = new THREE.Color(color);
    this.crates.setColorAt(idx, c);
    this.beams.setColorAt(idx, c);
    if (this.crates.instanceColor) this.crates.instanceColor.needsUpdate = true;
    if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
    return it;
  }

  remove(it: LootItem) {
    it.active = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.crates.setMatrixAt(it.idx, zero);
    this.beams.setMatrixAt(it.idx, zero);
    this.crates.instanceMatrix.needsUpdate = true;
    this.beams.instanceMatrix.needsUpdate = true;
    this.free.push(it.idx);
    const i = this.items.indexOf(it);
    if (i >= 0) this.items.splice(i, 1);
  }

  clear() {
    for (const it of [...this.items]) this.remove(it);
  }

  update(dt: number) {
    this.t += dt;
    const d = this.dummy;
    for (const it of this.items) {
      d.position.set(it.x, it.y + 0.55 + Math.sin(this.t * 2 + it.idx) * 0.12, it.z);
      d.rotation.set(0, this.t * 1.4 + it.idx, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      this.crates.setMatrixAt(it.idx, d.matrix);
      d.position.set(it.x, it.y, it.z);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      this.beams.setMatrixAt(it.idx, d.matrix);
    }
    this.crates.instanceMatrix.needsUpdate = true;
    this.beams.instanceMatrix.needsUpdate = true;
  }
}
