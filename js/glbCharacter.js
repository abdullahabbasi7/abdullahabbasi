import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { clamp, damp, smoothstep, envelope } from "./util.js";
import { GLB_CONFIG } from "./data.js";

/*
 * Realistic rigged character (models/abdullah.glb) driven by THREE.AnimationMixer.
 *
 * Motion comes from a separate animation file (models/anims.glb, Mixamo motion capture).
 * The two skeletons have different bone orientations, so each clip is retargeted once at
 * load time: the source pose is sampled frame by frame and every bone's world-space
 * rotation change is applied to the matching bone of the avatar.
 *
 * Layers per frame:
 *   mixer   idle / walk / run cross-faded by speed, timeScale synced to ground speed
 *   gesture arm-aiming poses for the skill wheel (+ the "agree" clip for a nod)
 *   present arm held out toward the mission hologram
 *   look    head turns toward the cursor
 */

export async function loadGlbCharacter(onProgress) {
  if (!GLB_CONFIG.enabled) return null;
  const draco = new DRACOLoader().setDecoderPath("vendor/three/addons/libs/draco/gltf/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const [model, anims] = await Promise.all([
    loader.loadAsync(GLB_CONFIG.url, (e) => onProgress?.(e.total ? e.loaded / e.total : 0)),
    GLB_CONFIG.animUrl ? loader.loadAsync(GLB_CONFIG.animUrl) : Promise.resolve(null),
  ]);
  return new GlbCharacter(model, anims);
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

// Map common humanoid naming schemes (Mixamo, Avaturn, VRM / Unity humanoid, Character Creator)
// onto Mixamo names, which is what the motion file uses.
const ALIASES = {
  pelvis: "Hips", hip: "Hips", hips: "Hips", spine: "Spine", spine1: "Spine1", spine2: "Spine2", chest: "Spine1", upperchest: "Spine2", neck: "Neck", head: "Head",
  leftshoulder: "LeftShoulder", leftupperarm: "LeftArm", leftarm: "LeftArm", leftlowerarm: "LeftForeArm", leftforearm: "LeftForeArm", lefthand: "LeftHand",
  rightshoulder: "RightShoulder", rightupperarm: "RightArm", rightarm: "RightArm", rightlowerarm: "RightForeArm", rightforearm: "RightForeArm", righthand: "RightHand",
  leftupperleg: "LeftUpLeg", leftupleg: "LeftUpLeg", leftthigh: "LeftUpLeg", leftlowerleg: "LeftLeg", leftleg: "LeftLeg", leftcalf: "LeftLeg", leftfoot: "LeftFoot", lefttoes: "LeftToeBase", lefttoebase: "LeftToeBase",
  rightupperleg: "RightUpLeg", rightupleg: "RightUpLeg", rightthigh: "RightUpLeg", rightlowerleg: "RightLeg", rightleg: "RightLeg", rightcalf: "RightLeg", rightfoot: "RightFoot", righttoes: "RightToeBase", righttoebase: "RightToeBase",
};
export function canonicalBoneName(name) {
  let n = name.replace(/^mixamorig[:_]?/i, "").replace(/^(armature|rig|root)[|:_]/i, "").replace(/^(cc_base_|def[-_]|j_bip_c_|j_bip_)/i, "");
  n = n.replace(/^l_|_l$|\.l$/i, (m) => (m.toLowerCase().startsWith("l") ? "left" : "left")).replace(/^r_|_r$|\.r$/i, "right");
  const key = n.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (ALIASES[key]) return ALIASES[key];
  return name.replace(/^mixamorig[:_]?/i, "");
}

function matchRestPose(target, srcByName, sourceRoot) {
  // Bend the avatar's limbs so its rest pose matches the motion file's (A-pose to T-pose).
  const tByName = {};
  target.traverse((o) => { if (o.isBone) tByName[o.userData.canon] = o; });
  const sx = srcByName.LeftArm.getWorldPosition(new THREE.Vector3()).x - srcByName.RightArm.getWorldPosition(new THREE.Vector3()).x;
  const tx = tByName.LeftArm.getWorldPosition(new THREE.Vector3()).x - tByName.RightArm.getWorldPosition(new THREE.Vector3()).x;
  const flip = Math.sign(sx) !== Math.sign(tx);
  const chain = ["LeftShoulder", "LeftArm", "LeftForeArm", "RightShoulder", "RightArm", "RightForeArm", "LeftUpLeg", "LeftLeg", "RightUpLeg", "RightLeg"];
  const next = { LeftShoulder: "LeftArm", LeftArm: "LeftForeArm", LeftForeArm: "LeftHand", RightShoulder: "RightArm", RightArm: "RightForeArm", RightForeArm: "RightHand", LeftUpLeg: "LeftLeg", LeftLeg: "LeftFoot", RightUpLeg: "RightLeg", RightLeg: "RightFoot" };
  for (const name of chain) {
    const b = tByName[name], c = tByName[next[name]], sb = srcByName[name], sc = srcByName[next[name]];
    if (!b || !c || !sb || !sc) continue;
    target.updateMatrixWorld(true);
    const tDir = c.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize();
    const sDir = sc.getWorldPosition(new THREE.Vector3()).sub(sb.getWorldPosition(new THREE.Vector3())).normalize();
    if (flip) { sDir.x *= -1; sDir.z *= -1; }
    const swing = new THREE.Quaternion().setFromUnitVectors(tDir, sDir);
    const world = b.getWorldQuaternion(new THREE.Quaternion());
    const parentWorld = b.parent.getWorldQuaternion(new THREE.Quaternion());
    b.quaternion.copy(parentWorld.invert().multiply(swing.multiply(world)));
  }
  target.updateMatrixWorld(true);
  return flip;
}

