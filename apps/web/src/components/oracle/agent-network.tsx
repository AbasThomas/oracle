"use client";

import { memo, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  BaseEdge,
  getBezierPath,
  type Node,
  type Edge,
  type NodeProps,
  type EdgeProps,
  BackgroundVariant,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AGENT_META,
  type AgentExecution,
  type DebateMessage,
  type FeedItem,
} from "@/lib/oracle";
import { agentColor, agentColorAlpha } from "@/lib/agent-colors";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import { ArrowUpRight, Check, ChevronRight } from "lucide-react";

export type AgentVisualState = "idle" | "queued" | "working" | "done" | "failed";

export function agentState(
  exec: AgentExecution | undefined,
  analysisActive: boolean
): AgentVisualState {
  if (!exec) return analysisActive ? "queued" : "idle";
  switch (exec.status) {
    case "RUNNING":   return "working";
    case "COMPLETED": return "done";
    case "FAILED":    return "failed";
    default:          return analysisActive ? "queued" : "idle";
  }
}

// ─── Node data types ──────────────────────────────────────────────────────────

interface AgentNodeData extends Record<string, unknown> {
  kind: "oracle" | "agent";
  agentType?: string;
  state: AgentVisualState;
  findingCount: number;
  selected: boolean;
  dimmed: boolean;
  isJudgeFocus: boolean;
  enterDelay: number;
  activeCount?: number;
  debateActive?: boolean;
  onHover?: (agentType: string | null) => void;
}

// ─── Oracle hub node ──────────────────────────────────────────────────────────

const OracleHubNode = memo(function OracleHubNode({ data }: NodeProps) {
  const d = data as AgentNodeData;
  const active = d.state === "working";
  const activeCount = d.activeCount ?? 0;

  const statusText = active
    ? d.debateActive ? "Cross-examining" : activeCount > 0 ? `${activeCount} active` : "Coordinating"
    : "Orchestrator";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: d.dimmed ? 0.25 : 1, scale: 1 }}
      transition={{ duration: 0.55, delay: d.enterDelay, ease: ORACLE_EASE }}
      className={`relative flex h-[136px] w-[196px] flex-col items-center justify-center rounded-2xl border transition-colors duration-300 ${
        active
          ? "border-white/20 bg-[#131313] shadow-[0_0_40px_-12px_rgba(255,255,255,0.15)]"
          : "border-white/[0.07] bg-[#0D0D0D]"
      }`}
    >
      {active && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute -inset-2 rounded-[20px] border border-white/15"
          animate={{ scale: [1, 1.07, 1], opacity: [0.4, 0, 0.4] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
      <Handle type="target" position={Position.Top} className="!opacity-0" />
      <Handle type="source" position={Position.Bottom} className="!opacity-0" />
      <Handle type="source" position={Position.Left} id="l" className="!opacity-0" />
      <Handle type="source" position={Position.Right} id="r" className="!opacity-0" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="ORACLE" draggable={false} className="h-[62px] w-[62px] rounded-2xl object-contain" />
      <span className="mt-1.5 font-mono text-[10px] font-medium tracking-[0.28em] text-white">ORACLE</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/40">
        {active && (
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-70" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
          </span>
        )}
        {statusText}
      </span>
    </motion.div>
  );
});

// ─── Specialist node ──────────────────────────────────────────────────────────

