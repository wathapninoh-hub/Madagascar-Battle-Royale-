import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WBY, WEAPONS, WeaponDef, makeWeaponModel, AmmoType } from './weapons';
import type { World } from './world';
import { heightAt, clamp, sm } from './terrain';

export interface Body { x: number; y: number; z: number; vy: number; onGround: boolean; r: number; h: number }

export function moveBody(w: World, b: Body, vx: number, vz: number, dt: number) {
  const L = Math.hypot(vx, vz) * dt;
  const tryMove = (dx: number, dz: number) => {
    const ox = b.x, oz = b.z;
    b.x += dx; b.z += dz;
    w.resolve(b, b.r, b.h);
    const l = Math.hypot(b.x - ox, b.z - oz);
    const hNew = heightAt(b.x, b.z);
    if (b.onGround && l > 0.0001 && (hNew - heightAt(ox, oz)) / l > 1.15 && hNew > b.y + 0.35) { b.x = ox; b.z = oz; return false; }
    if (hNew < -1.4 && b.y < 0.5) { b.x = ox; b.z = oz; return false; }
    return true;
  };
  if (L > 0) {
    if (!tryMove(vx * dt, vz * dt)) { if (!tryMove(vx * dt, 0)) tryMove(0, vz * dt); }
  }
  b.vy -= 22 * dt;
  b.y += b.vy * dt;
  const g = w.groundAt(b.x, b.z, b.y);
  if (b.y <= g) { b.y = g; b.vy = 0; b.onGround = true; } else b.onGround = b.y - g < 0.06;
  if (b.y < -3) { b.y = -3; b.vy = 0; }
}

export class Loadout {
  slots: (string | null)[] = ['antsy', 'vahiny', null, null];
  mags: Record<string, number> = {};
  reserve: Record<string, number> = { '9mm': 0, '556': 0, '762': 0, shell: 0 };
  bandage = 0; medkit = 0; cur = 1;
  constructor() { this.mags.vahiny = 14; }
  get weapon(): WeaponDef { return WBY[this.slots[this.cur] || 'antsy']; }
  addWeapon(id: string, fill = true) {
    const d = WBY[id];
    const had = this.slots[d.slot];
    this.slots[d.slot] = id;
    if (fill && this.mags[id] === undefined) this.mags[id] = d.mag;
    return had;
  }
  best(): number {
    for (const s of [3, 2, 1, 0]) if (this.slots[s]) return s;
    return 0;
  }
  ammoFor(d: WeaponDef) { return d.ammo ? this.reserve[d.ammo] : 0; }
}

// ---------------- humanoid model ----------------
const OUTFITS = [
  { shirt: 0x4a5a35, pants: 0x3b4630, vest: 0x2e3328, helm: 0x3a4430, skin: 0x7b4a2b },
  { shirt: 0x6b5a3c, pants: 0x4d4430, vest: 0x3a3226, helm: 0x57492f, skin: 0x8d5a36 },
  { shirt: 0x2f3c4f, pants: 0x262d38, vest: 0x1d2229, helm: 0x242c36, skin: 0x6a3d22 },
  { shirt: 0x7a2f26, pants: 0x3a2a22, vest: 0x2a1f1a, helm: 0x4a2621, skin: 0x9b6a42 },
  { shirt: 0x2a6a4a, pants: 0x233a2c, vest: 0x1a2a20, helm: 0x1d3b2a, skin: 0x7a4a2c },
  { shirt: 0xb0a070, pants: 0x6b5f45, vest: 0x4a4332, helm: 0x7a6e4c, skin: 0x8a5632 },
];
const geoCache: Record<number, { body: THREE.BufferGeometry; leg: THREE.BufferGeometry }> = {};
const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02 });

