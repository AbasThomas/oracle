"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { agentColor } from "@/lib/agent-colors";
import { agentLabel } from "@/lib/narration";
import type { Difference, Scenario, ScenarioDetail, ScenarioPerspectives } from "@/lib/oracle";
import {
  describeChange,
  horizonOf,
  isCalculated,
  LINEAGE,
  months,
  numbersOf,
  provenance,
  readable,
  showTotal,
  showValue,
  signed,
  TOTAL_LABEL,
  variableSpec,
  wordsChanged,
  wordsOf,
  type Future,
  type FutureTree,
  type Moment,
} from "@/lib/futures";
import styles from "./futures.module.css";

export const primaryButton = "btn btn-primary";
export const quietButton = "btn btn-secondary btn-sm";

export function PanelHead({ title, note, color, onClose, closeLabel }: { title: string; note: ReactNode; color?: string; onClose: () => void; closeLabel: string }) {
  return (
    <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
      <div className="min-w-0">
        <p className="!text-sm" style={{ color: color ?? "#A1A1A1" }}>
          {note}
        </p>
        <h2 className="mt-0.5 text-2xl font-light leading-tight tracking-[-0.02em]">
          {title}
        </h2>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/10"
      >
        <X aria-hidden className="h-5 w-5" />
      </button>
    </header>
  );
}

interface Props {
  future: Future;
  tree: FutureTree;
  detail: ScenarioDetail | undefined;
  story: ScenarioPerspectives | undefined;
  storyState: "loading" | "failed" | "ready";
  onRetryStory: () => void;
  moment: Moment | null;
  growing: boolean;
  growError: string | null;
  onClose: () => void;
  onSelect: (id: string) => void;
  onEdit: () => void;
  onGrow: () => void;
  onCompare: () => void;
  onAsk: () => void;
}

