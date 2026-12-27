# Implementation Plan — ORACLE Voice Experience

## Context from exploration

- **TTS layer**: `apps/web/src/lib/tts/kokoro-client.ts` and `speech-player.ts` are referenced in the task spec but do not exist yet in the worktree — they are greenfield files this plan must create.
- **Agent types** in the system: `STRATEGIST`, `SKEPTIC`, `RED_TEAM`, `RESEARCHER`, `ADVOCATE`, `SIMULATOR`, `JUDGE` (from `oracle.ts`, prisma schema, and `AGENT_META`). `ORACLE` is used as the hub/narrator voice.
- **Kokoro voice IDs** must map to those exact agent keys.
- **Analysis page** (`apps/web/src/app/app/analysis/[id]/page.tsx`) currently renders four step views inline with no voice plumbing.
- **EntryScreen** (`apps/web/src/components/oracle/entry-screen.tsx`) has a three-state machine (compose → confirm → activating) with no audio.
- **AgentNetwork** (`apps/web/src/components/oracle/agent-network.tsx`) accepts no audio-reactive props today.
- **DebateView** and **VerdictView** accept no voice props today.
- **Backend**: `AgentExecution.output` column (JSON) already stores the full `StructuredAgentResult`. `agent.completed` SSE event emits only `agent`, `findingsCount`, `evidenceCount`. To expose `spoken_summary` to the frontend without a schema migration, the simplest path is to add the field to `AgentExecution` via a Prisma migration and include it in `agent.completed` SSE data, plus a new `GET /analyses/:id/agent-summaries` endpoint. The Verdict model similarly gets a `spokenSummary` field.
- **Build**: `cd apps/web && npm run build` (Next.js), `npm run typecheck` for TS. No test framework files found in the web app — verification is typecheck + build.

---

## Implementation Plan

