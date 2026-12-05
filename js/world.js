import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ZONES, PATH } from "./data.js";
import { makeLabel, canvasTexture } from "./util.js";

/*
 * A sunny Islamabad residential street of Spanish / Mughal villas (white stucco, terracotta
 * roofs, arched windows, iron balconies, jaali screens, palms and bougainvillea) that ends
 * at Abdullah's safehouse villa. Projects sit along the street; career and contact are inside.
 */

const C = {
  skyTop: new THREE.Color("#9EC3E0"), skyMid: new THREE.Color("#D6E6F2"), horizon: new THREE.Color("#F4E4C9"),
  fog: new THREE.Color("#E9E3D3"),
  asphalt: "#8E8F90", sidewalk: "#E2D9C8", curb: "#CFC4B0", grass: "#9DB878", ground: "#CDBF9F",
  stucco: ["#F4EEE2", "#EFE5D3", "#F7F2E8", "#EDE0CB"], terracotta: "#C2653D",
  iron: "#2A2B2C", wood: "#5B3A26", tile: "#B9643F",
};

let rand = mulberry32(7);
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = (a, b) => a + (b - a) * rand();
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
function add(parent, mesh, { cast = true, receive = true } = {}) { mesh.castShadow = cast; mesh.receiveShadow = receive; parent.add(mesh); return mesh; }
function box(w, h, d, mat, x, y, z, parent, opts) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return add(parent, m, opts); }
function flat(w, d, mat, x, y, z, parent) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); return add(parent, m, { cast: false }); }
const ironMat = (tex) => new THREE.MeshStandardMaterial({ map: tex.railing, color: C.iron, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5 });

export function buildWorld(scene, { quality }) {
  rand = mulberry32(7);
  const world = { coronas: [], colliders: [], occluders: [], mapShapes: [], update: null };
  const tex = makeTextures();

  scene.background = C.skyMid.clone();
  scene.fog = new THREE.Fog(C.fog, 60, 300);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: C.skyTop }, mid: { value: C.skyMid }, hor: { value: C.horizon }, sunDir: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; varying vec3 vDir;
      void main(){ float h = vDir.y; vec3 c = mix(hor, mid, smoothstep(-0.02, 0.2, h)); c = mix(c, top, smoothstep(0.2, 0.8, h));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0); c += vec3(1.0, 0.93, 0.8) * (pow(s, 600.0) * 0.9 + pow(s, 10.0) * 0.14);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat); sky.renderOrder = -10; scene.add(sky);

  scene.add(new THREE.HemisphereLight("#E6F0F8", "#CDB894", 1.3));
  const sun = new THREE.DirectionalLight("#FFE3BE", 2.7);
  sun.castShadow = true;
  const sm = quality === "high" ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 160 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const sunOffset = new THREE.Vector3(36, 54, 28);
  skyMat.uniforms.sunDir.value.copy(sunOffset).normalize();
  world.followSun = (target) => { sun.position.copy(target).add(sunOffset); sun.target.position.copy(target); };

  const streetStart = PATH.start + 40, streetEnd = PATH.gateZ;
  const len = streetStart - streetEnd, midZ = (streetStart + streetEnd) / 2;

  // Ground, road, sidewalks, grass verges
  flat(700, 700, std(C.ground, { roughness: 1 }), 0, -0.02, -90, scene);
  flat(9, len, std(C.asphalt, { map: tex.asphalt(len), roughness: 0.92 }), 0, 0, midZ, scene);
  for (const s of [-1, 1]) {
    box(2.6, 0.16, len, std(C.sidewalk, { map: tex.paving(len) }), s * 5.8, 0.08, midZ, scene, { cast: false });
    box(0.25, 0.2, len, std(C.curb), s * 4.55, 0.1, midZ, scene, { cast: false });
    flat(1.2, len, std(C.grass, { roughness: 1 }), s * 7.75, 0.012, midZ, scene);
  }
  const dashGeo = new THREE.PlaneGeometry(0.14, 1.8); dashGeo.rotateX(-Math.PI / 2);
  const dashes = new THREE.InstancedMesh(dashGeo, std("#F4F0E6"), 80); let di = 0; const m4 = new THREE.Matrix4();
  for (let z = streetStart; z > streetEnd + 4 && di < 80; z -= 4.5) { m4.makeTranslation(0, 0.011, z); dashes.setMatrixAt(di++, m4); }
  dashes.count = di; scene.add(dashes);

  const palmGeo = makePalmGeometries(tex);

  // Villas on both sides of the street
  for (const side of [-1, 1]) {
    let z = streetStart - 4, k = 0;
    while (z > streetEnd + 8) {
      const plotLen = r(19, 24);
      villa(scene, tex, palmGeo, side, z - plotLen / 2, plotLen, k++ + (side > 0 ? 50 : 0), world);
      z -= plotLen;
    }
    world.mapShapes.unshift({ x0: side * 8.4, z0: streetStart, x1: side * 40, z1: streetEnd, color: "#D3DCC4" });
  }
  world.mapShapes.unshift(
    { x0: -7, z0: streetStart, x1: 7, z1: streetEnd, color: "#F2F0EA" },
    { x0: -4.5, z0: streetStart, x1: 4.5, z1: streetEnd, color: "#A5ABB1" },
  );

  // Street palms and lanterns
  for (let z = streetStart - 6; z > streetEnd + 6; z -= 13) for (const s of [-1, 1]) {
    if (ZONES.some((zn) => Math.abs(zn.z - z) < 4)) continue;
    palm(scene, palmGeo, s * 6.6, z + r(-1.5, 1.5), r(5.5, 7.5));
  }
  const lampMat = std("#3B3D40", { metalness: 0.6, roughness: 0.4 });
  const lanternMat = std("#F6E7C6", { emissive: "#F3D9A0", emissiveIntensity: 0.25 });
  for (let z = streetStart - 12; z > streetEnd + 6; z -= 26) for (const s of [-1, 1]) {
    box(0.1, 4.2, 0.1, lampMat, s * 4.95, 2.26, z, scene);
    box(0.32, 0.45, 0.32, lanternMat, s * 4.95, 4.45, z, scene, { cast: false });
    box(0.42, 0.06, 0.42, lampMat, s * 4.95, 4.7, z, scene);
  }

  // Margalla Hills
  for (const rg of [{ z: -330, y: 54, amp: 28, color: "#98AEA0", seed: 3 }, { z: -390, y: 78, amp: 36, color: "#AEC1B8", seed: 11 }, { z: -450, y: 100, amp: 40, color: "#C2D0CB", seed: 19 }]) scene.add(ridge(rg));
  for (const s of [-1, 1]) { const m = ridge({ z: 0, y: 34, amp: 18, color: "#B9C8BE", seed: s > 0 ? 5 : 8, width: 500 }); m.rotation.y = s * Math.PI / 2; m.position.set(s * 180, 0, -90); scene.add(m); }

  safehouse(scene, tex, world, palmGeo);

  // Zone markers
  for (const zn of ZONES) {
    const inside = zn.z < PATH.houseFront;
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(inside ? 2.3 : 3.6, 48), std(inside ? "#C9B79C" : "#BDB4A4", { roughness: 0.9 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, inside ? 0.025 : 0.006, zn.z); add(scene, plaza, { cast: false });
    const corona = makeCorona(zn.color); corona.position.set(0, inside ? 0.02 : 0, zn.z); scene.add(corona);
    const tag = makeLabel(zn.blip, { bg: zn.color, fg: zn.kind === "mission" || zn.kind === "side" ? "#1E2A36" : "#FBFAF7", height: 0.42, size: 72, weight: 800 });
    tag.position.set(0, 3.1, zn.z); scene.add(tag);
    world.coronas.push({ zone: zn, corona, tag });
  }

  world.update = (t, playerPos) => {
    for (const c of world.coronas) {
      const near = Math.abs(playerPos.z - c.zone.z) + Math.abs(playerPos.x) < 2.0;
      const u = c.corona.userData.beam.material.uniforms;
      u.time.value = t;
      u.strength.value += ((near ? 0 : 1) - u.strength.value) * 0.08;
      c.corona.userData.ring.rotation.z = t * 0.4;
      c.tag.position.y = 3.1 + Math.sin(t * 1.6 + c.zone.z) * 0.06;
    }
  };

  // Keep Abdullah on the street, in the front garden, or inside the rooms
  world.clampToBounds = (p) => {
    const lim = p.z > PATH.gateZ + 0.3 ? 6.6 : 8.3;
    p.x = Math.max(-lim, Math.min(lim, p.x));
    p.z = Math.max(PATH.houseBack + 0.7, Math.min(PATH.start + 30, p.z));
    for (const b of world.colliders) {
      const x0 = b.x0 - 0.35, x1 = b.x1 + 0.35, z0 = b.z0 - 0.35, z1 = b.z1 + 0.35;
      if (p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) {
        const dl = p.x - x0, dr = x1 - p.x, dn = p.z - z0, df = z1 - p.z, m = Math.min(dl, dr, dn, df);
        if (m === dl) p.x = x0; else if (m === dr) p.x = x1; else if (m === dn) p.z = z0; else p.z = z1;
      }
    }
  };
  return world;
}

