import { PROFILE, STATS, SKILLS, ZONES, PATH } from "./data.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export class HUD {
  constructor({ onBlip, onWheelPick, onWheelOpen, onWheelClose, onBriefClose }) {
    this.cb = { onBlip, onWheelPick, onWheelOpen, onWheelClose, onBriefClose };
    this.subsOn = true;
    this.buildStats();
    this.buildMinimap();
    this.buildWheel();
    this.buildTextView();
    $("brief-close").addEventListener("click", () => this.cb.onBriefClose?.());
    this.capTimer = 0;
    this.hintTimer = 0;
  }

  /* ---------- stats ---------- */
  buildStats() {
    const ul = $("stats-bars");
    ul.innerHTML = STATS.map((s) => `<li data-id="${s.id}"><span class="lbl">${s.label}</span><span class="seg" role="img" aria-label="${s.label}: ${s.value} of 10">${"<i></i>".repeat(10)}</span></li>`).join("");
    this.setStats(null);
  }
  setStats(boostIds) {
    for (const s of STATS) {
      const li = document.querySelector(`#stats-bars li[data-id="${s.id}"]`);
      const boost = boostIds?.includes(s.id);
      li.querySelectorAll("i").forEach((el, i) => {
        el.className = i < s.value ? (boost ? "on boost" : "on") : "";
      });
    }
  }
  setZoneName(name) { const el = $("stats-zone"); if (el.textContent !== name) el.textContent = name; }

  /* ---------- captions & hints ---------- */
  caption(text, secs = 5) {
    const el = $("subtitle");
    if (!this.subsOn || !text) { el.classList.remove("on"); return; }
    el.textContent = text; el.classList.add("on");
    clearTimeout(this.capTimer);
    this.capTimer = setTimeout(() => el.classList.remove("on"), secs * 1000);
  }
  toggleSubs() {
    this.subsOn = !this.subsOn;
    const b = $("btn-subs"); b.setAttribute("aria-pressed", String(this.subsOn)); b.textContent = this.subsOn ? "Captions on" : "Captions off";
    if (!this.subsOn) $("subtitle").classList.remove("on");
  }
  hint(text, secs = 4) {
    const el = $("hint");
    el.textContent = text; el.classList.add("on");
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => el.classList.remove("on"), secs * 1000);
  }

  /* ---------- mini-map ---------- */
  buildMinimap() {
    const c = $("minimap");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.mm = { c, ctx: c.getContext("2d"), dpr, blips: [] };
    const resize = () => { const r = c.getBoundingClientRect(); if (r.width) { c.width = r.width * dpr; c.height = r.height * dpr; } };
    this.mm.resize = resize;
    resize(); window.addEventListener("resize", resize);
    c.addEventListener("click", (e) => {
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
      let best = null, bd = 22 * dpr;
      for (const b of this.mm.blips) { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; } }
      if (best) this.cb.onBlip?.(best.zone);
    });
    $("minimap-legend").innerHTML = [["Skills", "#13858C"], ["Projects", "#E9A21A"], ["Career", "#2F65AE"], ["Contact", "#2E8A57"]]
      .map(([n, c2]) => `<span style="--c:${c2}">${n}</span>`).join("");
  }

  drawMinimap(player, heading, camForward) {
    const { c, ctx, dpr } = this.mm;
    if (c.width < 10 || Math.abs(c.width - c.clientWidth * dpr) > 2) this.mm.resize();
    const W = c.width, H = c.height;
    const scale = 2.2 * dpr; // px per metre
    const f = camForward, rx = -f.z, rz = f.x;
    const toMap = (x, z) => {
      const dx = x - player.x, dz = z - player.z;
      return [W / 2 + (dx * rx + dz * rz) * scale, H * 0.62 - (dx * f.x + dz * f.z) * scale];
    };
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#E4E6DE"; ctx.fillRect(0, 0, W, H);
    // blocks and road as rotated quads
    const quad = (x0, z0, x1, z1, col) => {
      const p = [toMap(x0, z0), toMap(x1, z0), toMap(x1, z1), toMap(x0, z1)];
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(...p[0]); for (let i = 1; i < 4; i++) ctx.lineTo(...p[i]); ctx.closePath(); ctx.fill();
    };
    quad(-40, PATH.start + 60, -13.5, PATH.end - 120, "#D3D7CF");
    quad(13.5, PATH.start + 60, 40, PATH.end - 120, "#D3D7CF");
    quad(-13, PATH.start + 60, 13, PATH.end - 120, "#F2F0EA");
    quad(-7, PATH.start + 60, 7, PATH.end - 120, "#A5ABB1");
    // cross streets every 50 m for a city-grid feel
    for (let z = 0; z > PATH.end - 100; z -= 50) quad(-60, z + 3, 60, z - 3, "#B8BDC2");
    // route line
    ctx.strokeStyle = "#E9A21A"; ctx.lineWidth = 3 * dpr; ctx.setLineDash([6 * dpr, 5 * dpr]);
    ctx.beginPath(); ctx.moveTo(...toMap(0, PATH.start)); ctx.lineTo(...toMap(0, PATH.end)); ctx.stroke(); ctx.setLineDash([]);
    // blips (clamped to the edge when off-screen)
    this.mm.blips = [];
    const pad = 12 * dpr;
    ctx.font = `700 ${10 * dpr}px "Barlow Condensed", sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const z of ZONES) {
      let [x, y] = toMap(0, z.z);
      const off = x < pad || x > W - pad || y < pad || y > H - pad;
      x = Math.min(W - pad, Math.max(pad, x)); y = Math.min(H - pad, Math.max(pad, y));
      const r = (off ? 7 : 9) * dpr;
      ctx.fillStyle = z.color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#FBFAF7"; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
      ctx.fillStyle = z.kind === "mission" || z.kind === "side" ? "#1E2A36" : "#FBFAF7";
      ctx.fillText(z.blip, x, y + 0.5 * dpr);
      this.mm.blips.push({ x, y, zone: z });
    }
    // player arrow
    const [px, py] = toMap(player.x, player.z);
    const dirX = Math.sin(heading), dirZ = Math.cos(heading);
    const ang = Math.atan2(dirX * rx + dirZ * rz, dirX * f.x + dirZ * f.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
    ctx.fillStyle = "#FBFAF7"; ctx.strokeStyle = "#1E2A36"; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(0, -9 * dpr); ctx.lineTo(6.5 * dpr, 7 * dpr); ctx.lineTo(0, 3.5 * dpr); ctx.lineTo(-6.5 * dpr, 7 * dpr); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  /* ---------- briefing ---------- */
  openBriefing(zone, handlers = {}) {
    const el = $("briefing");
    $("brief-kicker").textContent = zone.kicker || "";
    $("brief-title").textContent = zone.title;
    el.querySelector(".brief-head").dataset.kind = zone.kind;
    $("brief-body").innerHTML = briefingHTML(zone);
    el.classList.add("open"); el.setAttribute("aria-hidden", "false");
    const wheelBtn = el.querySelector("[data-open-wheel]");
    if (wheelBtn) wheelBtn.addEventListener("click", () => handlers.openWheel?.());
    el.querySelectorAll(".brief-tabs button").forEach((b) => b.addEventListener("click", () => {
      el.querySelectorAll(".brief-tabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      el.querySelectorAll("[data-tabpanel]").forEach((p) => { p.hidden = p.dataset.tabpanel !== b.dataset.tab; });
    }));
    this.briefZone = zone.id;
  }
  closeBriefing() {
    const el = $("briefing");
    el.classList.remove("open"); el.setAttribute("aria-hidden", "true");
    this.briefZone = null;
  }

  /* ---------- skill wheel ---------- */
  buildWheel() {
    const svg = $("wheel-svg");
    const N = SKILLS.length, r0 = 92, r1 = 248, gap = 0.012;
    const pt = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    svg.innerHTML = SKILLS.map((s, i) => {
      const a0 = -Math.PI / 2 - Math.PI / N + (i / N) * Math.PI * 2 + gap, a1 = a0 + (Math.PI * 2) / N - gap * 2;
      const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
      const am = (a0 + a1) / 2, [tx, ty] = pt(172, am);
      const sub = s.tools.slice(0, 2).join(", ");
      return `<g class="wedge" data-i="${i}" tabindex="0" role="menuitem" aria-label="${esc(s.name)}">
        <path d="M${x0},${y0} A${r1},${r1} 0 0 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 0 0 ${x3},${y3} Z"/>
        <text x="${tx}" y="${ty - 4}">${esc(s.short)}</text>
        <text class="sub" x="${tx}" y="${ty + 15}">${esc(sub)}</text></g>`;
    }).join("");
    this.wheel = { open: false, hover: -1, holdMode: false };
    svg.querySelectorAll(".wedge").forEach((g) => {
      const i = +g.dataset.i;
      g.addEventListener("pointerenter", () => this.hoverWedge(i));
      g.addEventListener("focus", () => this.hoverWedge(i));
      g.addEventListener("click", (e) => { e.stopPropagation(); this.pickWedge(i); });
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.pickWedge(i); } });
    });
    $("wheel").addEventListener("click", () => this.closeWheel());
    window.addEventListener("pointermove", (e) => {
      if (!this.wheel.open) return;
      const r = svg.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < 40) return;
      let a = Math.atan2(dy, dx) + Math.PI / 2 + Math.PI / N;
      a = (a + Math.PI * 4) % (Math.PI * 2);
      this.hoverWedge(Math.floor(a / ((Math.PI * 2) / N)) % N);
    });
  }
  openWheel(holdMode = false) {
    if (this.wheel.open) return;
    this.wheel.open = true; this.wheel.holdMode = holdMode; this.wheel.hover = -1;
    $("wheel").hidden = false; $("vignette").classList.add("on");
    $("wc-name").textContent = "Choose a skill";
    $("wc-tools").textContent = holdMode ? "Point at a wedge and let go of Tab" : "Click a wedge, or press Esc";
    if (!holdMode) setTimeout(() => $("wheel-svg").querySelector(".wedge")?.focus({ preventScroll: true }), 30);
    this.cb.onWheelOpen?.();
  }
  hoverWedge(i) {
    if (!this.wheel.open) return;
    this.wheel.hover = i;
    document.querySelectorAll(".wedge").forEach((g) => g.classList.toggle("active", +g.dataset.i === i));
    const s = SKILLS[i];
    $("wc-name").textContent = s.name;
    $("wc-tools").textContent = s.tools.join(", ");
    this.setStats(s.boost);
  }
  pickWedge(i) {
    const s = SKILLS[i];
    this.closeWheel(true);
    if (s) this.cb.onWheelPick?.(s);
  }
  releaseHold() { if (this.wheel.open && this.wheel.holdMode) { const i = this.wheel.hover; if (i >= 0) this.pickWedge(i); else this.closeWheel(); } }
  closeWheel(picked = false) {
    if (!this.wheel.open) return;
    this.wheel.open = false;
    $("wheel").hidden = true; $("vignette").classList.remove("on");
    document.querySelectorAll(".wedge").forEach((g) => g.classList.remove("active"));
    if (!picked) this.setStats(null);
    this.cb.onWheelClose?.(picked);
  }

  /* ---------- page view ---------- */
  buildTextView() {
    const p = PROFILE;
    const proj = ZONES.filter((z) => z.kind === "mission");
    const side = ZONES.find((z) => z.kind === "side");
    const career = ZONES.find((z) => z.kind === "career");
    $("textview-body").innerHTML = `
      <h1>${esc(p.name)}</h1>
      <p class="meta">${esc(p.role)}, ${esc(p.focus)}. ${esc(p.location)}.</p>
      <p>${esc(p.summary)}</p>
      <p><a href="mailto:${p.email}">${p.email}</a>, <a href="${p.github}">GitHub</a>, <a href="${p.linkedin}">LinkedIn</a>, ${esc(p.phone)}. <a href="${p.cv}" download>Download my CV (PDF)</a></p>
      <h2>Projects</h2>
      ${proj.map((z) => `<h3>${esc(z.title)}</h3><p class="meta">${esc(z.kicker)}</p><p>${esc(z.about)}</p><ul>${z.points.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
        <p class="meta">${z.tags.map(esc).join(", ")}${z.links.map(([t, u]) => `. <a href="${u}">${esc(t)}</a>`).join("")}</p>`).join("")}
      <h3>Smaller projects</h3><ul>${side.side.map((s) => `<li><strong>${esc(s.name)}:</strong> ${esc(s.text)}</li>`).join("")}</ul>
      <h2>Skills</h2>
      <ul>${SKILLS.map((s) => `<li><strong>${esc(s.name)}:</strong> ${s.tools.map(esc).join(", ")}</li>`).join("")}</ul>
      <h2>Experience</h2>
      ${career.jobs.map((j) => `<h3>${esc(j.role)}, ${esc(j.org)}</h3><p class="meta">${esc(j.when)}</p><p>${esc(j.text)}${j.link ? ` <a href="${j.link}">Code on GitHub</a>` : ""}</p>`).join("")}
      <h2>Education</h2>
      ${career.edu.map((j) => `<h3>${esc(j.role)}</h3><p class="meta">${esc(j.org)}, ${esc(j.when)}</p><p>${esc(j.text)}</p>`).join("")}
    `;
  }
}

function briefingHTML(z) {
  const p = PROFILE;
  if (z.kind === "skills") {
    return `<p>Six areas I work in. Open the wheel to see each one in action, or read the list.</p>
      <ul>${SKILLS.map((s) => `<li><strong>${esc(s.name)}:</strong> ${s.tools.map(esc).join(", ")}</li>`).join("")}</ul>
      <div class="brief-links"><button data-open-wheel>Open the skill wheel</button></div>`;
  }
  if (z.kind === "mission") {
    return `<p>${esc(z.about)}</p>
      ${z.metrics?.length ? `<div class="brief-metrics">${z.metrics.map(([n, l]) => `<div><b>${esc(n)}</b><small>${esc(l)}</small></div>`).join("")}</div>` : ""}
      <ul>${z.points.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <ul class="tags">${z.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      ${z.links.length ? `<div class="brief-links">${z.links.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(t)}</a>`).join("")}</div>` : ""}`;
  }
  if (z.kind === "side") {
    return `<div class="brief-tabs" role="tablist">${z.side.map((s, i) => `<button role="tab" data-tab="${i}" aria-selected="${i === 0}">${esc(s.name)}</button>`).join("")}</div>
      ${z.side.map((s, i) => `<div data-tabpanel="${i}" ${i ? "hidden" : ""}><p>${esc(s.text)}</p><ul class="tags">${s.tags.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`).join("")}`;
  }
  if (z.kind === "career") {
    return `<ul class="timeline">${z.jobs.map((j) => `<li><strong>${esc(j.role)}</strong><em>${esc(j.org)}, ${esc(j.when)}</em><p>${esc(j.text)}${j.link ? ` <a href="${j.link}" target="_blank" rel="noopener">Code on GitHub</a>` : ""}</p></li>`).join("")}</ul>
      <ul class="timeline">${z.edu.map((j) => `<li><strong>${esc(j.role)}</strong><em>${esc(j.org)}, ${esc(j.when)}</em><p>${esc(j.text)}</p></li>`).join("")}</ul>`;
  }
  if (z.kind === "contact") {
    return `<p>${esc(z.caption)}</p>
      <ul class="contact-list">
        <li><span>Email</span><a href="mailto:${p.email}">${p.email}</a></li>
        <li><span>GitHub</span><a href="${p.github}" target="_blank" rel="noopener">github.com/abdullahabbasi7</a></li>
        <li><span>LinkedIn</span><a href="${p.linkedin}" target="_blank" rel="noopener">Abdullah Abbasi</a></li>
        <li><span>Phone</span><a href="tel:${p.phone.replace(/\s/g, "")}">${esc(p.phone)}</a></li>
        <li><span>Location</span>${esc(p.location)}</li>
      </ul>
      <div class="brief-links"><a href="${p.cv}" download>Download CV (PDF)</a><a href="mailto:${p.email}">Send an email</a></div>`;
  }
  return "";
}