function retargetClips(targetRoot, sourceRoot, clips, fps = 30) {
  targetRoot.updateMatrixWorld(true);
  sourceRoot.updateMatrixWorld(true);
  const srcByName = {};
  sourceRoot.traverse((o) => { if (o.name) srcByName[canonicalBoneName(o.name)] = o; });
  const bones = [];
  targetRoot.traverse((o) => { if (o.isBone) { o.userData.canon = canonicalBoneName(o.name); if (srcByName[o.userData.canon]) bones.push(o); } });
  const saved = bones.map((b) => b.quaternion.clone());
  const hipsLocalRest = bones.find((b) => b.userData.canon === "Hips")?.position.clone();
  const flip = matchRestPose(targetRoot, srcByName, sourceRoot);
  const flipQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), flipQi = flipQ.clone().invert();
  const rest = new Map();
  for (const b of bones) {
    rest.set(b, { tWorld: b.getWorldQuaternion(new THREE.Quaternion()), sWorld: srcByName[b.userData.canon].getWorldQuaternion(new THREE.Quaternion()), tLocalPos: b.position.clone() });
  }
  const hips = bones.find((b) => b.userData.canon === "Hips");
  const srcHips = srcByName.Hips;
  const tH = hips.getWorldPosition(new THREE.Vector3()), sH = srcHips.getWorldPosition(new THREE.Vector3());
  const hipScale = tH.y / sH.y;
  const sHipsRest = sH.clone();

  const mixer = new THREE.AnimationMixer(sourceRoot);
  const out = [];
  for (const clip of clips) {
    const action = mixer.clipAction(clip); action.play();
    const frames = Math.max(2, Math.ceil(clip.duration * fps) + 1);
    const times = new Float32Array(frames);
    const qData = new Map(bones.map((b) => [b, new Float32Array(frames * 4)]));
    const pData = new Float32Array(frames * 3);
    for (let f = 0; f < frames; f++) {
      const t = Math.min(clip.duration, f / fps);
      times[f] = t;
      mixer.setTime(t);
      sourceRoot.updateMatrixWorld(true);
      const computed = new Map();
      for (const b of bones) {
        const r = rest.get(b);
        const sNow = srcByName[b.userData.canon].getWorldQuaternion(_q);
        const delta = _q2.copy(sNow).multiply(_q.copy(r.sWorld).invert());
        if (flip) delta.premultiply(flipQ).multiply(flipQi);
        const tWorld = delta.multiply(r.tWorld).clone();
        const parentWorld = computed.get(b.parent) || b.parent.getWorldQuaternion(new THREE.Quaternion());
        const local = parentWorld.clone().invert().multiply(tWorld);
        computed.set(b, tWorld);
        local.toArray(qData.get(b), f * 4);
      }
      const sPos = srcHips.getWorldPosition(_v).sub(sHipsRest).multiplyScalar(hipScale);
      const lp = hipsLocalRest || rest.get(hips).tLocalPos;
      pData.set([lp.x, lp.y + sPos.y, lp.z], f * 3); // keep it in place: drop forward drift
    }
    action.stop(); mixer.uncacheAction(clip);
    const tracks = bones.map((b) => new THREE.QuaternionKeyframeTrack(`${THREE.PropertyBinding.sanitizeNodeName(b.name)}.quaternion`, times, qData.get(b)));
    tracks.push(new THREE.VectorKeyframeTrack(`${THREE.PropertyBinding.sanitizeNodeName(hips.name)}.position`, times, pData));
    out.push(new THREE.AnimationClip(clip.name, clip.duration, tracks));
  }
  bones.forEach((b, i) => b.quaternion.copy(saved[i]));
  if (hipsLocalRest) hips.position.copy(hipsLocalRest);
  targetRoot.updateMatrixWorld(true);
  return out;
}

