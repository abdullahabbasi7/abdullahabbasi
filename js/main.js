import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ZONES, PATH, SKILLS } from "./data.js";
import { buildWorld } from "./world.js";
import { ProceduralCharacter } from "./character.js";
import { loadGlbCharacter } from "./glbCharacter.js";
import { SkillFX, Dioramas } from "./effects.js";
import { HUD } from "./hud.js";
import { clamp, damp, dampAngle, angleDiff, smoothstep, isTouch, reducedMotion } from "./util.js";

const $ = (id) => document.getElementById(id);
const gsap = window.gsap;
const TIPS = [
  "Hold Tab to open the skill wheel.",
  "Press F to switch to free roam and walk with WASD.",
  "Click a blip on the mini-map to walk straight there.",
  "Stop inside a yellow marker to open a mission briefing.",
];
const PX_PER_M = 44;

const state = {
  mode: "guided", started: false, paused: false, timeScale: 1,
  cam: "intro", camZone: null, showcaseUntil: 0,
  activeZone: null, lastScrollAt: 0, snapping: false,
  autoTarget: null, keys: new Set(), orbit: { yaw: 0, pitch: 0.18 },
  joy: { x: 0, y: 0 }, mouse: new THREE.Vector2(0, 0), mouseMoved: false,
};

