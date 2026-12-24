"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "motion/react";
import { api, ApiError } from "@/lib/api";


import {
  AGENT_META,
  STAGE_LABELS,
  TERMINAL,
  useAnalysisFeed,
  type Analysis,
  type DebateMessage,
  type Finding,
  type Verdict,
} from "@/lib/oracle";
import { AgentNetwork } from "@/components/oracle/agent-network";
import { InvestigateRail } from "@/components/oracle/investigate-rail";
import { AgentGlyph } from "@/components/oracle/agent-glyph";
import { FindingsView } from "@/components/oracle/findings-view";
import { DebateView } from "@/components/oracle/debate-view";
import { VerdictView } from "@/components/oracle/verdict-view";
import { FuturesView } from "@/components/oracle/futures-view";
import { ChatDock } from "@/components/oracle/chat-dock";
import { ORACLE_EASE } from "@/components/oracle/motion-primitives";
import { ArrowLeft, ArrowRight, Ban, Check, MessageSquare } from "lucide-react";

type Step = "investigate" | "debate" | "verdict" | "futures" | "findings";

const FLOW_STEPS: { key: Exclude<Step, "findings">; num: string; label: string }[] = [
  { key: "investigate", num: "01", label: "Investigate" },
  { key: "debate", num: "02", label: "Debate" },
  { key: "verdict", num: "03", label: "Verdict" },
  { key: "futures", num: "04", label: "Futures" },
];

