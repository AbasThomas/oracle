"use client";

import {
  createContext,
  forwardRef,
  memo,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  getBezierPath,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useReducedMotion } from "motion/react";
import { Plus } from "lucide-react";
import {
  DRAFT,
  isCalculated,
  layout,
  LINEAGE,
  horizonOf,
  months,
  neighbour,
  NODE_W,
  pathTo,
  profitWords,
  ROOT,
  type FutureTree,
  type Lineage,
} from "@/lib/futures";
import styles from "./futures.module.css";

const NODE_H = 120;
/** Distance from the top of a node to its line. Every connection meets it there. */
const RAIL = 14;
const GROW_MS = 700;

type State = "selected" | "path" | "dim" | "rest";

interface FutureData extends Record<string, unknown> {
  id: string;
  name: string;
  description: string;
  label: string;
  outcome: string;
  lineage: Lineage;
  origin: string;
  state: State;
  /** 0 to 1 along the line, while its timeline is being explored. */
  progress: number | null;
  /** Place in the comparison, while picking. */
  picked: number | null;
  picking: boolean;
  canGrow: boolean;
  growing: boolean;
  tabbable: boolean;
}

interface Actions {
  select: (id: string) => void;
  grow: (id: string) => void;
}
const MapActions = createContext<Actions>({ select: () => undefined, grow: () => undefined });

/** Nodes are rebuilt on every frame of a move; only redraw one whose content changed. */
const sameData = (a: NodeProps, b: NodeProps) => {
  const x = a.data as Record<string, unknown>;
  const y = b.data as Record<string, unknown>;
  return Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => x[k] === y[k]);
};

const Ends = () => (
  <>
    <Handle type="target" position={Position.Left} style={{ top: RAIL, left: 0 }} isConnectable={false} />
    <Handle type="source" position={Position.Right} style={{ top: RAIL, right: 0 }} isConnectable={false} />
  </>
);

const FutureNode = memo(function FutureNode({ data }: NodeProps) {
  const d = data as FutureData;
  const { select, grow } = useContext(MapActions);
  return (
    <div style={{ width: NODE_W, "--lineage": LINEAGE[d.lineage].color } as CSSProperties}>
      <Ends />
      <button
        type="button"
        data-future={d.id}
        data-state={d.state}
        data-origin={d.origin}
        tabIndex={d.tabbable ? 0 : -1}
        aria-pressed={d.picking ? d.picked !== null : d.state === "selected"}
        aria-label={`${d.name}. ${d.label}. ${d.outcome}.`}
        onClick={() => select(d.id)}
        className={`${styles.future} nodrag nopan`}
      >
        <span className={styles.rail} aria-hidden>
          <span className={styles.start} />
          {d.progress !== null && <span className={styles.now} style={{ left: `${d.progress * 100}%` }} />}
          {d.picking && (
            <span className={styles.pick} {...(d.picked !== null ? { "data-on": "" } : {})}>
              {d.picked !== null ? d.picked + 1 : ""}
            </span>
          )}
        </span>
        <span className={styles.words}>
          <span className="block text-sm leading-tight" style={{ color: LINEAGE[d.lineage].color }}>
            {d.label}
          </span>
          <span className="mt-0.5 line-clamp-2 text-lg font-medium leading-[1.2]">{d.name}</span>
          <span className="mt-1 line-clamp-1 text-sm leading-snug text-secondary">{d.description}</span>
          <span className="mt-1 block text-sm leading-snug">{d.outcome}</span>
        </span>
      </button>
      {d.canGrow && (
        <button
          type="button"
          className={`${styles.grow} nodrag nopan`}
          onClick={() => grow(d.id)}
          disabled={d.growing}
          aria-label={`Open ${d.name} into narrower futures`}
          title="Open into narrower futures"
        >
          <Plus aria-hidden className={`h-4 w-4 ${d.growing ? "animate-spin" : ""}`} />
        </button>
      )}
    </div>
  );
}, sameData);

interface DraftData extends Record<string, unknown> {
  lineage: Lineage;
  name: string;
  running: boolean;
  calculated: boolean;
}
const DraftNode = memo(function DraftNode({ data }: NodeProps) {
  const d = data as DraftData;
  return (
    <div
      className={styles.waiting}
      style={{ width: NODE_W, "--lineage": LINEAGE[d.lineage].color } as CSSProperties}
      {...(d.running ? { "data-running": "" } : {})}
    >
      <Ends />
      <span className={styles.rail} aria-hidden />
      <span className="line-clamp-2 text-lg font-medium leading-[1.2]">{d.name}</span>
      <span className="mt-1 block text-sm text-secondary">{d.running ? "Working on it" : d.calculated ? "Not simulated yet" : "Not created yet"}</span>
    </div>
  );
}, sameData);

