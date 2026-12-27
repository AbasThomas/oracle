"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useReducedMotion } from "motion/react";
import { ChevronRight, Maximize, Minus, Plus, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import {
  buildTree,
  descendants,
  LINEAGE,
  momentAt,
  momentsOf,
  monthlyOf,
  months,
  numbersOf,
  pathTo,
  ROOT,
  showValue,
  variableSpec,
} from "@/lib/futures";
import { displayDecisionTitle, type Analysis, type ChatProposal, type Scenario } from "@/lib/oracle";
import { CLASSIFICATION, draftFromAssumption, type VerdictReport } from "@/lib/verdict";
import { AssumptionEditor, type FutureDraft } from "./futures/assumption-editor";
import { FutureCompare } from "./futures/future-compare";
import { FutureInspector, PanelHead, quietButton } from "./futures/future-inspector";
import { FutureMap, type FutureMapHandle } from "./futures/future-map";
import { FuturePaths } from "./futures/future-paths";
import { FutureTimeline } from "./futures/future-timeline";
import { detailQuery, perspectivesQuery } from "./futures/queries";
import styles from "./futures/futures.module.css";

export type { FutureDraft };

export interface FutureContext {
  scenarioId?: string;
  scenarioName?: string;
  compareIds?: string[];
}

interface Props {
  analysis: Analysis;
  report: VerdictReport | null;
  /** The Simulator is still working. */
  pending: boolean;
  /** An assumption the person chose to test on the Verdict page. */
  draft: FutureDraft | null;
  /** A change ORACLE suggested in conversation, for the future on screen. */
  proposal: ChatProposal | null;
  onVerdict: () => void;
  /** Has the Simulator try again when it produced nothing. */
  onRetry: () => void;
  retrying: boolean;
  onAsk: () => void;
  /** Tells the conversation what is being looked at. */
  onContext: (context: FutureContext) => void;
}

const seenKey = (id: string) => `oracle_futures_seen_${id}`;
/** `?future=map` is the whole map, `?future=<id>` one branch of it. */
const futureInUrl = () => {
  const id = new URLSearchParams(window.location.search).get("future");
  return id === "map" ? null : id;
};
function putInUrl(future: string | null) {
  const url = new URL(window.location.href);
  if (future) url.searchParams.set("future", future);
  else url.searchParams.delete("future");
  // Null state lets the router know about the change, so it never puts the old address back.
  if (url.href !== window.location.href) window.history.replaceState(null, "", url);
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const read = () => setOn(list.matches);
    read();
    list.addEventListener("change", read);
    return () => list.removeEventListener("change", read);
  }, [query]);
  return on;
}