/* ---------------- boot ---------------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $("scene"), antialias: true, powerPreference: "high-performance" });
  if (!renderer.getContext()) throw new Error("no context");
} catch (e) {
  showFallback();
  throw e;
}

const touch = isTouch();
const quality = touch || window.innerWidth < 900 ? "low" : "high";
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === "high" ? 1.75 : 1.35));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1200);

let composer = null;
if (quality === "high") {
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.16, 0.35, 0.93));
  composer.addPass(new OutputPass());
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.setPixelRatio(renderer.getPixelRatio());
}

const loaderFill = $("loader-fill");
const setProgress = (p) => { loaderFill.style.width = `${Math.round(p * 100)}%`; document.querySelector(".loader-bar").setAttribute("aria-valuenow", String(Math.round(p * 100))); };
let tipI = 0;
const tipTimer = setInterval(() => { tipI = (tipI + 1) % TIPS.length; $("loader-tip").textContent = TIPS[tipI]; }, 3200);

const hud = new HUD({
  onBlip: (zone) => goToZone(zone),
  onWheelPick: (skill) => pickSkill(skill),
  onWheelOpen: () => gsap.to(state, { timeScale: 0.25, duration: 0.35, ease: "power2.out" }),
  onWheelClose: (picked) => { gsap.killTweensOf(state, "timeScale"); state.timeScale = 1; if (!picked) hud.setStats(null); },
  onBriefClose: () => { hud.closeBriefing(); state.briefDismissed = state.activeZone?.id; exitMissionCamera(); },
});

let world, character, skillFx, dioramas;
const player = { pos: new THREE.Vector3(0, 0, PATH.start), heading: Math.PI, speed: 0, turnRate: 0 };

async function init() {
  setProgress(0.08);
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
  setProgress(0.25);
  world = buildWorld(scene, { quality });
  hud.mapShapes = world.mapShapes;
  setProgress(0.5);
  character = (await loadGlbCharacter((p) => setProgress(0.5 + p * 0.12)).catch((e) => { console.error("Character model failed, using the built-in figure", e); return null; })) || new ProceduralCharacter();
  character.object.position.copy(player.pos);
  scene.add(character.object);
  setProgress(0.65);
  skillFx = new SkillFX(scene);
  dioramas = new Dioramas(scene, ZONES);
  setProgress(0.8);
  layoutScrollTrack();
  setIntroCamera(0);
  character.update(0.016, { speed: 0 });
  world.followSun(player.pos);
  renderer.compile(scene, camera);
  render();
  setProgress(1);
  const start = $("btn-start"), skip = $("btn-skip");
  start.disabled = false; skip.disabled = false; start.textContent = "Start";
  start.focus({ preventScroll: true });
  start.addEventListener("click", () => begin(!reducedMotion()));
  skip.addEventListener("click", () => begin(false));
  requestAnimationFrame(loop);
}

function begin(withIntro) {
  clearInterval(tipTimer);
  $("loader").classList.add("gone");
  setTimeout(() => { $("loader").style.display = "none"; }, 700);
  document.body.classList.add("locked");
  window.scrollTo(0, 0);
  if (withIntro) playIntro(); else finishIntro(true);
}

/* ---------------- intro: satellite zoom with flash cuts ---------------- */
const introCam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), blend: 0 };
function setIntroCamera(stage) {
  const p = player.pos;
  const stages = [
    { pos: [p.x + 0.01, 300, p.z - 70], look: [p.x, 0, p.z - 70] },
    { pos: [p.x + 0.01, 95, p.z - 14], look: [p.x, 0, p.z - 14] },
    { pos: [p.x + 0.01, 26, p.z + 2], look: [p.x, 0, p.z] },
  ];
  const s = stages[stage];
  introCam.pos.set(...s.pos); introCam.look.set(...s.look);
  camera.position.copy(introCam.pos); camera.lookAt(introCam.look);
}
function flash() { gsap.fromTo("#flash", { opacity: 0.95 }, { opacity: 0, duration: 0.45, ease: "power2.out" }); }
function playIntro() {
  state.cam = "intro";
  const tl = gsap.timeline();
  tl.call(() => { setIntroCamera(0); flash(); })
    .to(introCam.pos, { y: 240, duration: 1.0, ease: "none", onUpdate: () => { camera.position.copy(introCam.pos); camera.lookAt(introCam.look); } })
    .call(() => { setIntroCamera(1); flash(); })
    .to(introCam.pos, { y: 70, duration: 0.9, ease: "none", onUpdate: () => { camera.position.copy(introCam.pos); camera.lookAt(introCam.look); } })
    .call(() => { setIntroCamera(2); flash(); })
    .to(introCam, { blend: 1, duration: 1.9, ease: "power3.inOut", onUpdate: () => {
      const tgt = followCameraTarget();
      camera.position.lerpVectors(introCam.pos, tgt.pos, introCam.blend);
      const lk = introCam.look.clone().lerp(tgt.look, introCam.blend);
      camera.lookAt(lk);
    } })
    .call(() => finishIntro(false));
  $("btn-skip").onclick = null;
  window.addEventListener("keydown", function skipOnEsc(e) { if (e.key === "Escape" && state.cam === "intro") { tl.kill(); finishIntro(true); window.removeEventListener("keydown", skipOnEsc); } });
}
function finishIntro(instant) {
  state.cam = "follow";
  state.started = true;
  const t = followCameraTarget();
  camRig.pos.copy(t.pos); camRig.look.copy(t.look); camRig.r = undefined;
  if (instant) { camera.position.copy(t.pos); camera.lookAt(t.look); }
  document.body.classList.remove("locked");
  $("hud").hidden = false;
  gsap.from("#hud-stats, #minimap-wrap, #hud-controls", { opacity: 0, duration: 0.6, stagger: 0.08 });
  hud.caption("Scroll to walk down Margalla Avenue. Stop in a marker to open a mission.", 6);
  setTimeout(() => hud.hint(touch ? "Scroll to walk, or switch to free roam" : "Scroll to walk. Press F for free roam, hold Tab for skills", 5), 600);
}

/* ---------------- guided scroll ---------------- */
function layoutScrollTrack() {
  const len = PATH.start - PATH.end;
  $("scroll-track").style.height = `${window.innerHeight + len * PX_PER_M}px`;
}
const scrollMax = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
const scrollToZ = (y) => PATH.start - (y / scrollMax()) * (PATH.start - PATH.end);
const zToScroll = (z) => ((PATH.start - z) / (PATH.start - PATH.end)) * scrollMax();

window.addEventListener("scroll", () => { state.lastScrollAt = performance.now(); }, { passive: true });

