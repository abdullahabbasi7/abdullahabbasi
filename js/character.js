import * as THREE from "three";
import { clamp, damp, smoothstep, envelope } from "./util.js";

/*
 * Procedural stand-in for Abdullah: a jointed figure in a dark bomber jacket, white tee,
 * slim joggers and sneakers, driven by a small animation state machine.
 *
 * Layers, blended every frame:
 *   1. Locomotion: idle / walk / jog weights cross-fade from the movement speed. The gait
 *      phase advances by distance travelled / stride length, so feet do not slide.
 *   2. Gesture: one-shot upper- or full-body moves for each skill, with ease in/out.
 *   3. Present: a held pose at mission markers, pointing at the hologram.
 *   4. Look: head and neck turn toward the cursor.
 *
 * Swap in a real rig with glbCharacter.js; it exposes the same interface.
 */

const JOINTS = ["hips", "spine", "chest", "neck", "head", "uArmL", "fArmL", "handL", "uArmR", "fArmR", "handR", "thighL", "shinL", "footL", "thighR", "shinR", "footR"];
const UPPER = new Set(["spine", "chest", "neck", "head", "uArmL", "fArmL", "handL", "uArmR", "fArmR", "handR"]);

const MAT = {
  skin: new THREE.MeshStandardMaterial({ color: "#A8714C", roughness: 0.62 }),
  hair: new THREE.MeshStandardMaterial({ color: "#211915", roughness: 0.85 }),
  jacket: new THREE.MeshStandardMaterial({ color: "#39434A", roughness: 0.58, metalness: 0.05 }),
  rib: new THREE.MeshStandardMaterial({ color: "#22282C", roughness: 0.9 }),
  tee: new THREE.MeshStandardMaterial({ color: "#F3F1EB", roughness: 0.85 }),
  jogger: new THREE.MeshStandardMaterial({ color: "#6A6F75", roughness: 0.8 }),
  shoe: new THREE.MeshStandardMaterial({ color: "#F5F5F2", roughness: 0.5 }),
  sole: new THREE.MeshStandardMaterial({ color: "#C9C9C4", roughness: 0.7 }),
  accent: new THREE.MeshStandardMaterial({ color: "#E9A21A", roughness: 0.5 }),
  zip: new THREE.MeshStandardMaterial({ color: "#9AA3A8", roughness: 0.3, metalness: 0.7 }),
  dark: new THREE.MeshStandardMaterial({ color: "#15191C", roughness: 0.4 }),
  watch: new THREE.MeshStandardMaterial({ color: "#13858C", emissive: "#13858C", emissiveIntensity: 0.9, roughness: 0.3 }),
};

function capsule(r, len, mat, scale = [1, 1, 1]) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat);
  m.scale.set(...scale);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function at(m, x, y, z) { m.position.set(x, y, z); return m; }
function mesh(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; }
function joint(parent, name, x, y, z, rig) { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); rig[name] = g; return g; }

export class ProceduralCharacter {
  constructor() {
    this.object = new THREE.Group();
    this.object.name = "Abdullah";
    this.rig = {};
    this.build();
    this.phase = 0;
    this.time = 0;
    this.w = { idle: 1, walk: 0, jog: 0 };
    this.gesture = null;
    this.presentW = 0; this.presentOn = false; this.presentSide = 1;
    this.look = { yaw: 0, pitch: 0, ty: 0, tp: 0 };
    this.restHipsY = this.rig.hips.position.y;
    this.pose = {}; for (const j of JOINTS) this.pose[j] = [0, 0, 0];
  }