export function FuturesView({ analysis, report, pending, draft, proposal, onVerdict, onRetry, retrying, onAsk, onContext }: Props) {
  const analysisId = analysis.id;
  const client = useQueryClient();
  const map = useRef<FutureMapHandle>(null);
  const phone = useMedia("(max-width: 767px)");
  const wide = useMedia("(min-width: 1100px)");
  const still = !!useReducedMotion();

  const { data: scenarios, isError, refetch } = useQuery({
    queryKey: ["scenarios", analysisId],
    queryFn: () => api.get<Scenario[]>(`/analyses/${analysisId}/scenarios`),
  });
  const tree = useMemo(() => buildTree(scenarios ?? []), [scenarios]);

  const [selected, setSelected] = useState<string | null>(futureInUrl);
  const [editing, setEditing] = useState<{ start: FutureDraft | null; key: number } | null>(null);
  const [draftNode, setDraftNode] = useState<{ name: string; running: boolean; calculated: boolean } | null>(null);
  const [picking, setPicking] = useState<string[] | null>(null);
  const [comparing, setComparing] = useState(false);
  const [growing, setGrowing] = useState<string | null>(null);
  const [growError, setGrowError] = useState<string | null>(null);
  const [panelHidden, setPanelHidden] = useState(false);
  const [phoneMap, setPhoneMap] = useState(false);
  const [at, setAt] = useState<number | null>(null);

  const title = displayDecisionTitle(analysis.decision.title);
  const verdict = report?.classification ? CLASSIFICATION[report.classification].name : null;

  // ── Opening scene ─────────────────────────────────────────────────────────

  const [scene, setScene] = useState<"opening" | "leaving" | "open">(() => {
    if (draft || still || futureInUrl()) return "open";
    try {
      return sessionStorage.getItem(seenKey(analysisId)) ? "open" : "opening";
    } catch {
      return "opening";
    }
  });
  useEffect(() => {
    if (scene === "open" || tree.size === 0) return;
    const go = () => setScene(scene === "opening" ? "leaving" : "open");
    const timer = setTimeout(go, scene === "opening" ? 3200 : 900);
    try {
      sessionStorage.setItem(seenKey(analysisId), "1");
    } catch {
      // Private windows can refuse storage. The scene just plays again.
    }
    const events = ["pointerdown", "keydown", "wheel"] as const;
    if (scene === "opening") events.forEach((e) => window.addEventListener(e, go, { passive: true }));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, go));
    };
  }, [scene, tree.size, analysisId]);
  // The branches leave the decision once the scene gives way to the map.
  const shownTree = useMemo(() => (scene === "opening" ? buildTree([]) : tree), [scene, tree]);

  // ── What is selected ──────────────────────────────────────────────────────

  const future = selected && selected !== ROOT ? tree.get(selected) : undefined;
  const detail = useQuery({ ...detailQuery(future?.id ?? ""), enabled: !!future });
  const told = useQuery({ ...perspectivesQuery(future?.id ?? ""), enabled: !!future });

  const moments = useMemo(() => (future ? momentsOf(future.scenario, told.data?.story) : []), [future, told.data]);
  const horizon = future ? monthlyOf(future.scenario).length : 0;
  // A calculated future opens at its end, where its results are. Others open at their first stage.
  const point = Math.min(at ?? (horizon || 0), horizon || Math.max(0, moments.length - 1));
  const moment = future ? (horizon > 0 ? (at === null ? null : momentAt(moments, point)) : (moments[point] ?? null)) : null;

  const select = useCallback((id: string | null) => {
    setSelected(id);
    setEditing(null);
    setAt(null);
    setGrowError(null);
    setPanelHidden(false);
  }, []);

  useEffect(() => putInUrl(selected && selected !== ROOT ? selected : "map"), [selected]);

  const pick = useCallback(
    (id: string) => {
      if (!picking) {
        select(id);
        return;
      }
      if (id === ROOT) return;
      setPicking(picking.includes(id) ? picking.filter((p) => p !== id) : picking.length < 3 ? [...picking, id] : picking);
    },
    [picking, select]
  );

  const edit = useCallback((start: FutureDraft | null) => {
    setEditing({ start, key: Date.now() });
    setPanelHidden(false);
  }, []);

  // An assumption brought over from the verdict is tried on the expected future.
  const opened = useRef<FutureDraft | null>(null);
  useEffect(() => {
    if (!draft || opened.current === draft || tree.size === 0) return;
    opened.current = draft;
    const from = [...tree.values()].find((f) => !f.parentId && f.lineage === "BASELINE") ?? [...tree.values()][0];
    select(from.id);
    edit(draft);
  }, [draft, tree, select, edit]);

  const suggested = useRef<ChatProposal | null>(null);
  useEffect(() => {
    if (!proposal || suggested.current === proposal || !future) return;
    suggested.current = proposal;
    edit({ name: proposal.name, note: proposal.change, variables: proposal.variables as Record<string, number> });
  }, [proposal, future, edit]);

  const compareKey = comparing && picking ? picking.join() : "";
  useEffect(() => {
    onContext({
      scenarioId: future?.id,
      scenarioName: future?.scenario.name,
      ...(compareKey ? { compareIds: compareKey.split(",") } : {}),
    });
  }, [future?.id, future?.scenario.name, compareKey, onContext]);

  // ── Adding to the map ─────────────────────────────────────────────────────

  const addToMap = useCallback(
    (made: Scenario[]) =>
      client.setQueryData<Scenario[]>(["scenarios", analysisId], (now) => [
        ...(now ?? []),
        ...made.filter((m) => !(now ?? []).some((s) => s.id === m.id)),
      ]),
    [client, analysisId]
  );
  const reload = useCallback(() => client.invalidateQueries({ queryKey: ["scenarios", analysisId] }), [client, analysisId]);

  const created = useCallback(
    async (made: Scenario) => {
      // The saved branch comes back without its month-by-month run, so fetch the map again first.
      await reload();
      addToMap([made]);
      select(made.id);
    },
    [addToMap, reload, select]
  );

  const grow = useCallback(
    async (id: string) => {
      setGrowing(id);
      setGrowError(null);
      try {
        await api.post<Scenario[]>(`/scenarios/${id}/grow`, {});
        await reload();
      } catch {
        setGrowError("This future couldn't be opened up. Try again in a moment.");
      } finally {
        setGrowing(null);
      }
    },
    [reload]
  );

  // ── Nothing to show yet ───────────────────────────────────────────────────

  if (!scenarios || tree.size === 0) {
    return (
      <Centered
        title={isError ? "The map couldn't be opened" : !scenarios ? "Opening the map" : pending ? "The Simulator is modelling the first futures" : "No futures were modelled"}
        action={isError ? { label: "Try again", onClick: () => void refetch() } : !pending && scenarios ? { label: retrying ? "Starting the Simulator" : "Model them again", onClick: onRetry } : undefined}
      >
        {isError
          ? "Your futures are saved. This is only a problem loading them."
          : pending
            ? "They appear here by themselves."
            : scenarios
              ? "The Simulator couldn't finish for this analysis. The verdict is still there."
              : ""}
      </Centered>
    );
  }

  // ── The map ───────────────────────────────────────────────────────────────

  const path = pathTo(tree, future?.id ?? null);
  const compared = (picking ?? []).map((id) => tree.get(id)).filter((f) => !!f);

  const panel: ReactNode = editing && future ? (
    <AssumptionEditor
      key={editing.key}
      future={future}
      analysisId={analysisId}
      start={editing.start}
      branchesBelow={descendants(tree, future.id).length}
      onDraft={setDraftNode}
      onCreated={created}
      onClose={() => setEditing(null)}
    />
  ) : future ? (
    <FutureInspector
      future={future}
      tree={tree}
      detail={detail.data}
      story={told.data}
      storyState={told.isError ? "failed" : told.data?.story ? "ready" : told.isFetching ? "loading" : "ready"}
      onRetryStory={() => void told.refetch()}
      moment={moment}
      growing={growing === future.id}
      growError={growError}
      onClose={() => select(null)}
      onSelect={select}
      onEdit={() => edit(null)}
      onGrow={() => void grow(future.id)}
      onCompare={() => {
        setPicking([future.id]);
        select(null);
      }}
      onAsk={onAsk}
    />
  ) : selected === ROOT ? (
    <RootPanel title={title} verdict={verdict} report={report} onVerdict={onVerdict} onClose={() => select(null)} onTest={(d) => {
      const from = [...tree.values()].find((f) => !f.parentId && f.lineage === "BASELINE") ?? [...tree.values()][0];
      select(from.id);
      edit(d);
    }} />
  ) : null;

  const timeline = future && !picking && (
    <FutureTimeline
      scenario={future.scenario}
      color={LINEAGE[future.lineage].color}
      moments={moments}
      at={point}
      onMove={setAt}
      waiting={told.isFetching}
    />
  );
  const usesList = phone && !phoneMap;

  return (
    <div className={styles.room}>
      <div className="flex min-h-[56px] shrink-0 items-center gap-1 border-b border-border pl-3 pr-5 lg:pl-9 lg:pr-11">
        {picking ? (
          <div role="status" className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 pl-2 text-[15px]">
            <span>
              {picking.length < 2 ? "Choose the futures to compare." : picking.length === 2 ? "Two chosen. You can add one more." : "Three chosen."}
            </span>
            <span className="flex gap-2">
              <button type="button" disabled={picking.length < 2} onClick={() => setComparing(true)} className="btn btn-primary btn-sm">
                Compare
              </button>
              <button type="button" onClick={() => setPicking(null)} className={quietButton}>
                Cancel
              </button>
            </span>
          </div>
        ) : (
        <nav aria-label="Where you are" className="flex min-w-0 flex-1 items-center overflow-x-auto text-[15px]">
          <Crumb current={!future} onClick={() => select(ROOT)}>
            Your decision
          </Crumb>
          {path.map((f, i) => (
            <span key={f.id} className="flex shrink-0 items-center">
              <ChevronRight aria-hidden className="h-4 w-4 text-secondary" />
              <Crumb current={i === path.length - 1} onClick={() => select(f.id)}>
                {f.scenario.name}
              </Crumb>
            </span>
          ))}
        </nav>
        )}
        {!future && !picking && (
          <span className="hidden shrink-0 px-2 text-sm text-secondary sm:block">
            {tree.size} {tree.size === 1 ? "future" : "futures"}, all saved
          </span>
        )}
        {!picking && !phone && (
          <button type="button" onClick={onVerdict} className="btn btn-secondary btn-sm shrink-0">
            Return to verdict
          </button>
        )}
        {phone && (
          <button type="button" onClick={() => setPhoneMap(!phoneMap)} className="min-h-[44px] shrink-0 px-2 text-[15px] font-medium underline underline-offset-4">
            {phoneMap ? "List" : "Map"}
          </button>
        )}
      </div>

      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className={styles.canvas}>
            {usesList ? (
              <FuturePaths tree={tree} title={title} verdict={verdict} selected={selected} picking={picking} onSelect={pick} />
            ) : (
              <>
                <FutureMap
                  ref={map}
                  tree={shownTree}
                  title={title}
                  verdict={verdict}
                  selected={selected}
                  progress={at !== null && horizon > 1 ? (point - 1) / (horizon - 1) : null}
                  draft={editing ? draftNode : null}
                  picking={picking}
                  growing={growing}
                  onSelect={pick}
                  onGrow={grow}
                />
                <div role="group" aria-label="Map view" className="absolute bottom-4 left-4 flex rounded-full border border-border-strong bg-background-2">
                  <Tool label="Zoom in" onClick={() => map.current?.zoomIn()} icon={<Plus className="h-[18px] w-[18px]" />} />
                  <Tool label="Zoom out" onClick={() => map.current?.zoomOut()} icon={<Minus className="h-[18px] w-[18px]" />} />
                  <Tool label="Fit everything" onClick={() => map.current?.fit()} icon={<Maximize className="h-[17px] w-[17px]" />} />
                  <Tool label="Reset the view" onClick={() => map.current?.reset()} icon={<RotateCcw className="h-[17px] w-[17px]" />} />
                </div>
              </>
            )}
            {panel && panelHidden && !phone && !picking && (
              <button type="button" onClick={() => setPanelHidden(false)} className={`${quietButton} absolute right-4 top-4 bg-background-2`}>
                Show details
              </button>
            )}
          </div>
          {wide && timeline}
        </div>

        {panel && !picking && !(panelHidden && !phone) && (
          <aside
            aria-label={editing ? "Change the assumptions" : "Details"}
            className={`${styles.panel} ${phone ? styles.sheet : wide ? "w-[384px] shrink-0" : "absolute inset-y-0 right-0 z-10 w-[372px]"}`}
            data-kind={editing ? "edit" : "read"}
            {...(phone ? { role: "dialog", "aria-modal": true } : {})}
          >
            {!phone && !wide && !editing && (
              <button type="button" onClick={() => setPanelHidden(true)} className="min-h-[44px] shrink-0 border-b border-border px-5 text-left text-[15px] underline underline-offset-4">
                Hide details to see the map
              </button>
            )}
            {panel}
            {phone && !editing && timeline}
          </aside>
        )}
      </div>
      {!phone && !wide && timeline}

      {comparing && compared.length >= 2 && (
        <FutureCompare
          analysisId={analysisId}
          futures={compared}
          onRemove={(id) => setPicking((p) => p?.filter((x) => x !== id) ?? null)}
          onAdd={() => setComparing(false)}
          onClose={() => {
            setComparing(false);
            setPicking(null);
          }}
        />
      )}

      {scene !== "open" && <Opening title={title} verdict={verdict} report={report} scenarios={scenarios} leaving={scene === "leaving"} />}
    </div>
  );
}