function smoothScrollTo(y, duration = 1.2) {
  state.snapping = true;
  const o = { y: window.scrollY };
  gsap.to(o, { y, duration, ease: "power2.inOut", onUpdate: () => window.scrollTo(0, o.y), onComplete: () => { state.snapping = false; state.lastScrollAt = performance.now(); } });
}

function maybeSnap() {
  if (state.mode !== "guided" || state.snapping || !state.started) return;
  if (performance.now() - state.lastScrollAt < 320) return;
  const z = scrollToZ(window.scrollY);
  let best = null;
  for (const zn of ZONES) { const d = Math.abs(zn.z - z); if (d < 7 && d > 0.15 && (!best || d < Math.abs(best.z - z))) best = zn; }
  if (best) smoothScrollTo(zToScroll(best.z), 0.7);
  state.lastScrollAt = Infinity; // only once per scroll gesture
}

function goToZone(zone) {
  if (state.mode === "guided") smoothScrollTo(zToScroll(zone.z), clamp(Math.abs(zone.z - player.pos.z) / 30, 0.8, 2.6));
  else state.autoTarget = new THREE.Vector3(0, 0, zone.z);
  hud.caption(`Heading to ${zone.name}.`, 2.5);
}

/* ---------------- free roam ---------------- */
function setMode(mode) {
  state.mode = mode;
  const free = mode === "free";
  document.body.classList.toggle("free-roam", free);
  const b = $("btn-mode");
  b.setAttribute("aria-pressed", String(free));
  b.textContent = free ? "Guided scroll" : "Free roam";
  $("joystick").hidden = !(free && touch);
  state.autoTarget = null;
  if (free) {
    state.orbit.yaw = Math.PI * 0 + 0; // camera behind, looking down -z
    hud.hint(touch ? "Drag the stick to walk, drag the scene to look around" : "WASD or arrows to walk, Shift to jog, drag to look around", 4.5);
  } else {
    // keep the scroll position in step with where Abdullah is standing
    const z = clamp(player.pos.z, PATH.end, PATH.start);
    window.scrollTo(0, zToScroll(z));
    state.lastScrollAt = performance.now();
  }
}

/* ---------------- camera ---------------- */
const camRig = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
const tmpV = new THREE.Vector3();
function followCameraTarget() {
  const p = player.pos;
  if (state.mode === "free") {
    const d = 5.4, y = state.orbit.yaw, pt = state.orbit.pitch;
    const pos = new THREE.Vector3(p.x + Math.sin(y) * Math.cos(pt) * d + Math.cos(y) * 0.6, p.y + 1.55 + Math.sin(pt) * d, p.z + Math.cos(y) * Math.cos(pt) * d - Math.sin(y) * 0.6);
    const look = new THREE.Vector3(p.x - Math.sin(y) * 4 + Math.cos(y) * 0.4, p.y + 1.35, p.z - Math.cos(y) * 4 - Math.sin(y) * 0.4);
    return { pos, look };
  }
  return { pos: new THREE.Vector3(p.x + 1.05, 2.05, p.z + 5.4), look: new THREE.Vector3(p.x + 0.35, 1.35, p.z - 6) };
}
function missionCameraTarget(zone) {
  if (window.innerWidth < 760) { // briefing is a bottom sheet on phones: frame both high in the view
    if (zone.z < PATH.houseFront) return { pos: new THREE.Vector3(1.6, 3.3, zone.z + 7.9), look: new THREE.Vector3(1.6, -1.7, zone.z - 0.2) };
    return { pos: new THREE.Vector3(1.9, 4.6, zone.z + 12.8), look: new THREE.Vector3(1.9, -2.9, zone.z - 0.2) };
  }
  return { pos: new THREE.Vector3(-0.6, 1.95, zone.z + 7.4), look: new THREE.Vector3(-0.55, 1.3, zone.z - 0.4) };
}
function showcaseCameraTarget() {
  const h = player.heading, p = player.pos;
  const lx = 1.4, lz = 4.6; // in front, three-quarter
  const pos = new THREE.Vector3(p.x + Math.sin(h) * lz + Math.cos(h) * lx, 1.75, p.z + Math.cos(h) * lz - Math.sin(h) * lx);
  return { pos, look: new THREE.Vector3(p.x, 1.45, p.z) };
}
function exitMissionCamera() { state.cam = "follow"; character.setPresent(false); }