class GlbCharacter {
  constructor(gltf, animGltf) {
    this.object = new THREE.Group();
    this.object.name = "Abdullah";
    this.isRealistic = true;
    const model = gltf.scene;
    model.scale.setScalar(GLB_CONFIG.scale);
    model.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });
    this.object.add(model);
    this.model = model;

    let clips = gltf.animations;
    if (animGltf) clips = retargetClips(model, animGltf.scene, animGltf.animations);
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    const find = (name) => clips.find((c) => c.name === name) || clips.find((c) => c.name.toLowerCase().includes(name.toLowerCase()));
    for (const [key, clipName] of Object.entries(GLB_CONFIG.clips)) {
      const clip = find(clipName);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      if (["idle", "walk", "jog"].includes(key)) { a.setLoop(THREE.LoopRepeat); a.play(); a.setEffectiveWeight(key === "idle" ? 1 : 0); }
      else { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = false; }
      this.actions[key] = a;
    }
    this.w = { idle: 1, walk: 0, jog: 0 };
    this.bones = {};
    model.traverse((o) => { if (o.isBone) this.bones[o.userData.canon || canonicalBoneName(o.name)] = o; });
    this.look = { yaw: 0, pitch: 0, ty: 0, tp: 0 };
    this.presentOn = false; this.presentSide = 1; this.presentW = 0;
    this.gesture = null;
    this.time = 0;
  }

  playGesture(id, duration = 4.4) {
    this.gesture = { id, t: 0, dur: duration };
    if (id === "core" && this.actions.nod) { const a = this.actions.nod; a.reset(); a.setEffectiveWeight(0); a.play(); this.nodAction = a; }
  }
  get busy() { return !!this.gesture; }
  setPresent(on, side = 1) { this.presentOn = on; this.presentSide = side; }
  setLook(yaw, pitch) { this.look.ty = clamp(yaw, -0.9, 0.9); this.look.tp = clamp(pitch, -0.4, 0.35); }
  headWorldPosition(target) {
    const h = this.bones.Head;
    return h ? h.getWorldPosition(target) : this.object.localToWorld(target.set(0, 1.65, 0));
  }

  update(dt, { speed = 0 } = {}) {
    this.time += dt;
    const tIdle = 1 - smoothstep(0.05, 0.7, speed);
    const tJog = smoothstep(2.3, 3.5, speed);
    const tWalk = Math.max(0, 1 - tIdle - tJog);
    this.w.idle = damp(this.w.idle, tIdle, 8, dt);
    this.w.walk = damp(this.w.walk, tWalk, 8, dt);
    this.w.jog = damp(this.w.jog, tJog, 8, dt);
    this.actions.idle?.setEffectiveWeight(this.w.idle);
    if (this.actions.walk) { this.actions.walk.setEffectiveWeight(this.w.walk); this.actions.walk.timeScale = clamp(speed / GLB_CONFIG.walkSpeed, 0.5, 1.6); }
    if (this.actions.jog) { this.actions.jog.setEffectiveWeight(this.w.jog); this.actions.jog.timeScale = clamp(speed / GLB_CONFIG.jogSpeed, 0.6, 1.4); }
    if (this.nodAction) {
      const g = this.gesture;
      const k = g && g.id === "core" ? smoothstep(0.4, 0.5, g.t / g.dur) * (1 - smoothstep(0.8, 0.95, g.t / g.dur)) : 0;
      this.nodAction.setEffectiveWeight(k * 0.9);
      if (!g) { this.nodAction.stop(); this.nodAction = null; }
    }
    this.mixer.update(dt);
    this.object.updateMatrixWorld(true);

    // Present layer: open arm toward the hologram
    this.presentW = damp(this.presentW, this.presentOn && speed < 0.3 ? 1 : 0, 4, dt);
    if (this.presentW > 0.01) {
      const s = this.presentSide, t = this.time;
      const side = s > 0 ? "Left" : "Right";
      this.aim(`${side}Arm`, `${side}ForeArm`, [0.78 * s, -0.42 + 0.03 * Math.sin(t * 1.2), 0.45], this.presentW);
      this.aim(`${side}ForeArm`, `${side}Hand`, [0.7 * s, -0.12, 0.7], this.presentW);
      this.turnHead(0.3 * s, 0.05, this.presentW);
    }

    // Gesture layer
    if (this.gesture) {
      const g = this.gesture; g.t += dt;
      const u = g.t / g.dur;
      if (u >= 1) this.gesture = null;
      else this.applyGesture(g.id, u, g.t, envelope(u, 0.14, 0.2) * (speed > 2.5 ? 0.6 : 1));
    }

    // Look-at layer
    const lookScale = 1 - 0.6 * smoothstep(0.5, 3, speed);
    this.look.yaw = damp(this.look.yaw, this.look.ty * lookScale, 6, dt);
    this.look.pitch = damp(this.look.pitch, this.look.tp * lookScale, 6, dt);
    this.turnHead(this.look.yaw, this.look.pitch, 1);
  }

  /** Rotate `boneName` so it points toward `dirChar` (character space: +x = his left, +z = forward). */
  aim(boneName, childName, dirChar, weight) {
    const bone = this.bones[boneName], child = this.bones[childName];
    if (!bone || !child || weight <= 0) return;
    const bw = bone.getWorldPosition(_v), cw = child.getWorldPosition(_v2);
    const cur = cw.sub(bw).normalize();
    const target = new THREE.Vector3(...dirChar).normalize().applyQuaternion(this.object.getWorldQuaternion(_q2));
    const swing = new THREE.Quaternion().setFromUnitVectors(cur, target);
    swing.slerp(new THREE.Quaternion(), 1 - weight);
    const world = bone.getWorldQuaternion(new THREE.Quaternion());
    const parentWorld = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentWorld.invert().multiply(swing.multiply(world)));
    bone.updateMatrixWorld(true);
  }

  turnHead(yaw, pitch, w) {
    const neck = this.bones.Neck, head = this.bones.Head;
    if (!head) return;
    const rootQ = this.object.getWorldQuaternion(new THREE.Quaternion());
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rootQ);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(rootQ);
    for (const [bone, k] of [[neck, 0.35], [head, 0.65]]) {
      if (!bone) continue;
      const rot = new THREE.Quaternion().setFromAxisAngle(up, yaw * k * w).multiply(new THREE.Quaternion().setFromAxisAngle(right, pitch * k * w));
      const world = bone.getWorldQuaternion(new THREE.Quaternion());
      const parentWorld = bone.parent.getWorldQuaternion(new THREE.Quaternion());
      bone.quaternion.copy(parentWorld.invert().multiply(rot.multiply(world)));
      bone.updateMatrixWorld(true);
    }
  }

  applyGesture(id, u, t, k) {
    const A = (b, c, d) => this.aim(b, c, d, k);
    switch (id) {
      case "nlp": { // palm-up scanning sweep with the right hand
        const sw = 0.35 * Math.sin(t * 1.4);
        A("RightArm", "RightForeArm", [-0.3 + sw, -0.35, 0.88]);
        A("RightForeArm", "RightHand", [-0.18 + sw, 0.05, 1]);
        this.turnHead(-0.35 + sw, 0.15, k);
        break;
      }
      case "llm": { // both hands raised, conducting
        const o = 0.12 * Math.sin(t * 3.2);
        A("LeftArm", "LeftForeArm", [0.5, 0.62 + o, 0.5]); A("LeftForeArm", "LeftHand", [0.25, 0.9 + o, 0.3]);
        A("RightArm", "RightForeArm", [-0.5, 0.62 - o, 0.5]); A("RightForeArm", "RightHand", [-0.25, 0.9 - o, 0.3]);
        this.turnHead(0, -0.25, k);
        break;
      }
      case "cv": { // tap the right temple
        const tap = u > 0.28 && u < 0.62 ? 0.08 * Math.sin(t * 16) : 0;
        A("RightArm", "RightForeArm", [-0.85, 0.18, 0.3]);
        A("RightForeArm", "RightHand", [0.55, 0.78 + tap, 0.05]);
        this.turnHead(-0.12, 0, k);
        break;
      }
      case "full": { // fast typing on a projected console
        const f = 0.08 * Math.sin(t * 24);
        A("LeftArm", "LeftForeArm", [0.18, -0.62, 0.75]); A("LeftForeArm", "LeftHand", [-0.12, -0.12 + f, 1]);
        A("RightArm", "RightForeArm", [-0.18, -0.62, 0.75]); A("RightForeArm", "RightHand", [0.12, -0.12 - f, 1]);
        this.turnHead(0, 0.35, k);
        break;
      }
      case "data": { // clean upward swipe
        const up = smoothstep(0.18, 0.5, u);
        A("RightArm", "RightForeArm", [-0.28, -0.9 + 1.85 * up, 0.35 - 0.2 * up]);
        A("RightForeArm", "RightHand", [-0.2, -0.6 + 1.6 * up, 0.5 - 0.3 * up]);
        this.turnHead(-0.1, -0.3 * up, k);
        break;
      }
      case "core": { // arms crossed (nod comes from the "agree" clip)
        A("LeftArm", "LeftForeArm", [0.22, -0.78, 0.55]); A("LeftForeArm", "LeftHand", [-0.95, 0.1, 0.22]);
        A("RightArm", "RightForeArm", [-0.22, -0.78, 0.55]); A("RightForeArm", "RightHand", [0.95, 0.16, 0.16]);
        break;
      }
    }
  }
}
