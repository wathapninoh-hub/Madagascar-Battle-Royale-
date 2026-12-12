import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { World } from './world';
import { Environment } from './environment';
import { Bot, Entity, GameAPI, Loadout, moveBody, makeHumanoid, randomName } from './bots';
import { WBY, WEAPONS, WeaponDef, makeWeaponModel } from './weapons';
import { input } from './input';
import { audio } from './audio';
import { QUALITY, Settings, tr } from './config';
import { sparkTexture, flashTexture } from './textures';
import { heightAt, poi, clamp, lerp, mulberry32, slopeAt, POIS } from './terrain';

export type Mode = 'br' | 'training' | 'survival' | 'target';
export type GState = 'boot' | 'intro' | 'menu' | 'playing' | 'paused' | 'over';

export interface Hud {
  state: GState; mode: Mode; hp: number; armor: number; mag: number; reserve: number; infinite: boolean; weapon: string; weaponId: string;
  slots: { id: string | null; name: string; color: string; active: boolean; mag: number; res: number }[];
  alive: number; total: number; kills: number; zoneText: string; zoneTime: number; outside: boolean; yaw: number;
  prompt: string; promptId: number; healProg: number; healLabel: string; reloadProg: number; hitT: number; hitHead: boolean; killT: number;
  hurtT: number; hurtAngles: { a: number; t: number }[]; scope: boolean; spread: number; countdown: number; msg: string; msgT: number;
  feed: { t: number; text: string; you: boolean }[]; bandage: number; medkit: number; ammo: Record<string, number>;
  score: number; wave: number; timeLeft: number; fps: number; introT: number; over: any; hour: number; crouch: boolean; sprint: boolean; ads: number;
}
export const emptyHud = (): Hud => ({
  state: 'boot', mode: 'br', hp: 100, armor: 0, mag: 0, reserve: 0, infinite: false, weapon: '', weaponId: '', slots: [], alive: 0, total: 0, kills: 0,
  zoneText: '', zoneTime: 0, outside: false, yaw: 0, prompt: '', promptId: -1, healProg: 0, healLabel: '', reloadProg: 0, hitT: 0, hitHead: false, killT: 0,
  hurtT: 0, hurtAngles: [], scope: false, spread: 0, countdown: 0, msg: '', msgT: 0, feed: [], bandage: 0, medkit: 0, ammo: {}, score: 0, wave: 0,
  timeLeft: 0, fps: 0, introT: 0, over: null, hour: 12, crouch: false, sprint: false, ads: 0,
});

type LootItem = { id: number; x: number; y: number; z: number; type: string; amount: number; taken: boolean; tier: number };
type Puff = { s: THREE.Sprite; life: number; max: number; vx: number; vy: number; vz: number; size: number };

class Target {
  group = new THREE.Group();
  anim = 1; up = true; timer = 0; hitFlash = 0;
  constructor(public x: number, public z: number, public dist: number, mat: THREE.Material[], geo: THREE.BufferGeometry[]) {
    const y = heightAt(x, z);
    this.group.position.set(x, y, z);
    const post = new THREE.Mesh(geo[0], mat[0]); post.position.y = 0.65;
    const board = new THREE.Mesh(geo[1], mat[1]); board.position.y = 1.3; board.rotation.x = Math.PI / 2;
    post.castShadow = board.castShadow = true;
    this.group.add(post, board);
  }
  get y() { return this.group.position.y; }
  set(up: boolean) { this.up = up; }
  update(dt: number) {
    this.anim = clamp(this.anim + (this.up ? 1 : -1) * dt * 4, 0, 1);
    this.group.rotation.x = -(1 - this.anim) * Math.PI / 2;
    this.group.visible = this.anim > 0.01;
  }
}

// --- Perf adaptative (v1.0.1) : « tsara graphique, tsy mram » -------------
// Le tier choisi reste le plafond visuel. En dessous, on descend par crans
// (notches) seulement si la resolution dynamique ne suffit plus a tenir
// 30 FPS : ombre 4096->2048->1024->off, herbe, vue, nuages, LOD.
export interface EffQ {
  shadowSize: number; shadowOn: boolean; shadowEvery: number;
  view: number; lod: number; grass: number; grassR: number; clouds: number;
}
const NOTCHES = [
  // Cran 0 : ombre pleine resolution, re-rendue 1 frame sur 2 si le soleil
  // et le centre n'ont pas bouge (les ombres des bots restent fluides).
  { shadow: 1, shadowEvery: 2, grass: 1, grassR: 1, view: 1, clouds: 1, lod: 1 },
  { shadow: 0.5, shadowEvery: 2, grass: 1, grassR: 1, view: 1, clouds: 1, lod: 1 },
  { shadow: 0.25, shadowEvery: 3, grass: 0.65, grassR: 0.85, view: 1, clouds: 0.8, lod: 0.85 },
  { shadow: 0.25, shadowEvery: 3, grass: 0.4, grassR: 0.7, view: 0.78, clouds: 0.55, lod: 0.7 },
  { shadow: 0, shadowEvery: 99, grass: 0.25, grassR: 0.55, view: 0.62, clouds: 0.35, lod: 0.55 },
];