const SpecialistNode = memo(function SpecialistNode({ data }: NodeProps) {
  const d = data as AgentNodeData;
  const key = d.agentType ?? "";
  const meta = AGENT_META[key] ?? { label: key || "?", blurb: "" };
  const isWorking = d.state === "working";
  const isDone    = d.state === "done";
  const isFailed  = d.state === "failed";
  const isQueued  = d.state === "queued";
  const isJudge   = key === "JUDGE";

  // Signature color for this agent
  const color     = agentColor(key);
  const colorFaint = agentColorAlpha(key, 0.07);
  const colorRing  = agentColorAlpha(key, isWorking ? 0.5 : d.selected ? 0.4 : isDone ? 0.18 : 0.08);
  const shimmerColor = agentColorAlpha(key, 0.6);

  const surfaceBg = d.selected || isWorking
    ? "#141414"
    : isDone
      ? "#101010"
      : "#0A0A0A";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.94 }}
      animate={{
        opacity: d.dimmed ? 0.18 : 1,
        y: 0,
        scale: d.selected || (isJudge && d.isJudgeFocus) ? 1.04 : 1,
      }}
      transition={{ duration: 0.45, delay: d.enterDelay, ease: ORACLE_EASE }}
      onMouseEnter={() => d.onHover?.(key)}
      onMouseLeave={() => d.onHover?.(null)}
      style={{
        background: surfaceBg,
        boxShadow: (isWorking || d.selected)
          ? `0 0 28px -8px ${agentColorAlpha(key, isWorking ? 0.35 : 0.22)}`
          : undefined,
        outline: `1px solid ${colorRing}`,
        outlineOffset: "-1px",
      }}
      className="group relative flex w-[174px] cursor-pointer flex-col overflow-hidden rounded-xl px-4 py-3.5 transition-all duration-200"
    >
      {/* Top shimmer bar on active agent — uses agent color */}
      {isWorking && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] overflow-hidden"
          style={{ background: agentColorAlpha(key, 0.15) }}
        >
          <div
            className="animate-oracle-shimmer h-full w-1/2"
            style={{ background: `linear-gradient(to right, transparent, ${shimmerColor}, transparent)` }}
          />
        </div>
      )}

      {/* Top accent line for selected/active agent */}
      {(isWorking || d.selected) && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-px"
          style={{ background: agentColorAlpha(key, isWorking ? 0.9 : 0.6) }}
        />
      )}

      <Handle type="target" position={Position.Top} className="!opacity-0" />
      <Handle type="source" position={Position.Bottom} className="!opacity-0" />

      <div className="flex items-start justify-between">
        <AgentGlyph
          agentType={key}
          size={42}
          active={isWorking || (isJudge && d.isJudgeFocus)}
          completed={isDone}
          failed={isFailed}
        />
        <div className="flex items-center gap-1.5">
          {d.findingCount > 0 && (
            <motion.span
              key={d.findingCount}
              initial={{ scale: 0.75, opacity: 0.6 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.24, ease: ORACLE_EASE }}
              className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-medium"
              style={{ background: agentColorAlpha(key, 0.2), color }}
            >
              {d.findingCount}
            </motion.span>
          )}
          {isDone && d.findingCount === 0 && (
            <Check className="h-3.5 w-3.5" style={{ color: agentColorAlpha(key, 0.6) }} />
          )}
          {isWorking && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em]"
              style={{ background: agentColorAlpha(key, 0.15), color }}
            >
              <span className="relative flex h-1.5 w-1.5">
                <span
                  className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
                  style={{ background: color }}
                />
                <span
                  className="relative inline-flex h-1.5 w-1.5 rounded-full"
                  style={{ background: color }}
                />
              </span>
              Live
            </span>
          )}
          {isQueued && (
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/25">
              Wait
            </span>
          )}
          {isFailed && (
            <span className="font-mono text-[9px] uppercase text-white/60">ERR</span>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-end justify-between gap-1">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-white">{meta.label}</div>
          <div
            className="mt-0.5 truncate text-[11px] transition-colors"
            style={{ color: agentColorAlpha(key, isDone || isWorking || d.selected ? 0.6 : 0.35) }}
          >
            {meta.blurb}
          </div>
        </div>
        <ArrowUpRight
          className="h-3.5 w-3.5 shrink-0 translate-y-0.5 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-60"
          style={{ color }}
        />
      </div>
    </motion.div>
  );
});

// ─── Edge ─────────────────────────────────────────────────────────────────────

type EdgeKind = "oracle" | "debate";

interface FlowEdgeData extends Record<string, unknown> {
  kind: EdgeKind;
  sourceAgent?: string;
  targetAgent?: string;
  state?: AgentVisualState;
  debateActive?: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
}