export function FutureInspector({
  future,
  tree,
  detail,
  story: told,
  storyState,
  onRetryStory,
  moment,
  growing,
  growError,
  onClose,
  onSelect,
  onEdit,
  onGrow,
  onCompare,
  onAsk,
}: Props) {
  const s = future.scenario;
  const { color, label } = LINEAGE[future.lineage];
  const parent = future.parentId ? tree.get(future.parentId) : null;
  const totals = s.outcomes?.totals;
  const horizon = horizonOf(s);
  const numbers = numbersOf(s);
  const words = wordsOf(s);
  const story = told?.story;
  const strongest = detail?.influence?.[0]?.key;
  const run = s.simulationRuns?.[0];
  const hasGrown = future.children.some((c) => tree.get(c)?.origin === "oracle");
  const matters = (name: string) =>
    !!moment && moment.dependsOn.some((d) => d.toLowerCase().includes(name.toLowerCase()) || name.toLowerCase().includes(d.toLowerCase()));

  return (
    <>
      <PanelHead
        title={s.name}
        color={color}
        note={`${label}${future.origin === "person" ? ", your alternative" : ""}${horizon ? `, ${months(horizon)}` : ""}`}
        onClose={onClose}
        closeLabel="Close details"
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {parent && (
          <p className={`${styles.quiet} mb-4`}>
            Branched from{" "}
            <button type="button" onClick={() => onSelect(parent.id)} className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
              {parent.scenario.name}
            </button>
          </p>
        )}

        {detail?.difference && parent && <WhatChanged difference={detail.difference} parentName={parent.scenario.name} scenario={s} story={told} />}

        {moment && (
          <section className={styles.section} aria-live="polite">
            <h3>
              {moment.when}: {moment.title}
            </h3>
            {moment.detail && <p className="mt-1">{moment.detail}</p>}
            <p className={`${styles.quiet} mt-1 !text-sm`}>
              {moment.calculated ? "Calculated by the simulation." : moment.turningPoint ? "ORACLE sees a turning point here." : "ORACLE's description."}
              {moment.dependsOn.length > 0 && ` Depends on ${moment.dependsOn.join(", ")}.`}
            </p>
          </section>
        )}

        <section className={styles.section}>
          <h3>How it unfolds</h3>
          <p className="mt-1.5">{story?.narrative ?? s.description}</p>
          {storyState === "loading" && <p className={`${styles.quiet} mt-2`}>ORACLE is writing the detail for this future.</p>}
          {storyState === "failed" && (
            <p className="mt-2">
              The detail couldn&apos;t be written.{" "}
              <button type="button" onClick={onRetryStory} className="font-medium underline underline-offset-4">
                Try again
              </button>
            </p>
          )}
        </section>

        {isCalculated(s) && totals ? (
          <section className={styles.section}>
            <h3>What the simulation gives</h3>
            <dl className="mt-2">
              {(["totalProfit", "totalRevenue", "totalCosts", "finalSubscribers", "breakEvenMonth"] as const).map((k) => (
                <div key={k} className="flex justify-between gap-4 border-t border-border py-2">
                  <dt className={styles.quiet}>{TOTAL_LABEL[k]}</dt>
                  <dd className={`tabular-nums ${k === "totalProfit" ? "text-lg font-medium" : ""}`}>{showTotal(k, totals[k], totals.totalProfit)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : (
          <section className={styles.section}>
            <h3>No calculation for this one</h3>
            <p className={`${styles.quiet} mt-1`}>
              {s.outcomes?.reason?.startsWith("Invalid")
                ? "The numbers proposed for this future aren't ones the simulation can use."
                : "This decision doesn't have the numbers the simulation needs, so this future is described in words only."}
            </p>
          </section>
        )}

        {(numbers.length > 0 || words.length > 0) && (
          <section className={styles.section}>
            <h3>What it assumes</h3>
            <dl className="mt-2">
              {numbers.map(([key, value]) => {
                const spec = variableSpec(key)!;
                return (
                  <div key={key} className={`border-t border-border py-2 ${matters(spec.label) ? "bg-white/[0.07] px-2" : ""}`} title={spec.explanation}>
                    <div className="flex justify-between gap-4">
                      <dt>{spec.label}</dt>
                      <dd className="tabular-nums">{showValue(key, value)}</dd>
                    </div>
                    <p className={`${styles.quiet} !text-sm`}>
                      {provenance(tree, future.id, key)}
                      {key === strongest && ". Moves the result most"}
                    </p>
                  </div>
                );
              })}
              {words.map(([key, value]) => (
                <div key={key} className={`flex justify-between gap-4 border-t border-border py-2 ${matters(readable(key)) ? "bg-white/[0.07] px-2" : ""}`}>
                  <dt>{readable(key)}</dt>
                  <dd className="max-w-[55%] text-right">{typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <Lines title="Opportunities" items={story?.opportunities} />
        <Lines title="Risks" items={story?.risks?.length ? story.risks : (s.risks ?? [])} />
        <Lines title="What it depends on" items={[...(story?.dependencies ?? []), ...(story?.constraints ?? [])]} />
        <Lines title="What could push it off this path" items={story?.wouldChangeIt} />

        {told && told.perspectives.length > 0 && (
          <section className={styles.section}>
            <h3>What the specialists make of it</h3>
            <ul className="mt-1 space-y-3">
              {told.perspectives.map((p) => (
                <li key={p.agent}>
                  <span className="font-semibold" style={{ color: agentColor(p.agent) }}>
                    {agentLabel(p.agent)}
                  </span>{" "}
                  {p.take}
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className={`${styles.quiet} mt-8 border-t border-border pt-3 !text-sm`}>
          {run
            ? `Results come from simulation engine ${run.engineVersion}, run ${new Date(run.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}. `
            : ""}
          The descriptions are ORACLE&apos;s. None of this is a prediction.
        </p>
      </div>

      <footer className="shrink-0 border-t border-border px-5 py-4">
        {growError && (
          <p role="alert" className="mb-3">
            {growError}
          </p>
        )}
        <button type="button" onClick={onEdit} className={`${primaryButton} w-full`}>
          Create an alternative future
        </button>
        <div className="mt-3 flex gap-2 overflow-x-auto md:flex-wrap [&>button]:shrink-0">
          {!hasGrown && (
            <button type="button" onClick={onGrow} disabled={growing} className={quietButton}>
              {growing ? "Opening it up" : "Explore inside it"}
            </button>
          )}
          <button type="button" onClick={onCompare} className={quietButton}>
            Compare
          </button>
          <button type="button" onClick={onAsk} className={quietButton}>
            Ask ORACLE
          </button>
        </div>
      </footer>
    </>
  );
}

function Lines({ title, items }: { title: string; items: string[] | undefined }) {
  const [all, setAll] = useState(false);
  if (!items || items.length === 0) return null;
  return (
    <section className={styles.section}>
      <h3>{title}</h3>
      <ul className={`${styles.lines} mt-1`}>
        {(all ? items : items.slice(0, 4)).map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {items.length > 4 && !all && (
        <button type="button" onClick={() => setAll(true)} className="min-h-[44px] text-[15px] font-medium underline underline-offset-4">
          Show {items.length - 4} more
        </button>
      )}
    </section>
  );
}

/** Calculated first, and kept apart from what ORACLE thinks it means. */
function WhatChanged({ difference: d, parentName, scenario, story }: { difference: Difference; parentName: string; scenario: Scenario; story: ScenarioPerspectives | undefined }) {
  const profit = d.outcomes.find((o) => o.key === "totalProfit");
  const shown = (o: Difference["outcomes"][number]) => [showTotal(o.key, o.from, profit?.from), showTotal(o.key, o.to, profit?.to)];
  const moved = d.outcomes.filter((o) => shown(o)[0] !== shown(o)[1]);
  const words = wordsChanged(scenario);
  const versus = story?.story?.versusParent;
  const readings: [string, string[]][] = versus
    ? [
        ["More risk", versus.risksUp],
        ["Less risk", versus.risksDown],
        ["Gained", versus.opportunitiesGained],
        ["Lost", versus.opportunitiesLost],
      ]
    : [];
  return (
    <section className={`${styles.section} ${styles.changed}`}>
      <h3>What changed from {parentName}</h3>
      {d.changes.length === 0 && d.outcomes.length > 0 && (
        <p className={`${styles.quiet} mt-1`}>No numbers changed, so the calculated results are the same.</p>
      )}
      {d.changes.length > 0 && (
        <ul className="mt-2">
          {d.changes.map((c) => (
            <li key={c.keys.join()} className="border-t border-border py-2">
              {describeChange(c)}
              {c.effect !== null && (
                <span className={`${styles.quiet} block !text-sm`}>
                  {c.effect === 0 ? "On its own, this doesn't move profit." : `On its own, this moves profit by ${signed(c.effect)}.`}
                </span>
              )}
            </li>
          ))}
          {d.together !== null && d.together !== 0 && (
            <li className={`${styles.quiet} border-t border-border py-2 !text-sm`}>
              Happening together, they add another {signed(d.together)}.
            </li>
          )}
        </ul>
      )}
      {words.map((w) => (
        <p key={w.label} className="mt-1 border-t border-border py-2">
          {w.label}: {w.from !== null && <span className={styles.quiet}>{w.from} → </span>}
          <span className="font-medium">{w.to}</span>
        </p>
      ))}
      {moved.length > 0 && (
        <dl className="mt-1">
          {moved.map((o) => (
            <div key={o.key} className="flex justify-between gap-4 border-t border-border py-2">
              <dt className={styles.quiet}>{TOTAL_LABEL[o.key]}</dt>
              <dd className="text-right tabular-nums">
                <span className={styles.quiet}>{shown(o)[0]} → </span>
                <span className="font-medium">{shown(o)[1]}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {readings.some(([, items]) => items.length > 0) && (
        <div className="mt-3">
          <p className={`${styles.quiet} !text-sm`}>ORACLE&apos;s reading, not a calculation</p>
          {readings.map(([title, items]) =>
            items.map((t) => (
              <p key={title + t} className="mt-1">
                <span className="font-medium">{title}:</span> {t}
              </p>
            ))
          )}
        </div>
      )}
    </section>
  );
}

