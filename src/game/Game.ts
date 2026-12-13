import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { World, TOWNS, STAGE } from "./world";
import { Sky } from "./sky";
import { Particles } from "./particles";
import { Sfx } from "./audio";
import { buildPlane, type PlaneModel } from "./plane";
import { Actor, Vehicle, type BotAI } from "./actors";
import { LootField, type LootItem } from "./loot";
import { randomLook, type CharLook } from "./humanoid";
import { WEAPONS, type WeaponId } from "./weapons";
import { VEHICLE_COLORS, type VehicleKind } from "./vehicles";
import { clamp, lerp, lerpAngle, angleDiff } from "./util";

export type Phase = "loading" | "menu" | "intro" | "plane" | "play" | "dead" | "won";
export type Quality = "low" | "med" | "high";

export interface GameEvent {
  type: "kill" | "toast" | "zone";
  text: string;
  color?: string;
  mine?: boolean;
}

export interface HudState {
  phase: Phase;
  loadP: number;
  loadLabel: string;
  health: number;
  armor: number;
  mag: number;
  reserve: number;
  weaponName: string;
  weaponId: WeaponId | null;
  weapons: (WeaponId | null)[];
  slot: number;
  alive: number;
  kills: number;
  medkits: number;
  zoneText: string;
  zoneDanger: boolean;
  outside: boolean;
  mode: "foot" | "car" | "plane" | "fall" | "chute";
  canEnter: boolean;
  nearVehicle: string;
  speedKmh: number;
  planeP: number;
  reloading: boolean;
  healing: number;
  scoped: boolean;
  crouch: boolean;
  rank: number;
  total: number;
  introT: number;
  introTotal: number;
  introTitle: string;
  introSub: string;
  introFade: number;
  hitTick: number;
  headTick: number;
  dmgTick: number;
  dmgAngle: number;
  killTick: number;
  place: string;
  altitude: number;
  fps: number;
  hero: number;
}

const GRAV = 22;
const HEROES: CharLook[] = [
  { skin: 0xb97a4b, hair: 0x0e0b0a, hairStyle: "short", shirt: 0x1c6a3c, pants: 0x3a4a3a, vest: 0x2a2e33, hat: "cap", hatColor: 0xb3261e, beard: false, female: false, glasses: false, longSleeve: false, gloves: true, backpack: true, height: 1.0 },
  { skin: 0x8d5524, hair: 0x0e0b0a, hairStyle: "ponytail", shirt: 0xd9d4c5, pants: 0x2c3e50, vest: 0x3d4a35, hat: "none", hatColor: 0, beard: false, female: true, glasses: true, longSleeve: true, gloves: false, backpack: true, height: 0.97 },
];
const NAMES = ["Rakoto", "Rabe", "Rasoa", "Faly", "Hery", "Tiana", "Mamy", "Njaka", "Lalaina", "Fanja", "Toky", "Nirina", "Voahangy", "Haja", "Tsiky", "Mialy", "Ando", "Soa", "Fidy", "Mino", "Tahiry", "Aina", "Koto", "Lova", "Rija", "Sitraka", "Vola", "Tojo", "Hasina", "Zo", "Miora", "Fenitra"];
const WEAPON_RANK: Record<WeaponId, number> = { pistol: 1, smg: 2, shotgun: 3, ar: 4, sniper: 3.5 };

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const botEye = new THREE.Vector3();
// v2.0.1: dedicated shot temps (shoot() itself uses v1-v4, so callers must not pass them)
const sOrigin = new THREE.Vector3();
const sDir = new THREE.Vector3();
const sRx = new THREE.Vector3();
const sRy = new THREE.Vector3();
const UP_Y = new THREE.Vector3(0, 1, 0);
const HIT_SPHERES: [number, number][] = [
  [0.45, 0.3],
  [0.9, 0.32],
  [1.28, 0.3],
];

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pickOne = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

