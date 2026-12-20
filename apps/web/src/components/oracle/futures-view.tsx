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
import { Badge, Button, Input, Label } from "@/components/ui";
import { formatMoney, type CompareRow, type Scenario } from "@/lib/oracle";
import { ORACLE_EASE } from "./motion-primitives";
import { GitBranch, Scale, Check, X } from "lucide-react";

const ROOT_ID = "__ORACLE_ROOT__";
const NODE_W = 248;
const NODE_H = 104;
const SIM_KEYS = [
  "initialSubscribers",
  "monthlyPrice",
  "monthlyChurnRate",
  "monthlyGrowthRate",
  "operatingCosts",
  "upfrontInvestment",
  "months",
] as const;

interface RootNodeData extends Record<string, unknown> {
  label: string;
}

const DecisionRootNode = memo(function DecisionRootNode({ data }: NodeProps) {
  const d = data as RootNodeData;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.45, ease: ORACLE_EASE }}
      className="relative flex w-[210px] flex-col justify-center rounded-2xl bg-[#161616] px-5 py-4 ring-1 ring-white/25"
    >
      <Handle type="source" position={Position.Right} className="!opacity-0" />
      <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-white/50">
        Decision Root
      </span>
      <span className="mt-1.5 line-clamp-2 font-serif text-[17px] leading-snug text-white">
        {d.label}
      </span>
    </motion.div>
  );
});

interface ScenarioNodeData extends Record<string, unknown> {
  scenario: Scenario;
  isOnSelectedPath: boolean;
  dimmed: boolean;
  inCompare: boolean;
  enterDelay: number;
}

const ScenarioNode = memo(function ScenarioNode({ data, selected }: NodeProps) {
  const d = data as ScenarioNodeData;
  const s = d.scenario;
  const measurable = s.outcomes?.measurable === true;
  const profit = s.outcomes?.totals?.totalProfit;

  const surfaceStyle = selected
    ? "bg-[#1C1C1C] ring-1 ring-white/60"
    : d.isOnSelectedPath
      ? "bg-[#151515] ring-1 ring-white/25"
      : "bg-[#0D0D0D] hover:bg-[#141414]";

  return (
    <motion.div
      initial={{ opacity: 0, x: -12, scale: 0.96 }}
      animate={{ opacity: d.dimmed ? 0.25 : 1, x: 0, scale: selected ? 1.03 : 1 }}
      transition={{ duration: 0.45, delay: d.enterDelay, ease: ORACLE_EASE }}
      className={`group relative cursor-pointer rounded-2xl px-4 py-3.5 transition-colors duration-200 ${surfaceStyle}`}
      style={{ width: NODE_W }}
    >
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <Handle type="source" position={Position.Right} className="!opacity-0" />

      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
          {s.scenarioType}
        </span>
        {d.inCompare && (
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-white/50 px-1 py-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-white">
            <Check className="h-2 w-2" /> cmp
          </span>
        )}
      </div>

      <div className="mt-1.5 truncate text-[13px] font-medium text-foreground">
        {s.name}
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 font-mono text-[10px]">
        {measurable ? (
          <>
            <span className="text-muted">EST. PROFIT</span>
            <span className="text-white">
              {profit != null ? formatMoney(profit) : "simulated"}
            </span>
          </>
        ) : (
          <span className="uppercase tracking-[0.1em] text-muted">
            Qualitative branch
          </span>
        )}
      </div>
    </motion.div>
  );
});

interface BranchEdgeData extends Record<string, unknown> {
  onPath: boolean;
  dimmed: boolean;
  dashed: boolean;
}

const BranchEdge = memo(function BranchEdge(props: EdgeProps) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data } = props;
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  });
  const d = (data ?? {}) as BranchEdgeData;
  const stroke = d.dimmed
    ? "rgba(255,255,255,0.06)"
    : d.onPath
      ? "#FFFFFF"
      : "rgba(255,255,255,0.24)";

  return (
    <g>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke,
          strokeWidth: d.onPath ? 1.75 : 1,
          strokeDasharray: d.dashed ? "4 4" : undefined,
        }}
      />
      {d.onPath && !d.dimmed && (
        <circle r="2" fill="#FFFFFF">
          <animateMotion dur="2.2s" repeatCount="indefinite" path={edgePath} />
        </circle>
      )}
    </g>
  );
});

const nodeTypes = { root: DecisionRootNode, scenario: ScenarioNode };
const edgeTypes = { branch: BranchEdge };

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