const occRay = new THREE.Raycaster();
function unoccluded(pivot, pos) {
  // pull the camera in front of any wall between it and Abdullah
  const dir = pos.clone().sub(pivot); const dist = dir.length(); if (dist < 0.01) return pos;
  dir.divideScalar(dist);
  occRay.set(pivot, dir); occRay.far = dist;
  const hit = occRay.intersectObjects(world.occluders, false)[0];
  return hit ? pivot.clone().addScaledVector(dir, Math.max(0.6, hit.distance - 0.35)) : pos;
}

function updateCamera(dt, now) {
  if (state.cam === "intro") return;
  if (state.cam === "cutscene") { updateCutsceneCamera(); return; }
  let tgt;
  if (state.cam === "showcase" && now < state.showcaseUntil) tgt = showcaseCameraTarget();
  else if (state.cam === "showcase") { state.cam = state.activeZone && state.briefDismissed !== state.activeZone.id ? "mission" : "follow"; tgt = followCameraTarget(); }
  else if (state.cam === "mission" && state.activeZone) tgt = missionCameraTarget(state.activeZone);
  else tgt = followCameraTarget();
  const lambda = state.cam === "follow" ? (state.mode === "free" ? 8 : 5) : 2.6;
  // orbit around a pivot at Abdullah's chest: damp angle, distance and height separately
  const piv = player.pos;
  const tAng = Math.atan2(tgt.pos.x - piv.x, tgt.pos.z - piv.z), tR = Math.hypot(tgt.pos.x - piv.x, tgt.pos.z - piv.z);
  if (camRig.r === undefined) { camRig.ang = tAng; camRig.r = tR; camRig.y = tgt.pos.y; }
  camRig.ang = dampAngle(camRig.ang, tAng, lambda, dt);
  camRig.r = damp(camRig.r, tR, lambda, dt);
  camRig.y = damp(camRig.y, tgt.pos.y, lambda, dt);
  camRig.pos.set(piv.x + Math.sin(camRig.ang) * camRig.r, camRig.y, piv.z + Math.cos(camRig.ang) * camRig.r);
  if (world.occluders.length) camRig.pos.copy(unoccluded(tmpV.set(piv.x, 1.55, piv.z).clone(), camRig.pos));
  camRig.look.x = damp(camRig.look.x, tgt.look.x, lambda, dt);
  camRig.look.y = damp(camRig.look.y, tgt.look.y, lambda, dt);
  camRig.look.z = damp(camRig.look.z, tgt.look.z, lambda, dt);
  camera.position.copy(camRig.pos);
  camera.lookAt(camRig.look);
}

