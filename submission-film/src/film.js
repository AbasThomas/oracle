/* THE FUTURE ISN'T ONE. Nine scenes, one clock. draw(t) is a pure function of t. */
const DUR = 92;
const Q = "Should we launch in Kenya this year?";
const EX = "Example decision";
const TEAL = "#35BFA0", RED = "#F06464";

// ── 01 A single decision · 02 The question (0 – 19.2) ──
const FATE = [["A new market", TEAL], ["The money runs out", RED], ["Customers stay", TEAL], ["A rival moves first", RED], ["The timeline slips", RED], ["Nobody signs up", RED]];
function opening(t) {
  const still = 9.25, wt = t < still ? t : still + Math.max(0, t - 9.75) * 0.22; // everything stops, then barely breathes
  const dist = keys(t, [[0, 11], [5.6, 7.6], [6.1, 7.9], [still, 8.7, IN], [18.2, 8.3], [19.2, 6.5, OUT]]), yaw = wt * 0.035;
  aim([Math.sin(yaw) * dist, 0.5 + Math.sin(wt * 0.2) * 0.2, -Math.cos(yaw) * dist], [0, 0, 0], { cx: keys(t, [[9.7, W / 2], [11.3, 1290], [18.2, 1290], [19.2, W / 2]]), cy: keys(t, [[2.6, H / 2], [3.6, 455], [9.7, 455], [11.3, 530], [18.2, 530], [19.2, 500]]), blur: 2.4 });
  dust(wt, k(t, 1.2, 2));
  const back = k(t, 18.25, 0.85, bez(0.5, 0, 0.9, 0.4)), grow = k(t, 5.92, 3.2, bez(0.1, 0.55, 0.3, 1)) * 1.02 * (1 - back);
  const dim = keys(t, [[15.3, 1], [16, 0.42], [18.1, 0.42], [18.4, 1]]), doubt = k(t, 13.6, 1.9);
  const orbA = k(t, 15.2, 2.2) * 0.3; const [ox, oy] = pj([0, 0, 0]);
  if (orbA > 0) Orb("ORACLE", ox, oy, lerp(300, 330, k(t, 15.2, 3.5)) * (1 - back * 0.25), t, { a: orbA + back * 0.35, depth: 1, reveal: 0, light: [-0.8, 0.5, 0.2], ring: 0, halo: 0, glow: 0.15 });
  branches(RADIAL.b, grow, (b) => {
    const named = b.limb < 6; let a = (b.tip ? 0.85 : [0.8, 0.55, 0.42, 0.32, 0.24][b.lvl]), col = C.white, dash = null, gl = 0.3, gg = grow;
    if (t > 9.8 && named) { const [, c] = FATE[b.limb], on = c === TEAL ? k(t, 9.95, 0.6) : k(t, 11.2, 0.6); if (on > 0) { col = c; a = lerp(a, b.tip ? 1 : a * 1.2, on); gl = 0.3 + on * 0.3; } }
    if (t > 9.8 && !named) a *= lerp(1, 0.5, k(t, 9.8, 1.2));
    if (doubt > 0 && [0, 2, 9, 11, 14].includes(b.limb)) { dash = [7, 6 + doubt * 14]; a *= lerp(1, 0.12 + 0.3 * Math.max(0, Math.sin(t * 7 + b.s * 20)), doubt); gg = Math.min(grow, lerp(1.02, 0.42, doubt)); } // the assumption under this path gave way
    return { col, a: a * dim, w: b.tip ? 2 : 1.35 - b.lvl * 0.12, glow: gl, dash, g: gg };
  }, { fog: 9 });
  RADIAL.tips.forEach((p, i) => { const [s, c] = FATE[i], on = i % 2 && i < 5 || i === 4 || i === 5 ? 11.2 : 9.95; const at = on + 0.15 + (i % 3) * 0.12, q = pj(p); const gone = [0, 2].includes(i) ? k(t, 14.1, 0.8, OUT) : k(t, 15.3, 0.4, OUT); type(s, q[0] + 18, q[1] + 9, { size: 28, weight: 400, track: 0, show: k(t, at, 0.6, IN), hide: gone, col: c === TEAL ? "#8fe0cd" : "#f7a3a3" }); });
  const R = keys(t, [[0.55, 0], [2.7, 1.0, SLOW], [5.5, 1.08], [5.9, 0.93], [6.0, 0.95]]); shell(t, R, k(t, 0.65, 2.4), k(t, 5.92, 1.5, (x) => x));
  const core = keys(t, [[0.12, 0], [0.6, 7, IN], [2.4, 6], [5.5, 6], [5.9, 4], [6.0, 15], [7.2, 8], [18.3, 8], [19.1, 16], [19.2, 0]]) * (1 + 0.06 * Math.sin(t * 2.4)); dot(ox, oy, core, C.white, 1, 1);
  const flash = Math.max(0, 1 - Math.abs(t - 6.0) / 0.35) * 0.55 + Math.max(0, 1 - Math.abs(t - 19.05) / 0.25) * 0.5; if (flash > 0) { l.globalAlpha = flash; l.drawImage(sprite(C.white), ox - 300, oy - 300, 600, 600); l.globalAlpha = 1; }
  shade(420, 960, 900, 330, 0.85 * io(t, 3.2, 9.6));
  type("ONE DECISION.", 116, 960, { size: 168, show: k(t, 3.2, 1.1, IN), hide: k(t, 5.45, D.quick, OUT), open: 0.05 });
  lines(["COUNTLESS", "POSSIBILITIES."], 116, 806, t, 6.25, 9.15, { size: 168, lead: 0.98, open: 0.05 });
  // the decision itself, tied to its node
  const s2 = io(t, 10.2, 15.35); lines(["Should we launch", "in Kenya this year?"], 120, 510, t, 10.0, 15.4, { size: 76, weight: 300, lead: 1.12, track: -0.025 });
  type(EX, 122, 420, { size: 28, weight: 400, col: C.grey, track: 0, show: k(t, 10.5, 0.6, IN), hide: k(t, 15.0, 0.35, OUT) });
  if (s2 > 0) stroke(part([[800, oy], [ox - 30, oy]], k(t, 10.7, 0.9)), C.white, 0.4 * (1 - k(t, 15, 0.35)), 1.4, 0.1);
  shade(560, 560, 860, 480, 0.8 * io(t, 15.5, 18.7));
  lines(["WHAT IF YOU", "COULD SEE WHAT", "COMES NEXT?"], 116, 440, t, 15.6, 18.45, { size: 150, lead: 1.0 });
  return 1;
}

