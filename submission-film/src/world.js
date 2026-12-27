/* Reusable pieces: the decision shell, branching structures, the agent table, the mark, app screens. */

// ── the decision: a geodesic shell around one point of light ──
const SHELL = (() => {
  const p = (1 + Math.sqrt(5)) / 2; let v = [[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]].map(norm3);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map((t) => t.map((i) => v[i]));
  f = f.flatMap(([a, b, c]) => { const x = norm3(mix3(a, b, 0.5)), y = norm3(mix3(b, c, 0.5)), z = norm3(mix3(c, a, 0.5)); return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]; });
  const r = rng(5); return f.map((q) => { const n = norm3(add3(add3(q[0], q[1]), q[2])); return { q, n, d: r(), s: r(), ax: norm3([r() - 0.5, r() - 0.5, r() - 0.5]) }; });
})();
const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };
const rotX = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
const rotA = (v, u, a) => { const c = Math.cos(a), s = Math.sin(a), d = dot3(u, v) * (1 - c), x = cross(u, v); return [v[0] * c + x[0] * s + u[0] * d, v[1] * c + x[1] * s + u[1] * d, v[2] * c + x[2] * s + u[2] * d]; };
/** draw: 0→1 lines appear; burst: 0→1 the shell comes apart. */
function shell(t, R, draw, burst) {
  if (R <= 0.01 || burst >= 1) return; const ry = t * 0.32, rx = 0.35 + Math.sin(t * 0.3) * 0.12, L = norm3([-0.6, 0.8, -0.7]);
  const F = SHELL.map((f) => { const go = burst > 0 ? IN(clamp(burst * 1.15 - f.d * 0.15)) : 0; const n = rotX(rotY(f.n, ry), rx); const out = n.map((x) => x * go * (1.6 + f.s * 5.2)); const q = f.q.map((p) => { let w = rotX(rotY(p, ry), rx).map((x) => x * R); if (go > 0) { const m = n.map((x) => x * R * 0.95); w = add3(m, rotA(add3(w, m, -1), f.ax, go * (2 + f.s * 3)), 1 - go * 0.45); } return pj(add3(w, out)); }); return { q, n, f, go, z: q[0][3] + q[1][3] + q[2][3] }; }).sort((a, b) => b.z - a.z);
  for (const { q, n, f, go } of F) {
    if (q.some((p) => p[3] < 0.4)) continue; const lit = clamp(dot3(n, L)), front = n[2] < 0 ? 1 : 0.35, seen = clamp(draw * 1.7 - f.d * 0.7) * (1 - go * go);
    g.fillStyle = `rgba(245,245,245,${(seen * front * (0.02 + lit * lit * 0.2)).toFixed(3)})`; g.beginPath(); q.forEach((p, i) => g[i ? "lineTo" : "moveTo"](p[0], p[1])); g.closePath(); g.fill();
    stroke(part([q[0], q[1], q[2], q[0]], seen), C.white, seen * front * (0.16 + lit * 0.5), 1.1, 0.35);
  }
}