/* ---------------- movement ---------------- */
function updatePlayer(dt) {
  const p = player.pos;
  let desiredDir = null, desiredSpeed = 0;
  const prevHeading = player.heading;

  if (state.cam === "intro" || cut.active) { /* stand still */ }
  else if (state.mode === "guided") {
    const targetZ = clamp(scrollToZ(window.scrollY), PATH.end, PATH.start);
    const dz = targetZ - p.z;
    const dist = Math.abs(dz);
    if (dist > 0.04) {
      const max = dist > 9 ? 4.3 : 1.75;
      desiredSpeed = Math.min(max, dist * 1.8);
      desiredDir = new THREE.Vector3(-p.x * 0.4, 0, Math.sign(dz)).normalize();
    }
  } else {
    let ix = 0, iz = 0;
    const k = state.keys;
    if (k.has("KeyW") || k.has("ArrowUp")) iz -= 1;
    if (k.has("KeyS") || k.has("ArrowDown")) iz += 1;
    if (k.has("KeyA") || k.has("ArrowLeft")) ix -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) ix += 1;
    ix += state.joy.x; iz += state.joy.y;
    const mag = Math.min(1, Math.hypot(ix, iz));
    if (mag > 0.08) {
      state.autoTarget = null;
      const y = state.orbit.yaw;
      // camera-relative: forward is away from the camera
      const fx = -Math.sin(y), fz = -Math.cos(y), rx = Math.cos(y), rz = -Math.sin(y);
      desiredDir = new THREE.Vector3(rx * ix + fx * -iz, 0, rz * ix + fz * -iz).normalize();
      const jog = k.has("ShiftLeft") || k.has("ShiftRight") || mag > 0.92 && state.joy.x * state.joy.x + state.joy.y * state.joy.y > 0.85;
      desiredSpeed = (jog ? 4.0 : 1.75) * mag;
    } else if (state.autoTarget) {
      const d = tmpV.subVectors(state.autoTarget, p); d.y = 0;
      const dist = d.length();
      if (dist < 0.08) state.autoTarget = null;
      else { desiredDir = d.normalize().clone(); desiredSpeed = Math.min(dist > 9 ? 4.2 : 1.75, dist * 1.8); }
    }
  }

  player.speed = damp(player.speed, desiredSpeed, desiredSpeed > player.speed ? 4 : 7, dt);
  if (desiredDir && player.speed > 0.05) {
    const targetHeading = Math.atan2(desiredDir.x, desiredDir.z);
    player.heading = dampAngle(player.heading, targetHeading, 9, dt);
    // move mostly along the facing direction so the body leads the motion
    const align = Math.max(0, Math.cos(angleDiff(player.heading, targetHeading)));
    p.x += Math.sin(player.heading) * player.speed * dt * align;
    p.z += Math.cos(player.heading) * player.speed * dt * align;
  } else if (cut.active) {
    // heading is fixed for the shots
  } else if (state.cam === "mission" && state.activeZone) {
    // face the camera at three-quarters while presenting the hologram
    const c = missionCameraTarget(state.activeZone).pos;
    player.heading = dampAngle(player.heading, Math.atan2(c.x - p.x, c.z - p.z) + 0.35, 4, dt);
  } else if (state.cam === "showcase") {
    // hold heading during the skill showcase
  } else if (state.mode === "guided" && player.speed < 0.05) {
    player.heading = dampAngle(player.heading, Math.PI, 3, dt);
  }

  // walls, garden gate, furniture, and the hologram pedestals
  world.clampToBounds(p);
  for (const zn of ZONES) {
    const cx = 3.4, cz = zn.z - 0.4, dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
    if (d < 1.4 && d > 0.0001) { p.x = cx + (dx / d) * 1.4; p.z = cz + (dz / d) * 1.4; }
  }

  player.turnRate = angleDiff(prevHeading, player.heading) / Math.max(dt, 1e-4);
  character.object.position.copy(p);
  character.object.rotation.y = player.heading;
}

/* ---------------- zones ---------------- */
function updateZones() {
  const p = player.pos;
  // nearest zone name for the HUD
  let near = null;
  for (const zn of ZONES) if (Math.abs(zn.z - p.z) < 9) near = zn;
  hud.setZoneName(near ? near.name : p.z < PATH.end + 2 ? "Margalla Hills view" : "Margalla Avenue");

  let inside = null;
  for (const zn of ZONES) if (Math.hypot(p.x, p.z - zn.z) < 1.5) inside = zn;
  const settled = player.speed < 0.3 && (state.mode === "free" || Math.abs(scrollToZ(window.scrollY) - (inside?.z ?? 1e9)) < 1.6);

  if (inside && settled && state.activeZone?.id !== inside.id) {
    activateZone(inside);
  } else if (state.activeZone && (!inside || inside.id !== state.activeZone.id) && Math.hypot(p.x, p.z - state.activeZone.z) > 2.2) {
    deactivateZone();
  }
}
function activateZone(zn) {
  state.activeZone = zn;
  state.briefDismissed = null;
  dioramas.setActive(zn.id);
  character.setPresent(true, 1);
  if (!cut.seen.has(zn.id) && !reducedMotion() && state.cam !== "showcase") { startCutscene(zn); return; }
  if (state.cam !== "showcase") state.cam = "mission";
  hud.openBriefing(zn, { openWheel: () => hud.openWheel(false) });
  hud.caption(zn.caption, 6);
}

