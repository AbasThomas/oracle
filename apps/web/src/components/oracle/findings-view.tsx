"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Badge } from "@/components/ui";
import {
  AGENT_META,
  timeAgo,
  type AgentExecution,
  type DebateMessage,
  type Finding,
} from "@/lib/oracle";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import { ChevronDown } from "lucide-react";

export function FindingsView({
  findings,
  executions,
  debateMessages,
}: {
  findings: Finding[];
  executions: AgentExecution[];
  debateMessages: DebateMessage[];
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filterAgent, setFilterAgent] = useState<string>("ALL");

  const getAgentType = (execId: string | null) =>
    executions.find((e) => e.id === execId)?.agentType ?? "ORACLE";

  const challengedFindingIds = new Set(
    debateMessages
      .filter((m) => m.messageType === "CHALLENGE")
      .flatMap((m) => m.referencedFindings ?? [])
  );
  const resolvedFindingIds = new Set(
    debateMessages
      .filter((m) => m.resolutionStatus === "RESOLVED")
      .flatMap((m) => m.referencedFindings ?? [])
  );

  if (findings.length === 0) {
    return (
      <Empty text="No findings published yet. Specialists emit validated findings as they complete." />
    );
  }

  const agentTypes = [
    "ALL",
    ...Array.from(new Set(findings.map((f) => getAgentType(f.agentExecutionId)))),
  ];
  const visible =
    filterAgent === "ALL"
      ? findings
      : findings.filter((f) => getAgentType(f.agentExecutionId) === filterAgent);

  return (
    <div className="space-y-5">
      {/* Agent filter rail */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border pb-4">
        {agentTypes.map((a) => {
          const isActive = filterAgent === a;
          const color    = a !== "ALL" ? agentColor(a) : undefined;
          return (
            <button
              key={a}
              type="button"
              onClick={() => setFilterAgent(a)}
              style={
                isActive && color
                  ? { borderColor: agentColorAlpha(a, 0.6), color, background: agentColorAlpha(a, 0.08) }
                  : isActive
                    ? { borderColor: "white", background: "white", color: "#080808" }
                    : {}
              }
              className={`rounded-[3px] border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                isActive
                  ? ""
                  : "border-border bg-transparent text-secondary hover:border-border-strong hover:text-foreground"
              }`}
            >
              {a === "ALL" ? `All (${findings.length})` : (AGENT_META[a]?.label ?? a)}
            </button>
          );
        })}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((f, i) => {
          const open = expanded === f.id;
          const agentType = getAgentType(f.agentExecutionId);
          const challenged = challengedFindingIds.has(f.id);
          const resolved = resolvedFindingIds.has(f.id);
          const assumptions = Array.isArray(f.assumptions)
            ? (f.assumptions as string[])
            : [];
          const evidence = Array.isArray(f.evidence)
            ? (f.evidence as { title?: string; url?: string; summary?: string }[])
            : [];

          return (
            <motion.article
              key={f.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(i * 0.03, 0.25), ease: ORACLE_EASE }}
              className={`rounded-sm border bg-background-2 transition-colors ${
                open ? "border-white" : "border-border hover:border-border-strong"
              }`}
            >
              <button
                onClick={() => setExpanded(open ? null : f.id)}
                className="w-full px-4 py-3.5 text-left"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em]" style={{ color: agentColorAlpha(agentType, 0.75) }}>
                    <AgentGlyph agentType={agentType} size={18} completed />
                    {AGENT_META[agentType]?.label ?? agentType}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {challenged && (
                      <Badge tone={resolved ? "success" : "warning"}>
                        {resolved ? "resolved" : "contested"}
                      </Badge>
                    )}
                    <Badge tone="neutral">{f.category}</Badge>
                  </div>
                </div>
                <div className="mt-2.5 flex items-start justify-between gap-3">
                  <h3 className="text-sm font-medium leading-snug text-foreground">
                    {f.title}
                  </h3>
                  <ChevronDown
                    className={`mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${
                      open ? "rotate-180 text-white" : ""
                    }`}
                  />
                </div>
                {!open && (
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-secondary">
                    {f.description}
                  </p>
                )}
              </button>

              <AnimatePresence initial={false}>
                {open && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.24, ease: ORACLE_EASE }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-3 border-t border-border px-4 py-4 text-xs">
                      <p className="text-[13px] leading-relaxed text-foreground/90">
                        {f.description}
                      </p>

                      {f.reasoning && (
                        <div className="border-l border-border-strong pl-3">
                          <div className="oracle-meta mb-1">Summary basis</div>
                          <p className="leading-relaxed text-secondary">{f.reasoning}</p>
                        </div>
                      )}

                      {assumptions.length > 0 && (
                        <div>
                          <div className="oracle-meta mb-1.5">Assumptions</div>
                          <ul className="space-y-1 text-secondary">
                            {assumptions.map((a, idx) => (
                              <li key={idx} className="flex gap-2">
                                <span className="text-muted">—</span>
                                <span>{typeof a === "string" ? a : JSON.stringify(a)}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {evidence.length > 0 && (
                        <div>
                          <div className="oracle-meta mb-1.5">Evidence</div>
                          <ul className="space-y-1.5">
                            {evidence.map((ev, idx) => (
                              <li
                                key={idx}
                                className="border border-border bg-surface px-2.5 py-2 text-[11px]"
                              >
                                {ev.url ? (
                                  <a
                                    href={ev.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="font-medium text-white underline decoration-border-strong underline-offset-2 hover:decoration-white"
                                  >
                                    {ev.title ?? ev.url}
                                  </a>
                                ) : (
                                  <span className="text-foreground">
                                    {ev.title ?? ev.summary ?? String(ev)}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="flex items-center justify-between border-t border-border/60 pt-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                        <span>Model estimate {Math.round(f.confidence * 100)}%</span>
                        <span>{timeAgo(f.createdAt)}</span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.article>
          );
        })}
      </div>
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="flex h-52 items-center justify-center rounded-sm border border-dashed border-border bg-background-2/40 px-6 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
      {text}
    </div>
  );
}