export class Game implements GameAPI {
  canvas: HTMLCanvasElement;
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera!: THREE.PerspectiveCamera;
  vmScene = new THREE.Scene();
  vmCam!: THREE.PerspectiveCamera;
  vmRoot = new THREE.Group();
  vmModels: Record<string, { group: THREE.Group; model: THREE.Group }> = {};
  flash!: THREE.Sprite;
  flashLight!: THREE.PointLight;
  world!: World;
  env!: Environment;
  settings: Settings;
  hud: Hud = emptyHud();
  state: GState = 'boot';
  mode: Mode = 'br';
  time = 0;
  entities: Entity[] = [];
  bots: Bot[] = [];
  player: any;
  zone = { cx: 0, cz: 0, r: 700, active: false };
  zoneState = { phase: 0, t: 0, shrinking: false, fx: 0, fz: 0, fr: 700, tx: 0, tz: 0, tr: 700, dmg: 1, dmgT: 0, done: false };
  zoneWall!: THREE.Mesh;
  loot: LootItem[] = [];
  lootGrid = new Map<number, LootItem[]>();
  lootSeq = 1;
  lootPools: Record<string, { free: THREE.Group[]; used: Map<number, THREE.Group> }> = {};
  lootTimer = 0;
  targets: Target[] = [];
  puffs: Puff[] = [];
  tracers: { m: THREE.Mesh; life: number }[] = [];
  freeze = 0;
  lastFrame = 0;
  accFrame = 0;
  emaDt = 1 / 60;
  adaptT = 0;
  pr = 0; // pixelRatio courant (0 = pas encore initialise)
  notch = 0;
  notchCd = 0;
  upStreak = 0;
  shadowEvery = 1;
  shadowFrame = 0;
  eff: EffQ = { shadowSize: 4096, shadowOn: true, shadowEvery: 1, view: 950, lod: 280, grass: 1, grassR: 115, clouds: 46 };
  introT = 0;
  path!: THREE.CatmullRomCurve3;
  showcase!: THREE.Group;
  showPos = new THREE.Vector3();
  showYaw = Math.PI / 2;
  menuT = 0;
  fireHeld = false;
  shake = 0;
  stepAcc = 0;
  bobT = 0;
  kick = 0;
  swayX = 0; swayY = 0;
  ads = 0; sprintT = 0;
  rng = mulberry32(Date.now() & 0xffff);
  survival = { wave: 0, next: 0, cleared: true, score: 0 };
  targetMode = { score: 0, time: 60, hits: 0, shots: 0 };
  matchTime = 0;
  stats = { shots: 0, hits: 0, head: 0, dmg: 0 };
  overTimer = 0;
  dummyRespawn: number[] = [];
  raf = 0;
  slowT = 0;
  rendered = 0;
  frameCount = 0; fpsT = 0;
  nightSnd = 0;
  private tmpV = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private right = new THREE.Vector3();
  private tmpStart = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, settings: Settings) {
    this.canvas = canvas;
    this.settings = settings;
  }

  static async create(canvas: HTMLCanvasElement, settings: Settings, onProgress: (p: number) => void) {
    const g = new Game(canvas, settings);
    await g.init(onProgress);
    return g;
  }

  get Q() { return QUALITY[this.settings.quality]; }

  async init(onProgress: (p: number) => void) {
    const Q = this.Q;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: Q.aa, powerPreference: 'high-performance', alpha: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Ombre en cache : re-rendue seulement si le soleil/centre bouge ou
    // toutes les N frames (cadence selon le notch d'auto-qualite).
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.55;
    this.renderer.autoClear = false;
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, 1, 0.12, 4000);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.vmScene.add(this.vmRoot);
    this.applyRes();
    this.world = await World.create(this.scene, this.settings.quality, (p) => onProgress(p * 0.9));
    this.env = this.world.env;
    this.applyNotch();
    // environment map for PBR reflections
    const pm = new THREE.PMREMGenerator(this.renderer);
    const es = new THREE.Scene();
    const sk = new Sky(); sk.scale.setScalar(450000);
    sk.material.uniforms.sunPosition.value.set(0.4, 0.55, 0.5).normalize();
    sk.material.uniforms.turbidity.value = 4; sk.material.uniforms.rayleigh.value = 1.5;
    es.add(sk);
    const rt = pm.fromScene(es, 0, 0.1, 1000);
    this.scene.environment = rt.texture;
    this.vmScene.environment = rt.texture;
    (this.scene as any).environmentIntensity = 0.5;
    (this.vmScene as any).environmentIntensity = 0.7;
    pm.dispose();
    // viewmodel lights
    this.vmScene.add(new THREE.HemisphereLight(0xcfe3ff, 0x4a4030, 1.1));
    const vd = new THREE.DirectionalLight(0xffffff, 2.2); vd.position.set(0.5, 1, 0.8); this.vmScene.add(vd);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 3, 2);
    this.vmScene.add(this.flashLight);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffd9a0 }));
    this.flash.visible = false; this.flash.scale.setScalar(0.3);
    // effect pools
    const sp = sparkTexture();
    for (let i = 0; i < 70; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sp, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; this.scene.add(s);
      this.puffs.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, size: 1 });
    }
    const tg = new THREE.BoxGeometry(0.035, 0.035, 1).translate(0, 0, 0.5);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, fog: false, depthWrite: false }));
      m.visible = false; m.frustumCulled = false; this.scene.add(m);
      this.tracers.push({ m, life: 0 });
    }
    // viewmodels
    for (const w of WEAPONS) this.vmModels[w.id] = this.makeVM(w);
    // zone wall
    const zc = document.createElement('canvas'); zc.width = 64; zc.height = 256;
    const zx = zc.getContext('2d')!;
    const zg = zx.createLinearGradient(0, 0, 0, 256);
    zg.addColorStop(0, 'rgba(60,170,255,0)'); zg.addColorStop(0.5, 'rgba(60,170,255,0.55)'); zg.addColorStop(1, 'rgba(120,210,255,0.9)');
    zx.fillStyle = zg; zx.fillRect(0, 0, 64, 256);
    zx.fillStyle = 'rgba(255,255,255,0.25)';
    for (let i = 0; i < 64; i += 16) zx.fillRect(i, 0, 3, 256);
    const ztex = new THREE.CanvasTexture(zc); ztex.wrapS = ztex.wrapT = THREE.RepeatWrapping; ztex.repeat.set(60, 1);
    this.zoneWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 260, 96, 1, true), new THREE.MeshBasicMaterial({ map: ztex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, opacity: 0.55 }));
    this.zoneWall.frustumCulled = false; this.zoneWall.visible = false; this.zoneWall.position.y = 100;
    this.scene.add(this.zoneWall);
    // showcase character
    this.showcase = makeHumanoid(0, 'zebu7');
    this.scene.add(this.showcase);
    this.placeShowcase();
    // player entity
    this.player = this.makePlayer();
    this.bindEvents();
    this.buildTargetAssets();
    // intro path
    const P: number[][] = [[540, 70, 45], [400, 80, 50], [300, 30, 40], [200, -30, 38], [100, -110, 100], [40, -220, 135], [-60, -300, 100], [-170, -240, 55], [-200, -140, 50], [-120, -40, 55], [-10, -20, 55], [60, -60, 62], [120, 40, 70], [200, 80, 40], [300, 100, 20]];
    this.path = new THREE.CatmullRomCurve3(P.map(([x, z, a]) => new THREE.Vector3(x, Math.max(heightAt(x, z), 0) + a, z)), false, 'catmullrom', 0.4);
    this.env.setTime(17.3);
    this.renderer.compile(this.scene, this.camera);
    onProgress(1);
  }

  placeShowcase() {
    let bx = 300;
    for (let x = 240; x < 420; x += 2) { if (heightAt(x, 118) < 2.6) { bx = x - 10; break; } }
    this.showPos.set(bx, heightAt(bx, 118), 118);
    this.showcase.position.copy(this.showPos);
    this.showcase.rotation.y = this.showYaw;
  }

  makePlayer() {
    return {
      x: 0, y: 0, z: 0, vy: 0, onGround: true, r: 0.38, h: 1.75, yaw: 0, pitch: 0, crouch: 0, hp: 100, armor: 0, alive: true, name: 'You', isPlayer: true,
      loadout: new Loadout(), kills: 0, id: 0, vx: 0, vz: 0, fireCd: 0, reloadT: 0, reloading: false, switchT: 0, healT: 0, healDur: 0, healType: '', recoilP: 0, recoilY: 0,
      crouching: false, sprinting: false, spreadAcc: 0, infinite: false, wasFire: false, lastShot: -9, speedNow: 0, passive: false, bolt: 0,
    };
  }

  // ---------------------------------------------------------- viewmodel
  makeVM(def: WeaponDef) {
    const group = new THREE.Group();
    const model = makeWeaponModel(def.id);
    group.add(model);
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x3f5232, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x8a5632, roughness: 0.8 });
    const arm = (from: number[], to: number[]) => {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
      const len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, len), sleeve);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.09), skin);
      hand.position.copy(a);
      group.add(m, hand);
    };
    const gr = def.gripR, gl = def.gripL;
    if (def.kind === 'melee') arm([gr[0], gr[1], gr[2]], [0.12, -0.3, 0.55]);
    else {
      arm([gr[0] + 0.01, gr[1], gr[2]], [gr[0] + 0.12, gr[1] - 0.25, gr[2] + 0.5]);
      arm([gl[0] - 0.01, gl[1], gl[2]], [gl[0] - 0.14, gl[1] - 0.22, gl[2] + 0.5]);
    }
    group.traverse((o) => { o.frustumCulled = false; });
    return { group, model };
  }

  // ---------------------------------------------------------- events
  bindEvents() {
    const c = this.canvas;
    window.addEventListener('resize', () => this.applyRes());
    window.addEventListener('keydown', (e) => {
      if (this.state !== 'playing') return;
      input.keys.add(e.code);
      const k = e.code;
      if (k === 'Space') input.jump = true;
      else if (k === 'KeyR') input.reload = true;
      else if (k === 'KeyE' || k === 'KeyF') input.pick = true;
      else if (k === 'KeyH') input.heal = true;
      else if (k === 'KeyM') input.toggleMap = true;
      else if (k === 'KeyI' || k === 'Tab') { input.toggleInv = true; e.preventDefault(); }
      else if (/^Digit[1-5]$/.test(k)) input.slot = Number(k[5]) - 1;
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => input.keys.delete(e.code));
    c.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing' || (document.pointerLockElement !== c && 'requestPointerLock' in c)) return;
      if (e.button === 0) input.fire = true; else if (e.button === 2) input.aim = true;
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; else if (e.button === 2) input.aim = false; });
    window.addEventListener('mousemove', (e) => {
      if ((document.pointerLockElement === c) && this.state === 'playing') { input.lookDX += e.movementX; input.lookDY += e.movementY; }
    });
    window.addEventListener('wheel', (e) => { if (this.state === 'playing') { if (e.deltaY > 0) input.nextWeapon = true; else input.prevWeapon = true; } });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== c && this.state === 'playing' && !input.touch && !this.hud.over) this.pause();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing') this.pause(); });
  }

  prMax() { return Math.min(window.devicePixelRatio || 1, this.Q.pr); }

  applyRes() {
    const max = this.prMax();
    if (!this.pr) this.pr = max;
    this.pr = clamp(this.pr, Math.min(1, max), max);
    this.renderer.setPixelRatio(this.pr);
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.vmCam.aspect = w / h; this.vmCam.updateProjectionMatrix();
  }

  computeEff(): EffQ {
    const Q = this.Q;
    const n = NOTCHES[this.notch];
    const shadowOn = Q.shadow > 0 && n.shadow > 0;
    const shadowSize = shadowOn ? Math.max(1024, Math.round(Q.shadowSize * n.shadow / 512) * 512) : 0;
    return {
      shadowSize, shadowOn, shadowEvery: n.shadowEvery,
      view: Math.max(200, Q.view * n.view),
      lod: Q.lod * n.lod,
      grass: Q.grass * n.grass,
      grassR: Q.grassR * n.grassR,
      clouds: Math.round(Q.clouds * n.clouds),
    };
  }

  applyNotch() {
    this.eff = this.computeEff();
    this.shadowEvery = this.eff.shadowEvery;
    if (this.env) this.env.applyAuto(this.eff);
    if (this.world) this.world.veg.grass.lastKey = '';
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  // Evalue 1x/seconde : resolution d'abord (changement le moins visible),
  // puis crans d'auto-qualite. Plancher 30 FPS, hysteresis sur la remontee.
  adaptQuality() {
    const st = this.settings;
    if (!st.adaptive && !st.autoQuality) return;
    if (this.state === 'boot') return;
    const target = st.fps > 0 ? st.fps : 60;
    const floor = Math.min(30, target);
    const upThresh = Math.min(50, target * 0.92);
    const fps = 1 / Math.max(this.emaDt, 1e-4);
    const max = this.prMax(), fl = Math.min(1, max);
    if (this.notchCd > 0) this.notchCd--;
    if (fps < floor) {
      this.upStreak = 0;
      if (st.adaptive && this.pr > fl + 0.001) {
        this.pr = Math.max(fl, this.pr - 0.2);
        this.applyRes();
      } else if (st.autoQuality && this.notch < NOTCHES.length - 1 && this.notchCd <= 0) {
        this.notch++; this.applyNotch(); this.notchCd = 2;
      }
    } else if (fps > upThresh) {
      this.upStreak++;
      if (this.upStreak >= 2 && this.notchCd <= 0) {
        if (st.autoQuality && this.notch > 0) { this.notch--; this.applyNotch(); this.notchCd = 2; this.upStreak = 0; }
        else if (st.adaptive && this.pr < max - 0.001) { this.pr = Math.min(max, this.pr + 0.2); this.applyRes(); this.upStreak = 0; }
      }
    } else this.upStreak = 0;
  }

  applySettings(s: Settings) {
    const q = s.quality !== this.settings.quality;
    const autoOff = this.settings.autoQuality && !s.autoQuality;
    const adaptOff = this.settings.adaptive && !s.adaptive;
    this.settings = s;
    if (q) {
      this.env.setQuality(s.quality);
      this.notch = 0; this.notchCd = 0; this.upStreak = 0;
      this.pr = this.prMax();
      this.applyNotch();
    } else {
      if (autoOff && this.notch > 0) { this.notch = 0; this.applyNotch(); }
      if (adaptOff) this.pr = this.prMax();
    }
    audio.setVolumes(s.music, s.sfx);
    this.applyRes();
  }

  async requestLock() {
    if (input.touch) return;
    try { await (this.canvas as any).requestPointerLock?.(); } catch { /* ignore */ }
  }
  requestFullscreen() {
    const el: any = document.documentElement;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().then(() => (screen.orientation as any)?.lock?.('landscape').catch(() => {})).catch(() => {});
    } else document.exitFullscreen?.();
  }

  // ---------------------------------------------------------- state control
  start() {
    cancelAnimationFrame(this.raf);
    this.lastFrame = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  startIntro() {
    this.state = 'intro'; this.introT = 0; this.hud.state = 'intro';
    this.showcase.visible = true;
    this.env.setTime(17.3);
    this.zoneWall.visible = false;
    audio.startMusic('menu');
  }
  skipIntro() { this.state = 'menu'; this.hud.state = 'menu'; this.menuT = 0; }
  toMenu() {
    this.cleanupMatch();
    this.state = 'menu'; this.hud.state = 'menu'; this.hud.over = null;
    this.showcase.visible = true;
    this.env.setTime(17.3);
    if (document.pointerLockElement) document.exitPointerLock();
    audio.startMusic('menu');
    input.reset();
  }
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused'; this.hud.state = 'paused';
    input.fire = input.aim = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing'; this.hud.state = 'playing';
    this.lastFrame = performance.now();
    this.requestLock();
  }

  cleanupMatch() {
    for (const b of this.bots) this.scene.remove(b.mesh);
    this.bots = [];
    this.entities = [];
    for (const t of this.targets) this.scene.remove(t.group);
    this.targets = [];
    this.loot = []; this.lootGrid.clear();
    for (const k in this.lootPools) { for (const [, g] of this.lootPools[k].used) g.visible = false; this.lootPools[k].free.push(...this.lootPools[k].used.values()); this.lootPools[k].used.clear(); }
    this.zoneWall.visible = false; this.zone.active = false;
  }

  say(text: string, ms = 2500) { this.hud.msg = text; this.hud.msgT = performance.now() + ms; }
  feed(text: string, you = false) {
    this.hud.feed.push({ t: performance.now(), text, you });
    if (this.hud.feed.length > 5) this.hud.feed.shift();
  }

  landSpot(minDist: number, taken: { x: number; z: number }[], center?: { x: number; z: number; r: number }) {
    const r = this.rng;
    for (let i = 0; i < 400; i++) {
      let x: number, z: number;
      if (i % 2 === 0 && this.world.loot.length) { const l = this.world.loot[Math.floor(r() * this.world.loot.length)]; x = l.x + (r() - 0.5) * 8; z = l.z + (r() - 0.5) * 8; }
      else { x = -340 + r() * 680; z = -580 + r() * 1160; }
      if (center && Math.hypot(x - center.x, z - center.z) > center.r) continue;
      const h = heightAt(x, z);
      if (h < 3 || h > 70 || slopeAt(x, z) > 0.3 || this.world.insideSolid(x, z)) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < minDist)) continue;
      return { x, z };
    }
    return { x: 0, z: 0 };
  }

  startMatch(mode: Mode) {
    this.cleanupMatch();
    audio.init();
    this.mode = mode;
    const H = this.hud;
    Object.assign(H, emptyHud(), { state: 'playing', mode, feed: [], hurtAngles: [] });
    this.state = 'playing';
    this.showcase.visible = false;
    input.reset();
    const p = this.player = this.makePlayer();
    this.stats = { shots: 0, hits: 0, head: 0, dmg: 0 };
    this.time = 0; this.matchTime = 0; this.overTimer = 0;
    this.ads = 0; this.kick = 0; this.hud.over = null;
    this.entities = [p];
    const taken: { x: number; z: number }[] = [];
    const lo: Loadout = p.loadout;
    if (mode === 'br') {
      const s = this.landSpot(60, taken); taken.push(s);
      p.x = s.x; p.z = s.z;
      this.freeze = 7;
      this.env.setTime(this.settings.dayCycle ? 14.2 : 11);
      this.zoneInit();
      const n = this.Q.bots;
      for (let i = 0; i < n; i++) {
        const b = new Bot(i + 1, randomName(i), i % 6, 0.3 + this.rng() * 0.6);
        const sp = this.landSpot(55, taken); taken.push(sp);
        b.x = sp.x; b.z = sp.z; b.y = heightAt(sp.x, sp.z); b.yaw = this.rng() * 6.28;
        b.loadout.reserve['9mm'] = 20 + Math.floor(this.rng() * 30);
        this.scene.add(b.mesh); this.bots.push(b); this.entities.push(b);
      }
      this.spawnLoot();
      this.say(this.t('start'), 6000);
    } else if (mode === 'training' || mode === 'target') {
      const rg = poi('range');
      p.x = rg.x; p.z = rg.z + 38; p.yaw = 0; this.freeze = 1.5;
      this.env.setTime(11);
      p.infinite = true;
      for (const w of WEAPONS) { lo.addWeapon(w.id); }
      lo.reserve = { '9mm': 999, '556': 999, '762': 999, shell: 999 };
      lo.cur = 3;
      for (const tp of this.world.rangeTargets) {
        const t = new Target(tp.x, tp.z, tp.dist, this.targetMats, this.targetGeos);
        this.scene.add(t.group); this.targets.push(t);
      }
      if (mode === 'target') {
        this.targetMode = { score: 0, time: 60, hits: 0, shots: 0 };
        this.freeze = 3;
        for (const t of this.targets) { t.anim = 0; t.up = false; }
        this.popTargets(4);
      } else {
        for (let i = 0; i < 3; i++) this.spawnDummy(i);
      }
    } else if (mode === 'survival') {
      const m = poi('m1');
      p.x = m.x; p.z = m.z + 6; this.freeze = 4;
      this.env.setTime(this.settings.dayCycle ? 17 : 12);
      lo.addWeapon('tsiky'); lo.reserve['9mm'] = 150; lo.cur = 2;
      lo.bandage = 3;
      this.survival = { wave: 0, next: 4, cleared: true, score: 0 };
      for (const l of this.world.loot) {
        if (Math.hypot(l.x - m.x, l.z - m.z) < 90 && this.rng() < 0.7) this.addLoot(this.rollLoot(l.tier + 1, l.x, l.z));
      }
    }
    p.y = heightAt(p.x, p.z);
    p.yaw = mode === 'br' ? this.rng() * 6.28 : 0;
    if (mode === 'training' || mode === 'target') p.yaw = 0;
    p.pitch = 0;
    this.world.veg.grass.lastKey = '';
    audio.startMusic('game');
    audio.setVolumes(this.settings.music, this.settings.sfx);
    this.requestLock();
    this.updateAlive();
    this.lootTimer = 0;
    this.lastFrame = performance.now();
  }

  t(k: string) { return tr(this.settings.lang, k); }
  onToggle?: (w: string) => void;

  // ---------------------------------------------------------- targets
  targetMats!: THREE.Material[];
  targetGeos!: THREE.BufferGeometry[];
  buildTargetAssets() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d')!;
    const cols = ['#f4f4f0', '#d8302a', '#f4f4f0', '#d8302a', '#f4f4f0', '#222'];
    for (let i = 0; i < 6; i++) { x.fillStyle = cols[i]; x.beginPath(); x.arc(64, 64, 62 - i * 11, 0, 7); x.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    this.targetMats = [new THREE.MeshStandardMaterial({ color: 0x5b3d24, roughness: 0.9 }), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })];
    this.targetGeos = [new THREE.BoxGeometry(0.08, 1.3, 0.08), new THREE.CylinderGeometry(0.5, 0.5, 0.05, 28)];
  }
  popTargets(n: number) {
    const down = this.targets.filter((t) => !t.up);
    for (let i = 0; i < n && down.length; i++) {
      const t = down.splice(Math.floor(Math.random() * down.length), 1)[0];
      t.set(true); t.timer = 1.8 + Math.random() * 1.8;
    }
  }
  spawnDummy(i: number) {
    const rg = poi('range');
    const b = new Bot(100 + i, 'Dummy ' + (i + 1), 5, 0.2);
    b.passive = true;
    b.x = rg.x - 30 + i * 30; b.z = rg.z - 10 - i * 12; b.y = heightAt(b.x, b.z); b.yaw = Math.PI;
    b.loadout.slots[1] = 'vahiny';
    this.scene.add(b.mesh); this.bots.push(b); this.entities.push(b);
  }

  // ---------------------------------------------------------- zone
  zoneInit() {
    const z = this.zoneState;
    z.phase = 0; z.t = 55; z.shrinking = false; z.done = false;
    this.zone.cx = 10; this.zone.cz = -30; this.zone.r = 700; this.zone.active = true;
    z.fx = 10; z.fz = -30; z.fr = 700;
    this.zoneNext();
    z.t = 55; z.shrinking = false;
    this.zoneWall.visible = true;
  }
  zoneNext() {
    const z = this.zoneState;
    const radii = [430, 290, 170, 90, 40, 8];
    const waits = [55, 45, 35, 28, 20, 12];
    const shr = [55, 45, 40, 35, 30, 25];
    const dmg = [1, 2, 4, 6, 9, 14];
    z.fx = this.zone.cx; z.fz = this.zone.cz; z.fr = this.zone.r;
    const i = Math.min(z.phase, radii.length - 1);
    z.tr = radii[i];
    const maxOff = Math.max(0, z.fr - z.tr) * 0.7;
    let tx = z.fx, tz = z.fz;
    for (let k = 0; k < 30; k++) {
      const a = this.rng() * 6.28, d = Math.sqrt(this.rng()) * maxOff;
      tx = z.fx + Math.cos(a) * d; tz = z.fz + Math.sin(a) * d;
      if (heightAt(tx, tz) > 1) break;
    }
    z.tx = tx; z.tz = tz;
    z.t = waits[i]; z.shrinking = false; z.dmg = dmg[i];
    (z as any).shrinkDur = shr[i];
  }
  zoneUpdate(dt: number) {
    const z = this.zoneState;
    if (!this.zone.active || z.done) return;
    z.t -= dt;
    if (!z.shrinking) {
      if (z.t <= 0) { z.shrinking = true; z.t = (z as any).shrinkDur; this.say(this.t('zoneShrink'), 3000); audio.zone(); }
    } else {
      const k = 1 - clamp(z.t / (z as any).shrinkDur, 0, 1);
      const e = k * k * (3 - 2 * k);
      this.zone.cx = lerp(z.fx, z.tx, e); this.zone.cz = lerp(z.fz, z.tz, e); this.zone.r = lerp(z.fr, z.tr, e);
      if (z.t <= 0) {
        this.zone.cx = z.tx; this.zone.cz = z.tz; this.zone.r = z.tr;
        z.phase++;
        if (z.phase >= 6) { z.done = true; } else this.zoneNext();
      }
    }
    this.zoneWall.position.set(this.zone.cx, 100, this.zone.cz);
    this.zoneWall.scale.set(this.zone.r, 1, this.zone.r);
    (this.zoneWall.material as THREE.MeshBasicMaterial).map!.offset.y = -this.time * 0.1;
    // damage
    z.dmgT += dt;
    if (z.dmgT >= 1) {
      z.dmgT = 0;
      for (const e of this.entities) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - this.zone.cx, e.z - this.zone.cz) > this.zone.r) this.damage(e, z.dmg * (e.isPlayer ? 1 : 0.7), null, false, 'Zone', true);
      }
    }
  }

  // ---------------------------------------------------------- loot
  rollLoot(tier: number, x: number, z: number): LootItem {
    const r = this.rng();
    const T = Math.min(3, tier);
    let type = 'ammo:9mm', amount = 30;
    const pw = 0.26 + 0.04 * T, pa = 0.36, pb = 0.14, pm = 0.05 + 0.02 * T;
    if (r < pw) {
      const wts = [[4, 2, 1, 1, 0], [2, 3, 2, 2, 0.3], [1, 3, 3, 3, 1], [0, 2, 3, 4, 2.5]][T];
      const ids = ['vahiny', 'tsiky', 'fosa12', 'zebu7', 'vorona'];
      let s = wts.reduce((a, b) => a + b, 0) * this.rng(), k = 0;
      for (; k < wts.length; k++) { s -= wts[k]; if (s <= 0) break; }
      type = 'w:' + ids[Math.min(k, 4)]; amount = 1;
    } else if (r < pw + pa) {
      const q = this.rng();
      if (q < 0.4) { type = 'ammo:9mm'; amount = 24 + Math.floor(this.rng() * 30); }
      else if (q < 0.75) { type = 'ammo:556'; amount = 25 + Math.floor(this.rng() * 30); }
      else if (q < 0.9) { type = 'ammo:shell'; amount = 6 + Math.floor(this.rng() * 6); }
      else { type = 'ammo:762'; amount = 5 + Math.floor(this.rng() * 8); }
    } else if (r < pw + pa + pb) { type = 'bandage'; amount = 1 + Math.floor(this.rng() * 2); }
    else if (r < pw + pa + pb + pm) { type = 'medkit'; amount = 1; }
    else { type = this.rng() < 0.25 + T * 0.1 ? 'vest2' : 'vest'; amount = 1; }
    const tt = type.startsWith('w:') ? WBY[type.slice(2)].tier : type === 'vest2' ? 3 : type === 'medkit' ? 2 : type === 'vest' ? 1 : 0;
    return { id: this.lootSeq++, x, y: 0, z, type, amount, taken: false, tier: tt };
  }
  addLoot(it: LootItem) {
    it.y = this.world.groundAt(it.x, it.z, 100);
    this.loot.push(it);
    const k = Math.floor(it.x / 40) * 1000 + Math.floor(it.z / 40);
    let a = this.lootGrid.get(k);
    if (!a) { a = []; this.lootGrid.set(k, a); }
    a.push(it);
    return it;
  }
  spawnLoot() {
    for (const l of this.world.loot) {
      if (this.rng() < 0.12) continue;
      this.addLoot(this.rollLoot(l.tier, l.x, l.z));
      if (this.rng() < 0.4) this.addLoot(this.rollLoot(l.tier, l.x + (this.rng() - 0.5) * 3, l.z + (this.rng() - 0.5) * 3));
    }
  }
  dropLoot(x: number, z: number, type: string, amount: number) {
    const it: LootItem = { id: this.lootSeq++, x: x + (Math.random() - 0.5) * 1.5, y: 0, z: z + (Math.random() - 0.5) * 1.5, type, amount, taken: false, tier: type.startsWith('w:') ? WBY[type.slice(2)].tier : 1 };
    this.addLoot(it);
  }
  nearestLoot(x: number, z: number, r: number) {
    let best: LootItem | null = null, bd = r * r;
    const cx = Math.floor(x / 40), cz = Math.floor(z / 40), n = Math.ceil(r / 40);
    for (let i = cx - n; i <= cx + n; i++) for (let j = cz - n; j <= cz + n; j++) {
      const a = this.lootGrid.get(i * 1000 + j);
      if (!a) continue;
      for (const it of a) {
        if (it.taken) continue;
        const d = (it.x - x) ** 2 + (it.z - z) ** 2;
        if (d < bd) { bd = d; best = it; }
      }
    }
    return best;
  }
  takeLoot(id: number, e: Entity) {
    const it = this.loot.find((l) => l.id === id);
    if (!it || it.taken) return;
    const lo = e.loadout;
    const [kind, sub] = it.type.split(':');
    if (kind === 'w') {
      const d = WBY[sub];
      const cur = lo.slots[d.slot];
      if (!cur || WBY[cur].tier < d.tier) { if (cur && !e.isPlayer) { /* bot drops old */ } lo.addWeapon(sub); it.taken = true; }
      else if (!e.isPlayer) it.taken = true;
    } else if (kind === 'ammo') { lo.reserve[sub] = (lo.reserve[sub] || 0) + it.amount; it.taken = true; }
    else if (kind === 'bandage') { lo.bandage += it.amount; it.taken = true; }
    else if (kind === 'medkit') { lo.medkit += it.amount; it.taken = true; }
    else if (kind === 'vest' || kind === 'vest2') {
      const val = kind === 'vest' ? 50 : 100;
      if (e.armor < val) { e.armor = val; it.taken = true; }
    }
    if (it.taken && e.isPlayer) { audio.pickup(); }
  }

  updateLootVisuals(dt: number) {
    this.lootTimer -= dt;
    const px = this.player.x, pz = this.player.z;
    const pools = this.lootPools;
    if (this.lootTimer <= 0) {
      this.lootTimer = 0.3;
      const need: LootItem[] = [];
      const R = 70;
      const cx = Math.floor(px / 40), cz = Math.floor(pz / 40);
      for (let i = cx - 2; i <= cx + 2; i++) for (let j = cz - 2; j <= cz + 2; j++) {
        const a = this.lootGrid.get(i * 1000 + j);
        if (a) for (const it of a) if (!it.taken && (it.x - px) ** 2 + (it.z - pz) ** 2 < R * R) need.push(it);
      }
      need.sort((a, b) => ((a.x - px) ** 2 + (a.z - pz) ** 2) - ((b.x - px) ** 2 + (b.z - pz) ** 2));
      const wantIds = new Set<number>();
      const per: Record<string, number> = {};
      for (const it of need) {
        const key = this.lootKey(it);
        per[key] = (per[key] || 0) + 1;
        if (per[key] > 12) continue;
        wantIds.add(it.id);
      }
      for (const key in pools) {
        for (const [id, g] of pools[key].used) {
          const it = this.loot.find((l) => l.id === id);
          if (!wantIds.has(id) || !it || it.taken) { g.visible = false; pools[key].free.push(g); pools[key].used.delete(id); }
        }
      }
      for (const it of need) {
        if (!wantIds.has(it.id)) continue;
        const key = this.lootKey(it);
        const pool = (pools[key] ||= { free: [], used: new Map() });
        if (pool.used.has(it.id)) continue;
        let g = pool.free.pop();
        if (!g) { g = this.makeLootMesh(it); this.scene.add(g); }
        g.visible = true;
        g.userData.base = it.y;
        g.position.set(it.x, it.y, it.z);
        const col = ['#d8d8d8', '#5fe36a', '#4aa3ff', '#ffab2e'][it.tier] || '#fff';
        (g.userData.beam.material as THREE.MeshBasicMaterial).color.set(col);
        (g.userData.ring.material as THREE.MeshBasicMaterial).color.set(col);
        pool.used.set(it.id, g);
      }
    }
    const t = this.time;
    for (const key in pools) for (const [, g] of pools[key].used) {
      g.userData.obj.position.y = 0.85 + Math.sin(t * 2 + g.position.x) * 0.08;
      g.userData.obj.rotation.y = t * 1.4;
    }
  }
  lootKey(it: LootItem) { return it.type.startsWith('ammo') ? 'ammo' : it.type; }
  makeLootMesh(it: LootItem) {
    const g = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 3.2, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    beam.position.y = 1.6;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.y = 0.05;
    const obj = new THREE.Group();
    const [kind, sub] = it.type.split(':');
    const M = (c: number, m = 0.2, r = 0.6) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
    if (kind === 'w') { const w = makeWeaponModel(sub); w.scale.setScalar(1.15); w.position.z = -0.1 * (WBY[sub].len); obj.add(w); w.rotation.y = 0; w.position.set(0, 0, WBY[sub].len * 0.4); }
    else if (kind === 'ammo') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.28), M(0x4a5a35)); const s = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.1), M(0xffb02e)); s.position.y = 0.05; s.position.z = 0.1; obj.add(b, s); }
    else if (kind === 'bandage') { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 12), M(0xf4f0e8)); const s = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.04, 12), M(0xd8302a)); obj.add(b, s); }
    else if (kind === 'medkit') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.2), M(0xf4f4f0)); const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.22), M(0xd8302a)); const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.22), M(0xd8302a)); obj.add(b, c1, c2); }
    else { const b = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.5, 0.2), M(kind === 'vest2' ? 0x2a3a5a : 0x3a5a3a, 0.1, 0.8)); const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.22), M(0xffb02e)); s.position.y = 0.1; obj.add(b, s); }
    g.add(beam, ring, obj);
    g.userData = { beam, ring, obj };
    return g;
  }

  // ---------------------------------------------------------- combat
  spheres(e: Entity): number[][] {
    const k = 1 - 0.35 * (e.crouch || 0);
    return [
      [e.x, e.y + 1.6 * k, e.z, 0.16, 1],
      [e.x, e.y + 1.25 * k, e.z, 0.27, 0],
      [e.x, e.y + 0.9 * k, e.z, 0.26, 0],
      [e.x, e.y + 0.55 * k, e.z, 0.22, 0],
      [e.x, e.y + 0.22 * k, e.z, 0.2, 0],
    ];
  }
  raySphere(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, s: number[]) {
    const lx = ox - s[0], ly = oy - s[1], lz = oz - s[2];
    const b = lx * dx + ly * dy + lz * dz, c = lx * lx + ly * ly + lz * lz - s[3] * s[3];
    const disc = b * b - c;
    if (disc < 0) return -1;
    const sq = Math.sqrt(disc);
    const t = -b - sq;
    return t > 0 ? t : -b + sq > 0 ? 0.01 : -1;
  }

  /** Cast a bullet. Returns info for player feedback. */
  shoot(shooter: Entity, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, w: WeaponDef, mul = 1, tracerFrom?: THREE.Vector3, quiet = false) {
    const wh = this.world.raycast(ox, oy, oz, dx, dy, dz, w.range);
    let maxT = wh ? wh.dist : w.range;
    let hitE: Entity | null = null, hitHead = false, hitTarget: Target | null = null, tBullseye = false;
    for (const e of this.entities) {
      if (e === shooter || !e.alive) continue;
      const cx = e.x - ox, cy = e.y + 1 - oy, cz = e.z - oz;
      const proj = cx * dx + cy * dy + cz * dz;
      if (proj < -1 || proj > maxT + 1) continue;
      if (cx * cx + cy * cy + cz * cz - proj * proj > 2.0) continue;
      for (const s of this.spheres(e)) {
        const t = this.raySphere(ox, oy, oz, dx, dy, dz, s);
        if (t >= 0 && t < maxT) { maxT = t; hitE = e; hitHead = s[4] === 1; }
      }
    }
    if (shooter.isPlayer) {
      for (const tg of this.targets) {
        if (!tg.up || tg.anim < 0.9) continue;
        const cy = tg.y + 1.3;
        const t = this.raySphere(ox, oy, oz, dx, dy, dz, [tg.x, cy, tg.z, 0.5, 0]);
        if (t >= 0 && t < maxT) {
          // board faces +z: require the ray to pass its plane
          maxT = t; hitE = null; hitTarget = tg;
          const hx = ox + dx * t - tg.x, hy = oy + dy * t - cy;
          tBullseye = Math.hypot(hx, hy) < 0.14;
        }
      }
    }
    const ex = ox + dx * maxT, ey = oy + dy * maxT, ez = oz + dz * maxT;
    let killed = false;
    if (hitE) {
      let dmg = w.dmg * mul * (1 - (w.pellets > 1 ? 0.75 : 0.35) * clamp(maxT / w.range, 0, 1));
      if (hitHead) dmg *= 2.0;
      killed = this.damage(hitE, dmg, shooter, hitHead, w.name);
      this.puff(ex, ey, ez, 0xb01818, 4, 0.5);
    } else if (hitTarget) {
      this.puff(ex, ey, ez, 0xffffff, 3, 0.3);
    } else if (wh) {
      const col = wh.kind === 'terrain' ? 0x8a6a42 : wh.kind === 'box' ? 0xcfcac0 : 0x6b4a2f;
      this.puff(ex, ey, ez, col, 4, 0.6, wh.nx, wh.ny, wh.nz);
      if (wh.kind === 'box') this.puff(ex, ey, ez, 0xffc060, 2, 0.15, wh.nx, wh.ny, wh.nz);
    }
    // tracer
    const from = tracerFrom || this.tmpV.set(ox, oy, oz);
    if (!quiet || shooter.isPlayer) this.tracer(from.x, from.y, from.z, ex, ey, ez);
    return { hitE, hitHead, killed, hitTarget, bull: tBullseye, dist: maxT };
  }

  tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    if (len < 2) return;
    const tr = this.tracers.find((t) => t.life <= 0);
    if (!tr) return;
    tr.life = 0.07;
    tr.m.visible = true;
    tr.m.position.set(ax, ay, az);
    tr.m.lookAt(bx, by, bz);
    tr.m.scale.set(1, 1, len);
  }
  puff(x: number, y: number, z: number, color: number, n: number, size: number, nx = 0, ny = 1, nz = 0) {
    if (Math.hypot(x - this.player.x, z - this.player.z) > 140) return;
    for (let i = 0; i < n; i++) {
      const p = this.puffs.find((q) => q.life <= 0);
      if (!p) return;
      p.life = p.max = 0.35 + Math.random() * 0.35;
      p.size = size * (0.5 + Math.random() * 0.8);
      p.s.position.set(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05);
      p.vx = nx * 1.5 + (Math.random() - 0.5) * 1.6; p.vy = ny * 1.5 + Math.random() * 1.2; p.vz = nz * 1.5 + (Math.random() - 0.5) * 1.6;
      (p.s.material as THREE.SpriteMaterial).color.setHex(color);
      p.s.visible = true;
    }
  }

  damage(e: Entity, dmg: number, by: Entity | null, head: boolean, wname: string, bypass = false) {
    if (!e.alive) return false;
    const isP = e.isPlayer;
    if (isP && this.state !== 'playing') return false;
    if (!bypass && e.armor > 0) {
      const ab = Math.min(e.armor, dmg * 0.6);
      e.armor -= ab; dmg -= ab;
    }
    e.hp -= dmg;
    if (by && by.isPlayer) {
      this.stats.hits++; this.stats.dmg += dmg; if (head) this.stats.head++;
      this.hud.hitT = performance.now(); this.hud.hitHead = head;
      audio.hit(head);
    }
    if (isP) {
      this.hud.hurtT = performance.now();
      this.shake = Math.min(1, this.shake + dmg / 40);
      audio.hurt();
      if (by) {
        const a = Math.atan2(by.x - e.x, by.z - e.z) - (this.player.yaw + Math.PI);
        this.hud.hurtAngles.push({ a, t: performance.now() });
        if (this.hud.hurtAngles.length > 6) this.hud.hurtAngles.shift();
      }
      if (this.player.healT > 0) { this.player.healT = 0; this.hud.healProg = 0; }
    }
    if (e.hp <= 0) { e.hp = 0; this.kill(e, by, wname, head); return true; }
    return false;
  }

  kill(e: Entity, by: Entity | null, wname: string, head: boolean) {
    e.alive = false;
    const n = by ? by.name : 'Zone';
    this.feed(`${n}  ▸  ${e.name}  [${wname}${head ? ' ★' : ''}]`, !!(by && by.isPlayer) || e.isPlayer);
    if (by) by.kills++;
    if (by && by.isPlayer) {
      this.hud.killT = performance.now();
      audio.kill();
      if (this.mode === 'survival') this.survival.score += 100 + (head ? 50 : 0);
    }
    if (!e.isPlayer) {
      const b = e as Bot;
      const lo = b.loadout;
      for (const s of [1, 2, 3]) { const id = lo.slots[s]; if (id && (s > 1 || this.mode === 'br')) this.dropLoot(b.x, b.z, 'w:' + id, 1); }
      for (const k of ['9mm', '556', '762', 'shell']) if (lo.reserve[k] > 5 && this.mode !== 'training') this.dropLoot(b.x, b.z, 'ammo:' + k, Math.min(40, lo.reserve[k]));
      if (lo.bandage) this.dropLoot(b.x, b.z, 'bandage', lo.bandage);
      if (lo.medkit) this.dropLoot(b.x, b.z, 'medkit', lo.medkit);
      if (this.mode === 'survival' && Math.random() < 0.3) this.dropLoot(b.x, b.z, Math.random() < 0.5 ? 'ammo:9mm' : 'bandage', 30);
      if (this.mode === 'training' && b.passive) this.dummyRespawn.push(this.time + 4);
    } else {
      this.overTimer = 2.2;
      this.player.vy = 0;
    }
    this.updateAlive();
  }

  updateAlive() {
    const n = this.entities.filter((e) => e.alive).length;
    this.hud.alive = this.mode === 'survival' ? this.bots.filter((b) => b.alive).length : this.mode === 'br' ? n : 0;
    this.hud.total = this.entities.length;
    if (this.mode === 'br' && this.player.alive && n === 1 && this.state === 'playing' && !this.hud.over) this.overTimer = 1.5, this.hud.over = { pending: 'win' };
  }

  botFire(b: Bot, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, w: WeaponDef) {
    const d = Math.hypot(b.x - this.player.x, b.z - this.player.z);
    if (w.kind === 'melee') {
      this.shoot(b, ox, oy, oz, dx, dy, dz, { ...w, range: 2.4 }, 0.6, undefined, true);
      return;
    }
    const mul = this.mode === 'survival' ? 0.55 : 0.6;
    const first = w.pellets > 1 ? Math.random() < 0.3 : true;
    this.shoot(b, ox, oy, oz, dx, dy, dz, w, mul, undefined, d > 130);
    if (first && d < 320) {
      const toP = Math.atan2(b.x - this.player.x, b.z - this.player.z);
      const pan = Math.sin(toP - (this.player.yaw + Math.PI)) * 0.9;
      audio.shot(w.kind as any, 0.8, -pan, d);
    }
  }

  // ---------------------------------------------------------- player
  currentWeapon(): WeaponDef { return this.player.loadout.weapon; }

  selectSlot(s: number) {
    const p = this.player, lo: Loadout = p.loadout;
    if (s < 0 || s > 3 || !lo.slots[s] || lo.cur === s) return;
    lo.cur = s; p.switchT = 0.45; p.reloading = false; p.reloadT = 0; p.healT = 0;
    audio.click(0.2, 1200);
  }
  cycleWeapon(dir: number) {
    const lo: Loadout = this.player.loadout;
    for (let i = 1; i <= 4; i++) {
      const s = (lo.cur + dir * i + 8) % 4;
      if (lo.slots[s]) { this.selectSlot(s); return; }
    }
  }
  startReload() {
    const p = this.player, lo: Loadout = p.loadout, w = lo.weapon;
    if (p.reloading || w.kind === 'melee' || (lo.mags[w.id] ?? 0) >= w.mag || p.switchT > 0) return;
    if (!p.infinite && lo.ammoFor(w) <= 0) { this.say(this.t('noAmmo'), 1200); audio.click(0.2, 700); return; }
    p.reloading = true; p.reloadT = w.reload;
    audio.reload(w.reload);
  }
  finishReload() {
    const p = this.player, lo: Loadout = p.loadout, w = lo.weapon;
    const need = w.mag - (lo.mags[w.id] || 0);
    const take = p.infinite ? need : Math.min(need, lo.reserve[w.ammo]);
    lo.mags[w.id] = (lo.mags[w.id] || 0) + take;
    if (!p.infinite) lo.reserve[w.ammo] -= take;
    p.reloading = false;
  }
  useItem(type: string) {
    const p = this.player, lo: Loadout = p.loadout;
    if (!p.alive || p.healT > 0) return;
    if (type === 'auto') type = (p.hp < 60 && lo.medkit > 0) ? 'medkit' : lo.bandage > 0 && p.hp < 90 ? 'bandage' : lo.medkit > 0 && p.hp < 100 ? 'medkit' : '';
    if (type === 'bandage' && lo.bandage > 0 && p.hp < 90) { lo.bandage--; p.healT = p.healDur = 1.6; p.healType = 'bandage'; }
    else if (type === 'medkit' && lo.medkit > 0 && p.hp < 100) { lo.medkit--; p.healT = p.healDur = 3.6; p.healType = 'medkit'; }
    else return;
    p.reloading = false; p.reloadT = 0;
    audio.click(0.2, 600);
  }

  pickNearest() {
    const p = this.player;
    const it = this.nearestLoot(p.x, p.z, 2.6);
    if (!it) return;
    const [kind, sub] = it.type.split(':');
    if (kind === 'w') {
      const d = WBY[sub], lo: Loadout = p.loadout;
      const cur = lo.slots[d.slot];
      if (cur === sub) { lo.reserve[d.ammo] += d.mag; it.taken = true; audio.pickup(); return; }
      if (cur) {
        lo.reserve[WBY[cur].ammo] += lo.mags[cur] || 0; lo.mags[cur] = 0;
        this.dropLoot(p.x, p.z, 'w:' + cur, 1);
        this.say('Swapped: ' + d.name, 1800);
      }
      lo.addWeapon(sub); lo.mags[sub] = d.mag;
      it.taken = true; audio.pickup();
      if (lo.cur !== d.slot) this.selectSlot(d.slot);
    } else this.takeLoot(it.id, p);
  }

  fireWeapon() {
    const p = this.player, lo: Loadout = p.loadout, w = lo.weapon;
    p.fireCd = 60 / w.rpm;
    p.lastShot = this.time;
    if (w.kind === 'melee') {
      p.swing = 0.3;
      audio.shot('knife', 0.6);
      const f = this.fwd;
      this.camera.getWorldDirection(f);
      this.shoot(p, this.camera.position.x, this.camera.position.y, this.camera.position.z, f.x, f.y, f.z, w);
      return;
    }
    lo.mags[w.id]--;
    this.stats.shots++;
    if (this.mode === 'target') this.targetMode.shots++;
    const adsK = this.ads;
    const moving = clamp(p.speedNow / 8, 0, 1);
    let spread = lerp(w.hip, w.ads, adsK) * (1 + moving * 0.7 + (p.onGround ? 0 : 1.2)) * (1 - p.crouch * 0.25) + p.spreadAcc;
    spread = Math.max(spread, 0);
    const sr = spread * Math.PI / 180;
    const cam = this.camera;
    cam.getWorldDirection(this.fwd);
    this.right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = this.tmpV.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const origin = cam.position;
    const fx = this.fwd.x, fy = this.fwd.y, fz = this.fwd.z;
    const rx = this.right.x, ry = this.right.y, rz = this.right.z, ux = up.x, uy = up.y, uz = up.z;
    const start = this.tmpStart.set(origin.x + fx * 0.8 + rx * 0.14 * (1 - adsK) - ux * 0.1 * (1 - adsK), origin.y + fy * 0.8 + ry * 0.14 * (1 - adsK) - uy * 0.1 * (1 - adsK), origin.z + fz * 0.8 + rz * 0.14 * (1 - adsK) - uz * 0.1 * (1 - adsK));
    let anyHit: any = null;
    for (let i = 0; i < w.pellets; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * sr;
      const sxv = Math.cos(a) * rr, syv = Math.sin(a) * rr;
      let dx = fx + rx * sxv + ux * syv, dy = fy + ry * sxv + uy * syv, dz = fz + rz * sxv + uz * syv;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const r = this.shoot(p, origin.x, origin.y, origin.z, dx, dy, dz, w, 1, start);
      if (r.hitTarget) anyHit = r;
    }
    if (anyHit) this.targetHit(anyHit);
    // recoil
    const rec = w.recoil * (1 - adsK * 0.35) * (1 - p.crouch * 0.15);
    p.recoilP += rec * 0.5; p.recoilY += (Math.random() - 0.5) * rec * 0.14;
    p.pitch += rec * 0.06 * Math.PI / 180 * 10;
    p.spreadAcc = Math.min(w.hip * 0.8, p.spreadAcc + w.recoil * 0.18);
    this.kick = Math.min(1.4, this.kick + 0.5 + w.recoil * 0.12);
    this.shake = Math.min(1, this.shake + 0.04 * w.recoil);
    this.flash.visible = true; (this.flash as any).t = 0.05;
    this.flash.scale.setScalar((0.22 + Math.random() * 0.12) * (w.kind === 'sniper' || w.kind === 'shotgun' ? 1.6 : 1));
    this.flashLight.intensity = 2.5;
    audio.shot(w.kind as any, 1);
    if (w.kind === 'shotgun') p.bolt = 1;
    if (w.kind === 'sniper') p.bolt = 1;
    if (lo.mags[w.id] <= 0 && !p.reloading) setTimeout(() => { if (this.state === 'playing') this.startReload(); }, 250);
  }

  targetHit(r: any) {
    const t: Target = r.hitTarget;
    t.set(false);
    audio.hit(r.bull);
    this.hud.hitT = performance.now(); this.hud.hitHead = r.bull;
    this.stats.hits++;
    if (this.mode === 'target') {
      const pts = Math.round((r.bull ? 100 : 50) * (1 + t.dist / 100));
      this.targetMode.score += pts; this.targetMode.hits++;
      this.say(`+${pts}${r.bull ? '  BULLSEYE!' : ''}`, 700);
      t.timer = 0;
      this.popTargets(1);
    } else {
      t.timer = 3;
    }
  }

  // ---------------------------------------------------------- main update
  frame(now: number) {
    const limit = this.settings.fps;
    const since = now - this.lastFrame;
    if (limit > 0 && since < 1000 / limit - 2) return;
    const dt = Math.min(0.1, since / 1000);
    this.lastFrame = now;
    this.frameCount++; this.fpsT += since;
    if (this.fpsT > 500) { this.hud.fps = Math.round(this.frameCount * 1000 / this.fpsT); this.frameCount = 0; this.fpsT = 0; }
    // FPS en moyenne exponentielle (constante de temps ~0,6 s)
    const s = Math.min(since / 1000, 0.1);
    this.emaDt += (s - this.emaDt) * Math.min(1, s / 0.6);
    this.adaptT += since;
    if (this.adaptT >= 1000) { this.adaptT = 0; this.adaptQuality(); }
    this.time += dt;
    if (this.state === 'intro' || this.state === 'menu' || this.state === 'boot') this.updateCinematic(dt);
    else if (this.state === 'playing') this.updatePlay(dt);
    else if (this.state === 'paused') { this.env.update(0, this.camera, this.camera.position, false); }
    else if (this.state === 'over') this.updateOver(dt);
    // Ombre en cache : re-rendue si le soleil/centre a bouge ou sur cadence.
    this.shadowFrame++;
    if (this.env && this.env.sun.castShadow && (this.env.shadowDirty || this.shadowFrame % this.shadowEvery === 0)) {
      this.renderer.shadowMap.needsUpdate = true;
      this.env.shadowDirty = false;
    }
    this.render();
  }

  updateCinematic(dt: number) {
    const cam = this.camera;
    if (cam.fov !== 62) { cam.fov = 62; cam.updateProjectionMatrix(); }
    if (this.state === 'intro') {
      this.introT += dt;
      this.hud.introT = this.introT;
      const T = 24;
      if (this.introT < T) {
        const u = clamp(this.introT / T, 0, 0.985);
        const p = this.path.getPoint(u), q = this.path.getPoint(Math.min(1, u + 0.03));
        cam.position.copy(p);
        const gh = Math.max(heightAt(p.x, p.z), 0) + 8;
        if (cam.position.y < gh) cam.position.y = gh;
        cam.lookAt(q.x, q.y - 12, q.z);
        cam.rotateZ(Math.sin(this.introT * 0.4) * 0.03);
      } else if (this.introT < T + 7) {
        this.orbit((this.introT - T) / 7, true);
      } else { this.state = 'menu'; this.hud.state = 'menu'; this.menuT = 0; }
    } else {
      this.menuT += dt;
      this.orbit(1, false);
    }
    this.showcaseAnim();
    this.env.update(dt, cam, cam.position, false);
    this.world.veg.update(dt, cam.position, this.eff);
    audio.birds(dt);
  }
  orbit(k: number, approach: boolean) {
    const cam = this.camera;
    const ang = (approach ? lerp(-0.9, -0.35, k) : -0.35 + Math.sin(this.menuT * 0.12) * 0.22);
    const rad = approach ? lerp(7, 3.3, k) : 3.3 + Math.sin(this.menuT * 0.09) * 0.25;
    const fx = Math.cos(this.showYaw - Math.PI / 2), fz = Math.sin(this.showYaw - Math.PI / 2); // facing dir (x,z) of the showcase
    const dirx = fx * Math.cos(ang) - fz * Math.sin(ang), dirz = fx * Math.sin(ang) + fz * Math.cos(ang);
    cam.position.set(this.showPos.x + dirx * rad, this.showPos.y + 1.6 + (approach ? lerp(1.5, 0, k) : 0), this.showPos.z + dirz * rad);
    // look slightly beside the character so he sits on the right of the screen
    const lx = -dirz, lz = dirx;
    cam.lookAt(this.showPos.x + lx * 1.1, this.showPos.y + 1.3, this.showPos.z + lz * 1.1);
  }
  showcaseAnim() {
    const m = this.showcase;
    const t = this.time;
    m.userData.body.position.y = Math.sin(t * 1.6) * 0.008;
    m.userData.l1.rotation.x = 0; m.userData.l2.rotation.x = 0;
    m.rotation.y = this.showYaw + Math.sin(t * 0.3) * 0.08;
    m.userData.gun.rotation.z = Math.sin(t * 1.6) * 0.01;
  }

  updateOver(dt: number) {
    const p = this.player;
    this.updateEffects(dt);
    for (const b of this.bots) b.update(dt, this);
    this.updateLootVisuals(dt);
    const cam = this.camera;
    cam.position.y = Math.max(heightAt(p.x, p.z) + 0.25, cam.position.y - dt * 2);
    cam.rotation.z = lerp(cam.rotation.z, p.alive ? 0 : 0.7, dt * 3);
    this.env.update(dt, cam, cam.position, this.settings.dayCycle && this.mode !== 'training' && this.mode !== 'target');
  }

  updatePlay(dt: number) {
    const p = this.player;
    const lo: Loadout = p.loadout;
    this.matchTime += dt;
    const Q = this.Q;
    const frozen = this.freeze > 0;
    if (frozen) { this.freeze -= dt; this.hud.countdown = Math.ceil(this.freeze); if (this.freeze <= 0) { this.hud.countdown = 0; this.say(this.t('go'), 1500); audio.go(); } }

    // ---- look
    const sens = 0.0022 * this.settings.sens * (input.touch ? 1.35 : 1) * lerp(1, 1 / Math.max(1, this.currentWeapon().zoom), this.ads * 0.85);
    if (p.alive) {
      p.yaw -= input.lookDX * sens;
      p.pitch -= input.lookDY * sens;
      this.swayX = lerp(this.swayX, clamp(input.lookDX * 0.0008, -0.04, 0.04), 0.2);
      this.swayY = lerp(this.swayY, clamp(input.lookDY * 0.0008, -0.04, 0.04), 0.2);
    }
    input.lookDX = input.lookDY = 0;
    p.pitch = clamp(p.pitch, -1.5, 1.5);
    // recoil recovery
    const rv = Math.min(1, dt * 7);
    const rp = p.recoilP * rv, ry = p.recoilY * rv;
    p.pitch += rp * Math.PI / 180 * 0.0 + 0; // applied smoothly below
    p.recoilP -= rp; p.recoilY -= ry;
    p.pitch += rp * 0.0175; p.yaw -= ry * 0.0175;
    p.spreadAcc = Math.max(0, p.spreadAcc - dt * 5);

    // ---- toggles
    if (input.toggleMap) { input.toggleMap = false; this.onToggle?.('map'); }
    if (input.toggleInv) { input.toggleInv = false; this.onToggle?.('inv'); }

    if (p.alive && !frozen) {
      // weapon switching
      if (input.slot >= 0) { this.selectSlot(input.slot); input.slot = -1; }
      if (input.nextWeapon) { input.nextWeapon = false; this.cycleWeapon(1); }
      if (input.prevWeapon) { input.prevWeapon = false; this.cycleWeapon(-1); }
      if (input.reload) { input.reload = false; this.startReload(); }
      if (input.heal) { input.heal = false; this.useItem('auto'); }
      if (input.pick) { input.pick = false; this.pickNearest(); }
      // movement
      const k = input.keys;
      let mx = input.moveX, my = input.moveY;
      if (k.has('KeyW') || k.has('ArrowUp')) my += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) my -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
      const ml = Math.hypot(mx, my);
      if (ml > 1) { mx /= ml; my /= ml; }
      const crouchWant = input.crouch || k.has('KeyC') || k.has('ControlLeft');
      p.crouching = crouchWant;
      p.crouch = lerp(p.crouch, crouchWant ? 1 : 0, Math.min(1, dt * 10));
      p.h = crouchWant ? 1.15 : 1.75;
      const w = lo.weapon;
      const sprintWant = (input.sprint || k.has('ShiftLeft')) && my > 0.3 && !crouchWant && p.healT <= 0;
      p.sprinting = sprintWant && !input.aim;
      if (!(k.has('ShiftLeft')) && ml < 0.2) input.sprint = false;
      const wet = heightAt(p.x, p.z) < 0.3 && p.y < 0.6;
      let speed = crouchWant ? 2.6 : p.sprinting ? 8.2 : 5.2;
      speed *= w.speed * (this.ads > 0.5 ? 0.62 : 1) * (p.healT > 0 ? 0.7 : 1) * (wet ? 0.65 : 1) * (p.reloading ? 0.92 : 1);
      const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
      const wishX = (cy * mx - sy * my) * speed, wishZ = (-sy * mx - cy * my) * speed;
      const rate = p.onGround ? 14 : 2.5;
      const a = 1 - Math.exp(-rate * dt);
      p.vx = lerp(p.vx, wishX, a); p.vz = lerp(p.vz, wishZ, a);
      if (input.jump) { input.jump = false; if (p.onGround && !crouchWant) { p.vy = 7.4; p.onGround = false; } }
      moveBody(this.world, p, p.vx, p.vz, dt);
      p.speedNow = Math.hypot(p.vx, p.vz);
      // footsteps
      if (p.onGround && p.speedNow > 1) {
        this.stepAcc += p.speedNow * dt; this.bobT += p.speedNow * dt * 1.5;
        const stride = p.sprinting ? 2.4 : 1.8;
        if (this.stepAcc > stride) { this.stepAcc = 0; audio.step(crouchWant ? 0.05 : p.sprinting ? 0.2 : 0.12, wet ? 2 : 1); }
      }
      // ads
      const wantAds = (input.aim || (!input.touch && false)) && !p.reloading && !p.sprinting && w.kind !== 'melee' && p.switchT <= 0;
      this.ads = lerp(this.ads, wantAds ? 1 : 0, Math.min(1, dt * 11));
      this.sprintT = lerp(this.sprintT, p.sprinting ? 1 : 0, Math.min(1, dt * 8));
      // firing
      p.fireCd -= dt; p.switchT -= dt;
      if (p.swing) p.swing = Math.max(0, p.swing - dt);
      if (p.reloading) { p.reloadT -= dt; if (p.reloadT <= 0) this.finishReload(); }
      if (p.healT > 0) {
        p.healT -= dt;
        if (p.healT <= 0) {
          const it = p.healType === 'bandage' ? { heal: 20, max: 90 } : { heal: 75, max: 100 };
          p.hp = Math.min(it.max, p.hp + it.heal); audio.heal();
        }
      }
      const firePress = input.fire && !this.fireHeld;
      this.fireHeld = input.fire;
      if (input.fire && p.fireCd <= 0 && p.switchT <= 0 && !p.reloading && p.healT <= 0 && !p.sprinting) {
        if (w.auto || firePress || w.kind === 'melee') {
          if (w.kind === 'melee' || (lo.mags[w.id] ?? 0) > 0) this.fireWeapon();
          else if (firePress) { audio.click(0.3, 900); this.startReload(); }
        }
      } else if (!input.fire) this.fireHeld = false;
      if (p.bolt > 0) p.bolt = Math.max(0, p.bolt - dt * (w.kind === 'sniper' ? 0.9 : 1.6));
      // pickups
      this.handlePickups(dt);
    } else if (!p.alive) {
      p.fireCd -= dt;
    }

    // ---- bots
    const pp = this.player;
    for (const b of this.bots) {
      b.mesh.visible = b.alive || b.deadT < 60;
      if (frozen && this.mode === 'br') continue;
      const d = Math.hypot(b.x - pp.x, b.z - pp.z);
      if (d > 220 && b.alive) {
        b.perceive -= dt; (b as any).acc = ((b as any).acc || 0) + dt;
        if ((b as any).acc < 0.2) continue;
        const adt = (b as any).acc; (b as any).acc = 0;
        b.update(adt, this); b.mesh.visible = d < Q.view + 50;
      } else b.update(dt, this);
    }
    if (this.mode === 'br' && !frozen) this.zoneUpdate(dt);
    this.modeUpdate(dt);
    this.updateEffects(dt);
    this.updateLootVisuals(dt);

    // ---- environment & camera
    const advance = this.settings.dayCycle && (this.mode === 'br' || this.mode === 'survival');
    this.env.update(dt, this.camera, this.player, advance);
    this.world.veg.update(dt, this.camera.position, this.eff);
    this.slowT -= dt;
    if (this.slowT <= 0) {
      this.slowT = 1;
      audio.setNight(this.env.night); audio.windLevel(clamp(p.y / 80, 0, 1));
      audio.tension = this.mode === 'br' ? clamp(1 - this.hud.alive / 30, 0, 1) : this.mode === 'survival' ? 0.5 : 0;
    }
    audio.birds(dt);
    this.updateCamera(dt);
    this.fillHud();

    // ---- end conditions
    if (this.overTimer > 0) {
      this.overTimer -= dt;
      if (this.overTimer <= 0) this.endMatch();
    }
    if (!p.alive && this.state === 'playing' && this.overTimer <= 0) this.endMatch();
  }

  handlePickups(_dt: number) {
    const p = this.player;
    const it = this.nearestLoot(p.x, p.z, 2.0);
    this.hud.prompt = ''; this.hud.promptId = -1;
    if (!it) return;
    const [kind, sub] = it.type.split(':');
    if (kind === 'w') {
      const d = WBY[sub], cur = p.loadout.slots[d.slot];
      if (!cur) { this.pickNearest(); return; }
      this.hud.prompt = `${d.name}`; this.hud.promptId = it.id;
    } else {
      this.takeLoot(it.id, p);
      if (it.taken) this.say(this.lootLabel(it), 1200);
    }
  }
  lootLabel(it: LootItem) {
    const [k, s] = it.type.split(':');
    if (k === 'ammo') return `+${it.amount} ${s}`;
    if (k === 'bandage') return `+${it.amount} Bandage`;
    if (k === 'medkit') return '+1 Medkit';
    if (k === 'vest') return 'Body armor +50';
    if (k === 'vest2') return 'Heavy armor 100';
    return it.type;
  }

  modeUpdate(dt: number) {
    const p = this.player;
    const H = this.hud;
    if (this.mode === 'training' || this.mode === 'target') {
      for (const t of this.targets) {
        t.update(dt);
        if (this.mode === 'training') {
          if (!t.up) { t.timer -= dt; if (t.timer <= 0) { t.up = true; } }
        } else if (t.up) {
          t.timer -= dt; if (t.timer <= 0) { t.set(false); this.popTargets(1); }
        }
      }
      for (let i = this.dummyRespawn.length - 1; i >= 0; i--) {
        if (this.time > this.dummyRespawn[i]) {
          this.dummyRespawn.splice(i, 1);
          const dead = this.bots.find((b) => !b.alive);
          if (dead) {
            this.scene.remove(dead.mesh);
            this.bots = this.bots.filter((b) => b !== dead); this.entities = this.entities.filter((e) => e !== dead);
            this.spawnDummy(Math.floor(Math.random() * 3));
          }
        }
      }
      if (this.mode === 'target' && this.freeze <= 0) {
        this.targetMode.time -= dt;
        H.timeLeft = Math.max(0, this.targetMode.time); H.score = this.targetMode.score;
        if (this.targetMode.time <= 0 && !H.over) this.endMatch();
      }
    } else if (this.mode === 'survival') {
      H.score = this.survival.score; H.wave = this.survival.wave;
      const alive = this.bots.filter((b) => b.alive).length;
      H.alive = alive;
      if (this.freeze <= 0) {
        if (alive === 0 && !this.survival.cleared) {
          this.survival.cleared = true; this.survival.next = 6;
          this.survival.score += this.survival.wave * 250;
          this.say(this.survival.wave > 0 ? this.t('waveClear') : '', 2500);
          const crate = [['ammo:9mm', 60], ['ammo:556', 60], ['bandage', 3], ['medkit', 1], ['ammo:shell', 12]] as [string, number][];
          for (const [ty, am] of crate) this.dropLoot(p.x + (Math.random() - 0.5) * 8, p.z + (Math.random() - 0.5) * 8, ty, am);
          if (this.survival.wave % 2 === 0) this.dropLoot(p.x + 3, p.z + 2, this.survival.wave >= 4 ? 'w:zebu7' : 'w:fosa12', 1);
        }
        if (this.survival.cleared) {
          this.survival.next -= dt;
          H.countdown = Math.max(0, Math.ceil(this.survival.next));
          if (this.survival.next <= 0) { this.spawnWave(); H.countdown = 0; }
        }
      }
    }
  }

  spawnWave() {
    const s = this.survival;
    s.wave++; s.cleared = false;
    const n = Math.min(24, 3 + s.wave * 2);
    const m = poi('m1');
    for (let i = 0; i < n; i++) {
      const b = new Bot(200 + s.wave * 30 + i, randomName(s.wave * 7 + i), i % 6, Math.min(0.95, 0.25 + s.wave * 0.06));
      for (let t = 0; t < 30; t++) {
        const a = this.rng() * 6.28, d = 60 + this.rng() * 40;
        b.x = m.x + Math.cos(a) * d; b.z = m.z + Math.sin(a) * d;
        if (heightAt(b.x, b.z) > 2 && !this.world.insideSolid(b.x, b.z)) break;
      }
      b.y = heightAt(b.x, b.z);
      const lo = b.loadout;
      lo.reserve = { '9mm': 999, '556': 999, '762': 40, shell: 99 };
      if (s.wave >= 2 && this.rng() < 0.5) { lo.addWeapon('tsiky'); }
      if (s.wave >= 3 && this.rng() < 0.5) { lo.addWeapon('zebu7'); }
      if (s.wave >= 4 && this.rng() < 0.2) lo.addWeapon('fosa12');
      if (s.wave >= 6 && this.rng() < 0.1) lo.addWeapon('vorona');
      b.hp = 100 + s.wave * 3;
      b.hostileToAll = false;
      this.scene.add(b.mesh); this.bots.push(b); this.entities.push(b);
    }
    // clean up dead bodies to keep scene small
    for (const b of this.bots.filter((x) => !x.alive && x.deadT > 4)) { this.scene.remove(b.mesh); }
    this.bots = this.bots.filter((x) => x.alive || x.deadT <= 4);
    this.entities = [this.player, ...this.bots];
    this.say(`${this.t('wave')} ${s.wave}`, 2500);
    this.updateAlive();
  }

  endMatch() {
    if (this.hud.over && !this.hud.over.pending) return;
    const p = this.player;
    const acc = this.stats.shots ? Math.round(this.stats.hits / this.stats.shots * 100) : 0;
    let result = 'defeat';
    if (this.mode === 'br') result = p.alive ? 'victory' : 'defeat';
    else if (this.mode === 'target') result = 'time';
    else if (this.mode === 'survival') result = 'defeat';
    const alive = this.entities.filter((e) => e.alive).length;
    this.hud.over = {
      result, mode: this.mode, kills: p.kills, placement: p.alive ? 1 : alive + 1, total: this.hud.total, time: Math.round(this.matchTime),
      dmg: Math.round(this.stats.dmg), acc, head: this.stats.head, score: this.mode === 'target' ? this.targetMode.score : this.survival.score, wave: this.survival.wave, hits: this.stats.hits,
    };
    this.state = 'over'; this.hud.state = 'over';
    if (document.pointerLockElement) document.exitPointerLock();
    input.fire = input.aim = false;
    if (result === 'victory') audio.win(); else if (result === 'defeat') audio.lose(); else audio.win();
  }

  updateEffects(dt: number) {
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      const k = p.life / p.max;
      p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
      p.vy -= 4 * dt;
      p.s.scale.setScalar(p.size * (1.4 - k * 0.6));
      (p.s.material as THREE.SpriteMaterial).opacity = k * 0.8;
    }
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) t.m.visible = false;
    }
    if ((this.flash as any).t > 0) { (this.flash as any).t -= dt; if ((this.flash as any).t <= 0) { this.flash.visible = false; this.flashLight.intensity = 0; } }
    this.kick = Math.max(0, this.kick - dt * 7);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  updateCamera(_dt: number) {
    const p = this.player, cam = this.camera, w = this.currentWeapon();
    const eye = lerp(1.65, 1.05, p.crouch);
    const bob = p.onGround ? Math.sin(this.bobT * 2.2) * 0.025 * clamp(p.speedNow / 5, 0, 1.4) * (1 - this.ads * 0.8) : 0;
    const sx = (Math.random() - 0.5) * this.shake * 0.05, sy = (Math.random() - 0.5) * this.shake * 0.05;
    cam.position.set(p.x + sx, p.y + eye + bob + sy, p.z);
    cam.rotation.set(p.pitch, p.yaw, 0);
    if (!p.alive) { cam.position.y = Math.max(heightAt(p.x, p.z) + 0.3, cam.position.y - 0.9); cam.rotation.z = 0.6; }
    // lean/roll when strafing
    cam.rotation.z = lerp(cam.rotation.z, -p.vx * 0 + (input.moveX * 0.012), 0.1);
    const baseFov = this.settings.fov + this.sprintT * 5;
    const fov = lerp(baseFov, baseFov / w.zoom, this.ads);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    // viewmodel
    const vm = this.vmModels[w.id];
    if (this.vmRoot.children[0] !== vm.group) { this.vmRoot.clear(); this.vmRoot.add(vm.group); vm.model.add(this.flash); }
    const m = vm.model.userData.muzzle as THREE.Vector3 | undefined;
    if (m) { this.flash.position.copy(m); this.flashLight.position.set(0.1, 0, -0.5); }
    const scoped = w.kind === 'sniper' && this.ads > 0.85;
    this.vmRoot.visible = p.alive && !scoped;
    const g = vm.group;
    const ads = this.ads, sp = this.sprintT;
    const swT = clamp(p.switchT / 0.45, 0, 1), swE = Math.sin(swT * Math.PI * 0.5);
    let px = lerp(0.17, 0, ads), py = lerp(-0.18, -w.sightY, ads), pz = lerp(-0.34, -0.28, ads);
    let rx = 0, ry = 0, rz = 0;
    const t = this.time;
    const moving = clamp(p.speedNow / 5.5, 0, 1.5) * (p.onGround ? 1 : 0.2);
    px += Math.sin(this.bobT * 2.2) * 0.008 * moving * (1 - ads * 0.8) + this.swayX * 0.5;
    py += Math.abs(Math.cos(this.bobT * 2.2)) * 0.008 * moving * (1 - ads * 0.8) + Math.sin(t * 1.4) * 0.0015 - this.swayY * 0.5;
    px -= sp * 0.06; py -= sp * 0.06; ry += sp * 0.7; rx -= sp * 0.25;
    pz += this.kick * 0.06; rx += this.kick * 0.05 * (1 - ads * 0.5);
    py -= swE * 0.35; rx -= swE * 0.7;
    if (p.reloading) {
      const k = 1 - p.reloadT / w.reload, s = Math.sin(clamp(k, 0, 1) * Math.PI);
      rx -= s * 0.5; rz += s * 0.55; py -= s * 0.07; px -= s * 0.04;
      const mag = vm.model.userData.mag as THREE.Object3D | undefined;
      if (mag) { const mk = clamp((k - 0.25) / 0.5, 0, 1); mag.position.y = (mag.userData.y0 ??= mag.position.y) - Math.sin(mk * Math.PI) * 0.25; }
    } else {
      const mag = vm.model.userData.mag as THREE.Object3D | undefined;
      if (mag && mag.userData.y0 !== undefined) mag.position.y = mag.userData.y0;
    }
    if (p.healT > 0) { py -= 0.12; rx -= 0.5; }
    if (p.swing) { const s = 1 - p.swing / 0.3; py += Math.sin(s * Math.PI) * 0.05; rx += -Math.sin(s * Math.PI) * 1.1; rz += Math.sin(s * Math.PI) * 0.9; pz -= Math.sin(s * Math.PI) * 0.14; }
    const pump = vm.model.userData.pump as THREE.Object3D | undefined;
    if (pump) { pump.position.z = (pump.userData.z0 ??= pump.position.z) + Math.sin(clamp(p.bolt, 0, 1) * Math.PI) * 0.12; }
    const bolt = vm.model.userData.bolt as THREE.Object3D | undefined;
    if (bolt) { bolt.position.z = (bolt.userData.z0 ??= bolt.position.z) + Math.sin(clamp(p.bolt, 0, 1) * Math.PI) * 0.09; }
    const slide = vm.model.userData.slide as THREE.Object3D | undefined;
    if (slide) { slide.position.z = (slide.userData.z0 ??= slide.position.z) + this.kick * 0.03; }
    g.position.set(px, py, pz);
    g.rotation.set(rx, ry, rz);
    this.vmCam.fov = 58;
    this.vmCam.updateProjectionMatrix();
  }

  fillHud() {
    const H = this.hud, p = this.player, lo: Loadout = p.loadout, w = lo.weapon;
    H.hp = Math.ceil(p.hp); H.armor = Math.ceil(p.armor);
    H.weapon = w.name; H.weaponId = w.id;
    H.mag = w.kind === 'melee' ? 0 : lo.mags[w.id] ?? 0; H.reserve = w.kind === 'melee' ? 0 : lo.reserve[w.ammo] ?? 0;
    H.infinite = !!p.infinite;
    H.slots = lo.slots.map((id, i) => ({ id, name: id ? WBY[id].name : '', color: id ? WBY[id].color : '#555', active: i === lo.cur, mag: id ? lo.mags[id] ?? 0 : 0, res: id && WBY[id].ammo ? lo.reserve[WBY[id].ammo] : 0 }));
    H.kills = p.kills; H.bandage = lo.bandage; H.medkit = lo.medkit; H.ammo = { ...lo.reserve };
    const cam = this.camera;
    cam.getWorldDirection(this.fwd);
    H.yaw = Math.atan2(this.fwd.x, -this.fwd.z);
    H.healProg = p.healT > 0 ? 1 - p.healT / p.healDur : 0; H.healLabel = p.healType;
    H.reloadProg = p.reloading ? 1 - p.reloadT / w.reload : 0;
    H.scope = w.kind === 'sniper' && this.ads > 0.85;
    H.ads = this.ads;
    H.crouch = p.crouching; H.sprint = p.sprinting;
    const moving = clamp(p.speedNow / 8, 0, 1);
    H.spread = (lerp(w.hip, w.ads, this.ads) * (1 + moving * 0.7 + (p.onGround ? 0 : 1.2)) + p.spreadAcc);
    H.hour = this.env.tod;
    if (this.zone.active) {
      const z = this.zoneState;
      H.zoneText = z.done ? 'zoneFinal' : z.shrinking ? 'zoneShrink' : 'zoneWait'; H.zoneTime = Math.max(0, z.t);
      H.outside = Math.hypot(p.x - this.zone.cx, p.z - this.zone.cz) > this.zone.r;
    } else { H.zoneText = ''; H.outside = false; }
    if (performance.now() > H.msgT) H.msg = '';
    H.state = this.state;
  }

  // ---------------------------------------------------------- map drawing (called by the UI)
  drawMinimap(ctx: CanvasRenderingContext2D, size: number) {
    const p = this.player;
    const R = 160; // metres visible radius
    const mc = this.world.mapCanvas;
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, 7); ctx.clip();
    ctx.fillStyle = '#0d2a3a'; ctx.fillRect(0, 0, size, size);
    ctx.translate(size / 2, size / 2);
    ctx.rotate(p.yaw);
    const s = size / (R * 2);
    ctx.scale(s, s);
    ctx.drawImage(mc, -(p.x + 600), -(p.z + 800), 1200, 1600);
    this.drawZone(ctx, p.x, p.z, 1);
    ctx.restore();
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.fillStyle = '#ff9a2a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  private drawZone(ctx: CanvasRenderingContext2D, px: number, pz: number, _w: number) {
    if (!this.zone.active) return;
    const z = this.zoneState;
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#38b6ff';
    ctx.beginPath(); ctx.arc(this.zone.cx - px, this.zone.cz - pz, this.zone.r, 0, 7); ctx.stroke();
    if (!z.done) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(z.tx - px, z.tz - pz, z.tr, 0, 7); ctx.stroke(); }
  }
  drawMap(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const mc = this.world.mapCanvas;
    ctx.fillStyle = '#0d2a3a'; ctx.fillRect(0, 0, w, h);
    const s = Math.min(w / 1200, h / 1600);
    const ox = (w - 1200 * s) / 2, oy = (h - 1600 * s) / 2;
    ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s);
    ctx.drawImage(mc, 0, 0, 1200, 1600);
    ctx.translate(600, 800);
    // zone
    if (this.zone.active) {
      ctx.lineWidth = 4 / s; ctx.strokeStyle = '#38b6ff';
      ctx.beginPath(); ctx.arc(this.zone.cx, this.zone.cz, this.zone.r, 0, 7); ctx.stroke();
      const z = this.zoneState;
      if (!z.done) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 / s; ctx.beginPath(); ctx.arc(z.tx, z.tz, z.tr, 0, 7); ctx.stroke(); }
    }
    ctx.font = `${Math.round(13 / s)}px Rajdhani, sans-serif`;
    ctx.textAlign = 'center';
    for (const q of POIS) {
      if (q.kind === 'rice') continue;
      ctx.fillStyle = q.kind === 'military' ? '#ff6b3d' : q.kind === 'city' ? '#ffd24a' : '#ffffff';
      ctx.beginPath(); ctx.arc(q.x, q.z, 5 / s, 0, 7); ctx.fill();
      ctx.lineWidth = 3 / s; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(q.name, q.x, q.z - 9 / s); ctx.fillText(q.name, q.x, q.z - 9 / s);
    }
    const p = this.player;
    ctx.translate(p.x, p.z); ctx.rotate(-p.yaw + Math.PI);
    ctx.fillStyle = '#ff9a2a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2 / s;
    const k = 12 / s;
    ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(k * 0.7, -k * 0.8); ctx.lineTo(0, -k * 0.4); ctx.lineTo(-k * 0.7, -k * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ---------------------------------------------------------- render
  render() {
    const r = this.renderer;
    r.toneMappingExposure = 0.5 + this.env.night * 0.2;
    r.clear();
    r.render(this.scene, this.camera);
    if (this.state === 'playing' || this.state === 'paused' || this.state === 'over') {
      if (this.vmRoot.visible) {
        r.clearDepth();
        r.render(this.vmScene, this.vmCam);
      }
    }
  }
}