/* ---------------- cutscenes: letterbox, three cuts, then the briefing ---------------- */
const cut = { active: false, zone: null, shots: [], i: 0, t: 0, seen: new Set() };
function startCutscene(zn) {
  cut.active = true; cut.zone = zn; cut.i = 0; cut.t = 0; cut.seen.add(zn.id);
  state.cam = "cutscene";
  const p = player.pos.clone();
  // face the mission camera at three-quarters, so every shot sees the same pose
  const mc = missionCameraTarget(zn).pos;
  player.heading = Math.atan2(mc.x - p.x, mc.z - p.z) + 0.35;
  character.object.rotation.y = player.heading;
  const f = new THREE.Vector3(Math.sin(player.heading), 0, Math.cos(player.heading));
  const left = new THREE.Vector3(f.z, 0, -f.x);
  const head = p.clone().add(new THREE.Vector3(0, 1.6, 0));
  const D = new THREE.Vector3(3.4, 1.9, zn.z - 0.4);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // over-the-shoulder: behind Abdullah on the far side from the hologram, offset to one shoulder
  const away = new THREE.Vector3(p.x - D.x, 0, p.z - D.z).normalize(), perp = new THREE.Vector3(away.z, 0, -away.x);
  const ots = (back, side) => p.clone().addScaledVector(away, back).addScaledVector(perp, side).add(V(0, 1.78, 0));
  // the built-in figure has a simple face, so it gets a medium shot; a real avatar gets a close-up
  const close = character.isRealistic ? [1.35, 1.1, 0.6] : [2.6, 2.25, 0.9];
  cut.shots = [
    { dur: 1.6, from: { pos: p.clone().add(V(-5.6, 3.7, 7.4)), look: V(1.6, 1.1, zn.z - 0.4) }, to: { pos: p.clone().add(V(-4.6, 3.2, 6.3)), look: V(1.7, 1.25, zn.z - 0.4) } },
    { dur: 1.5, from: { pos: ots(1.7, 0.5), look: D.clone() }, to: { pos: ots(1.4, 0.45), look: D.clone().add(V(0, -0.1, 0)) }, start: () => character.playGesture(zn.gesture || "core", 3.3) },
    { dur: 1.7, from: { pos: head.clone().addScaledVector(f, close[0]).addScaledVector(left, close[2]).add(V(0, character.isRealistic ? 0.04 : -0.15, 0)), look: head.clone().add(V(0, character.isRealistic ? -0.06 : -0.35, 0)) }, to: { pos: head.clone().addScaledVector(f, close[1]).addScaledVector(left, close[2] * 0.85).add(V(0, character.isRealistic ? 0.02 : -0.15, 0)), look: head.clone().add(V(0, character.isRealistic ? -0.05 : -0.35, 0)) } },
  ];
  document.body.classList.add("cutscene");
  hud.caption(zn.caption, 5.2);
  cut.shots[0].start?.();
}
function updateCutsceneCamera() {
  const s = cut.shots[cut.i]; if (!s) return;
  const u = smoothstep(0, 1, cut.t / s.dur);
  const pos = s.from.pos.clone().lerp(s.to.pos, u), look = s.from.look.clone().lerp(s.to.look, u);
  camera.position.copy(world.occluders.length ? unoccluded(new THREE.Vector3(player.pos.x, 1.55, player.pos.z), pos) : pos);
  camera.lookAt(look);
}
function tickCutscene(dt) {
  if (!cut.active) return;
  cut.t += dt;
  if (cut.t >= cut.shots[cut.i].dur) { cut.i++; cut.t = 0; if (cut.i >= cut.shots.length) return endCutscene(); cut.shots[cut.i].start?.(); }
}
function endCutscene(skipped = false) {
  if (!cut.active) return;
  cut.active = false;
  document.body.classList.remove("cutscene");
  // hand over to the mission camera from wherever the last shot left it
  const piv = player.pos;
  camRig.ang = Math.atan2(camera.position.x - piv.x, camera.position.z - piv.z);
  camRig.r = Math.hypot(camera.position.x - piv.x, camera.position.z - piv.z);
  camRig.y = camera.position.y;
  camRig.look.copy(tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(2).add(camera.position));
  if (state.activeZone && state.activeZone.id === cut.zone.id) {
    state.cam = "mission";
    hud.openBriefing(cut.zone, { openWheel: () => hud.openWheel(false) });
    if (skipped) hud.caption(cut.zone.caption, 4);
  } else state.cam = "follow";
}
function skipCutscene() { if (cut.active) endCutscene(true); }
function deactivateZone() {
  if (cut.active) endCutscene();
  state.activeZone = null;
  dioramas.setActive(null);
  hud.closeBriefing();
  if (state.cam === "mission") exitMissionCamera();
  character.setPresent(false);
}