- [ ] 1. **Create the TTS foundation — KokoroClient and SpeechPlayer**

  Implement `apps/web/src/lib/tts/kokoro-client.ts` and `apps/web/src/lib/tts/speech-player.ts` as described in the task spec. These two modules are prerequisites for every other audio item.

  `kokoro-client.ts`: Export a `KokoroEngine` class (singleton via `getKokoroEngine()`). Public API: `speak(text, voiceId, speed): Promise<SpeechHandle>`, `warm(voiceId)`, `cancel()`, `subscribe(cb): () => void`. Internally calls the Kokoro WASM worker (`@huggingface/transformers` or the `kokoro-js` npm package — use the package already in the web app's `package.json`; if absent, import from the CDN-backed `kokoro-js` path the web app supports). The engine posts to a dedicated Web Worker to keep synthesis off the main thread. `speak()` returns a `SpeechHandle` immediately; synthesis and playback are started in the background.

  `speech-player.ts`: Export `playPcm(pcmFloat32: Float32Array, sampleRate: number): Promise<void>`, `createSpeechStreamer(onLevel: (level: number, freqData: Uint8Array) => void)` → `{ push(chunk: Float32Array): void; flush(): void; cancel(): void }`, `primeAudio()` (creates and immediately suspends an `AudioContext` to satisfy the browser's gesture requirement), and the `SpeechHandle` interface `{ done: Promise<void>; cancel(): void; readonly level: number }`. Use the Web Audio API (`AudioContext`, `AudioBufferSourceNode`, `AnalyserNode`). The streamer appends chunks to a queue and plays them gaplessly.

  Files: `apps/web/src/lib/tts/kokoro-client.ts`, `apps/web/src/lib/tts/speech-player.ts`

  Verify: `cd apps/web && npm run typecheck` — no errors in the two new files.

- [ ] 2. **Create the Speech Composer**

  Implement `apps/web/src/lib/tts/speech-composer.ts` — a pure TypeScript module with no React, no I/O.

  Export the following functions:
  - `cleanForSpeech(text: string): string` — strips Markdown (headers `##`, bold `**`, italics, inline code, URLs in `[label](url)` form), JSON fragments (lines starting with `{`, `[`), citation brackets `[1]`, trailing whitespace, and common robotic openers ("Certainly,", "Furthermore,", "In conclusion,"). Expands common abbreviations (e.g., "e.g." → "for example", "vs." → "versus") and converts bare percentages ("45%") to spoken form ("45 percent"). Does not alter proper nouns or agent-specific terminology.
  - `chunkForTTS(text: string, maxChars?: number): string[]` — splits on sentence boundaries (`. `, `? `, `! `), respects clause boundaries (`;`, `,` followed by space + lowercase) for chunks longer than `maxChars` (default 220). Never splits mid-word or mid-number. Returns an array of non-empty strings. Consecutive chunks must together reconstruct the full text when joined.
  - `agentVoiceId(agentType: string): string` — returns the Kokoro voice ID per agent: `JUDGE` → `'af_heart'`, `RESEARCHER` → `'af_nova'`, `SKEPTIC` → `'am_adam'`, `RED_TEAM` → `'am_adam'`, `STRATEGIST` → `'af_sky'`, `SIMULATOR` → `'af_sky'`, `ADVOCATE` → `'af_heart'`, `ORACLE` → `'af_heart'`. Unknown agent falls back to `'af_heart'`.
  - `agentSpeechSpeed(agentType: string): number` — per-agent speed: `JUDGE`: 0.9, `RESEARCHER`: 1.0, `SKEPTIC`: 1.05, `RED_TEAM`: 1.05, `STRATEGIST`: 0.95, `SIMULATOR`: 0.95, `ADVOCATE`: 1.0, default 1.0.
  - `composeAgentSpeech(agentType: string, summary: string): string` — cleans the summary for speech and prepends a one-sentence agent introduction in a style appropriate to that agent (e.g., Skeptic opens with a mild challenge framing, Strategist with an opportunity framing). The intro must be 10–15 words; it must not repeat the agent name as a header. Returns the composed string ready for `chunkForTTS`.
  - `composeDebateSpeech(authorAgent: string, content: string, messageType: string): string` — cleans `content` and optionally prepends a short conversational bridge word appropriate to the message type (`CHALLENGE` → "I'd challenge that.", `REBUTTAL` / `RESPONSE` → no prefix, `CONCESSION` → "Fair point."). Returns the composed string.
  - `composeVerdictSpeech(verdict: { summary: string; assessment: string; confidence: number }): string` — composes the JUDGE's spoken verdict opening: `"I've weighed the evidence and the debate. Here's my assessment."` followed by a cleaned, sentence-chunked version of `summary` and the first two sentences of `assessment`. Confidence is converted to a spoken phrase (`>= 0.8` → "with high confidence", `>= 0.5` → "with moderate confidence", else "with limited confidence") and appended before the last sentence.
  - `composeScenarioSpeech(scenario: { name: string; description: string; scenarioType: string }): string` — SIMULATOR voice intro for a scenario. Opens with the scenario type in plain English ("In the optimistic path", "In the expected path", "In the adverse path") followed by cleaned `description`.
  - `composeBriefingIntro(agentTypes: string[]): string` — the ORACLE/Arbiter team briefing spoken at question submission. Returns: `"Your question has been received. I'm the Oracle. I'll oversee the assessment."` followed by one sentence that names each agent in `agentTypes` with their `AGENT_META` label and blurb phrase (import `AGENT_META` from `@/lib/oracle`). Max total length 300 characters.
  - `composeWelcomeMessage(): string` — the landing-page welcome. Returns the fixed string: `"Every decision creates a future. Ask ORACLE, and let intelligence examine what comes next."` (≈ 7 seconds at speed 0.9).

  Files: `apps/web/src/lib/tts/speech-composer.ts`

  Verify: `cd apps/web && npm run typecheck` — no errors in the new file.

- [ ] 3. **Create the Voice Session Hook**

  Implement `apps/web/src/lib/voice-session.ts` — a React module. This is the state machine all voice-enabled components subscribe to.

  Types to export:
  ```ts
  export type VoiceStage = 'idle' | 'welcome' | 'briefing' | 'investigation' | 'debate' | 'verdict' | 'scenario';

  export interface VoiceSettings {
    enabled: boolean;
    speed: number;           // multiplier applied on top of per-agent speed; default 1.0
    keyFindingsOnly: boolean; // when true, skip investigation-stage speech
    skipIntros: boolean;     // when true, skip composeAgentSpeech intro prefix
    showTranscripts: boolean;
    autoPlay: boolean;
  }

  export interface QueuedUtterance {
    id: string;
    agentType: string;
    text: string;            // already-composed, ready for chunkForTTS
    stage: VoiceStage;
    priority?: number;       // lower = higher priority; default 10
  }

  export interface VoiceSessionState {
    stage: VoiceStage;
    settings: VoiceSettings;
    queue: QueuedUtterance[];
    current: QueuedUtterance | null;
    playing: boolean;
    level: number;           // 0–1 updated per animation frame from AnalyserNode
    freqData: Uint8Array;
    transcript: { id: string; agentType: string; text: string }[];
  }
  ```

  Hook signature: `useVoiceSession(analysisId: string): { state: VoiceSessionState; enqueue(u: QueuedUtterance): void; play(): void; pause(): void; skip(): void; replay(): void; updateSettings(patch: Partial<VoiceSettings>): void; setStage(s: VoiceStage): void; primeNext(): void }`.

  Behaviour rules:
  - Initial state: all settings at their defaults, stage `'idle'`, queue empty, playing false.
  - `primeNext()` calls `primeAudio()` from `speech-player.ts`; must be called from a user-gesture handler before the first `play()`.
  - `play()` drains the queue in order: takes `queue[0]`, removes it from the queue, calls `chunkForTTS` on `text`, then calls `KokoroEngine.speak()` for the first chunk and pre-warms for the second. When a chunk's `SpeechHandle.done` resolves, it moves to the next chunk. When all chunks are done, it sets `current = null` and starts the next utterance if `autoPlay` is true.
  - `pause()` calls `KokoroEngine.cancel()` on the current handle and sets `playing = false` without clearing the current utterance.
  - `skip()` calls `KokoroEngine.cancel()` and immediately starts the next utterance if one is queued and `autoPlay` is true.
  - `replay()` re-enqueues a copy of `current` at the front of the queue with `priority: 0` and calls `play()`.
  - `level` and `freqData` are updated each animation frame via `requestAnimationFrame` while playing; the frame loop stops when `playing = false`.
  - When `settings.keyFindingsOnly` is true, `enqueue()` silently drops utterances with `stage === 'investigation'`.
  - Failed TTS calls (rejected `speak()` promise) must catch the error, log to console, and advance to the next queue item without throwing.
  - The hook must not auto-play audio before `primeNext()` has been called (guard with a `primedRef`).
  - Use `useRef` for the KokoroEngine instance and `useState` for `VoiceSessionState`. Level updates must use `setState` with a function updater so they don't stale-close over old state.
  - `transcript` is append-only: each utterance whose `stage` is not `'welcome'` or `'briefing'` is added to `transcript` when it starts playing.

  Files: `apps/web/src/lib/voice-session.ts`

  Verify: `cd apps/web && npm run typecheck` — no errors.

- [ ] 4. **Create the Voice Bar component**

  Implement `apps/web/src/components/oracle/voice-bar.tsx`.

  Props:
  ```ts
  interface VoiceBarProps {
    state: VoiceSessionState;
    onPlay(): void;
    onPause(): void;
    onSkip(): void;
    onReplay(): void;
    onToggleVoice(): void;
    onToggleTranscript(): void;
    onSpeedCycle(): void;   // cycles: 0.75 → 1.0 → 1.25 → 1.5 → 0.75
    onPrime(): void;        // called on the first user click before audio starts
  }
  ```

  Layout (fixed bottom bar, `z-50`, full width, 52px height, `bg-black/90 backdrop-blur-sm border-t border-white/[0.06]`):

  - **Left zone** (flex, items-center, gap-2, px-4): `AgentGlyph` at size 20 with `active={state.playing}`, agent name in `font-mono text-[11px]` using `AGENT_META[agentType]?.label`, then status text — `"Speaking"` while playing, `"Paused"` while paused with a current utterance, `"Idle"` otherwise. Uses `agentColor` for the name and `agentColorAlpha` for the status text.

  - **Center zone** (flex-1, flex, items-center, gap-3, min-w-0, px-4):
    - Waveform: 7 vertical bars, each `w-[3px] rounded-full` in `bg-current`, heights computed from `state.freqData` (sample evenly across the 128-bin array; map 0–255 to 4–24px). When `state.level === 0` all bars render at 4px. When `prefers-reduced-motion` is active, all bars are fixed at 8px.
    - Current text: `state.current?.text` truncated to one line, `text-[12px] text-white/60 truncate`, `max-w-[40vw]`.

  - **Right zone** (flex, items-center, gap-1, px-3): icon buttons using lucide-react icons — `RotateCcw` (replay), `Play`/`Pause` (toggle), `SkipForward` (skip), a speed label `${settings.speed}×` in `font-mono text-[10px]` as a button, `Volume2`/`VolumeX` (voice toggle), `ScrollText` (transcript toggle). Each button: `rounded-md p-1.5 text-white/50 hover:text-white transition-colors disabled:opacity-25`. The play/pause button is disabled while `state.queue.length === 0 && !state.current`. The replay button is disabled while `state.current === null`.

  - **Idle state**: when `!state.settings.enabled` render a minimal bar with just the voice-off toggle and the label "Voice off" in `font-mono text-[10px] text-white/30`.

  - **Mobile collapse** (`sm:hidden` for the waveform and center text; left and right zones remain visible at all viewport widths).

  - Wrap the entire bar in `AnimatePresence`; mount it with `motion.div initial={{ y: 52 }} animate={{ y: 0 }}` so it slides up from below when first rendered.

  Files: `apps/web/src/components/oracle/voice-bar.tsx`

  Verify: `cd apps/web && npm run typecheck` — no errors.

- [ ] 5. **Add `spoken_summary` to the backend AgentExecution and Verdict**

  This item touches the Prisma schema, a migration, the orchestrator SSE event, and the verdicts controller.

  5a. Add `spokenSummary String?` to the `AgentExecution` model in `prisma/schema.prisma`. Add `spokenSummary String?` to the `Verdict` model.

  5b. Create a Prisma migration: `npx prisma migrate dev --name add-spoken-summary` from the worktree root (where `prisma/schema.prisma` lives). Commit the generated migration file.

  5c. In `apps/api/src/orchestration/orchestrator.service.ts`, after `persistAgentResult` resolves and the execution is marked `COMPLETED`, compute `spokenSummary` by calling a small helper `buildSpokenSummary(agentType, result.summary)` defined in the same file. The helper trims the summary to the first 3 sentences (split on `. `) and returns the result — this is a backend trim, not the full speech-composer transform. Store it: `prisma.agentExecution.update({ where: { id: execId }, data: { spokenSummary } })`. Then include `spokenSummary` in the `agent.completed` SSE event data.

  5d. In `runJudge`, after `prisma.verdict.create`, compute the JUDGE's spoken summary the same way (first 3 sentences of `verdict.summary + ". " + verdict.assessment`) and update `prisma.verdict.update({ where: { analysisId }, data: { spokenSummary } })`. Include `spokenSummary` in the `verdict.completed` SSE event data.

  5e. In `apps/api/src/verdicts/verdicts.controller.ts`, the existing `GET :analysisId/verdict` already returns the full Prisma row — the `spokenSummary` field is now automatically included. No change needed to the endpoint.

  5f. Add `GET /analyses/:id/agent-summaries` in `apps/api/src/analysis/` (new file `analysis-summaries.controller.ts`) that returns `{ agentType, spokenSummary }[]` from all COMPLETED `AgentExecution` rows for the given analysis. Register it in the analysis NestJS module.

  5g. In `apps/web/src/lib/oracle.ts`, add `spokenSummary?: string | null` to the `AgentExecution` interface and `Verdict` interface. This requires no code change to the hook — the field flows through automatically with the existing `useQuery` calls.

  Files:
  - `prisma/schema.prisma`
  - `apps/api/src/orchestration/orchestrator.service.ts`
  - `apps/api/src/verdicts/verdicts.controller.ts` (unchanged — just confirming)
  - `apps/api/src/analysis/analysis-summaries.controller.ts` (new)
  - `apps/web/src/lib/oracle.ts`

  Verify: From the worktree root run `npx prisma generate` — no errors. Run `cd apps/web && npm run typecheck` — no errors from the updated oracle.ts types.

- [ ] 6. **Analysis Page Integration**

  Modify `apps/web/src/app/app/analysis/[id]/page.tsx` to wire up the voice session and render the VoiceBar.

  6a. Import `useVoiceSession` from `@/lib/voice-session` and `VoiceBar` from `@/components/oracle/voice-bar`. Initialize the session: `const voiceSession = useVoiceSession(id)`.

  6b. Inside `onEvent`, when `event.type === 'agent.completed'` and `event.data.spokenSummary` is a non-empty string, call `voiceSession.enqueue({ id: event.data.agent + '-' + Date.now(), agentType: String(event.data.agent), text: String(event.data.spokenSummary), stage: 'investigation' })`. When `event.type === 'verdict.completed'` and `event.data.spokenSummary` is present, enqueue with `stage: 'verdict'` and `agentType: 'JUDGE'`. When `event.type === 'debate.message'` and `event.data.spokenSummary` is present, enqueue with `stage: 'debate'` and `agentType: String(event.data.agent)`.

  6c. When the user navigates to the `debate` step and no `stepOverride` has been set yet, call `voiceSession.setStage('debate')`. When navigating to `verdict`, call `voiceSession.setStage('verdict')`. When navigating to `futures`, call `voiceSession.setStage('scenario')`. Do this in the `setStepOverride` calls where possible (or in a `useEffect` on `step`).

  6d. At the bottom of the JSX, before the closing `</div>`, render `<VoiceBar state={voiceSession.state} onPlay={voiceSession.play} onPause={voiceSession.pause} onSkip={voiceSession.skip} onReplay={voiceSession.replay} onToggleVoice={() => voiceSession.updateSettings({ enabled: !voiceSession.state.settings.enabled })} onToggleTranscript={() => voiceSession.updateSettings({ showTranscripts: !voiceSession.state.settings.showTranscripts })} onSpeedCycle={speedCycle} onPrime={voiceSession.primeNext} />` where `speedCycle` cycles through `[0.75, 1.0, 1.25, 1.5]` and calls `voiceSession.updateSettings({ speed })`. Wrap it in `{voiceSession.state.settings.enabled || voiceSession.state.current !== null}` so it doesn't render until voice is on or something is playing.

  6e. Pass `voiceSession.state.level` and `voiceSession.state.freqData` as new optional props to `AgentNetwork` for the currently active agent (see item 7).

  Files: `apps/web/src/app/app/analysis/[id]/page.tsx`

  Verify: `cd apps/web && npm run typecheck` — no errors.

- [ ] 7. **Audio-reactive AgentNetwork**

  Modify `apps/web/src/components/oracle/agent-network.tsx` to accept and pass through audio-reactive state for the currently speaking agent.

  7a. Add two optional props to `AgentNetworkProps`:
  ```ts
  speakingAgent?: string | null;
  audioLevel?: number;        // 0–1
  ```

  7b. In `SpecialistNode`, add an optional `audioLevel?: number` field to `AgentNodeData`. When `isWorking` is true AND `audioLevel > 0.05`, scale the existing pulse ring animation amplitude proportionally: `scale: [1, 1 + audioLevel * 0.6, 1]` instead of the fixed `[1, 1.6, 1]`. This change is purely visual and falls back cleanly to existing behavior when `audioLevel` is absent.

  7c. In the `useMemo` that builds `nodes`, when `agentType === speakingAgent`, add `audioLevel` to the node's `data` object.

  Files: `apps/web/src/components/oracle/agent-network.tsx`

  Verify: `cd apps/web && npm run typecheck` — no errors.

- [ ] 8. **DebateView voice props**

  Modify `apps/web/src/components/oracle/debate-view.tsx` to synchronize its visual playback with the voice session.

  8a. Add optional props to `DebateViewProps`:
  ```ts
  speakingMessageId?: string | null;
  voiceLevel?: number;
  ```

  8b. Where `isCurrent` is computed for each `ArgumentCard`, also derive `isSpeaking = message.id === speakingMessageId`. Pass `isSpeaking` to the `AgentGlyph` as `active={isCurrent && (isPlaying || isSpeaking)}`. When `isSpeaking`, the left border color uses full agent color instead of `agentColorAlpha(authorKey, 0.2)` — this visually marks the card being voiced even when the debate's internal playback timer is not active.

  8c. The existing `isPlaying` playback timer in `DebateView` is preserved. No other changes.

  Files: `apps/web/src/components/oracle/debate-view.tsx`

  Verify: `cd apps/web && npm run typecheck` — no errors.

- [ ] 9. **VerdictView voice props**

  Modify `apps/web/src/components/oracle/verdict-view.tsx` to respond to voice playback.

  9a. Add optional props:
  ```ts
  voiceLevel?: number;        // 0–1
  voicePlaying?: boolean;
  ```

  9b. The JUDGE attribution block at the top of the hero section already shows an `AgentGlyph`. When `voicePlaying` is true, pass `active={true}` to that glyph. Otherwise `completed`.

  9c. When `voicePlaying` is true, add a subtle glow to the verdict classification pill: add `boxShadow: voicePlaying ? \`0 0 18px -4px \${verdictBorder}\` : undefined` to the pill's inline style. This is entirely additive — it removes itself when voice stops.

  Files: `apps/web/src/components/oracle/verdict-view.tsx`

  Verify: `cd apps/web && npm run typecheck` — no errors.

- [ ] 10. **Entry Screen Voice**

  Modify `apps/web/src/components/oracle/entry-screen.tsx` to add the welcome and briefing voice moments.

  10a. Import `composeWelcomeMessage`, `composeBriefingIntro`, `agentVoiceId`, `agentSpeechSpeed` from `@/lib/tts/speech-composer`, and `getKokoroEngine` from `@/lib/tts/kokoro-client`, and `primeAudio` from `@/lib/tts/speech-player`.

  10b. Add local state: `const [voiceEnabled, setVoiceEnabled] = useState(true)`, `const [voiceReady, setVoiceReady] = useState(false)` (true after user has clicked anything), `const [playingWelcome, setPlayingWelcome] = useState(false)`.

  10c. Add a "Begin" button in the compose state hero section, next to the existing subtitle text. The button renders only when the welcome has not yet been played (`!voiceReady`). Its `onClick` handler: (1) calls `primeAudio()`, (2) sets `voiceReady(true)`, (3) if `voiceEnabled` is true calls `playWelcome()`. Style: ghost pill, `font-mono text-[10px] uppercase tracking-[0.14em] text-white/40 hover:text-white/70 border border-white/[0.1] rounded-full px-3 py-1`.

  10d. `playWelcome()` function: sets `playingWelcome(true)`, calls `getKokoroEngine().speak(composeWelcomeMessage(), agentVoiceId('ORACLE'), agentSpeechSpeed('ORACLE'))`, and when the handle's `done` promise resolves sets `playingWelcome(false)`. Errors are caught and silently ignored.

  10e. Add a small replay button (`RotateCcw` icon) adjacent to the "Begin" button, visible when `voiceReady && !playingWelcome`. Its `onClick` calls `playWelcome()`.

  10f. Add a voice toggle: a small `Volume2` / `VolumeX` icon button that sets `voiceEnabled`. Render it in the bottom-right of the compose state section. When `voiceEnabled` is toggled off while `playingWelcome` is true, call `getKokoroEngine().cancel()`.

  10g. In the `activating` state block, when `voiceEnabled && voiceReady`, call `getKokoroEngine().speak(composeBriefingIntro(AGENTS.map(([key]) => key)), agentVoiceId('ORACLE'), agentSpeechSpeed('ORACLE'))` inside a `useEffect` that runs when `activating` becomes true. This fires the team briefing voice line as the network spins up. The effect must include a cleanup that calls `cancel()`.

  Files: `apps/web/src/components/oracle/entry-screen.tsx`

  Verify: `cd apps/web && npm run typecheck` — no errors.

---

## Digest

| File | Block / signature | Covered by |
|---|---|---|
| `apps/web/src/lib/tts/kokoro-client.ts` | New file. `KokoroEngine` class: `speak()`, `warm()`, `cancel()`, `subscribe()`; `getKokoroEngine()` singleton. | Item 1; verified by typecheck. |
| `apps/web/src/lib/tts/speech-player.ts` | New file. `playPcm()`, `createSpeechStreamer()`, `primeAudio()`, `SpeechHandle` interface. | Item 1; verified by typecheck. |
| `apps/web/src/lib/tts/speech-composer.ts` | New file. All 8 exported functions. Imports `AGENT_META` from `@/lib/oracle`. | Item 2; verified by typecheck. |
| `apps/web/src/lib/voice-session.ts` | New file. `useVoiceSession()` hook; all 4 exported types. | Item 3; verified by typecheck. |
| `apps/web/src/components/oracle/voice-bar.tsx` | New file. `VoiceBar` component with 7-bar waveform, left/center/right zones, `VoiceBarProps`. | Item 4; verified by typecheck. |
| `prisma/schema.prisma` | `AgentExecution` model: add `spokenSummary String?`. `Verdict` model: add `spokenSummary String?`. | Item 5a/5b; verified by `npx prisma generate`. |
| `apps/api/src/orchestration/orchestrator.service.ts` | `runAgent()`: add `buildSpokenSummary()` call and `update + emit`. `runJudge()`: add spokenSummary persist and emit. | Item 5c/5d; verified by typecheck (`apps/api`). |
| `apps/api/src/analysis/analysis-summaries.controller.ts` | New file. `GET :analysisId/agent-summaries` controller. | Item 5f; verified by typecheck. |
| `apps/web/src/lib/oracle.ts` | `AgentExecution` interface: add `spokenSummary?: string \| null`. `Verdict` interface: add `spokenSummary?: string \| null`. | Item 5g; verified by typecheck. |
| `apps/web/src/app/app/analysis/[id]/page.tsx` | Add `useVoiceSession`, `enqueue` calls in `onEvent`, `setStage` in step transitions, `VoiceBar` render, `speedCycle`. | Item 6; verified by typecheck. |
| `apps/web/src/components/oracle/agent-network.tsx` | `AgentNetworkProps`: add `speakingAgent?`, `audioLevel?`. `AgentNodeData`: add `audioLevel?`. `useMemo` nodes block: inject `audioLevel`. `SpecialistNode` pulse: scale from `audioLevel`. | Item 7; verified by typecheck. |
| `apps/web/src/components/oracle/debate-view.tsx` | `DebateViewProps`: add `speakingMessageId?`, `voiceLevel?`. `ArgumentCard` `isSpeaking` logic; border color when speaking. | Item 8; verified by typecheck. |
| `apps/web/src/components/oracle/verdict-view.tsx` | Add `voiceLevel?`, `voicePlaying?` props. JUDGE `AgentGlyph` `active` when playing. Verdict pill `boxShadow` glow. | Item 9; verified by typecheck. |
| `apps/web/src/components/oracle/entry-screen.tsx` | Add `voiceEnabled`, `voiceReady`, `playingWelcome` state; "Begin" button; `playWelcome()`; voice toggle; briefing `useEffect`. | Item 10; verified by typecheck. |

**Build command**: `cd apps/web && npm run build` (Next.js production build; confirms no TS or bundling errors)

**Typecheck command**: `cd apps/web && npm run typecheck` (after each item)

**Tests today**: No test files exist in `apps/web` — verification is typecheck + build only. The plan adds no test framework; each item's verification is the typecheck command plus a successful `npm run build` after all items are complete.