const FlowEdge = memo(function FlowEdge(props: EdgeProps) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, style } = props;
  const [edgePath] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const d = (data ?? {}) as FlowEdgeData;

  const isDebate  = d.kind === "debate";
  const isWorking = d.state === "working";
  const isDone    = d.state === "done";

  // Edge color comes from the source (sender) agent
  const srcColor = d.sourceAgent ? agentColor(d.sourceAgent) : "#FFFFFF";
  const tgtColor = d.targetAgent ? agentColor(d.targetAgent) : srcColor;

  const stroke = d.dimmed
    ? "rgba(255,255,255,0.03)"
    : d.highlighted
      ? isDebate ? srcColor : srcColor
      : isDebate
        ? agentColorAlpha(d.sourceAgent, 0.45)
        : isWorking
          ? agentColorAlpha(d.sourceAgent, 0.75)
          : isDone
            ? agentColorAlpha(d.sourceAgent, 0.2)
            : agentColorAlpha(d.sourceAgent, 0.07);

  const strokeWidth = d.highlighted || isWorking ? 1.5 : isDebate ? 1.2 : 1;

  const showSignal = !d.dimmed && (isWorking || d.highlighted || (isDebate && d.debateActive));

  // For debate edges, the signal transitions from source to target color midway
  const signalColor      = srcColor;
  const signalColorTrail = isDebate ? tgtColor : agentColorAlpha(d.sourceAgent, 0.55);

  return (
    <g>
      {/* Ambient halo behind active/highlighted edges */}
      {!d.dimmed && (isWorking || d.highlighted) && (
        <path
          d={edgePath}
          fill="none"
          stroke={agentColorAlpha(d.sourceAgent, 0.1)}
          strokeWidth={6}
          strokeLinecap="round"
        />
      )}

      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          ...style,
          stroke,
          strokeWidth,
          strokeDasharray: isDebate ? "4 4" : undefined,
        }}
        className={isDebate && d.debateActive && !d.dimmed ? "animate-oracle-edge-flow" : ""}
      />

      {/* Travelling signal particles — agent-colored */}
      {showSignal && (
        <>
          {/* Primary particle */}
          <circle r="2.6" fill={signalColor}>
            <animateMotion dur={isDebate ? "2.2s" : "1.7s"} repeatCount="indefinite" path={edgePath} />
          </circle>
          {/* Trail particle */}
          {isWorking && (
            <circle r="1.6" fill={signalColorTrail}>
              <animateMotion dur="1.7s" begin="0.85s" repeatCount="indefinite" path={edgePath} />
            </circle>
          )}
          {/* Debate: second particle travels target → source color (bidirectional feel) */}
          {isDebate && d.debateActive && tgtColor !== srcColor && (
            <circle r="2" fill={tgtColor} opacity="0.7">
              <animateMotion dur="2.8s" begin="1.1s" repeatCount="indefinite" path={edgePath} />
            </circle>
          )}
        </>
      )}
    </g>
  );
});

// ─── Graph setup ──────────────────────────────────────────────────────────────

const edgeTypes  = { flow: FlowEdge };
const nodeTypes  = { oracle: OracleHubNode, agent: SpecialistNode };

const RING_ORDER = ["JUDGE", "STRATEGIST", "SKEPTIC", "RED_TEAM", "RESEARCHER", "ADVOCATE", "SIMULATOR"];
const RING_RADIUS_X = 355;
const RING_RADIUS_Y = 275;

// ─── Props ────────────────────────────────────────────────────────────────────

interface AgentNetworkProps {
  executions: AgentExecution[];
  analysisActive: boolean;
  findingsByAgent: Record<string, number>;
  debateMessages: DebateMessage[];
  debateActive: boolean;
  verdictStage?: boolean;
  selectedAgent: string | null;
  onSelectAgent: (agentType: string | null) => void;
  stageLabel?: string;
  progress?: number;
  connected?: boolean;
  latestEvent?: FeedItem | null;
}

