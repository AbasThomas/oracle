# ORACLE launch film

*The future isn't one.* 92 seconds, 1920 × 1080, 30 fps. The whole film is code: one web page whose picture depends only on the time you ask for.

## Watch it
Open `ORACLE_Launch_Film.mp4`. Subtitles are in `ORACLE_Launch_Film.srt`.

## Render it again
You need Node 22 or newer and FFmpeg.

```powershell
cd submission-film
npm install
npm run render
```

This uses [HyperFrames](https://github.com/heygen-com/hyperframes) and writes `ORACLE_Launch_Film.mp4`. It took about 9 minutes on a two-core machine without a graphics card.

To watch it live in a browser, run `npm run preview`.

## Change something

| To change | Edit | Then |
|---|---|---|
| Words, timing or movement on screen | `src/film.js` | `npm run render` |
| Orbs, branches, app screens, logo | `src/world.js`, `src/orb.js` | `npm run render` |
| When a voice line starts | `tools/schedule.json` | `python tools/narration.py`, `python tools/score.py`, render |
| Music and sound effects | `tools/score.py` | `python tools/score.py`, render |
| What a voice says | `tools/lines.json` | `python tools/gen.py <model folder>`, then as for timing |

The Python steps need `numpy scipy soundfile` and FFmpeg. `gen.py` also needs `kokoro-onnx` and its two model files.

`submission-film` sits outside the app's workspaces, so it doesn't affect `pnpm dev` or your builds.

## What's inside
- `brand.md`, `MOTION.md`, `BRIEF.md`: identity, motion rules, storyboard and the source of every claim
- `TIMING.md`: every picture and voice cue
- `audio/`: narration lines, voice track, score and final mix
- `assets/`: font, logo and screens captured from the app

## Sound and licences
- The score and effects are original, written in `tools/score.py`. No samples.
- Voices are Kokoro (Apache 2.0), the ones ORACLE already uses.
- Hanken Grotesk is under the SIL Open Font License (`assets/fonts/OFL.txt`).
- The orb's cloud shader comes from orb-ui (MIT).
