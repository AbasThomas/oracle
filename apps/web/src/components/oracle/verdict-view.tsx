"use client";

import { motion } from "motion/react";
import { AGENT_META, type AgentExecution, type Verdict } from "@/lib/oracle";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import { ArrowRight } from "lucide-react";

function EditorialList({
  index,
  title,
  items,
  delay = 0,
  emphasized = false,
}: {
  index: string;
  title: string;
  items: string[] | null;
  delay?: number;
  emphasized?: boolean;
}) {
  if (!items || items.length === 0) return null;
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, delay, ease: ORACLE_EASE }}
      className={`border-t pt-5 ${
        emphasized ? "border-white/50" : "border-border"
      }`}
    >
      <div className="mb-4 flex items-baseline gap-2.5">
        <span className="font-mono text-[10px] text-muted">{index}</span>
        <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-white">
          {title}
        </h3>
      </div>
      <ul className="space-y-3">
        {items.map((item, i) => (
          <li
            key={i}
            className="flex gap-3 text-[14px] leading-[1.65] text-foreground/85"
          >
            <span className="mt-[10px] h-px w-3 shrink-0 bg-border-strong" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </motion.section>
  );
}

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
  const completed = executions.filter((e) => e.status === "COMPLETED");
  const confidencePct = Math.round(verdict.confidence * 100);

  return (
    <motion.div
      className="mx-auto max-w-4xl py-8 md:py-12"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.45, ease: ORACLE_EASE }}
    >
      {/* Editorial masthead */}
      <motion.header
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: ORACLE_EASE }}
        className="border-b border-border pb-12 text-center"
      >
        <div className="mx-auto mb-6 flex justify-center">
          <AgentGlyph agentType="JUDGE" size={72} completed />
        </div>

        <div className="oracle-meta mb-5 flex items-center justify-center gap-3 text-secondary">
          <span className="h-px w-8 bg-border-strong" />
          JUDGE / FINAL ASSESSMENT
          <span className="h-px w-8 bg-border-strong" />
        </div>

        <h1 className="mx-auto max-w-3xl font-serif text-[clamp(2rem,4.5vw,3.4rem)] font-normal leading-[1.08] tracking-[-0.02em] text-white">
          {verdict.summary}
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-[15px] leading-[1.75] text-secondary">
          {verdict.assessment}
        </p>

        {/* Confidence meter — explicitly framed as model judgment */}
        <div className="mx-auto mt-8 flex max-w-md flex-col items-center gap-2.5">
          <div className="flex w-full items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em]">
            <span className="text-muted">Confidence (qualitative synthesis)</span>
            <span className="text-white">{confidencePct}%</span>
          </div>
          <div className="h-px w-full bg-border">
            <motion.div
              className="h-full bg-white"
              initial={{ width: 0 }}
              animate={{ width: `${confidencePct}%` }}
              transition={{ duration: 0.9, delay: 0.25, ease: ORACLE_EASE }}
            />
          </div>
          <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
            Synthesized from {completed.length} specialist investigations — not a scientific probability
          </p>
        </div>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onExploreFutures}
            className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-[13px] font-medium text-black transition hover:opacity-90"
          >
            Explore the Multiverse
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            onClick={onChallenge}
            className="rounded-full bg-[#141414] px-6 py-3 text-[13px] text-white/80 transition hover:bg-[#1E1E1E] hover:text-white"
          >
            Challenge verdict
          </button>
        </div>
      </motion.header>

      {/* Structured editorial breakdown */}
      <div className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
        <EditorialList
          index="01"
          title="Strongest supporting arguments"
          items={verdict.strengths}
          delay={0.12}
          emphasized
        />
        <EditorialList
          index="02"
          title="Strongest opposing arguments"
          items={verdict.weaknesses}
          delay={0.18}
        />
        <EditorialList
          index="03"
          title="Opportunities"
          items={verdict.opportunities}
          delay={0.22}
        />
        <EditorialList
          index="04"
          title="Critical risks"
          items={verdict.risks}
          delay={0.26}
        />
      </div>

      {/* Unresolved assumptions */}
      {verdict.unresolvedAssumptions && verdict.unresolvedAssumptions.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.3, ease: ORACLE_EASE }}
          className="mt-12 border border-dashed border-border-strong bg-background-2 p-6"
        >
          <div className="mb-4 flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] text-muted">05</span>
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-white">
              Unresolved assumptions &amp; what could change this verdict
            </h3>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {verdict.unresolvedAssumptions.map((item, i) => (
              <li key={i} className="flex gap-2.5 text-[13px] leading-relaxed text-secondary">
                <span className="mt-[9px] h-1 w-1 shrink-0 rotate-45 border border-secondary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </motion.section>
      )}

      {/* Recommended next steps */}
      {verdict.recommendations && verdict.recommendations.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.34, ease: ORACLE_EASE }}
          className="mt-12 border-t border-white/50 pt-6"
        >
          <div className="mb-5 flex items-baseline gap-2.5">
            <span className="font-mono text-[10px] text-muted">06</span>
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-white">
              Recommended next steps
            </h3>
          </div>
          <ol className="divide-y divide-border/60">
            {verdict.recommendations.map((r, i) => (
              <li key={i} className="flex items-baseline gap-5 py-3.5 text-[14px] leading-relaxed">
                <span className="shrink-0 font-mono text-[11px] text-muted">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-foreground/90">{r}</span>
              </li>
            ))}
          </ol>
        </motion.section>
      )}

      {/* Contributing agents footer */}
      <motion.footer
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4, delay: 0.4 }}
        className="mt-12 flex flex-wrap items-center gap-2 border-t border-border pt-6"
      >
        <span className="oracle-meta mr-2">Contributors</span>
        {executions.map((e) => (
          <span
            key={e.id}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-border bg-background-2 px-2 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-secondary"
          >
            <AgentGlyph
              agentType={e.agentType}
              size={12}
              completed={e.status === "COMPLETED"}
              failed={e.status === "FAILED"}
            />
            {AGENT_META[e.agentType]?.label ?? e.agentType}
            <span className="text-muted">· {e.status.toLowerCase()}</span>
          </span>
        ))}
      </motion.footer>
    </motion.div>
  );
}