interface RootData extends Record<string, unknown> {
  title: string;
  verdict: string | null;
  selected: boolean;
  tabbable: boolean;
}
const RootNode = memo(function RootNode({ data }: NodeProps) {
  const d = data as RootData;
  const { select } = useContext(MapActions);
  return (
    <div style={{ width: NODE_W }}>
      <Ends />
      <button
        type="button"
        data-future={ROOT}
        tabIndex={d.tabbable ? 0 : -1}
        aria-pressed={d.selected}
        aria-label={`Your decision: ${d.title}. ${d.verdict ?? ""}`}
        onClick={() => select(ROOT)}
        className="nodrag nopan block w-full text-left"
      >
        <span aria-hidden className="relative block h-7">
          <span className={`absolute inset-x-0 bg-[#F5F5F5] ${d.selected ? "top-[11px] h-1.5" : "top-3 h-1"}`} />
          <span className="absolute left-0 top-1 h-5 w-5 bg-[#F5F5F5]" />
        </span>
        <span className="block text-sm text-secondary">Your decision</span>
        <span className="mt-0.5 line-clamp-3 text-lg font-semibold leading-[1.18]">
          {d.title}
        </span>
        {d.verdict && <span className="mt-1.5 block text-sm">{d.verdict}</span>}
      </button>
    </div>
  );
}, sameData);

interface PathData extends Record<string, unknown> {
  color: string;
  state: "lit" | "dim" | "rest" | "draft";
  /** How far down the lit path, so it lights up from the root outwards. */
  order: number;
}
const PathEdge = memo(function PathEdge(props: EdgeProps) {
  const d = props.data as PathData;
  const [path] = getBezierPath(props);
  return (
    <g fill="none" stroke={d.color} strokeWidth={2}>
      <path d={path} strokeOpacity={d.state === "dim" ? 0.16 : 0.5} strokeDasharray={d.state === "draft" ? "5 5" : undefined} />
      {d.state === "lit" && (
        <path d={path} pathLength={1} strokeWidth={3.5} className={styles.lit} style={{ "--delay": `${d.order * 160}ms` } as CSSProperties} />
      )}
    </g>
  );
});

const nodeTypes = { root: RootNode, future: FutureNode, draft: DraftNode };
const edgeTypes = { path: PathEdge };

type Spots = Map<string, { x: number; y: number }>;

/**
 * Moves everything to its place in the layout. Something new starts at the end
 * of the line it grew from, so a branch is seen leaving its parent.
 */
function useGrowth(target: Spots, parentOf: (id: string) => string | null, still: boolean): Spots {
  const [spots, setSpots] = useState<Spots>(target);
  const current = useRef<Spots>(target);
  const parent = useRef(parentOf);
  parent.current = parentOf;

  useEffect(() => {
    const show = (s: Spots) => {
      current.current = s;
      setSpots(s);
    };
    const from: Spots = new Map();
    let moving = false;
    for (const [id, to] of target) {
      const p = parent.current(id);
      // A simulated branch takes over from the draft it was.
      const draft = !target.has(DRAFT) && !current.current.has(id) ? current.current.get(DRAFT) : undefined;
      const start = current.current.get(id) ?? draft ?? (p ? current.current.get(p) : undefined) ?? to;
      from.set(id, start);
      if (start.x !== to.x || start.y !== to.y) moving = true;
    }
    if (!moving || still) {
      show(target);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - began) / GROW_MS);
      const e = 1 - (1 - t) ** 4;
      show(
        t === 1
          ? target
          : new Map(
              [...target].map(([id, to]) => {
                const a = from.get(id)!;
                return [id, { x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e }];
              })
            )
      );
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, still]);

  return spots;
}

export interface FutureMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  /** Back to where the map opened: the decision and its first futures. */
  reset: () => void;
}

