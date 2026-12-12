import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { cloudTexture } from './textures';
import { GX, GZ, H, LAKES, RIVERS, WW, WD, mulberry32, sm, clamp } from './terrain';
import { QUALITY, Quality } from './config';

const WATER_VS = /* glsl */ `
varying vec3 vW; varying float vDist;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const WATER_FS = /* glsl */ `
uniform float uTime, uLevel, uSunI, uFogNear, uFogFar;
uniform sampler2D uH;
uniform vec3 uSunDir, uSunCol, uSkyCol, uDeep, uShallow, uFog;
varying vec3 vW; varying float vDist;
vec2 grad(vec2 p, vec2 d, float f, float sp, float a, float t){ return d * cos(dot(p, d) * f + t * sp) * a; }
void main(){
  vec2 uv = (vec2((vW.x + 600.0) / 3.0, (vW.z + 800.0) / 3.0) + 0.5) / vec2(401.0, 535.0);
  float terr = texture2D(uH, uv).r;
  float depth = uLevel - terr;
  if (depth < 0.02) discard;
  vec2 p = vW.xz; float t = uTime;
  vec2 g = grad(p, vec2(0.6, 0.8), 0.35, 1.1, 0.30, t) + grad(p, vec2(-0.8, 0.6), 0.8, 1.6, 0.18, t)
         + grad(p, vec2(0.2, -0.98), 1.9, 2.3, 0.10, t) + grad(p, vec2(0.9, 0.4), 3.7, 3.1, 0.05, t);
  float lod = 1.0 - smoothstep(40.0, 260.0, vDist);
  vec3 N = normalize(vec3(-g.x * lod, 1.0, -g.y * lod));
  vec3 V = normalize(cameraPosition - vW);
  float ndv = max(dot(N, V), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 5.0);
  vec3 body = mix(uShallow, uDeep, smoothstep(0.1, 7.0, depth));
  vec3 col = mix(body, uSkyCol, clamp(fres + 0.08, 0.0, 1.0));
  vec3 Hh = normalize(uSunDir + V);
  float spec = pow(max(dot(N, Hh), 0.0), 220.0) * uSunI;
  col += uSunCol * spec * 2.5;
  float foamLine = smoothstep(0.7, 0.0, depth) * (0.55 + 0.45 * sin(uTime * 1.4 + vW.x * 0.7 + vW.z * 0.5 + g.x * 6.0));
  col = mix(col, vec3(0.95) * (0.35 + 0.65 * uSunI * 0.3 + 0.2), clamp(foamLine, 0.0, 1.0) * 0.8);
  float alpha = smoothstep(0.02, 0.45, depth) * mix(0.5, 0.96, smoothstep(0.0, 3.5, depth));
  float f = smoothstep(uFogNear, uFogFar, vDist);
  col = mix(col, uFog, f);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Environment {
  scene: THREE.Scene;
  sky: Sky;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  clouds = new THREE.Group();
  cloudList: { s: THREE.Sprite; x: number; z: number; y: number }[] = [];
  stars: THREE.Points;
  tod = 9;
  sunDir = new THREE.Vector3(0, 1, 0);
  waterUniforms: Record<string, { value: any }>;
  waterMeshes: THREE.Mesh[] = [];
  quality: Quality = 'medium';
  viewDist = 380;
  night = 0;
  cityMat: THREE.MeshStandardMaterial | null = null;
  fogColor = new THREE.Color();
  sunVisible = 1;
  vmLights: THREE.Light[] = [];
  // auto-quality (v1.0.1) : l'ombre n'est re-rendue que si le soleil ou le
  // centre d'ombre (aligne sur la grille de texels) a bouge, ou sur cadence.
  shadowDirty = true;
  private lastSunDir = new THREE.Vector3(0, 1, 0);
  private lastShadowCx = NaN;
  private lastShadowCz = NaN;
  private tmpC = new THREE.Color();
  private tmpC2 = new THREE.Color();
  private tmpC3 = new THREE.Color();
  private cloudTex = cloudTexture();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.sky = new Sky();
    this.sky.scale.setScalar(450000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.005; u.mieDirectionalG.value = 0.82;
    scene.add(this.sky);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 3);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0x9fc4ff, 0x4a5a3a, 0.9);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xb8d0e4, 20, 380);

    // stars
    const r = mulberry32(8);
    const pos = new Float32Array(1400 * 3);
    for (let i = 0; i < 1400; i++) {
      const a = r() * Math.PI * 2, e = Math.acos(r() * 0.98 + 0.02);
      pos[i * 3] = Math.sin(e) * Math.cos(a) * 3000; pos[i * 3 + 1] = Math.cos(e) * 3000; pos[i * 3 + 2] = Math.sin(e) * Math.sin(a) * 3000;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);
    scene.add(this.clouds);

    // water uniforms
    const ht = new Uint16Array(GX * GZ);
    for (let i = 0; i < ht.length; i++) ht[i] = THREE.DataUtils.toHalfFloat(clamp(H[i], -60, 200));
    const htex = new THREE.DataTexture(ht, GX, GZ, THREE.RedFormat, THREE.HalfFloatType);
    htex.minFilter = THREE.LinearFilter; htex.magFilter = THREE.LinearFilter; htex.generateMipmaps = false; htex.needsUpdate = true;
    this.waterUniforms = {
      uTime: { value: 0 }, uH: { value: htex }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 0.95, 0.85) },
      uSkyCol: { value: new THREE.Color(0.5, 0.7, 0.9) }, uDeep: { value: new THREE.Color(0x06324a) }, uShallow: { value: new THREE.Color(0x2fb3a8) },
      uFog: { value: new THREE.Color(0xb8d0e4) }, uFogNear: { value: 20 }, uFogFar: { value: 380 }, uSunI: { value: 1 },
    };
  }

  private waterMat(level: number) {
    return new THREE.ShaderMaterial({
      vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, depthWrite: false,
      uniforms: { ...this.waterUniforms, uLevel: { value: level } },
    });
  }

  buildWater() {
    const g = new THREE.Group();
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), this.waterMat(0));
    sea.position.y = 0; sea.renderOrder = 2; sea.frustumCulled = false;
    g.add(sea);
    for (const lk of LAKES) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(lk.r * 1.2, 40).rotateX(-Math.PI / 2), this.waterMat(lk.level));
      m.position.set(lk.x, lk.level, lk.z); m.renderOrder = 2;
      g.add(m);
    }
    for (const rv of RIVERS) {
      const P = rv.pts, n = P.length;
      const pos: number[] = [], idx: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
        let dx = b[0] - a[0], dz = b[1] - a[1];
        const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const w = rv.width / 2;
        pos.push(P[i][0] - dz * w, rv.L[i], P[i][1] + dx * w, P[i][0] + dz * w, rv.L[i], P[i][1] - dx * w);
        if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      // river water level varies along its length: use a mean-level material per segment group
      const mid = rv.L[Math.floor(n / 2)];
      void mid;
      // split into short chunks so every chunk has its own level uniform
      const chunk = 4;
      for (let s = 0; s < n - 1; s += chunk) {
        const e = Math.min(n - 1, s + chunk);
        const p2: number[] = [], i2: number[] = [];
        let sum = 0;
        for (let i = s; i <= e; i++) { p2.push(pos[i * 6], 0, pos[i * 6 + 2], pos[i * 6 + 3], 0, pos[i * 6 + 5]); sum += rv.L[i]; }
        for (let i = 0; i < e - s; i++) { const k = i * 2; i2.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
        const gg = new THREE.BufferGeometry();
        gg.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
        gg.setIndex(i2);
        const lvl = Math.min(...rv.L.slice(s, e + 1)) + 0.25;
        void sum;
        const m = new THREE.Mesh(gg, this.waterMat(lvl));
        m.position.y = lvl; m.renderOrder = 2;
        g.add(m);
      }
    }
    this.scene.add(g);
    this.waterMeshes = g.children as THREE.Mesh[];
    return g;
  }

  setQuality(q: Quality) {
    this.quality = q;
    const Q = QUALITY[q];
    this.viewDist = Q.view;
    this.sun.castShadow = Q.shadow > 0;
    if (Q.shadow) {
      this.sun.shadow.mapSize.set(Q.shadowSize, Q.shadowSize);
      this.sun.shadow.map?.dispose(); (this.sun.shadow as any).map = null;
      const c = this.sun.shadow.camera;
      c.left = -Q.shadowRange; c.right = Q.shadowRange; c.top = Q.shadowRange; c.bottom = -Q.shadowRange; c.near = 1; c.far = 400;
      c.updateProjectionMatrix();
    }
    // clouds
    for (const c of this.cloudList) this.clouds.remove(c.s);
    this.cloudList = [];
    const r = mulberry32(17);
    for (let i = 0; i < Q.clouds; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.cloudTex, transparent: true, depthWrite: false, fog: false, opacity: 0.85 });
      const s = new THREE.Sprite(mat);
      const sc = 380 + r() * 420;
      s.scale.set(sc * 1.6, sc * 0.6, 1);
      const x = (r() - 0.5) * 3600, z = (r() - 0.5) * 3600, y = 260 + r() * 240;
      s.position.set(x, y, z);
      this.clouds.add(s);
      this.cloudList.push({ s, x, z, y });
    }
    this.shadowDirty = true;
    this.lastShadowCx = NaN; this.lastShadowCz = NaN;
  }

  // Applique les parametres effectifs d'auto-qualite (notch courant) sans
  // reconstruire le monde : taille/activation de l'ombre, distance de vue,
  // nombre de nuages visibles.
  applyAuto(eff: { shadowSize: number; shadowOn: boolean; view: number; clouds: number }) {
    this.viewDist = eff.view;
    const sh = this.sun.shadow;
    if (eff.shadowOn !== this.sun.castShadow) {
      this.sun.castShadow = eff.shadowOn;
      this.shadowDirty = true;
    }
    if (eff.shadowOn && sh.mapSize.x !== eff.shadowSize) {
      sh.mapSize.set(eff.shadowSize, eff.shadowSize);
      sh.map?.dispose(); (sh as any).map = null;
      this.shadowDirty = true;
    }
    const n = Math.max(0, Math.min(this.cloudList.length, eff.clouds));
    for (let i = 0; i < this.cloudList.length; i++) this.cloudList[i].s.visible = i < n;
  }

  setTime(h: number) { this.tod = ((h % 24) + 24) % 24; }

  update(dt: number, cam: THREE.Camera, focus: THREE.Vector3, advance: boolean, speed = 1 / 120) {
    if (advance) this.tod = (this.tod + dt * speed) % 24; // 1 in-game hour = 120 s (day = 48 min)
    const ang = ((this.tod - 6) / 12) * Math.PI; // sunrise 6h, sunset 18h
    const az = 0.7;
    const el = Math.sin(ang);
    this.sunDir.set(Math.cos(ang) * Math.cos(az), el, Math.cos(ang) * Math.sin(az)).normalize();
    const sd = this.sunDir;
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(sd);
    const dayF = sm(-0.06, 0.28, el);
    const dusk = 1 - sm(0.02, 0.4, Math.abs(el));
    this.night = 1 - sm(-0.2, 0.03, el);
    u.rayleigh.value = 1.2 + dusk * 2.2;
    u.mieCoefficient.value = 0.004 + dusk * 0.006;
    u.turbidity.value = 5 + dusk * 5;
    // sun / moon light
    // Centre d'ombre aligne sur la grille de texels : la shadow map reste
    // stable sous les petits deplacements, donc on peut la mettre en cache.
    let fx = focus.x, fz = focus.z;
    if (this.sun.castShadow) {
      const q = (this.sun.shadow.camera.right * 2) / this.sun.shadow.mapSize.x;
      fx = Math.round(focus.x / q) * q;
      fz = Math.round(focus.z / q) * q;
      if (fx !== this.lastShadowCx || fz !== this.lastShadowCz) this.shadowDirty = true;
      this.lastShadowCx = fx; this.lastShadowCz = fz;
    }
    if (sd.distanceToSquared(this.lastSunDir) > 2.25e-6) this.shadowDirty = true; // ~0.086 deg
    this.lastSunDir.copy(sd);
    const sunI = 3.2 * sm(-0.02, 0.35, el);
    if (el > -0.02) {
      this.sun.position.set(sd.x * 200 + fx, sd.y * 200 + focus.y, sd.z * 200 + fz);
      this.sun.intensity = sunI + 0.55 * (1 - sm(-0.02, 0.12, el));
      this.sun.color.setHex(0xff8a45).lerp(this.tmpC.setHex(0xfff2dc), sm(0.0, 0.45, el));
      this.sun.color.lerp(this.tmpC.setHex(0x7f9fe0), 1 - sm(-0.02, 0.12, el));
    } else {
      this.sun.position.set(-sd.x * 200 + fx, 150 + focus.y, -sd.z * 200 + fz);
      this.sun.intensity = 0.55;
      this.sun.color.setHex(0x7f9fe0);
    }
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.target.updateMatrixWorld();
    this.hemi.intensity = 0.28 + 0.75 * dayF;
    this.hemi.color.setHex(0x1a2748).lerp(this.tmpC.setHex(0x9fc4ff), dayF);
    this.hemi.groundColor.setHex(0x151a14).lerp(this.tmpC.setHex(0x5a6a42), dayF);
    (this.scene as any).environmentIntensity = 0.07 + 0.5 * dayF;
    this.sunVisible = dayF;
    // fog
    const fogDay = this.tmpC.setHex(0xb9d1e5);
    const f = this.fogColor.setHex(0xe39a6a).lerp(fogDay, sm(0.06, 0.4, el));
    f.lerp(this.tmpC.setHex(0x0a1124), 1 - sm(-0.14, 0.04, el));
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(f);
    fog.near = 15; fog.far = this.viewDist * 0.96;
    (this.scene.background as any) = null;
    // stars + clouds
    (this.stars.material as THREE.PointsMaterial).opacity = this.night * 0.95;
    this.stars.visible = this.night > 0.02;
    this.stars.position.copy(cam.position);
    this.clouds.position.set(cam.position.x, 0, cam.position.z);
    const cc = this.tmpC.setRGB(1, 1, 1).lerp(this.tmpC2.setHex(0xffb27a), dusk * 0.7).lerp(this.tmpC3.setHex(0x1b2236), this.night * 0.9);
    const wind = dt * 6;
    for (const c of this.cloudList) {
      c.x += wind; if (c.x > 1800) c.x -= 3600;
      c.s.position.set(c.x, c.y, c.z);
      (c.s.material as THREE.SpriteMaterial).color.copy(cc);
    }
    // water
    const w = this.waterUniforms;
    w.uTime.value += dt;
    if (el > -0.02) w.uSunDir.value.copy(sd); else w.uSunDir.value.set(-sd.x, 0.6, -sd.z).normalize();
    w.uSunCol.value.copy(this.sun.color);
    w.uSunI.value = Math.min(1, this.sun.intensity / 3);
    const sky = this.tmpC.setHex(0x7fb2e6).lerp(this.tmpC2.setHex(0xf0a070), dusk * 0.6).lerp(this.tmpC3.setHex(0x0a1226), this.night);
    w.uSkyCol.value.copy(sky);
    w.uFog.value.copy(f);
    w.uFogNear.value = 15; w.uFogFar.value = this.viewDist * 0.96;
    w.uDeep.value.setHex(0x06324a).multiplyScalar(0.25 + 0.75 * dayF);
    w.uShallow.value.setHex(0x2fb3a8).multiplyScalar(0.2 + 0.8 * dayF);
    if (this.cityMat) this.cityMat.emissiveIntensity = clamp(this.night * 1.4, 0, 1.2);
  }
}

export const WORLD_BOUNDS = { w: WW, d: WD };