function bx(w: number, h: number, d: number, x: number, y: number, z: number, color: number, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || rz) g.rotateX(rx), g.rotateZ(rz);
  g.translate(x, y, z);
  return paint(g, color);
}
function paint(g: THREE.BufferGeometry, color: number) {
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g.index ? g.toNonIndexed() : g;
}
function geosFor(o: number) {
  if (geoCache[o]) return geoCache[o];
  const f = OUTFITS[o % OUTFITS.length];
  const head = new THREE.SphereGeometry(0.115, 8, 6).scale(1, 1.1, 1).translate(0, 1.6, 0);
  const helmet = new THREE.SphereGeometry(0.135, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 1.625, 0);
  const parts = [
    bx(0.42, 0.56, 0.24, 0, 1.15, 0, f.shirt),
    bx(0.45, 0.4, 0.28, 0, 1.2, 0.01, f.vest),
    bx(0.3, 0.3, 0.12, 0, 1.17, -0.2, f.vest),
    paint(head, f.skin),
    paint(helmet, f.helm),
    bx(0.07, 0.07, 0.07, 0, 1.45, 0, f.skin),
    bx(0.1, 0.1, 0.42, 0.26, 1.28, 0.2, f.shirt, 0.15),
    bx(0.1, 0.1, 0.42, -0.2, 1.28, 0.3, f.shirt, 0.1),
    bx(0.09, 0.09, 0.1, 0.25, 1.3, 0.42, f.skin),
    bx(0.09, 0.09, 0.1, -0.17, 1.28, 0.5, f.skin),
  ];
  const body = mergeGeometries(parts)!;
  const leg = mergeGeometries([bx(0.17, 0.8, 0.2, 0, -0.4, 0, f.pants), bx(0.18, 0.16, 0.27, 0, -0.8, 0.03, 0x1a1a1a)])!;
  return (geoCache[o] = { body, leg });
}

export function makeHumanoid(outfit: number, weaponId = 'vahiny') {
  const { body, leg } = geosFor(outfit);
  const g = new THREE.Group();
  const bm = new THREE.Mesh(body, bodyMat);
  bm.castShadow = true;
  const l1 = new THREE.Mesh(leg, bodyMat), l2 = new THREE.Mesh(leg, bodyMat);
  l1.position.set(-0.1, 0.88, 0); l2.position.set(0.1, 0.88, 0);
  l1.castShadow = l2.castShadow = true;
  g.add(bm, l1, l2);
  const gun = makeWeaponModel(weaponId);
  gun.position.set(0.12, 1.28, 0.3);
  gun.rotation.y = Math.PI;
  gun.scale.setScalar(0.95);
  gun.traverse((o) => { o.frustumCulled = true; });
  g.add(gun);
  g.userData = { l1, l2, gun, body: bm, gunId: weaponId };
  return g;
}

export function setHumanoidGun(g: THREE.Group, id: string) {
  if (g.userData.gunId === id) return;
  const old = g.userData.gun as THREE.Object3D;
  g.remove(old);
  const gun = makeWeaponModel(id);
  gun.position.copy(old.position); gun.rotation.copy(old.rotation); gun.scale.copy(old.scale);
  g.add(gun);
  g.userData.gun = gun; g.userData.gunId = id;
}

const NAMES = ['Rakoto', 'Rabe', 'Rasoa', 'Andry', 'Hery', 'Njaka', 'Tiana', 'Faly', 'Mamy', 'Soa', 'Tolotra', 'Fanja', 'Lalaina', 'Haja', 'Mirana', 'Zo', 'Ravo', 'Toky', 'Voahangy', 'Koloina', 'Rado', 'Nirina', 'Tojo', 'Fidy', 'Mahefa', 'Ando', 'Lova', 'Miora', 'Santatra', 'Hasina', 'Solo', 'Fenitra', 'Aina', 'Tahina', 'Mbola', 'Ny Aina', 'Jaona', 'Dina', 'Rija', 'Volatiana', 'Mitia', 'Tsiory', 'Anja', 'Bodo', 'Fitiavana', 'Rova', 'Tsinjo', 'Harena', 'Kanto', 'Lanto'];
const TAGS = ['_MG', '_Tana', '_Fosa', '_Zebu', '_Lemur', '_Baobab', '_Vorona', '_Tsiky', ''];
export const randomName = (i: number) => NAMES[i % NAMES.length] + TAGS[(i * 7 + 3) % TAGS.length];

export interface GameAPI {
  world: World;
  entities: Entity[];
  zone: { cx: number; cz: number; r: number; active: boolean };
  botFire(b: Bot, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, w: WeaponDef): void;
  nearestLoot(x: number, z: number, r: number): { id: number; x: number; z: number; type: string } | null;
  takeLoot(id: number, e: Entity): void;
  mode: string;
  time: number;
}

export interface Entity {
  x: number; y: number; z: number; hp: number; armor: number; alive: boolean; name: string; isPlayer: boolean; yaw: number; crouch: number;
  loadout: Loadout; kills: number; id: number; hostileToAll?: boolean; passive?: boolean;
}

