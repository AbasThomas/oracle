"use client";

import { memo, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  BaseEdge,
  getBezierPath,
  type Node,
  type Edge,
  type NodeProps,
  type EdgeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { api } from "@/lib/api";
import { formatMoney, AGENT_META, type CompareRow, type Scenario } from "@/lib/oracle";
import { agentColorAlpha } from "@/lib/agent-colors";
import { AgentGlyph } from "./agent-glyph";
import { ORACLE_EASE } from "./motion-primitives";
import {
  ArrowRight,
  GitBranch,
  Maximize2,
  Minus,
  Plus,
  Scale,
  X,
} from "lucide-react";

// ─── Scenario type colors ─────────────────────────────────────────────────────

const SCENARIO_COLOR: Record<string, string> = {
  OPTIMISTIC: "#35BFA0",
  BASELINE:   "#FFFFFF",
  ADVERSE:    "#F06464",
  CUSTOM:     "#A78BFA",
};

function scenarioColor(type: string): string {
  return SCENARIO_COLOR[type.toUpperCase()] ?? "#FFFFFF";
}

function scenarioColorAlpha(type: string, a: number): string {
  const hex = scenarioColor(type);
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

const SCENARIO_LABEL: Record<string, string> = {
  OPTIMISTIC: "Optimistic",
  BASELINE:   "Baseline",
  ADVERSE:    "Adverse",
  CUSTOM:     "Custom",
};

// ─── Node / edge types ────────────────────────────────────────────────────────

const ROOT_ID = "__ORACLE_ROOT__";
const NODE_W  = 220;
const NODE_H  = 88;

const SIM_KEYS = [
  "initialSubscribers",
  "monthlyPrice",
  "monthlyChurnRate",
  "monthlyGrowthRate",
  "operatingCosts",
  "upfrontInvestment",
  "months",
] as const;

interface RootNodeData extends Record<string, unknown> { label: string }

const DecisionRootNode = memo(function DecisionRootNode({ data }: NodeProps) {
  const d = data as RootNodeData;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5, ease: ORACLE_EASE }}
      className="flex w-[200px] flex-col justify-center rounded-2xl border border-white/20 bg-[#111111] px-5 py-4"
    >
      <Handle type="source" position={Position.Right} className="!opacity-0" />
      <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-white/35">
        Decision root
      </span>
      <span className="mt-1.5 line-clamp-2 font-serif text-[16px] leading-snug text-white">
        {d.label}
      </span>
    </motion.div>
  );
});

interface ScenarioNodeData extends Record<string, unknown> {
  scenario: Scenario;
  onPath: boolean;
  dimmed: boolean;
  inCompare: boolean;
  delay: number;
}

const ScenarioNode = memo(function ScenarioNode({ data, selected }: NodeProps) {
  const d = data as ScenarioNodeData;
  const s  = d.scenario;
  const c  = scenarioColor(s.scenarioType);
  const profit = s.outcomes?.totals?.totalProfit;
  const measurable = s.outcomes?.measurable === true;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.94 }}
      animate={{ opacity: d.dimmed ? 0.2 : 1, y: 0, scale: selected ? 1.04 : 1 }}
      transition={{ duration: 0.4, delay: d.delay, ease: ORACLE_EASE }}
      style={{
        width: NODE_W,
        outline: selected
          ? `1.5px solid ${c}`
          : d.onPath
            ? `1px solid ${scenarioColorAlpha(s.scenarioType, 0.4)}`
            : `1px solid rgba(255,255,255,0.07)`,
        background: selected
          ? scenarioColorAlpha(s.scenarioType, 0.08)
          : d.onPath
            ? scenarioColorAlpha(s.scenarioType, 0.04)
            : "#0C0C0C",
        outlineOffset: "-1px",
        boxShadow: selected ? `0 0 24px -6px ${scenarioColorAlpha(s.scenarioType, 0.35)}` : undefined,
      }}
      className="relative cursor-pointer overflow-hidden rounded-xl px-4 py-3.5 transition-all duration-200"
    >
      {/* Top color accent */}
      <div
        className="absolute inset-x-0 top-0 h-[2px]"
        style={{ background: selected ? c : scenarioColorAlpha(s.scenarioType, d.onPath ? 0.5 : 0.2) }}
      />

      <Handle type="target" position={Position.Left}  className="!opacity-0" />
      <Handle type="source" position={Position.Right} className="!opacity-0" />

      {/* Type tag */}
      <div className="flex items-center justify-between gap-2">
        <span
          className="font-mono text-[9px] uppercase tracking-[0.14em]"
          style={{ color: scenarioColorAlpha(s.scenarioType, selected ? 0.9 : 0.55) }}
        >
          {SCENARIO_LABEL[s.scenarioType] ?? s.scenarioType}
        </span>
        {d.inCompare && (
          <span
            className="rounded-full px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.1em]"
            style={{ background: scenarioColorAlpha(s.scenarioType, 0.15), color: c }}
          >
            Comparing
          </span>
        )}
      </div>

      {/* Name */}
      <div className="mt-1.5 truncate text-[12.5px] font-medium text-white/90">
        {s.name}
      </div>

      {/* Outcome */}
      <div className="mt-2 border-t pt-2 font-mono text-[10px]" style={{ borderColor: "rgba(255,255,255,0.07)" }}>
        {measurable && profit != null ? (
          <span style={{ color: scenarioColorAlpha(s.scenarioType, 0.7) }}>
            {formatMoney(profit)}
          </span>
        ) : (
          <span className="text-white/22 uppercase tracking-[0.1em]">Qualitative</span>
        )}
      </div>
    </motion.div>
  );
});