// ── branching ──
const bow = (a, b, r, amt, n = 9) => { const d = add3(b, a, -1), m = len3(d) * amt, o = [(r() - 0.5) * m, (r() - 0.5) * m, (r() - 0.5) * m]; return Array.from({ length: n }, (_, i) => { const t = i / (n - 1), w = Math.sin(t * Math.PI); return add3(mix3(a, b, t), o, w); }); };
/** Sixteen limbs in every direction. The first six carry the named consequences. */
const RADIAL = (() => {
  const r = rng(19), out = [], tips = [[1.5, 1.95, -0.2], [1.5, -1.6, 0.1], [-1.35, 2.15, 0.2], [1.85, 0.3, -0.3], [-1.55, -2.0, 0], [0.35, -2.6, 0.2]];
  const grow = (a, dir, len, lvl, limb, b0) => { const e = add3(a, dir, len), b1 = b0 + 0.3 * Math.pow(0.8, lvl); out.push({ p: bow(a, e, r, 0.32), b0, b1, lvl, limb, s: r() }); if (lvl < 4) { const n = lvl < 1 ? 3 : 2; for (let i = 0; i < n; i++) grow(e, norm3(add3(dir, [r() - 0.5, r() - 0.5, r() - 0.5], 1.5)), len * (0.52 + r() * 0.26), lvl + 1, limb, b1 - 0.04); } };
  tips.forEach((p, i) => { out.push({ p: bow([0, 0, 0], p, r, 0.25, 14), b0: 0, b1: 0.36, lvl: 0, limb: i, s: r(), tip: 1 }); const d = norm3(p); for (let j = 0; j < 2; j++) grow(p, norm3(add3(d, [r() - 0.5, r() - 0.5, r() - 0.5], 1.3)), 1.1 + r() * 0.5, 2, i, 0.34); });
  for (let i = 0; i < 13; i++) { const y = 1 - (2 * (i + 0.5)) / 13, a = i * 2.39996; const d = norm3([Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)]); grow([0, 0, 0], d, 1.7 + r() * 0.9, 0, 6 + i, 0); }
  return { b: out, tips };
})();
/** style(branch) → {col,a,w,glow,dash,g:growth}. */
function branches(list, growth, style, { fog = 14, node = 1 } = {}) {
  for (const b of list) {
    const s = style(b); if (!s || s.a <= 0.004) continue; const gr = clamp(((s.g ?? growth) - b.b0) / (b.b1 - b.b0)); if (gr <= 0) continue;
    const e = SIG(gr), P = b.p.map(pj); if (P.some((q) => q[3] < 0.35)) continue; const z = P[P.length - 1][3], f = clamp(1.25 - Math.abs(z - cam.focus) / fog, 0.05, 1); const near = clamp((z - 0.4) / 1.2);
    const pts = e < 1 ? part(P, e) : P; stroke(pts, s.col, s.a * f * near, clamp((s.w ?? 1.3) * Math.sqrt(P[0][2] / 150), 0.6, 5), s.glow ?? 0.25, s.dash);
    const tip = pts[pts.length - 1]; if (node) dot(tip[0], tip[1], clamp((s.r ?? (b.lvl < 2 ? 0.03 : 0.018)) * P[P.length - 1][2], 0.7, 9), s.col, s.a * f * near * (e < 1 ? 1 : 0.9), 0.8, clamp((Math.abs(z - cam.focus) - 1.5) * cam.blur, 0, 26));
  }
}
/** The scenario universe. Each lineage moves in its own way: rising curves, level steps, broken falls. */
const UNI = (() => {
  const r = rng(77), out = [], LN = { O: { col: "#35BFA0", y: 2.5 }, B: { col: "#F5F5F5", y: 0 }, A: { col: "#F06464", y: -2.5 } }; const paths = {};
  for (const ln of ["O", "A", "B"]) {
    const Y = LN[ln].y, knee = 2.3, end = 5.2; const trunk = Array.from({ length: 64 }, (_, i) => { const x = (i / 63) * end, q = SIG(clamp((x - 0.7) / (knee + 0.4))); return [x, Y * q, 0]; }); out.push({ p: trunk, b0: 0, b1: 0.16, lvl: 0, ln, s: 0.5, trunk: 1 });
    const grow = (a, dir, len, lvl, b0, key) => {
      if (ln === "A" && lvl > 2 && r() < 0.22) return; const e = add3(a, dir, len), b1 = b0 + 0.13;
      let p; if (ln === "B") { const m = [a[0] + len * 0.45, a[1], a[2]]; p = Array.from({ length: 18 }, (_, i) => { const x = i / 17, q = SIG(clamp((x - 0.1) / 0.75)); return [lerp(a[0], e[0], x), lerp(a[1], e[1], q), lerp(a[2], e[2], q)]; }); } else if (ln === "A") { p = Array.from({ length: 6 }, (_, i) => { const x = i / 5, j = i && i < 5 ? len * 0.13 : 0; return [lerp(a[0], e[0], x) + (r() - 0.5) * j, lerp(a[1], e[1], x) + (r() - 0.5) * j, lerp(a[2], e[2], x) + (r() - 0.5) * j]; }); } else { p = bow(a, e, r, 0.42, 17); p = p.map((v, i) => add3(v, [0, len * 0.2, 0], Math.sin((i / 16) * Math.PI))); p[16] = e; }
      const b = { p, b0, b1, lvl, ln, s: r(), key }; out.push(b); paths[ln + key] = b;
      if (lvl < 7) { const n = lvl < 5 ? 2 : r() < 0.75 ? 2 : 1; for (let i = 0; i < n; i++) { const sp = 0.95, drift = ln === "O" ? 0.16 : ln === "A" ? -0.18 : 0; grow(e, norm3([dir[0] * 0.8 + 0.35 + (r() - 0.5) * 0.5, dir[1] * 0.75 + drift + (r() - 0.5) * sp * 1.25, dir[2] * 0.75 + (r() - 0.5) * sp * 1.7]), len * (0.74 + r() * 0.22), lvl + 1, b1 - 0.02, key + i); } }
    };
    for (let i = 0; i < 5; i++) grow([end, Y, 0], norm3([0.9, (Y / 2.5) * 0.45 + ((i % 3) - 1) * 0.5, (i - 2) * 0.62 + (r() - 0.5) * 0.3]), 2.2 + r() * 0.5, 1, 0.15, "" + i);
  }
  return { b: out, LN, paths };
})();