export class Bot implements Entity {
  isPlayer = false;
  x = 0; y = 0; z = 0; vy = 0; onGround = true; r = 0.4; h = 1.75;
  yaw = 0; crouch = 0; hp = 100; armor = 0; alive = true; kills = 0;
  loadout = new Loadout();
  mesh: THREE.Group;
  state = 'roam';
  target: Entity | null = null;
  lastSeen = -99; lastPos = { x: 0, z: 0 };
  wp = { x: 0, z: 0 }; wpT = 0;
  strafe = 1; strafeT = 0;
  fireCd = 0; burst = 0; burstPause = 0;
  reloadT = 0;
  skill: number;
  healT = 0;
  walkPh = Math.random() * 6;
  stuckT = 0; lastX = 0; lastZ = 0; avoidT = 0; avoidDir = 1; moved = 0;
  perceive = Math.random() * 0.3;
  lootId = -1;
  deadT = 0; fall = 0;
  aimErr = 0;
  speedNow = 0;
  noise = 0;
  passive = false;
  hostileToAll = false;
  facing = 0;
  constructor(public id: number, public name: string, outfit: number, skill: number) {
    this.mesh = makeHumanoid(outfit);
    this.skill = skill;
  }

  face(dx: number, dz: number, rate: number, dt: number) {
    const want = Math.atan2(dx, dz);
    let d = want - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const step = rate * dt;
    this.yaw += clamp(d, -step, step);
    return Math.abs(d);
  }

