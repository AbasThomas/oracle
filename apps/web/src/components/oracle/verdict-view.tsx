"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { AGENT_META, AGENT_ORDER, type AgentExecution, type Verdict } from "@/lib/oracle";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import {
  ArrowRight,
  ChevronDown,
  MessageSquare,
  Minus,
  Plus,
} from "lucide-react";

// ─── Verdict classification ───────────────────────────────────────────────────

type VerdictClass =
  | "proceed"
  | "proceed-conditions"
  | "reconsider"
  | "do-not-proceed"
  | "insufficient";

const VERDICT_MAP: { re: RegExp; cls: VerdictClass; label: string }[] = [
  { re: /proceed with conditions|proceed, but|conditional/i,     cls: "proceed-conditions", label: "Conditional"         },
  { re: /do not proceed|don't proceed|inadvisable|reject/i,      cls: "do-not-proceed",     label: "Do not proceed"     },
  { re: /reconsider|significant changes|major revision|rethink/i,cls: "reconsider",         label: "Reconsider"         },
  { re: /insufficient evidence|not enough|inconclusive/i,        cls: "insufficient",       label: "Inconclusive"       },
  { re: /proceed|move forward|strong case|recommended/i,         cls: "proceed",            label: "Proceed"            },
];

function classify(summary: string, assessment: string) {
  const text = `${summary} ${assessment}`;
  return VERDICT_MAP.find((v) => v.re.test(text)) ?? VERDICT_MAP[0];
}

// Monochromatic: verdict type only changes border weight, not color
const VERDICT_BORDER: Record<VerdictClass, string> = {
  "proceed":            "rgba(255,255,255,0.35)",
  "proceed-conditions": "rgba(255,255,255,0.18)",
  "reconsider":         "rgba(255,255,255,0.12)",
  "do-not-proceed":     "rgba(255,255,255,0.08)",
  "insufficient":       "rgba(255,255,255,0.06)",
};

// ─── Agent stance heuristic ───────────────────────────────────────────────────

type Stance = "favorable" | "cautious" | "high-risk" | "mixed" | "conditional" | "presiding";

const AGENT_STANCE: Record<string, { stance: Stance; label: string }> = {
  STRATEGIST: { stance: "favorable",   label: "Favorable"    },
  SKEPTIC:    { stance: "cautious",    label: "Cautious"     },
  RED_TEAM:   { stance: "high-risk",   label: "High risk"    },
  RESEARCHER: { stance: "mixed",       label: "Mixed"        },
  ADVOCATE:   { stance: "favorable",   label: "Favorable"    },
  SIMULATOR:  { stance: "conditional", label: "Conditional"  },
  JUDGE:      { stance: "presiding",   label: "Presiding"    },
};

// ─── Section nav items ────────────────────────────────────────────────────────

const NAV_ITEMS = [
  { id: "verdict",    label: "Verdict"    },
  { id: "reasoning",  label: "Reasoning"  },
  { id: "agents",     label: "Agents"     },
  { id: "risks",      label: "Risks"      },
  { id: "conditions", label: "Conditions" },
  { id: "actions",    label: "Actions"    },
];

// ─── Small shared primitives ──────────────────────────────────────────────────

function Divider({ className = "" }: { className?: string }) {
  return <div className={`h-px w-full bg-white/[0.07] ${className}`} />;
}

function SectionHead({
  id,
  index,
  title,
  subtitle,
}: {
  id: string;
  index: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div id={id} className="mb-7 scroll-mt-16">
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-[10px] text-white/22">{index}</span>
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/45">{title}</h2>
        <span className="h-px flex-1 bg-white/[0.06]" />
      </div>
      {subtitle && (
        <p className="mt-2 text-[13px] text-white/35 pl-7">{subtitle}</p>
      )}
    </div>
  );
}

// ─── Expandable reasoning item ────────────────────────────────────────────────

function ReasoningItem({
  text,
  index,
  delay,
  markerColor,
}: {
  text: string;
  index: number;
  delay: number;
  markerColor: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay, ease: ORACLE_EASE }}
      className="flex gap-4 border-b border-white/[0.05] py-4 last:border-0"
    >
      <span
        className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ background: markerColor }}
      />
      <p className="text-[14.5px] leading-[1.78] text-white/80">{text}</p>
    </motion.div>
  );
}