// ── the seven, seated ──
const SEATS = ["STRATEGIST", "SKEPTIC", "RED_TEAM", "RESEARCHER", "ADVOCATE", "SIMULATOR", "JUDGE"];
const NAME = { STRATEGIST: "Strategist", SKEPTIC: "Skeptic", RED_TEAM: "Red Team", RESEARCHER: "Researcher", ADVOCATE: "Advocate", SIMULATOR: "Simulator", JUDGE: "Judge" };
const ROLE = { STRATEGIST: "Opportunities & paths", SKEPTIC: "Challenges assumptions", RED_TEAM: "Failure modes", RESEARCHER: "External evidence", ADVOCATE: "Strongest case", SIMULATOR: "Alternative futures", JUDGE: "Final verdict" };
const seatAngle = (i) => -Math.PI / 2 + ((i + 1) * TAU) / 7;
const seat = (i, R, spin = 0) => { const a = seatAngle(i) + spin; return [Math.cos(a) * R, 0, Math.sin(a) * R]; };

/** Each agent arrives in its own way. u runs 0→1 as it takes its seat. */
function signature(id, x, y, r, u, t) {
  if (u <= 0 || u >= 1) return; const col = AG[id], fade = Math.sin(Math.PI * Math.min(1, u)) , e = IN(u);
  if (id === "STRATEGIST") for (const s of [-1, 0, 1]) stroke(part(curve([x + r * 1.1, y], [x + r * 2, y], [x + r * 2, y + s * r * 1.1], [x + r * 3.4, y + s * r * 1.1]), e), col, fade, 2, 0.6);
  if (id === "SKEPTIC") { g.strokeStyle = rgba(col, fade); g.lineWidth = 2; for (let i = 0; i < 3; i++) { const a = u * 3 + (i * TAU) / 3; g.beginPath(); g.arc(x, y, r * (1.9 - e * 0.5), a, a + 1.35); g.stroke(); } }
  if (id === "RED_TEAM") for (const [a, b] of [[-0.7, 2.6], [2.5, 2.2], [1.3, 2.4]]) stroke(part([[x + Math.cos(a) * r * b * 1.25, y + Math.sin(a) * r * b * 1.25], [x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.2]], e), col, fade, 2.4, 0.8);
  if (id === "RESEARCHER") for (let i = 0; i < 18; i++) { const a = i * 2.4, d = r * lerp(3.4 + (i % 4) * 0.5, 1.35, e); dot(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, 2.4, col, fade, 0.8); }
  if (id === "ADVOCATE") for (let i = 0; i < 3; i++) { const q = clamp(e * 1.4 - i * 0.2); g.strokeStyle = rgba(col, fade * (1 - i * 0.25)); g.lineWidth = 2; g.beginPath(); g.arc(x, y - q * r * (0.35 + i * 0.35), r * 1.25, -Math.PI * 0.82, -Math.PI * 0.18); g.stroke(); }
  if (id === "SIMULATOR") for (let i = 1; i < 4; i++) { g.strokeStyle = rgba(col, fade * (1 - i * 0.22)); g.lineWidth = 1.8; g.beginPath(); g.arc(x + (1 - e * 0.55) * i * r * 0.75, y - i * r * 0.12, r, 0, TAU); g.stroke(); }
  if (id === "JUDGE") { const w = r * 4 * e; stroke([[x - w, y + (1 - e) * 26], [x - r * 1.2, y]], col, fade, 1.8, 0.6); stroke([[x + r * 1.2, y], [x + w, y - (1 - e) * 26]], col, fade, 1.8, 0.6); }
}