function buildTreeLayout(
  scenarios: Scenario[],
  decisionTitle: string,
  selectedId: string | null,
  compareIds: Set<string>
) {
  const byId = new Map(scenarios.map((s) => [s.id, s]));
  const depth = new Map<string, number>();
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

  const nodes: Node[] = [
    {
      id: ROOT_ID,
      type: "root",
      position: { x: 0, y: -40 },
      data: { label: decisionTitle },
      draggable: false,
    },
  ];
  const edges: Edge[] = [];

  for (const [d, layer] of layers) {
    const gapY = NODE_H + 38;
    const offsetY = (-(layer.length - 1) * gapY) / 2 - 40;
    layer.forEach((s, i) => {
      const parentId =
        s.parentScenarioId && byId.has(s.parentScenarioId) ? s.parentScenarioId : ROOT_ID;
      const onPath = activePath.has(s.id);
      const dimmed = !!selectedId && !onPath;
      const edgeOnPath = onPath && activePath.has(parentId);
      const dashed = s.scenarioType === "ADVERSE" || s.outcomes?.measurable === false;

      nodes.push({
        id: s.id,
        type: "scenario",
        position: { x: d * 320 - 20, y: offsetY + i * gapY },
        data: {
          scenario: s,
          isOnSelectedPath: onPath,
          dimmed,
          inCompare: compareIds.has(s.id),
          enterDelay: d * 0.14 + i * 0.05,
        } satisfies ScenarioNodeData,
      });

      edges.push({
        id: `${parentId}->${s.id}`,
        source: parentId,
        target: s.id,
        type: "branch",
        data: {
          onPath: edgeOnPath,
          dimmed: !!selectedId && !edgeOnPath,
          dashed,
        } satisfies BranchEdgeData,
      });
    });
  }

  return { nodes, edges };
}