/* ---------------- skills ---------------- */
function pickSkill(skill) {
  state.timeScale = 1;
  hud.setStats(skill.boost);
  setTimeout(() => hud.setStats(null), 6000);
  character.playGesture(skill.id, 4.6);
  skillFx.play(skill.id, player.pos.clone(), player.heading);
  state.cam = "showcase";
  state.showcaseUntil = performance.now() + 6200;
  hud.caption(skill.caption, 6);
}

/* ---------------- input ---------------- */
window.addEventListener("keydown", (e) => {
  if (!state.started || !$("textview").hidden) return;
  if (cut.active && ["Escape", "Space", "Enter", "Tab"].includes(e.code)) { e.preventDefault(); skipCutscene(); return; }
  if (e.code === "Tab") { e.preventDefault(); if (!e.repeat) hud.openWheel(true); return; }
  if (e.code === "Escape") { if (hud.wheel.open) hud.closeWheel(); else if (hud.briefZone) { hud.closeBriefing(); state.briefDismissed = state.activeZone?.id; exitMissionCamera(); } return; }
  if (e.target.closest && e.target.closest("button, a, input, [role=menuitem]") && (e.code === "Space" || e.code === "Enter")) return;
  if (e.code === "KeyF") { setMode(state.mode === "free" ? "guided" : "free"); return; }
  if (e.code === "KeyC") { hud.toggleSubs(); return; }
  if (/^Digit[1-6]$/.test(e.code)) { pickSkill(SKILLS[+e.code.slice(5) - 1]); return; }
  if (state.mode === "free") {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    state.keys.add(e.code);
  }
});
window.addEventListener("keyup", (e) => {
  if (e.code === "Tab") { e.preventDefault(); hud.releaseHold(); }
  state.keys.delete(e.code);
});
window.addEventListener("blur", () => state.keys.clear());

$("btn-mode").addEventListener("click", () => setMode(state.mode === "free" ? "guided" : "free"));
$("btn-wheel").addEventListener("click", () => hud.openWheel(false));
$("btn-subs").addEventListener("click", () => hud.toggleSubs());
$("btn-text").addEventListener("click", openTextView);
$("btn-text-early").addEventListener("click", openTextView);
$("tv-close").addEventListener("click", closeTextView);
function openTextView() { $("textview").hidden = false; state.paused = true; $("tv-close").focus(); }
function closeTextView() { $("textview").hidden = true; state.paused = false; if (!state.started && !$("loader").classList.contains("gone")) $("btn-start").focus(); }
function showFallback() {
  $("loader")?.classList.add("gone");
  const tv = $("textview");
  if (tv) { tv.hidden = false; $("tv-close").hidden = true; }
  try { new HUD({}); } catch { /* page view stays minimal */ }
}

