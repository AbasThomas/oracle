"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, Check } from "lucide-react";
import { ANALYSIS_LIST_KEY } from "@/lib/analysis-list";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  INVESTIGATORS,
  buildActivity,
  buildDebateScript,
  buildInvestigationScript,
  composeInvestigationSummary,
  debateUtterances,
  investigationFinished,
} from "@/lib/narration";
import {
  AGENT_META,
  TERMINAL,
  displayDecisionTitle,
  useAnalysisEvents,
  type Analysis,
  type ChatProposal,
  type DebateMessage,
  type Evidence,
  type Finding,
  type LoggedEvent,
  type Scenario,
  type Verdict,
} from "@/lib/oracle";
import { signInFrom } from "@/lib/pending-decision";
import { buildVerdictReport, verdictUtterances } from "@/lib/verdict";
import { useVoiceSession } from "@/lib/voice-session";
import { AgentNetwork, type Courier } from "@/components/oracle/agent-network";
import { AgentOrb } from "@/components/oracle/agent-orb";
import { ChatDock } from "@/components/oracle/chat-dock";
import { DebateView } from "@/components/oracle/debate-view";
import { FindingsView } from "@/components/oracle/findings-view";
import { FuturesView, type FutureContext, type FutureDraft } from "@/components/oracle/futures-view";
import { InvestigateRail, type Inspecting } from "@/components/oracle/investigate-rail";
import { Confirm } from "@/components/oracle/modal";
import { ORACLE_EASE } from "@/components/oracle/motion-primitives";
import { VerdictView } from "@/components/oracle/verdict-view";
import { VoiceBar } from "@/components/oracle/voice-bar";
import styles from "@/components/oracle/analysis.module.css";

type Step = "investigate" | "debate" | "verdict" | "futures" | "findings";

const FLOW_STEPS: { key: Exclude<Step, "findings">; label: string }[] = [
  { key: "investigate", label: "Investigate" },
  { key: "debate", label: "Debate" },
  { key: "verdict", label: "Verdict" },
  { key: "futures", label: "Futures" },
];

const STEPS: string[] = ["investigate", "findings", "debate", "verdict", "futures"] satisfies Step[];