interface Props {
  tree: FutureTree;
  title: string;
  verdict: string | null;
  selected: string | null;
  progress: number | null;
  /** The change being edited on the selected future. */
  draft: { name: string; running: boolean; calculated: boolean } | null;
  picking: string[] | null;
  growing: string | null;
  onSelect: (id: string) => void;
  onGrow: (id: string) => void;
}

export const FutureMap = forwardRef<FutureMapHandle, Props>(function FutureMap(props, ref) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} handle={ref} />
    </ReactFlowProvider>
  );
});

function Canvas({
  tree,
  title,
  verdict,
  selected,
  progress,
  draft,
  picking,
  growing,
  onSelect,
  onGrow,
  handle,
}: Props & { handle: React.ForwardedRef<FutureMapHandle> }) {
  const flow = useReactFlow();
  const box = useRef<HTMLDivElement>(null);
  const still = !!useReducedMotion();
  const duration = still ? 0 : 500;

  const draftParent = draft && selected ? selected : null;
  const target = useMemo(() => layout(tree, draftParent), [tree, draftParent]);
  const parentOf = (id: string) => (id === DRAFT ? draftParent : (tree.get(id)?.parentId ?? ROOT));
  const spots = useGrowth(target, parentOf, still);

  const path = useMemo(() => pathTo(tree, selected === ROOT ? null : selected).map((f) => f.id), [tree, selected]);
  const chosen = path.length > 0;

  const nodes = useMemo<Node[]>(() => {
    const size = {
      width: NODE_W,
      height: NODE_H,
      measured: { width: NODE_W, height: NODE_H },
      handles: [
        { type: "target" as const, position: Position.Left, x: 0, y: RAIL, width: 0, height: 0 },
        { type: "source" as const, position: Position.Right, x: NODE_W, y: RAIL, width: 0, height: 0 },
      ],
    };
    const list: Node[] = [];
    for (const [id, position] of spots) {
      if (id === ROOT) {
        list.push({
          ...size,
          id,
          position,
          type: "root",
          data: { title, verdict, selected: selected === ROOT, tabbable: !selected || selected === ROOT } satisfies RootData,
        });
        continue;
      }
      if (id === DRAFT) {
        if (draft && draftParent)
          list.push({
            ...size,
            id,
            position,
            type: "draft",
            data: { lineage: tree.get(draftParent)!.lineage, ...draft } satisfies DraftData,
          });
        continue;
      }
      const f = tree.get(id);
      if (!f) continue;
      const s = f.scenario;
      const kind = LINEAGE[f.lineage].label;
      const at = picking ? picking.indexOf(id) : -1;
      const h = horizonOf(s);
      list.push({
        ...size,
        id,
        position,
        type: "future",
        data: {
          id,
          name: s.name,
          description: s.description,
          label:
            f.origin === "original"
              ? s.name.toLowerCase() === kind.toLowerCase()
                ? LINEAGE[f.lineage].question
                : kind
              : f.origin === "person"
                ? "Your alternative"
                : `Within ${kind.toLowerCase()}`,
          outcome: isCalculated(s)
            ? `${profitWords(s.outcomes!.totals!.totalProfit)}${h ? ` over ${months(h)}` : ""}`
            : "Described, not calculated",
          lineage: f.lineage,
          origin: f.origin,
          state: selected === id ? "selected" : path.includes(id) ? "path" : chosen && !picking ? "dim" : "rest",
          progress: selected === id ? progress : null,
          picked: at < 0 ? null : at,
          picking: !!picking,
          canGrow: selected === id && !picking && !draft && !f.children.some((c) => tree.get(c)?.origin === "oracle"),
          growing: growing === id,
          tabbable: selected === id,
        } satisfies FutureData,
      });
    }
    return list;
  }, [spots, tree, title, verdict, selected, progress, draft, draftParent, picking, growing, path, chosen]);

  const edges = useMemo<Edge[]>(() => {
    const list: Edge[] = [];
    for (const f of tree.values()) {
      const order = path.indexOf(f.id);
      list.push({
        id: `to-${f.id}`,
        source: f.parentId ?? ROOT,
        target: f.id,
        type: "path",
        focusable: false,
        data: {
          color: LINEAGE[f.lineage].color,
          state: order >= 0 ? "lit" : chosen && !picking ? "dim" : "rest",
          order: Math.max(0, order),
        } satisfies PathData,
      });
    }
    if (draftParent)
      list.push({
        id: "to-draft",
        source: draftParent,
        target: DRAFT,
        type: "path",
        focusable: false,
        data: { color: LINEAGE[tree.get(draftParent)!.lineage].color, state: "draft", order: 0 } satisfies PathData,
      });
    return list;
  }, [tree, path, chosen, picking, draftParent]);

  // ── The view ──────────────────────────────────────────────────────────────

  const fitTo = (ids: string[] | null, ms = duration) => {
    const el = box.current;
    if (!el) return;
    const spotsOf = [...target].filter(([id]) => !ids || ids.includes(id)).map(([, p]) => p);
    if (spotsOf.length === 0) return;
    const x0 = Math.min(...spotsOf.map((p) => p.x)) - 40;
    const x1 = Math.max(...spotsOf.map((p) => p.x)) + NODE_W + 40;
    const y0 = Math.min(...spotsOf.map((p) => p.y)) - 40;
    const y1 = Math.max(...spotsOf.map((p) => p.y)) + NODE_H + 40;
    const zoom = Math.min(1.25, Math.max(0.3, Math.min(el.clientWidth / (x1 - x0), el.clientHeight / (y1 - y0))));
    void flow.setViewport(
      { zoom, x: el.clientWidth / 2 - ((x0 + x1) / 2) * zoom, y: el.clientHeight / 2 - ((y0 + y1) / 2) * zoom },
      { duration: ms }
    );
  };

  /** Moves the view only as far as needed to bring these into it. */
  const reveal = (ids: string[]) => {
    const el = box.current;
    if (!el) return;
    const { x, y, zoom } = flow.getViewport();
    let dx = 0;
    let dy = 0;
    const pad = 28;
    for (const id of ids) {
      const p = target.get(id);
      if (!p) continue;
      const left = p.x * zoom + x + dx;
      const top = p.y * zoom + y + dy;
      const right = left + NODE_W * zoom;
      const bottom = top + NODE_H * zoom;
      if (right > el.clientWidth - pad) dx -= right - el.clientWidth + pad;
      if (left < pad) dx += pad - left;
      if (bottom > el.clientHeight - pad) dy -= bottom - el.clientHeight + pad;
      if (top < pad + 44) dy += pad + 44 - top;
    }
    if (dx || dy) void flow.setViewport({ x: x + dx, y: y + dy, zoom }, { duration });
  };

  const firstFutures = () => [ROOT, ...[...tree.values()].filter((f) => f.depth === 1).map((f) => f.id)];
  useImperativeHandle(handle, () => ({
    zoomIn: () => void flow.zoomIn({ duration: still ? 0 : 200 }),
    zoomOut: () => void flow.zoomOut({ duration: still ? 0 : 200 }),
    fit: () => fitTo(null),
    reset: () => fitTo(firstFutures()),
  }));

  const opened = useRef(false);
  const known = useRef(new Set<string>());
  useEffect(() => {
    const fresh = [...target.keys()].filter((id) => !known.current.has(id));
    known.current = new Set(target.keys());
    if (tree.size === 0) return;
    if (!opened.current) {
      opened.current = true;
      fitTo(null, 0);
    } else if (fresh.length > 0) {
      reveal(fresh);
    }
    // Only when the shape of the map changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // The panel opening beside the map can cover what was just chosen.
  useEffect(() => {
    if (!selected || !opened.current) return;
    const timer = setTimeout(() => reveal([selected]), 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const actions = useMemo(() => ({ select: onSelect, grow: onGrow }), [onSelect, onGrow]);

  return (
    <div
      ref={box}
      className="h-full w-full"
      role="group"
      aria-label="Map of futures. Use the arrow keys to move between them."
      onKeyDown={(e) => {
        const from = (e.target as HTMLElement).closest<HTMLElement>("[data-future]")?.dataset.future;
        if (!from || !e.key.startsWith("Arrow")) return;
        e.preventDefault();
        const to = neighbour(tree, from, e.key);
        if (!to) return;
        onSelect(to);
        requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-future="${CSS.escape(to)}"]`)?.focus());
      }}
    >
      <MapActions.Provider value={actions}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          minZoom={0.25}
          maxZoom={1.6}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          elementsSelectable={false}
          onlyRenderVisibleElements={tree.size > 40}
          zoomOnDoubleClick={false}
          disableKeyboardA11y
          proOptions={{ hideAttribution: true }}
          style={{ background: "#080808" }}
        />
      </MapActions.Provider>
    </div>
  );
}