// Mouse: head tracking everywhere, drag-to-orbit in free roam
const canvas = $("scene");
let drag = null;
window.addEventListener("pointermove", (e) => {
  state.mouse.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  state.mouseMoved = true;
  if (drag && state.mode === "free") {
    state.orbit.yaw -= (e.clientX - drag.x) * 0.006;
    state.orbit.pitch = clamp(state.orbit.pitch + (e.clientY - drag.y) * 0.004, -0.15, 0.85);
    drag.x = e.clientX; drag.y = e.clientY;
  }
});
window.addEventListener("wheel", () => skipCutscene(), { passive: true });
window.addEventListener("touchmove", () => skipCutscene(), { passive: true });
document.getElementById("letterbox-skip").addEventListener("click", skipCutscene);
canvas.addEventListener("pointerdown", (e) => {
  if (cut.active) { skipCutscene(); return; } if (state.mode === "free") { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); } });
window.addEventListener("pointerup", () => { drag = null; });

// Touch joystick
(() => {
  const pad = $("joystick"), knob = $("joystick-knob");
  let id = null;
  const set = (e) => {
    const r = pad.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    state.joy.x = x; state.joy.y = y;
    knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
  };
  pad.addEventListener("pointerdown", (e) => { id = e.pointerId; pad.setPointerCapture(id); set(e); e.preventDefault(); });
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === id) set(e); });
  const end = () => { id = null; state.joy.x = 0; state.joy.y = 0; knob.style.transform = ""; };
  pad.addEventListener("pointerup", end); pad.addEventListener("pointercancel", end);
})();

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer?.setSize(window.innerWidth, window.innerHeight);
  const z = player.pos.z;
  layoutScrollTrack();
  if (state.mode === "guided" && state.started) window.scrollTo(0, zToScroll(z));
});
document.addEventListener("visibilitychange", () => { state.hidden = document.hidden; });

/* ---------------- head look ---------------- */
const ray = new THREE.Raycaster();
const lookPoint = new THREE.Vector3(), headPos = new THREE.Vector3();
function updateLook() {
  if (!state.mouseMoved || touch) { character.setLook(0, 0); return; }
  ray.setFromCamera(state.mouse, camera);
  lookPoint.copy(ray.ray.origin).addScaledVector(ray.ray.direction, camera.position.distanceTo(player.pos) + 2.5);
  character.headWorldPosition(headPos);
  const local = character.object.worldToLocal(lookPoint.clone());
  const localHead = character.object.worldToLocal(headPos.clone());
  const dx = local.x - localHead.x, dy = local.y - localHead.y, dz = local.z - localHead.z;
  let yaw = Math.atan2(dx, dz);
  if (Math.abs(yaw) > 1.9) yaw = 0; // target behind the head: look ahead instead
  const pitch = -Math.atan2(dy, Math.hypot(dx, dz));
  character.setLook(yaw, pitch);
}

/* ---------------- loop ---------------- */
const timer = new THREE.Timer();
timer.connect(document);
let worldTime = 0;
function loop() {
  requestAnimationFrame(loop);
  timer.update();
  if (state.paused || state.hidden) return;
  const rawDt = Math.min(timer.getDelta(), 1 / 20);
  const dt = rawDt * state.timeScale;
  const now = performance.now();
  worldTime += dt;

  if (state.started && !cut.active) maybeSnap();
  tickCutscene(rawDt);
  updatePlayer(dt);
  updateLook();
  character.update(dt, { speed: player.speed, turnRate: player.turnRate });
  if (state.started) updateZones();
  skillFx.update(dt);
  dioramas.update(dt, player.pos);
  world.update(worldTime, player.pos);
  world.followSun(player.pos);
  updateCamera(rawDt, now);

  if (state.started) {
    const f = tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion); f.y = 0; f.normalize();
    hud.drawMinimap(player.pos, player.heading, f);
  }
  render();
}
function render() { if (composer) composer.render(); else renderer.render(scene, camera); }

// Exposed for automated checks
window.__portfolio = { cut, skipCutscene, state, player, camera, camRig, goToZone, pickSkill, setMode, hud, ZONES, zToScroll,
  teleport(z) { player.pos.set(0, 0, z); window.scrollTo(0, zToScroll(z)); state.lastScrollAt = performance.now(); } };

init();