  build() {
    const R = this.rig, root = this.object;
    const hips = joint(root, "hips", 0, 0.98, 0, R);
    const spine = joint(hips, "spine", 0, 0.08, 0, R);
    const chest = joint(spine, "chest", 0, 0.2, 0, R);
    const neck = joint(chest, "neck", 0, 0.31, 0, R);
    const head = joint(neck, "head", 0, 0.08, 0, R);

    // Pelvis and jacket body
    hips.add(at(capsule(0.13, 0.08, MAT.jogger, [1.2, 1, 0.82]), 0, -0.03, 0));
    const hem = mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.06, 24), MAT.rib); hem.scale.set(1.08, 1, 0.8); hem.position.y = 0.06; hips.add(hem);
    spine.add(at(capsule(0.15, 0.1, MAT.jacket, [1.12, 1, 0.78]), 0, 0.06, 0));
    const torso = capsule(0.165, 0.2, MAT.jacket, [1.2, 1, 0.8]); torso.position.y = 0.14; chest.add(torso);
    const zip = mesh(new THREE.BoxGeometry(0.012, 0.36, 0.01), MAT.zip); zip.position.set(0, 0.06, 0.137); zip.rotation.x = -0.06; chest.add(zip);
    const collar = mesh(new THREE.TorusGeometry(0.075, 0.025, 8, 20), MAT.rib); collar.rotation.x = Math.PI / 2; collar.position.y = 0.3; chest.add(collar);
    const tee = mesh(new THREE.SphereGeometry(0.05, 12, 8), MAT.tee); tee.scale.set(1.1, 0.7, 0.5); tee.position.set(0, 0.29, 0.06); chest.add(tee);
    // little sleeve patch for character
    const patch = mesh(new THREE.BoxGeometry(0.05, 0.03, 0.01), MAT.accent); patch.position.set(0.09, 0.2, 0.128); chest.add(patch);

    // Neck and head
    neck.add(at(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 12), MAT.skin), 0, 0.02, 0));
    const skull = mesh(new THREE.SphereGeometry(0.105, 24, 18), MAT.skin); skull.scale.set(0.9, 1.08, 1); skull.position.y = 0.1; head.add(skull);
    const jaw = mesh(new THREE.SphereGeometry(0.08, 18, 12), MAT.skin); jaw.scale.set(0.95, 0.75, 1); jaw.position.set(0, 0.035, 0.018); head.add(jaw);
    const hairCap = mesh(new THREE.SphereGeometry(0.112, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), MAT.hair);
    hairCap.scale.set(0.95, 1.08, 1.05); hairCap.position.set(0, 0.106, -0.008); hairCap.rotation.x = -0.12; head.add(hairCap);
    const hairBack = mesh(new THREE.SphereGeometry(0.111, 24, 12, Math.PI, Math.PI, Math.PI * 0.3, Math.PI * 0.42), MAT.hair);
    hairBack.scale.set(0.95, 1.08, 1.05); hairBack.position.set(0, 0.1, -0.006); head.add(hairBack);
    const quiff = mesh(new THREE.SphereGeometry(0.06, 14, 10), MAT.hair); quiff.scale.set(1.35, 0.6, 1); quiff.position.set(0, 0.205, 0.04); head.add(quiff);
    for (const s of [-1, 1]) {
      const ear = mesh(new THREE.SphereGeometry(0.022, 8, 8), MAT.skin); ear.scale.set(0.5, 1, 0.8); ear.position.set(s * 0.094, 0.1, -0.005); head.add(ear);
      const eye = mesh(new THREE.SphereGeometry(0.011, 8, 8), MAT.dark); eye.position.set(s * 0.034, 0.115, 0.092); head.add(eye);
      const brow = mesh(new THREE.BoxGeometry(0.035, 0.008, 0.01), MAT.hair); brow.position.set(s * 0.035, 0.137, 0.094); brow.rotation.z = s * -0.08; head.add(brow);
    }
    const nose = mesh(new THREE.ConeGeometry(0.014, 0.04, 8), MAT.skin); nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.095, 0.105); head.add(nose);

    // Arms
    for (const s of [1, -1]) {
      const L = s > 0 ? "L" : "R";
      const sh = joint(chest, "sh" + L, s * 0.205, 0.255, 0, R);
      const pad = mesh(new THREE.SphereGeometry(0.068, 14, 10), MAT.jacket); pad.scale.set(1, 0.9, 0.95); sh.add(pad);
      const ua = joint(sh, "uArm" + L, 0, 0, 0, R);
      ua.add(at(capsule(0.056, 0.2, MAT.jacket), 0, -0.14, 0));
      const fa = joint(ua, "fArm" + L, 0, -0.29, 0, R);
      fa.add(at(capsule(0.048, 0.17, MAT.jacket), 0, -0.11, 0));
      const cuff = mesh(new THREE.CylinderGeometry(0.045, 0.043, 0.04, 14), MAT.rib); cuff.position.y = -0.235; fa.add(cuff);
      if (s > 0) { const w = mesh(new THREE.BoxGeometry(0.05, 0.045, 0.018), MAT.watch); w.position.set(0, -0.215, 0.045); fa.add(w); }
      const hd = joint(fa, "hand" + L, 0, -0.26, 0, R);
      const palm = capsule(0.034, 0.045, MAT.skin, [1, 1, 0.55]); palm.position.y = -0.05; hd.add(palm);
      const thumb = capsule(0.013, 0.03, MAT.skin); thumb.position.set(s * -0.022, -0.035, 0.022); thumb.rotation.z = s * 0.5; hd.add(thumb);
    }

    // Legs
    for (const s of [1, -1]) {
      const L = s > 0 ? "L" : "R";
      const th = joint(hips, "thigh" + L, s * 0.095, -0.04, 0, R);
      th.add(at(capsule(0.078, 0.3, MAT.jogger), 0, -0.21, 0));
      const sn = joint(th, "shin" + L, 0, -0.44, 0, R);
      sn.add(at(capsule(0.06, 0.3, MAT.jogger), 0, -0.2, 0));
      const ac = mesh(new THREE.CylinderGeometry(0.05, 0.052, 0.05, 14), MAT.rib); ac.position.y = -0.38; sn.add(ac);
      const ft = joint(sn, "foot" + L, 0, -0.44, 0, R);
      const shoe = mesh(new THREE.BoxGeometry(0.1, 0.075, 0.25, 2, 2, 2), MAT.shoe); shoe.position.set(0, -0.0, 0.055);
      roundBox(shoe.geometry, 0.03);
      const sole = mesh(new THREE.BoxGeometry(0.106, 0.025, 0.26), MAT.sole); sole.position.set(0, -0.045, 0.055);
      const stripe = mesh(new THREE.BoxGeometry(0.106, 0.012, 0.09), MAT.accent); stripe.position.set(0, -0.01, 0.0);
      ft.add(shoe, sole, stripe);
    }
  }

  // ---------- poses ----------
  restPose(P) {
    for (const j of JOINTS) { P[j][0] = 0; P[j][1] = 0; P[j][2] = 0; }
    P.uArmL[2] = 0.1; P.uArmR[2] = -0.1;
    P.fArmL[0] = -0.18; P.fArmR[0] = -0.18;
    P.hipsY = 0; P.lean = 0;
  }

  idlePose(P, t) {
    this.restPose(P);
    const b = Math.sin(t * 1.7);
    P.chest[0] = -0.02 * b; P.spine[0] = 0.01 * b;
    P.uArmL[2] += 0.015 * b; P.uArmR[2] -= 0.015 * b;
    const sway = Math.sin(t * 0.45);
    P.hips[2] = 0.025 * sway; P.spine[2] = -0.02 * sway;
    P.thighL[2] = -0.025 * sway; P.thighR[2] = -0.025 * sway;
    P.hipsY = -0.004 + 0.004 * b;
    // Every ~11 s, glance at the smartwatch on the left wrist.
    const cyc = (t % 11) / 2.6;
    if (cyc < 1) {
      const k = envelope(cyc, 0.25, 0.3);
      P.uArmL[0] += -0.6 * k; P.uArmL[2] += 0.1 * k;
      P.fArmL[0] += -1.55 * k; P.fArmL[1] += -0.5 * k;
      P.handL[1] += 0.8 * k;
      P.head[0] += 0.42 * k; P.head[1] += 0.28 * k; P.neck[0] += 0.12 * k;
    }
  }

  gaitPose(P, p, a) {
    // a: 0 = walk, 1 = jog
    this.restPose(P);
    const s = Math.sin(p), c = Math.cos(p);
    const thighAmp = 0.46 + 0.22 * a, kneeAmp = 0.72 + 0.5 * a, armAmp = 0.34 + 0.25 * a;
    P.thighL[0] = -thighAmp * s; P.thighR[0] = thighAmp * s;
    P.shinL[0] = 0.08 + kneeAmp * Math.max(0, c) ** 1.3 + 0.12 * a;
    P.shinR[0] = 0.08 + kneeAmp * Math.max(0, -c) ** 1.3 + 0.12 * a;
    P.footL[0] = -0.5 * (P.thighL[0] + P.shinL[0]) * 0.6;
    P.footR[0] = -0.5 * (P.thighR[0] + P.shinR[0]) * 0.6;
    P.uArmL[0] = armAmp * s; P.uArmR[0] = -armAmp * s;
    P.fArmL[0] = -0.35 - 0.95 * a - 0.1 * Math.max(0, -s); P.fArmR[0] = -0.35 - 0.95 * a - 0.1 * Math.max(0, s);
    P.hips[1] = 0.09 * s; P.chest[1] = -0.12 * s;
    P.hips[2] = 0.035 * c;
    P.spine[0] = 0.03 + 0.1 * a;
    P.head[0] = -0.03 - 0.06 * a;
    P.hipsY = -0.025 - 0.02 * a + (0.025 + 0.02 * a) * Math.cos(2 * p);
  }

  gesturePose(id, u, t, P) {
    // Writes only the joints a gesture owns into P; returns whether it is full-body.
    const k = envelope(u, 0.14, 0.2);
    switch (id) {
      case "nlp": { // palm-up scanning sweep with the right hand
        P.uArmR = [-1.2, -0.25 + 0.45 * Math.sin(t * 1.4), -0.12];
        P.fArmR = [-0.3, 0, 0]; P.handR = [0, -1.5, 0];
        P.chest = [0, -0.12, 0]; P.head = [0.18, -0.35 + 0.2 * Math.sin(t * 1.4), 0];
        return { full: false, k };
      }
      case "llm": { // both hands raised, conducting the agent graph
        P.uArmL = [-2.05 + 0.16 * Math.sin(t * 3.2), 0, 0.5]; P.uArmR = [-2.05 + 0.16 * Math.sin(t * 3.2 + Math.PI), 0, -0.5];
        P.fArmL = [-0.55, 0, 0]; P.fArmR = [-0.55, 0, 0];
        P.handL = [0.3 * Math.sin(t * 4), 0, 0]; P.handR = [0.3 * Math.sin(t * 4 + 1), 0, 0];
        P.chest = [-0.08, 0, 0]; P.head = [-0.22, 0, 0];
        return { full: false, k };
      }
      case "cv": { // tap the right temple to switch on the visor
        const tap = u > 0.28 && u < 0.62 ? 0.07 * Math.sin(t * 16) : 0;
        P.uArmR = [-0.45, 0.15, -1.25]; P.fArmR = [0, 0, 2.3 + tap]; P.handR = [0, 0, 0.3];
        P.head = [0, -0.15, -0.1]; P.chest = [0, -0.06, 0];
        return { full: false, k };
      }
      case "full": { // fast typing on a projected console
        const f = Math.sin(t * 24) * 0.07;
        P.uArmL = [-0.72, 0, 0.16]; P.uArmR = [-0.72, 0, -0.16];
        P.fArmL = [-0.9 + f, 0.15, 0]; P.fArmR = [-0.9 - f, -0.15, 0];
        P.handL = [0.25, 0, 0]; P.handR = [0.25, 0, 0];
        P.head = [0.32, 0, 0]; P.chest = [0.05, 0, 0];
        return { full: false, k };
      }
      case "data": { // clean upward swipe
        const up = smoothstep(0.18, 0.5, u);
        P.uArmR = [-0.2 - 2.5 * up, 0, -0.22 - 0.1 * up]; P.fArmR = [-0.35 + 0.15 * up, 0, 0]; P.handR = [0, -0.4, 0];
        P.head = [-0.3 * up, -0.1, 0]; P.chest = [-0.05 * up, -0.08, 0];
        return { full: false, k };
      }
      case "core": { // arms crossed, then a short nod
        P.uArmL = [-0.42, -1.05, -0.05]; P.uArmR = [-0.36, 1.05, 0.05];
        P.fArmL = [-1.72, 0, 0]; P.fArmR = [-1.5, 0, 0];
        P.handL = [0, 0, 0]; P.handR = [0, 0, 0];
        const nod = u > 0.45 && u < 0.75 ? Math.max(0, Math.sin((u - 0.45) / 0.3 * Math.PI * 2)) * 0.22 : 0;
        P.head = [nod - 0.05, 0, 0]; P.chest = [-0.05, 0, 0]; P.spine = [-0.03, 0, 0];
        return { full: false, k };
      }
      default: return null;
    }
  }

  presentPose(P, side, t) {
    // Open-palm gesture toward the hologram on `side` (+1 = character's left).
    if (side > 0) {
      P.uArmL = [-0.45, 0, 0.95 + 0.04 * Math.sin(t * 1.2)]; P.fArmL = [-0.35, 0, 0]; P.handL = [0, 1.1, 0];
    } else {
      P.uArmR = [-0.45, 0, -0.95 - 0.04 * Math.sin(t * 1.2)]; P.fArmR = [-0.35, 0, 0]; P.handR = [0, -1.1, 0];
    }
    P.head = [0.04, side * 0.32, 0]; P.chest = [0, side * 0.12, 0];
  }

  // ---------- public API ----------
  playGesture(id, duration = 4.2) { this.gesture = { id, t: 0, dur: duration }; }
  get busy() { return !!this.gesture; }
  setPresent(on, side = 1) { this.presentOn = on; this.presentSide = side; }
  setLook(yaw, pitch) { this.look.ty = clamp(yaw, -0.9, 0.9); this.look.tp = clamp(pitch, -0.4, 0.35); }
  headWorldPosition(target) { return this.rig.head.getWorldPosition(target); }

  update(dt, { speed = 0, turnRate = 0 } = {}) {
    this.time += dt;
    const t = this.time;

    // Locomotion weights from speed, cross-faded
    const turning = Math.abs(turnRate) > 1.2 && speed < 0.3;
    const tIdle = turning ? 0.45 : 1 - smoothstep(0.05, 0.7, speed);
    const tJog = smoothstep(2.3, 3.5, speed);
    const tWalk = Math.max(0, 1 - tIdle - tJog);
    this.w.idle = damp(this.w.idle, tIdle, 9, dt);
    this.w.walk = damp(this.w.walk, tWalk, 9, dt);
    this.w.jog = damp(this.w.jog, tJog, 9, dt);
    const sum = this.w.idle + this.w.walk + this.w.jog || 1;

    // Advance gait phase by distance so steps match ground speed
    const stride = 1.3 + 0.95 * smoothstep(2.0, 3.5, speed); // metres per full cycle
    const stepSpeed = turning ? 1.1 : speed;
    this.phase += (stepSpeed / stride) * Math.PI * 2 * dt;

    const Pi = mkPose(), Pw = mkPose(), Pj = mkPose();
    this.idlePose(Pi, t);
    this.gaitPose(Pw, this.phase, 0);
    this.gaitPose(Pj, this.phase, 1);
    if (turning) { for (const j of ["thighL", "thighR", "shinL", "shinR", "footL", "footR"]) { Pw[j] = Pw[j].map((v) => v * 0.45); } }

    const P = this.pose;
    const wi = this.w.idle / sum, ww = this.w.walk / sum, wj = this.w.jog / sum;
    for (const j of JOINTS) for (let a = 0; a < 3; a++) P[j][a] = Pi[j][a] * wi + Pw[j][a] * ww + Pj[j][a] * wj;
    let hipsY = Pi.hipsY * wi + Pw.hipsY * ww + Pj.hipsY * wj;

    // Present layer
    this.presentW = damp(this.presentW, this.presentOn && speed < 0.3 ? 1 : 0, 5, dt);
    if (this.presentW > 0.001) {
      const G = {};
      this.presentPose(G, this.presentSide, t);
      blendInto(P, G, this.presentW);
    }

    // Gesture layer
    if (this.gesture) {
      const g = this.gesture;
      g.t += dt;
      const u = g.t / g.dur;
      if (u >= 1) this.gesture = null;
      else {
        const G = {};
        const res = this.gesturePose(g.id, u, g.t, G);
        if (res) blendInto(P, G, res.k * (speed > 2.5 ? 0.6 : 1));
      }
    }

    // Look-at layer (reduced while moving fast)
    const lookScale = 1 - 0.6 * smoothstep(0.5, 3, speed);
    this.look.yaw = damp(this.look.yaw, this.look.ty * lookScale, 6, dt);
    this.look.pitch = damp(this.look.pitch, this.look.tp * lookScale, 6, dt);
    P.head[1] += this.look.yaw * 0.65; P.neck[1] += this.look.yaw * 0.3;
    P.head[0] += this.look.pitch * 0.7; P.neck[0] += this.look.pitch * 0.25;

    // Apply
    for (const j of JOINTS) { const r = this.rig[j]; r.rotation.set(P[j][0], P[j][1], P[j][2]); }
    this.rig.hips.position.y = this.restHipsY + hipsY;
  }
}

function mkPose() { const P = { hipsY: 0 }; for (const j of JOINTS) P[j] = [0, 0, 0]; return P; }
function blendInto(P, G, k) {
  for (const j in G) { if (!P[j] || !Array.isArray(G[j])) continue; for (let a = 0; a < 3; a++) P[j][a] += (G[j][a] - P[j][a]) * k; }
}

// Soften a box geometry's corners by pushing vertices toward a rounded shape.
function roundBox(geo, radius) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox, pos = geo.attributes.position, v = new THREE.Vector3(), inner = new THREE.Vector3();
  const half = new THREE.Vector3().subVectors(bb.max, bb.min).multiplyScalar(0.5);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    inner.set(clamp(v.x, -half.x + radius, half.x - radius), clamp(v.y, -half.y + radius, half.y - radius), clamp(v.z, -half.z + radius, half.z - radius));
    const d = v.clone().sub(inner);
    if (d.lengthSq() > 0) { d.setLength(radius); v.copy(inner).add(d); }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
}

export { UPPER };