// ── 03 Meet ORACLE (19.0 – 27.5) ──
function meet(t) {
  aim([0, 0, -9], [0, 0, 0]); dust(t, 1);
  const x = keys(t, [[21.7, W / 2], [23.0, 1400], [26.9, 1400], [27.9, W / 2]]), y = keys(t, [[21.7, 500], [23, 540], [26.9, 540], [27.9, 290]]), r = keys(t, [[19.05, 14], [20.3, 262, IN], [21.7, 270], [23.0, 372], [26.9, 384], [27.9, 132]]);
  const la = keys(t, [[19.1, -2.5], [21.4, -0.95], [27, -0.55]]); // the key light walks round from behind
  Orb("ORACLE", x, y, r, t, { depth: 1, light: [Math.sin(la) * 1.0, 0.55, Math.cos(la)], reveal: k(t, 19.6, 1.6), push: pushed("n04", t) + pushed("n05", t), act: 0.12 + 0.5 * (level("n04", t) + level("n05", t)), ring: k(t, 20.4, 0.8), glow: 0.24 });
  const o = { size: 132, weight: 250, track: -0.02 }; type("MEET", 960 - 340, 545, { ...o, align: "right", show: k(t, 19.95, 0.9, IN), hide: k(t, 21.75, D.quick, OUT) }); type("ORACLE.", 960 + 340, 545, { ...o, show: k(t, 20.12, 0.9, IN), hide: k(t, 21.8, D.quick, OUT) });
  const out = 26.85, h = k(t, out, D.quick, OUT); mark(152, 268, 78 , k(t, 22.6, 0.9) * (1 - h), k(t, 22.35, 0.8, IN) * (1 - h)); wordmark(214, 284, 46, { show: k(t, 22.7, 0.8, IN), hide: h });
  lines(["AI-POWERED", "DECISION", "INTELLIGENCE."], 112, 480, t, 22.85, out + 0.45, { size: 130, lead: 1.0 });
  type("Explore the possibilities before you commit.", 120, 866, { size: 40, weight: 350, track: -0.005, col: "#c4c4c4", show: k(t, 24.0, 0.8, IN), hide: h });
}

// ── 04 Multiple perspectives (27.1 – 37.4) ──
const T4 = 28.15, STEP = 0.775; // seven arrivals, one per beat
function seven(t) {
  const spin = (t - 35) * 0.014, dist = keys(t, [[27.3, 11], [33.6, 12.2], [36.9, 11.4]]), pitch = 0.46; aim([0, Math.sin(pitch) * dist, -Math.cos(pitch) * dist], [0, 0, 0], { cy: 290, blur: 0 }); dust(t, 1);
  const gone = k(t, 36.85, 0.55, OUT); const P = SEATS.map((id, i) => { const a = T4 + i * STEP, u = clamp((t - a) / 1.15), e = IN(u), R = 4.75 * e * (1 + gone * 1.6), v = seat(i, R, spin - (1 - e) * 1.1), s = pj([v[0] * 1.2, Math.sin(e * Math.PI) * 0.7, v[2]]); return { id, i, a, u, e, s, v }; });
  const c = pj([0, 0, 0]);
  // every seat keeps a line to the centre, then findings begin to travel
  P.forEach((p) => { if (p.e > 0) { const A = [c[0], c[1]], ln = [A, [lerp(c[0], p.s[0], 0.5), lerp(c[1], p.s[1], 0.5) + 8], [p.s[0], p.s[1]]]; stroke(ln, AG[p.id], 0.42 * p.e * (1 - gone), 1.4, 0.25); if (t > 33.4) for (let j = 0; j < 2; j++) { const q = ((t * 0.42 + p.i * 0.29 + j * 0.5) % 1); const z = part(ln, Math.max(0.01, SIG(q))); const e2 = z[z.length - 1]; dot(e2[0], e2[1], 3, AG[p.id], Math.sin(q * Math.PI) * (1 - gone) * k(t, 33.4, 0.6), 1); } } });
  [[0, 1], [4, 1], [2, 4], [3, 0], [5, 6]].forEach(([a, b], i) => { const q = k(t, 33.3 + i * 0.1, 0.9) * (1 - gone); if (q > 0) { const A = P[a].s, B = P[b].s, m = [(A[0] + B[0]) / 2 * 0.86 + c[0] * 0.14, (A[1] + B[1]) / 2 * 0.86 + c[1] * 0.14]; stroke(part(curve(A, m, m, B), q), C.white, 0.2 * (1 - gone), 1.2, 0.1); } });
  const all = [...P.filter((p) => p.u > 0).map((p) => ({ z: p.s[3], f: () => { const r = 0.6 * p.s[2] * (0.25 + 0.75 * p.e); Orb(p.id, p.s[0], p.s[1], r, t, { a: clamp(p.u * 4) * (1 - gone), depth: 0.75, push: Math.max(0, t - p.a) * 0.05, act: 0.12 + 0.6 * (1 - p.e), light: [-0.5, 0.7, 0.8] }); signature(p.id, p.s[0], p.s[1], r, (t - p.a - 0.28) / 0.95, t); const s = k(t, p.a + 0.45, 0.6, IN), h = k(t, 36.75, 0.3, OUT); type(NAME[p.id], p.s[0], p.s[1] + r * 1.12 + 40, { size: 32, weight: 450, track: -0.005, align: "center", show: s, hide: h }); type(ROLE[p.id], p.s[0], p.s[1] + r * 1.12 + 73, { size: 25, weight: 400, col: "#b4b4b4", track: 0, align: "center", show: k(t, p.a + 0.55, 0.6, IN), hide: h }); } })), { z: c[3], f: () => Orb("ORACLE", c[0], c[1], keys(t, [[27.9, 132], [29.5, 108]]) * (1 - gone * 0.6), t, { a: 1 - gone, depth: 0.9, push: pushed("n06", t) + pushed("n05", t) + pushed("n04", t), act: 0.12 + 0.5 * level("n06", t), glow: 0.22 }) }].sort((a, b) => b.z - a.z); all.forEach((o) => o.f());
  type("ONE DECISION.", 116, 1026, { size: 80, show: k(t, 33.7, 0.95, IN), hide: k(t, 36.7, D.quick, OUT) }); type("MULTIPLE PERSPECTIVES.", W - 116, 1026, { size: 80, align: "right", show: k(t, 34.5, 0.95, IN), hide: k(t, 36.75, D.quick, OUT) });
}