interface BranchEdgeData extends Record<string, unknown> {
  scenarioType: string;
  onPath: boolean;
  dimmed: boolean;
  dashed: boolean;
}

const BranchEdge = memo(function BranchEdge(props: EdgeProps) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data } = props;
  const [edgePath] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const d = (data ?? {}) as BranchEdgeData;
  const c = scenarioColor(d.scenarioType ?? "BASELINE");

  const stroke = d.dimmed
    ? "rgba(255,255,255,0.04)"
    : d.onPath
      ? c
      : scenarioColorAlpha(d.scenarioType, 0.3);

  return (
    <g>
      {/* Glow halo on active path */}
      {d.onPath && !d.dimmed && (
        <path d={edgePath} fill="none" stroke={scenarioColorAlpha(d.scenarioType, 0.12)} strokeWidth={6} strokeLinecap="round" />
      )}
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke,
          strokeWidth: d.onPath ? 1.5 : 0.75,
          strokeDasharray: d.dashed ? "4 5" : undefined,
        }}
      />
      {/* Travelling particle on selected path */}
      {d.onPath && !d.dimmed && (
        <circle r="2.5" fill={c}>
          <animateMotion dur="2.4s" repeatCount="indefinite" path={edgePath} />
        </circle>
      )}
    </g>
  );
});

const nodeTypes = { root: DecisionRootNode, scenario: ScenarioNode };
const edgeTypes = { branch: BranchEdge };

// ─── Layout builder ───────────────────────────────────────────────────────────

function getAncestors(scenarios: Scenario[], targetId: string | null): Set<string> {
  const set = new Set<string>();
  if (!targetId) return set;
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  let cur: string | null = targetId;
  while (cur) {
    set.add(cur);
    const s = byId.get(cur);
    cur = s?.parentScenarioId && byId.has(s.parentScenarioId) ? s.parentScenarioId : null;
  }
  set.add(ROOT_ID);
  return set;
}