export function AgentNetwork({
  executions,
  analysisActive,
  findingsByAgent,
  debateMessages,
  debateActive,
  verdictStage = false,
  selectedAgent,
  onSelectAgent,
  stageLabel,
  progress,
  connected,
  latestEvent,
}: AgentNetworkProps) {
  const [hoveredAgent, setHoveredAgent] = useState<string | null>(null);
  const focusAgent = selectedAgent ?? hoveredAgent;

  const activeCount = useMemo(
    () => executions.filter((e) => e.status === "RUNNING").length,
    [executions]
  );

  const { nodes, edges } = useMemo(() => {
    const execByType = new Map(executions.map((e) => [e.agentType, e]));

    const nodes: Node<AgentNodeData>[] = [
      {
        id: "ORACLE",
        type: "oracle",
        position: { x: -88, y: -56 },
        data: {
          kind: "oracle",
          state: analysisActive ? "working" : "idle",
          findingCount: 0,
          selected: false,
          dimmed: false,
          isJudgeFocus: false,
          enterDelay: 0,
          activeCount,
          debateActive,
        },
        draggable: false,
      },
    ];

    RING_ORDER.forEach((agentType, i) => {
      const angle = (i / RING_ORDER.length) * Math.PI * 2 - Math.PI / 2;
      const isFocused = focusAgent === agentType;
      nodes.push({
        id: agentType,
        type: "agent",
        position: {
          x: Math.cos(angle) * RING_RADIUS_X - 87,
          y: Math.sin(angle) * RING_RADIUS_Y - 52,
        },
        data: {
          kind: "agent",
          agentType,
          state: agentState(execByType.get(agentType), analysisActive),
          findingCount: findingsByAgent[agentType] ?? 0,
          selected: selectedAgent === agentType,
          dimmed: !!focusAgent && !isFocused,
          isJudgeFocus: agentType === "JUDGE" && verdictStage,
          enterDelay: 0.08 + i * 0.07,
          onHover: setHoveredAgent,
        },
        draggable: false,
      });
    });

    // Oracle → agent spokes
    const edges: Edge[] = RING_ORDER.map((agentType) => {
      const exec        = execByType.get(agentType);
      const state       = agentState(exec, analysisActive);
      const highlighted = focusAgent === agentType || (verdictStage && agentType === "JUDGE");
      const dimmed      = !!focusAgent && focusAgent !== agentType;
      return {
        id: `oracle-${agentType}`,
        source: "ORACLE",
        target: agentType,
        type: "flow",
        data: {
          kind: "oracle",
          sourceAgent: "ORACLE",
          targetAgent: agentType,
          state,
          highlighted,
          dimmed,
        } satisfies FlowEdgeData,
      };
    });

    // Debate agent-to-agent challenge edges
    const seen = new Set<string>();
    for (const m of debateMessages) {
      if (m.round !== 1 || !m.targetAgent) continue;
      const src = m.authorAgent.toUpperCase();
      const tgt = m.targetAgent.toUpperCase();
      const key = `${src}-${tgt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const touchesFocus = focusAgent === src || focusAgent === tgt;
      edges.push({
        id: `debate-${key}`,
        source: src,
        target: tgt,
        type: "flow",
        data: {
          kind: "debate",
          sourceAgent: src,
          targetAgent: tgt,
          debateActive,
          highlighted: touchesFocus,
          dimmed: !!focusAgent && !touchesFocus,
        } satisfies FlowEdgeData,
      });
    }

    return { nodes, edges };
  }, [executions, analysisActive, activeCount, findingsByAgent, debateMessages, debateActive, verdictStage, selectedAgent, focusAgent]);

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Orbital backdrop */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden items-center justify-center sm:flex">
        <div
          className="absolute inset-0"
          style={{ background: "radial-gradient(circle at 50% 50%, rgba(255,255,255,0.03) 0%, transparent 58%)" }}
        />
        <div className={`h-[440px] w-[440px] rounded-full border border-dashed border-white/[0.04] ${analysisActive ? "animate-oracle-orbit" : ""}`} />
        <div className={`absolute h-[680px] w-[680px] rounded-full border border-white/[0.025] ${analysisActive ? "animate-oracle-orbit-reverse" : ""}`} />
      </div>

      {/* Live telemetry pill */}
      {(stageLabel || typeof progress === "number") && (
        <div className="pointer-events-none absolute left-5 top-5 z-10 hidden items-center gap-2.5 rounded-full border border-white/[0.07] bg-[#0B0B0B]/90 px-3.5 py-1.5 backdrop-blur-md sm:inline-flex">
          <span className="relative flex h-2 w-2">
            {analysisActive && connected && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-70" />
            )}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${analysisActive ? (connected ? "bg-white" : "bg-white/40") : "bg-white/25"}`} />
          </span>
          {stageLabel && (
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/70">
              {stageLabel}
            </span>
          )}
          {typeof progress === "number" && (
            <>
              <span className="h-2.5 w-px bg-white/15" />
              <span className="font-mono text-[10px] text-white/40">{progress}%</span>
            </>
          )}
        </div>
      )}

      {/* Interactive graph */}
      <div className="hidden h-full w-full sm:block">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.45}
          maxZoom={1.6}
          onNodeClick={(_, node) => {
            if (node.type === "agent") onSelectAgent(node.id === selectedAgent ? null : node.id);
            else onSelectAgent(null);
          }}
          onPaneClick={() => onSelectAgent(null)}
          proOptions={{ hideAttribution: true }}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
        >
          <Background variant={BackgroundVariant.Dots} gap={36} size={1} color="rgba(255,255,255,0.05)" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      {/* Live ticker */}
      <div className="pointer-events-none absolute bottom-5 left-6 z-10 hidden sm:block">
        <AnimatePresence mode="wait">
          {latestEvent && analysisActive ? (
            <motion.div
              key={`${latestEvent.at}-${latestEvent.label}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: ORACLE_EASE }}
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.07] bg-[#0B0B0B]/90 px-3 py-1.5 backdrop-blur-md"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-white" />
              <span className="text-[11px] text-white/70">{latestEvent.label}</span>
            </motion.div>
          ) : (
            <motion.div key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[12px] text-white/30">
              Click any specialist to inspect findings
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile list */}
      <div className="h-full overflow-y-auto px-4 pb-28 pt-6 sm:hidden">
        <div className="oracle-meta mb-4 flex items-center gap-2">
          <span className="h-1.5 w-1.5 rotate-45 bg-white" />
          AGENT NETWORK
        </div>
        <div className="relative space-y-2 border-l border-white/[0.08] pl-4">
          {RING_ORDER.map((agentType) => {
            const exec  = executions.find((e) => e.agentType === agentType);
            const state = agentState(exec, analysisActive);
            const meta  = AGENT_META[agentType];
            const count = findingsByAgent[agentType] ?? 0;
            const color = agentColor(agentType);
            const isSelected = selectedAgent === agentType;
            return (
              <button
                key={agentType}
                onClick={() => onSelectAgent(agentType === selectedAgent ? null : agentType)}
                style={isSelected ? { borderColor: agentColorAlpha(agentType, 0.5), boxShadow: `0 0 20px -6px ${agentColorAlpha(agentType, 0.25)}` } : {}}
                className="relative flex w-full items-center justify-between rounded-lg border border-white/[0.07] bg-[#0C0C0C] px-3.5 py-3 text-left transition-colors"
              >
                <span className="absolute -left-[21px] top-1/2 h-px w-4 bg-white/[0.08]" />
                <div className="flex items-center gap-3">
                  <AgentGlyph agentType={agentType} size={34} active={state === "working"} completed={state === "done"} failed={state === "failed"} />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/80">
                        {meta?.label ?? agentType}
                      </span>
                      {state === "working" && (
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full" style={{ background: color }} />
                      )}
                    </div>
                    <div className="text-[11px] text-white/40">{meta?.blurb}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {count > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.5 font-mono text-[9px] font-medium"
                      style={{ background: agentColorAlpha(agentType, 0.18), color }}
                    >
                      {count}
                    </span>
                  )}
                  <ChevronRight className="h-3.5 w-3.5 text-white/25" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
