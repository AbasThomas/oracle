# Debate View Revamp — Code Review

**File reviewed:** `apps/web/src/components/oracle/debate-view.tsx`  
**Commit:** `2db34dc` — feat: revamp debate page entry animation and layout  
**TypeScript:** `npx tsc --noEmit` exits 0 (confirmed by coder; independently re-run in workspace, also exits 0)  
**Modified files in commit:** 1 — only `debate-view.tsx`

---

## Requirement Checks

### Req 1 — Entry animation
- **Full black screen**: `bg-black` on the container. ✓
- **Logo fade-in** (`<img src="/logo.png">`): `<img src="/logo.png" alt="ORACLE" className="h-12 w-12 object-contain">` inside a `motion.div` with `initial={{ opacity: 0 }} animate={{ opacity: 1 }}`. ✓
- **Serif headline "The specialists have debated."**: `font-serif text-[26px]` `motion.h2` with that exact text. ✓
- **Agent glyphs in single horizontal row with staggered fade-in using AgentGlyph + agentColor**: `flex items-center justify-center gap-6` row; each `motion.div` with `delay: 0.4 + i * 0.1`; `style={{ color: agentColor(a) }}`; `<AgentGlyph>` inside. ✓
- **"Begin" text button with arrow, fades in last**: `motion.button` with `delay: 0.4 + participatingAgents.length * 0.1 + 0.3`, text `Begin →`. ✓
- **No grid backgrounds / radial glows / SVG lines / agent name pills**: No `radial-gradient`, `<svg`, grid background, or name-label pills found in the intro section. ✓

### Req 2 — Top control bar
- **Status left-aligned and larger**: Left side contains `h-2 w-2` dot (upgraded from `h-1.5 w-1.5`) + `text-[13px] font-medium text-white/80` label (upgraded from smaller). ✓
- **Playback controls in a single pill-shaped group on the right**: `rounded-full border border-white/10 bg-white/5` div wraps all controls. ✓

### Req 3 — Scrubber
- **4px track height**: `<div className="relative h-[4px] w-full bg-white/[0.05]">`. ✓
- **Taller click target**: Wrapper has `py-3` giving 24px of extra click area above and below. ✓
- **Round boundary tick marks**: Tick marks appear at each round's first message boundary (`visibleMessages.findIndex((m) => m.round === r.round)`), implemented as `absolute top-1 h-[6px] w-px bg-white/20` elements. The phrase "round boundary" in the requirement means boundaries between rounds, and the marks are positioned there. ✓

### Req 4 — Left panel
- **Colored hairline at top in current agent's color**: `<div className="h-[2px] w-full shrink-0" style={{ background: currentAgent ? agentColor(currentAgent) : "transparent" }}>`. ✓
- **DebateArenaRing unchanged**: Component is passed the same props as before (`speakingAgent`, `targetAgent`, `messageType`, `converged`, `onSelectAgent`). The component file itself was not modified (only `debate-view.tsx` changed). ✓
- **Roster rows single-line (icon + name + status dot + count)**: Each row is a `flex items-center gap-3` button with `AgentGlyph` + truncated name `span` + count `span` + status dot `span`. All on one line with no wrapping multi-line structure. ✓

### Req 5 — Center stage
- **No max-width constraint on stage content**: The article/content area has no `max-w-` class. The only `max-w-[680px]` remaining (line 1114) wraps the participation input form at the bottom, not the debate stage content. ✓
- **px-8 py-10 on lg screens**: `px-6 py-8 lg:px-8 lg:py-10` on the stage content wrapper. ✓
- **Body text 16px / 1.9 line-height**: `TypewriterText` renders `<p className="text-[16px] leading-[1.9] text-white/85">`. ✓
- **Left border in speaker's color**: `style={{ borderLeft: \`3px solid ${agentColor(currentMessage.authorAgent.toUpperCase())}\` }}` on the `motion.article`. ✓

### Req 6 — Right panel
- **Section dividers with section labels**: Each section has `border-t border-white/10 pb-3 pt-5` wrapper and a `<p className="text-[10px] uppercase tracking-widest text-white/30">` label (Session, Open challenges, Key discoveries, Risks). ✓
- **No divide-y on the right panel**: The right panel `<aside>` and its inner `flex-1 overflow-y-auto` `div` have no `divide-y`. ✓  
  *(A `divide-y divide-white/[0.06]` at line 950 is in the center stage's supporting-evidence list, not in the right panel — out of scope for this requirement.)*
- **Evidence bar uses current speaker's color**: `style={{ background: currentAgent ? agentColor(currentAgent) : activeColor }}` on the evidence bar `motion.div`. ✓

### Req 7 — Round tabs
- **Labels are Opening / Challenge / Rebuttal / Final**: `ROUND_META` defines `{ title: "Opening" }`, `{ title: "Challenge" }`, `{ title: "Rebuttal" }`, `{ title: "Final" }`. ✓
- **Exchange count badge per round**: `{hasRound && roundCount > 0 && (<span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] tabular-nums">{roundCount}</span>)}`. ✓

### Req 8 — Technical
- **Only debate-view.tsx modified**: `git show --stat HEAD` confirms 1 file changed: `apps/web/src/components/oracle/debate-view.tsx`. ✓
- **All colors from agentColor() / agentColorAlpha()**: Every agent-attributed color in the file uses `agentColor(agentType)` or `agentColorAlpha(agentType, opacity)`. No hardcoded hex agent colors found. ✓
- **Existing logic preserved**: `useMutation` for chat interventions, `useSpring`/`useTransform` for scrubber, playback advance timer, `DebateArenaRing`, `TypewriterText`, filter-by-agent, all present and unmodified in behavior. ✓
- **TypeScript passes**: `npx tsc --noEmit` exits 0. ✓

---

## Verdict

**APPROVED** — All eight requirements are satisfied. No blockers identified.