/* ------------------------------------------------------------------ villas */
function villa(scene, tex, palmGeo, side, zc, plotLen, seed, world) {
  const g = new THREE.Group(); scene.add(g);
  const wallX = side * 8.4;
  const stucco = C.stucco[seed % C.stucco.length];
  const wallMat = std(stucco, { map: tex.stucco });
  const capMat = std(C.terracotta);
  const gateZ = zc + r(-3, 3), gap = 3.2;
  for (const [a, b] of [[zc + plotLen / 2, gateZ + gap / 2], [gateZ - gap / 2, zc - plotLen / 2]]) {
    const L = a - b; if (L <= 0.2) continue;
    box(0.35, 1.25, L, wallMat, wallX, 0.62, (a + b) / 2, g);
    box(0.5, 0.12, L, capMat, wallX, 1.3, (a + b) / 2, g);
    if (rand() > 0.35) {
      const bou = new THREE.Mesh(tex.bougainvillea, std(rand() > 0.5 ? "#C2307A" : "#D2477F", { roughness: 0.9, flatShading: true }));
      bou.position.set(wallX + side * 0.05, 1.35, b + r(0.5, Math.max(0.6, L - 0.5))); bou.scale.set(1, 1, r(0.8, 1.6)); add(g, bou);
    }
  }
  for (const s of [-1, 1]) box(0.5, 1.6, 0.5, wallMat, wallX, 0.8, gateZ + s * (gap / 2 + 0.25), g);
  const gate = new THREE.Mesh(new THREE.PlaneGeometry(gap, 1.3), ironMat(tex));
  gate.rotation.y = Math.PI / 2; gate.position.set(wallX, 0.7, gateZ); add(g, gate);
  flat(30, plotLen - 0.4, std(C.grass, { roughness: 1 }), side * 23.6, 0.01, zc, g);
  flat(6, gap, std("#D9CDB6", { map: tex.paving(4) }), side * 11.5, 0.015, gateZ, g);

  const w = r(11, 15), d = r(10, 12), floors = rand() > 0.25 ? 2 : 1, fh = 3.4, h = fh * floors;
  const hx = side * (14 + d / 2 + r(0, 2)), hz = zc + r(-2, 2);
  const fTex = tex.facade.clone(); fTex.needsUpdate = true; fTex.wrapS = fTex.wrapT = THREE.RepeatWrapping; fTex.repeat.set(Math.max(2, Math.round(w / 3)), floors);
  const sTex = fTex.clone(); sTex.needsUpdate = true; sTex.repeat.set(Math.max(2, Math.round(d / 3)), floors);
  const fMat = std(stucco, { map: fTex }), sMat = std(stucco, { map: sTex });
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z. The street-facing face is the one toward x = 0.
  const body = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), side > 0 ? [sMat, fMat, wallMat, wallMat, sMat, sMat] : [fMat, sMat, wallMat, wallMat, sMat, sMat]);
  body.position.set(hx, h / 2, hz); add(g, body);
  const roof = new THREE.Mesh(hipRoof(d + 1.2, w + 1.2, 2.4), std(C.terracotta, { map: tex.roofTiles, flatShading: true, roughness: 0.75 }));
  roof.position.set(hx, h, hz); add(g, roof);
  box(d + 0.5, 0.22, w + 0.5, std("#E6DBC7"), hx, h - 0.05, hz, g);
  const faceX = hx - side * (d / 2);
  if (floors === 2) {
    const bw = Math.min(5, w * 0.45), bz = hz + r(-w / 5, w / 5);
    box(1.4, 0.18, bw, std("#E9DFCC"), faceX - side * 0.7, fh, bz, g);
    const rail = new THREE.Mesh(new THREE.PlaneGeometry(bw, 1.0), ironMat(tex));
    rail.rotation.y = Math.PI / 2; rail.position.set(faceX - side * 1.38, fh + 0.6, bz); add(g, rail);
  }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), std(C.wood, { map: tex.door }));
  door.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; door.position.set(faceX - side * 0.02, 1.3, hz); add(g, door, { cast: false });
  if (rand() > 0.4) {
    const j = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.4), new THREE.MeshStandardMaterial({ map: tex.jaaliStone, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 }));
    j.rotation.y = door.rotation.y; j.position.set(faceX - side * 0.03, 1.3, hz + (rand() > 0.5 ? 2 : -2)); add(g, j, { cast: false });
  }
  for (let i = 0; i < 2; i++) if (rand() > 0.3) palm(g, palmGeo, side * r(10, 12.5), zc + r(-plotLen / 2 + 2, plotLen / 2 - 2), r(5, 8));
  world.mapShapes.push({ x0: hx - d / 2, z0: hz + w / 2, x1: hx + d / 2, z1: hz - w / 2, color: "#EADFCB" });
}