function buildLayout(
  scenarios: Scenario[],
  decisionTitle: string,
  selectedId: string | null,
  compareIds: Set<string>,
): { nodes: Node[]; edges: Edge[] } {
  const byId   = new Map(scenarios.map((s) => [s.id, s]));
  const depth  = new Map<string, number>();
  const queue: string[] = [];

  for (const s of scenarios) {
    if (!s.parentScenarioId || !byId.has(s.parentScenarioId)) {
      depth.set(s.id, 1);
      queue.push(s.id);
    }
  }
  while (queue.length) {
    const cur = queue.shift()!;
    for (const s of scenarios) {
      if (s.parentScenarioId === cur && !depth.has(s.id)) {
        depth.set(s.id, (depth.get(cur) ?? 1) + 1);
        queue.push(s.id);
      }
    }
  }

  const layers = new Map<number, Scenario[]>();
  for (const s of scenarios) {
    const d = depth.get(s.id) ?? 1;
    layers.set(d, [...(layers.get(d) ?? []), s]);
  }

  const activePath = getAncestors(scenarios, selectedId);

  const nodes: Node[] = [{
    id: ROOT_ID, type: "root",
    position: { x: 0, y: -36 },
    data: { label: decisionTitle },
    draggable: false,
  }];
  const edges: Edge[] = [];

  const GAP_Y = NODE_H + 44;
  const GAP_X = 300;

  for (const [d, layer] of layers) {
    const totalH  = layer.length * GAP_Y;
    const offsetY = -totalH / 2 + GAP_Y / 2 - 36;

    layer.forEach((s, i) => {
      const parentId = s.parentScenarioId && byId.has(s.parentScenarioId)
        ? s.parentScenarioId
        : ROOT_ID;
      const onPath     = activePath.has(s.id);
      const dimmed     = !!selectedId && !onPath;
      const edgeOnPath = onPath && activePath.has(parentId);
      const dashed     = s.scenarioType === "ADVERSE";

      nodes.push({
        id: s.id, type: "scenario",
        position: { x: d * GAP_X - 10, y: offsetY + i * GAP_Y },
        data: {
          scenario: s,
          onPath,
          dimmed,
          inCompare: compareIds.has(s.id),
          delay: d * 0.12 + i * 0.06,
        } satisfies ScenarioNodeData,
        draggable: false,
      });

      edges.push({
        id: `${parentId}->${s.id}`,
        source: parentId,
        target: s.id,
        type: "branch",
        data: {
          scenarioType: s.scenarioType,
          onPath: edgeOnPath,
          dimmed: !!selectedId && !edgeOnPath,
          dashed,
        } satisfies BranchEdgeData,
      });
    });
  }

  return { nodes, edges };
}

// ─── Sparkline ────────────────────────────────────────────────────────────────