export default function AnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [stepOverride, setStepOverride] = useState<Step | null>(null);
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  const invalidate = useCallback(
    (keys: string[]) => {
      for (const k of keys) void queryClient.invalidateQueries({ queryKey: [k, id] });
    },
    [queryClient, id]
  );

  const onEvent = useCallback(
    (event: { type: string }) => {
      switch (event.type) {
        case "agent.started":
        case "agent.completed":
        case "agent.failed":
        case "research.completed":
        case "finding.created":
          invalidate(["analysis", "findings"]);
          break;
        case "debate.started":
        case "debate.message":
        case "debate.completed":
          invalidate(["analysis", "debate"]);
          break;
        case "verdict.completed":
          invalidate(["analysis", "verdict"]);
          break;
        case "scenario.created":
        case "simulation.completed":
          invalidate(["analysis", "scenarios"]);
          break;
        default:
          invalidate(["analysis"]);
      }
    },
    [invalidate]
  );

  const { feed, connected } = useAnalysisFeed(id, true, onEvent);

  const { data: analysis, isLoading, error } = useQuery({
    queryKey: ["analysis", id],
    queryFn: () => api.get<Analysis>(`/analyses/${id}`),
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s && TERMINAL.includes(s) ? false : 4000;
    },
  });

  const { data: findings } = useQuery({
    queryKey: ["findings", id],
    queryFn: () => api.get<Finding[]>(`/analyses/${id}/findings`),
  });
  const { data: debate } = useQuery({
    queryKey: ["debate", id],
    queryFn: () => api.get<DebateMessage[]>(`/analyses/${id}/debate`),
  });
  const { data: verdict, error: verdictError } = useQuery({
    queryKey: ["verdict", id],
    queryFn: () => api.get<Verdict>(`/analyses/${id}/verdict`),
    retry: false,
  });
  const { data: scenarios } = useQuery({
    queryKey: ["scenarios", id],
    queryFn: () => api.get<unknown[]>(`/analyses/${id}/scenarios`),
  });

  const executions = useMemo(() => analysis?.agentExecutions ?? [], [analysis?.agentExecutions]);

  const findingsByAgent = useMemo(() => {
    const map: Record<string, number> = {};
    const execById = new Map(executions.map((e) => [e.id, e.agentType]));
    for (const f of findings ?? []) {
      const t = f.agentExecutionId ? execById.get(f.agentExecutionId) : null;
      if (t) map[t] = (map[t] ?? 0) + 1;
    }
    return map;
  }, [findings, executions]);

  const analysisActive = !!analysis && !TERMINAL.includes(analysis.status);
  const defaultStep: Step = analysis?.status === "COMPLETED" ? "verdict" : "investigate";
  const step = stepOverride ?? defaultStep;

  const cancel = async () => {
    await api.post(`/analyses/${id}/cancel`);
    void queryClient.invalidateQueries({ queryKey: ["analysis", id] });
  };

  if (isLoading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-black text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="ORACLE" className="h-24 w-24 rounded-3xl object-contain" />
        <span className="text-xs tracking-[0.18em] text-white/50 uppercase">
          Loading investigation
        </span>
      </div>
    );
  }

  if (error || !analysis) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-5 bg-black text-white">
        <p className="text-sm text-white/60">Investigation not found.</p>
        <Link
          href="/"
          className="rounded-full bg-white px-5 py-2 text-xs font-medium text-black transition hover:opacity-90"
        >
          Start a new decision
        </Link>
      </div>
    );
  }

  const verdictMissing = verdictError instanceof ApiError && verdictError.status === 404;
  const stageLabel =
    STAGE_LABELS[analysis.currentStage ?? ""] ?? analysis.currentStage ?? analysis.status;

  const stepReady = {
    investigate: true,
    debate: (debate?.length ?? 0) > 0 || !analysisActive,
    verdict: !!verdict || !analysisActive,
    futures: (scenarios?.length ?? 0) > 0 || !analysisActive,
  };

  const nextAction = (() => {
    if (verdict) return { label: "Read verdict", target: "verdict" as Step };
    if ((debate?.length ?? 0) > 0) return { label: "View debate", target: "debate" as Step };
    if ((findings?.length ?? 0) > 0) return { label: "Review all findings", target: "findings" as Step };
    return null;
  })();

  const latestEvent = feed.length > 0 ? feed[feed.length - 1] : null;

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-black text-white">
      {/* Clean, uncluttered top bar */}
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between bg-black px-5 sm:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-[13px] text-white/55 transition-colors hover:text-white"
            title="New decision"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">New</span>
          </Link>
          <span className="h-3.5 w-px bg-white/15" />
          <h1 className="max-w-[34vw] truncate text-[14px] font-medium text-white sm:max-w-xs lg:max-w-sm">
            {analysis.decision.title}
          </h1>
        </div>

        {/* Clear 4-step user journey */}
        <nav
          aria-label="Investigation journey"
          className="hidden items-center gap-1 rounded-full bg-[#101010] p-1 md:flex"
        >
          {FLOW_STEPS.map((s) => {
            const active = step === s.key || (step === "findings" && s.key === "investigate");
            const done =
              (s.key === "investigate" && ((findings?.length ?? 0) > 0 || !analysisActive)) ||
              (s.key === "debate" && (debate?.length ?? 0) > 0) ||
              (s.key === "verdict" && !!verdict) ||
              (s.key === "futures" && (scenarios?.length ?? 0) > 0);

            return (
              <button
                key={s.key}
                onClick={() => setStepOverride(s.key)}
                className={`relative flex items-center gap-2 rounded-full px-4 py-1.5 text-[12px] font-medium transition-colors ${
                  active ? "text-black" : "text-white/55 hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="oracle-step-pill"
                    transition={{ duration: 0.24, ease: ORACLE_EASE }}
                    className="absolute inset-0 rounded-full bg-white"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <span className="font-mono text-[10px] opacity-60">{s.num}</span>
                  <span>{s.label}</span>
                  {done && !active && <Check className="h-3 w-3 text-white/60" />}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {analysisActive && (
            <button
              onClick={cancel}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#141414] px-3.5 py-1.5 text-[12px] text-white/75 transition hover:bg-[#1E1E1E] hover:text-white"
            >
              <Ban className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Stop</span>
            </button>
          )}
          <button
            onClick={() => setChatOpen(true)}
            className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-[12px] font-medium text-black transition hover:opacity-90"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Ask ORACLE</span>
          </button>
        </div>
      </header>

      {/* Mobile step bar */}
      <div className="flex items-center justify-center gap-1 border-b border-white/[0.06] bg-black px-4 py-2 md:hidden">
        {FLOW_STEPS.map((s) => {
          const active = step === s.key || (step === "findings" && s.key === "investigate");
          return (
            <button
              key={s.key}
              onClick={() => setStepOverride(s.key)}
              className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                active ? "bg-white text-black" : "text-white/55"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {/* Subtle 2px progress bar with live leading pulse when active */}
      <div className="relative h-[2px] w-full overflow-hidden bg-white/[0.06]">
        <motion.div
          className="relative h-full bg-white"
          animate={{ width: `${analysis.progress}%` }}
          transition={{ duration: 0.7, ease: ORACLE_EASE }}
        >
          {analysisActive && (
            <span className="absolute right-0 top-1/2 h-2 w-8 -translate-y-1/2 rounded-full bg-white/80 blur-[3px]" />
          )}
        </motion.div>
      </div>

      {/* Main workspace */}
      <div className="relative min-h-0 flex-1">
        <AnimatePresence mode="wait">
          {step === "investigate" && (
            <motion.div
              key="step-investigate"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="grid h-full lg:grid-cols-[1fr_380px]"
            >
              {/* Left: Live Agent Network Canvas */}
              <div className="relative h-full min-h-[380px] bg-black">
                <AgentNetwork
                  executions={executions}
                  analysisActive={analysisActive}
                  findingsByAgent={findingsByAgent}
                  debateMessages={debate ?? []}
                  debateActive={
                    analysis.currentStage === "debate" || analysis.currentStage === "DEBATING"
                  }
                  verdictStage={analysis.currentStage === "verdict"}
                  selectedAgent={selectedAgent}
                  onSelectAgent={setSelectedAgent}
                  stageLabel={stageLabel}
                  progress={analysis.progress}
                  connected={connected}
                  latestEvent={latestEvent}
                />
              </div>

              {/* Right: Live Investigation Rail */}
              <InvestigateRail
                analysis={analysis}
                analysisActive={analysisActive}
                stageLabel={stageLabel}
                connected={connected}
                executions={executions}
                findings={findings ?? []}
                findingsByAgent={findingsByAgent}
                feed={feed}
                selectedAgent={selectedAgent}
                onSelectAgent={setSelectedAgent}
                nextAction={
                  nextAction
                    ? { label: nextAction.label, onClick: () => setStepOverride(nextAction.target) }
                    : null
                }
                onBrowseFindings={() => setStepOverride("findings")}
              />
            </motion.div>
          )}

          {step === "findings" && (
            <motion.div
              key="step-findings"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="h-full overflow-y-auto bg-black"
            >
              <div className="mx-auto max-w-5xl px-6 py-10">
                <button
                  onClick={() => setStepOverride("investigate")}
                  className="mb-6 inline-flex items-center gap-1.5 text-[12px] text-white/55 transition hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to investigation
                </button>
                <h2 className="mb-2 font-serif text-4xl text-white">All findings</h2>
                <p className="mb-8 max-w-xl text-sm text-white/55">
                  Claims, assumptions, and linked evidence published by the specialist network.
                </p>
                <FindingsView
                  findings={findings ?? []}
                  executions={executions}
                  debateMessages={debate ?? []}
                />
              </div>
            </motion.div>
          )}

          {step === "debate" && (
            <motion.div
              key="step-debate"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="h-full overflow-hidden bg-black"
            >
              <DebateView
                analysisId={id}
                decisionTitle={analysis.decision.title}
                messages={debate ?? []}
                findings={findings ?? []}
                executions={executions}
                analysisActive={analysisActive}
                debateActive={
                  analysis.currentStage === "debate" || analysis.currentStage === "DEBATING"
                }
                verdictReady={stepReady.verdict}
                onRevealVerdict={() => setStepOverride("verdict")}
              />
            </motion.div>
          )}

          {step === "verdict" && (
            <motion.div
              key="step-verdict"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="h-full overflow-y-auto bg-black px-6"
            >
              {verdict ? (
                <VerdictView
                  verdict={verdict}
                  executions={executions}
                  onExploreFutures={() => setStepOverride("futures")}
                  onChallenge={() => setChatOpen(true)}
                />
              ) : verdictMissing ? (
                <div className="mx-auto flex max-w-md flex-col items-center pt-32 text-center">
                  <AgentGlyph agentType="JUDGE" size={56} active={analysisActive} />
                  <p className="mt-5 text-sm text-white/60">
                    {analysisActive
                      ? "The Judge is evaluating findings and debate. Your verdict will appear here shortly."
                      : "No verdict was produced for this analysis."}
                  </p>
                </div>
              ) : (
                <div className="pt-32 text-center text-xs uppercase tracking-[0.16em] text-white/45">
                  Loading verdict…
                </div>
              )}
            </motion.div>
          )}

          {step === "futures" && (
            <motion.div
              key="step-futures"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="h-full overflow-y-auto bg-black"
            >
              <div className="mx-auto flex h-full max-w-[1440px] flex-col px-6 py-8">
                <FuturesView
                  analysisId={id}
                  decisionTitle={analysis.decision.title}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <ChatDock
        analysisId={id}
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        context={{ view: step, agentType: selectedAgent ?? undefined }}
        placeholder={
          selectedAgent
            ? `Ask about ${AGENT_META[selectedAgent]?.label ?? selectedAgent}'s findings…`
            : step === "futures"
              ? "Ask about a scenario or propose a new branch…"
              : step === "verdict"
                ? "Ask what would change this verdict…"
                : "Ask ORACLE about the investigation…"
        }
      />
    </div>
  );
}
