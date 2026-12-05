import * as THREE from "three";
import { makeLabel, canvasTexture, panel, disposeTree, clamp, smoothstep, roundRect, FONT_COND, FONT_BODY } from "./util.js";

const COL = { teal: "#13858C", amber: "#E9A21A", blue: "#2F65AE", green: "#2E8A57", ink: "#1E2A36", paper: "#FBFAF7", red: "#C8463B", cyan: "#3BA7C9" };

const holo = (color, opacity = 0.55) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, transparent: true, opacity, roughness: 0.35, metalness: 0.1, depthWrite: false });
const solid = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05 });
function edges(m, color = COL.ink, opacity = 0.9) {
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 20), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  m.add(l); return m;
}
function line(points, color, dashed = false, opacity = 0.9) {
  const g = new THREE.BufferGeometry().setFromPoints(points);
  const mat = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity }) : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const l = new THREE.Line(g, mat);
  if (dashed) l.computeLineDistances();
  return l;
}
function rectFrame(w, h, color) {
  const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2], [-w / 2, -h / 2]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  const l = line(pts, color);
  l.material.linewidth = 2;
  // corner ticks for a "locked" look
  const g = new THREE.Group(); g.add(l);
  const s = Math.min(w, h) * 0.22;
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(s, 0.025), new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false }));
    c.position.set(x * (w / 2 - s / 2), y * h / 2, 0); g.add(c);
    const c2 = new THREE.Mesh(new THREE.PlaneGeometry(0.025, s), c.material);
    c2.position.set(x * w / 2, y * (h / 2 - s / 2), 0); g.add(c2);
  }
  return g;
}
function setOpacity(group, f) {
  group.traverse((o) => {
    const m = o.material; if (!m) return;
    (Array.isArray(m) ? m : [m]).forEach((mm) => {
      if (mm.userData.base === undefined) mm.userData.base = mm.opacity ?? 1;
      mm.transparent = true; mm.opacity = mm.userData.base * f;
    });
  });
}
const lightningShape = () => {
  const s = new THREE.Shape();
  s.moveTo(0.05, 0.3); s.lineTo(-0.12, -0.02); s.lineTo(0.0, -0.02); s.lineTo(-0.06, -0.3); s.lineTo(0.13, 0.04); s.lineTo(0.01, 0.04); s.lineTo(0.08, 0.3); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false });
};

/* =========================================================================
 * Skill showcase effects: spawned around the character for a few seconds
 * ========================================================================= */
export class SkillFX {
  constructor(scene) { this.scene = scene; this.current = null; }

  play(id, position, heading) {
    this.clear();
    const group = new THREE.Group();
    group.position.copy(position);
    group.rotation.y = heading;
    const build = BUILDERS[id];
    if (!build) return;
    const update = build(group);
    this.scene.add(group);
    this.current = { group, update, t: 0, dur: 6.5 };
    setOpacity(group, 0);
  }

  clear() {
    if (!this.current) return;
    this.scene.remove(this.current.group);
    disposeTree(this.current.group);
    this.current = null;
  }

  update(dt) {
    const c = this.current; if (!c) return;
    c.t += dt;
    const f = Math.min(smoothstep(0, 0.35, c.t), 1 - smoothstep(c.dur - 0.8, c.dur, c.t));
    setOpacity(c.group, f);
    c.update(c.t, dt);
    if (c.t >= c.dur) this.clear();
  }
}