// ── 05 Investigation: four agents mark up the same sentence (37.2 – 47) ──
const T5 = 37.45, B5 = 1.55, SY = 640, SS = 96;
const LOOK = [
  { id: "RESEARCHER", word: "INVESTIGATE.", on: "Kenya", say: "Evidence gap on market size", up: 0 },
  { id: "SKEPTIC", word: "QUESTION.", on: "launch", say: "Unvalidated demand assumption", up: 1 },
  { id: "STRATEGIST", word: "DISCOVER.", on: "Should we", say: "Phased entry reduces downside", up: 0 },
  { id: "RED_TEAM", word: "CHALLENGE.", on: "this year?", say: "Slow adoption burns runway", up: 1 },
];
const PX = 170, PY = 56, PW = 1580, PH = (PW * 9) / 16, sp = (x, y) => [PX + (x / 2576) * PW, PY + (y / 1449) * PH];
function investigate(t) {
  aim([0, 0, -9], [0, 0, 0]); dust(t, 0.8 * (1 - k(t, 43.6, 0.8)));
  const go = 43.75, m = k(t, go, 0.95), w = measure(Q, SS, 250, -0.03), X0 = (W - w) / 2, sc = lerp(1, ((443 / 2576) * PW) / w, m), tx = lerp(X0, sp(261, 73)[0], m), ty = lerp(SY, sp(261, 73)[1], m);
  // the app opens around the sentence, which becomes its title
  const ap = k(t, go + 0.38, 0.95), leave = k(t, 46.75, 0.55, OUT); let at = null;
  if (ap > 0) { g.save(); at = panel([["investigate", 1]], PX, PY, PW, { a: ap * (1 - leave), wipe: ap }); g.restore(); const live = ap * (1 - leave);
    if (t < 44.85) { g.fillStyle = C.bg; const q = sp(255, 40); g.fillRect(q[0], q[1], (480 / 2576) * PW, (50 / 1449) * PH); } const cx = sp(930, 479); if (ap > 0.95) {  Orb("ORACLE", cx[0], cx[1], (132 / 2576) * PW, t, { a: live, depth: 0.35, ring: 0, halo: 0, glow: 0.1 });
      [["STRATEGIST", 113, 266], ["ADVOCATE", 113, 638], ["RESEARCHER", 113, 1009], ["SKEPTIC", 1368, 266], ["RED_TEAM", 1368, 638], ["SIMULATOR", 1368, 1027], ["JUDGE", 732, 1044]].forEach(([id, x, y]) => { const q = sp(x, y); if (!(t > 46.75 && (id === "STRATEGIST" || id === "SKEPTIC"))) Orb(id, q[0], q[1], (39.5 / 2576) * PW, t, { a: live, depth: 0.35, ring: 0, halo: 0, glow: 0 }); }); }
    const cu = keys(t, [[45.0, [1500, 860]], [46.1, sp(2300, 668), SLOW]]), pr = k(t, 46.3, 0.12) * (1 - k(t, 46.45, 0.2)); if (pr > 0) { const q = sp(2219, 645); g.fillStyle = `rgba(8,8,8,${0.22 * pr})`; g.beginPath(); g.roundRect(q[0] - 193, q[1] - 26, 386, 52, 26); g.fill(); } cursor(cu[0], cu[1], pr, k(t, 45.0, 0.3) * (1 - leave));
    type("The ORACLE app, with an example decision", W / 2, 1018, { size: 28, weight: 400, col: C.grey, track: 0, align: "center", show: k(t, 44.7, 0.6, IN), hide: k(t, 46.6, 0.3, OUT) }); }
  g.save(); g.translate(tx, ty); g.scale(sc, sc); const rise = k(t, 37.15, 0.95, IN); type(Q, 0, 0, { size: SS, weight: lerp(250, 400, m), track: -0.03, show: rise, col: m > 0.5 ? "#b9b9b9" : C.white, a: t < 44.85 ? 1 : 0 }); g.restore();
  const off = k(t, go - 0.1, 0.45, OUT), pre = (s) => measure(s, SS, 250, -0.03);
  const spot = LOOK.map((L) => { const i = Q.indexOf(L.on), a = X0 + pre(Q.slice(0, i)), b = X0 + pre(Q.slice(0, i + L.on.length)); return [a, b]; });
  const ends = [[1040, 860], [560, 440], [150, 860], [1290, 440]];
  LOOK.forEach((L, i) => {
    const a = T5 + i * B5, u = t - a; if (u < 0) return; const col = AG[L.id], [x0, x1] = spot[i], on = 1 - off, cur = i === 3 ? 1 : 1 - k(t, a + B5, 0.5); const dimm = lerp(0.62, 1, cur) * on; const q = k(t, a + 0.1, 0.7, IN), y = L.up ? SY - 88 : SY + 28, [ex, ey] = ends[i];
    if (L.id === "RESEARCHER") { const r = rng(9); for (let j = 0; j < 34; j++) { const f = j / 33, p = k(t, a + r() * 0.35, 0.75, IN), sx = lerp(x0 + (r() - 0.5) * 900, lerp(x0, x1, f), p), sy = lerp(y + (r() - 0.2) * 420, y, p); g.fillStyle = rgba(col, clamp(p * 2) * dimm); const ww = lerp(3, (x1 - x0) / 33 + 1, p); g.fillRect(sx - ww / 2, sy - 2, ww, 4); if (cur > 0.5) dot(sx, sy, 1.5, col, 0.5 * (1 - p), 1); } }
    if (L.id === "SKEPTIC") { const o = (1 - q) * 60; for (const s of [-1, 1]) { const bx = s < 0 ? x0 - 14 - o : x1 + 14 + o; stroke([[bx - s * 18, SY - 82], [bx, SY - 82], [bx, SY + 24], [bx - s * 18, SY + 24]], col, q * dimm, 3.4, 0.6); } }
    if (L.id === "STRATEGIST") { stroke(part([[x0, y], [x1, y]], q), col, dimm, 4, 0.7); for (const s of [0, 1, 2]) stroke(part(curve([x1, y], [x1 + 40, y], [x1 + 30, y + 40 + s * 26], [x1 + 88 + s * 10, y + 40 + s * 26]), k(t, a + 0.4 + s * 0.08, 0.6)), col, dimm * 0.8, 2, 0.4); }
    if (L.id === "RED_TEAM") { const mx = (x0 + x1) / 2; for (const [dx, dy] of [[-0.62, -1], [0.62, 1]]) stroke(part([[mx + dx * (x1 - x0) * 0.86, SY - 30 + dy * 74], [mx + dx * (x1 - x0) * 0.4, SY - 30 + dy * 40]], q), col, dimm, 3, 0.7); g.strokeStyle = rgba(col, dimm * q); g.lineWidth = 3.4; g.beginPath(); g.ellipse(mx, SY - 30, (x1 - x0) / 2 + 26, 74, -0.03, -2.4, -2.4 + TAU * 1.03 * q); g.stroke(); }
    const lx = clamp((x0 + x1) / 2, ex + 30, ex + 560), tie = L.up ? [[lx, y - (L.id === "RED_TEAM" ? 16 : 0)], [lx, ey + 18]] : [[lx, y + (L.id === "STRATEGIST" ? 8 : 6)], [lx, ey - 46]]; stroke(part(tie, k(t, a + 0.35, 0.5)), col, dimm * 0.8, 1.8, 0.3);
    type(L.say, ex, ey, { size: 42, weight: 400, track: -0.012, show: k(t, a + 0.5, 0.7, IN), hide: off, a: lerp(0.66, 1, cur) }); type(NAME[L.id], ex, ey + (L.up ? -52 : 42), { size: 27, weight: 450, track: 0, col, show: k(t, a + 0.42, 0.6, IN), hide: off, a: lerp(0.75, 1, cur) });
    const last = i === 3, hid = last ? off : k(t, a + B5 - 0.32, 0.32, OUT); type(L.word, 112, 238, { size: 176, show: k(t, a, 0.75, IN), hide: hid }); Orb(L.id, lerp(W + 180, 1640, k(t, a - 0.05, 0.85, IN)) + (last ? off * 460 : k(t, a + B5 - 0.38, 0.4, OUT) * 460), 178, 112, t, { depth: 0.85, act: 0.4, push: u * 0.1, ring: 1 });
  });
  // the findings find each other
  const jn = k(t, T5 + 4 * B5 - 0.75, 0.7) * (1 - off); if (jn > 0) stroke(part([[590, 900], [780, 930], [1010, 900]], jn), C.white, 0.0, 1.4);
}