function hipRoof(w, d, h) {
  const hw = w / 2, hd = d / 2, alongZ = d >= w;
  const R0 = alongZ ? [0, h, -(hd - hw)] : [-(hw - hd), h, 0], R1 = alongZ ? [0, h, hd - hw] : [hw - hd, h, 0];
  const A = [-hw, 0, -hd], B = [hw, 0, -hd], Cc = [hw, 0, hd], D = [-hw, 0, hd];
  const tris = alongZ
    ? [[A, B, R0], [B, Cc, R1], [B, R1, R0], [Cc, D, R1], [D, A, R0], [D, R0, R1]]
    : [[A, B, R1], [A, R1, R0], [B, Cc, R1], [Cc, D, R0], [Cc, R0, R1], [D, A, R0]];
  const pos = [], uv = [];
  for (const t of tris) {
    // orient each triangle so its normal points up and away from the centre
    const [p0, p1, p2] = t;
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    const ny = e1[2] * e2[0] - e1[0] * e2[2];
    const tri = ny >= 0 ? [p0, p1, p2] : [p0, p2, p1];
    for (const p of tri) { pos.push(...p); uv.push((p[0] + p[2]) * 0.35, p[1] * 1.6); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ palms */
function makePalmGeometries(tex) {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.15, 2, 0), new THREE.Vector3(0.45, 4, 0), new THREE.Vector3(0.7, 6, 0)]);
  const trunk = new THREE.TubeGeometry(curve, 16, 0.17, 7, false);
  const leaves = [];
  for (let i = 0; i < 10; i++) {
    const leaf = new THREE.PlaneGeometry(0.8, 3.0, 1, 8);
    const p = leaf.attributes.position;
    for (let v = 0; v < p.count; v++) { const y = p.getY(v) + 1.5; p.setXYZ(v, p.getX(v), y * 0.55 - y * y * 0.16, -y * 0.85); }
    leaf.rotateY((i / 10) * Math.PI * 2 + (i % 2) * 0.25);
    leaves.push(leaf);
  }
  const crown = mergeGeometries(leaves); crown.translate(0.7, 6, 0);
  return {
    trunk, crown,
    trunkMat: std("#8E7458", { map: tex.palmTrunk }),
    crownMat: new THREE.MeshStandardMaterial({ map: tex.palmLeaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 }),
  };
}
function palm(parent, geo, x, z, height) {
  const g = new THREE.Group();
  add(g, new THREE.Mesh(geo.trunk, geo.trunkMat));
  add(g, new THREE.Mesh(geo.crown, geo.crownMat), { cast: true, receive: false });
  g.scale.setScalar(height / 6);
  g.position.set(x, 0.16, z); g.rotation.y = rand() * Math.PI * 2;
  parent.add(g);
}

