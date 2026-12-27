/* ORACLE film: one clock, one camera, one type system. Every value comes from MOTION.md. */
const W = 1920, H = 1080, TAU = Math.PI * 2;
const C = { bg: "#080808", deep: "#050505", raised: "#101010", white: "#F5F5F5", grey: "#A1A1A1", line: "#262626" };
const AG = { STRATEGIST: "#4F8CFF", SKEPTIC: "#D6A34A", RED_TEAM: "#F06464", RESEARCHER: "#35BFA0", ADVOCATE: "#A78BFA", SIMULATOR: "#E58BC4", JUDGE: "#F2F2F2", ORACLE: "#FFFFFF" };

// ── maths ──
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const add3 = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const norm3 = (a) => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ── easing: one signature curve, with a decelerating and an accelerating partner ──
function bez(x1, y1, x2, y2) {
  const N = 256, T = new Float32Array(N + 1); let s = 0;
  const X = (t) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const Y = (t) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  for (let i = 0; i <= N; i++) { const x = i / N; while (s < 1 && X(s) < x) s += 0.0008; T[i] = Y(Math.min(1, s)); }
  T[0] = 0; T[N] = 1;
  return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; const f = x * N, i = f | 0; return T[i] + (T[i + 1] - T[i]) * (f - i); };
}
const SIG = bez(0.4, 0, 0.2, 1), IN = bez(0.05, 0.7, 0.1, 1), OUT = bez(0.3, 0, 1, 1), SLOW = bez(0.45, 0, 0.15, 1);
const D = { quick: 0.35, std: 0.5, slow: 0.8, hero: 1.2 };
/** 0→1 from a over d seconds. */
const k = (t, a, d, e = SIG) => e(clamp((t - a) / d));
/** In at a, gone by b: entrances last longer than exits. */
const io = (t, a, b, di = D.slow, dq = D.quick) => k(t, a, di, IN) * (1 - k(t, b - dq, dq, OUT));
/** A value moving through [time, value] stops, eased between each. */
function keys(t, list, e = SIG) {
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (t < list[i][0]) { const [a, x] = list[i - 1], [b, y] = list[i]; const q = (list[i][2] || e)((t - a) / (b - a)); return Array.isArray(x) ? x.map((v, j) => lerp(v, y[j], q)) : lerp(x, y, q); }
  return list[list.length - 1][1];
}
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${clamp(a).toFixed(3)})`; };

// ── stage: a sharp layer, and a light layer that blooms ──
const cv = document.getElementById("film"), g = cv.getContext("2d", { alpha: false });
const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const LS = 0.5, lc = mk(W * LS, H * LS), l = lc.getContext("2d");
const b1 = mk(W / 4, H / 4), b2 = mk(W / 8, H / 8), b3 = mk(W / 16, H / 16), b4 = mk(W / 32, H / 32);
const bx = [b1, b2, b3, b4].map((c) => { const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; return x; });
function clearLight() { l.setTransform(1, 0, 0, 1, 0, 0); l.clearRect(0, 0, lc.width, lc.height); l.setTransform(LS, 0, 0, LS, 0, 0); l.globalCompositeOperation = "lighter"; }
function bloom(amount) {
  if (amount <= 0) return; let src = lc;
  bx.forEach((x, i) => { const c = x.canvas; x.clearRect(0, 0, c.width, c.height); x.filter = `blur(${i ? 2 : 1.5}px)`; x.drawImage(src, 0, 0, c.width, c.height); x.filter = "none"; src = c; });
  g.save(); g.globalCompositeOperation = "lighter"; g.imageSmoothingQuality = "high";
  [[b1, 0.4], [b2, 0.42], [b3, 0.4], [b4, 0.32]].forEach(([c, a]) => { g.globalAlpha = a * amount; g.drawImage(c, 0, 0, W, H); });
  g.restore();
}
// fine dither: keeps the near-black gradients from banding once compressed
const grainTile = mk(512, 512); { const x = grainTile.getContext("2d"), im = x.createImageData(512, 512), r = rng(7); for (let i = 0; i < im.data.length; i += 4) { const v = r() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } x.putImageData(im, 0, 0); }
function finish(t, vignette = 1, grain = 0.022) {
  if (vignette > 0) { g.save(); g.translate(W / 2, H / 2); g.scale(W / 2, H / 2); const v = g.createRadialGradient(0, 0, 0.92, 0, 0, 1.42); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, `rgba(0,0,0,${0.28 * vignette})`); g.fillStyle = v; g.fillRect(-1, -1, 2, 2); g.restore(); }
  const r = rng(Math.round(t * 30) + 11), ox = (r() * 512) | 0, oy = (r() * 512) | 0;
  g.save(); g.globalAlpha = grain; g.globalCompositeOperation = "overlay"; g.translate(-ox, -oy); g.fillStyle = g.createPattern(grainTile, "repeat"); g.fillRect(0, 0, W + 512, H + 512); g.restore();
  g.save(); g.globalAlpha = 0.012; g.globalCompositeOperation = "lighter"; g.translate(-oy, -ox); g.fillStyle = g.createPattern(grainTile, "repeat"); g.fillRect(0, 0, W + 512, H + 512); g.restore();
}

// ── camera ──
const cam = { p: [0, 0, -10], q: [0, 0, 0], roll: 0, f: 1500, cx: W / 2, cy: H / 2, R: null };
function aim(p, q, { f = 1500, roll = 0, cx = W / 2, cy = H / 2, focus = null, blur = 0 } = {}) {
  const z = norm3(add3(q, p, -1)); let x = norm3(cross([0, 1, 0], z)); let y = cross(z, x);
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll), x2 = add3(x.map((v) => v * c), y, s), y2 = add3(y.map((v) => v * c), x, -s); x = x2; y = y2; }
  Object.assign(cam, { p, q, x, y, z, f, cx, cy, focus: focus ?? len3(add3(q, p, -1)), blur });
}
/** → [screen x, screen y, pixels per world unit, depth] */
function pj(v) { const a = v[0] - cam.p[0], b = v[1] - cam.p[1], c = v[2] - cam.p[2]; const d = a * cam.z[0] + b * cam.z[1] + c * cam.z[2]; const s = d > 0.05 ? cam.f / d : 0; return [cam.cx + (a * cam.x[0] + b * cam.x[1] + c * cam.x[2]) * s, cam.cy - (a * cam.y[0] + b * cam.y[1] + c * cam.y[2]) * s, s, d]; }

// ── light: dots with depth of field ──
const spr = {}; function sprite(col) { if (spr[col]) return spr[col]; const c = mk(64, 64), x = c.getContext("2d"), r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, rgba(col, 1)); r.addColorStop(0.35, rgba(col, 0.75)); r.addColorStop(0.7, rgba(col, 0.18)); r.addColorStop(1, rgba(col, 0)); x.fillStyle = r; x.fillRect(0, 0, 64, 64); return (spr[col] = c); }
function dot(x, y, r, col, a = 1, glow = 1, soft = 0) {
  if (a <= 0.004 || r <= 0.05 || x < -200 || x > W + 200 || y < -200 || y > H + 200) return;
  if (soft > 0.6) { const R = r + soft; g.globalAlpha = clamp(a * Math.min(1, (r * r * 2.2 + 1) / (R * R))); g.drawImage(sprite(col), x - R * 1.4, y - R * 1.4, R * 2.8, R * 2.8); g.globalAlpha = 1; }
  else { g.fillStyle = rgba(col, a); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  if (glow > 0) { l.globalAlpha = clamp(a * glow); l.drawImage(sprite(col), x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4); l.globalAlpha = 1; }
}
function stroke(pts, col, a, w = 1.4, glow = 0, dash = null) {
  if (a <= 0.004 || pts.length < 2) return;
  const go = (c, al, wd) => { c.strokeStyle = rgba(col, al); c.lineWidth = wd; c.lineCap = "round"; c.lineJoin = "round"; if (dash) c.setLineDash(dash); c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.stroke(); if (dash) c.setLineDash([]); };
  go(g, a, w); if (glow > 0) go(l, a * glow, w * 1.6);
}
/** First part of a polyline, by share of its length. */
function part(pts, a, b = null) {
  let from = 0, to = a; if (b !== null) { from = a; to = b; } if (to <= from) return [];
  const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const T = L[L.length - 1], out = [];
  const at = (d) => { let i = 1; while (i < L.length - 1 && L[i] < d) i++; const q = (d - L[i - 1]) / (L[i] - L[i - 1] || 1); return [lerp(pts[i - 1][0], pts[i][0], q), lerp(pts[i - 1][1], pts[i][1], q)]; };
  out.push(at(from * T)); for (let i = 0; i < pts.length; i++) if (L[i] > from * T && L[i] < to * T) out.push(pts[i]); out.push(at(to * T)); return out;
}
const curve = (a, c1, c2, b, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]; });

// ── type: Hanken Grotesk, thin when large. Lines rise out of a mask. ──
const font = (w, s) => `${w} ${s}px Hanken`;
/** show 0→1 rises into place, hide 0→1 leaves upwards. */
function type(str, x, y, { size = 120, weight = 200, col = C.white, a = 1, show = 1, hide = 0, track = -0.035, open = 0, align = "left", ctx = g } = {}) {
  if (show <= 0 || hide >= 1 || a <= 0) return 0;
  ctx.save(); ctx.font = font(weight, size); ctx.letterSpacing = `${(track + open * (1 - show)) * size}px`; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const w = ctx.measureText(str).width; const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  if (show < 1 || hide > 0) { ctx.beginPath(); ctx.rect(x0 - size * 0.2, y - size * 0.86, w + size * 0.6, size * 1.12); ctx.clip(); }
  ctx.globalAlpha = a * clamp(show * 1.6) * (1 - hide * 0.6); ctx.fillStyle = col; ctx.fillText(str, x0, y + (1 - show) * size * 1.05 - hide * size * 1.05); ctx.restore(); return w;
}
/** Several lines, each a beat after the last. */
function lines(arr, x, y, t, a, b, o = {}) { const { lead = 1.0, gap = 0.12, dur = 0.95 } = o; arr.forEach((s, i) => type(s, x, y + i * o.size * lead, { ...o, show: k(t, a + i * gap, dur, IN), hide: b === null ? 0 : k(t, b - D.quick - 0.1 + i * 0.05, D.quick, OUT) })); }
const measure = (s, size, weight = 200, track = -0.035) => { g.save(); g.font = font(weight, size); g.letterSpacing = `${track * size}px`; const w = g.measureText(s).width; g.restore(); return w; };

// ── ambient life ──
const DUST = (() => { const r = rng(42); return Array.from({ length: 90 }, () => [(r() - 0.5) * 26, (r() - 0.5) * 16, (r() - 0.5) * 22, r(), r()]); })();
function dust(t, a = 1) { for (const [x, y, z, s, h] of DUST) { const v = pj([x + Math.sin(t * 0.11 + h * 9) * 0.6 + cam.q[0], y + Math.sin(t * 0.09 + s * 11) * 0.5 + cam.q[1], z + Math.cos(t * 0.07 + h * 5) * 0.6 + cam.q[2]]); if (v[2] > 0 && v[3] > 1.2) dot(v[0], v[1], 0.6 + s * 0.9, C.white, a * 0.22 * clamp(18 / v[3] - 0.5) * (0.5 + 0.5 * Math.sin(t * 0.8 + h * 20)), 0.3, clamp(Math.abs(v[3] - cam.focus) * 0.5, 0, 9)); } }

// ── voices drive the orbs ──
function level(id, t) { const v = window.VOICE[id]; if (!v) return 0; const f = (t - v[0]) * 30; if (f < 0 || f >= v[1].length - 1) return 0; const i = f | 0; return lerp(v[1][i], v[1][i + 1], f - i); }
const cum = {}; for (const id in window.VOICE) { let s = 0; cum[id] = window.VOICE[id][1].map((x) => (s += x / 30)); }
/** Total movement the voice has given an orb so far, so its clouds never jump. */
const pushed = (id, t) => { const v = window.VOICE[id]; const f = (t - v[0]) * 30; return f <= 0 ? 0 : cum[id][Math.min(v[1].length - 1, f | 0)]; };
