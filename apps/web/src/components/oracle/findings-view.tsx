"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { AGENT_META, type AgentExecution, type DebateMessage, type Finding } from "@/lib/oracle";
import { agentColor } from "@/lib/agent-colors";
import { categoryLabel } from "@/lib/narration";

/** Every finding, by specialist. Open one for the reasoning behind it. */
export function FindingsView({
  findings,
  executions,
  debateMessages,
}: {
  findings: Finding[];
  executions: AgentExecution[];
  debateMessages: DebateMessage[];
}) {
  const [filter, setFilter] = useState<string | null>(null);
  const agentOf = (f: Finding) => executions.find((e) => e.id === f.agentExecutionId)?.agentType ?? "ORACLE";
  const referenced = (test: (m: DebateMessage) => boolean) => new Set(debateMessages.filter(test).flatMap((m) => m.referencedFindings ?? []));
  const challenged = referenced((m) => m.messageType === "CHALLENGE");
  const resolved = referenced((m) => m.resolutionStatus === "RESOLVED");

  if (findings.length === 0) {
    return <p className="text-lg text-secondary">Nothing yet. Findings appear here as each specialist finishes.</p>;
  }

  const agents = [...new Set(findings.map(agentOf))];
  const visible = filter ? findings.filter((f) => agentOf(f) === filter) : findings;

  return (
    <div>
      <div role="group" aria-label="Show findings from" className="mb-8 flex flex-wrap gap-2">
        {[null, ...agents].map((a) => (
          <button
            key={a ?? "all"}
            type="button"
            aria-pressed={filter === a}
            onClick={() => setFilter(a)}
            className={`btn btn-sm ${filter === a ? "btn-primary" : "btn-secondary"}`}
          >
            {a && <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: agentColor(a) }} />}
            {a ? (AGENT_META[a]?.label ?? a) : `All ${findings.length}`}
          </button>
        ))}
      </div>

      <ul>
        {visible.map((f) => {
          const agent = agentOf(f);
          const assumptions = Array.isArray(f.assumptions) ? (f.assumptions as unknown[]) : [];
          const evidence = Array.isArray(f.evidence) ? (f.evidence as { title?: string; url?: string; summary?: string }[]) : [];
          const standing = challenged.has(f.id) ? (resolved.has(f.id) ? ", challenged and settled" : ", still contested") : "";
          return (
            <li key={f.id} className="border-t border-border">
              <details className="group">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-6 py-5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">
                    <span className="block text-[15px] text-secondary">
                      <span style={{ color: agentColor(agent) }}>{AGENT_META[agent]?.label ?? agent}</span>{" "}
                      {categoryLabel(f.category).toLowerCase()}
                      {standing}
                    </span>
                    <span className="mt-1 block text-2xl font-light leading-snug tracking-[-0.015em]">{f.title}</span>
                  </span>
                  <ChevronDown aria-hidden strokeWidth={1.5} className="mt-7 h-5 w-5 shrink-0 text-secondary transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <div className="max-w-[68ch] space-y-5 pb-8 text-lg leading-relaxed text-foreground">
                  <p>{f.description}</p>
                  {f.reasoning && <Detail title="Why">{f.reasoning}</Detail>}
                  {assumptions.length > 0 && (
                    <Detail title="Assuming that">
                      <ul className="list-disc space-y-1 pl-5">
                        {assumptions.map((a, i) => (
                          <li key={i}>{typeof a === "string" ? a : JSON.stringify(a)}</li>
                        ))}
                      </ul>
                    </Detail>
                  )}
                  {evidence.length > 0 && (
                    <Detail title="Evidence">
                      <ul className="space-y-1">
                        {evidence.map((e, i) => (
                          <li key={i}>
                            {e.url && /^https?:\/\//i.test(e.url) ? (
                              <a href={e.url} target="_blank" rel="noreferrer" className="underline decoration-white/40 underline-offset-4 hover:decoration-white">
                                {e.title ?? e.url}
                              </a>
                            ) : (
                              (e.title ?? e.summary ?? String(e))
                            )}
                          </li>
                        ))}
                      </ul>
                    </Detail>
                  )}
                  <p className="text-[15px] text-secondary">
                    {AGENT_META[agent]?.label ?? agent} is about {Math.round(f.confidence * 100)}% sure. That&apos;s the AI&apos;s own estimate.
                  </p>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Detail({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1 font-medium text-white">{title}</h3>
      <div>{children}</div>
    </div>
  );
}
