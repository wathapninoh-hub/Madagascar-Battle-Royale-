import * as THREE from "three";
import { Humanoid, type CharLook } from "./humanoid";
import { WEAPONS, type WeaponId, type WeaponDef } from "./weapons";
import { buildVehicle, VEHICLE_SPECS, type VehicleKind, type VehicleModel } from "./vehicles";
import { clamp, makeCanvas } from "./util";
import type { World } from "./world";

export type ActorMode = "plane" | "fall" | "chute" | "foot" | "car" | "dead";

export interface BotAI {
  state: "plane" | "fall" | "chute" | "loot" | "roam" | "fight";
  target: Actor | null;
  lastSeen: number;
  wp: THREE.Vector2 | null;
  wpT: number;
  strafe: number;
  strafeT: number;
  burstT: number;
  pauseT: number;
  reactT: number;
  land: THREE.Vector2;
  stuckT: number;
  lastX: number;
  lastZ: number;
  thinkT: number;
  lootIdx: number;
  skill: number;
  jumpAt: number;
  chuteAt: number;
  lootUntil: number;
  healT: number;
  hv: THREE.Vector2;
  tx: number;
  tz: number;
}

export class Actor {
  id: number;
  name: string;
  isPlayer: boolean;
  human: Humanoid;
  pos = new THREE.Vector3();
  vy = 0;
  yaw = 0;
  pitch = 0;
  hp = 100;
  armor = 0;
  alive = true;
  mode: ActorMode = "plane";
  weapons: (WeaponId | null)[] = ["pistol", null, null];
  slot = 0;
  mags: Partial<Record<WeaponId, number>> = { pistol: WEAPONS.pistol.mag };
  reserve = 45;
  fireCd = 0;
  reloadT = 0;
  crouch = false;
  kills = 0;
  vehicle: Vehicle | null = null;
  medkits = 0;
  healT = 0;
  speed = 0;
  lastShot = -10;
  chute: THREE.Group | null = null;
  tag: THREE.Sprite | null = null;
  tagKey = "";
  ai: BotAI | null = null;
  hv = new THREE.Vector2();
  swimT = 0;
  placement = 0;
  look: CharLook;

  constructor(id: number, name: string, look: CharLook, isPlayer: boolean) {
    this.id = id;
    this.name = name;
    this.isPlayer = isPlayer;
    this.look = look;
    this.human = new Humanoid(look);
    this.human.setWeapon("pistol");
  }

  get weaponId() {
    return this.weapons[this.slot];
  }
  get weapon(): WeaponDef | null {
    const id = this.weapons[this.slot];
    return id ? WEAPONS[id] : null;
  }
  get mag() {
    const id = this.weaponId;
    return id ? this.mags[id] ?? 0 : 0;
  }
  set mag(v: number) {
    const id = this.weaponId;
    if (id) this.mags[id] = v;
  }

  eye(out: THREE.Vector3) {
    return out.set(this.pos.x, this.pos.y + (this.crouch ? 1.15 : 1.55), this.pos.z);
  }

  /** chest centre for aiming at */
  chest(out: THREE.Vector3) {
    if (this.mode === "car" && this.vehicle) return out.set(this.vehicle.pos.x, this.vehicle.pos.y + 1.2, this.vehicle.pos.z);
    return out.set(this.pos.x, this.pos.y + (this.crouch ? 0.8 : 1.2), this.pos.z);
  }

  setSlot(i: number) {
    if (!this.weapons[i]) return;
    this.slot = i;
    this.human.setWeapon(this.weapons[i]);
    this.reloadT = 0;
    this.fireCd = 0.25;
  }

  updateTag() {
    if (!this.tag) return;
    const key = `${Math.ceil(this.hp / 5)}|${Math.ceil(this.armor / 25)}`;
    if (key === this.tagKey) return;
    this.tagKey = key;
    const mat = this.tag.material as THREE.SpriteMaterial;
    const canvas = (mat.map as THREE.CanvasTexture).image as HTMLCanvasElement;
    drawTag(canvas, this.name, this.hp, this.armor);
    (mat.map as THREE.CanvasTexture).needsUpdate = true;
  }

  makeTag() {
    const c = makeCanvas(256, 64);
    drawTag(c, this.name, this.hp, this.armor);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: true, fog: false }));
    s.scale.set(1.9, 0.475, 1);
    s.position.y = 2.2;
    s.renderOrder = 5;
    this.tag = s;
    this.human.root.add(s);
  }
}

function drawTag(c: HTMLCanvasElement, name: string, hp: number, armor: number) {
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 256, 64);
  g.font = "700 26px 'Trebuchet MS', Arial, sans-serif";
  g.textAlign = "center";
  g.lineWidth = 5;
  g.strokeStyle = "rgba(0,0,0,0.75)";
  g.fillStyle = "#fff";
  g.strokeText(name, 128, 26);
  g.fillText(name, 128, 26);
  g.fillStyle = "rgba(0,0,0,0.6)";
  g.fillRect(40, 36, 176, 14);
  g.fillStyle = hp > 50 ? "#4be36b" : hp > 25 ? "#ffc53a" : "#ff4b4b";
  g.fillRect(42, 38, 172 * clamp(hp / 100, 0, 1), 10);
  if (armor > 0) {
    g.fillStyle = "#4db2ff";
    g.fillRect(42, 38, 172 * clamp(armor / 100, 0, 1), 3);
  }
}