/* ------------------------------------------------------------------ safehouse */
function safehouse(scene, tex, world, palmGeo) {
  const g = new THREE.Group(); scene.add(g);
  const G = PATH.gateZ, F = PATH.houseFront, P = PATH.partition, B = PATH.houseBack, H = 6.2, W = 18;
  const stucco = std("#F6F0E4", { map: tex.stucco });
  const inner = std("#F3EADB", { map: tex.stucco });
  const cap = std(C.terracotta);

  // front garden wall across the end of the street, with the iron gate swung open
  for (const s of [-1, 1]) {
    const L = W / 2 - 2.6, cx = s * (2.6 + L / 2);
    box(L, 1.4, 0.4, stucco, cx, 0.7, G, g);
    box(L + 0.1, 0.12, 0.55, cap, cx, 1.46, G, g);
    box(0.6, 2.0, 0.6, stucco, s * 2.6, 1.0, G, g);
    world.colliders.push({ x0: s > 0 ? 2.3 : -W / 2, x1: s > 0 ? W / 2 : -2.3, z0: G - 0.25, z1: G + 0.25 });
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.6), ironMat(tex));
    leaf.geometry.translate(-s * 1.15, 0, 0);
    leaf.position.set(s * 2.3, 0.85, G); leaf.rotation.y = s * -1.25; add(g, leaf);
  }
  flat(W, G - F, std(C.grass, { roughness: 1 }), 0, 0.01, (G + F) / 2, g);
  flat(3.2, G - F, std("#C9744C", { map: tex.floorTiles(2.5, 6) }), 0, 0.02, (G + F) / 2, g);
  for (const s of [-1, 1]) { palm(g, palmGeo, s * 6.5, F + 3.5, 7.5); urn(g, s * 2.4, F + 0.9); }

  // front wall with a real arched doorway, glass panels and upper windows (extruded shapes)
  const frontShape = rectShape(-W / 2, 0, W / 2, H);
  frontShape.holes.push(archPath(0, 0, 3.0, 3.6));
  for (const s of [-1, 1]) frontShape.holes.push(rectPath(s * 2.6 - 0.45, 0.6, s * 2.6 + 0.45, 3.3));
  for (const s of [-1, 1]) frontShape.holes.push(archPath(s * 6.0, 3.9, 1.6, 1.8));
  const front = extrude(frontShape, 0.35, stucco); front.position.z = F + 0.35; add(g, front);
  world.occluders.push(front);
  world.colliders.push({ x0: -W / 2, x1: -1.55, z0: F, z1: F + 0.35 }, { x0: 1.55, x1: W / 2, z0: F, z1: F + 0.35 });
  for (const s of [-1, 1]) {
    for (const zz of [F + 0.36, F - 0.01]) {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.7), new THREE.MeshStandardMaterial({ map: tex.stainedGlass, emissive: "#FFFFFF", emissiveIntensity: 0.25, emissiveMap: tex.stainedGlass, roughness: 0.3, side: THREE.DoubleSide }));
      glass.position.set(s * 2.6, 1.95, zz); add(g, glass, { cast: false });
    }
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), new THREE.MeshStandardMaterial({ map: tex.windowGlass, roughness: 0.2, metalness: 0.2, side: THREE.DoubleSide }));
    win.position.set(s * 6.0, 4.8, F + 0.17); add(g, win, { cast: false });
  }
  for (const s of [-1, 1]) {
    const leafG = new THREE.BoxGeometry(1.5, 3.0, 0.08); leafG.translate(-s * 0.75, 1.5, 0);
    const leaf = new THREE.Mesh(leafG, std(C.wood, { map: tex.door })); leaf.position.set(s * 1.5, 0, F - 0.05); leaf.rotation.y = s * 1.35; add(g, leaf);
  }
  box(3.8, 0.18, 1.6, std("#E9DECB"), 0, 0.09, F + 1.15, g, { cast: false });

  // side and back walls, with window openings showing daylight
  for (const s of [-1, 1]) {
    const shape = rectShape(B, 0, F, H);
    for (const wz of [F - 4.8, F - 11.8, B + 5.2]) shape.holes.push(rectPath(wz - 1.2, 1.0, wz + 1.2, 3.4));
    const wall = extrude(shape, 0.35, stucco);
    // shape x runs along world z: rotate so +shapeX = -worldZ... use -90deg about y for both, then mirror position
    wall.rotation.y = -Math.PI / 2; wall.position.x = s > 0 ? W / 2 : -W / 2 - 0.35;
    add(g, wall); world.occluders.push(wall);
    for (const wz of [F - 4.8, F - 11.8, B + 5.2]) {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: tex.windowGlass, side: THREE.DoubleSide }));
      glow.rotation.y = Math.PI / 2; glow.position.set(s * (W / 2 + 0.17), 2.2, wz); add(g, glow, { cast: false });
    }
  }
  box(W + 0.7, H, 0.35, inner, 0, H / 2, B - 0.17, g);
  const roof = new THREE.Mesh(hipRoof(W + 1.6, F - B + 1.6, 3.4), std(C.terracotta, { map: tex.roofTiles, flatShading: true, roughness: 0.75 }));
  roof.position.set(0, H, (F + B) / 2); add(g, roof);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, F - B), std("#F4ECDD"));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.set(0, H - 0.01, (F + B) / 2); add(g, ceiling);
  for (let z = F - 2; z > B; z -= 2.6) box(W, 0.25, 0.22, std(C.wood, { roughness: 0.7 }), 0, H - 0.14, z, g, { cast: false });

  // terracotta tile floor and a red rug in the hall
  flat(W, F - B, std(C.tile, { map: tex.floorTiles(W / 1.2, (F - B) / 1.2), roughness: 0.6 }), 0, 0.02, (F + B) / 2, g);
  flat(4.4, 6.5, std("#9E2D24", { map: tex.rug, roughness: 0.95 }), 0, 0.03, F - 13.2, g);

  // partition with an arched doorway, flanked by backlit jaali screens
  const partShape = rectShape(-W / 2, 0, W / 2, H);
  partShape.holes.push(archPath(0, 0, 3.2, 3.8));
  const part = extrude(partShape, 0.3, inner); part.position.z = P + 0.15; add(g, part);
  world.occluders.push(part);
  world.colliders.push({ x0: -W / 2, x1: -1.6, z0: P - 0.15, z1: P + 0.15 }, { x0: 1.6, x1: W / 2, z0: P - 0.15, z1: P + 0.15 });
  for (const s of [-1, 1]) for (const face of [1, -1]) {
    const j = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.2), new THREE.MeshStandardMaterial({ map: tex.jaaliWood, emissive: "#E2C27A", emissiveIntensity: 0.55, emissiveMap: tex.jaaliGlow, roughness: 0.6 }));
    j.position.set(s * 3.1, 1.95, P + face * 0.17); if (face < 0) j.rotation.y = Math.PI; add(g, j, { cast: false });
  }

  // staircase along the left wall to a gallery with an iron railing
  const steps = 15, rise = 3.4 / steps, run = 0.42;
  const tread = std("#F1E8D8"), riser = std("#F1E8D8", { map: tex.riserTile });
  for (let i = 0; i < steps; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(1.8, rise * (i + 1), run), [tread, tread, tread, tread, riser, tread]);
    s.position.set(-W / 2 + 1.25, (rise * (i + 1)) / 2, F - 2.2 - i * run); add(g, s);
  }
  const galleryZ0 = F - 2.2 - steps * run + run / 2;
  box(3.4, 0.25, galleryZ0 - P, std("#EFE5D2"), -W / 2 + 2.05, 3.4 - 0.12, (galleryZ0 + P) / 2, g);
  const stairLen = Math.hypot(steps * run, 3.4);
  const stairRail = new THREE.Mesh(new THREE.PlaneGeometry(stairLen, 0.95), ironMat(tex));
  stairRail.rotation.order = "YXZ"; stairRail.rotation.set(0, Math.PI / 2, 0);
  stairRail.rotateZ(-Math.atan2(3.4, steps * run));
  stairRail.position.set(-W / 2 + 2.15, 1.7 + 0.55, F - 2.2 - (steps * run) / 2 + run / 2); add(g, stairRail);
  const galRail = new THREE.Mesh(new THREE.PlaneGeometry(galleryZ0 - P, 0.95), ironMat(tex));
  galRail.rotation.y = Math.PI / 2; galRail.position.set(-W / 2 + 3.75, 3.4 + 0.5, (galleryZ0 + P) / 2); add(g, galRail);
  world.colliders.push({ x0: -W / 2, x1: -W / 2 + 2.2, z0: P, z1: F - 1.9 });

  // hall furniture
  box(0.5, 0.85, 1.8, std(C.wood, { roughness: 0.6 }), W / 2 - 0.6, 0.43, F - 8, g);
  world.colliders.push({ x0: W / 2 - 0.9, x1: W / 2, z0: F - 9, z1: F - 7 });
  lamp(g, W / 2 - 0.6, 0.86, F - 8.5);
  painting(g, tex.painting, W / 2 - 0.05, 2.5, F - 8, -Math.PI / 2, 2.4, 1.5);
  for (const [x, z] of [[W / 2 - 1, F - 1.2], [-3.9, P + 0.9], [3.9, P + 0.9]]) pottedPlant(g, x, z);

  // lounge
  const fabric = std("#E9E1D3", { roughness: 1 });
  box(4.2, 0.45, 1.0, fabric, -4.6, 0.32, B + 1.3, g); box(4.2, 0.8, 0.25, fabric, -4.6, 0.75, B + 0.85, g);
  box(1.0, 0.45, 2.6, fabric, -7.0, 0.32, B + 2.6, g);
  for (const [x, z] of [[-6.2, B + 1.2], [-3.1, B + 1.2]]) box(0.5, 0.18, 0.5, std("#C9A56A"), x, 0.62, z, g, { cast: false });
  world.colliders.push({ x0: -7.6, x1: -2.4, z0: B, z1: B + 1.9 }, { x0: -7.6, x1: -6.4, z0: B, z1: B + 4 });
  box(1.6, 0.4, 0.9, std(C.wood, { roughness: 0.5 }), -4.6, 0.2, B + 3.0, g);
  world.colliders.push({ x0: -5.5, x1: -3.7, z0: B + 2.5, z1: B + 3.5 });
  painting(g, tex.painting, -4.6, 2.7, B + 0.05, 0, 3.0, 1.7);
  pottedPlant(g, 7.6, B + 1); pottedPlant(g, -8, P - 1.2);
  flat(4.6, 3.2, std("#C9B79C", { map: tex.rug2, roughness: 1 }), -4.6, 0.03, B + 2.6, g);

  for (const [x, z] of [[0, F - 6], [0, F - 15], [0, B + 6]]) { const l = new THREE.PointLight("#FFDDB0", 26, 0, 2); l.position.set(x, H - 0.8, z); g.add(l); }

  world.mapShapes.push(
    { x0: -W / 2, z0: G, x1: W / 2, z1: F, color: "#B9CC9A" },
    { x0: -1.6, z0: G, x1: 1.6, z1: F, color: "#D9A07E" },
    { x0: -W / 2 - 0.35, z0: F + 0.35, x1: W / 2 + 0.35, z1: B - 0.35, color: "#8E7A63" },
    { x0: -W / 2, z0: F, x1: W / 2, z1: B, color: "#E6CFB0" },
    { x0: -W / 2, z0: P + 0.15, x1: -1.6, z1: P - 0.15, color: "#8E7A63" },
    { x0: 1.6, z0: P + 0.15, x1: W / 2, z1: P - 0.15, color: "#8E7A63" },
    { x0: -1.5, z0: F + 0.4, x1: 1.5, z1: F - 0.05, color: "#E6CFB0" },
  );
}