  update(dt: number, G: GameAPI) {
    if (!this.alive) {
      this.deadT += dt;
      this.fall = Math.min(1, this.fall + dt * 2.2);
      this.mesh.rotation.x = -this.fall * Math.PI / 2;
      this.mesh.position.y = this.y + this.fall * 0.14;
      return;
    }
    const W = G.world;
    const lo = this.loadout;
    const wdef = lo.weapon;
    this.fireCd -= dt; this.burstPause -= dt; this.strafeT -= dt; this.wpT -= dt; this.reloadT -= dt; this.healT -= dt;
    // make sure we hold the best weapon
    if (this.perceive <= 0 || lo.cur === 0) {
      let best = lo.best();
      if (G.mode === 'survival' && lo.slots[3]) best = 3;
      lo.cur = best;
    }
    this.perceive -= dt;
    const px = this.x, pz = this.z;
    // ---- perception ----
    if (this.perceive <= 0) {
      this.perceive = 0.22 + Math.random() * 0.1;
      let best: Entity | null = null, bd = 1e9;
      if (!this.passive) for (const e of G.entities) {
        if (e === this || !e.alive || e.passive) continue;
        if (G.mode === 'survival' && !e.isPlayer && !this.hostileToAll) continue;
        if (G.mode === 'training' && !e.isPlayer) continue;
        const d = Math.hypot(e.x - this.x, e.z - this.z);
        const range = 70 + this.skill * 40 + (lo.slots[3] === 'vorona' ? 60 : 0);
        if (d > range || d >= bd) continue;
        if (Math.abs(e.y - this.y) > 40) continue;
        if (W.los(this.x, this.y + 1.6, this.z, e.x, e.y + 1.3, e.z)) { best = e; bd = d; }
      }
      if (best) {
        if (this.target !== best) this.aimErr = 0.35;
        this.target = best; this.lastSeen = G.time; this.lastPos = { x: best.x, z: best.z };
      } else if (this.target && G.time - this.lastSeen > 0.5) this.target = null;
    }
    const seeing = !!this.target && this.target.alive && G.time - this.lastSeen < 0.6;
    if (this.target && !this.target.alive) this.target = null;

    let wx = 0, wz = 0, speed = 0;
    // ---- decide ----
    const outside = G.zone.active && Math.hypot(this.x - G.zone.cx, this.z - G.zone.cz) > G.zone.r - 6;
    if (this.healT > 0) {
      this.state = 'heal';
    } else if (seeing && this.target) {
      this.state = 'combat';
      const t = this.target;
      const dx = t.x - this.x, dz = t.z - this.z, dist = Math.hypot(dx, dz);
      this.aimErr = Math.max(0.0, this.aimErr - dt * (0.15 + this.skill * 0.3));
      const turn = this.face(dx, dz, 3 + this.skill * 4, dt);
      const pref = wdef.kind === 'sniper' ? 55 : wdef.kind === 'ar' ? 28 : wdef.kind === 'shotgun' ? 7 : wdef.kind === 'smg' ? 14 : 14;
      if (this.strafeT <= 0) { this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeT = 0.8 + Math.random() * 1.6; }
      const fx = dx / (dist || 1), fz = dz / (dist || 1);
      let mx = 0, mz = 0;
      if (dist > pref * 1.3) { mx += fx; mz += fz; } else if (dist < pref * 0.5) { mx -= fx * 0.7; mz -= fz * 0.7; }
      if (G.mode === 'survival' && dist > 3.5) { mx += fx; mz += fz; }
      mx += -fz * this.strafe * 0.8; mz += fx * this.strafe * 0.8;
      const l = Math.hypot(mx, mz) || 1; wx = mx / l; wz = mz / l; speed = 3.6;
      if (wdef.kind === 'melee') speed = 5;
      // shooting
      if (this.reloadT > 0) { /* reloading */ }
      else if (lo.mags[wdef.id] <= 0 && wdef.mag > 0) {
        const take = Math.min(wdef.mag, lo.reserve[wdef.ammo] || 0);
        if (take > 0) { this.reloadT = wdef.reload; lo.mags[wdef.id] = take; lo.reserve[wdef.ammo] -= take; }
        else if (lo.slots[1] && lo.cur !== 1 && (lo.mags.vahiny > 0 || lo.reserve['9mm'] > 0)) lo.cur = 1;
        else if (lo.cur !== 0) lo.cur = 0;
      } else if (this.fireCd <= 0 && this.burstPause <= 0 && turn < 0.12 + 0.02 / Math.max(dist, 1) && dist <= wdef.range * 0.9) {
        if (wdef.kind === 'melee') {
          if (dist < 2.4) { G.botFire(this, this.x, this.y + 1.4, this.z, fx, 0, fz, wdef); this.fireCd = 0.6; }
        } else {
          lo.mags[wdef.id]--;
          const spread = (0.045 + 0.1 * (1 - this.skill)) * (1 + dist * 0.012) + this.aimErr * 0.2;
          const oy = this.y + 1.55, ty = t.y + (t.crouch ? 0.9 : 1.25);
          let ddx = t.x - this.x, ddy = ty - oy, ddz = t.z - this.z;
          const dl = Math.hypot(ddx, ddy, ddz); ddx /= dl; ddy /= dl; ddz /= dl;
          const pel = wdef.pellets;
          for (let k = 0; k < pel; k++) {
            const sx = (Math.random() - 0.5) * 2 * spread, sy = (Math.random() - 0.5) * 2 * spread, sz = (Math.random() - 0.5) * 2 * spread;
            let ax = ddx + sx, ay = ddy + sy, az = ddz + sz;
            const al = Math.hypot(ax, ay, az); ax /= al; ay /= al; az /= al;
            G.botFire(this, this.x + fz * 0.15, oy, this.z - fx * 0.15, ax, ay, az, wdef);
          }
          this.fireCd = 60 / wdef.rpm * (wdef.auto ? 1 : 1.6 + Math.random() * 1.2) * (1.2 - this.skill * 0.35);
          this.burst++;
          if (this.burst >= 3 + Math.floor(Math.random() * 5) && wdef.auto) { this.burst = 0; this.burstPause = 0.3 + Math.random() * 0.8; }
        }
      }
    } else if (outside) {
      this.state = 'flee';
      const dx = G.zone.cx - this.x, dz = G.zone.cz - this.z, l = Math.hypot(dx, dz) || 1;
      wx = dx / l; wz = dz / l; speed = 6.2;
      this.face(dx, dz, 5, dt);
    } else if (G.time - this.lastSeen < 5 && this.lastPos && !this.passive) {
      this.state = 'hunt';
      const dx = this.lastPos.x - this.x, dz = this.lastPos.z - this.z, l = Math.hypot(dx, dz);
      if (l > 4) { wx = dx / l; wz = dz / l; speed = 5.4; this.face(dx, dz, 5, dt); } else this.lastSeen = -99;
    } else if (this.hp < 55 && (lo.medkit > 0 || lo.bandage > 0) && this.healT <= 0 && Math.random() < 0.05) {
      if (lo.medkit > 0 && this.hp < 40) { lo.medkit--; this.healT = 3.2; this.hp = Math.min(100, this.hp + 75); }
      else if (lo.bandage > 0) { lo.bandage--; this.healT = 1.6; this.hp = Math.min(90, this.hp + 20); }
    } else {
      // loot / roam
      let moveTo: { x: number; z: number } | null = null;
      if (G.mode === 'br' && (lo.slots[2] === null || lo.slots[3] === null || lo.reserve['556'] + lo.reserve['9mm'] < 60 || this.armor <= 0)) {
        const L = G.nearestLoot(this.x, this.z, 110);
        if (L) {
          moveTo = L;
          if (Math.hypot(L.x - this.x, L.z - this.z) < 1.8) { G.takeLoot(L.id, this); }
          this.state = 'loot';
        }
      }
      if (!moveTo) {
        this.state = 'roam';
        if (this.wpT <= 0 || Math.hypot(this.wp.x - this.x, this.wp.z - this.z) < 5) {
          const R = G.zone.active ? Math.max(10, G.zone.r - 20) : 220;
          const cx = G.zone.active ? G.zone.cx : this.x, cz = G.zone.active ? G.zone.cz : this.z;
          const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * Math.min(R, 160);
          this.wp = { x: clamp(cx + Math.cos(a) * d, -500, 500), z: clamp(cz + Math.sin(a) * d, -700, 700) };
          if (!G.zone.active) { this.wp = { x: this.x + Math.cos(a) * (40 + d * 0.5), z: this.z + Math.sin(a) * (40 + d * 0.5) }; }
          if (heightAt(this.wp.x, this.wp.z) < 1.5) this.wp = { x: this.x + (Math.random() - 0.5) * 60, z: this.z + (Math.random() - 0.5) * 60 };
          this.wpT = 25;
        }
        moveTo = this.wp;
      }
      const dx = moveTo.x - this.x, dz = moveTo.z - this.z, l = Math.hypot(dx, dz) || 1;
      wx = dx / l; wz = dz / l; speed = this.state === 'loot' ? 5.8 : 4.4;
      this.face(dx, dz, 4, dt);
    }

    // survival mode: always chase player
    if (G.mode === 'survival' && !seeing) {
      const p = G.entities[0];
      if (p.alive) {
        const dx = p.x - this.x, dz = p.z - this.z, l = Math.hypot(dx, dz) || 1;
        wx = dx / l; wz = dz / l; speed = 5.2; this.face(dx, dz, 4, dt);
      }
    }
    if (this.passive) { speed = 0; wx = wz = 0; }

    // obstacle avoidance via stuck detection
    if (speed > 0) {
      this.stuckT += dt;
      if (this.stuckT > 0.5) {
        const mv = Math.hypot(this.x - this.lastX, this.z - this.lastZ);
        if (mv < speed * 0.5 * 0.25) { this.avoidT = 1.0 + Math.random(); this.avoidDir = Math.random() < 0.5 ? -1 : 1; if (this.onGround && Math.random() < 0.6) this.vy = 6.5; }
        this.lastX = this.x; this.lastZ = this.z; this.stuckT = 0;
      }
    }
    if (this.avoidT > 0) {
      this.avoidT -= dt;
      const ax = -wz * this.avoidDir, az = wx * this.avoidDir;
      wx = wx * 0.3 + ax; wz = wz * 0.3 + az;
      const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
    }
    // deep-water / steep avoidance: look ahead
    if (speed > 0) {
      const hx = this.x + wx * 3, hz = this.z + wz * 3;
      if (heightAt(hx, hz) < -0.6) { wx = -wx * 0.5 + -wz * 0.8; wz = -wz * 0.5 + wx * 0.8; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; this.avoidT = 0.8; }
    }
    this.speedNow = speed;
    moveBody(W, this, wx * speed, wz * speed, dt);
    const moved = Math.hypot(this.x - px, this.z - pz);
    this.walkPh += moved * 4.2;
    this.noise = moved / Math.max(dt, 1e-4) > 1 ? 1 : 0;
    // animate
    const m = this.mesh;
    m.position.set(this.x, this.y, this.z);
    m.rotation.y = this.yaw;
    const sw = moved > 0.002 ? Math.sin(this.walkPh) * 0.8 : 0;
    m.userData.l1.rotation.x = sw; m.userData.l2.rotation.x = -sw;
    m.userData.body.position.y = Math.abs(sw) * 0.02;
    // update weapon model
    setHumanoidGun(m, wdef.id === 'antsy' ? 'antsy' : wdef.id);
  }
}

export function weaponById(id: string) { return WBY[id]; }
export const ALL_WEAPONS = WEAPONS;
export type { AmmoType };
export const smooth = sm;
