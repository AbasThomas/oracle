/* Loads the font and app screens, then hands the clock to whoever asks:
   HyperFrames (hf-seek), window.seek(seconds), or real-time playback in a browser. */
const ready = Promise.all([
  ...[200, 250, 300, 350, 400, 450].map((w) => document.fonts.load(`${w} 100px Hanken`, "ORACLE")),
  ...SHOTS.map(async (n) => { const i = new Image(); i.src = `assets/screens/${n}.jpg`; await i.decode(); SHOT[n] = i; }),
]).then(() => { window.filmReady = true; draw(0); });
window.__hf = window.__hf || {}; window.__hf.buildReady = Object.assign(window.__hf.buildReady || {}, { film: ready });
window.seek = (s) => draw(s);
window.addEventListener("hf-seek", (e) => { if (window.filmReady) draw(e.detail.time); else e.detail.waitUntil?.(ready.then(() => draw(e.detail.time))); });
if (new URLSearchParams(location.search).has("play")) ready.then(() => {
  const b = document.createElement("button"), a = document.getElementById("mix"); b.id = "play"; b.textContent = "Play"; document.body.append(b);
  document.getElementById("stage").style.zoom = Math.min(innerWidth / 1920, innerHeight / 1080);
  b.onclick = () => { b.remove(); a.play(); const go = () => { draw(a.currentTime); if (!a.ended) requestAnimationFrame(go); }; go(); };
});