const canopyGeo = (() => {
  const g = new THREE.SphereGeometry(3.4, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, 0.62, 1);
  const pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const palette = [new THREE.Color(0xe1263b), new THREE.Color(0xf6f6f2), new THREE.Color(0x1c9a3e)];
  for (let i = 0; i < pos.count; i++) {
    const ang = Math.atan2(pos.getZ(i), pos.getX(i)) + Math.PI;
    const gore = Math.floor((ang / (Math.PI * 2)) * 12) % 12;
    const c = palette[gore % 3];
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return g;
})();
const canopyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
const chuteLineGeo = (() => {
  const pts: number[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    pts.push(Math.cos(a) * 3.4, 0.02, Math.sin(a) * 3.4, 0, -3.5, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return g;
})();
const chuteLineMat = new THREE.LineBasicMaterial({ color: 0x222222 });

function makeChute() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(canopyGeo, canopyMat);
  m.castShadow = true;
  g.add(m, new THREE.LineSegments(chuteLineGeo, chuteLineMat));
  return g;
}

export class Game {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  world = new World();
  sky: Sky;
  particles: Particles;
  sfx = new Sfx();
  plane: PlaneModel;
  loot: LootField;
  phase: Phase = "loading";
  quality: Quality = "high";
  // v2.0.1 perf: adaptive resolution + auto-quality (see updatePerf/applyEffective)
  autoQuality = true;
  perf = { pr: 2, step: 0, fps: 60, shadowOn: true, shadowSize: 2048, cadence: 2, treeF: 1, fogF: 1, cloudF: 1, partF: 1 };
  /** harness hook: when set, the scaler reads this FPS instead of the measured EMA */
  debugPerfFps: number | null = null;
  private prMax = 2;
  private prFloor = 1;
  private prCur = 2;
  private emaDt = 1 / 60;
  private evalT = 0;
  private stepCooldown = 0;
  private goodStreak = 0;
  private frameN = 0;
  private shadowMoved = true;
  private shadowForce = true;
  private lastFov = -1;
  time = 0;
  running = true;
  isTouch = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);

  actors: Actor[] = [];
  player!: Actor;
  vehicles: Vehicle[] = [];
  introObjs: { dispose: () => void }[] = [];
  introVehicles: Vehicle[] = [];
  introHeroes: Actor[] = [];
  hero = 0;

  input = {
    mx: 0,
    my: 0,
    fire: false,
    aim: false,
    brake: false,
    lookDX: 0,
    lookDY: 0,
    keys: new Set<string>(),
    jump: false,
    crouch: false,
    reload: false,
    interact: false,
    heal: false,
    swap: false,
    horn: false,
    slot: -1,
  };

  // camera state
  camYaw = 0;
  camPitch = 0.15;
  camDistActual = 4;
  camPos = new THREE.Vector3();
  camForward = new THREE.Vector3(0, 0, 1);
  shake = 0;
  fovTarget = 65;
  lastLookTime = 0;

  // plane run
  planeT = 0;
  planeYaw = 0;
  planeStart = new THREE.Vector3();
  planeSpeed = 32;
  planeLen = 940;
  planePos = new THREE.Vector3();
  planeActive = false;

  // zone
  zone = { active: false, idx: 0, state: "wait" as "wait" | "shrink", timer: 0, dur: 0, cx: 0, cz: 0, r: 380, fromR: 380, toR: 380, fromCx: 0, fromCz: 0, toCx: 0, toCz: 0 };
  zoneMesh!: THREE.Mesh;
  zoneTex!: THREE.CanvasTexture;
  zoneStages = [
    { wait: 55, shrink: 45, r: 230, dps: 1.5 },
    { wait: 40, shrink: 40, r: 140, dps: 3 },
    { wait: 30, shrink: 35, r: 70, dps: 5 },
    { wait: 25, shrink: 30, r: 25, dps: 8 },
    { wait: 15, shrink: 25, r: 4, dps: 12 },
  ];

  tracers: { mesh: THREE.Mesh; t: number }[] = [];
  tracerIdx = 0;

  // intro
  introT = 0;
  introTotal = 31.5;
  introDone = false;
  fade = 0;
  endTimer = 0;
  matchOver = false;

  hud: HudState = {
    phase: "loading",
    loadP: 0,
    loadLabel: "",
    health: 100,
    armor: 0,
    mag: 0,
    reserve: 0,
    weaponName: "",
    weaponId: null,
    weapons: [null, null, null],
    slot: 0,
    alive: 30,
    kills: 0,
    medkits: 0,
    zoneText: "",
    zoneDanger: false,
    outside: false,
    mode: "plane",
    canEnter: false,
    nearVehicle: "",
    speedKmh: 0,
    planeP: 0,
    reloading: false,
    healing: 0,
    scoped: false,
    crouch: false,
    rank: 0,
    total: 30,
    introT: 0,
    introTotal: 31.5,
    introTitle: "",
    introSub: "",
    introFade: 0,
    hitTick: 0,
    headTick: 0,
    dmgTick: 0,
    dmgAngle: 0,
    killTick: 0,
    place: "",
    altitude: 0,
    fps: 60,
    hero: 0,
  };
  onEvent: (e: GameEvent) => void = () => {};
  private lastFrame = 0;
  private fpsAcc = 0;
  private fpsN = 0;
  private cleanup: (() => void)[] = [];
  private raf = 0;
  private menuAngle = 0;
  private lastPlace = "";

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.isTouch, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false; // v2.0.1: shadow map re-rendered on demand (see loop)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.15, 5200);
    this.sky = new Sky(this.scene);
    this.particles = new Particles(this.scene);
    this.loot = new LootField(this.scene);
    this.plane = buildPlane();
    this.scene.add(this.plane.group);
    this.scene.add(this.world.group);
    this.scene.add(this.camera);

    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.45;

    // tracers
    const tg = new THREE.BoxGeometry(0.035, 0.035, 1);
    const tm = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(tg, tm);
      m.visible = false;
      m.frustumCulled = false;
      this.scene.add(m);
      this.tracers.push({ mesh: m, t: 0 });
    }
    // zone wall
    const zc = document.createElement("canvas");
    zc.width = 64;
    zc.height = 256;
    const zg = zc.getContext("2d")!;
    const gr = zg.createLinearGradient(0, 256, 0, 0);
    gr.addColorStop(0, "rgba(90,150,255,0.85)");
    gr.addColorStop(0.35, "rgba(70,120,255,0.35)");
    gr.addColorStop(1, "rgba(70,120,255,0.04)");
    zg.fillStyle = gr;
    zg.fillRect(0, 0, 64, 256);
        this.zoneTex = new THREE.CanvasTexture(zc);
    this.zoneTex.wrapS = THREE.RepeatWrapping;
    this.zoneTex.repeat.set(24, 1);
    this.zoneMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 220, 96, 1, true),
      new THREE.MeshBasicMaterial({ map: this.zoneTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    this.zoneMesh.position.y = 90;
    this.zoneMesh.visible = false;
    this.zoneMesh.frustumCulled = false;
    this.scene.add(this.zoneMesh);

    this.loadSettings();
    this.setQuality(this.quality);
    this.resize();
    this.attachInput();
  }

  // ------------------------------------------------------------------ setup
  private loadSettings() {
    try {
      const raw = localStorage.getItem("mbr-re-settings-v1");
      if (!raw) return;
      const s = JSON.parse(raw) as { quality?: string; autoQuality?: boolean };
      if (s.quality === "low" || s.quality === "med" || s.quality === "high") this.quality = s.quality;
      if (typeof s.autoQuality === "boolean") this.autoQuality = s.autoQuality;
    } catch {
      /* storage unavailable: keep defaults (high + auto) */
    }
  }

  private saveSettings() {
    try {
      localStorage.setItem("mbr-re-settings-v1", JSON.stringify({ quality: this.quality, autoQuality: this.autoQuality }));
    } catch {
      /* ignore */
    }
  }

  /** internal: set tier, reset perf adaptation to the tier maximum */
  setQuality(q: Quality) {
    this.quality = q;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    this.prMax = q === "low" ? 0.75 : q === "med" ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
    this.prFloor = Math.min(1, this.prMax);
    this.perf.step = 0;
    this.goodStreak = 0;
    this.stepCooldown = 0;
    this.setPixelRatio(this.prMax);
    this.applyEffective();
    this.resize();
  }

  /** user picked a tier in Settings: manual choice wins, auto turns off */
  setQualityManual(q: Quality) {
    this.autoQuality = false;
    this.setQuality(q);
    this.saveSettings();
  }

  setAutoQuality(on: boolean) {
    this.autoQuality = on;
    this.perf.step = 0;
    this.goodStreak = 0;
    this.stepCooldown = 0;
    this.setPixelRatio(this.prMax);
    this.applyEffective();
    this.saveSettings();
  }

  private setPixelRatio(v: number) {
    const pr = Math.round(clamp(v, this.prFloor, this.prMax) * 100) / 100;
    if (pr === this.prCur && this.renderer.getPixelRatio() === pr) return;
    this.prCur = pr;
    this.perf.pr = pr;
    this.renderer.setPixelRatio(pr);
    this.resize();
  }

  /** apply tier + auto-step to sky/world/particles (no scene rebuild) */
  private applyEffective() {
    const q = this.quality;
    const step = this.autoQuality ? this.perf.step : 0;
    const baseShadow = q === "high" ? 2048 : 1024;
    let shadowOn = q !== "low";
    let shadowSize = baseShadow;
    let cadence = 2;
    let treeCast = q === "high";
    let treeF = 1;
    let fogF = 1;
    let cloudF = 1;
    let partF = 1;
    if (step >= 1) {
      shadowSize = Math.max(512, baseShadow / 2);
      treeCast = false;
      cloudF = 0.8;
      partF = 0.85;
    }
    if (step >= 2) {
      cadence = 3;
      treeF = 0.7;
      fogF = 0.82;
      cloudF = 0.6;
      partF = 0.7;
    }
    if (step >= 3) {
      shadowSize = 512;
      cadence = 4;
      treeF = 0.5;
      fogF = 0.66;
      cloudF = 0.4;
      partF = 0.5;
    }
    if (step >= 4) {
      shadowOn = false;
      treeF = 0.35;
      fogF = 0.52;
      cloudF = 0.25;
      partF = 0.35;
    }
    this.sky.setShadowQuality(shadowSize, shadowOn);
    this.sky.setFogScale(fogF);
    this.sky.setCloudFraction(cloudF);
    this.world.setTreeDensity(treeF, treeCast);
    this.particles.density = partF;
    Object.assign(this.perf, { shadowOn, shadowSize, cadence, treeF, fogF, cloudF, partF });
    this.shadowForce = true;
  }

  /** 1x/s: hold the 30 FPS floor — resolution first, then auto steps; restore beauty-first */
  private updatePerf(dtRaw: number) {
    if (this.phase === "loading") return;
    this.evalT += dtRaw;
    this.stepCooldown = Math.max(0, this.stepCooldown - dtRaw);
    if (this.evalT < 1) return;
    this.evalT = 0;
    const fps = this.debugPerfFps ?? 1 / Math.max(this.emaDt, 1e-4);
    this.perf.fps = Math.round(fps * 10) / 10;
    if (!this.autoQuality) return;
    if (fps < 30) {
      this.goodStreak = 0;
      if (this.prCur > this.prFloor + 0.001) {
        this.setPixelRatio(this.prCur - (fps < 18 ? 0.4 : 0.2));
      } else if (this.perf.step < 4 && this.stepCooldown <= 0) {
        this.perf.step++;
        this.stepCooldown = 2;
        this.applyEffective();
      }
    } else if (fps > 50) {
      this.goodStreak++;
      if (this.goodStreak >= 2) {
        this.goodStreak = 0;
        if (this.perf.step > 0 && this.stepCooldown <= 0) {
          this.perf.step--;
          this.stepCooldown = 2;
          this.applyEffective();
        } else if (this.prCur < this.prMax - 0.001) {
          this.setPixelRatio(this.prCur + 0.2);
        }
      }
    } else {
      this.goodStreak = 0;
    }
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.lastFov = this.camera.fov;
  }

  private applyFov() {
    if (Math.abs(this.camera.fov - this.lastFov) > 0.01) {
      this.lastFov = this.camera.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  async init() {
    await this.world.build((p, label) => {
      this.hud.loadP = p;
      this.hud.loadLabel = label;
    });
    this.setQuality(this.quality);
    this.hud.loadP = 1;
    this.phase = "menu";
    this.hud.phase = "menu";
    this.sky.setPreset("dawn");
    this.lastFrame = performance.now();
    (window as unknown as { __game: Game }).__game = this;
    this.loop();
  }

  private loop = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dtRaw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    // FPS EMA (~0.6 s window; per-frame contribution capped so loading spikes don't poison it)
    const capped = Math.min(dtRaw, 0.1);
    this.emaDt += (capped - this.emaDt) * (1 - Math.exp(-Math.max(dtRaw, 0.001) / 0.6));
    this.fpsAcc += dtRaw;
    this.fpsN++;
    if (this.fpsAcc > 0.5) {
      this.hud.fps = Math.round(this.fpsN / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    this.updatePerf(dtRaw);
    // dt cap 0.1 s (was 0.05): game speed stays real down to 10 FPS
    const dt = Math.min(dtRaw, 0.1);
    this.time += dt;
    this.step(dt);
    // shadow-map caching: re-render only when the snapped centre/sun moved,
    // params changed, or the step cadence says so
    this.frameN++;
    if (this.perf.shadowOn && (this.shadowForce || this.shadowMoved || this.frameN % this.perf.cadence === 0)) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowForce = false;
      this.shadowMoved = false;
    }
    this.renderer.render(this.scene, this.camera);
  };

  step(dt: number) {
    this.world.update(dt);
    if (this.phase === "menu") this.updateMenu(dt);
    else if (this.phase === "intro") this.updateIntro(dt);
    else if (this.phase !== "loading") this.updateMatch(dt);
    this.loot.update(dt);
    this.particles.update(dt);
    this.updateTracers(dt);
    const fov = (this.camera.fov * Math.PI) / 180;
    this.particles.setScale(this.renderer.domElement.height / (2 * Math.tan(fov / 2)));
    // plane props & lights
    for (const p of this.plane.props) p.rotation.z += dt * 22;
    const blink = Math.floor(this.time * 1.6) % 2 === 0 && this.time % 0.625 < 0.12;
    this.plane.strobes.forEach((s, i) => (s.visible = i === 1 ? Math.floor(this.time * 1.0) % 2 === 0 : blink));
    this.hud.phase = this.phase;
  }

  /** debug helper: render deterministic frames (used for automated screenshots) */
  debugFrames(n: number, dt = 1 / 30) {
    for (let i = 0; i < n; i++) {
      this.time += dt;
      this.step(dt);
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.sfx.setEngine(false);
    this.sfx.setPlane(false);
    this.sfx.stopMusic();
    this.renderer.dispose();
  }

  // ------------------------------------------------------------------ menu
  private updateMenu(dt: number) {
    this.menuAngle += dt * 0.05;
    const a = this.menuAngle;
    // plane circling
    const pa = a * 2.2 + 1;
    const R = 250;
    this.placePlane(Math.cos(pa) * R, 135, Math.sin(pa) * R, Math.atan2(-Math.sin(pa), Math.cos(pa)) + Math.PI / 2 * 0 + 0, 0.18);
    // tangent direction: (-sin, cos) in x/z -> yaw = atan2(dx, dz)
    this.plane.group.rotation.y = Math.atan2(-Math.sin(pa), Math.cos(pa));
    // camera orbiting around Antananarivo looking toward the island centre
    const cx = TOWNS[0].x;
    const cz = TOWNS[0].z;
    const cr = 96;
    this.camera.position.set(cx + Math.cos(a + 2.2) * cr, 38 + Math.sin(a * 2) * 6, cz + Math.sin(a + 2.2) * cr);
    this.camera.lookAt(cx + Math.cos(a + 3.0) * 20, 12, cz + Math.sin(a + 3.0) * 20);
    this.camera.fov = 62;
    this.applyFov();
    if (this.sky.update(dt, this.camera.position, v1.set(cx, 4, cz))) this.shadowMoved = true;
  }

  private placePlane(x: number, y: number, z: number, yaw: number, bank = 0) {
    this.plane.group.visible = true;
    this.plane.group.position.set(x, y, z);
    this.plane.group.rotation.set(0, yaw, bank, "YXZ");
  }

  // ------------------------------------------------------------------ input
  private attachInput() {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (!this.input.keys.has(k)) {
        if (k === " ") this.input.jump = true;
        if (k === "c" || k === "control") this.input.crouch = true;
        if (k === "r") this.input.reload = true;
        if (k === "f" || k === "e") this.input.interact = true;
        if (k === "q" || k === "h") this.input.heal = true;
        if (k === "tab") {
          e.preventDefault();
          this.input.swap = true;
        }
        if (k === "1") this.input.slot = 0;
        if (k === "2") this.input.slot = 1;
        if (k === "3") this.input.slot = 2;
        if (k === "x") this.input.horn = true;
      }
      this.input.keys.add(k);
    };
    const up = (e: KeyboardEvent) => this.input.keys.delete(e.key.toLowerCase());
    const mouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === this.canvas) {
        this.input.lookDX += e.movementX * 0.42;
        this.input.lookDY += e.movementY * 0.42;
      }
    };
    const mouseDown = (e: MouseEvent) => {
      if (this.isTouch) return;
      if (this.phase === "plane" || this.phase === "play") {
        if (document.pointerLockElement !== this.canvas) {
          void this.canvas.requestPointerLock?.();
          return;
        }
        if (e.button === 0) this.input.fire = true;
        if (e.button === 2) this.input.aim = true;
      }
    };
    const mouseUp = (e: MouseEvent) => {
      if (e.button === 0) this.input.fire = false;
      if (e.button === 2) this.input.aim = false;
    };
    const ctx = (e: Event) => e.preventDefault();
    const blur = () => {
      this.input.keys.clear();
      this.input.fire = false;
    };
    const rs = () => this.resize();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("mousemove", mouseMove);
    this.canvas.addEventListener("mousedown", mouseDown);
    window.addEventListener("mouseup", mouseUp);
    window.addEventListener("contextmenu", ctx);
    window.addEventListener("blur", blur);
    window.addEventListener("resize", rs);
    window.addEventListener("orientationchange", rs);
    this.cleanup.push(() => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("mousemove", mouseMove);
      this.canvas.removeEventListener("mousedown", mouseDown);
      window.removeEventListener("mouseup", mouseUp);
      window.removeEventListener("contextmenu", ctx);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", rs);
      window.removeEventListener("orientationchange", rs);
    });
  }

  private emit(e: GameEvent) {
    this.onEvent(e);
  }

  // ------------------------------------------------------------------ match setup
  startIntroThenMatch(hero: number) {
    this.hero = hero;
    this.hud.hero = hero;
    this.sfx.init();
    this.startIntro();
  }

  skipIntro() {
    if (this.phase === "intro") this.endIntro();
  }

  quitToMenu() {
    this.cleanupMatch();
    this.sfx.setEngine(false);
    this.sfx.setPlane(false);
    this.sfx.stopMusic();
    this.phase = "menu";
    this.matchOver = false;
    this.zoneMesh.visible = false;
    this.sky.setPreset("dawn");
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private cleanupMatch() {
    for (const a of this.actors) {
      this.scene.remove(a.human.root);
      a.human.dispose();
      if (a.chute) this.scene.remove(a.chute);
    }
    this.actors = [];
    for (const v of this.vehicles) this.scene.remove(v.model.group);
    this.vehicles = [];
    this.loot.clear();
    this.tracers.forEach((t) => (t.mesh.visible = false));
    this.planeActive = false;
    this.plane.group.visible = true;
    this.input.fire = false;
    this.input.aim = false;
  }

  startMatch() {
    this.cleanupMatch();
    this.sky.setPreset("day");
    this.matchOver = false;
    this.endTimer = 0;
    // vehicles
    const kinds: VehicleKind[] = ["jeep", "pickup", "brousse", "renault"];
    this.world.vehicleSpots.forEach((s, i) => {
      const kind = kinds[i % 4];
      const v = new Vehicle(i, kind, pickOne(VEHICLE_COLORS[kind]));
      v.place(s.x, s.z, s.heading, this.world);
      this.scene.add(v.model.group);
      this.vehicles.push(v);
    });
    // loot
    for (const s of this.world.lootSpots) {
      const y = this.world.groundY(s.x, s.z);
      const near = this.world.nearestTown(s.x, s.z);
      const inTown = near.dist < near.town.r;
      const r = Math.random();
      if (r < (inTown ? 0.55 : 0.4)) {
        const wr = Math.random();
        const id: WeaponId = wr < 0.1 ? "pistol" : wr < 0.38 ? "smg" : wr < 0.66 ? "ar" : wr < 0.88 ? "shotgun" : "sniper";
        this.loot.add("weapon", s.x, y, s.z, id);
      } else if (r < 0.7) this.loot.add("medkit", s.x, y, s.z);
      else if (r < 0.82) this.loot.add("armor", s.x, y, s.z);
      else this.loot.add("ammo", s.x, y, s.z);
    }
    // actors
    const player = new Actor(0, "Ianao", HEROES[this.hero % HEROES.length], true);
    this.player = player;
    this.actors.push(player);
    this.scene.add(player.human.root);
    player.human.root.visible = false;
    const names = [...NAMES].sort(() => Math.random() - 0.5);
    for (let i = 1; i < 30; i++) {
      const b = new Actor(i, names[i % names.length], randomLook(Math.random), false);
      b.makeTag();
      b.tag!.visible = false;
      b.medkits = Math.floor(Math.random() * 3);
      b.reserve = 80 + Math.floor(Math.random() * 80);
      const skill = Math.random();
      const ai: BotAI = {
        state: "plane",
        target: null,
        lastSeen: 0,
        wp: null,
        wpT: 0,
        strafe: Math.random() < 0.5 ? 1 : -1,
        strafeT: 0,
        burstT: 0,
        pauseT: 0.5,
        reactT: 0,
        land: new THREE.Vector2(),
        stuckT: 0,
        lastX: 0,
        lastZ: 0,
        thinkT: Math.random() * 0.4,
        lootIdx: -1,
        skill,
        jumpAt: rnd(0.17, 0.86),
        chuteAt: rnd(90, 130),
        lootUntil: 0,
        healT: 0,
        hv: new THREE.Vector2(),
        tx: 0,
        tz: 0,
      };
      b.ai = ai;
      b.human.root.visible = false;
      this.scene.add(b.human.root);
      this.actors.push(b);
    }
    // plane run
    const ang = Math.random() * Math.PI * 2;
    this.planeYaw = ang;
    const dir = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang));
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(rnd(-90, 90));
    this.planeStart.copy(dir).multiplyScalar(-this.planeLen / 2).add(side);
    this.planeStart.y = 270;
    this.planeT = 0;
    this.planeActive = true;
    this.camYaw = ang + 2.6;
    this.camPitch = -0.22;
    this.zone = { active: false, idx: 0, state: "wait", timer: 0, dur: 0, cx: 0, cz: 0, r: 390, fromR: 390, toR: 390, fromCx: 0, fromCz: 0, toCx: 0, toCz: 0 };
    this.zoneMesh.visible = true;
    this.hud.kills = 0;
    this.hud.rank = 0;
    this.phase = "plane";
    this.sfx.setPlane(true, 0.35);
    this.emit({ type: "toast", text: "Mitsambikina ny fiaramanidina — tsindrio TOMBO!" });
    this.fade = 0;
    this.input.jump = false;
  }

  // ------------------------------------------------------------------ main match update
  private aliveCount() {
    let n = 0;
    for (const a of this.actors) if (a.alive) n++;
    return n;
  }

  private updateMatch(dt: number) {
    const p = this.player;
    // plane
    if (this.planeActive) this.updatePlane(dt);
    // consume input flags
    const inp = this.input;
    // actors
    for (const a of this.actors) {
      if (!a.alive) continue;
      this.tickWeapon(a, dt);
      if (a.isPlayer) this.updatePlayer(dt);
      else this.updateBot(a, dt);
    }
    // dead actors animate
    for (const a of this.actors) {
      if (a.alive) continue;
      const g = this.world.groundY(a.pos.x, a.pos.z);
      if (a.pos.y > g + 0.05) a.pos.y = Math.max(g, a.pos.y - 25 * dt);
      this.syncActor(a, dt);
    }
    // vehicles
    for (const v of this.vehicles) {
      if (v.driver && v.driver.isPlayer) continue;
      if (Math.abs(v.speed) > 0.1) v.update(dt, 0, 0, true, this.world);
    }
    this.updateZone(dt);
    this.runOver(dt);
    // clear flags
    inp.jump = inp.crouch = inp.reload = inp.interact = inp.heal = inp.swap = inp.horn = false;
    inp.slot = -1;
    inp.lookDX = inp.lookDY = 0;
    this.shake = Math.max(0, this.shake - dt * 3);
    this.updateCamera(dt);
    // sound
    const driving = p.alive && p.mode === "car" && p.vehicle;
    if (driving) this.sfx.setEngine(true, clamp(Math.abs(p.vehicle!.speed) / p.vehicle!.spec.maxSpeed, 0, 1));
    else this.sfx.setEngine(false);
    this.sfx.setPlane(this.planeActive && p.mode === "plane", 0.35);
    // end conditions
    if (!this.matchOver) {
      const alive = this.aliveCount();
      if (p.alive && alive === 1) {
        this.matchOver = true;
        this.endTimer = 1.8;
        this.hud.rank = 1;
        this.sfx.booyah();
      } else if (!p.alive) {
        if (this.endTimer === 0) this.endTimer = 2.2;
      }
      if (this.endTimer > 0) {
        this.endTimer -= dt;
        if (this.endTimer <= 0) {
          if (p.alive) this.phase = "won";
          else this.phase = "dead";
          if (document.pointerLockElement) document.exitPointerLock();
        }
      }
    }
    this.updateHud();
    if (this.phase === "won" || this.phase === "dead") this.input.fire = false;
  }

  private updateHud() {
    const p = this.player;
    const h = this.hud;
    h.health = Math.max(0, Math.ceil(p.hp));
    h.armor = Math.ceil(p.armor);
    h.mag = p.mag;
    h.reserve = p.reserve;
    h.weaponName = p.weapon?.name ?? "";
    h.weaponId = p.weaponId;
    h.weapons = [...p.weapons];
    h.slot = p.slot;
    h.alive = this.aliveCount();
    h.kills = p.kills;
    h.medkits = p.medkits;
    h.reloading = p.reloadT > 0;
    h.healing = p.healT > 0 ? p.healT : 0;
    h.scoped = this.input.aim && p.mode === "foot";
    h.crouch = p.crouch;
    h.mode = p.mode === "dead" ? "foot" : p.mode === "plane" ? "plane" : p.mode === "fall" ? "fall" : p.mode === "chute" ? "chute" : p.mode === "car" ? "car" : "foot";
    h.planeP = clamp((this.planeT * this.planeSpeed) / this.planeLen, 0, 1);
    h.altitude = Math.max(0, p.pos.y - this.world.groundY(p.pos.x, p.pos.z));
    h.speedKmh = p.vehicle ? Math.abs(p.vehicle.speed) * 3.6 : 0;
    // near vehicle
    h.canEnter = false;
    h.nearVehicle = "";
    if (p.alive && p.mode === "foot") {
      const v = this.nearestVehicle(p.pos, 4);
      if (v && !v.driver) {
        h.canEnter = true;
        h.nearVehicle = v.spec.name;
      }
    }
    const z = this.zone;
    const dz = Math.hypot(p.pos.x - z.cx, p.pos.z - z.cz);
    h.outside = z.active && dz > z.r && p.alive;
    if (!z.active) h.zoneText = this.planeActive ? "Fiaramanidina" : "Zone: miandry";
    else if (z.state === "wait") h.zoneText = `Zone mihena ao anatin'ny ${Math.ceil(z.timer)}s`;
    else h.zoneText = "Zone mihena!";
    h.zoneDanger = z.state === "shrink";
    h.total = 30;
    const near = this.world.nearestTown(p.pos.x, p.pos.z);
    const place = near.dist < near.town.r * 1.1 ? near.town.name : "";
    if (place !== this.lastPlace) {
      this.lastPlace = place;
      h.place = place;
    }
  }

  // ------------------------------------------------------------------ plane
  private updatePlane(dt: number) {
    this.planeT += dt;
    const dir = v1.set(Math.sin(this.planeYaw), 0, Math.cos(this.planeYaw));
    this.planePos.copy(this.planeStart).addScaledVector(dir, this.planeT * this.planeSpeed);
    this.placePlane(this.planePos.x, this.planePos.y, this.planePos.z, this.planeYaw, Math.sin(this.planeT * 0.5) * 0.03);
    const prog = (this.planeT * this.planeSpeed) / this.planeLen;
    // ride along: unjumped actors are at plane position
    for (const a of this.actors) {
      if (a.mode === "plane") a.pos.copy(this.planePos);
    }
    if (prog >= 1.5) {
      this.planeActive = false;
      this.plane.group.visible = false;
      if (!this.zone.active) this.startZone();
    }
    // zone starts once most have jumped
    if (prog > 0.5 && !this.zone.active) this.startZone();
    if (this.player.mode === "plane" && (this.input.jump || prog >= 0.9)) this.jumpFromPlane(this.player);
  }

  private jumpFromPlane(a: Actor) {
    a.mode = "fall";
    a.pos.copy(this.planePos).add(v2.set(rnd(-2, 2), -5, rnd(-2, 2)));
    a.hv.set(Math.sin(this.planeYaw) * this.planeSpeed, Math.cos(this.planeYaw) * this.planeSpeed);
    a.vy = -4;
    a.human.root.visible = true;
    a.yaw = this.planeYaw;
    if (a.isPlayer) {
      this.camYaw = this.planeYaw;
      this.camPitch = 0.5;
      this.input.jump = false;
      this.sfx.whoosh(0.5, 2);
      this.emit({ type: "toast", text: "Mianjera! Tsindrio indray hanokatra ny parasute." });
    } else if (a.ai) {
      a.ai.state = "fall";
      // choose landing target near the drop path
      const cands = TOWNS.filter((t) => Math.hypot(t.x - a.pos.x, t.z - a.pos.z) < 330);
      if (cands.length && Math.random() < 0.75) {
        const t = pickOne(cands);
        a.ai.land.set(t.x + rnd(-t.r * 0.6, t.r * 0.6), t.z + rnd(-t.r * 0.6, t.r * 0.6));
      } else {
        const ang = Math.random() * Math.PI * 2;
        const d = rnd(40, 220);
        a.ai.land.set(a.pos.x + Math.cos(ang) * d, a.pos.z + Math.sin(ang) * d);
      }
      // keep on island
      const l = a.ai.land;
      const len = Math.hypot(l.x, l.y);
      if (len > 300) l.multiplyScalar(300 / len);
    }
  }

  private openChute(a: Actor) {
    a.mode = "chute";
    a.chute = makeChute();
    a.chute.scale.setScalar(0.2);
    this.scene.add(a.chute);
    if (a.isPlayer) this.sfx.whoosh(0.35, 0.8);
  }

  private landActor(a: Actor) {
    a.mode = "foot";
    a.vy = 0;
    a.hv.set(0, 0);
    if (a.chute) {
      this.scene.remove(a.chute);
      a.chute = null;
    }
    a.pos.y = this.world.groundY(a.pos.x, a.pos.z);
    if (a.isPlayer) {
      this.emit({ type: "toast", text: "Tafakatra! Mikaroha fitaovana." });
      this.camPitch = 0.12;
    } else if (a.ai) {
      a.ai.state = "loot";
      a.ai.lootUntil = this.time + rnd(14, 34);
      a.ai.lootIdx = -1;
      a.ai.lastX = a.pos.x;
      a.ai.lastZ = a.pos.z;
      if (Math.random() < 0.45) {
        const w: WeaponId = pickOne(["smg", "ar", "shotgun", "ar", "sniper"] as WeaponId[]);
        this.giveWeapon(a, w, false);
      }
    }
  }

  // ------------------------------------------------------------------ zone
  private startZone() {
    this.zone.active = true;
    this.zone.idx = 0;
    this.zone.state = "wait";
    this.zone.timer = this.zoneStages[0].wait;
    this.zone.cx = 0;
    this.zone.cz = 0;
    this.zone.r = 390;
    this.zone.fromR = 390;
    this.setNextZone();
    this.emit({ type: "zone", text: "Nanomboka ny zone — mijanona ao anatiny!" });
  }

  private setNextZone() {
    const z = this.zone;
    const st = this.zoneStages[Math.min(z.idx, this.zoneStages.length - 1)];
    z.fromR = z.r;
    z.fromCx = z.cx;
    z.fromCz = z.cz;
    z.toR = st.r;
    const maxOff = Math.max(0, z.r - st.r - 5);
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * maxOff * 0.9;
    let tx = z.cx + Math.cos(a) * d;
    let tz = z.cz + Math.sin(a) * d;
    // keep zone centred on land
    for (let k = 0; k < 6 && this.world.groundY(tx, tz) < 1; k++) {
      tx *= 0.7;
      tz *= 0.7;
    }
    z.toCx = tx;
    z.toCz = tz;
  }

  private updateZone(dt: number) {
    const z = this.zone;
    if (!z.active) {
      this.zoneMesh.scale.set(390, 1, 390);
      this.zoneMesh.position.x = 0;
      this.zoneMesh.position.z = 0;
      return;
    }
    const st = this.zoneStages[Math.min(z.idx, this.zoneStages.length - 1)];
    z.timer -= dt;
    if (z.state === "wait") {
      if (z.timer <= 0) {
        z.state = "shrink";
        z.dur = st.shrink;
        z.timer = st.shrink;
        this.emit({ type: "zone", text: "Mihena ny zone!" });
      }
    } else {
      const t = clamp(1 - z.timer / z.dur, 0, 1);
      z.r = lerp(z.fromR, z.toR, t);
      z.cx = lerp(z.fromCx, z.toCx, t);
      z.cz = lerp(z.fromCz, z.toCz, t);
      if (z.timer <= 0) {
        z.idx = Math.min(z.idx + 1, this.zoneStages.length - 1);
        z.state = "wait";
        z.timer = this.zoneStages[z.idx].wait;
        this.setNextZone();
        if (z.toR === z.fromR) z.timer = 9999;
      }
    }
    this.zoneMesh.scale.set(z.r, 1, z.r);
    this.zoneMesh.position.x = z.cx;
    this.zoneMesh.position.z = z.cz;
    this.zoneTex.offset.x += dt * 0.02;
    // damage
    for (const a of this.actors) {
      if (!a.alive || a.mode === "plane") continue;
      const d = Math.hypot(a.pos.x - z.cx, a.pos.z - z.cz);
      if (d > z.r) {
        a.hp -= st.dps * dt;
        if (a.isPlayer) {
          this.hud.dmgTick += 0; // silent; HUD shows zone warning
        }
        if (a.hp <= 0) this.kill(a, null, "Zone");
        else if (a.ai) a.updateTag();
      }
    }
  }

  // ------------------------------------------------------------------ weapons
  private tickWeapon(a: Actor, dt: number) {
    if (a.fireCd > 0) a.fireCd -= dt;
    if (a.reloadT > 0) {
      a.reloadT -= dt;
      if (a.reloadT <= 0) {
        const w = a.weapon;
        if (w) {
          const need = w.mag - a.mag;
          const take = Math.min(need, a.reserve);
          a.mag += take;
          a.reserve -= take;
        }
      }
    }
    if (a.healT > 0) {
      a.healT -= dt;
      if (a.healT <= 0) {
        a.hp = Math.min(100, a.hp + 55);
        if (a.isPlayer) this.emit({ type: "toast", text: "+55 HP" });
        a.updateTag();
      }
    }
  }

  private startReload(a: Actor) {
    const w = a.weapon;
    if (!w || a.reloadT > 0 || a.mag >= w.mag || a.reserve <= 0) return;
    a.reloadT = w.reload;
    if (a.isPlayer) this.sfx.reload();
  }

  private giveWeapon(a: Actor, id: WeaponId, announce: boolean) {
    const w = WEAPONS[id];
    const have = a.weapons.indexOf(id);
    if (have >= 0) {
      a.reserve += w.mag * 2;
      if (announce) this.emit({ type: "toast", text: `+${w.mag * 2} bala (${w.name})` });
      return;
    }
    let slot = a.weapons.indexOf(null);
    if (slot < 0) slot = a.slot;
    a.weapons[slot] = id;
    a.mags[id] = w.mag;
    a.reserve += w.mag;
    const cur = a.weaponId;
    if (!cur || WEAPON_RANK[id] > WEAPON_RANK[cur] || slot === a.slot) a.setSlot(slot);
    if (announce) this.emit({ type: "toast", text: `Naka ${w.name}` });
  }

  private pickLoot(a: Actor, it: LootItem) {
    switch (it.kind) {
      case "weapon":
        this.giveWeapon(a, it.weapon!, a.isPlayer);
        break;
      case "medkit":
        if (a.medkits >= 4) return;
        a.medkits++;
        if (a.isPlayer) this.emit({ type: "toast", text: "Naka Medkit" });
        break;
      case "armor":
        if (a.armor >= 100) return;
        a.armor = 100;
        if (a.isPlayer) this.emit({ type: "toast", text: "Naka Vest fiarovana" });
        break;
      case "ammo":
        a.reserve += 60;
        if (a.isPlayer) this.emit({ type: "toast", text: "+60 bala" });
        break;
    }
    if (a.isPlayer) this.sfx.pickup();
    a.updateTag();
    this.loot.remove(it);
  }

  /** Ray vs actors + world. */
  private hitScan(o: THREE.Vector3, d: THREE.Vector3, range: number, shooter: Actor) {
    const wall = this.world.rayDist(o.x, o.y, o.z, d.x, d.y, d.z, range);
    let best = Math.min(wall, range);
    let hit: Actor | null = null;
    let head = false;
    const test = (cx: number, cy: number, cz: number, r: number) => {
      const lx = cx - o.x;
      const ly = cy - o.y;
      const lz = cz - o.z;
      const t = lx * d.x + ly * d.y + lz * d.z;
      if (t < 0 || t > best + r) return -1;
      const dd = lx * lx + ly * ly + lz * lz - t * t;
      if (dd > r * r) return -1;
      return t - Math.sqrt(r * r - dd);
    };
    for (const a of this.actors) {
      if (a === shooter || !a.alive || a.mode === "plane") continue;
      if (a.mode === "car" && a.vehicle) {
        const t = test(a.vehicle.pos.x, a.vehicle.pos.y + 1.1, a.vehicle.pos.z, 1.7);
        if (t >= 0 && t < best) {
          best = t;
          hit = a;
          head = false;
        }
        continue;
      }
      const k = a.crouch ? 0.68 : 1;
      const h = test(a.pos.x, a.pos.y + 1.64 * k, a.pos.z, 0.17);
      if (h >= 0 && h < best) {
        best = h;
        hit = a;
        head = true;
        continue;
      }
      for (const [y, r] of HIT_SPHERES) {
        const t = test(a.pos.x, a.pos.y + y * k, a.pos.z, r);
        if (t >= 0 && t < best) {
          best = t;
          hit = a;
          head = false;
        }
      }
    }
    return { dist: best, actor: hit, head, wall: hit ? false : wall < range };
  }

  private shoot(a: Actor, origin: THREE.Vector3, dir: THREE.Vector3, spreadMul = 1) {
    const w = a.weapon;
    if (!w) return;
    a.mag = a.mag - 1;
    a.fireCd = w.interval;
    a.lastShot = this.time;
    a.human.fireFlash();
    const muzzle = a.human.muzzleWorld(v3);
    const camDist = this.camera.position.distanceTo(muzzle);
    const vol = clamp(1.1 - camDist / 160, 0, 1);
    this.sfx.shot(w.id, a.isPlayer ? 1 : vol * 0.8);
    const spreadBase = w.spread * spreadMul;
    let anyHit = false;
    let headHit = false;
    for (let i = 0; i < w.pellets; i++) {
      const d = v4.copy(dir);
      if (spreadBase > 0) {
        const ang = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * spreadBase;
        // perpendicular basis
        const up = Math.abs(d.y) > 0.95 ? v1.set(1, 0, 0) : v1.set(0, 1, 0);
        const rx = v2.crossVectors(d, up).normalize();
        const ry = up.crossVectors(rx, d).normalize();
        d.addScaledVector(rx, Math.cos(ang) * r).addScaledVector(ry, Math.sin(ang) * r).normalize();
      }
      const res = this.hitScan(origin, d, w.range, a);
      const ex = origin.x + d.x * res.dist;
      const ey = origin.y + d.y * res.dist;
      const ez = origin.z + d.z * res.dist;
      if (i < 3 && (a.isPlayer || camDist < 140)) this.addTracer(muzzle.x, muzzle.y, muzzle.z, ex, ey, ez);
      if (res.actor) {
        anyHit = true;
        let dmg = w.dmg * (res.head ? 2 : 1) * (1 - Math.min(0.5, (res.dist / w.range) * 0.35));
        if (!a.isPlayer && res.actor.isPlayer) dmg *= 0.72;
        if (res.head) headHit = true;
        this.hurt(res.actor, dmg, a, res.head, w.name);
        this.particles.burst(ex, ey, ez, 5, 0xffd9a0, 3, 0.35, 0.18, 8);
      } else if (res.dist < w.range) {
        this.particles.burst(ex, ey, ez, 5, 0xc4b79a, 2.2, 0.5, 0.22, 3);
        this.particles.emit(ex, ey, ez, 0, 0.5, 0, 0.6, 0.3, 0.9, 0xb9ae96, 0.35, 0);
      }
    }
    if (a.isPlayer) {
      if (anyHit) {
        this.hud.hitTick++;
        if (headHit) this.hud.headTick++;
        this.sfx[headHit ? "headshot" : "hit"]();
      }
      // recoil
      this.camPitch += w.id === "sniper" ? 0.06 : w.id === "shotgun" ? 0.05 : 0.008 + Math.random() * 0.006;
      this.camYaw += (Math.random() - 0.5) * 0.008;
      this.shake = Math.min(1, this.shake + (w.id === "sniper" || w.id === "shotgun" ? 0.35 : 0.08));
    }
  }

  private hurt(t: Actor, dmg: number, attacker: Actor | null, head: boolean, wname: string) {
    if (!t.alive) return;
    if (t.mode === "car") dmg *= 0.5;
    const ab = Math.min(t.armor, dmg * 0.5);
    t.armor -= ab;
    t.hp -= dmg - ab;
    if (t.healT > 0 && dmg > 8) t.healT = 0;
    if (t.isPlayer) {
      this.hud.dmgTick++;
      if (attacker) {
        const ang = Math.atan2(attacker.pos.x - t.pos.x, attacker.pos.z - t.pos.z);
        this.hud.dmgAngle = angleDiff(this.camYaw, ang);
      }
      this.sfx.hurt();
      this.shake = Math.min(1, this.shake + 0.25);
    }
    if (t.ai && attacker) {
      const ai = t.ai;
      if (!ai.target || Math.random() < 0.4) {
        ai.target = attacker;
        ai.lastSeen = this.time;
        if (t.mode === "foot") {
          ai.state = "fight";
          ai.reactT = Math.max(ai.reactT, 0.25 + Math.random() * 0.35);
        }
      }
    }
    t.updateTag();
    if (t.hp <= 0) this.kill(t, attacker, head ? `${wname} (headshot)` : wname);
  }

  private kill(t: Actor, killer: Actor | null, how: string) {
    if (!t.alive) return;
    const aliveBefore = this.aliveCount();
    t.alive = false;
    t.hp = 0;
    t.placement = aliveBefore;
    if (t.mode === "car" && t.vehicle) this.exitVehicle(t, true);
    t.mode = "dead";
    if (t.chute) {
      this.scene.remove(t.chute);
      t.chute = null;
    }
    if (t.tag) t.tag.visible = false;
    t.human.root.visible = true;
    t.vy = 0;
    // loot drop
    const gy = this.world.groundY(t.pos.x, t.pos.z);
    const wid = t.weapons.filter(Boolean).sort((a, b) => WEAPON_RANK[b!] - WEAPON_RANK[a!])[0];
    if (wid && wid !== "pistol") this.loot.add("weapon", t.pos.x + 0.4, gy, t.pos.z, wid);
    if (t.medkits > 0) this.loot.add("medkit", t.pos.x - 0.5, gy, t.pos.z + 0.3);
    this.loot.add("ammo", t.pos.x, gy, t.pos.z - 0.6);
    if (killer && killer !== t) killer.kills++;
    const who = killer ? killer.name : "Zone";
    this.emit({ type: "kill", text: `${who} ➜ ${t.name}  [${how}]`, mine: !!killer?.isPlayer || t.isPlayer });
    if (killer?.isPlayer) {
      this.hud.killTick++;
      this.emit({ type: "toast", text: `Nanafaka ${t.name}!` });
    }
    if (t.isPlayer) {
      this.hud.rank = aliveBefore;
      this.input.fire = false;
    }
    // zone starts when too many are down? no. nothing.
  }

  private addTracer(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) {
    const tr = this.tracers[this.tracerIdx++ % this.tracers.length];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.min(Math.hypot(dx, dy, dz), 90);
    if (len < 1) return;
    const k = len / Math.hypot(dx, dy, dz);
    tr.mesh.position.set(x1 + dx * k * 0.5, y1 + dy * k * 0.5, z1 + dz * k * 0.5);
    tr.mesh.lookAt(x1 + dx, y1 + dy, z1 + dz);
    tr.mesh.scale.set(1, 1, len);
    tr.mesh.visible = true;
    tr.t = 0.07;
  }

  private updateTracers(dt: number) {
    for (const t of this.tracers) {
      if (!t.mesh.visible) continue;
      t.t -= dt;
      if (t.t <= 0) t.mesh.visible = false;
    }
  }

  // ------------------------------------------------------------------ player
  private applyLook(dt: number, sens: number) {
    const inp = this.input;
    let dx = inp.lookDX;
    let dy = inp.lookDY;
    const k = inp.keys;
    if (k.has("arrowleft")) dx -= 360 * dt;
    if (k.has("arrowright")) dx += 360 * dt;
    if (k.has("arrowup")) dy -= 250 * dt;
    if (k.has("arrowdown")) dy += 250 * dt;
    if (dx || dy) this.lastLookTime = this.time;
    this.camYaw -= dx * 0.0052 * sens;
    this.camPitch -= dy * 0.0046 * sens;
    this.camPitch = clamp(this.camPitch, -1.25, 1.25);
  }

  private moveInput() {
    const k = this.input.keys;
    let mx = this.input.mx + ((k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0));
    let my = this.input.my + ((k.has("w") ? 1 : 0) - (k.has("s") ? 1 : 0));
    const m = Math.hypot(mx, my);
    if (m > 1) {
      mx /= m;
      my /= m;
    }
    return { mx, my, m: Math.min(1, m) };
  }

  private updatePlayer(dt: number) {
    const p = this.player;
    const inp = this.input;
    const w = p.weapon;
    const scoped = inp.aim && p.mode === "foot" && !!w;
    const zoomK = scoped ? (w!.id === "sniper" ? 0.3 : 0.6) : 1;
    this.applyLook(dt, zoomK);
    const mv = this.moveInput();

    if (p.mode === "plane") {
      p.human.root.visible = false;
      return;
    }
    if (p.mode === "fall" || p.mode === "chute") {
      this.updateSky(p, dt, mv);
      this.syncActor(p, dt);
      return;
    }
    if (p.mode === "car" && p.vehicle) {
      this.updateDriving(p, dt, mv);
      return;
    }
    // ---------------- on foot
    if (inp.interact) {
      const v = this.nearestVehicle(p.pos, 4);
      if (v && !v.driver) {
        this.enterVehicle(p, v);
        this.syncActor(p, dt);
        return;
      }
    }
    if (inp.crouch) p.crouch = !p.crouch;
    if (inp.reload) this.startReload(p);
    if (inp.heal && p.medkits > 0 && p.hp < 100 && p.healT <= 0) {
      p.medkits--;
      p.healT = 1.6;
      p.reloadT = 0;
    }
    if (inp.swap) {
      for (let i = 1; i <= 3; i++) {
        const s = (p.slot + i) % 3;
        if (p.weapons[s]) {
          p.setSlot(s);
          break;
        }
      }
    }
    if (inp.slot >= 0 && p.weapons[inp.slot]) p.setSlot(inp.slot);

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const wishX = sinY * mv.my + -cosY * mv.mx;
    const wishZ = cosY * mv.my + sinY * mv.mx;
    const ground = this.world.groundY(p.pos.x, p.pos.z);
    const grounded = p.pos.y <= ground + 0.08;
    const swimming = ground < -1.0;
    let speed = p.crouch ? 2.9 : 5.6;
    if (scoped) speed *= 0.65;
    if (p.healT > 0) speed *= 0.4;
    if (swimming) speed *= 0.45;
    const k = 1 - Math.exp(-dt * (grounded ? 14 : 3));
    p.hv.x += (wishX * speed - p.hv.x) * k;
    p.hv.y += (wishZ * speed - p.hv.y) * k;
    if (inp.jump && grounded && !swimming) {
      p.vy = 7.2;
      p.crouch = false;
    }
    p.vy -= GRAV * dt;
    const ox = p.pos.x;
    const oz = p.pos.z;
    p.pos.x += p.hv.x * dt;
    p.pos.z += p.hv.y * dt;
    p.pos.y += p.vy * dt;
    this.world.resolve(p.pos, 0.38, p.pos.y);
    this.resolveVehicles(p.pos, 0.38);
    const ng = this.world.groundY(p.pos.x, p.pos.z);
    if (ng < -1.6) {
      p.pos.x = ox;
      p.pos.z = oz;
    }
    const g2 = Math.max(this.world.groundY(p.pos.x, p.pos.z), swimming ? -0.9 : -99);
    if (p.pos.y < g2) {
      p.pos.y = g2;
      p.vy = 0;
    }
    if (swimming) {
      p.swimT += dt;
      if (p.swimT > 4) p.hp -= 3 * dt;
      if (p.hp <= 0) this.kill(p, null, "Drowned");
    } else p.swimT = 0;
    p.speed = Math.hypot(p.hv.x, p.hv.y);

    // facing
    const firing = inp.fire && !!w;
    const aimingNow = firing || scoped || this.time - p.lastShot < 0.7;
    if (aimingNow) p.yaw = lerpAngle(p.yaw, this.camYaw, 1 - Math.exp(-dt * 16));
    else if (p.speed > 0.4) p.yaw = lerpAngle(p.yaw, Math.atan2(p.hv.x, p.hv.y), 1 - Math.exp(-dt * 11));
    p.pitch = this.camPitch;

    // shooting
    if (w && p.healT <= 0) {
      if (p.mag <= 0 && p.reloadT <= 0 && (firing || inp.reload)) this.startReload(p);
      const can = p.fireCd <= 0 && p.reloadT <= 0 && p.mag > 0;
      if (firing && can && (w.auto || !this.fireHeld)) {
        this.playerShoot(p, w.id === "sniper" && !scoped ? 3 : 1);
        this.fireHeld = true;
      }
    }
    if (!inp.fire) this.fireHeld = false;
    // pickups
    for (const it of this.loot.items) {
      const dx = it.x - p.pos.x;
      const dz = it.z - p.pos.z;
      if (dx * dx + dz * dz < 2.2 && Math.abs(it.y - p.pos.y) < 3) {
        this.pickLoot(p, it);
        break;
      }
    }
    this.syncActor(p, dt);
  }
  private fireHeld = false;

  private playerShoot(p: Actor, spreadMul: number) {
    // sOrigin/sDir are dedicated: shoot() uses v1-v4 internally, so no clones needed
    const origin = sOrigin.copy(this.camPos).addScaledVector(this.camForward, this.camDistActual + 0.5);
    const dir = sDir.copy(this.camForward);
    // aim assist
    let bestA = 0.075;
    let tgt: Actor | null = null;
    for (const e of this.actors) {
      if (e === p || !e.alive || e.mode === "plane") continue;
      const c = e.chest(v3);
      v4.copy(c).sub(origin);
      const d = v4.length();
      if (d > 95 || d < 3) continue;
      v4.divideScalar(d);
      const ang = Math.acos(clamp(v4.dot(dir), -1, 1));
      if (ang < bestA) {
        bestA = ang;
        tgt = e;
      }
    }
    if (tgt) {
      const c = tgt.chest(v3);
      const to = v4.copy(c).sub(origin).normalize();
      dir.lerp(to, 0.55).normalize();
    }
    const moving = p.speed > 1 ? 1.5 : 1;
    const crouchK = p.crouch ? 0.6 : 1;
    const scoped = this.input.aim ? 0.55 : 1;
    this.shoot(p, origin, dir, spreadMul * moving * crouchK * scoped);
  }

  private updateSky(p: Actor, dt: number, mv: { mx: number; my: number }) {
    const ground = this.world.groundY(p.pos.x, p.pos.z);
    const h = p.pos.y - ground;
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    if (p.mode === "fall") {
      const fwdS = 28;
      const dx = sinY * (fwdS + mv.my * 8) + -cosY * mv.mx * 10;
      const dz = cosY * (fwdS + mv.my * 8) + sinY * mv.mx * 10;
      const k = 1 - Math.exp(-dt * 1.6);
      p.hv.x += (dx - p.hv.x) * k;
      p.hv.y += (dz - p.hv.y) * k;
      p.vy += (-36 - p.vy) * (1 - Math.exp(-dt * 1.4));
      p.yaw = lerpAngle(p.yaw, Math.atan2(p.hv.x, p.hv.y), 1 - Math.exp(-dt * 4));
      if (this.input.jump && h > 35) this.openChute(p);
      if (h < 105) this.openChute(p);
    } else {
      const dx = sinY * (mv.my * 11 + 4) + -cosY * mv.mx * 9;
      const dz = cosY * (mv.my * 11 + 4) + sinY * mv.mx * 9;
      const k = 1 - Math.exp(-dt * 2.2);
      p.hv.x += (dx - p.hv.x) * k;
      p.hv.y += (dz - p.hv.y) * k;
      p.vy += (-7 - p.vy) * (1 - Math.exp(-dt * 3));
      p.yaw = lerpAngle(p.yaw, this.camYaw, 1 - Math.exp(-dt * 3));
    }
    p.pos.x += p.hv.x * dt;
    p.pos.z += p.hv.y * dt;
    p.pos.y += p.vy * dt;
    p.speed = Math.hypot(p.hv.x, p.hv.y);
    const g = Math.max(this.world.groundY(p.pos.x, p.pos.z), -0.4);
    if (p.pos.y <= g + 0.05) {
      p.pos.y = g;
      this.landActor(p);
      if (this.world.groundY(p.pos.x, p.pos.z) < -0.7) this.emit({ type: "toast", text: "Eo anaty rano! Mankanesa any amin'ny tanety." });
    }
  }

  // ------------------------------------------------------------------ vehicles
  private nearestVehicle(pos: THREE.Vector3, range: number) {
    let best: Vehicle | null = null;
    let bd = range;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  private resolveVehicles(pos: { x: number; z: number }, r: number) {
    for (const v of this.vehicles) {
      const dx0 = pos.x - v.pos.x;
      const dz0 = pos.z - v.pos.z;
      if (dx0 * dx0 + dz0 * dz0 > 36) continue;
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      for (const off of [-1.4, 0, 1.4]) {
        const cx = v.pos.x + fx * off * (v.spec.wheelBase / 2.4);
        const cz = v.pos.z + fz * off * (v.spec.wheelBase / 2.4);
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        const rr = r + 0.95;
        const dd = dx * dx + dz * dz;
        if (dd < rr * rr) {
          const dist = Math.sqrt(dd) || 0.001;
          pos.x += (dx / dist) * (rr - dist);
          pos.z += (dz / dist) * (rr - dist);
        }
      }
    }
  }

  private enterVehicle(a: Actor, v: Vehicle) {
    a.mode = "car";
    a.vehicle = v;
    v.driver = a;
    a.crouch = false;
    a.reloadT = 0;
    a.human.root.visible = v.spec.open;
    this.input.fire = false;
    this.input.aim = false;
    this.emit({ type: "toast", text: `${v.spec.name} — Mandeha!` });
    this.sfx.horn();
  }

  private exitVehicle(a: Actor, silent = false) {
    const v = a.vehicle;
    if (!v) return;
    const lx = Math.cos(v.heading);
    const lz = -Math.sin(v.heading);
    let ex = v.pos.x + lx * 2.4;
    let ez = v.pos.z + lz * 2.4;
    if (this.world.groundY(ex, ez) < -0.5 || this.world.pointBlocked(ex, v.pos.y + 0.5, ez)) {
      ex = v.pos.x - lx * 2.4;
      ez = v.pos.z - lz * 2.4;
    }
    a.pos.set(ex, this.world.groundY(ex, ez), ez);
    a.vehicle = null;
    v.driver = null;
    if (!silent) a.mode = "foot";
    a.yaw = v.heading;
    a.hv.set(0, 0);
    a.human.root.visible = true;
  }

  private updateDriving(p: Actor, dt: number, mv: { mx: number; my: number }) {
    const v = p.vehicle!;
    if (this.input.interact) {
      this.exitVehicle(p);
      p.speed = 0;
      this.syncActor(p, dt);
      return;
    }
    if (this.input.horn) this.sfx.horn();
    const k = this.input.keys;
    const brake = this.input.brake || k.has("shift");
    const before = v.impact;
    v.impact = 0;
    v.update(dt, mv.my, -mv.mx, brake, this.world);
    if (v.impact > 4) {
      this.shake = Math.min(1, this.shake + v.impact * 0.04);
      this.particles.burst(v.pos.x + Math.sin(v.heading) * 2, v.pos.y + 0.8, v.pos.z + Math.cos(v.heading) * 2, 8, 0xd8d2c0, 4, 0.6, 0.3, 2);
      if (v.impact > 12) {
        p.hp -= (v.impact - 12) * 1.4;
        this.hud.dmgTick++;
        this.sfx.boom();
        if (p.hp <= 0) this.kill(p, null, "Accident");
      }
    }
    void before;
    // dust
    if (Math.abs(v.speed) > 4 && Math.random() < 0.7) {
      const bx = v.pos.x - Math.sin(v.heading) * 1.8;
      const bz = v.pos.z - Math.cos(v.heading) * 1.8;
      this.particles.emit(bx + rnd(-0.8, 0.8), v.pos.y + 0.3, bz + rnd(-0.8, 0.8), rnd(-0.5, 0.5), rnd(0.4, 1.2), rnd(-0.5, 0.5), 0.9, 0.6, 2.2, 0xcab99a, 0.4, 0);
    }
    p.pos.copy(v.pos);
    p.yaw = v.heading;
    p.speed = Math.abs(v.speed);
    // seat
    const sp = v.spec;
    const lx = Math.cos(v.heading);
    const lz = -Math.sin(v.heading);
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const root = p.human.root;
    root.position.set(v.pos.x + lx * sp.seat[0] + fx * sp.seat[2], v.pos.y + sp.seat[1] - 0.42, v.pos.z + lz * sp.seat[0] + fz * sp.seat[2]);
    root.rotation.set(-v.pitch * 0.8, v.heading, v.roll * 0.6, "YXZ");
    p.human.update(dt, { speed: 0, aim: false, crouch: false, pitch: 0, mode: "sit" });
    if (p.mode === "car") {
      // pickups from vehicle
      for (const it of this.loot.items) {
        const dx = it.x - p.pos.x;
        const dz = it.z - p.pos.z;
        if (dx * dx + dz * dz < 6) {
          this.pickLoot(p, it);
          break;
        }
      }
    }
  }

  private runOver(dt: number) {
    void dt;
    for (const v of this.vehicles) {
      if (!v.driver || Math.abs(v.speed) < 6) continue;
      const fx = Math.sin(v.heading);
      const fz = Math.cos(v.heading);
      for (const a of this.actors) {
        if (a === v.driver || !a.alive || a.mode !== "foot") continue;
        const dx = a.pos.x - (v.pos.x + fx * 0.8);
        const dz = a.pos.z - (v.pos.z + fz * 0.8);
        if (dx * dx + dz * dz < 2.6 * 2.6 && Math.abs(a.pos.y - v.pos.y) < 2.5) {
          if (v.speed * (dx * fx + dz * fz) < -0.0001 && v.speed > 0) continue;
          const dmg = Math.abs(v.speed) * 6;
          this.hurt(a, dmg, v.driver, false, v.spec.name);
          a.hv.x += fx * v.speed * 0.4;
          a.hv.y += fz * v.speed * 0.4;
          this.particles.burst(a.pos.x, a.pos.y + 1, a.pos.z, 8, 0xffd9a0, 4, 0.4, 0.2, 6);
          v.speed *= 0.85;
          if (v.driver.isPlayer) {
            this.hud.hitTick++;
            this.sfx.hit();
          }
        }
      }
    }
  }

  // ------------------------------------------------------------------ actor sync
  private syncActor(a: Actor, dt: number) {
    const root = a.human.root;
    if (a.mode === "car") return;
    root.position.copy(a.pos);
    root.rotation.y = a.yaw;
    if (a.mode === "plane") {
      root.visible = false;
      return;
    }
    const camDist = this.camera.position.distanceTo(a.pos);
    if (!a.isPlayer) {
      root.visible = camDist < 280;
      if (a.tag) a.tag.visible = a.alive && a.mode === "foot" && camDist < 55;
      if (camDist > 150 && a.alive) return; // skip animation far away
    } else root.visible = true;
    const mode = a.mode === "dead" ? "dead" : a.mode === "fall" ? "dive" : a.mode === "chute" ? "chute" : "stand";
    const aiming = a.isPlayer ? this.input.fire || this.input.aim || this.time - a.lastShot < 0.7 : !!a.ai && a.ai.state === "fight" && !!a.ai.target;
    a.human.update(dt, { speed: a.speed, aim: aiming && a.mode === "foot", crouch: a.crouch, pitch: a.pitch, mode, reload: a.reloadT > 0 || a.healT > 0 });
    if (a.chute) {
      a.chute.position.set(a.pos.x, a.pos.y + 5.2, a.pos.z);
      a.chute.rotation.y = a.yaw;
      const s = a.chute.scale.x + (1 - a.chute.scale.x) * (1 - Math.exp(-dt * 5));
      a.chute.scale.setScalar(s);
      a.chute.rotation.z = Math.sin(this.time * 1.5 + a.id) * 0.05;
    }
  }

  // ------------------------------------------------------------------ bots
  private updateBot(a: Actor, dt: number) {
    const ai = a.ai!;
    if (a.mode === "plane") {
      const prog = (this.planeT * this.planeSpeed) / this.planeLen;
      if (this.planeActive && prog >= ai.jumpAt) this.jumpFromPlane(a);
      return;
    }
    if (a.mode === "fall" || a.mode === "chute") {
      const ground = this.world.groundY(a.pos.x, a.pos.z);
      const h = a.pos.y - ground;
      const dx = ai.land.x - a.pos.x;
      const dz = ai.land.y - a.pos.z;
      const dist = Math.hypot(dx, dz);
      const nx = dx / (dist || 1);
      const nz = dz / (dist || 1);
      if (a.mode === "fall") {
        const sp = Math.min(30, dist * 0.8 + 6);
        a.hv.x += (nx * sp - a.hv.x) * (1 - Math.exp(-dt * 1.6));
        a.hv.y += (nz * sp - a.hv.y) * (1 - Math.exp(-dt * 1.6));
        a.vy += (-36 - a.vy) * (1 - Math.exp(-dt * 1.4));
        if (h < ai.chuteAt || (dist < 25 && h < 200)) this.openChute(a);
      } else {
        const sp = Math.min(13, dist * 0.6);
        a.hv.x += (nx * sp - a.hv.x) * (1 - Math.exp(-dt * 2));
        a.hv.y += (nz * sp - a.hv.y) * (1 - Math.exp(-dt * 2));
        a.vy += (-7 - a.vy) * (1 - Math.exp(-dt * 3));
      }
      a.pos.x += a.hv.x * dt;
      a.pos.z += a.hv.y * dt;
      a.pos.y += a.vy * dt;
      a.speed = Math.hypot(a.hv.x, a.hv.y);
      a.yaw = lerpAngle(a.yaw, Math.atan2(a.hv.x, a.hv.y), 1 - Math.exp(-dt * 3));
      const g = Math.max(this.world.groundY(a.pos.x, a.pos.z), -0.4);
      if (a.pos.y <= g + 0.05) this.landActor(a);
      this.syncActor(a, dt);
      return;
    }
    // ------ on foot
    const z = this.zone;
    ai.thinkT -= dt;
    if (ai.thinkT <= 0) {
      ai.thinkT = 0.28 + Math.random() * 0.2;
      this.botThink(a);
    }
    let wishX = 0;
    let wishZ = 0;
    let speed = 4.6 + ai.skill * 0.9;
    let desiredYaw = a.yaw;
    let facingTarget = false;
    const eye = a.eye(botEye);
    if (a.healT > 0) speed = 0;
    const w = a.weapon!;
    if (ai.state === "fight" && ai.target && ai.target.alive) {
      const t = ai.target;
      const tc = t.chest(v2);
      const dx = tc.x - a.pos.x;
      const dz = tc.z - a.pos.z;
      const dist = Math.hypot(dx, dz);
      const nx = dx / (dist || 1);
      const nz = dz / (dist || 1);
      desiredYaw = Math.atan2(dx, dz);
      facingTarget = true;
      const pref = a.weaponId === "sniper" ? 55 : a.weaponId === "shotgun" ? 8 : a.weaponId === "smg" ? 15 : a.weaponId === "pistol" ? 14 : 26;
      ai.strafeT -= dt;
      if (ai.strafeT <= 0) {
        ai.strafeT = rnd(0.8, 2.2);
        ai.strafe = Math.random() < 0.5 ? 1 : -1;
      }
      let fwd = 0;
      if (dist > pref * 1.25) fwd = 1;
      else if (dist < pref * 0.55) fwd = -1;
      wishX = nx * fwd + -nz * ai.strafe * 0.7;
      wishZ = nz * fwd + nx * ai.strafe * 0.7;
      speed *= 0.85;
      // shooting
      if (ai.reactT > 0) ai.reactT -= dt;
      else if (a.healT <= 0) {
        if (a.mag <= 0) {
          if (a.reserve > 0) this.startReload(a);
          else {
            const alt = a.weapons.findIndex((x, i) => x && i !== a.slot && (a.mags[x] ?? 0) > 0);
            if (alt >= 0) a.setSlot(alt);
          }
        } else if (a.reloadT <= 0) {
          if (ai.burstT > 0) {
            ai.burstT -= dt;
            if (a.fireCd <= 0 && Math.abs(angleDiff(a.yaw, desiredYaw)) < 0.25) this.botShoot(a, t);
            if (ai.burstT <= 0) ai.pauseT = 0.3 + Math.random() * (0.9 - ai.skill * 0.5);
          } else {
            ai.pauseT -= dt;
            if (ai.pauseT <= 0) ai.burstT = w.auto ? 0.5 + Math.random() * 1.1 : 0.7 + Math.random() * 0.9;
          }
        }
      }
    } else {
      // loot / roam
      let tx = ai.tx;
      let tz = ai.tz;
      if (ai.state === "loot" && ai.lootIdx >= 0) {
        // handled in think
      }
      if (ai.state === "roam" && ai.wp) {
        tx = ai.wp.x;
        tz = ai.wp.y;
      }
      const dx = tx - a.pos.x;
      const dz = tz - a.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.2 && (ai.state === "loot" || ai.wp)) {
        wishX = dx / dist;
        wishZ = dz / dist;
        desiredYaw = Math.atan2(dx, dz);
      }
      if (ai.state === "roam" && ai.wp && dist < 3) ai.wp = null;
      // outside zone: run!
      if (z.active && Math.hypot(a.pos.x - z.cx, a.pos.z - z.cz) > z.r * 0.95) speed *= 1.15;
    }
    // stuck detection
    ai.stuckT += dt;
    if (ai.stuckT > 1.2) {
      const moved = Math.hypot(a.pos.x - ai.lastX, a.pos.z - ai.lastZ);
      if (moved < 0.7 && (wishX || wishZ) && a.healT <= 0 && a.reloadT <= 0) {
        ai.wp = null;
        ai.strafe *= -1;
        ai.wpT = 0;
        if (ai.state === "loot") ai.state = "roam";
        ai.tx = a.pos.x + rnd(-30, 30);
        ai.tz = a.pos.z + rnd(-30, 30);
      }
      ai.lastX = a.pos.x;
      ai.lastZ = a.pos.z;
      ai.stuckT = 0;
    }
    // move
    const k = 1 - Math.exp(-dt * 10);
    a.hv.x += (wishX * speed - a.hv.x) * k;
    a.hv.y += (wishZ * speed - a.hv.y) * k;
    const ox = a.pos.x;
    const oz = a.pos.z;
    a.pos.x += a.hv.x * dt;
    a.pos.z += a.hv.y * dt;
    this.world.resolve(a.pos, 0.38, a.pos.y);
    this.resolveVehicles(a.pos, 0.38);
    if (this.world.groundY(a.pos.x, a.pos.z) < -0.8) {
      a.pos.x = ox;
      a.pos.z = oz;
      ai.wp = null;
    }
    const gy = this.world.groundY(a.pos.x, a.pos.z);
    a.pos.y += (gy - a.pos.y) * Math.min(1, dt * 18);
    if (a.pos.y < gy) a.pos.y = gy;
    a.speed = Math.hypot(a.hv.x, a.hv.y);
    a.yaw = lerpAngle(a.yaw, facingTarget ? desiredYaw : a.speed > 0.4 ? Math.atan2(a.hv.x, a.hv.y) : a.yaw, 1 - Math.exp(-dt * (facingTarget ? 9 : 8)));
    if (facingTarget && ai.target) {
      const tc = ai.target.chest(v2);
      const horiz = Math.hypot(tc.x - eye.x, tc.z - eye.z);
      a.pitch = Math.atan2(tc.y - eye.y, horiz);
    } else a.pitch *= 0.9;
    // loot pickup
    if (ai.state === "loot" || ai.state === "roam") {
      for (const it of this.loot.items) {
        const dx = it.x - a.pos.x;
        const dz = it.z - a.pos.z;
        if (dx * dx + dz * dz < 2.4) {
          this.pickLoot(a, it);
          ai.lootIdx = -1;
          break;
        }
      }
    }
    this.syncActor(a, dt);
  }

  private botShoot(a: Actor, t: Actor) {
    const ai = a.ai!;
    const origin = sOrigin.copy(a.eye(botEye));
    const dir = sDir.copy(t.chest(v3)).sub(origin);
    const dist = dir.length();
    dir.divideScalar(dist || 1);
    // aim error
    const err = (0.006 + dist * 0.0011) * (1.55 - ai.skill * 0.8);
    const ang = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * err;
    const rx = sRx.crossVectors(dir, UP_Y).normalize();
    const ry = sRy.crossVectors(rx, dir).normalize();
    dir.addScaledVector(rx, Math.cos(ang) * r).addScaledVector(ry, Math.sin(ang) * r).normalize();
    this.shoot(a, origin, dir, 0.5);
  }

  private botThink(a: Actor) {
    const ai = a.ai!;
    const z = this.zone;
    const w = a.weapon!;
    const eye = a.eye(botEye);
    // target acquisition
    let best: Actor | null = null;
    let bd = Math.min(95, w.range * 0.7);
    if (a.weaponId === "pistol") bd = 40;
    for (const e of this.actors) {
      if (e === a || !e.alive || (e.mode !== "foot" && e.mode !== "car" && e.mode !== "chute")) continue;
      const dx = e.pos.x - a.pos.x;
      const dz = e.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > bd) continue;
      // field-of-view: bots notice 360 within 18m, front otherwise
      if (d > 18 && ai.target !== e) {
        const fd = angleDiff(a.yaw, Math.atan2(dx, dz));
        if (Math.abs(fd) > 1.9) continue;
      }
      const c = e.chest(v2);
      const dy = c.y - eye.y;
      const dd = Math.hypot(dx, dz, dy);
      const dist3 = this.world.rayDist(eye.x, eye.y, eye.z, (c.x - eye.x) / dd, dy / dd, (c.z - eye.z) / dd, dd - 0.5);
      if (dist3 !== Infinity) continue;
      bd = d;
      best = e;
    }
    if (best) {
      if (ai.target !== best || ai.state !== "fight") {
        ai.target = best;
        if (ai.state !== "fight") ai.reactT = 0.35 + Math.random() * 0.6 * (1.3 - ai.skill);
        ai.state = "fight";
        // pick the best weapon
        let bs = a.slot;
        let br = -1;
        a.weapons.forEach((x, i) => {
          if (x && ((a.mags[x] ?? 0) > 0 || a.reserve > 0) && WEAPON_RANK[x] > br) {
            br = WEAPON_RANK[x];
            bs = i;
          }
        });
        if (bs !== a.slot) a.setSlot(bs);
      }
      ai.lastSeen = this.time;
    } else if (ai.state === "fight") {
      if (this.time - ai.lastSeen > 3.5 || !ai.target || !ai.target.alive) {
        ai.target = null;
        ai.state = "roam";
        ai.wp = null;
      } else if (ai.target && ai.target.alive) {
        // go to the last known position
        ai.tx = ai.target.pos.x;
        ai.tz = ai.target.pos.z;
        ai.state = "roam";
        ai.wp = new THREE.Vector2(ai.tx, ai.tz);
      }
    }
    // heal
    if (a.hp < 45 && a.medkits > 0 && a.healT <= 0 && (!ai.target || this.time - ai.lastSeen > 1.5)) {
      a.medkits--;
      a.healT = 1.6;
    }
    if (a.mag <= 0 && a.reloadT <= 0 && ai.state !== "fight") this.startReload(a);
    if (ai.state === "fight") return;
    // zone safety
    const outside = z.active && Math.hypot(a.pos.x - z.cx, a.pos.z - z.cz) > z.r * 0.88;
    if (outside) {
      ai.state = "roam";
      const ang = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * z.r * 0.5;
      ai.wp = new THREE.Vector2(z.cx + Math.cos(ang) * rr, z.cz + Math.sin(ang) * rr);
      return;
    }
    if (ai.state === "loot") {
      if (this.time > ai.lootUntil) {
        ai.state = "roam";
        return;
      }
      // choose closest loot
      let bi: LootItem | null = null;
      let bdist = 130;
      for (const it of this.loot.items) {
        if (it.kind === "armor" && a.armor >= 100) continue;
        if (it.kind === "medkit" && a.medkits >= 3) continue;
        const d = Math.hypot(it.x - a.pos.x, it.z - a.pos.z);
        const prefer = it.kind === "weapon" ? 0.6 : 1;
        if (d * prefer < bdist) {
          bdist = d * prefer;
          bi = it;
        }
      }
      if (bi) {
        ai.tx = bi.x;
        ai.tz = bi.z;
        ai.lootIdx = 1;
      } else ai.state = "roam";
      return;
    }
    // roam
    ai.wpT -= 0.3;
    if (!ai.wp || ai.wpT <= 0) {
      ai.wpT = rnd(10, 22);
      let cx = a.pos.x;
      let cz = a.pos.z;
      let rr = 90;
      if (z.active) {
        cx = z.cx;
        cz = z.cz;
        rr = z.r * 0.75;
      }
      for (let k = 0; k < 8; k++) {
        const ang = Math.random() * Math.PI * 2;
        const r2 = Math.sqrt(Math.random()) * rr;
        const x = cx + Math.cos(ang) * r2;
        const zz = cz + Math.sin(ang) * r2;
        if (this.world.groundY(x, zz) > 1) {
          ai.wp = new THREE.Vector2(x, zz);
          break;
        }
      }
      if (!ai.wp) ai.wp = new THREE.Vector2(0, 0);
      // sometimes go for loot again
      if (Math.random() < 0.3 && this.loot.items.length) {
        ai.state = "loot";
        ai.lootUntil = this.time + 12;
      }
    }
  }

  // ------------------------------------------------------------------ camera
  private updateCamera(dt: number) {
    const p = this.player;
    const cam = this.camera;
    let focus: THREE.Vector3 = p.pos;
    if (this.phase === "dead" || (!p.alive && this.phase === "play")) {
      // spectate: slowly orbit around where the player fell
      this.camYaw += dt * 0.25;
    }
    if (p.mode === "plane") {
      // orbit around plane
      const dist = 48;
      const cp = Math.cos(this.camPitch);
      this.camForward.set(Math.sin(this.camYaw) * cp, -Math.sin(this.camPitch) * -1 * 0 + Math.sin(this.camPitch), Math.cos(this.camYaw) * cp);
      // camera looks at plane from behind/side: position = plane - forward*dist
      const tgt = v1.copy(this.planePos).add(v2.set(0, 2, 0));
      const pos = v3.copy(tgt).addScaledVector(this.camForward, -dist);
      cam.position.copy(pos);
      cam.lookAt(tgt);
      this.camPos.copy(pos);
      this.camDistActual = dist;
      cam.fov += (62 - cam.fov) * (1 - Math.exp(-dt * 4));
      this.applyFov();
      if (this.sky.update(dt, cam.position, this.planePos)) this.shadowMoved = true;
      return;
    }
    const w = p.weapon;
    const scoped = this.input.aim && p.mode === "foot" && p.alive && !!w;
    let dist = 4.3;
    let height = p.crouch ? 1.25 : 1.6;
    let shoulder = 0.6;
    let fovT = 66;
    if (p.mode === "fall") {
      dist = 7;
      height = 1.0;
      shoulder = 0;
      fovT = 78;
    } else if (p.mode === "chute") {
      dist = 9;
      height = 3.5;
      shoulder = 0;
      fovT = 68;
    } else if (p.mode === "car" && p.vehicle) {
      const sp = p.vehicle.spec;
      dist = sp.camDist;
      height = sp.camHeight * 0.55;
      shoulder = 0;
      focus = p.vehicle.pos;
      fovT = 68 + clamp(Math.abs(p.vehicle.speed) / sp.maxSpeed, 0, 1) * 10;
      // auto-align behind the car
      if (this.time - this.lastLookTime > 1.2 && Math.abs(p.vehicle.speed) > 2.5) {
        const target = p.vehicle.speed > 0 ? p.vehicle.heading : p.vehicle.heading + Math.PI;
        this.camYaw = lerpAngle(this.camYaw, target, 1 - Math.exp(-dt * 2.2));
        this.camPitch += (0.2 - this.camPitch) * (1 - Math.exp(-dt * 2));
      }
    } else if (scoped) {
      fovT = w!.zoom;
      dist = w!.id === "sniper" ? 0.2 : 2.4;
      shoulder = w!.id === "sniper" ? 0 : 0.5;
    } else if (!p.alive) {
      dist = 6;
      shoulder = 0;
      height = 2;
    }
    if (p.mode === "chute") this.camPitch = clamp(this.camPitch, -0.6, 1.0);
    const cp = Math.cos(this.camPitch);
    const sp2 = Math.sin(this.camPitch);
    const sy = Math.sin(this.camYaw);
    const cy = Math.cos(this.camYaw);
    // forward3D: pitch positive = looking up
    this.camForward.set(sy * cp, sp2, cy * cp);
    const head = v1.set(focus.x, (p.mode === "car" ? focus.y : p.pos.y) + height, focus.z);
    const right = v2.set(-cy, 0, sy);
    const desired = v3.copy(head).addScaledVector(right, shoulder).addScaledVector(this.camForward, -dist);
    desired.y += 0.25;
    // collision of camera: march from head to desired
    const dir = v4.copy(desired).sub(head);
    const len = dir.length();
    dir.divideScalar(len || 1);
    let use = len;
    if (p.mode !== "fall" && p.mode !== "chute") {
      const hit = this.world.rayDist(head.x, head.y, head.z, dir.x, dir.y, dir.z, len);
      if (hit !== Infinity) use = Math.max(0.6, hit - 0.5);
    }
    desired.copy(head).addScaledVector(dir, use);
    const gy = this.world.groundY(desired.x, desired.z);
    if (desired.y < gy + 0.4) desired.y = gy + 0.4;
    this.camDistActual = use;
    cam.position.lerp(desired, 1 - Math.exp(-dt * 30));
    this.camPos.copy(cam.position);
    if (this.shake > 0) {
      cam.position.x += (Math.random() - 0.5) * this.shake * 0.12;
      cam.position.y += (Math.random() - 0.5) * this.shake * 0.12;
    }
    v1.copy(cam.position).add(this.camForward);
    cam.lookAt(v1);
    cam.fov += (fovT - cam.fov) * (1 - Math.exp(-dt * 8));
    this.applyFov();
    if (this.sky.update(dt, cam.position, p.alive ? p.pos : cam.position)) this.shadowMoved = true;
  }

  // ------------------------------------------------------------------ INTRO
  private startIntro() {
    this.cleanupMatch();
    this.phase = "intro";
    this.introT = 0;
    this.introDone = false;
    this.fade = 1;
    this.sky.setPreset("dawn");
    // hero line-up at the stage
    const looks: CharLook[] = [HEROES[0], HEROES[1], randomLook(Math.random), randomLook(Math.random)];
    const weps: WeaponId[] = ["ar", "smg", "sniper", "shotgun"];
    const fwd = new THREE.Vector3(Math.sin(STAGE.yaw), 0, Math.cos(STAGE.yaw));
    const right = new THREE.Vector3(-Math.cos(STAGE.yaw), 0, Math.sin(STAGE.yaw));
    looks.forEach((l, i) => {
      const a = new Actor(100 + i, "hero", l, false);
      a.weapons = [weps[i], null, null];
      a.human.setWeapon(weps[i]);
      const off = (i - 1.5) * 1.35;
      const x = STAGE.x + right.x * off + fwd.x * Math.abs(off) * -0.25;
      const z = STAGE.z + right.z * off + fwd.z * Math.abs(off) * -0.25;
      a.pos.set(x, this.world.groundY(x, z), z);
      a.yaw = STAGE.yaw + (i - 1.5) * -0.12;
      this.scene.add(a.human.root);
      a.human.root.visible = false;
      this.introHeroes.push(a);
    });
    // vehicles for the driving shot
    const road = this.world.roads[1];
    const j = new Vehicle(900, "jeep", 0x4a5d3a);
    const k = new Vehicle(901, "pickup", 0xb3261e);
    const b = new Vehicle(902, "brousse", 0xf1f1ec);
    for (const v of [j, k, b]) {
      this.scene.add(v.model.group);
      v.model.group.visible = false;
      this.introVehicles.push(v);
    }
    void road;
    this.sfx.startMusic(this.introTotal);
  }

  private pathPoint(road: THREE.Vector3[], idx: number, lane = 1.8) {
    const i0 = clamp(Math.floor(idx), 0, road.length - 2);
    const f = clamp(idx - i0, 0, 1);
    const a = road[i0];
    const b = road[i0 + 1];
    const x = lerp(a.x, b.x, f);
    const z = lerp(a.y, b.y, f);
    const h = a.z + angleDiff(a.z, b.z) * f;
    return { x: x + Math.cos(h) * lane, z: z - Math.sin(h) * lane, h };
  }

  private updateIntro(dt: number) {
    this.introT += dt;
    const t = this.introT;
    const cam = this.camera;
    const W = this.world;
    const h = this.hud;
    h.introT = t;
    h.introTotal = this.introTotal;
    const ease = (x: number) => x * x * (3 - 2 * x);
    const look = (px: number, py: number, pz: number, lx: number, ly: number, lz: number, fov = 55) => {
      cam.position.set(px, py, pz);
      cam.lookAt(lx, ly, lz);
      cam.fov = fov;
      this.applyFov();
    };
    for (const hero of this.introHeroes) hero.human.root.visible = false;
    for (const v of this.introVehicles) v.model.group.visible = false;
    this.plane.group.visible = false;
    let title = "";
    let sub = "";
    // Dawn → sun light direction tweak per shot to keep things lit
    const road = W.roads[1];
    if (t < 7.5) {
      // A: coast fly-by with a plane crossing the bay
      const s = ease(t / 7.5);
      const px = lerp(470, 395, s);
      const pz = lerp(210, -40, s);
      const py = lerp(34, 22, s) + Math.sin(t * 0.8) * 1.2;
      this.planeYaw = Math.PI;
      const pt = t * 52;
      this.placePlane(300, 80, 360 - pt, Math.PI, 0.06);
      look(px, py, pz, lerp(250, 205, s), lerp(18, 26, s), lerp(120, -110, s), lerp(58, 46, s));
      title = "MADAGASIKARA";
      sub = "Ny Nosy Lehibe  •  The Great Island";
    } else if (t < 14.5) {
      // B: plane orbit
      const u = (t - 7.5) / 7;
      const x = lerp(-260, 150, u);
      const y = 105 + Math.sin(u * 3) * 4;
      const z = -70;
      this.placePlane(x, y, z, Math.PI / 2, Math.sin(u * 4) * 0.07 + 0.04);
      const ang = lerp(-0.45, 1.25, ease(u)) * Math.PI;
      const R = lerp(92, 46, ease(u));
      look(x + Math.sin(ang) * R * 0.9 + 18, y + lerp(6, 14, u), z + Math.cos(ang) * R, x + 2, y + 1.5, z, lerp(52, 38, u));
      title = "30 MPILALAO  •  1 TAFITA";
      sub = "Fiaramanidina mitondra ny mpiady";
    } else if (t < 21) {
      // C: hero line-up
      const u = (t - 14.5) / 6.5;
      for (const hero of this.introHeroes) {
        hero.human.root.visible = true;
        hero.human.root.position.copy(hero.pos);
        hero.human.root.rotation.y = hero.yaw;
        hero.human.update(dt, { speed: 0, aim: false, crouch: false, pitch: 0, mode: "stand" });
      }
      const fwd = v1.set(Math.sin(STAGE.yaw), 0, Math.cos(STAGE.yaw));
      const right = v2.set(-Math.cos(STAGE.yaw), 0, Math.sin(STAGE.yaw));
      const cx = STAGE.x;
      const cz = STAGE.z;
      const gy = W.groundY(cx, cz);
      if (u < 0.55) {
        const s = ease(u / 0.55);
        const d = lerp(11, 5.4, s);
        look(cx + fwd.x * d + right.x * lerp(-3, 0.6, s), gy + lerp(0.8, 1.35, s), cz + fwd.z * d + right.z * lerp(-3, 0.6, s), cx + right.x * lerp(0.5, -0.2, s), gy + 1.3, cz + right.z * lerp(0.5, -0.2, s), lerp(48, 40, s));
      } else {
        const s = (u - 0.55) / 0.45;
        const hero = this.introHeroes[1];
        const hx = hero.pos.x;
        const hz = hero.pos.z;
        const ang = lerp(-0.5, 0.35, ease(s));
        const d = lerp(1.9, 1.45, s);
        const fa = STAGE.yaw + ang;
        look(hx + Math.sin(fa) * d, gy + 1.62, hz + Math.cos(fa) * d, hx, gy + 1.6, hz, 34);
      }
      title = u < 0.55 ? "NY MPIADY" : "SAFIDIO NY MPIADY ANAO";
      sub = u < 0.55 ? "Mpiady mailo • Fighters of the island" : "Mahery fo, tsy matahotra";
    } else if (t < 26.5) {
      // D: vehicles on the road
      const u = (t - 21) / 5.5;
      const base = 12 + u * 5.5 * 3.2;
      const set: [Vehicle, number][] = [
        [this.introVehicles[0], base + 1.6],
        [this.introVehicles[1], base],
        [this.introVehicles[2], base - 1.7],
      ];
      for (const [v, idx] of set) {
        const pp = this.pathPoint(road, idx, 1.9);
        v.model.group.visible = true;
        v.pos.set(pp.x, W.groundY(pp.x, pp.z), pp.z);
        v.heading = pp.h;
        v.speed = 17;
        v.wheelSpin += (17 * dt) / v.spec.wheelR;
        v.steer = 0;
        v.applyVisual(W, dt);
        if (Math.random() < 0.8) this.particles.emit(pp.x - Math.sin(pp.h) * 1.8 + rnd(-0.8, 0.8), v.pos.y + 0.3, pp.z - Math.cos(pp.h) * 1.8 + rnd(-0.8, 0.8), rnd(-0.6, 0.6), rnd(0.4, 1.4), rnd(-0.6, 0.6), 1.2, 0.7, 2.6, 0xd8c7a2, 0.45, 0);
      }
      const lead = this.pathPoint(road, base + 1.6, 1.9);
      const mid = this.pathPoint(road, base, 1.9);
      if (u < 0.5) {
        // head-on low shot from the road ahead
        const cp = this.pathPoint(road, 12 + 0.5 * 5.5 * 3.2 + 5, -4.6);
        look(cp.x, W.groundY(cp.x, cp.z) + 0.9, cp.z, mid.x, W.groundY(mid.x, mid.z) + 1.3, mid.z, lerp(50, 40, u * 2));
      } else {
        const s = (u - 0.5) / 0.5;
        const back = this.pathPoint(road, base - 2.6 - s * 0.8, 0.8);
        look(back.x, W.groundY(back.x, back.z) + lerp(2.4, 3.6, s), back.z, lead.x, W.groundY(lead.x, lead.z) + 1.2, lead.z, 62);
      }
      title = "FIARA SY JEEP";
      sub = "Mandehana haingana  •  Drive across the island";
    } else {
      // E: title flyby
      const u = clamp((t - 26.5) / 5, 0, 1);
      const cx = STAGE.x + 2;
      const cz = STAGE.z;
      const gy = W.groundY(cx, cz);
      const pz = lerp(cz - 260, cz + 200, ease(u * 0.9 + 0.05));
      this.placePlane(cx - 38, gy + 62, pz, 0, 0.05);
      look(cx, gy + 2.2, cz, cx - 38, gy + 63, pz, lerp(60, 36, u));
      title = "BATTLE ROYALE";
      sub = "MADAGASIKARA";
    }
    h.introTitle = title;
    h.introSub = sub;
    // fades
    let f = 0;
    if (t < 0.9) f = 1 - t / 0.9;
    for (const edge of [7.5, 14.5, 21, 26.5]) {
      const d = Math.abs(t - edge);
      if (d < 0.25) f = Math.max(f, 1 - d / 0.25);
    }
    if (t > this.introTotal - 1.2) f = Math.max(f, (t - (this.introTotal - 1.2)) / 1.2);
    h.introFade = f;
    // light rig follow
    if (this.sky.update(dt, cam.position, v1.set(cam.position.x, 0, cam.position.z))) this.shadowMoved = true;
    if (t >= this.introTotal && !this.introDone) {
      this.introDone = true;
      this.endIntro();
    }
  }

  private endIntro() {
    for (const hero of this.introHeroes) {
      this.scene.remove(hero.human.root);
      hero.human.dispose();
    }
    this.introHeroes = [];
    for (const v of this.introVehicles) this.scene.remove(v.model.group);
    this.introVehicles = [];
    this.sfx.stopMusic();
    this.hud.introFade = 0;
    this.startMatch();
  }

  // ------------------------------------------------------------------ misc exports
}