const BUILDERS = {
  nlp(g) {
    const words = [
      ["Assalam o alaikum", null], ["walima", "EVENT"], ["14 Dec", "DATE"], ["250 log", null],
      ["Bahria Hall", "VENUE"], ["biryani", "DISHES"], ["aur korma", "DISHES"], ["budget?", null],
    ];
    const tagCol = { EVENT: COL.teal, DATE: COL.blue, VENUE: COL.green, DISHES: COL.amber };
    const items = words.map(([w, tag], i) => {
      const s = makeLabel(w, { bg: "rgba(251,250,247,0.95)", fg: COL.ink, font: FONT_BODY, weight: 600, size: 56, height: 0.2, border: "rgba(30,42,54,0.35)" });
      g.add(s);
      let chip = null;
      if (tag) { chip = makeLabel(tag, { bg: tagCol[tag], fg: tag === "DISHES" ? COL.ink : COL.paper, height: 0.15, size: 56, weight: 800 }); chip.visible = false; g.add(chip); }
      return { s, chip, delay: i * 0.42, lane: i % 3 };
    });
    const badge = makeLabel("98.6% ACC", { bg: COL.ink, fg: COL.paper, height: 0.3, size: 80, weight: 800 });
    badge.position.set(0.0, 2.45, 0.4); g.add(badge);
    return (t) => {
      for (const it of items) {
        const u = clamp((t - it.delay) / 3.4, 0, 1);
        const x = 2.4 - u * 4.8;
        const y = 1.25 + it.lane * 0.32 + Math.sin(u * Math.PI) * 0.15;
        it.s.position.set(x, y, 0.85 + it.lane * 0.12);
        it.s.visible = u > 0 && u < 1;
        if (it.chip) {
          const snapped = x < -0.2;
          it.chip.visible = it.s.visible && snapped;
          it.chip.position.set(x, y + 0.2, it.s.position.z + 0.01);
          const k = snapped ? clamp((-0.2 - x) * 4, 0, 1) : 0;
          it.chip.scale.set(0.15 * it.chip.userData.aspect * (0.6 + 0.4 * k), 0.15 * (0.6 + 0.4 * k), 1);
        }
      }
      badge.scale.setScalar(1);
      badge.scale.set(0.3 * badge.userData.aspect, 0.3, 1).multiplyScalar(0.9 + 0.1 * smoothstep(1.5, 2, t));
    };
  },

  llm(g) {
    const names = ["Analyst", "Market Scout", "Valuation", "Synthesis"];
    const cols = [COL.teal, COL.blue, COL.amber, COL.green];
    const nodes = names.map((n, i) => {
      const s = edges(new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), solid(cols[i])), COL.paper, 0.6);
      const lbl = makeLabel(n, { bg: COL.paper, fg: COL.ink, height: 0.15, size: 56, border: cols[i] });
      g.add(s, lbl);
      return { s, lbl, a: (i / 4) * Math.PI * 2 };
    });
    const crystal = edges(new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), holo(COL.cyan, 0.45)), COL.teal, 1);
    crystal.position.set(0, 2.75, 0); g.add(crystal);
    const clbl = makeLabel("ChromaDB", { bg: COL.teal, fg: COL.paper, height: 0.15, size: 56 }); clbl.position.set(0, 3.2, 0); g.add(clbl);
    const beams = [];
    for (let i = 0; i < 4; i++) { const b = line([new THREE.Vector3(), new THREE.Vector3()], COL.ink, true, 0.8); g.add(b); beams.push(b); }
    const feeds = [];
    for (let i = 0; i < 4; i++) { const b = line([new THREE.Vector3(), new THREE.Vector3()], COL.teal, true, 0.7); g.add(b); feeds.push(b); }
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 8), solid(COL.ink));
    const arrows = beams.map(() => { const a = arrow.clone(); g.add(a); return a; });
    return (t) => {
      const R = 1.35;
      nodes.forEach((n, i) => {
        const a = n.a + t * 0.55;
        n.s.position.set(Math.cos(a) * R, 1.85 + Math.sin(t * 1.3 + i) * 0.08, Math.sin(a) * R);
        n.s.rotation.y = t;
        n.lbl.position.copy(n.s.position).add(new THREE.Vector3(0, 0.28, 0));
      });
      crystal.rotation.y = t * 0.8;
      nodes.forEach((n, i) => {
        const nx = nodes[(i + 1) % 4].s.position;
        const p = beams[i].geometry.attributes.position;
        p.setXYZ(0, n.s.position.x, n.s.position.y, n.s.position.z); p.setXYZ(1, nx.x, nx.y, nx.z); p.needsUpdate = true;
        beams[i].computeLineDistances(); beams[i].material.dashOffset = -t * 0.6;
        const mid = n.s.position.clone().lerp(nx, 0.62);
        arrows[i].position.copy(mid);
        arrows[i].lookAt(nx); arrows[i].rotateX(Math.PI / 2);
        const q = feeds[i].geometry.attributes.position;
        q.setXYZ(0, n.s.position.x, n.s.position.y, n.s.position.z); q.setXYZ(1, 0, 2.75, 0); q.needsUpdate = true;
        feeds[i].computeLineDistances(); feeds[i].material.dashOffset = -t * 0.8;
      });
    };
  },

  cv(g) {
    const fig = new THREE.Group();
    const wire = new THREE.LineBasicMaterial({ color: COL.green, transparent: true, opacity: 0.9 });
    const part = (geo, x, y, z) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo), wire); l.position.set(x, y, z); fig.add(l); return l; };
    part(new THREE.SphereGeometry(0.13, 8, 6), 0, 1.6, 0);
    part(new THREE.BoxGeometry(0.42, 0.55, 0.22), 0, 1.18, 0);
    part(new THREE.BoxGeometry(0.12, 0.6, 0.12), -0.3, 1.15, 0); part(new THREE.BoxGeometry(0.12, 0.6, 0.12), 0.3, 1.15, 0);
    part(new THREE.BoxGeometry(0.15, 0.82, 0.15), -0.11, 0.45, 0); part(new THREE.BoxGeometry(0.15, 0.82, 0.15), 0.11, 0.45, 0);
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), holo(COL.amber, 0.7)); hat.position.y = 1.66; fig.add(hat);
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.4, 0.24), holo("#F07F2E", 0.45)); vest.position.y = 1.2; fig.add(vest);
    fig.position.set(1.35, 0, 0.5);
    g.add(fig);
    const boxH = rectFrame(0.45, 0.42, COL.green); const boxV = rectFrame(0.62, 0.7, COL.green);
    const tagH = makeLabel("HELMET 0.97", { bg: COL.green, fg: COL.paper, height: 0.13, size: 56 });
    const tagV = makeLabel("SAFETY VEST 0.95", { bg: COL.green, fg: COL.paper, height: 0.13, size: 56 });
    g.add(boxH, boxV, tagH, tagV);
    return (t) => {
      fig.rotation.y = t * 0.9;
      const lock = smoothstep(0.6, 1.4, t);
      const sH = 1 + (1 - lock) * 0.6, sV = 1 + (1 - smoothstep(0.9, 1.7, t)) * 0.6;
      boxH.position.set(fig.position.x, 1.63, fig.position.z + 0.3); boxH.scale.setScalar(sH);
      boxV.position.set(fig.position.x, 1.2, fig.position.z + 0.3); boxV.scale.setScalar(sV);
      tagH.position.set(fig.position.x - 0.05, 1.63 + 0.21 * sH + 0.08, fig.position.z + 0.31);
      tagV.position.set(fig.position.x + 0.0, 1.2 - 0.35 * sV - 0.08, fig.position.z + 0.31);
      tagH.visible = lock > 0.95; tagV.visible = smoothstep(0.9, 1.7, t) > 0.95;
    };
  },

  full(g) {
    const code = canvasTexture(512, 300, (ctx, w, h) => {
      ctx.fillStyle = "rgba(30,42,54,0.92)"; ctx.fillRect(0, 0, w, h);
      ctx.font = `600 22px ${FONT_BODY}`;
      const lines = [["@app.post(\"/bookings\")", "#E9A21A"], ["async def create(msg: Inquiry):", "#FBFAF7"], ["    fields = reader.parse(msg.text)", "#9FD3D7"], ["    async with db.tenant(msg.org):", "#FBFAF7"], ["        return await save(fields)", "#9FD3D7"], ["", ""], ["$ pytest -q   46 passed", "#7FD19B"]];
      lines.forEach(([s, c], i) => { ctx.fillStyle = c; ctx.fillText(s, 22, 40 + i * 36); });
    });
    const consoleP = panel(1.1, 0.64, code, { depthWrite: false });
    consoleP.position.set(0, 1.2, 0.62); consoleP.rotation.x = -0.75; g.add(consoleP);
    const stage = (x, obj, label, col) => { obj.position.set(x, 2.2, 0.3); g.add(obj); const l = makeLabel(label, { bg: col, fg: col === COL.amber ? COL.ink : COL.paper, height: 0.14, size: 56 }); l.position.set(x, 1.88, 0.31); g.add(l); return obj; };
    const br = makeLabel("</>", { bg: COL.paper, fg: COL.blue, height: 0.32, size: 90, weight: 800, border: COL.blue });
    const bolt = new THREE.Mesh(lightningShape(), solid(COL.amber)); bolt.geometry.center();
    const db = new THREE.Group(); for (let i = 0; i < 3; i++) { const d = edges(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 24), solid(COL.blue)), COL.paper, 0.7); d.position.y = i * 0.11 - 0.11; db.add(d); }
    const cubes = new THREE.Group(); [[-0.1, -0.08], [0.1, -0.08], [0, 0.1]].forEach(([x, y]) => { const c = edges(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), solid(COL.teal)), COL.paper, 0.8); c.position.set(x, y, 0); cubes.add(c); });
    const parts = [stage(-1.5, br, "React / Next.js", COL.blue), stage(-0.5, bolt, "FastAPI", COL.amber), stage(0.5, db, "PostgreSQL", COL.blue), stage(1.5, cubes, "Docker", COL.teal)];
    const links = [0, 1, 2].map((i) => { const l = line([new THREE.Vector3(-1.5 + i + 0.22, 2.2, 0.3), new THREE.Vector3(-0.5 + i - 0.22, 2.2, 0.3)], COL.ink, false, 0.9); g.add(l); return l; });
    return (t) => {
      parts.forEach((p, i) => { const k = smoothstep(0.3 + i * 0.35, 0.6 + i * 0.35, t); p.scale.setScalar(0.001 + k * (p === br ? 1 : 1)); if (p === br) p.scale.set(0.32 * br.userData.aspect * k + 0.001, 0.32 * k + 0.001, 1); p.position.y = 2.2 + (1 - k) * 0.4; });
      links.forEach((l, i) => { l.visible = t > 0.8 + i * 0.35; });
      bolt.rotation.y = Math.sin(t * 2) * 0.4; db.rotation.y = t * 0.6; cubes.rotation.y = -t * 0.5;
    };
  },

  data(g) {
    const rows = 5, cols = 6;
    const cell = new THREE.BoxGeometry(0.16, 0.06, 0.04);
    const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 1, 0.14).translate(0, 0.5, 0), solid(COL.teal), rows * cols);
    const heights = []; const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const sc = new THREE.Vector3(); const p = new THREE.Vector3();
    const palette = [COL.teal, COL.blue, COL.amber, COL.green].map((c) => new THREE.Color(c));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; heights.push(0.2 + Math.abs(Math.sin(r * 1.7 + c * 0.9)) * 0.9); bars.setColorAt(i, palette[(r + c) % 4]); }
    g.add(bars);
    const heat = panel(0.9, 0.6, canvasTexture(240, 160, (ctx) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { const v = 0.5 + 0.5 * Math.sin(x * 1.3 + y * 2.1); ctx.fillStyle = `rgb(${Math.round(240 - v * 120)},${Math.round(225 - v * 80)},${Math.round(190 - v * 40)})`; ctx.fillRect(x * 40, y * 40, 39, 39); }
    }), { depthWrite: false });
    heat.position.set(-1.45, 1.75, 0.35); heat.rotation.y = 0.5; g.add(heat);
    const tree = new THREE.Group();
    const nodePos = [[0, 0.45], [-0.3, 0.1], [0.3, 0.1], [-0.45, -0.25], [-0.15, -0.25], [0.3, -0.25]];
    nodePos.forEach(([x, y], i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), solid(i === 0 ? COL.amber : COL.green)); s.position.set(x, y, 0); tree.add(s); });
    [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5]].forEach(([a, b]) => tree.add(line([new THREE.Vector3(...nodePos[a], 0), new THREE.Vector3(...nodePos[b], 0)], COL.ink)));
    tree.position.set(1.45, 1.75, 0.35); tree.rotation.y = -0.5; g.add(tree);
    const lbl = makeLabel("df.groupby(\"dept\").mean()", { bg: COL.ink, fg: COL.paper, height: 0.15, size: 52, font: FONT_BODY, weight: 600 }); lbl.position.set(0, 2.55, 0.5); g.add(lbl);
    return (t) => {
      const grow = smoothstep(1.0, 2.2, t);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const hh = 0.04 + heights[i] * grow * 0.75;
        p.set((c - (cols - 1) / 2) * 0.19, 1.05 + (1 - grow) * r * 0.08, 0.45 + r * 0.17 * (0.4 + 0.6 * grow));
        sc.set(1, hh, 1);
        m.compose(p, q, sc); bars.setMatrixAt(i, m);
      }
      bars.instanceMatrix.needsUpdate = true;
      heat.scale.setScalar(smoothstep(1.6, 2.2, t) + 0.001); tree.scale.setScalar(smoothstep(1.9, 2.5, t) + 0.001);
    };
  },

  core(g) {
    const langs = ["Python", "TypeScript", "C++", "Java", "SQL", "pytest", "Git"];
    const cols = [COL.blue, COL.blue, COL.ink, COL.red, COL.teal, COL.green, COL.amber];
    const chips = langs.map((l, i) => { const s = makeLabel(l, { bg: cols[i], fg: cols[i] === COL.amber ? COL.ink : COL.paper, height: 0.2, size: 64, weight: 800 }); g.add(s); return s; });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.035, 10, 80), new THREE.MeshStandardMaterial({ color: COL.green, emissive: COL.green, emissiveIntensity: 0.4, roughness: 0.3 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 1.0; g.add(ring);
    const ticks = new THREE.Group();
    for (let i = 0; i < 46; i++) { const tk = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 0.02), solid(COL.green)); const a = (i / 46) * Math.PI * 2; tk.position.set(Math.cos(a) * 0.85, 1.0, Math.sin(a) * 0.85); tk.visible = false; ticks.add(tk); }
    g.add(ticks);
    const pass = makeLabel("46/46 TESTS PASSED", { bg: COL.green, fg: COL.paper, height: 0.24, size: 72, weight: 800 }); pass.position.set(0, 2.45, 0.3); g.add(pass);
    return (t) => {
      chips.forEach((c, i) => { const a = (i / langs.length) * Math.PI * 2 + t * 0.6; c.position.set(Math.cos(a) * 1.35, 1.35 + 0.35 * Math.sin(a * 2 + t), Math.sin(a) * 1.35); });
      const n = Math.floor(smoothstep(0.4, 2.0, t) * 46);
      ticks.children.forEach((tk, i) => { tk.visible = i < n; });
      ring.rotation.z = t * 0.3;
      pass.visible = n >= 46;
    };
  },
};