// ── 06 Debate (46.7 – 58) ──
function debate(t) {
  aim([0, 0, -9], [0, 0, 0]); dust(t, k(t, 47.2, 0.6));
  const wide = k(t, 55.0, 0.8), A = keys(t, [[46.75, sp(113, 266)], [47.75, [430, 372], SLOW], [55, [440, 372]]]), B = keys(t, [[46.75, sp(1368, 266)], [47.75, [1490, 372], SLOW], [55, [1480, 372]]]), r0 = keys(t, [[46.75, 24], [47.8, 196, SLOW], [55, 206]]);
  const vs = level("s01", t), va = level("s02", t), sk = t < 50.95, quiet = 1 - k(t, 54.7, 0.35, OUT);
  if (quiet > 0) {
    // the argument travels: each voice bends the line on its way across
    const x0 = A[0] + r0 * 1.2, x1 = B[0] - r0 * 1.2, on = k(t, 47.7, 0.7), pts = []; for (let i = 0; i <= 150; i++) { const f = i / 150, d = sk ? 1 - f : f, v = level(sk ? "s01" : "s02", t - d * 0.32), env = Math.pow(Math.sin(f * Math.PI), 0.7); const wv = sk ? Math.sign(Math.sin(f * 61 - t * 26)) * Math.abs(Math.sin(f * 61 - t * 26)) ** 0.6 : Math.sin(f * 34 + t * 17) + 0.4 * Math.sin(f * 57 + t * 23); pts.push([lerp(x0, x1, f), A[1] + wv * env * v * (sk ? 92 : 66)]); }
    const col = sk ? AG.SKEPTIC : AG.STRATEGIST, talking = t > 48.3 ? 1 : 0; stroke(part(pts, 0.5 - on * 0.5, 0.5 + on * 0.5), talking ? col : C.white, (talking ? 0.95 : 0.4) * quiet, talking ? 2.6 : 1.5, 0.7);
    const five = ["ADVOCATE", "RESEARCHER", "SIMULATOR", "RED_TEAM", "JUDGE"]; five.forEach((id, i) => { const x = lerp(690, 1230, i / 4), y = 150 - Math.sin((i / 4) * Math.PI) * 34, a = k(t, 47.5 + i * 0.07, 0.7) * 0.6 * quiet; stroke([[x, y + 30], [lerp(x, sk ? B[0] : A[0], 0.35), lerp(y, 372, 0.35)]], AG[id], a * 0.35, 1.2); Orb(id, x, y, 26, t, { a, ring: 0.6, halo: 0.4, glow: 0.1, depth: 0.7 }); });
    if (t < 54.85) { Orb("STRATEGIST", A[0], A[1], r0 * (1 + va * 0.09), t, { a: quiet * lerp(1, sk && t > 48.3 ? 0.62 : 1, k(t, 48.3, 0.4)), act: 0.12 + va, push: pushed("s02", t), depth: 0.95 }); Orb("SKEPTIC", B[0], B[1], r0 * (1 + vs * 0.09), t, { a: quiet * lerp(1, 0.62, k(t, 50.95, 0.4)), act: 0.12 + vs, push: pushed("s01", t), depth: 0.95, light: [0.5, 0.7, 0.8] }); }
    const o = { size: 82, weight: 250, lead: 1.1, track: -0.03 }; lines(["Show me one number", "that isn\u2019t a guess."], W - 116, 800, t, 49.05, 55.1, { ...o, align: "right", a: lerp(1, 0.45, k(t, 51, 0.4)) }); lines(["Nobody has. Not yet!", "That\u2019s exactly why", "I\u2019d start small."], 116, 800, t, 51.1, 55.1, { ...o, gap: 0.62 });
    type("Skeptic", W - 116, 692, { size: 32, weight: 450, track: 0, col: AG.SKEPTIC, align: "right", show: k(t, 48.35, 0.6, IN), hide: k(t, 54.6, 0.35, OUT) }); type("Strategist", 116, 692, { size: 32, weight: 450, track: 0, col: AG.STRATEGIST, show: k(t, 50.95, 0.6, IN), hide: k(t, 54.6, 0.35, OUT) });
  }
  if (t > 54.7) { // the whole table takes it up
    const e = k(t, 54.95, 0.9, IN), take = k(t, 54.85, 0.95, SLOW), conv = k(t, 57.75, 1.25, SLOW), sp2 = t * 0.22, d = 13; aim([0, 5.2, -d], [0, 0, 0], { cx: lerp(1490, 960, conv), cy: lerp(540, 330, conv), blur: 0 }); const P = SEATS.map((id, i) => { const v = seat(i, lerp(3.6, 2.75, e), sp2), q = pj(v); return { id, i, q }; });
    const heat = k(t, 55.2, 1.4) * (1 - k(t, 57.3, 0.7)); let n = 0; for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++, n++) { const x = P[a].q, y = P[b].q, al = e * (1 - conv) * (0.1 + 0.3 * heat); stroke([x, y], C.white, al, 1.2, 0.2); const q = (t * 0.9 + n * 0.37) % 1, z = mix3(x, y, SIG(q)); dot(z[0], z[1], 3.2, AG[P[n % 2 ? a : b].id], heat * Math.sin(q * Math.PI), 1); }
    const row = ["STRATEGIST", "SKEPTIC", "RED_TEAM", "JUDGE", "ADVOCATE", "RESEARCHER", "SIMULATOR"]; P.sort((a, b) => b.q[3] - a.q[3]).forEach(({ id, q }) => { const s = row.indexOf(id) - 3, j = id === "JUDGE"; const x = lerp(q[0], 960 + s * 118 + Math.sign(s) * 110, conv), y = lerp(q[1], 330, conv), r = lerp(0.5 * q[2], j ? 150 : 36, conv); if (t < 54.85) return; const from = id === "STRATEGIST" ? A : id === "SKEPTIC" ? B : null; if (from) verdictOrb(id, lerp(from[0], x, take), lerp(from[1], y, take), lerp(r0, r, take), t, lerp(id === "SKEPTIC" ? 0.62 : 1, 1, take), conv); else if (t < 63.9) verdictOrb(id, x, y, r, t, e, conv); });
  }
  lines(["GOOD DECISIONS", "SURVIVE", "DIFFICULT", "QUESTIONS."], 112, 330, t, 55.15, 58.05, { size: 156, lead: 1.0, gap: 0.1 });
}
function verdictOrb(id, x, y, r, t, e, conv) { const j = id === "JUDGE"; const fold = j ? 0 : k(t, 60.3, 1.0); Orb(id, lerp(x, 960, fold * 0.55), y, r * (1 - fold * 0.35), t, { a: e * (j ? 1 : lerp(1, 0.55, conv) * (1 - fold)), depth: 0.9, act: j ? 0.12 + level("n09", t) * 0.3 : 0.12, push: j ? pushed("n09", t) * 0.4 : 0, light: [-0.4, 0.75, 0.75] }); }