function urn(g, x, z) {
  const pts = [[0, 0], [0.32, 0], [0.22, 0.25], [0.3, 0.55], [0.45, 0.9], [0.4, 0.95], [0, 0.95]].map(([a, b]) => new THREE.Vector2(a, b));
  const u = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), std("#EFE6D6")); u.position.set(x, 0.02, z); add(g, u);
  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), std("#7E9F5F", { flatShading: true })); bush.position.set(x, 1.25, z); add(g, bush);
}
function pottedPlant(g, x, z) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.6, 16), std("#B8643E")); pot.position.set(x, 0.32, z); add(g, pot);
  const leaves = [];
  for (let i = 0; i < 7; i++) { const l = new THREE.PlaneGeometry(0.3, 1.3, 1, 4); const p = l.attributes.position; for (let v = 0; v < p.count; v++) { const y = p.getY(v) + 0.65; p.setXYZ(v, p.getX(v), y, y * y * 0.25); } l.rotateY((i / 7) * Math.PI * 2); leaves.push(l); }
  const m = new THREE.Mesh(mergeGeometries(leaves), std("#5E8A4A", { side: THREE.DoubleSide })); m.position.set(x, 0.6, z); add(g, m);
}
function lamp(g, x, y, z) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.5, 12), std("#C9A56A", { metalness: 0.5, roughness: 0.4 })); base.position.set(x, y + 0.25, z); add(g, base);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 0.35, 16, 1, true), std("#F6EBD4", { emissive: "#F6D9A0", emissiveIntensity: 0.6, side: THREE.DoubleSide })); shade.position.set(x, y + 0.65, z); add(g, shade, { cast: false });
}
function painting(g, texture, x, y, z, ry, w, h) {
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.05), std("#3E2A1C")); frame.position.set(x, y, z); frame.rotation.y = ry; add(g, frame, { cast: false });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std("#FFFFFF", { map: texture, roughness: 0.9 })); p.position.set(x + Math.sin(ry) * 0.03, y, z + Math.cos(ry) * 0.03); p.rotation.y = ry; add(g, p, { cast: false });
}