/* =========================================================================
 * Mission dioramas: one hologram per waypoint, shown while you stand in it
 * ========================================================================= */
export class Dioramas {
  constructor(scene, zones) {
    this.items = {};
    for (const z of zones) {
      const b = DIORAMAS[z.id];
      if (!b) continue;
      const group = new THREE.Group();
      group.position.set(3.4, 0, z.z - 0.4);
      // pedestal so each hologram has a base on the sidewalk side of the road
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.12, 40), new THREE.MeshStandardMaterial({ color: "#F4F1EA", roughness: 0.6 }));
      ped.position.y = 0.06; ped.castShadow = true; ped.receiveShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.025, 6, 60), new THREE.MeshBasicMaterial({ color: z.color, toneMapped: false }));
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.125;
      group.add(ped, rim);
      const content = new THREE.Group();
      group.add(content);
      const update = b(content);
      content.scale.setScalar(0.001);
      group.scale.setScalar(1.25);
      scene.add(group);
      this.items[z.id] = { group, content, update, t: 0, on: false, k: 0 };
    }
  }
  setActive(id) { for (const [k, it] of Object.entries(this.items)) it.on = k === id; }
  update(dt, playerPos) {
    for (const it of Object.values(this.items)) {
      const near = Math.abs(playerPos.z - it.group.position.z) < 30;
      it.group.visible = near;
      if (!near) continue;
      it.k += ((it.on ? 1 : 0.38) - it.k) * (1 - Math.exp(-5 * dt));
      it.content.scale.setScalar(Math.max(0.001, it.k));
      it.t += dt * (it.on ? 1 : 0.4);
      it.update(it.t, it.on);
    }
  }
}

