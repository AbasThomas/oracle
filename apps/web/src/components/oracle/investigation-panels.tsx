"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Badge } from "@/components/ui";
import { AGENT_META, timeAgo, type FeedItem, type Finding } from "@/lib/oracle";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import { ChevronDown } from "lucide-react";

/** Compact floating activity stream. Clicking an event mentioning an agent highlights it. */
export function LiveFeed({
  feed,
  connected,
  onSelectAgent,
}: {
  feed: FeedItem[];
  connected: boolean;
  onSelectAgent?: (agentType: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [pinned, setPinned] = useState(true);
  const listRef = useRef<HTMLUListElement>(null);
  const items = [...feed].reverse().slice(0, 40);

  useEffect(() => {
    const el = listRef.current;
    if (el && pinned) el.scrollTop = el.scrollHeight;
  }, [feed, pinned, open]);

  const detectAgent = (label: string): string | null => {
    const upper = label.toUpperCase();
    for (const key of Object.keys(AGENT_META)) {
      if (key === "ORACLE") continue;
      const needle = key.replace(/_/g, " ");
      if (upper.includes(needle) || upper.includes(key)) return key;
    }
    return null;
  };

  return (
    <div className="w-[300px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-sm border border-border bg-[#0C0C0C]/92 backdrop-blur-sm">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-surface/60"
      >
        <span className="oracle-meta flex items-center gap-2 text-secondary">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              connected ? "bg-white" : "border border-muted bg-transparent"
            }`}
          />
          Activity
          {items.length > 0 && <span className="text-muted">· {items.length}</span>}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-muted transition-transform duration-200 ${
            open ? "" : "-rotate-90"
          }`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul
            ref={listRef}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: ORACLE_EASE }}
            onScroll={(e) => {
              const el = e.currentTarget;
              setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 30);
            }}
            className="max-h-52 divide-y divide-border/40 overflow-y-auto border-t border-border/70"
          >
            {items.length === 0 && (
              <li className="px-3.5 py-3 font-mono text-[10px] text-muted">
                Awaiting live investigation events…
              </li>
            )}
            {items.map((f, i) => {
              const matched = detectAgent(f.label);
              return (
                <motion.li
                  key={`${f.at}-${i}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: ORACLE_EASE }}
                >
                  <button
                    type="button"
                    disabled={!matched || !onSelectAgent}
                    onClick={() => matched && onSelectAgent?.(matched)}
                    className={`flex w-full items-baseline justify-between gap-3 px-3.5 py-2 text-left text-[11px] transition-colors ${
                      matched && onSelectAgent
                        ? "cursor-pointer hover:bg-surface/80"
                        : "cursor-default"
                    }`}
                  >
                    <span className="leading-snug text-foreground/80">{f.label}</span>
                    <span className="shrink-0 font-mono text-[9px] text-muted">
                      {timeAgo(f.at)}
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Restrained floating notification for the latest published finding. */
export function FindingToast({
  finding,
  onOpen,
}: {
  finding: Finding | null;
  onOpen?: () => void;
}) {
  return (
    <AnimatePresence>
      {finding && (
        <motion.button
          key={finding.id}
          onClick={onOpen}
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: ORACLE_EASE }}
          className="pointer-events-auto w-[340px] max-w-[calc(100vw-2rem)] rounded-sm border border-border-strong bg-[#0E0E0E]/95 p-3.5 text-left backdrop-blur-sm transition-colors hover:border-white"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="oracle-meta flex items-center gap-1.5 text-white">
              <span className="h-1 w-1 rotate-45 bg-white" />
              Latest finding
            </span>
            <Badge tone="neutral">{finding.category}</Badge>
          </div>
          <div className="mt-2 text-xs font-medium leading-snug text-foreground">
            {finding.title}
          </div>
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-secondary">
            {finding.description}
          </p>
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/** Per-agent execution digest — observable counts only. */
export function AgentDigest({
  findings,
  executions,
  onSelectAgent,
}: {
  findings: Finding[];
  executions: { id: string; agentType: string; status: string }[];
  onSelectAgent?: (agentType: string) => void;
}) {
  const rows = Object.keys(AGENT_META)
    .filter((k) => k !== "ORACLE")
    .map((agentType) => {
      const exec = executions.find((e) => e.agentType === agentType);
      const agentFindings = findings.filter((f) => f.agentExecutionId === exec?.id);
      return {
        agentType,
        status: exec?.status ?? "PENDING",
        total: agentFindings.length,
      };
    });

  return (
    <div className="w-64 overflow-hidden rounded-sm border border-border bg-[#0C0C0C]/95 backdrop-blur-sm">
      <div className="oracle-meta border-b border-border/70 px-3.5 py-2.5 text-secondary">
        Network status
      </div>
      <ul className="divide-y divide-border/50">
        {rows.map((r) => (
          <li key={r.agentType}>
            <button
              type="button"
              onClick={() => onSelectAgent?.(r.agentType)}
              className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[11px] transition-colors hover:bg-surface"
            >
              <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground">
                <AgentGlyph
                  agentType={r.agentType}
                  size={14}
                  active={r.status === "RUNNING"}
                  completed={r.status === "COMPLETED"}
                  failed={r.status === "FAILED"}
                />
                {AGENT_META[r.agentType]?.label ?? r.agentType}
              </span>
              <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
                {r.total > 0 ? `${r.total} found` : r.status.toLowerCase()}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