// ─── Expandable group ─────────────────────────────────────────────────────────

function ReasoningGroup({
  title,
  items,
  markerColor,
  defaultOpen = false,
  delay = 0,
}: {
  title: string;
  items: string[] | null;
  markerColor: string;
  defaultOpen?: boolean;
  delay?: number;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (!items || items.length === 0) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: ORACLE_EASE }}
      className="rounded-xl border border-white/[0.07] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.02]"
      >
        <div className="flex items-center gap-3">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: markerColor }} />
          <span className="text-[13.5px] font-medium text-white/80">{title}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[10px] text-white/25">{items.length}</span>
          <ChevronDown
            className="h-4 w-4 text-white/30 transition-transform duration-200"
            style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
          />
        </div>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: "auto" }}
            exit={{ height: 0 }}
            transition={{ duration: 0.22, ease: ORACLE_EASE }}
            className="overflow-hidden"
          >
            <Divider />
            <div className="px-5">
              {items.map((item, i) => (
                <ReasoningItem
                  key={i}
                  text={item}
                  index={i}
                  delay={i * 0.04}
                  markerColor={markerColor}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Risk item ────────────────────────────────────────────────────────────────

function RiskItem({ risk, index, delay }: { risk: string; index: number; delay: number }) {
  const [open, setOpen] = useState(false);
  const rtColor = agentColor("RED_TEAM");

  // Heuristic: first sentence is the title, rest is detail
  const dot = risk.indexOf(". ");
  const title  = dot > 0 ? risk.slice(0, dot + 1) : risk;
  const detail = dot > 0 ? risk.slice(dot + 2) : null;

  return (
    <motion.div
      initial={{ opacity: 0, x: -4 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.28, delay, ease: ORACLE_EASE }}
      className="border-b border-white/[0.06] last:border-0"
    >
      <button
        type="button"
        onClick={() => detail && setOpen((v) => !v)}
        className={`flex w-full items-start gap-4 py-4 text-left ${detail ? "cursor-pointer" : "cursor-default"}`}
      >
        <div className="mt-1 flex shrink-0 items-center gap-3">
          <span
            className="font-mono text-[10px] text-white/25"
          >
            {String(index).padStart(2, "0")}
          </span>
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: agentColorAlpha("RED_TEAM", 0.65) }}
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[14.5px] leading-[1.7] text-white/85">{title}</p>
        </div>
        {detail && (
          <ChevronDown
            className="mt-1 h-4 w-4 shrink-0 text-white/25 transition-transform duration-200"
            style={{ transform: open ? "rotate(180deg)" : "rotate(0deg)" }}
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && detail && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: ORACLE_EASE }}
            className="overflow-hidden pb-4 pl-16"
          >
            <p className="text-[13.5px] leading-[1.75] text-white/55">{detail}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Assumption / condition item ──────────────────────────────────────────────

function ConditionItem({
  text,
  index,
  delay,
  onExplore,
}: {
  text: string;
  index: number;
  delay: number;
  onExplore?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay, ease: ORACLE_EASE }}
      className="group flex items-start gap-4 border-b border-white/[0.06] py-4 last:border-0"
    >
      <span className="mt-1 shrink-0 font-mono text-[10px] text-white/22">
        {String(index).padStart(2, "0")}
      </span>
      <p className="flex-1 text-[14px] leading-[1.75] text-white/70">{text}</p>
      {onExplore && (
        <button
          type="button"
          onClick={onExplore}
          title="Explore this assumption"
          className="mt-0.5 shrink-0 rounded-lg border border-white/[0.07] p-1.5 text-white/20 opacity-0 transition-all hover:border-white/18 hover:text-white/55 group-hover:opacity-100"
        >
          <MessageSquare className="h-3 w-3" />
        </button>
      )}
    </motion.div>
  );
}

// ─── Sticky section nav ───────────────────────────────────────────────────────

function SectionNav({ activeSection }: { activeSection: string }) {
  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="sticky top-0 z-20 flex items-center gap-0.5 overflow-x-auto border-b border-white/[0.06] bg-black/95 px-6 py-2 backdrop-blur-sm sm:px-10">
      {NAV_ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => scrollTo(item.id)}
          className={`shrink-0 rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
            activeSection === item.id
              ? "bg-white/[0.08] text-white/80"
              : "text-white/30 hover:text-white/60"
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function VerdictView({
  verdict,
  executions,
  onExploreFutures,
  onChallenge,
}: {
  verdict: Verdict;
  executions: AgentExecution[];
  onExploreFutures: () => void;
  onChallenge: () => void;
}) {
  const [activeSection, setActiveSection] = useState("verdict");
  const containerRef = useRef<HTMLDivElement>(null);

  // Track which section is in view for the nav highlight
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length > 0) {
          // Pick the entry with the highest intersection ratio
          const top = visible.reduce((a, b) =>
            a.intersectionRatio > b.intersectionRatio ? a : b,
          );
          setActiveSection(top.target.id);
        }
      },
      { threshold: 0.3, rootMargin: "-60px 0px -40% 0px" },
    );
    NAV_ITEMS.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const { cls, label: verdictLabel } = classify(verdict.summary, verdict.assessment);
  const verdictBorder = VERDICT_BORDER[cls];
  const completedExecs = executions.filter((e) => e.status === "COMPLETED");
  const specialistExecs = completedExecs.filter((e) => e.agentType !== "JUDGE");

  const totalFindings =
    (verdict.strengths?.length ?? 0) +
    (verdict.weaknesses?.length ?? 0) +
    (verdict.risks?.length ?? 0) +
    (verdict.opportunities?.length ?? 0);
  const criticalRisks = verdict.risks?.length ?? 0;

  const hasReasoning =
    (verdict.strengths?.length ?? 0) > 0 ||
    (verdict.weaknesses?.length ?? 0) > 0 ||
    (verdict.opportunities?.length ?? 0) > 0;

  return (
    <div ref={containerRef} className="flex h-full flex-col overflow-y-auto bg-black text-white">

      {/* Sticky section navigator */}
      <SectionNav activeSection={activeSection} />

      <div className="mx-auto w-full max-w-[1180px] px-6 pb-0 sm:px-10">

        {/* ══ HERO — full width ═══════════════════════════════════════════ */}
        <motion.section
          id="verdict"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: ORACLE_EASE }}
          className="border-b border-white/[0.07] pb-14 pt-12"
        >
          {/* Judge attribution */}
          <div className="mb-6 flex items-center gap-3">
            <AgentGlyph agentType="JUDGE" size={22} completed />
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-white/30">
              Judge · Final assessment
            </span>
          </div>

          {/* Verdict classification */}
          <div className="mb-5">
            <span
              className="inline-block rounded-full border px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-white/85"
              style={{ borderColor: verdictBorder }}
            >
              {verdictLabel}
            </span>
          </div>

          {/* Two-col: headline left, stats right */}
          <div className="flex flex-col gap-8 lg:flex-row lg:items-start lg:gap-14">
            <div className="min-w-0 flex-1">
              <h1 className="font-serif text-[clamp(2rem,4vw,3rem)] font-normal leading-[1.1] tracking-[-0.02em] text-white">
                {verdict.summary}
              </h1>
              <p className="mt-5 max-w-2xl text-[16px] leading-[1.82] text-white/55">
                {verdict.assessment}
              </p>

              {/* CTAs */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  onClick={onExploreFutures}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-[13px] font-medium text-black transition hover:opacity-90"
                >
                  Explore the Multiverse
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  onClick={onChallenge}
                  className="rounded-lg border border-white/10 px-5 py-2.5 text-[13px] text-white/55 transition hover:border-white/20 hover:text-white/85"
                >
                  Challenge verdict
                </button>
              </div>
            </div>

            {/* Stats cluster */}
            <div className="flex flex-row gap-8 lg:flex-col lg:gap-6 lg:pt-1">
              {totalFindings > 0 && (
                <StatBlock value={totalFindings} label="Findings reviewed" />
              )}
              {criticalRisks > 0 && (
                <StatBlock value={criticalRisks} label="Critical risks" />
              )}
              <StatBlock value={completedExecs.length} label="Agents contributed" />
            </div>
          </div>
        </motion.section>

        {/* ══ TWO-COLUMN REPORT BODY ══════════════════════════════════════ */}
        <div className="grid gap-x-14 pb-16 pt-12 lg:grid-cols-[1fr_320px]">

          {/* ── MAIN COLUMN ─────────────────────────────────────────────── */}
          <div className="min-w-0 space-y-14">

            {/* 01 Reasoning */}
            {hasReasoning && (
              <section>
                <SectionHead
                  id="reasoning"
                  index="01"
                  title="The reasoning"
                  subtitle="What the evidence supports, what it challenges, and what remains open."
                />
                <div className="space-y-3">
                  <ReasoningGroup
                    title="Supporting the decision"
                    items={verdict.strengths}
                    markerColor="rgba(255,255,255,0.55)"
                    defaultOpen
                    delay={0.08}
                  />
                  <ReasoningGroup
                    title="Working against it"
                    items={verdict.weaknesses}
                    markerColor="rgba(255,255,255,0.3)"
                    delay={0.12}
                  />
                  <ReasoningGroup
                    title="Opportunities identified"
                    items={verdict.opportunities}
                    markerColor="rgba(255,255,255,0.4)"
                    delay={0.16}
                  />
                </div>
              </section>
            )}

            {/* 03 Critical risks */}
            {verdict.risks && verdict.risks.length > 0 && (
              <section>
                <SectionHead
                  id="risks"
                  index="03"
                  title="Critical risks"
                  subtitle="What could cause this decision to fail."
                />
                <div>
                  {verdict.risks.map((risk, i) => (
                    <RiskItem key={i} risk={risk} index={i + 1} delay={0.04 + i * 0.05} />
                  ))}
                </div>
              </section>
            )}

            {/* 04 Conditions */}
            {verdict.unresolvedAssumptions && verdict.unresolvedAssumptions.length > 0 && (
              <section>
                <SectionHead
                  id="conditions"
                  index="04"
                  title="What would change this verdict"
                  subtitle="If any of these assumptions are resolved, the Judge's recommendation may shift."
                />
                <div>
                  {verdict.unresolvedAssumptions.map((item, i) => (
                    <ConditionItem
                      key={i}
                      text={item}
                      index={i + 1}
                      delay={0.04 + i * 0.04}
                      onExplore={onChallenge}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 05 Recommended actions */}
            {verdict.recommendations && verdict.recommendations.length > 0 && (
              <section>
                <SectionHead
                  id="actions"
                  index="05"
                  title="Recommended next steps"
                  subtitle="A practical route forward based on the evidence reviewed."
                />
                <div>
                  {verdict.recommendations.map((r, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: 0.04 + i * 0.04, ease: ORACLE_EASE }}
                      className="flex gap-5 border-b border-white/[0.06] py-4 last:border-0"
                    >
                      <span className="mt-0.5 shrink-0 font-mono text-[11px] text-white/22">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <p className="text-[14.5px] leading-[1.78] text-white/85">{r}</p>
                    </motion.div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* ── SECONDARY COLUMN ──────────────────────────────────────────
               Sticky on desktop while user scrolls the main column.
               On mobile, falls between Reasoning and Risks.               */}
          <div className="order-first lg:order-none">
            <div className="lg:sticky lg:top-14 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto">

              {/* 02 Agent positions */}
              <section id="agents" className="mb-10 scroll-mt-16">
                <div className="mb-5 flex items-baseline gap-3">
                  <span className="font-mono text-[10px] text-white/22">02</span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/45">Agent positions</span>
                </div>

                {/* Specialist list */}
                <div className="space-y-1">
                  {specialistExecs.map((exec, i) => {
                    const position = AGENT_STANCE[exec.agentType];
                    if (!position) return null;
                    const color = agentColor(exec.agentType);
                    return (
                      <motion.div
                        key={exec.id}
                        initial={{ opacity: 0, x: 6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.25, delay: 0.06 + i * 0.04, ease: ORACLE_EASE }}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-white/[0.03]"
                      >
                        <AgentGlyph agentType={exec.agentType} size={16} completed />
                        <span className="flex-1 text-[13px] text-white/70">
                          {AGENT_META[exec.agentType]?.label ?? exec.agentType}
                        </span>
                        <span
                          className="font-mono text-[10px] uppercase tracking-[0.1em]"
                          style={{ color: agentColorAlpha(exec.agentType, 0.65) }}
                        >
                          {position.label}
                        </span>
                      </motion.div>
                    );
                  })}
                </div>

                {/* Judge — separated */}
                {completedExecs.find((e) => e.agentType === "JUDGE") && (
                  <div className="mt-3 rounded-xl border border-white/[0.1] bg-[#0D0D0D] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <AgentGlyph agentType="JUDGE" size={16} completed />
                      <span className="flex-1 text-[13px] text-white">Judge</span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-white/50">
                        Presiding
                      </span>
                    </div>
                    <p className="mt-2 text-[12px] leading-relaxed text-white/40">
                      Synthesised all specialist inputs to reach this verdict.
                    </p>
                  </div>
                )}

                {/* Dissent callout */}
                {verdict.weaknesses && verdict.weaknesses.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, delay: 0.3 }}
                    className="mt-3 rounded-xl border border-white/[0.07] p-3.5"
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <AgentGlyph agentType="RED_TEAM" size={12} completed />
                      <span
                        className="font-mono text-[9.5px] uppercase tracking-[0.12em]"
                        style={{ color: agentColorAlpha("RED_TEAM", 0.65) }}
                      >
                        Dissenting view
                      </span>
                    </div>
                    <p className="text-[12.5px] leading-relaxed text-white/50">
                      {verdict.weaknesses[0]}
                    </p>
                  </motion.div>
                )}
              </section>

              {/* Contributing agents footer — compact */}
              <div className="border-t border-white/[0.06] pt-5">
                <p className="mb-3 font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/22">
                  Contributed by
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {executions.map((e) => (
                    <span
                      key={e.id}
                      className="inline-flex items-center gap-1 rounded-full border border-white/[0.07] px-2 py-0.5 font-mono text-[9.5px]"
                      style={{ color: agentColorAlpha(e.agentType, e.status === "COMPLETED" ? 0.6 : 0.25) }}
                    >
                      <AgentGlyph
                        agentType={e.agentType}
                        size={10}
                        completed={e.status === "COMPLETED"}
                        failed={e.status === "FAILED"}
                      />
                      {AGENT_META[e.agentType]?.label ?? e.agentType}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ══ MULTIVERSE TRANSITION — full width ══════════════════════════════ */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6, delay: 0.4, ease: ORACLE_EASE }}
        className="relative mt-4 overflow-hidden border-t border-white/[0.07] bg-[#060606]"
      >
        {/* Radial glow — Simulator color radiating from bottom center */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 55% 65% at 50% 110%, rgba(229,139,196,0.07) 0%, transparent 65%)",
          }}
        />

        <div className="relative z-10 mx-auto max-w-[1180px] px-6 py-16 sm:px-10 md:py-20">
          <div className="max-w-xl">
            {/* Handoff: Judge → Simulator */}
            <div className="mb-6 flex items-center gap-2.5">
              <AgentGlyph agentType="JUDGE" size={18} completed />
              <span className="font-mono text-[10px] text-white/20">→</span>
              <AgentGlyph agentType="SIMULATOR" size={18} completed />
              <span className="ml-1 font-mono text-[9.5px] uppercase tracking-[0.18em] text-white/25">
                Multiverse
              </span>
            </div>

            <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-white/25">
              The next question
            </p>
            <h2 className="mb-4 font-serif text-[clamp(1.8rem,3.5vw,2.6rem)] font-normal leading-[1.12] tracking-[-0.018em] text-white">
              What happens if you choose differently?
            </h2>
            <p className="mb-8 text-[15px] leading-[1.8] text-white/40">
              The verdict represents the strongest assessment of your decision based on current
              information. But assumptions can shift, constraints can change, and other paths
              create other outcomes. Explore them.
            </p>

            <button
              onClick={onExploreFutures}
              className="inline-flex items-center gap-2.5 rounded-xl bg-white px-6 py-3.5 text-[13px] font-medium text-black transition hover:opacity-90"
            >
              Explore alternative futures
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// ─── Stat block ───────────────────────────────────────────────────────────────

function StatBlock({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <span className="block font-mono text-[28px] font-light tabular-nums leading-none text-white">
        {value}
      </span>
      <span className="mt-1.5 block font-mono text-[9.5px] uppercase tracking-[0.14em] text-white/30">
        {label}
      </span>
    </div>
  );
}