function chatBubble(text, mine) {
  const tex = canvasTexture(560, 120, (ctx, w, h) => {
    ctx.fillStyle = mine ? "#DCF3D6" : "#FFFFFF"; roundRect(ctx, 4, 4, w - 8, h - 8, 26); ctx.fill();
    ctx.strokeStyle = "rgba(30,42,54,0.25)"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.font = `500 34px ${FONT_BODY}`; ctx.textBaseline = "middle"; ctx.fillText(text, 30, h / 2 + 2);
  });
  return panel(1.12, 0.24, tex, { depthWrite: false });
}

const DIORAMAS = {
  M1(g) { // chat messages pass through an NLP filter and become a booking form
    const msgs = ["14 Dec ko walima hai, 250 log", "Bahria Hall available hai?", "Menu: biryani, korma, kheer", "Budget 6 lakh ke andar"];
    const bubbles = msgs.map((m, i) => { const b = chatBubble(m, i % 2 === 1); g.add(b); return b; });
    const filter = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 50), new THREE.MeshStandardMaterial({ color: COL.teal, emissive: COL.teal, emissiveIntensity: 0.35 }));
    filter.position.set(0, 1.55, 0); g.add(filter);
    const nlpLbl = makeLabel("NLP reader", { bg: COL.teal, fg: COL.paper, height: 0.14, size: 56 }); nlpLbl.position.set(0, 2.1, 0); g.add(nlpLbl);
    const form = panel(1.15, 0.9, canvasTexture(460, 360, (ctx, w, h) => {
      ctx.fillStyle = "#FBFAF7"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = COL.ink; ctx.lineWidth = 4; ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = COL.amber; ctx.fillRect(2, 2, w - 4, 52); ctx.fillStyle = COL.ink; ctx.font = `700 32px ${FONT_COND}`; ctx.fillText("Booking #2041", 18, 38);
      const rows = [["Event", "Walima"], ["Date", "14 Dec"], ["Guests", "250"], ["Venue", "Bahria Hall"], ["Dishes", "Biryani, Korma, Kheer"]];
      rows.forEach(([k, v], i) => { ctx.font = `600 24px ${FONT_COND}`; ctx.fillStyle = "#4A5866"; ctx.fillText(k, 18, 96 + i * 52); ctx.font = `600 26px ${FONT_BODY}`; ctx.fillStyle = COL.ink; ctx.fillText(v, 130, 96 + i * 52); });
    }), { depthWrite: false });
    form.position.set(0.95, 1.5, 0.05); form.rotation.y = -0.35; g.add(form);
    const acc = makeLabel("98.6% fields correct", { bg: COL.ink, fg: COL.paper, height: 0.15, size: 56 }); acc.position.set(0.95, 2.1, 0.06); g.add(acc);
    return (t) => {
      bubbles.forEach((b, i) => {
        const u = ((t * 0.28 + i / msgs.length) % 1);
        b.position.set(-1.4 + u * 1.6, 1.15 + i * 0.2 - u * 0.1, -0.1 + i * 0.02);
        b.scale.setScalar(u < 0.82 ? 1 : Math.max(0.001, 1 - (u - 0.82) * 5.5));
        b.rotation.y = 0.3;
      });
      filter.rotation.y = t * 1.2;
    };
  },

  M2(g) { // map pin with four agents assembling a memo
    const pin = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), solid(COL.red)); head.position.y = 0.42;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.42, 24), solid(COL.red)); tip.rotation.x = Math.PI; tip.position.y = 0.15;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), solid(COL.paper)); dot.position.set(0, 0.45, 0.17);
    pin.add(head, tip, dot); g.add(pin);
    const mapTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#E6EEE2"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 10;
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(0, 30 + i * 50); ctx.lineTo(w, 10 + i * 55); ctx.stroke(); ctx.beginPath(); ctx.moveTo(25 + i * 55, 0); ctx.lineTo(45 + i * 50, h); ctx.stroke(); }
      ctx.fillStyle = "#B9D3E4"; ctx.beginPath(); ctx.ellipse(190, 70, 50, 26, 0.4, 0, Math.PI * 2); ctx.fill();
    });
    const map = new THREE.Mesh(new THREE.CircleGeometry(0.9, 48), new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.9 }));
    map.rotation.x = -Math.PI / 2; map.position.y = 0.13; g.add(map);
    const names = ["Analyst", "Market Scout", "Valuation", "Synthesis"], cols = [COL.teal, COL.blue, COL.amber, COL.green];
    const nodes = names.map((n, i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), solid(cols[i])); const l = makeLabel(n, { bg: COL.paper, fg: COL.ink, height: 0.12, size: 52, border: cols[i] }); g.add(s, l); return { s, l }; });
    const memo = panel(0.62, 0.8, canvasTexture(248, 320, (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h); ctx.fillStyle = COL.ink; ctx.font = `700 26px ${FONT_COND}`; ctx.fillText("Investment memo", 16, 36);
      ctx.fillStyle = "#C9D3DB"; for (let i = 0; i < 9; i++) ctx.fillRect(16, 60 + i * 26, w - 32 - (i % 3) * 30, 10);
      ctx.fillStyle = COL.green; ctx.fillRect(16, 290, 90, 14);
    }), { depthWrite: false });
    memo.position.set(0, 2.25, 0); g.add(memo);
    return (t) => {
      const rise = smoothstep(0, 1.2, t);
      pin.position.y = 0.15 + rise * 0.55 + Math.sin(t * 2) * 0.04; pin.rotation.y = t * 0.8;
      nodes.forEach((n, i) => { const a = (i / 4) * Math.PI * 2 + t * 0.7; n.s.position.set(Math.cos(a) * 0.85, 1.25 + Math.sin(t * 2 + i) * 0.06, Math.sin(a) * 0.85); n.l.position.copy(n.s.position).add(new THREE.Vector3(0, 0.2, 0)); });
      memo.position.y = 2.2 + Math.sin(t * 1.4) * 0.04; memo.scale.setScalar(0.2 + 0.8 * smoothstep(0.8, 2.2, t));
    };
  },

  M3(g) { // resume scanned by a laser line, with a match gauge
    const doc = panel(0.7, 0.95, canvasTexture(280, 380, (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "rgba(30,42,54,0.3)"; ctx.lineWidth = 3; ctx.strokeRect(1, 1, w - 2, h - 2);
      ctx.fillStyle = COL.ink; ctx.font = `700 28px ${FONT_COND}`; ctx.fillText("Resume.pdf", 18, 40);
      const skills = ["Python", "Machine Learning", "NLP", "SQL", "Pandas", "Scikit-learn"];
      ctx.font = `500 21px ${FONT_BODY}`;
      skills.forEach((s, i) => { ctx.fillStyle = i === 3 ? "#C8463B" : COL.green; ctx.fillRect(18, 72 + i * 40, 12, 12); ctx.fillStyle = COL.ink; ctx.fillText(s, 40, 84 + i * 40); });
      ctx.fillStyle = "#D5DCE2"; for (let i = 0; i < 3; i++) ctx.fillRect(18, 320 + i * 16, w - 60, 8);
    }), { depthWrite: false });
    doc.position.set(-0.35, 1.45, 0); doc.rotation.y = 0.25; g.add(doc);
    const laser = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.03), new THREE.MeshBasicMaterial({ color: COL.red, transparent: true, opacity: 0.9, toneMapped: false, side: THREE.DoubleSide }));
    laser.rotation.y = 0.25; g.add(laser);
    const jd = panel(0.5, 0.65, canvasTexture(200, 260, (ctx, w, h) => {
      ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = "rgba(30,42,54,0.3)"; ctx.lineWidth = 3; ctx.strokeRect(1, 1, w - 2, h - 2);
      ctx.fillStyle = COL.ink; ctx.font = `700 24px ${FONT_COND}`; ctx.fillText("Job description", 14, 34); ctx.fillStyle = "#D5DCE2"; for (let i = 0; i < 8; i++) ctx.fillRect(14, 56 + i * 24, w - 28 - (i % 2) * 40, 9);
    }), { depthWrite: false });
    jd.position.set(0.75, 1.35, -0.1); jd.rotation.y = -0.3; g.add(jd);
    const arcs = [0, 1, 2].map((i) => {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.05, 1.3 + i * 0.18, 0.05), new THREE.Vector3(0.2, 1.75 + i * 0.22, 0.25), new THREE.Vector3(0.52, 1.25 + i * 0.16, 0));
      const l = line(curve.getPoints(24), COL.teal, true, 0.9); g.add(l); return l;
    });
    const gauge = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 40, 1, 0, Math.PI), solid("#D5DCE2"));
    const fg = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 40, 1, Math.PI * (1 - 0.68), Math.PI * 0.68), solid(COL.green));
    gauge.add(bg, fg); gauge.position.set(0.2, 2.15, 0.05); g.add(gauge);
    const fit = makeLabel("GOOD FIT 68%", { bg: COL.green, fg: COL.paper, height: 0.14, size: 56, weight: 800 }); fit.position.set(0.2, 2.02, 0.07); g.add(fit);
    return (t) => {
      const u = (t * 0.45) % 1;
      laser.position.set(-0.35, 1.9 - u * 0.92, 0.03);
      arcs.forEach((a, i) => { a.material.dashOffset = -t * 0.5 - i * 0.1; });
    };
  },

  M4(g) { // hard hat and vest framed by detection boxes
    const hat = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), solid(COL.amber));
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 28), solid(COL.amber)); brim.position.y = 0.01;
    const ridgeM = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.5), solid("#D2900F")); ridgeM.position.y = 0.26;
    hat.add(dome, brim, ridgeM); hat.position.set(-0.45, 1.85, 0); g.add(hat);
    const vest = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.18), solid("#F07F2E"));
    for (const y of [-0.12, 0.12]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.06, 0.19), solid("#E8EEF0")); s.position.y = y; vest.add(s); }
    const neckCut = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.2), solid("#F4F1EA")); neckCut.position.y = 0.3;
    vest.add(body, neckCut); vest.position.set(0.45, 1.3, 0); g.add(vest);
    const bH = rectFrame(0.85, 0.5, COL.green); bH.position.set(-0.45, 1.97, 0.3); g.add(bH);
    const bV = rectFrame(0.85, 0.95, COL.green); bV.position.set(0.45, 1.3, 0.3); g.add(bV);
    const tH = makeLabel("HELMET 0.97", { bg: COL.green, fg: COL.paper, height: 0.12, size: 52 }); tH.position.set(-0.45, 2.3, 0.31); g.add(tH);
    const tV = makeLabel("SAFETY VEST 0.95", { bg: COL.green, fg: COL.paper, height: 0.12, size: 52 }); tV.position.set(0.45, 1.85, 0.31); g.add(tV);
    return (t) => {
      hat.rotation.y = t * 0.7; vest.rotation.y = -t * 0.5;
      const j = Math.sin(t * 7) * 0.01;
      bH.position.x = -0.45 + j; bV.position.y = 1.3 + j;
    };
  },

  SM(g) { // a small terminal with three side projects
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.0, 0.3), solid("#5E6670")); stand.position.y = 0.6; g.add(stand);
    const screen = panel(1.2, 0.72, canvasTexture(480, 288, (ctx, w, h) => {
      ctx.fillStyle = COL.ink; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = COL.amber; ctx.font = `700 30px ${FONT_COND}`; ctx.fillText("Side missions", 22, 42);
      const items = [["Diabetes detection", "Decision Tree vs Random Forest"], ["Cricket analytics", "Player and team trends"], ["Hotel system & tour planner", "C++, OOP, data structures"]];
      items.forEach(([a, b], i) => { ctx.fillStyle = "#FBFAF7"; ctx.font = `600 26px ${FONT_BODY}`; ctx.fillText(a, 22, 96 + i * 66); ctx.fillStyle = "#9FB0BE"; ctx.font = `500 20px ${FONT_BODY}`; ctx.fillText(b, 22, 122 + i * 66); });
    }));
    screen.position.set(0, 1.5, 0); g.add(screen);
    const bars = [0, 1, 2].map((i) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1, 0.12).translate(0, 0.5, 0), solid([COL.teal, COL.blue, COL.amber][i])); b.position.set(-0.25 + i * 0.25, 1.95, 0); g.add(b); return b; });
    return (t) => { bars.forEach((b, i) => { b.scale.y = 0.15 + 0.2 * (1 + Math.sin(t * 2 + i * 1.3)); }); };
  },

  XP(g) { // three plaques: education and two jobs
    const items = [["SZABIST University", "BS Artificial Intelligence", COL.blue], ["Iqra University", "AI/ML Intern, 2026", COL.teal], ["Astore.pk", "Customer service, 2023", COL.amber]];
    const plaques = items.map(([a, b, c], i) => {
      const p = panel(0.95, 0.36, canvasTexture(380, 144, (ctx, w, h) => {
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, w, h); ctx.fillStyle = c; ctx.fillRect(0, 0, 12, h);
        ctx.fillStyle = COL.ink; ctx.font = `700 34px ${FONT_COND}`; ctx.fillText(a, 28, 58); ctx.fillStyle = "#4A5866"; ctx.font = `500 24px ${FONT_BODY}`; ctx.fillText(b, 28, 100);
      }), { depthWrite: false });
      g.add(p); return p;
    });
    const cap = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.5), solid(COL.ink)); board.rotation.y = Math.PI / 4;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 20), solid(COL.ink)); base.position.y = -0.08;
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 6), solid(COL.amber)); tassel.position.set(0.2, -0.1, 0);
    cap.add(board, base, tassel); cap.position.set(0, 2.45, 0); g.add(cap);
    return (t) => {
      plaques.forEach((p, i) => { p.position.set(0, 1.0 + i * 0.45 + Math.sin(t * 1.3 + i) * 0.03, 0); p.rotation.y = Math.sin(t * 0.6 + i) * 0.25; });
      cap.rotation.y = t * 0.6;
    };
  },

  C(g) { // a phone hologram for direct comms
    const phone = new THREE.Group();
    const body = edges(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.95, 0.05), solid(COL.ink)), "#5E6670", 1);
    const scr = panel(0.44, 0.86, canvasTexture(220, 430, (ctx, w, h) => {
      ctx.fillStyle = "#F4F1EA"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = COL.green; ctx.fillRect(0, 0, w, 70); ctx.fillStyle = "#FFFFFF"; ctx.font = `700 30px ${FONT_COND}`; ctx.fillText("Abdullah", 16, 46);
      const rows = ["Email", "GitHub", "LinkedIn", "Call", "CV"];
      rows.forEach((r, i) => { ctx.fillStyle = "#FFFFFF"; ctx.fillRect(14, 90 + i * 64, w - 28, 50); ctx.fillStyle = COL.ink; ctx.font = `600 24px ${FONT_BODY}`; ctx.fillText(r, 28, 123 + i * 64); });
    }), { depthWrite: false });
    scr.position.z = 0.03; phone.add(body, scr);
    phone.position.set(0, 1.5, 0); g.add(phone);
    const rings = [0, 1, 2].map((i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.6 + i * 0.18, 0.012, 6, 60), new THREE.MeshBasicMaterial({ color: COL.green, transparent: true, opacity: 0.6, toneMapped: false })); r.position.copy(phone.position); g.add(r); return r; });
    return (t) => {
      phone.rotation.y = Math.sin(t * 0.8) * 0.4; phone.position.y = 1.5 + Math.sin(t * 1.5) * 0.04;
      rings.forEach((r, i) => { const u = (t * 0.5 + i / 3) % 1; r.scale.setScalar(0.6 + u * 0.8); r.material.opacity = 0.7 * (1 - u); r.rotation.y = phone.rotation.y; });
    };
  },

  S(g) { // skill plaza: a slowly turning wheel model as a teaser
    const wheel = new THREE.Group();
    const cols = [COL.teal, COL.blue, COL.amber, COL.green, COL.cyan, COL.ink];
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.8, 24, 1, (i / 6) * Math.PI * 2 + 0.03, Math.PI / 3 - 0.06), new THREE.MeshStandardMaterial({ color: cols[i], side: THREE.DoubleSide, roughness: 0.5 }));
      wheel.add(seg);
    }
    wheel.position.set(0, 1.6, 0); g.add(wheel);
    const lbl = makeLabel("Hold Tab", { bg: COL.ink, fg: COL.paper, height: 0.16, size: 60 }); lbl.position.set(0, 2.6, 0); g.add(lbl);
    return (t) => { wheel.rotation.z = t * 0.4; wheel.rotation.y = Math.sin(t * 0.5) * 0.4; };
  },
};