export function FuturesView({
  analysisId,
  decisionTitle = "Decision",
}: {
  analysisId: string;
  decisionTitle?: string;
}) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<Set<string>>(new Set());
  const [branchName, setBranchName] = useState("");
  const [branchVars, setBranchVars] = useState<Record<string, string>>({});
  const [branchOpen, setBranchOpen] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [branching, setBranching] = useState(false);

  const { data: scenarios, isLoading } = useQuery({
    queryKey: ["scenarios", analysisId],
    queryFn: () => api.get<Scenario[]>(`/analyses/${analysisId}/scenarios`),
  });

  const { data: compare, isFetching: comparing } = useQuery({
    queryKey: ["compare", analysisId, [...compareIds].sort().join(",")],
    queryFn: () =>
      api.post<CompareRow[]>(`/analyses/${analysisId}/compare`, {
        scenarioIds: [...compareIds],
      }),
    enabled: compareIds.size >= 2,
  });

  const { nodes, edges } = useMemo(
    () => buildTreeLayout(scenarios ?? [], decisionTitle, selectedId, compareIds),
    [scenarios, decisionTitle, selectedId, compareIds]
  );

  const selected = (scenarios ?? []).find((s) => s.id === selectedId) ?? null;

  const toggleCompare = (sid: string) => {
    setCompareIds((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else if (next.size < 5) next.add(sid);
      return next;
    });
  };

  const selectScenario = (sid: string | null) => {
    setSelectedId(sid);
    setBranchOpen(false);
    setBranchError(null);
    if (sid) {
      const s = (scenarios ?? []).find((x) => x.id === sid);
      const vars = (s?.variables ?? {}) as Record<string, unknown>;
      const initial: Record<string, string> = {};
      for (const k of SIM_KEYS) {
        if (typeof vars[k] === "number") initial[k] = String(vars[k]);
      }
      setBranchVars(initial);
      setBranchName("");
    }
  };

  const createBranch = async () => {
    if (!selected) return;
    setBranching(true);
    setBranchError(null);
    try {
      const variables: Record<string, unknown> = {};
      const parentVars = (selected.variables ?? {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(branchVars)) {
        const n = Number(v);
        if (v.trim() !== "" && Number.isFinite(n) && n !== parentVars[k]) {
          variables[k] = n;
        }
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
      setBranchError(e instanceof Error ? e.message : "Branch failed");
    } finally {
      setBranching(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-96 items-center justify-center font-mono text-[11px] uppercase tracking-[0.16em] text-muted">
        Mapping possible futures…
      </div>
    );
  }

  if (!scenarios || scenarios.length === 0) {
    return (
      <div className="flex h-96 items-center justify-center rounded-sm border border-dashed border-border bg-background-2/40 px-6 text-center font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
        No scenarios yet — the Simulator branches possible futures after the verdict.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-5">
      {/* Header bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="oracle-meta mb-1.5">MULTIVERSE / SCENARIO EXPLORER</div>
          <p className="max-w-2xl text-sm text-secondary">
            Explore branching futures derived from the decision. Select a path to inspect
            assumptions, modify variables, and branch new simulations from any node.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="neutral">{scenarios.length} branches</Badge>
          {compareIds.size >= 2 && (
            <Button
              variant="secondary"
              className="px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em]"
              disabled={comparing}
              onClick={() =>
                queryClient.invalidateQueries({ queryKey: ["compare", analysisId] })
              }
            >
              <Scale className="h-3 w-3" />
              {comparing ? "Comparing…" : `Compare ${compareIds.size}`}
            </Button>
          )}
        </div>
      </div>

      {/* Main spatial canvas + contextual inspector */}
      <div className="grid flex-1 gap-6 lg:grid-cols-12">
        <div
          className="relative overflow-hidden rounded-2xl bg-[#070707] lg:col-span-8"
          style={{ minHeight: 460 }}
        >
          {/* Legend */}
          <div className="pointer-events-none absolute left-3.5 top-3.5 z-10 flex items-center gap-4 border border-border/80 bg-[#080808]/90 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-px w-4 bg-white" /> Selected path
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-px w-4 bg-white/30" /> Alternative
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-px w-4 border-t border-dashed border-white/50" /> Uncertain / Adverse
            </span>
          </div>

          <div className="hidden h-full w-full sm:block">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.35}
              maxZoom={1.5}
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
              <Background
                variant={BackgroundVariant.Dots}
                gap={32}
                size={1}
                color="rgba(255,255,255,0.05)"
              />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>

          {/* Mobile vertical branching list */}
          <div className="h-full space-y-2 overflow-y-auto p-4 pt-12 sm:hidden">
            {scenarios.map((s) => {
              const active = selectedId === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => selectScenario(active ? null : s.id)}
                  className={`w-full border px-3.5 py-3 text-left transition-colors ${
                    active ? "border-white bg-surface" : "border-border bg-background-2"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                      {s.scenarioType}
                    </span>
                    <span className="font-mono text-[10px] text-white">
                      {s.outcomes?.totals?.totalProfit != null
                        ? formatMoney(s.outcomes.totals.totalProfit)
                        : "qualitative"}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-foreground">{s.name}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scenario Inspector */}
        <div className="rounded-2xl bg-[#0B0B0B] p-6 lg:col-span-4">
          <AnimatePresence mode="wait">
            {selected ? (
              <motion.div
                key={selected.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25, ease: ORACLE_EASE }}
                className="space-y-5 text-sm"
              >
                <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <Badge tone="neutral">{selected.scenarioType}</Badge>
                    <h3 className="mt-2 font-serif text-2xl leading-tight text-white">
                      {selected.name}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-secondary">
                      {selected.description}
                    </p>
                  </div>
                  <button
                    onClick={() => selectScenario(null)}
                    className="text-muted transition hover:text-white"
                    aria-label="Close inspector"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Deterministic simulation outcomes */}
                {selected.outcomes?.measurable && selected.outcomes.totals ? (
                  <div>
                    <div className="oracle-meta mb-2.5">
                      Simulated outcome (deterministic)
                    </div>
                    <dl className="grid grid-cols-2 gap-px border border-border bg-border font-mono text-xs">
                      {(
                        [
                          ["Revenue", selected.outcomes.totals.totalRevenue],
                          ["Costs", selected.outcomes.totals.totalCosts],
                          ["Profit", selected.outcomes.totals.totalProfit],
                          ["Subscribers", selected.outcomes.totals.finalSubscribers],
                        ] as const
                      ).map(([k, v]) => (
                        <div key={k} className="bg-[#0C0C0C] px-3 py-2">
                          <dt className="text-[9px] uppercase tracking-[0.12em] text-muted">
                            {k}
                          </dt>
                          <dd className="mt-0.5 text-[13px] text-white">
                            {v == null ? "—" : formatMoney(v)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ) : (
                  <p className="border border-dashed border-border px-3 py-2.5 text-xs text-secondary">
                    Qualitative branch — insufficient structured parameters for deterministic
                    simulation.
                  </p>
                )}

                {selected.variables && Object.keys(selected.variables).length > 0 && (
                  <div>
                    <div className="oracle-meta mb-2">Assumptions &amp; variables</div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(selected.variables).map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded-[2px] border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-secondary"
                        >
                          {k}: <span className="text-foreground">{String(v)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {Array.isArray(selected.risks) && selected.risks.length > 0 && (
                  <div>
                    <div className="oracle-meta mb-2">Key risks</div>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-secondary">
                      {selected.risks.slice(0, 4).map((r, i) => (
                        <li key={i} className="flex gap-2">
                          <span className="mt-[7px] h-px w-2.5 shrink-0 bg-border-strong" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2 border-t border-border pt-4 font-mono text-[10px] uppercase tracking-[0.14em] text-secondary">
                  <input
                    type="checkbox"
                    className="accent-white"
                    checked={compareIds.has(selected.id)}
                    onChange={() => toggleCompare(selected.id)}
                  />
                  Include in comparison
                </label>

                <div className="border-t border-border pt-4">
                  <button
                    type="button"
                    onClick={() => setBranchOpen((o) => !o)}
                    className="flex w-full items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-white transition hover:text-secondary"
                  >
                    <span className="flex items-center gap-1.5">
                      <GitBranch className="h-3.5 w-3.5" />
                      Branch from this future
                    </span>
                    <span>{branchOpen ? "−" : "+"}</span>
                  </button>

                  <AnimatePresence initial={false}>
                    {branchOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.24, ease: ORACLE_EASE }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3 space-y-3">
                          <div>
                            <Label>Branch name</Label>
                            <Input
                              value={branchName}
                              onChange={(e) => setBranchName(e.target.value)}
                              placeholder={`Alternative to ${selected.name}`}
                            />
                          </div>
                          {Object.keys(branchVars).length > 0 && (
                            <div className="grid grid-cols-2 gap-2">
                              {Object.keys(branchVars).map((k) => (
                                <div key={k}>
                                  <Label className="truncate text-[9px] text-muted">
                                    {k}
                                  </Label>
                                  <Input
                                    value={branchVars[k]}
                                    onChange={(e) =>
                                      setBranchVars({
                                        ...branchVars,
                                        [k]: e.target.value,
                                      })
                                    }
                                    className="font-mono text-xs"
                                    inputMode="decimal"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                          {branchError && (
                            <p className="font-mono text-[10px] text-foreground">
                              {branchError}
                            </p>
                          )}
                          <Button
                            className="w-full font-mono text-[10px] uppercase tracking-[0.16em]"
                            onClick={createBranch}
                            disabled={branching}
                          >
                            {branching ? "Simulating branch…" : "Create & simulate branch"}
                          </Button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex h-full min-h-[260px] flex-col items-center justify-center text-center"
              >
                <GitBranch className="h-5 w-5 text-muted" />
                <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-secondary">
                  Select a future
                </p>
                <p className="mt-1.5 max-w-[220px] text-xs leading-relaxed text-muted">
                  Click any branch node to inspect its assumptions, outcomes, or spawn a
                  modified scenario.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Side-by-side comparison */}
      {compare && compare.length > 0 && <CompareTable rows={compare} />}
    </div>
  );
}

function MiniSparkline({ values }: { values: number[] | null }) {
  if (!values || values.length < 2) return <span className="text-muted">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 72;
  const h = 20;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 2) - 1;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="inline-block" aria-hidden>
      <polyline fill="none" stroke="#FFFFFF" strokeWidth="1.2" points={pts} />
    </svg>
  );
}

function CompareTable({ rows }: { rows: CompareRow[] }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: ORACLE_EASE }}
      className="rounded-sm border border-border bg-background-2 p-5"
    >
      <div className="mb-4 flex items-center justify-between">
        <span className="oracle-meta flex items-center gap-2 text-white">
          <Scale className="h-3.5 w-3.5" /> Scenario comparison
        </span>
        <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
          Deterministic estimates — not forecasts
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
              <th className="pb-2.5 pr-4">Scenario</th>
              <th className="pb-2.5 pr-4">Type</th>
              <th className="pb-2.5 pr-4 text-right">Revenue</th>
              <th className="pb-2.5 pr-4 text-right">Costs</th>
              <th className="pb-2.5 pr-4 text-right">Profit</th>
              <th className="pb-2.5 pr-4 text-right">Trend</th>
              <th className="pb-2.5 pr-4 text-right">Subs</th>
              <th className="pb-2.5 pr-4 text-right">Break-even</th>
              <th className="pb-2.5 text-right">Risks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-surface/40">
                <td className="py-3 pr-4 font-medium text-foreground">{c.name}</td>
                <td className="py-3 pr-4">
                  <Badge tone="neutral">{c.scenarioType}</Badge>
                </td>
                {c.measurable && c.metrics ? (
                  <>
                    <td className="py-3 pr-4 text-right font-mono text-xs text-secondary">
                      {formatMoney(c.metrics.totalRevenue)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs text-secondary">
                      {formatMoney(c.metrics.totalCosts)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs text-white">
                      {formatMoney(c.metrics.totalProfit)}
                    </td>
                    <td className="py-3 pr-4 text-right">
                      <MiniSparkline values={c.monthlyProfit} />
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs text-secondary">
                      {formatMoney(c.metrics.finalSubscribers)}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono text-xs text-secondary">
                      {c.metrics.breakEvenMonth ?? "—"}
                    </td>
                  </>
                ) : (
                  <td colSpan={6} className="py-3 pr-4 font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                    Qualitative — no measurable inputs
                  </td>
                )}
                <td className="py-3 text-right font-mono text-xs text-secondary">
                  {c.riskCount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.div>
  );
}