// ----------------------------------------------------------------- vehicle
export class Vehicle {
  id: number;
  kind: VehicleKind;
  model: VehicleModel;
  spec = VEHICLE_SPECS.jeep;
  pos = new THREE.Vector3();
  heading = 0;
  speed = 0;
  steer = 0;
  pitch = 0;
  roll = 0;
  y = 0;
  driver: Actor | null = null;
  wheelSpin = 0;
  hp = 100;
  slide = 0;
  impact = 0;

  constructor(id: number, kind: VehicleKind, color: number) {
    this.id = id;
    this.kind = kind;
    this.model = buildVehicle(kind, color);
    this.spec = this.model.spec;
  }

  place(x: number, z: number, heading: number, world: World) {
    this.pos.set(x, world.groundY(x, z), z);
    this.heading = heading;
    this.speed = 0;
    this.y = this.pos.y;
    this.applyVisual(world, 1);
  }

  update(dt: number, throttle: number, steerIn: number, brake: boolean, world: World) {
    const sp = this.spec;
    const ratio = clamp(Math.abs(this.speed) / sp.maxSpeed, 0, 1);
    const targetSteer = steerIn * sp.steerMax * (1 - 0.55 * ratio);
    this.steer += (targetSteer - this.steer) * (1 - Math.exp(-dt * 8));
    let acc = 0;
    if (throttle > 0.05) {
      if (this.speed < -0.5) acc = sp.accel * 1.8;
      else acc = sp.accel * throttle * (1 - Math.max(0, this.speed) / sp.maxSpeed);
    } else if (throttle < -0.05) {
      if (this.speed > 0.5) acc = -sp.accel * 1.8 * -throttle;
      else acc = sp.accel * 0.7 * throttle * (1 - Math.abs(this.speed) / (sp.maxSpeed * 0.35));
    } else {
      const s = Math.sign(this.speed);
      this.speed -= s * Math.min(Math.abs(this.speed), 3.5 * dt);
    }
    this.speed += acc * dt;
    this.speed -= this.speed * 0.06 * dt;
    if (brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 24 * dt);
    // slope drag
    const f = { x: Math.sin(this.heading), z: Math.cos(this.heading) };
    const ahead = world.groundY(this.pos.x + f.x * 2, this.pos.z + f.z * 2);
    const behind = world.groundY(this.pos.x - f.x * 2, this.pos.z - f.z * 2);
    this.speed -= (ahead - behind) * 0.25 * dt * 9.8 * 0.6;
    const turn = (this.speed * Math.tan(this.steer)) / sp.wheelBase;
    this.heading += turn * dt;
    const ox = this.pos.x;
    const oz = this.pos.z;
    this.pos.x += Math.sin(this.heading) * this.speed * dt;
    this.pos.z += Math.cos(this.heading) * this.speed * dt;
    // collisions at front and rear
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    let hits = 0;
    for (const off of [sp.wheelBase * 0.55, -sp.wheelBase * 0.45]) {
      const p = { x: this.pos.x + fx * off, z: this.pos.z + fz * off };
      const ox2 = p.x;
      const oz2 = p.z;
      const h = world.resolve(p, sp.radius, this.y);
      if (h > 0) {
        hits += h;
        this.pos.x += p.x - ox2;
        this.pos.z += p.z - oz2;
      }
    }
    if (hits > 0) {
      this.impact = Math.abs(this.speed);
      this.speed *= -0.25;
    }
    if (world.groundY(this.pos.x, this.pos.z) < -0.6) {
      this.pos.x = ox;
      this.pos.z = oz;
      this.impact = Math.abs(this.speed) * 0.5;
      this.speed *= -0.2;
    }
    this.wheelSpin += (this.speed * dt) / sp.wheelR;
    this.applyVisual(world, dt);
  }

  applyVisual(world: World, dt: number) {
    const sp = this.spec;
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const lx = Math.cos(this.heading);
    const lz = -Math.sin(this.heading);
    const hf = world.groundY(this.pos.x + fx * sp.wheelBase / 2, this.pos.z + fz * sp.wheelBase / 2);
    const hb = world.groundY(this.pos.x - fx * sp.wheelBase / 2, this.pos.z - fz * sp.wheelBase / 2);
    const hl = world.groundY(this.pos.x + lx * sp.track / 2, this.pos.z + lz * sp.track / 2);
    const hr = world.groundY(this.pos.x - lx * sp.track / 2, this.pos.z - lz * sp.track / 2);
    const hc = world.groundY(this.pos.x, this.pos.z);
    const k = dt >= 1 ? 1 : 1 - Math.exp(-dt * 10);
    const tp = Math.atan2(hf - hb, sp.wheelBase);
    const tr = Math.atan2(hl - hr, sp.track);
    this.pitch += (tp - this.pitch) * k;
    this.roll += (tr - this.roll) * k;
    this.y += (Math.max(hc, (hf + hb) / 2) - this.y) * k;
    this.pos.y = this.y;
    const g = this.model.group;
    g.position.copy(this.pos);
    g.rotation.order = "YXZ";
    g.rotation.set(-this.pitch, this.heading, this.roll);
    for (const p of this.model.steer) p.rotation.y = this.steer;
    for (const s of this.model.spin) s.rotation.x = this.wheelSpin;
  }

  dispose() {
    this.model.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && !(m.geometry as THREE.BufferGeometry).userData.shared) {
        // wheel geometries are cached; body geometry is unique
      }
    });
  }
}