/** Every stage has its own address, so refresh and the back button keep your place. */
function goTo(step: Step, how: "push" | "replace" = "push") {
  const url = new URL(window.location.href);
  url.searchParams.set("view", step);
  if (step !== "futures") url.searchParams.delete("future");
  if (url.href === window.location.href) return;
  if (how === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

/** By now the server would treat an unfinished analysis as abandoned (one agent's time limit and a minute). */
const QUIET_MS = 4.5 * 60_000;

/** Everything saved about an analysis, by the name its query goes under. */
const RESULTS = ["analysis", "findings", "debate", "verdict", "scenarios", "evidence"];

/** Which saved results an event makes out of date. */
function staleAfter(event: LoggedEvent): string[] {
  if (/^(agent|finding|research)\./.test(event.type)) return ["analysis", "findings"];
  if (event.type.startsWith("debate.")) return ["analysis", "debate"];
  if (event.type === "verdict.completed") return ["analysis", "verdict", "debate"];
  if (/^(scenario|simulation)\./.test(event.type)) return ["analysis", "scenarios"];
  return ["analysis"];
}

export default function AnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { user, loading: signingIn } = useAuth();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params.get("view");
  const [run, setRun] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [inspecting, setInspecting] = useState<Inspecting | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ChatProposal | null>(null);
  const [futureContext, setFutureContext] = useState<FutureContext>({});
  const [futureDraft, setFutureDraft] = useState<FutureDraft | null>(null);
  const [courier, setCourier] = useState<Courier | null>(null);

  // The orb depends on the browser's motion setting, so it can't be pre-rendered.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const voice = useVoiceSession();
  const { sync, setStage } = voice;

  const onEvent = useCallback(
    (event: LoggedEvent) => {
      for (const key of staleAfter(event)) void queryClient.invalidateQueries({ queryKey: [key, id] });
      const agent = typeof event.data?.agent === "string" ? event.data.agent.toUpperCase() : null;
      if (!agent) return;
      if (event.type === "agent.started") {
        setCourier({ key: `${event.id}-out`, agent, toAgent: true });
      } else if (event.type === "finding.created" || event.type === "agent.completed") {
        setCourier({ key: `${event.id}-in`, agent, toAgent: false });
      }
    },
    [id, queryClient]
  );

  const reload = useCallback(() => {
    for (const key of RESULTS) void queryClient.invalidateQueries({ queryKey: [key, id] });
    void queryClient.invalidateQueries({ queryKey: ANALYSIS_LIST_KEY });
  }, [id, queryClient]);

  const { events, connected } = useAnalysisEvents(id, onEvent, reload, run);

  const { data: analysis, isPending, error, refetch } = useQuery({
    queryKey: ["analysis", id],
    queryFn: () => api.get<Analysis>(`/analyses/${id}`),
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return !s || TERMINAL.includes(s) ? false : 4000;
    },
  });

  // Live events normally trigger these. If the connection drops, poll instead.
  const analysisActive = !!analysis && !TERMINAL.includes(analysis.status);
  const fallbackPoll = analysisActive && !connected ? 5000 : (false as const);

  const { data: findings } = useQuery({
    queryKey: ["findings", id],
    queryFn: () => api.get<Finding[]>(`/analyses/${id}/findings`),
    refetchInterval: fallbackPoll,
  });
  const { data: debate } = useQuery({
    queryKey: ["debate", id],
    queryFn: () => api.get<DebateMessage[]>(`/analyses/${id}/debate`),
    refetchInterval: fallbackPoll,
  });
  const { data: verdict, error: verdictError } = useQuery({
    queryKey: ["verdict", id],
    queryFn: () => api.get<Verdict>(`/analyses/${id}/verdict`),
    retry: false,
  });
  const { data: scenarios } = useQuery({
    queryKey: ["scenarios", id],
    queryFn: () => api.get<Scenario[]>(`/analyses/${id}/scenarios`),
  });

  const { data: evidence } = useQuery({
    queryKey: ["evidence", id],
    queryFn: () => api.get<Evidence[]>(`/analyses/${id}/evidence`),
    enabled: !!verdict,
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

  // Where to land is decided once, when the page opens. An analysis finishing in
  // the background must not pull anyone out of the investigation or the debate.
  const landing = useRef<Step | null>(null);
  if (analysis && !landing.current) {
    landing.current = analysis.status !== "COMPLETED" ? "investigate" : params.has("future") ? "futures" : "verdict";
  }
  const step: Step = view && STEPS.includes(view) ? (view as Step) : (landing.current ?? "investigate");
  const landed = !!analysis;
  useEffect(() => {
    if (landed && landing.current && !new URL(window.location.href).searchParams.has("view")) goTo(landing.current, "replace");
  }, [landed]);

  const title = analysis ? displayDecisionTitle(analysis.decision.title) : null;
  // Next streams its default title in after ours, on a refresh into the body, and
  // rewrites it while hydrating. So hold on to the element itself.
  useEffect(() => {
    if (!title) return;
    const name = () => {
      if (!document.title.startsWith(title)) document.title = `${title} | ORACLE`;
    };
    name();
    const element = document.querySelector("title");
    if (!element) return;
    const observer = new MutationObserver(name);
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  });

  // Stage completion & access control (backed by persisted backend state)
  const hasDebate = (debate?.length ?? 0) > 0;
  const investigationDone =
    investigationFinished(executions) || hasDebate || !!verdict || analysis?.status === "COMPLETED";

  const debateDone =
    (debate?.length ?? 0) > 0 &&
    (!analysisActive ||
      !!verdict ||
      analysis?.currentStage === "verdict" ||
      analysis?.currentStage === "scenarios" ||
      analysis?.currentStage === "simulation" ||
      analysis?.currentStage === "complete");

  const verdictDone = !!verdict;

  const stepUnlocked: Record<Exclude<Step, "findings">, boolean> = {
    investigate: true,
    debate: investigationDone || (debate?.length ?? 0) > 0,
    verdict: debateDone || !!verdict,
    futures: verdictDone || (scenarios?.length ?? 0) > 0,
  };

  // ── What there is to say ─────────────────────────────────────────────────

  const activity = useMemo(
    () => buildActivity(events, executions, findings ?? []),
    [events, executions, findings]
  );
  const findingTotal = findings?.length ?? 0;
  const summary = useMemo(
    () => (investigationDone && executions.length > 0 ? composeInvestigationSummary(findings ?? [], executions) : null),
    [investigationDone, findings, executions]
  );
  const investigationScript = useMemo(
    () => buildInvestigationScript(activity, findings ?? [], summary),
    [activity, findings, summary]
  );

  const debateLive = analysisActive && !debateDone;
  const debateScript = useMemo(
    () => buildDebateScript(debate ?? [], findings ?? [], { live: debateLive, complete: debateDone }),
    [debate, findings, debateLive, debateDone]
  );
  const debateLines = useMemo(() => debateUtterances(debateScript.lines), [debateScript]);

  const verdictReport = useMemo(
    () => (verdict ? buildVerdictReport(verdict, executions, findings ?? [], debate ?? [], evidence ?? []) : null),
    [verdict, executions, findings, debate, evidence]
  );
  // The report quotes the investigation and debate, so it waits for all of them.
  const verdictReady = !!verdictReport && !!findings && !!debate && !!evidence;
  const verdictLines = useMemo(
    () => (verdictReport && verdictReady ? verdictUtterances(verdictReport) : []),
    [verdictReport, verdictReady]
  );

  // Each stage has its own script. Changing stage stops the previous one.
  useEffect(() => {
    if (!analysis) return;
    if (step === "investigate" || step === "findings") {
      setStage("INVESTIGATION");
      sync(investigationScript, "INVESTIGATION");
    } else if (step === "debate") {
      setStage("DEBATE");
      sync(debateLines, "DEBATE");
    } else if (step === "verdict") {
      setStage("VERDICT");
      sync(verdictLines, "VERDICT");
    } else {
      setStage("PREDICTIONS");
    }
  }, [analysis, step, investigationScript, debateLines, verdictLines, setStage, sync]);

  const goToStep = useCallback((target: Step) => {
    setFutureDraft(null);
    goTo(target);
  }, []);

  const stop = useMutation({
    mutationFn: () => api.post(`/analyses/${id}/cancel`),
    onSuccess: () => {
      setStopping(false);
      reload();
    },
    onError: (e) => {
      // It finished while the question was on screen.
      if (!(e instanceof ApiError && e.status === 409)) return;
      setStopping(false);
      reload();
    },
  });
  const resume = useMutation({
    mutationFn: () => api.post(`/analyses/${id}/resume`),
    onSuccess: () => {
      setRun((n) => n + 1);
      reload();
    },
  });

  // Nothing heard for a long while: the server may have been restarted part-way.
  const [quiet, setQuiet] = useState(false);
  const lastEvent = events[events.length - 1]?.timestamp ?? analysis?.startedAt;
  useEffect(() => {
    setQuiet(false);
    if (!analysisActive || !lastEvent) return;
    const timer = setTimeout(() => setQuiet(true), Math.max(0, new Date(lastEvent).getTime() + QUIET_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [analysisActive, lastEvent]);

  if (!analysis) {
    const status = error instanceof ApiError ? error.status : null;
    const signedOut = !signingIn && !user;
    const waiting = !signedOut && (isPending || signingIn || status === 0);
    return (
      <div className={`${styles.shell} flex h-svh flex-col bg-background`}>
        <header className="flex h-[72px] shrink-0 items-center px-5 lg:px-11">
          <Link href="/app" className="wordmark">
            ORACLE
          </Link>
        </header>
        <main className="flex flex-1 flex-col items-center justify-center px-5 pb-20 text-center">
          <div className="h-[120px]">
            {mounted && <AgentOrb agentType="ORACLE" state={waiting ? "thinking" : "idle"} size={120} />}
          </div>
          {waiting ? (
            <p role="status" className="mt-6 text-base text-secondary">
              Opening the investigation
            </p>
          ) : (
            <>
              <h1 className={`${styles.title} mt-8 text-3xl`}>
                {signedOut ? "Sign in to open this investigation" : status === 404 ? "There's no investigation here" : "This investigation couldn't be opened"}
              </h1>
              <p className="mt-3 max-w-md text-base text-secondary">
                {signedOut
                  ? "You come straight back here afterwards."
                  : status === 404
                    ? "It may have been deleted, or it belongs to another account."
                    : "It's saved. This is only a problem loading it."}
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                {signedOut ? (
                  <Link href={signInFrom(`${pathname}${view && STEPS.includes(view) ? `?view=${view}` : ""}`)} className="btn btn-primary">
                    Sign in
                  </Link>
                ) : (
                  <>
                    {status !== 404 && (
                      <button type="button" onClick={() => void refetch()} className="btn btn-primary">
                        Try again
                      </button>
                    )}
                    <Link href="/app/history" className={`btn ${status === 404 ? "btn-primary" : "btn-secondary"}`}>
                      See your history
                    </Link>
                  </>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    );
  }

  const verdictMissing = verdictError instanceof ApiError && verdictError.status === 404;

  const doneCount = INVESTIGATORS.filter((a) =>
    executions.some((e) => e.agentType === a && ["COMPLETED", "FAILED", "SKIPPED"].includes(e.status))
  ).length;
  const working = executions.find((e) => e.status === "RUNNING" && (INVESTIGATORS as readonly string[]).includes(e.agentType));
  const stopped =
    !investigationDone && !analysisActive
      ? analysis.status === "CANCELLED"
        ? "It ended before every specialist had finished. What they found so far is below."
        : "Something went wrong before every specialist had finished. What they found so far is below."
      : null;
  const heading = investigationDone
    ? "Ready for debate"
    : stopped
      ? "Stopped"
      : working
        ? `${AGENT_META[working.agentType].label} is working`
        : "Briefing the specialists";
  const detail = `${doneCount} of ${INVESTIGATORS.length} specialists finished`;

  const halted = analysis.status === "CANCELLED" || analysis.status === "FAILED";
  const interrupted = halted
    ? analysis.status === "CANCELLED"
      ? { text: "You stopped this investigation.", action: "Carry on" }
      : { text: "This investigation couldn't finish.", action: "Try again" }
    : verdictMissing && !analysisActive
      ? { text: "The Judge couldn't finish.", action: "Ask the Judge again" }
      : quiet
        ? { text: "Nothing has happened for a while.", action: "Pick it up again" }
        : null;

  const speaking = voice.state.isPlaying ? voice.state.currentAgentType : null;

  return (
    <div className={`${styles.shell} relative flex h-svh flex-col overflow-hidden bg-background text-white`}>
      <header className="relative z-20 flex h-[72px] shrink-0 items-center justify-between gap-4 px-5 lg:px-11">
        <div className="flex min-w-0 flex-1 items-center gap-6">
          <Link href="/app" className="wordmark">
            ORACLE
          </Link>
          <h1 title={title ?? undefined} className="sr-only min-w-0 text-[15px] text-secondary lg:not-sr-only lg:!truncate">
            {title}
          </h1>
        </div>

        <StepNav
          className="hidden md:flex"
          step={step}
          unlocked={stepUnlocked}
          done={{
            investigate: investigationDone,
            debate: debateDone,
            verdict: verdictDone,
            futures: (scenarios?.length ?? 0) > 0,
          }}
          onGo={goToStep}
        />

        <div className="flex flex-1 items-center justify-end gap-2">
          {analysisActive && (
            <button
              type="button"
              onClick={() => {
                stop.reset();
                setStopping(true);
              }}
              className="min-h-[44px] rounded-full px-3 text-[15px] text-secondary transition-colors hover:text-foreground"
            >
              Stop
            </button>
          )}
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="btn btn-secondary btn-sm shrink-0"
          >
            Ask ORACLE
          </button>
        </div>
      </header>
      <StepNav
        className="flex justify-between px-3 md:hidden"
        step={step}
        unlocked={stepUnlocked}
        onGo={goToStep}
      />

      {interrupted && (
        <div role="status" className="flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-border bg-surface px-5 py-2 text-base lg:px-11">
          <span>{resume.isError ? "That didn't work. Check your connection and try once more." : interrupted.text}</span>
          <button type="button" onClick={() => resume.mutate()} disabled={resume.isPending} className="link min-h-[44px] font-medium disabled:opacity-60">
            {resume.isPending ? "Picking it up" : interrupted.action}
          </button>
        </div>
      )}

      {/* Main workspace */}
      <div className="relative min-h-0 flex-1 border-t border-border">
        <AnimatePresence mode="wait">
          {step === "investigate" && (
            <motion.div
              key="step-investigate"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="h-full overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:overflow-hidden"
            >
              <AgentNetwork
                executions={executions}
                activity={activity}
                findingsByAgent={findingsByAgent}
                speaking={speaking}
                spokenText={voice.state.currentUtterance?.rawText ?? null}
                selected={inspecting?.agent ?? null}
                onSelect={(agent) => setInspecting((now) => (now?.agent === agent ? null : { agent }))}
                courier={courier}
                heading={heading}
                detail={detail}
              />
              <InvestigateRail
                activity={activity}
                findings={findings ?? []}
                executions={executions}
                inspecting={inspecting}
                onInspect={setInspecting}
                onAllFindings={() => goToStep("findings")}
                speaking={speaking}
                summary={summary}
                stopped={stopped}
                onProceed={investigationDone && findingTotal > 0 ? () => goToStep("debate") : null}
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
              className="h-full overflow-y-auto"
            >
              <div className="mx-auto max-w-4xl px-5 py-12">
                <button
                  type="button"
                  onClick={() => goToStep("investigate")}
                  className="mb-6 inline-flex min-h-[44px] items-center gap-2 text-base text-secondary transition-colors hover:text-foreground"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to investigation
                </button>
                <h2 className="mb-8 text-[clamp(32px,4vw,48px)] font-light leading-tight tracking-[-0.03em]">All findings</h2>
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
              className="h-full overflow-hidden"
            >
              {!stepUnlocked.debate ? (
                <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center px-6 text-center">
                  <AgentOrb agentType="ORACLE" state={analysisActive ? "thinking" : "idle"} size={120} />
                  <h2 className={`${styles.title} mt-8 text-2xl`}>The table isn&apos;t set yet</h2>
                  <p className="mt-3 text-base text-secondary">
                    {analysisActive
                      ? "The debate opens when all five specialists have finished investigating."
                      : "This analysis ended before the specialists had enough to debate."}
                  </p>
                  <button
                    type="button"
                    onClick={() => goToStep("investigate")}
                    className="btn btn-primary mt-6"
                  >
                    Back to the investigation
                  </button>
                </div>
              ) : (
                <DebateView
                  analysisId={id}
                  script={debateScript}
                  findings={findings ?? []}
                  live={debateLive}
                  complete={debateDone}
                  voice={voice}
                  onProceed={() => goToStep("verdict")}
                />
              )}
            </motion.div>
          )}

          {step === "verdict" && (
            <motion.div
              key="step-verdict"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="h-full overflow-hidden"
            >
              {!stepUnlocked.verdict ? (
                <JudgeWaiting
                  title="The Judge hasn't sat yet"
                  action={{
                    label: stepUnlocked.debate ? "Go to the debate" : "Back to the investigation",
                    onClick: () => goToStep(stepUnlocked.debate ? "debate" : "investigate"),
                  }}
                >
                  {analysisActive
                    ? "There is no verdict until the specialists have finished arguing it out."
                    : "This analysis ended before there was a debate to judge."}
                </JudgeWaiting>
              ) : verdictReport && verdictReady ? (
                <VerdictView
                  analysis={analysis}
                  report={verdictReport}
                  decidedAt={verdict?.createdAt}
                  voice={voice}
                  futures={(scenarios ?? []).filter((s) => !s.parentScenarioId)}
                  futuresPending={analysisActive}
                  onStage={goToStep}
                  onTest={(draft) => {
                    goToStep("futures");
                    setFutureDraft(draft);
                  }}
                  onAsk={(question) => {
                    setChatDraft(question);
                    setChatOpen(true);
                  }}
                />
              ) : verdictMissing && !analysisActive ? (
                <JudgeWaiting title="No verdict was reached" action={{ label: "Go to the debate", onClick: () => goToStep("debate") }}>
                  The Judge couldn&apos;t finish this one. What the specialists found and argued is still here.
                </JudgeWaiting>
              ) : (
                <JudgeWaiting thinking title="The Judge is deciding">
                  Weighing every finding and every challenge. The verdict opens here by itself.
                </JudgeWaiting>
              )}
            </motion.div>
          )}

          {step === "futures" && (
            <motion.div
              key="step-futures"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className="h-full overflow-hidden"
            >
              {!stepUnlocked.futures ? (
                <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center px-6 text-center">
                  <AgentOrb agentType="SIMULATOR" state="idle" size={140} />
                  <h2 className={`${styles.title} mt-8 text-2xl`}>No futures without a verdict</h2>
                  <p className="mt-3 text-base text-secondary">
                    Every future starts from what the Judge decides, so that has to come first.
                  </p>
                  <button
                    type="button"
                    onClick={() => goToStep(stepUnlocked.verdict ? "verdict" : stepUnlocked.debate ? "debate" : "investigate")}
                    className="btn btn-primary mt-6"
                  >
                    {stepUnlocked.verdict ? "Go to the verdict" : stepUnlocked.debate ? "Go to the debate" : "Back to the investigation"}
                  </button>
                </div>
              ) : (
                <FuturesView
                  analysis={analysis}
                  report={verdictReport}
                  pending={analysisActive}
                  draft={futureDraft}
                  proposal={proposal}
                  onVerdict={() => goToStep("verdict")}
                  onRetry={() => resume.mutate()}
                  retrying={resume.isPending}
                  onAsk={() => setChatOpen(true)}
                  onContext={setFutureContext}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Confirm
        open={stopping}
        onClose={() => setStopping(false)}
        onConfirm={() => stop.mutate()}
        busy={stop.isPending}
        error={stop.isError ? "It couldn't be stopped. Check your connection and try again." : null}
        title="Stop this investigation?"
        action={stop.isPending ? "Stopping" : "Stop"}
        keep="Keep going"
      >
        What the specialists have found so far is kept, and you can carry on later from the same place.
      </Confirm>

      <ChatDock
        analysisId={id}
        open={chatOpen}
        onClose={() => {
          setChatOpen(false);
          setChatDraft(null);
        }}
        draft={chatDraft}
        context={{ view: step, agentType: inspecting?.agent, ...(step === "futures" ? futureContext : {}) }}
        onProposal={(p) => {
          setProposal(p);
          setChatOpen(false);
        }}
        placeholder={
          inspecting
            ? `Ask about the ${AGENT_META[inspecting.agent]?.label ?? inspecting.agent}'s findings…`
            : step === "futures"
              ? futureContext.scenarioName
                ? "What if twice as many customers left?"
                : "Ask about these futures…"
              : step === "verdict"
                ? "Ask what would change this verdict…"
                : "Ask ORACLE about the investigation…"
        }
      />

      {/* Nothing is spoken on the map, and the map needs the room. */}
      {step !== "futures" && <VoiceBar voice={voice} />}
    </div>
  );
}

function JudgeWaiting({
  title,
  thinking = false,
  action,
  children,
}: {
  title: string;
  thinking?: boolean;
  action?: { label: string; onClick: () => void };
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center px-6 text-center">
      <AgentOrb agentType="JUDGE" state={thinking ? "thinking" : "idle"} size={140} />
      <h2 className={`${styles.title} mt-8 text-2xl`}>{title}</h2>
      <p className="mt-3 text-base text-secondary">{children}</p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="btn btn-primary mt-6"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

type FlowStep = (typeof FLOW_STEPS)[number]["key"];

function StepNav({
  step,
  unlocked,
  done,
  onGo,
  className = "",
}: {
  step: Step;
  unlocked: Record<FlowStep, boolean>;
  done?: Record<FlowStep, boolean>;
  onGo: (step: FlowStep) => void;
  className?: string;
}) {
  return (
    <nav aria-label="Stages" className={`items-center gap-1 ${className}`}>
      {FLOW_STEPS.map((s) => {
        const active = step === s.key || (step === "findings" && s.key === "investigate");
        return (
          <button
            key={s.key}
            type="button"
            onClick={() => onGo(s.key)}
            aria-current={active ? "step" : undefined}
            className={`relative flex min-h-[44px] items-center gap-1.5 px-2 text-[15px] transition-colors sm:px-4 ${
              active ? "text-foreground" : unlocked[s.key] ? "text-secondary hover:text-foreground" : "text-muted hover:text-secondary"
            }`}
          >
            {s.label}
            {done?.[s.key] && !active && <Check aria-label="done" className="h-3.5 w-3.5" />}
            {active && <span aria-hidden className="absolute inset-x-2 bottom-1.5 h-px bg-white sm:inset-x-4" />}
          </button>
        );
      })}
    </nav>
  );
}