// ── 07 Verdict (57.9 – 69.4) ──
const COLS = [["Evidence", ["A phased start tests demand", "before the full budget", "is committed."]], ["Arguments", ["Demand in the target market", "is assumed, not measured."]], ["Risks", ["Slow adoption", "burns the runway."]], ["Unresolved", ["Enough people in the target", "market will pay for this."]]];
function verdict(t) {
  if (t < 63.9) { type("FROM PERSPECTIVES...", W / 2, 800, { size: 150, align: "center", show: k(t, 58.75, 0.95, IN), hide: k(t, 60.35, D.quick, OUT) }); type("...TO A REASONED VERDICT.", W / 2, 800, { size: 138, align: "center", show: k(t, 60.75, 1.0, IN), hide: k(t, 62.75, 0.3, OUT) }); }
  const line = k(t, 62.45, 0.55), open = k(t, 63.0, 0.75, SLOW), shut = k(t, 68.35, 0.95, SLOW); if (line <= 0) return;
  // the Judge's line opens into the page; later the page closes into the first node of the map
  const rootX = 300, rootY = 540, rw = 15; const x0 = lerp(W / 2 - (W / 2) * line, rootX - rw, shut), x1 = lerp(W / 2 + (W / 2) * line, rootX + rw, shut), y0 = lerp(540 - Math.max(1, 540 * open), rootY - rw, shut), y1 = lerp(540 + Math.max(1, 540 * open), rootY + rw, shut);
  g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.fillStyle = C.white; g.fill(); g.clip(); if (open < 1) { l.fillStyle = rgba(C.white, 0.5 * (1 - open)); l.fillRect(x0, y0, x1 - x0, y1 - y0); }
  const h = k(t, 68.05, 0.4, OUT), ink = "#0b0b0b", a0 = 63.35; Orb("JUDGE", 1622, 292, 160, t, { a: open * (1 - h), depth: 0.95, ring: 0, halo: 0, glow: 0, act: 0.12 + level("j01", t) * 0.8, push: pushed("j01", t), reveal: 1 }); g.strokeStyle = `rgba(20,20,20,${0.25 * open * (1 - h)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(1622, 292, 180, 0, TAU); g.stroke();
  type("Proceed", 104, 336, { size: 262, weight: 200, track: -0.045, col: ink, show: k(t, 64.35, 0.95, IN), hide: h }); type("with conditions", 104, 566, { size: 220, weight: 200, track: -0.045, col: "#85898e", show: k(t, 65.15, 0.95, IN), hide: h });
  COLS.forEach(([n, ls], i) => { const x = 116 + i * 430, a = 65.4 + i * 0.12; g.fillStyle = `rgba(11,11,11,${0.75 * (1 - h)})`; g.fillRect(x, 716, 390 * k(t, a, 0.8), 1.6); type(n, x, 778, { size: 40, weight: 450, track: -0.015, col: ink, show: k(t, a + 0.1, 0.7, IN), hide: h }); ls.forEach((s, j) => type(s, x, 834 + j * 38, { size: 29, weight: 400, track: -0.005, col: "#444", show: k(t, a + 0.2 + j * 0.05, 0.7, IN), hide: h })); });
  type("Example decision: " + Q, 116, 1016, { size: 25, weight: 400, track: 0, col: "#6a6a6a", show: k(t, 65.9, 0.6, IN), hide: h }); g.restore();
}

// ── 08 Futures (68.3 – 85.6) ──
const START = "B1000";
function futures(t) {
  const calm = t < 78.2;
  if (calm) { // the map, as the app draws it
    aim([3.72, keys(t, [[69, 0], [74, 0.5]]), -9.6], [3.72, 0, 0], { f: 1500, cx: 300 + 3.72 * 156.25, cy: 540, blur: 1.2 }); dust(t, k(t, 69.4, 1) * 0.8); const up = k(t, 70.75, 2.3, bez(0.3, 0.1, 0.3, 1)), far = k(t, 73.35, 0.6);
    const drew = { O: 71.35, B: 70.95, A: 71.75 };
    branches(UNI.b.filter((b) => b.lvl < 4), 1, (b) => { const c = UNI.LN[b.ln].col, q = k(t, drew[b.ln], 2.6, bez(0.2, 0.4, 0.3, 1)); return { col: c, a: (b.trunk ? 1 : 0.42 - b.lvl * 0.07) * (1 - far * 0.85), w: b.trunk ? 3 : 1.3, glow: b.trunk ? 0.7 : 0.3, g: q * 0.55, dash: b.ln === "A" && !b.trunk ? [9, 7] : null }; }, { fog: 12 });
    const s = pj([0, 0, 0]); if (t > 69.3) { g.fillStyle = C.white; g.globalAlpha = 1 - far; g.fillRect(285, s[1] - 15, 30, 30); g.globalAlpha = 1; l.fillStyle = rgba(C.white, 0.6 * (1 - far)); l.fillRect(285, 525, 30, 30); }
    type("Your decision", 285, 610, { size: 30, weight: 400, track: 0, col: C.grey, show: k(t, 69.3, 0.7, IN), hide: k(t, 73.25, 0.35, OUT) }); lines(["Should we launch", "in Kenya this year?"], 284, 660, t, 69.4, 71.35, { size: 42, weight: 400, track: -0.012, lead: 1.15 }); type("Proceed with conditions", 285, 760, { size: 30, weight: 400, track: 0, show: k(t, 69.65, 0.7, IN), hide: k(t, 71.0, 0.35, OUT) });
    [["OPTIMISTIC.", "If things go well", "O", "#8fe0cd"], ["BASELINE.", "If things go as expected", "B", "#d6d6d6"], ["ADVERSE.", "If things go wrong", "A", "#f7a3a3"]].forEach(([n, q, ln, c]) => { const p = pj([5.2, UNI.LN[ln].y, 0]), a = drew[ln] + 0.55; shade(p[0] + 300, p[1] - 5, 420, 95, 0.9 * io(t, a, 73.8)); type(n, p[0] + 44, p[1] + 20, { size: 92, show: k(t, a, 0.9, IN), hide: k(t, 73.3, D.quick, OUT) }); type(q, p[0] + 50, p[1] + 64, { size: 30, weight: 400, track: 0, col: c, show: k(t, a + 0.15, 0.7, IN), hide: k(t, 73.25, D.quick, OUT) }); });
    if (t > 73.7) product(t);
  } else universe(t);
}
function product(t) {
  const inn = k(t, 73.75, 0.85, IN), to = k(t, 77.95, 0.35, OUT), z = keys(t, [[74.0, 1], [74.95, 1.42], [76.4, 1.42], [77.2, 1.08], [77.8, 1.1], [78.3, 1.9, OUT]]), fx = keys(t, [[74.0, 0.5], [74.95, 1.0], [76.4, 1.0], [77.2, 0.56], [78.2, 0.53]]), fy = keys(t, [[74.0, 0.5], [74.95, 0.6], [75.1, 0.6], [75.5, 0.35], [75.85, 0.35], [76.3, 1], [77.2, 0.5], [78.2, 0.5]]);
  const c0 = k(t, 74.87, 0.1), c1 = k(t, 75.55, 0.12), c2 = k(t, 76.52, 0.12), at = panel([["futures-1", 1], ["futures-2", c0], ["futures-3", c1], ["futures-4", c2]], PX, PY + (1 - inn) * 120, PW, { a: inn * (1 - to), zoom: z, focus: [fx, fy] });
  if (at) { const f = (x, y) => at(x / 960, y / 540), press = (a, d = 0.14) => k(t, a, 0.1) * (1 - k(t, a + d, 0.18)); const p = keys(t, [[74.0, [620, 380]], [74.65, [838, 443], SLOW], [74.85, [838, 443]], [75.25, [796, 318]], [75.35, [796, 318]], [75.8, [768, 318]], [76.3, [800, 515], SLOW], [77, [800, 515]]]), q = f(p[0], p[1]); cursor(q[0], q[1], press(74.7) + press(75.25, 0.5) + press(76.38), k(t, 74.0, 0.3) * (1 - k(t, 76.75, 0.25)));
    const n = f(497, 274), pop = k(t, 76.7, 0.9, IN) * (1 - to); if (c2 > 0) { g.strokeStyle = rgba(C.white, (1 - pop) * 0.9); g.lineWidth = 2.5; g.beginPath(); g.arc(n[0], n[1], 14 + pop * 80, 0, TAU); g.stroke(); dot(n[0], n[1], 5, C.white, c2 * (1 - to), 1); } }
  type("The ORACLE app, with example numbers", W / 2, 1018, { size: 28, weight: 400, col: C.grey, track: 0, align: "center", show: k(t, 74.4, 0.6, IN), hide: k(t, 77.7, 0.3, OUT) });
}
// a chosen route through the baseline, and the alternative that forks from it
const PICK = (() => { const key = Object.keys(UNI.paths).filter((s) => s[0] === "B" && s.length === 7), best = key.map((s) => ({ s, e: UNI.paths[s].p[UNI.paths[s].p.length - 1] })); const walk = (s) => { const o = [...UNI.b.find((b) => b.trunk && b.ln === "B").p]; for (let i = 2; i <= s.length; i++) o.push(...UNI.paths[s.slice(0, i)].p.slice(1)); return o; }; const hi = best.filter((b) => b.e[2] < 1.5 && b.e[2] > -2 && b.e[1] < 1.9).sort((a, b) => b.e[1] - a.e[1])[0], lo = best.filter((b) => b.s.slice(0, 2) !== hi.s.slice(0, 2) && b.e[1] > -1.5 && b.e[2] < 1.5 && b.e[2] > -2).sort((a, b) => a.e[1] - b.e[1])[0] || best.sort((a, b) => a.e[1] - b.e[1])[0]; return { hi: walk(hi.s), lo: walk(lo.s), node: UNI.paths[hi.s.slice(0, 3)].p.at(-1) }; })();
function universe(t) {
  const u = k(t, 78.15, 5.4, bez(0.3, 0.05, 0.15, 1)), home = k(t, 83.75, 1.5), back = k(t, 83.95, 1.2, bez(0.5, 0, 0.9, 0.5)); const tgt = mix3(mix3(PICK.node, [8.3, 0.1, 0.4], u), [0, 0, 0], home), dist = lerp(lerp(2.0, 12.4, u), 9, home), yaw = lerp(lerp(0.8, 0.34, u) - (t - 80) * 0.018, 0, home), pitch = lerp(-0.12, 0.13, u) * (1 - home);
  aim(add3(tgt, [-Math.sin(yaw) * dist * Math.cos(pitch), Math.sin(pitch) * dist, -Math.cos(yaw) * dist * Math.cos(pitch)]), tgt, { f: 1250, roll: lerp(-0.16, 0, u), cx: W / 2, cy: lerp(lerp(540, 440, u), 372, home), focus: dist, blur: lerp(7, 1.5, u) }); dust(t, 1);
  const sel = k(t, 81.7, 0.9), quiet = lerp(1, 0.55, sel); branches(UNI.b, 1.12 * (1 - back), (b) => { const pulse = 0.72 + 0.28 * Math.sin(t * 1.6 - b.b0 * 16 + b.s * 2); return { col: UNI.LN[b.ln].col, a: (b.trunk ? 1 : [1, 0.95, 0.9, 0.82, 0.74, 0.66, 0.58, 0.52][b.lvl]) * quiet * (b.ln === "A" ? 0.7 + 0.3 * Math.sin(t * 5 + b.s * 30) : pulse), w: b.trunk ? 3.2 : 2.1 - b.lvl * 0.16, glow: 0.5, r: b.trunk ? 0.05 : b.lvl > 5 ? 0.022 : 0.03, dash: b.ln === "A" && b.lvl > 2 ? [8, 6] : null }; }, { fog: 15 });
  const P = (a) => a.map(pj); if (sel > 0 && back < 0.6) { const h = part(P(PICK.hi), k(t, 81.6, 1.2)), f = 1 - back / 0.6; stroke(h, C.white, f, 5, 1); const e = h[h.length - 1]; dot(e[0], e[1], 9, C.white, f, 1); const q = k(t, 82.4, 1.1), lo = part(P(PICK.lo), q); if (q > 0) { stroke(lo, "#8fb6ff", f, 5, 1, q < 1 ? [14, 10] : null); const z = lo[lo.length - 1]; g.fillStyle = C.bg; g.strokeStyle = rgba("#8fb6ff", f); g.lineWidth = 4; g.beginPath(); g.arc(z[0], z[1], 11, 0, TAU); g.fill(); g.stroke(); }
    const la = pj(PICK.hi.at(-1)), lb = pj(PICK.lo.at(-1)), o = { size: 38, weight: 450, track: -0.005 }; shade(la[0] + 100, la[1], 180, 50, 0.8 * io(t, 82.3, 83.9)); shade(lb[0] + 160, lb[1], 240, 55, 0.8 * io(t, 82.8, 83.9)); type("Baseline", la[0] + 24, la[1] + 12, { ...o, show: k(t, 82.4, 0.6, IN), hide: k(t, 83.75, 0.3, OUT) }); type("Your alternative", lb[0] + 26, lb[1] + 13, { ...o, col: "#b9d0ff", show: k(t, 82.9, 0.5, IN), hide: k(t, 83.8, 0.3, OUT) }); }
  shade(W / 2, 1000, 2000, 270, 0.97 * io(t, 79.0, 84.0)); type("THE FUTURE ISN\u2019T ONE.", W / 2 + 6, 985, { size: 172, align: "center", track: -0.045, open: 0.03, show: k(t, 79.3, 1.1, IN), hide: k(t, 81.35, D.quick, OUT) }); type("EXPLORE WHAT COULD HAPPEN.", W / 2 + 4, 985, { size: 127, align: "center", show: k(t, 81.75, 1.0, IN), hide: k(t, 83.65, D.quick, OUT) });
  const s = pj([0, 0, 0]); dot(s[0], s[1], lerp(5, 18, back), C.white, 1, 1);
}

// ── 09 The closing (85.2 – 92) ──
function closing(t) {
  aim([0, 0, -9], [0, 0, 0]); dust(t, 1); const y = 372, r = keys(t, [[85.25, 14], [86.2, 168, IN], [87.7, 172], [88.5, 14]]), la = keys(t, [[85.3, -2.2], [87.4, -0.7]]), fold = k(t, 87.75, 0.8);
  if (t < 88.5) Orb("ORACLE", 960, y, r, t, { depth: 1, light: [Math.sin(la), 0.55, Math.cos(la)], reveal: k(t, 85.4, 1.2), push: pushed("n14", t) + pushed("n15", t), act: 0.15 + 0.5 * (level("n14", t) + level("n15", t)), ring: 1 - fold, glow: 0.5 }); if (t > 88.1) { l.globalAlpha = 0.5 * Math.max(0, 1 - Math.abs(t - 88.5) / 0.6); l.drawImage(sprite(C.white), 960 - 220, y - 220, 440, 440); l.globalAlpha = 1; }
  mark(960, y, 250, k(t, 88.55, 1.0), k(t, 88.25, 0.95, IN));
  type("ORACLE", 960 + 11, 690, { size: 150, weight: 400, track: 0.14, open: 0.12, align: "center", show: k(t, 85.55, 1.2, IN) });
  type("Don\u2019t just make decisions.", 960, 806, { size: 52, weight: 300, track: -0.015, align: "center", col: "#c9c9c9", show: k(t, 86.8, 0.95, IN) }); type("Explore the futures they create.", 960, 874, { size: 52, weight: 300, track: -0.015, align: "center", show: k(t, 88.5, 0.95, IN) });
}

function draw(t) {
  t = clamp(t, 0, DUR); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.fillStyle = C.bg; g.fillRect(0, 0, W, H); clearLight();
  if (t < 19.15) opening(t); if (t >= 19.05 && t < 27.9) meet(t); if (t >= 27.9 && t < 37.45) seven(t); if (t >= 37.1 && t < 47.4) investigate(t); if (t >= 46.75 && t < 63.9) debate(t); if (t >= 58 && t < 69.35) verdict(t); if (t >= 69.3 && t < 85.35) futures(t); if (t >= 85.25) closing(t);
  g.setTransform(1, 0, 0, 1, 0, 0); const white = k(t, 63, 0.75) * (1 - k(t, 68.35, 0.9)); bloom(0.85 * (1 - white)); finish(t, 1 - white, 0.03);
  const f = Math.max(1 - k(t, 0, 0.2), k(t, 91.45, 0.5)); if (f > 0) { g.fillStyle = `rgba(0,0,0,${f})`; g.fillRect(0, 0, W, H); }
}
