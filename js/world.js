import * as THREE from "three";
import { ZONES, PATH } from "./data.js";
import { makeLabel, canvasTexture } from "./util.js";

// Light afternoon palette
const C = {
  skyTop: new THREE.Color("#A9C8E0"),
  skyMid: new THREE.Color("#DCE8F1"),
  horizon: new THREE.Color("#F3E3C8"),
  fog: new THREE.Color("#E6E4DA"),
  asphalt: "#9A9EA3",
  sidewalk: "#DAD3C6",
  curb: "#C9C1B2",
  ground: "#D9D2C2",
  lane: "#F6F3EC",
  amber: "#E9A21A",
};

let rand = mulberry32(7);
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const r = (a, b) => a + (b - a) * rand();

export function buildWorld(scene, { quality }) {
  rand = mulberry32(7);
  const world = { coronas: [], update: null, sun: null };

  scene.background = C.skyMid.clone();
  scene.fog = new THREE.Fog(C.fog, 70, 330);

  // Sky dome with a soft vertical gradient and a pale sun disc
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: C.skyTop }, mid: { value: C.skyMid }, hor: { value: C.horizon }, sunDir: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 hor; uniform vec3 sunDir; varying vec3 vDir;
      void main(){ float h = vDir.y;
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.18, h));
        c = mix(c, top, smoothstep(0.18, 0.75, h));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        c += vec3(1.0, 0.93, 0.8) * (pow(s, 600.0) * 0.9 + pow(s, 12.0) * 0.12);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.renderOrder = -10;
  scene.add(sky);

  // Lights: warm afternoon sun from behind the camera's left, cool sky fill
  const hemi = new THREE.HemisphereLight("#E3EEF7", "#C9B796", 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#FFE6C4", 2.6);
  sun.position.set(38, 52, 26);
  sun.castShadow = true;
  const sm = quality === "high" ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  const sc = sun.shadow.camera;
  sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 160;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  world.sun = sun;
  skyMat.uniforms.sunDir.value.copy(sun.position).normalize();
  const sunOffset = sun.position.clone();
  world.followSun = (target) => {
    sun.position.copy(target).add(sunOffset);
    sun.target.position.copy(target);
  };

  const len = PATH.start - PATH.end + 60;
  const midZ = (PATH.start + PATH.end) / 2;

  // Ground and street
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: C.ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.02, midZ); ground.receiveShadow = true;
  scene.add(ground);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(14, len), new THREE.MeshStandardMaterial({ color: C.asphalt, roughness: 0.92, map: asphaltTexture(len) }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0, midZ); road.receiveShadow = true;
  scene.add(road);

  for (const side of [-1, 1]) {
    const walk = new THREE.Mesh(new THREE.BoxGeometry(6, 0.16, len), new THREE.MeshStandardMaterial({ color: C.sidewalk, roughness: 0.95, map: pavingTexture(len) }));
    walk.position.set(side * 10, 0.08, midZ); walk.receiveShadow = true; walk.castShadow = false;
    scene.add(walk);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, len), new THREE.MeshStandardMaterial({ color: C.curb, roughness: 0.9 }));
    curb.position.set(side * 7.05, 0.1, midZ); curb.receiveShadow = true;
    scene.add(curb);
  }

  // Dashed edge lines (instanced)
  const dashGeo = new THREE.PlaneGeometry(0.16, 2.2);
  dashGeo.rotateX(-Math.PI / 2);
  const dashCount = Math.floor(len / 5) * 2;
  const dashes = new THREE.InstancedMesh(dashGeo, new THREE.MeshStandardMaterial({ color: C.lane, roughness: 0.6 }), dashCount);
  const m4 = new THREE.Matrix4();
  let di = 0;
  for (let z = PATH.start + 20; z > PATH.end - 40 && di < dashCount; z -= 5) {
    for (const x of [-3.4, 3.4]) { m4.makeTranslation(x, 0.012, z); dashes.setMatrixAt(di++, m4); }
  }
  dashes.count = di;
  dashes.receiveShadow = true;
  scene.add(dashes);

  // Buildings: pale stone, plaster and glass, set back behind the sidewalks
  const facadeTex = [facadeTexture("#EFE7DA", "#B8CAD6"), facadeTexture("#DDE5EA", "#9FB7C6"), facadeTexture("#E8DACA", "#C2CFD6"), facadeTexture("#F2EEE6", "#AFC3CF")];
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0);
  const roofMat = new THREE.MeshStandardMaterial({ color: "#CFC7B8", roughness: 0.9 });
  for (const side of [-1, 1]) {
    let z = PATH.start + 30;
    while (z > PATH.end - 80) {
      const w = r(8, 16), d = r(8, 14), h = r(7, 24);
      const tex = facadeTex[Math.floor(rand() * facadeTex.length)].clone();
      tex.needsUpdate = true;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(Math.max(1, Math.round(d / 3)), Math.max(1, Math.round(h / 3.2)));
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, metalness: 0.05 });
      const b = new THREE.Mesh(boxGeo, [mat, mat, roofMat, roofMat, mat, mat]);
      b.scale.set(w, h, d);
      b.position.set(side * (13.5 + w / 2 + r(0, 2)), 0, z - d / 2);
      b.castShadow = true; b.receiveShadow = true;
      scene.add(b);
      // rooftop details
      if (rand() > 0.4) {
        const unit = new THREE.Mesh(boxGeo, roofMat);
        unit.scale.set(r(1.5, 3), r(0.8, 1.6), r(1.5, 3));
        unit.position.set(b.position.x + r(-w / 4, w / 4), h, b.position.z + r(-d / 4, d / 4));
        unit.castShadow = true;
        scene.add(unit);
      }
      z -= d + r(1.5, 5);
    }
  }

  // Trees and street lamps along the sidewalks (instanced)
  const treeSpots = [];
  const lampSpots = [];
  for (let z = PATH.start; z > PATH.end - 20; z -= 9) {
    for (const side of [-1, 1]) {
      const nearZone = ZONES.some((zn) => Math.abs(zn.z - z) < 4);
      if (!nearZone) treeSpots.push([side * 11.2, z + r(-1, 1)]);
      if (Math.abs((z / 9) % 2) < 0.5) lampSpots.push([side * 7.8, z - 4.5]);
    }
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.17, 2.4, 6).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ color: "#8A7158", roughness: 1 }), treeSpots.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.5, 1), new THREE.MeshStandardMaterial({ color: "#8BAA73", roughness: 0.95, flatShading: true }), treeSpots.length);
  const dummy = new THREE.Object3D();
  const crownColors = ["#8BAA73", "#7E9F69", "#9AB37F", "#86A46E"].map((c) => new THREE.Color(c));
  treeSpots.forEach(([x, z], i) => {
    dummy.position.set(x, 0.16, z); dummy.rotation.set(0, r(0, 6), 0); dummy.scale.setScalar(r(0.85, 1.15)); dummy.updateMatrix();
    trunk.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 3.2 * dummy.scale.x; dummy.scale.set(r(0.9, 1.2), r(1.0, 1.35), r(0.9, 1.2)); dummy.updateMatrix();
    crown.setMatrixAt(i, dummy.matrix);
    crown.setColorAt(i, crownColors[i % crownColors.length]);
  });
  trunk.castShadow = crown.castShadow = true;
  crown.receiveShadow = true;
  scene.add(trunk, crown);

  const lampPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 5, 6).translate(0, 2.5, 0), new THREE.MeshStandardMaterial({ color: "#5E6670", metalness: 0.6, roughness: 0.4 }), lampSpots.length);
  const lampHead = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.12, 0.28), new THREE.MeshStandardMaterial({ color: "#5E6670", metalness: 0.6, roughness: 0.4 }), lampSpots.length);
  lampSpots.forEach(([x, z], i) => {
    dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1);
    dummy.position.set(x, 0.16, z); dummy.updateMatrix(); lampPole.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x - Math.sign(x) * 0.4, 5.1, z); dummy.updateMatrix(); lampHead.setMatrixAt(i, dummy.matrix);
  });
  lampPole.castShadow = true;
  scene.add(lampPole, lampHead);

  // Margalla Hills: layered ridgelines beyond the end of the avenue, softened by fog
  const ridges = [
    { z: PATH.end - 150, y: 46, amp: 26, color: "#9DB3A6", seed: 3 },
    { z: PATH.end - 210, y: 70, amp: 34, color: "#AFC2BA", seed: 11 },
    { z: PATH.end - 270, y: 92, amp: 40, color: "#C0CFCB", seed: 19 },
  ];
  for (const rg of ridges) scene.add(ridge(rg));
  // Low side hills so the view never ends in a hard horizon
  for (const side of [-1, 1]) {
    const m = ridge({ z: 0, y: 30, amp: 16, color: "#B9C8BF", seed: side > 0 ? 5 : 8, width: 420 });
    m.rotation.y = side * Math.PI / 2; m.position.set(side * 200, 0, midZ);
    scene.add(m);
  }

  // Zone plazas and GTA-style coronas
  for (const zn of ZONES) {
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(4.2, 48), new THREE.MeshStandardMaterial({ color: "#B5B0A6", roughness: 0.9 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.set(0, 0.006, zn.z); plaza.receiveShadow = true;
    scene.add(plaza);
    const corona = makeCorona(zn.color);
    corona.position.set(0, 0, zn.z);
    scene.add(corona);
    const tag = makeLabel(zn.blip, { bg: zn.color, fg: zn.kind === "mission" || zn.kind === "side" ? "#1E2A36" : "#FBFAF7", height: 0.42, size: 72, weight: 800 });
    tag.position.set(0, 3.1, zn.z);
    scene.add(tag);
    world.coronas.push({ zone: zn, corona, tag });
  }

  world.update = (t, playerPos) => {
    for (const c of world.coronas) {
      const d = Math.abs(playerPos.z - c.zone.z) + Math.abs(playerPos.x);
      const near = d < 2.0;
      c.corona.userData.beam.material.uniforms.time.value = t;
      const target = near ? 0 : 1;
      c.corona.userData.beam.material.uniforms.strength.value += (target - c.corona.userData.beam.material.uniforms.strength.value) * 0.08;
      c.corona.userData.ring.rotation.z = t * 0.4;
      c.tag.position.y = 3.1 + Math.sin(t * 1.6 + c.zone.z) * 0.06;
    }
  };

  return world;
}

function makeCorona(color) {
  const g = new THREE.Group();
  const col = new THREE.Color(color);
  // ground ring with notches, like a GTA mission marker
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.5, 64, 1, 0, Math.PI * 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, toneMapped: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
  const inner = new THREE.Mesh(new THREE.CircleGeometry(1.25, 64), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, toneMapped: false, depthWrite: false }));
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.025;
  // translucent beam with a vertical fade
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { color: { value: col }, time: { value: 0 }, strength: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 color; uniform float time; uniform float strength; varying vec2 vUv;
      void main(){ float a = (1.0 - vUv.y) * 0.42; a *= 0.85 + 0.15 * sin(vUv.y * 18.0 - time * 3.0);
        gl_FragColor = vec4(color, a * strength); }`,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 2.2, 48, 1, true), beamMat);
  beam.position.y = 1.1;
  g.add(inner, ring, beam);
  g.userData = { ring, beam };
  return g;
}

function ridge({ z, y, amp, color, seed, width = 900 }) {
  const rr = mulberry32(seed);
  const shape = new THREE.Shape();
  const seg = 90;
  shape.moveTo(-width / 2, -5);
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const x = -width / 2 + u * width;
    const n = Math.sin(u * 9.1 + seed) * 0.45 + Math.sin(u * 23.7 + seed * 2) * 0.25 + Math.sin(u * 51.3) * 0.08 + (rr() - 0.5) * 0.12;
    shape.lineTo(x, y + n * amp);
  }
  shape.lineTo(width / 2, -5);
  shape.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color, fog: true }));
  m.position.z = z;
  return m;
}

function asphaltTexture(len) {
  const t = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#9A9EA3"; ctx.fillRect(0, 0, w, h);
    const rr = mulberry32(2);
    for (let i = 0; i < 2600; i++) { const v = 130 + rr() * 60; ctx.fillStyle = `rgba(${v},${v},${v + 4},0.35)`; ctx.fillRect(rr() * w, rr() * h, 1.5, 1.5); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, len / 5);
  return t;
}

function pavingTexture(len) {
  const t = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#DAD3C6"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(120,110,95,0.25)"; ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke(); }
    for (let i = 0; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 128, 0); ctx.lineTo(i * 128, h); ctx.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.5, len / 4);
  return t;
}

function facadeTexture(wall, glass) {
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = wall; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = glass; ctx.fillRect(18, 22, 92, 70);
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(18, 22, 92, 14);
    ctx.fillStyle = "rgba(60,70,80,0.25)"; ctx.fillRect(62, 22, 4, 70);
    ctx.fillStyle = "rgba(0,0,0,0.08)"; ctx.fillRect(0, 108, w, 6);
  });
}