function rectShape(x0, y0, x1, y1) { const s = new THREE.Shape(); s.moveTo(x0, y0); s.lineTo(x1, y0); s.lineTo(x1, y1); s.lineTo(x0, y1); s.closePath(); return s; }
function rectPath(x0, y0, x1, y1) { const p = new THREE.Path(); p.moveTo(x0, y0); p.lineTo(x0, y1); p.lineTo(x1, y1); p.lineTo(x1, y0); p.closePath(); return p; }
function archPath(cx, y0, w, h) {
  const p = new THREE.Path(), r0 = w / 2, spring = y0 + h - r0;
  p.moveTo(cx - r0, y0); p.lineTo(cx - r0, spring); p.absarc(cx, spring, r0, Math.PI, 0, true); p.lineTo(cx + r0, y0); p.closePath();
  return p;
}
function extrude(shape, depth, mat) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 16 });
  geo.translate(0, 0, -depth);
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25);
  return new THREE.Mesh(geo, mat);
}

function makeCorona(color) {
  const g = new THREE.Group(), col = new THREE.Color(color);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.5, 64), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
  const inner = new THREE.Mesh(new THREE.CircleGeometry(1.25, 64), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, toneMapped: false, depthWrite: false }));
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.025;
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { color: { value: col }, time: { value: 0 }, strength: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 color; uniform float time; uniform float strength; varying vec2 vUv;
      void main(){ float a = (1.0 - vUv.y) * 0.42; a *= 0.85 + 0.15 * sin(vUv.y * 18.0 - time * 3.0); gl_FragColor = vec4(color, a * strength); }`,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 2.2, 48, 1, true), beamMat); beam.position.y = 1.1;
  g.add(inner, ring, beam); g.userData = { ring, beam };
  return g;
}

function ridge({ z, y, amp, color, seed, width = 1000 }) {
  const rr = mulberry32(seed), shape = new THREE.Shape(), seg = 90;
  shape.moveTo(-width / 2, -5);
  for (let i = 0; i <= seg; i++) { const u = i / seg; const n = Math.sin(u * 9.1 + seed) * 0.45 + Math.sin(u * 23.7 + seed * 2) * 0.25 + Math.sin(u * 51.3) * 0.08 + (rr() - 0.5) * 0.12; shape.lineTo(-width / 2 + u * width, y + n * amp); }
  shape.lineTo(width / 2, -5); shape.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color, fog: true })); m.position.z = z;
  return m;
}

/* ------------------------------------------------------------------ textures */
function makeTextures() {
  const rep = (t, x, y) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); return t; };
  const noise = (ctx, w, h, n, a) => { const rr = mulberry32(n); for (let i = 0; i < w * h / 40; i++) { const v = rr() > 0.5 ? 255 : 0; ctx.fillStyle = `rgba(${v},${v},${v},${a})`; ctx.fillRect(rr() * w, rr() * h, 2, 2); } };
  const star = (ctx, x, y, s) => { ctx.save(); ctx.translate(x, y); for (const rot of [0, Math.PI / 4]) { ctx.save(); ctx.rotate(rot); ctx.strokeRect(-s, -s, s * 2, s * 2); ctx.restore(); } ctx.restore(); };
  const T = {};
  T.stucco = rep(canvasTexture(256, 256, (ctx, w, h) => { ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h); noise(ctx, w, h, 4, 0.05); }), 1, 1);
  T.asphalt = (len) => rep(canvasTexture(256, 256, (ctx, w, h) => { ctx.fillStyle = "#8E8F90"; ctx.fillRect(0, 0, w, h); noise(ctx, w, h, 2, 0.12); }), 2, len / 5);
  T.paving = (len) => rep(canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#E2D9C8"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "rgba(120,100,80,0.25)"; ctx.lineWidth = 3;
    for (let i = 0; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke(); }
  }), 1, len / 2.5);
  T.facade = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h); noise(ctx, w, h, 9, 0.04);
    const x = 78, y = 50, ww = 100, hh = 150, rr = ww / 2;
    ctx.fillStyle = "#E7DCCB"; ctx.beginPath(); ctx.moveTo(x - 10, y + hh + 6); ctx.lineTo(x - 10, y + rr); ctx.arc(x + rr, y + rr, rr + 10, Math.PI, 0); ctx.lineTo(x + ww + 10, y + hh + 6); ctx.fill();
    const gr = ctx.createLinearGradient(0, y, 0, y + hh); gr.addColorStop(0, "#9DB5C4"); gr.addColorStop(1, "#4E6573");
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(x, y + hh); ctx.lineTo(x, y + rr); ctx.arc(x + rr, y + rr, rr, Math.PI, 0); ctx.lineTo(x + ww, y + hh); ctx.fill();
    ctx.strokeStyle = "#F5F0E6"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x + rr, y + 4); ctx.lineTo(x + rr, y + hh); ctx.moveTo(x, y + 95); ctx.lineTo(x + ww, y + 95); ctx.stroke();
    ctx.fillStyle = "#3F5B4A"; ctx.fillRect(x - 34, y + 30, 22, hh - 30); ctx.fillRect(x + ww + 12, y + 30, 22, hh - 30);
    ctx.fillStyle = "#D8CBB6"; ctx.fillRect(x - 16, y + hh + 2, ww + 32, 10);
  });
  T.roofTiles = rep(canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#C2653D"; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { ctx.fillStyle = "rgba(90,30,10,0.35)"; ctx.fillRect(0, y + 12, w, 4); for (let x = (y / 16) % 2 ? 0 : 8; x < w; x += 16) { ctx.fillStyle = "rgba(255,200,160,0.12)"; ctx.fillRect(x, y, 6, 12); } }
  }), 1, 1);
  T.railing = canvasTexture(256, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h); ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(w, 6); ctx.moveTo(0, h - 6); ctx.lineTo(w, h - 6); ctx.moveTo(0, h - 30); ctx.lineTo(w, h - 30); ctx.stroke();
    ctx.lineWidth = 4; for (let x = 8; x < w; x += 20) { ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, h - 6); ctx.stroke(); }
    ctx.lineWidth = 3; for (let x = 18; x < w; x += 40) { ctx.beginPath(); ctx.arc(x, 30, 9, 0, Math.PI * 2); ctx.stroke(); }
  });
  T.door = canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = "#6B442B"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#4A2E1C"; ctx.lineWidth = 6;
    for (const [x, y, ww, hh] of [[14, 14, 44, 100], [70, 14, 44, 100], [14, 132, 44, 108], [70, 132, 44, 108]]) ctx.strokeRect(x, y, ww, hh);
    ctx.fillStyle = "#C9A56A"; ctx.fillRect(58, 128, 6, 18);
  });
  T.jaaliStone = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h); ctx.strokeStyle = "#EFE6D4"; ctx.fillStyle = "#EFE6D4"; ctx.lineWidth = 7;
    for (let y = 32; y < h; y += 64) for (let x = 32; x < w; x += 64) { star(ctx, x, y, 18); ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill(); }
    ctx.lineWidth = 12; ctx.strokeRect(6, 6, w - 12, h - 12);
  });
  T.jaaliWood = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = "#E9D19A"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#3D2618"; ctx.fillStyle = "#3D2618"; ctx.lineWidth = 8;
    for (let y = 32; y < h; y += 64) for (let x = 32; x < w; x += 64) { star(ctx, x, y, 18); ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill(); }
    ctx.lineWidth = 14; ctx.strokeRect(6, 6, w - 12, h - 12);
  });
  T.jaaliGlow = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#000000"; ctx.lineWidth = 9;
    for (let y = 32; y < h; y += 64) for (let x = 32; x < w; x += 64) star(ctx, x, y, 18);
    ctx.lineWidth = 14; ctx.strokeRect(6, 6, w - 12, h - 12);
  });
  T.stainedGlass = canvasTexture(128, 384, (ctx, w, h) => {
    ctx.fillStyle = "#2F7A5E"; ctx.fillRect(0, 0, w, h);
    const rr = mulberry32(5); for (let i = 0; i < 60; i++) { ctx.fillStyle = ["#3E9573", "#2A6C55", "#7FB9A0", "#C9A84F"][Math.floor(rr() * 4)]; ctx.fillRect(Math.floor(rr() * 4) * 32, Math.floor(rr() * 12) * 32, 32, 32); }
    ctx.strokeStyle = "#141414"; ctx.lineWidth = 6;
    for (let x = 0; x <= w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y <= h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.lineWidth = 10; ctx.strokeRect(0, 0, w, h);
  });
  T.windowGlass = canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#F6F1E2"); g.addColorStop(1, "#D9E6EC"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#3A3A3A"; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6); ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
  });
  T.floorTiles = (rx, ry) => rep(canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#E6D9C2"; ctx.fillRect(0, 0, w, h);
    const rr = mulberry32(12);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const v = rr() * 18; ctx.fillStyle = `rgb(${186 + v},${100 + v / 2},${64 + v / 3})`; ctx.fillRect(x * 128 + 4, y * 128 + 4, 120, 120); }
    ctx.save(); ctx.translate(128, 128); ctx.rotate(Math.PI / 4); ctx.fillStyle = "#F0E3CB"; ctx.fillRect(-14, -14, 28, 28); ctx.fillStyle = "#3F6E62"; ctx.fillRect(-7, -7, 14, 14); ctx.restore();
  }), rx, ry);
  T.riserTile = rep(canvasTexture(256, 64, (ctx, w, h) => {
    ctx.fillStyle = "#F2E9D8"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#2E4A6B"; ctx.lineWidth = 5;
    for (let x = 0; x < w; x += 64) { star(ctx, x + 32, 32, 16); ctx.fillStyle = "#B8643E"; ctx.beginPath(); ctx.arc(x + 32, 32, 6, 0, Math.PI * 2); ctx.fill(); }
  }), 2, 1);
  T.rug = canvasTexture(256, 384, (ctx, w, h) => {
    ctx.fillStyle = "#9E2D24"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#E3C27F"; ctx.lineWidth = 10; ctx.strokeRect(14, 14, w - 28, h - 28); ctx.lineWidth = 4; ctx.strokeRect(32, 32, w - 64, h - 64);
    ctx.save(); ctx.translate(w / 2, h / 2); ctx.rotate(Math.PI / 4); ctx.fillStyle = "#1F3A5A"; ctx.fillRect(-60, -60, 120, 120); ctx.fillStyle = "#E3C27F"; ctx.fillRect(-26, -26, 52, 52); ctx.restore();
    ctx.fillStyle = "#E3C27F"; for (let y = 60; y < h - 40; y += 40) for (const x of [52, w - 52]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); }
  });
  T.rug2 = canvasTexture(256, 160, (ctx, w, h) => { ctx.fillStyle = "#CDBB9F"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#8A6A4A"; ctx.lineWidth = 6; ctx.strokeRect(12, 12, w - 24, h - 24); ctx.strokeStyle = "rgba(138,106,74,0.35)"; ctx.lineWidth = 3; for (let x = 30; x < w - 20; x += 22) { ctx.beginPath(); ctx.moveTo(x, 24); ctx.lineTo(x, h - 24); ctx.stroke(); } });
  T.painting = canvasTexture(384, 224, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#F3D9AE"); g.addColorStop(1, "#E9B988"); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const ridgeLine = (yb, amp, col, seed) => { const rr = mulberry32(seed); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, h); for (let x = 0; x <= w; x += 8) ctx.lineTo(x, yb + Math.sin(x * 0.02 + seed) * amp + Math.sin(x * 0.07) * amp * 0.3 + rr() * 3); ctx.lineTo(w, h); ctx.fill(); };
    ridgeLine(120, 18, "#B48A72", 2); ridgeLine(145, 14, "#8C7464", 5); ridgeLine(175, 10, "#5F5A4E", 9);
    ctx.fillStyle = "#F7EBD3"; ctx.beginPath(); ctx.arc(290, 70, 22, 0, Math.PI * 2); ctx.fill();
  });
  T.palmTrunk = rep(canvasTexture(64, 128, (ctx, w, h) => { ctx.fillStyle = "#8E7458"; ctx.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 12) { ctx.fillStyle = "rgba(60,40,25,0.4)"; ctx.fillRect(0, y, w, 3); } }), 3, 6);
  T.palmLeaf = canvasTexture(128, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h); ctx.strokeStyle = "#6E8F47"; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
    ctx.lineWidth = 5;
    for (let y = 10; y < h - 10; y += 14) { const len = (w / 2 - 4) * Math.sin((y / h) * Math.PI); for (const s of [-1, 1]) { ctx.strokeStyle = y % 28 ? "#7DA052" : "#6A8E45"; ctx.beginPath(); ctx.moveTo(w / 2, y); ctx.lineTo(w / 2 + s * len, y + 26); ctx.stroke(); } }
  });
  const rb = mulberry32(31), bouGeo = [];
  for (let i = 0; i < 14; i++) { const s = new THREE.IcosahedronGeometry(0.28 + rb() * 0.2, 0); s.translate((rb() - 0.5) * 0.5, (rb() - 0.3) * 0.7, (rb() - 0.5) * 1.6); bouGeo.push(s); }
  T.bougainvillea = mergeGeometries(bouGeo);
  return T;
}