function Sparkline({ values, color }: { values: number[] | null; color: string }) {
  if (!values || values.length < 2) return <span className="text-white/20">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const W = 80, H = 22;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * W;
    const y = H - ((v - min) / range) * (H - 2) - 1;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="inline-block" aria-hidden>
      <polyline fill="none" stroke={color} strokeWidth="1.4" points={pts} />
    </svg>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export function FuturesView({
  analysisId,
  decisionTitle = "Decision",
}: {
  analysisId: string;
  decisionTitle?: string;
}) {
  const queryClient = useQueryClient();
  const [selectedId,  setSelectedId]  = useState<string | null>(null);
  const [compareIds,  setCompareIds]  = useState<Set<string>>(new Set());
  const [branchName,  setBranchName]  = useState("");
  const [branchVars,  setBranchVars]  = useState<Record<string, string>>({});
  const [branchOpen,  setBranchOpen]  = useState(false);
  const [branchErr,   setBranchErr]   = useState<string | null>(null);
  const [branching,   setBranching]   = useState(false);
  const [inspectorMax, setInspectorMax] = useState(false);
  const [showCompare,  setShowCompare]  = useState(false);
  const [showMinimap,  setShowMinimap]  = useState(false);

  const { data: scenarios, isLoading } = useQuery({
    queryKey: ["scenarios", analysisId],
    queryFn: () => api.get<Scenario[]>(`/analyses/${analysisId}/scenarios`),
  });

  const { data: compare, isFetching: comparing } = useQuery({
    queryKey: ["compare", analysisId, [...compareIds].sort().join(",")],
    queryFn: () => api.post<CompareRow[]>(`/analyses/${analysisId}/compare`, {
      scenarioIds: [...compareIds],
    }),
    enabled: compareIds.size >= 2 && showCompare,
  });

  // Scenario-specific agent perspectives — generated lazily on selection,
  // cached server-side inside the scenario's outcomes.
  const { data: perspectives, isFetching: perspectivesLoading } = useQuery({
    queryKey: ["perspectives", selectedId],
    queryFn: () =>
      api.post<{ perspectives: { agent: string; take: string }[] }>(
        `/scenarios/${selectedId}/perspectives`,
        {}
      ),
    enabled: !!selectedId,
    staleTime: Infinity,
    retry: 1,
  });

  const { nodes, edges } = useMemo(
    () => buildLayout(scenarios ?? [], decisionTitle, selectedId, compareIds),
    [scenarios, decisionTitle, selectedId, compareIds],
  );

  const selected = (scenarios ?? []).find((s) => s.id === selectedId) ?? null;
  const selectedColor = selected ? scenarioColor(selected.scenarioType) : "#FFFFFF";

  const selectScenario = (id: string | null) => {
    setSelectedId(id);
    setBranchOpen(false);
    setBranchErr(null);
    if (id) {
      const s = (scenarios ?? []).find((x) => x.id === id);
      const vars = (s?.variables ?? {}) as Record<string, unknown>;
      const init: Record<string, string> = {};
      for (const k of SIM_KEYS) {
        if (typeof vars[k] === "number") init[k] = String(vars[k]);
      }
      setBranchVars(init);
      setBranchName("");
    }
  };

  const toggleCompare = (sid: string) => {
    setCompareIds((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else if (next.size < 5) next.add(sid);
      return next;
    });
  };

  const createBranch = async () => {
    if (!selected) return;
    setBranching(true);
    setBranchErr(null);
    try {
      const variables: Record<string, unknown> = {};
      const parentVars = (selected.variables ?? {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(branchVars)) {
        const n = Number(v);
        if (v.trim() !== "" && Number.isFinite(n) && n !== parentVars[k]) variables[k] = n;
      }
      const created = await api.post<Scenario>(`/scenarios/${selected.id}/branches`, {
        name: branchName || `Branch of ${selected.name}`,
        changedAssumptions: variables,
        variables,
      });
      setBranchName("");
      setBranchOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["scenarios", analysisId] });
      if (created?.id) setSelectedId(created.id);
    } catch (e) {
      setBranchErr(e instanceof Error ? e.message : "Branch failed");
    } finally {
      setBranching(false);
    }
  };

  // ── Empty / loading ────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-black text-white">
        <motion.div
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/40"
        >
          Mapping possible futures…
        </motion.div>
      </div>
    );
  }

  if (!scenarios || scenarios.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-black px-6 text-center text-white">
        <GitBranch className="h-8 w-8 text-white/15" />
        <p className="font-serif text-[22px] text-white">No futures yet.</p>
        <p className="max-w-sm text-[13.5px] text-white/40">
          The Simulator branches possible futures after the verdict completes.
        </p>
      </div>
    );
  }

  // ── Main layout ────────────────────────────────────────────────────────────

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-black text-white">

      {/* ── Canvas top bar ─────────────────────────────────────────────── */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-5 py-2.5 sm:px-7">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/35">
            Multiverse
          </span>
          <span className="h-3 w-px bg-white/[0.1]" />
          <span className="font-mono text-[10px] text-white/22">
            {scenarios.length} {scenarios.length === 1 ? "future" : "futures"}
          </span>

          {/* Scenario type legend */}
          <div className="hidden items-center gap-3 sm:flex ml-2">
            {(["OPTIMISTIC", "BASELINE", "ADVERSE"] as const).map((t) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: scenarioColor(t) }} />
                <span className="font-mono text-[9px] text-white/30">{SCENARIO_LABEL[t]}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {compareIds.size >= 2 && (
            <button
              onClick={() => setShowCompare((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                showCompare ? "border-white/20 bg-white/[0.07] text-white/80" : "border-white/[0.08] text-white/40 hover:text-white/70"
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              Compare {compareIds.size}
            </button>
          )}
          <button
            onClick={() => setShowMinimap((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
              showMinimap ? "border-white/20 bg-white/[0.07] text-white/70" : "border-white/[0.07] text-white/30 hover:text-white/55"
            }`}
          >
            Map
          </button>
        </div>
      </div>

      {/* ── Canvas + floating inspector ─────────────────────────────────── */}
      <div className="relative min-h-0 flex-1">

        {/* ReactFlow canvas — full area */}
        <div className="hidden h-full w-full sm:block">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            fitViewOptions={{ padding: 0.22 }}
            minZoom={0.3}
            maxZoom={1.8}
            onNodeClick={(_, node) => {
              if (node.id === ROOT_ID) selectScenario(null);
              else selectScenario(node.id === selectedId ? null : node.id);
            }}
            onPaneClick={() => selectScenario(null)}
            proOptions={{ hideAttribution: true }}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
          >
            <Background variant={BackgroundVariant.Dots} gap={36} size={1} color="rgba(255,255,255,0.04)" />
            <Controls showInteractive={false} />
            {showMinimap && (
              <MiniMap
                nodeColor={(n) => {
                  if (n.id === ROOT_ID) return "#333";
                  const d = n.data as ScenarioNodeData;
                  return scenarioColorAlpha(d.scenario.scenarioType, 0.5);
                }}
                maskColor="rgba(0,0,0,0.6)"
                style={{ background: "#0A0A0A", border: "1px solid rgba(255,255,255,0.08)" }}
              />
            )}
          </ReactFlow>
        </div>

        {/* Mobile vertical list */}
        <div className="h-full overflow-y-auto px-4 py-5 sm:hidden">
          <div className="space-y-2">
            {scenarios.map((s) => {
              const c = scenarioColor(s.scenarioType);
              const active = selectedId === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => selectScenario(active ? null : s.id)}
                  className="w-full overflow-hidden rounded-xl border text-left transition-all"
                  style={{
                    borderColor: active ? c : "rgba(255,255,255,0.08)",
                    background: active ? scenarioColorAlpha(s.scenarioType, 0.06) : "#0C0C0C",
                  }}
                >
                  <div className="h-[2px]" style={{ background: active ? c : scenarioColorAlpha(s.scenarioType, 0.3) }} />
                  <div className="px-4 py-3">
                    <span className="font-mono text-[9.5px] uppercase tracking-[0.14em]" style={{ color: scenarioColorAlpha(s.scenarioType, 0.7) }}>
                      {SCENARIO_LABEL[s.scenarioType] ?? s.scenarioType}
                    </span>
                    <p className="mt-1 text-[13.5px] font-medium text-white/90">{s.name}</p>
                    {s.outcomes?.measurable && s.outcomes.totals?.totalProfit != null && (
                      <p className="mt-1 font-mono text-[11px]" style={{ color: scenarioColorAlpha(s.scenarioType, 0.6) }}>
                        {formatMoney(s.outcomes.totals.totalProfit)}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Floating scenario inspector ─────────────────────────────── */}
        <AnimatePresence>
          {selected && (
            <motion.div
              key={selected.id}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.25, ease: ORACLE_EASE }}
              className={`absolute right-4 top-4 z-20 overflow-hidden rounded-2xl border bg-[#0A0A0A] shadow-2xl ${
                inspectorMax ? "bottom-4 left-4 w-auto" : "w-[320px]"
              }`}
              style={{ borderColor: scenarioColorAlpha(selected.scenarioType, 0.3) }}
            >
              {/* Inspector top accent */}
              <div className="h-[2px]" style={{ background: selectedColor }} />

              {/* Inspector header */}
              <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-white/[0.06]">
                <div className="min-w-0">
                  <span
                    className="font-mono text-[9.5px] uppercase tracking-[0.14em]"
                    style={{ color: scenarioColorAlpha(selected.scenarioType, 0.75) }}
                  >
                    {SCENARIO_LABEL[selected.scenarioType] ?? selected.scenarioType}
                  </span>
                  <h3 className="mt-0.5 font-serif text-[19px] leading-tight text-white">
                    {selected.name}
                  </h3>
                </div>
                <div className="flex shrink-0 items-center gap-1 pt-0.5">
                  <button
                    onClick={() => setInspectorMax((v) => !v)}
                    className="rounded-md p-1.5 text-white/25 hover:bg-white/[0.05] hover:text-white/60"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => selectScenario(null)}
                    className="rounded-md p-1.5 text-white/25 hover:bg-white/[0.05] hover:text-white/60"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Inspector body */}
              <div className={`space-y-5 overflow-y-auto px-5 py-4 ${inspectorMax ? "max-h-none" : "max-h-[480px]"}`}>

                {/* Description */}
                <p className="text-[13px] leading-[1.75] text-white/60">
                  {selected.description}
                </p>

                {/* Outcomes */}
                {selected.outcomes?.measurable && selected.outcomes.totals ? (
                  <div>
                    <p className="mb-2.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/30">
                      Simulated outcomes
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ["Revenue",     selected.outcomes.totals.totalRevenue],
                        ["Costs",       selected.outcomes.totals.totalCosts],
                        ["Profit",      selected.outcomes.totals.totalProfit],
                        ["Subscribers", selected.outcomes.totals.finalSubscribers],
                      ] as [string, number | undefined | null][]).map(([k, v]) => v != null && (
                        <div key={k} className="rounded-lg bg-white/[0.03] px-3 py-2.5">
                          <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/30">{k}</p>
                          <p className="mt-0.5 font-mono text-[13px] text-white/85">{formatMoney(v)}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/[0.07] px-4 py-3 font-mono text-[10px] uppercase tracking-[0.1em] text-white/25">
                    Qualitative branch — no deterministic inputs
                  </div>
                )}

                {/* Key assumptions */}
                {selected.assumptions && Object.keys(selected.assumptions).length > 0 && (
                  <div>
                    <p className="mb-2.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/30">
                      Key assumptions
                    </p>
                    <div className="space-y-1.5">
                      {Object.entries(selected.assumptions).map(([k, v]) => (
                        <div key={k} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-white/[0.02]">
                          <span className="text-[12.5px] text-white/55">{k.replace(/_/g, " ")}</span>
                          <span className="font-mono text-[11.5px] text-white/75">{String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Risks */}
                {Array.isArray(selected.risks) && selected.risks.length > 0 && (
                  <div>
                    <p className="mb-2.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/30">
                      Scenario risks
                    </p>
                    <div className="space-y-2">
                      {selected.risks.slice(0, 4).map((r, i) => (
                        <div key={i} className="flex gap-3 text-[12.5px] leading-relaxed text-white/55">
                          <span className="mt-[8px] h-1 w-1 shrink-0 rounded-full" style={{ background: scenarioColorAlpha(selected.scenarioType, 0.5) }} />
                          {r}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Agent perspectives on this future */}
                <div>
                  <p className="mb-2.5 font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/30">
                    Agent perspectives
                  </p>
                  {perspectivesLoading && !perspectives ? (
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/25">
                      Agents are weighing this future…
                    </p>
                  ) : perspectives && perspectives.perspectives.length > 0 ? (
                    <div className="space-y-2.5">
                      {perspectives.perspectives.map((p) => (
                        <div key={p.agent} className="flex gap-3">
                          <AgentGlyph
                            agentType={p.agent}
                            size={18}
                            completed
                            className="mt-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-white/35">
                              {AGENT_META[p.agent]?.label ?? p.agent.replace(/_/g, " ")}
                            </p>
                            <p className="mt-0.5 text-[12.5px] leading-relaxed text-white/60">
                              {p.take}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[12px] text-white/30">
                      Perspectives unavailable for this branch.
                    </p>
                  )}
                </div>

                {/* Compare toggle */}
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.07] px-3.5 py-2.5">
                  <span className="text-[12.5px] text-white/55">Include in comparison</span>
                  <div
                    onClick={() => toggleCompare(selected.id)}
                    className={`relative h-5 w-9 cursor-pointer rounded-full transition-colors ${
                      compareIds.has(selected.id) ? "bg-white/20" : "bg-white/[0.07]"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                        compareIds.has(selected.id) ? "left-[18px]" : "left-0.5"
                      }`}
                    />
                  </div>
                </label>

                {/* Branch creator */}
                <div className="border-t border-white/[0.06] pt-4">
                  <button
                    type="button"
                    onClick={() => setBranchOpen((o) => !o)}
                    className="flex w-full items-center justify-between text-left transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <GitBranch className="h-3.5 w-3.5" style={{ color: scenarioColorAlpha(selected.scenarioType, 0.6) }} />
                      <span className="text-[13px] text-white/70">Branch from this future</span>
                    </div>
                    <span className="text-white/30">{branchOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}</span>
                  </button>

                  <AnimatePresence initial={false}>
                    {branchOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: ORACLE_EASE }}
                        className="overflow-hidden"
                      >
                        <div className="mt-4 space-y-3">
                          <div>
                            <label className="mb-1 block font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/30">Branch name</label>
                            <input
                              value={branchName}
                              onChange={(e) => setBranchName(e.target.value)}
                              placeholder={`Alternative to ${selected.name}`}
                              className="w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[13px] text-white placeholder:text-white/22 focus:border-white/18 focus:outline-none"
                            />
                          </div>

                          {Object.keys(branchVars).length > 0 && (
                            <div>
                              <label className="mb-1.5 block font-mono text-[9.5px] uppercase tracking-[0.12em] text-white/30">
                                Change assumptions
                              </label>
                              <div className="grid grid-cols-2 gap-1.5">
                                {Object.keys(branchVars).map((k) => (
                                  <div key={k}>
                                    <p className="mb-1 truncate font-mono text-[9px] uppercase tracking-[0.1em] text-white/22">{k.replace(/_/g, " ")}</p>
                                    <input
                                      value={branchVars[k]}
                                      onChange={(e) => setBranchVars({ ...branchVars, [k]: e.target.value })}
                                      inputMode="decimal"
                                      className="w-full rounded-md border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5 font-mono text-[11.5px] text-white focus:border-white/15 focus:outline-none"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {branchErr && (
                            <p className="font-mono text-[10.5px] text-white/55">{branchErr}</p>
                          )}

                          <button
                            type="button"
                            onClick={createBranch}
                            disabled={branching}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white py-2.5 text-[12.5px] font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-30"
                          >
                            {branching ? "Simulating…" : "Create branch"}
                            {!branching && <ArrowRight className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Compare panel ─────────────────────────────────────────────────── */}
      <AnimatePresence>
        {showCompare && compare && compare.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: ORACLE_EASE }}
            className="shrink-0 overflow-hidden border-t border-white/[0.06]"
          >
            <div className="overflow-x-auto bg-[#060606] px-5 py-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Scale className="h-3.5 w-3.5 text-white/35" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-white/40">
                    Scenario comparison
                  </span>
                </div>
                <span className="font-mono text-[9px] text-white/20">
                  Deterministic simulation estimates — not forecasts
                </span>
              </div>
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-white/[0.06]">
                    <th className="pb-2.5 pr-5 text-left font-mono text-[9px] uppercase tracking-[0.14em] text-white/25">Scenario</th>
                    <th className="pb-2.5 pr-5 text-right font-mono text-[9px] uppercase tracking-[0.14em] text-white/25">Revenue</th>
                    <th className="pb-2.5 pr-5 text-right font-mono text-[9px] uppercase tracking-[0.14em] text-white/25">Profit</th>
                    <th className="pb-2.5 pr-5 text-right font-mono text-[9px] uppercase tracking-[0.14em] text-white/25">Trend</th>
                    <th className="pb-2.5 pr-5 text-right font-mono text-[9px] uppercase tracking-[0.14em] text-white/25">Subscribers</th>
                    <th className="pb-2.5 text-right font-mono text-[9px] uppercase tracking-[0.14em] text-white/25">Break-even</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {compare.map((c) => {
                    const color = scenarioColor(c.scenarioType);
                    return (
                      <tr key={c.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-5">
                          <div className="flex items-center gap-2">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />
                            <span className="text-white/80">{c.name}</span>
                          </div>
                        </td>
                        {c.measurable && c.metrics ? (
                          <>
                            <td className="py-3 pr-5 text-right font-mono text-[11.5px] text-white/55">{formatMoney(c.metrics.totalRevenue)}</td>
                            <td className="py-3 pr-5 text-right font-mono text-[11.5px]" style={{ color: scenarioColorAlpha(c.scenarioType, 0.75) }}>{formatMoney(c.metrics.totalProfit)}</td>
                            <td className="py-3 pr-5 text-right"><Sparkline values={c.monthlyProfit} color={color} /></td>
                            <td className="py-3 pr-5 text-right font-mono text-[11.5px] text-white/55">{formatMoney(c.metrics.finalSubscribers)}</td>
                            <td className="py-3 text-right font-mono text-[11.5px] text-white/55">{c.metrics.breakEvenMonth ?? "—"}</td>
                          </>
                        ) : (
                          <td colSpan={5} className="py-3 font-mono text-[9.5px] uppercase tracking-[0.1em] text-white/22">
                            Qualitative — no measurable inputs
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