// ── the mark, from the app's own icon.svg ──
const STAR = new Path2D("M32 3Q32 32 61 32Q32 32 32 61Q32 32 3 32Q32 32 32 3Z");
function mark(x, y, size, ring, star, col = C.white, cut = C.bg) {
  const s = size / 64; g.save(); g.translate(x - size / 2, y - size / 2); g.scale(s, s);
  if (ring > 0) { g.strokeStyle = "#a1a1a1"; g.lineWidth = 5; for (let i = 0; i < 4; i++) { const m = (i * Math.PI) / 2 + Math.PI / 4, h = (Math.PI / 4 - 0.195) * ring; g.beginPath(); g.arc(32, 32, 18, m - h, m + h); g.stroke(); } }
  if (star > 0) { g.translate(32, 32); g.scale(star, star); g.translate(-32, -32); g.fillStyle = g.strokeStyle = col; g.lineWidth = 2.4; g.lineJoin = "round"; g.fill(STAR); g.stroke(STAR); g.beginPath(); g.arc(32, 32, 5, 0, TAU); g.fill(); }
  g.restore();
}
const wordmark = (x, y, size, o = {}) => type("ORACLE", x, y, { size, weight: 450, track: 0.14, ...o });

// ── the real app, shown flat ──
const SHOT = {}; const SHOTS = ["investigate", "futures-1", "futures-2", "futures-3", "futures-4"];
function panel(names, x, y, w, { a = 1, focus = [0.5, 0.5], zoom = 1, wipe = 1 } = {}) {
  const h = (w * 9) / 16; if (a <= 0 || wipe <= 0) return; g.save(); g.globalAlpha = a; const hh = h * wipe; g.beginPath(); g.roundRect(x, y, w, hh, 16); g.fillStyle = C.bg; g.fill(); g.clip();
  const ZW = w * zoom, ZH = h * zoom, ox = x - (ZW - w) * focus[0], oy = y - (ZH - h) * focus[1]; g.imageSmoothingQuality = "high"; const top = names.reduce((m, q, i) => (q[1] >= 1 ? i : m), 0); for (const [n, al] of names.slice(top)) { if (al <= 0) continue; g.globalAlpha = a * al; g.drawImage(SHOT[n], ox, oy, ZW, ZH); } g.restore();
  g.save(); g.globalAlpha = a; g.strokeStyle = "#3a3a3a"; g.lineWidth = 1.5; g.beginPath(); g.roundRect(x, y, w, hh, 16); g.stroke(); g.restore(); return (u, v) => [ox + u * ZW, oy + v * ZH];
}
function cursor(x, y, press = 0, a = 1) { if (a <= 0) return; g.save(); g.globalAlpha = a; g.translate(x, y); g.scale(1.5 - press * 0.2, 1.5 - press * 0.2); g.fillStyle = "#fff"; g.strokeStyle = "#111"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 19); g.lineTo(4.6, 14.8); g.lineTo(7.8, 21.8); g.lineTo(10.9, 20.4); g.lineTo(7.8, 13.6); g.lineTo(14, 13.4); g.closePath(); g.fill(); g.stroke(); g.restore(); }
/** Darkens behind type so moving light never crosses the letters. */
function shade(x, y, rx, ry, a) { if (a <= 0) return; g.save(); g.translate(x, y); g.scale(rx, ry); const r = g.createRadialGradient(0, 0, 0, 0, 0, 1); r.addColorStop(0, `rgba(8,8,8,${a})`); r.addColorStop(0.55, `rgba(8,8,8,${a * 0.8})`); r.addColorStop(1, "rgba(8,8,8,0)"); g.fillStyle = r; g.fillRect(-1, -1, 2, 2); g.restore(); }
