import * as THREE from "three";
import { GeoBuilder, makeCanvas, vertexMat } from "./util";

export interface PlaneModel {
  group: THREE.Group;
  props: THREE.Group[];
  strobes: THREE.Mesh[];
  nav: THREE.Mesh[];
  length: number;
}

function wingGeo(side: number, span: number, rootChord: number, tipChord: number, sweep: number, thick: number) {
  const s = new THREE.Shape();
  const x1 = side * span;
  s.moveTo(0, rootChord / 2);
  s.lineTo(x1, rootChord / 2 - sweep);
  s.lineTo(x1, rootChord / 2 - sweep - tipChord);
  s.lineTo(0, -rootChord / 2);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.05, bevelSegments: 2, steps: 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  return g;
}

function flagTexture() {
  const c = makeCanvas(300, 200);
  const g = c.getContext("2d")!;
  g.fillStyle = "#f6f6f2";
  g.fillRect(0, 0, 300, 200);
  g.fillStyle = "#e1263b";
  g.fillRect(100, 0, 200, 100);
  g.fillStyle = "#1c9a3e";
  g.fillRect(100, 100, 200, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function textTexture(text: string, color = "#16346e") {
  const c = makeCanvas(1024, 128);
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 1024, 128);
  g.fillStyle = color;
  g.font = "800 92px 'Trebuchet MS', Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  (g as unknown as { letterSpacing: string }).letterSpacing = "10px";
  g.fillText(text, 512, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

let sharedFlag: THREE.CanvasTexture | null = null;

export function buildPlane(accent = 0x16346e, label = "MADAGASIKARA"): PlaneModel {
  const group = new THREE.Group();
  const R = 2.6;
  const white = 0xeef1f4;
  // ---------- fuselage ----------
  const profile = new THREE.CatmullRomCurve3(
    [
      [0.04, -17.2],
      [0.55, -16.6],
      [1.05, -15],
      [1.65, -12.5],
      [2.25, -9],
      [R, -5],
      [R, 8],
      [2.5, 11],
      [2.15, 13.4],
      [1.55, 15.3],
      [0.85, 16.5],
      [0.04, 17.2],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    "catmullrom",
    0.4,
  )
    .getPoints(80)
    .map((p) => new THREE.Vector2(Math.max(0.03, p.x), p.y));
  const fus = new THREE.LatheGeometry(profile, 44);
  fus.rotateX(Math.PI / 2);
  const pos = fus.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z < -8) {
      const t = (-8 - z) / 9;
      pos.setY(i, pos.getY(i) + t * t * 1.6);
    }
  }
  fus.computeVertexNormals();
  const fusMat = new THREE.MeshStandardMaterial({ color: white, metalness: 0.55, roughness: 0.28 });
  const fm = new THREE.Mesh(fus, fusMat);
  fm.castShadow = true;
  group.add(fm);

  const b = new GeoBuilder();
  const glass = new GeoBuilder();
  const dark = 0x1d2228;
  const grey = 0x8f98a3;
  // livery: belly band + cheat lines
  const cyl = (r: number, len: number, t0: number, tl: number) => new THREE.CylinderGeometry(r, r, len, 40, 1, true, t0, tl).rotateX(Math.PI / 2);
  b.add(cyl(R + 0.015, 13.0, -(Math.PI / 2 - 0.5), 2 * (Math.PI / 2 - 0.5)), accent, { pos: [0, -0.0, 1.5] });
  const dFlag = [0.27, 0.38];
  const flagCols = [0xe1263b, 0x1c9a3e];
  for (let i = 0; i < 2; i++) {
    const d = dFlag[i];
    b.add(cyl(R + 0.02, 13.0, Math.PI / 2 - d - 0.055, 0.11), flagCols[i], { pos: [0, 0, 1.5] });
    b.add(cyl(R + 0.02, 13.0, -(Math.PI / 2 - d) - 0.055, 0.11), flagCols[i], { pos: [0, 0, 1.5] });
  }
  // cockpit windows
  const faceAt = (geo: THREE.BufferGeometry, p: THREE.Vector3, n: THREE.Vector3, builder: GeoBuilder, col: number) => {
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    builder.add(geo, col, { pos: [p.x, p.y, p.z], rot: [e.x, e.y, e.z] });
  };
  for (const s of [-1, 1]) {
    faceAt(new THREE.BoxGeometry(1.0, 0.62, 0.08), new THREE.Vector3(s * 1.05, 1.45, 14.2), new THREE.Vector3(s * 0.55, 0.78, 0.4), glass, 0x0a1118);
    faceAt(new THREE.BoxGeometry(0.75, 0.6, 0.08), new THREE.Vector3(s * 1.5, 0.95, 14.0), new THREE.Vector3(s * 0.85, 0.35, 0.28), glass, 0x0a1118);
    faceAt(new THREE.BoxGeometry(0.5, 0.5, 0.08), new THREE.Vector3(s * 0.32, 1.72, 15.1), new THREE.Vector3(s * 0.2, 0.85, 0.5), glass, 0x0a1118);
    // passenger windows
  }
  const tilt = Math.asin(0.9 / R);
  for (let z = -4.6; z <= 9.4; z += 1.75) {
    for (const s of [-1, 1]) {
      b.box(0.14, 0.44, 0.78, 0x0b1218, { pos: [s * Math.sqrt(R * R - 0.81) * 0.995, 0.9, z], rot: [0, 0, s * tilt] });
      b.box(0.16, 0.5, 0.86, 0xc7ccd2, { pos: [s * Math.sqrt(R * R - 0.81) * 0.99, 0.9, z], rot: [0, 0, s * tilt] });
    }
  }
  // doors / panel lines
  for (const s of [-1, 1]) {
    b.box(0.04, 1.8, 0.05, grey, { pos: [s * 2.55, 0.1, 10.3], rot: [0, 0, 0] });
  }
  // radome + nose gear doors
  b.add(new THREE.SphereGeometry(0.42, 14, 10), 0x2a2e33, { pos: [0, 0, 17.0], scale: [1, 1, 1.5] });
  // sponsons
  for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(1, 18, 12), white, { pos: [s * 2.35, -1.0, 0.8], scale: [0.85, 0.85, 4.2] });
  // wing root fairing
  for (const s of [-1, 1]) b.add(new THREE.SphereGeometry(1, 18, 12), white, { pos: [s * 2.2, 1.95, 0.5], scale: [1.6, 0.75, 3.8] });
  // wings
  const wing = (s: number) => wingGeo(s, 21, 6, 2.6, 1.8, 0.36);
  for (const s of [-1, 1]) {
    b.add(wing(s), 0xdfe3e8, { pos: [0, 1.62, 0.6] });
    // leading-edge dark de-icing strip
    b.box(0.5, 0.02, 0.35, dark, { pos: [s * 15, 1.98, 1.5] });
    // flaps
    b.box(7, 0.04, 0.9, 0xbfc5cc, { pos: [s * 6.5, 1.84, -1.65], rot: [0, 0, 0] });
    // winglet-ish tip
    b.box(0.1, 0.9, 1.2, accent, { pos: [s * 21.0, 2.05, -0.6], rot: [0, 0, s * 0.15] });
  }
  // horizontal stab
  for (const s of [-1, 1]) {
    const st = wingGeo(s, 7.2, 3.6, 1.5, 2.0, 0.22);
    b.add(st, 0xdfe3e8, { pos: [0, 1.1, -14.6] });
  }
  // vertical fin
  const fin = new THREE.Shape();
  fin.moveTo(0, 0);
  fin.lineTo(7, 0);
  fin.lineTo(3.7, 8.1);
  fin.lineTo(0.5, 8.1);
  fin.closePath();
  const finG = new THREE.ExtrudeGeometry(fin, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.04, bevelSegments: 1 });
  finG.rotateY(-Math.PI / 2);
  finG.translate(0.15, 1.35, -16.4);
  b.add(finG, accent);
  // fin cap + rudder line
  b.box(0.34, 0.3, 3.4, 0xdfe3e8, { pos: [0, 9.5, -14.35] });
  // engines
  const props: THREE.Group[] = [];
  const nacelle = new THREE.CapsuleGeometry(0.62, 3.3, 8, 18);
  const xs = [7.0, 13.6];
  const spinnerGeo = new THREE.ConeGeometry(0.34, 1.0, 14);
  const bladeGeo = new THREE.BoxGeometry(0.34, 2.9, 0.06);
  const bladeM = vertexMat({ roughness: 0.5, metalness: 0.3 });
  const bladeB = new GeoBuilder();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    bladeB.add(bladeGeo.clone(), 0x20252b, { pos: [Math.sin(a) * 1.45 * -1, Math.cos(a) * 1.45, 0], rot: [0, 0.28, a] });
    bladeB.box(0.2, 0.18, 0.07, 0xe8c030, { pos: [Math.sin(a) * -2.7, Math.cos(a) * 2.7, 0.0], rot: [0, 0, a] });
  }
  const bladeMergedGeo = bladeB.build();
  const discGeo = new THREE.CircleGeometry(2.95, 36);
  const discMat = new THREE.MeshBasicMaterial({ color: 0x9aa3ac, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const swept = (xAbs: number) => 3.6 - 1.8 * (xAbs / 21);
  for (const s of [-1, 1]) {
    for (const xa of xs) {
      const le = swept(xa) - 0.2;
      const x = s * xa;
      b.add(nacelle.clone().rotateX(Math.PI / 2), 0xe3e7ec, { pos: [x, 0.88, le] });
      b.add(new THREE.CylinderGeometry(0.64, 0.64, 0.1, 18).rotateX(Math.PI / 2), dark, { pos: [x, 0.88, le + 2.2] });
      b.add(spinnerGeo.clone().rotateX(Math.PI / 2), 0xcfd5db, { pos: [x, 0.88, le + 2.75] });
      b.box(0.3, 0.9, 2.4, 0xcfd5db, { pos: [x, 1.4, le - 0.5] });
      // exhaust stub
      b.add(new THREE.CylinderGeometry(0.1, 0.12, 0.5, 8).rotateZ(Math.PI / 2), 0x4a4f55, { pos: [x + s * 0.64, 0.7, le - 0.7] });
      const pg = new THREE.Group();
      pg.position.set(x, 0.88, le + 2.3);
      const bm = new THREE.Mesh(bladeMergedGeo, bladeM);
      pg.add(bm);
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.z = 0.02;
      pg.add(disc);
      group.add(pg);
      props.push(pg);
    }
  }
  const body = new THREE.Mesh(b.build(), vertexMat({ roughness: 0.35, metalness: 0.5 }));
  body.castShadow = true;
  group.add(body);
  const gm = new THREE.Mesh(glass.build(), new THREE.MeshStandardMaterial({ color: 0x0a1118, roughness: 0.05, metalness: 0.9 }));
  group.add(gm);

  // fin flags + text
  if (!sharedFlag) sharedFlag = flagTexture();
  const flagMat = new THREE.MeshStandardMaterial({ map: sharedFlag, roughness: 0.6 });
  const textTex = textTexture(label, "#16346e");
  const textMat = new THREE.MeshBasicMaterial({ map: textTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const finLabel = textTexture("MG", "#ffffff");
  const finMat = new THREE.MeshBasicMaterial({ map: finLabel, transparent: true, depthWrite: false });
  for (const s of [-1, 1]) {
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.8), flagMat);
    flag.position.set(s * 0.2, 4.7, -13.55);
    flag.rotation.y = s * (Math.PI / 2);
    group.add(flag);
    const t = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 1.3), textMat);
    t.position.set(s * (R + 0.04), 0.02, -0.2 + 0.0);
    t.rotation.y = s * (Math.PI / 2);
    group.add(t);
    const f2 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.28), finMat);
    f2.position.set(s * 0.2, 7.0, -14.1);
    f2.rotation.y = s * (Math.PI / 2);
    group.add(f2);
  }

  // nav lights
  const nav: THREE.Mesh[] = [];
  const strobes: THREE.Mesh[] = [];
  const mkLight = (c: number, p: [number, number, number], r = 0.2) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(...p);
    group.add(m);
    return m;
  };
  nav.push(mkLight(0xff2222, [21.1, 1.8, -0.2]));
  nav.push(mkLight(0x22ff55, [-21.1, 1.8, -0.2]));
  strobes.push(mkLight(0xffffff, [0, 9.7, -14.8], 0.24));
  strobes.push(mkLight(0xff3030, [0, -2.55, 2.0], 0.22));
  strobes.push(mkLight(0xffffff, [21.1, 1.8, -1.6], 0.16));
  strobes.push(mkLight(0xffffff, [-21.1, 1.8, -1.6], 0.16));
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { group, props, strobes, nav, length: 34 };
}