function Crumb({ current, onClick, children }: { current: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? "location" : undefined}
      className={`min-h-[44px] max-w-[220px] shrink-0 truncate px-2 transition-colors hover:text-foreground ${current ? "font-medium text-white" : "text-secondary"}`}
    >
      {children}
    </button>
  );
}

function Tool({ label, icon, onClick }: { label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white hover:text-black">
      {icon}
    </button>
  );
}

function Centered({ title, action, children }: { title: string; action?: { label: string; onClick: () => void }; children: ReactNode }) {
  return (
    <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center px-6 text-center" role="status">
      <h2 className="text-3xl font-light tracking-[-0.03em]">
        {title}
      </h2>
      <p className="mt-3 text-base text-secondary">{children}</p>
      {action && (
        <button type="button" onClick={action.onClick} className="btn btn-primary mt-6">
          {action.label}
        </button>
      )}
    </div>
  );
}

/** The verdict, as the place every future starts from. */
function Opening({ title, verdict, report, scenarios, leaving }: { title: string; verdict: string | null; report: VerdictReport | null; scenarios: Scenario[]; leaving: boolean }) {
  const start = scenarios.find((s) => s.scenarioType === "BASELINE" && !s.parentScenarioId);
  const numbers = start ? numbersOf(start).filter(([k]) => k !== "months").slice(0, 3) : [];
  const horizon = start ? monthlyOf(start).length : 0;
  const holds = report?.assumptions.slice(0, 2) ?? [];
  const condition = report?.conditions[0];
  return (
    <div className={styles.opening} {...(leaving ? { "data-leaving": "" } : {})} aria-hidden>
      <div>
        <p className="text-[clamp(28px,4.4vw,52px)] font-light leading-[1.06] tracking-[-0.04em]">
          {title}
        </p>
        {verdict && <p className="mt-4 text-2xl">{verdict}</p>}
        <div className="mt-8 space-y-2 text-lg leading-snug text-secondary">
          {holds.map((p) => (
            <p key={p.text}>
              <span className="text-secondary">Assumes: </span>
              {p.text}
            </p>
          ))}
          {condition && (
            <p>
              <span className="text-secondary">Would change it: </span>
              {condition.if}
            </p>
          )}
          {numbers.length > 0 && (
            <p>
              <span className="text-secondary">Starts from: </span>
              {numbers.map(([k, v]) => `${variableSpec(k)!.label.toLowerCase()} ${showValue(k, v)}`).join(", ")}
              {horizon > 0 && `, over ${months(horizon)}`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function RootPanel({
  title,
  verdict,
  report,
  onVerdict,
  onClose,
  onTest,
}: {
  title: string;
  verdict: string | null;
  report: VerdictReport | null;
  onVerdict: () => void;
  onClose: () => void;
  onTest: (d: FutureDraft) => void;
}) {
  return (
    <>
      <PanelHead title={title} note="Your decision" onClose={onClose} closeLabel="Close details" />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {report && (
          <section className={styles.section}>
            <h3>{verdict ?? "The Judge's recommendation"}</h3>
            <p className="mt-1.5">{report.recommendation}</p>
          </section>
        )}
        {!!report?.assumptions.length && (
          <section className={styles.section}>
            <h3>It assumes</h3>
            <ul className="mt-2">
              {report.assumptions.map((p) => (
                <li key={p.text} className="border-t border-border py-2.5">
                  {p.text}
                  <button type="button" onClick={() => onTest(draftFromAssumption(p.text))} className="mt-0.5 block min-h-[44px] font-medium underline decoration-white/30 underline-offset-4 hover:decoration-white">
                    What if that isn&apos;t true?
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {!!report?.conditions.length && (
          <section className={styles.section}>
            <h3>What would change it</h3>
            <ul className={`${styles.lines} mt-1`}>
              {report.conditions.map((c) => (
                <li key={c.if}>{c.if}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <footer className="shrink-0 border-t border-border px-5 py-4">
        <button type="button" onClick={onVerdict} className={`${quietButton} w-full`}>
          Return to verdict
        </button>
      </footer>
    </>
  );
}
