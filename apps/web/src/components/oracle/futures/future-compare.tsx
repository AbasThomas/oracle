"use client";

import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { ArrowLeft, X } from "lucide-react";
import { api } from "@/lib/api";
import type { CompareRow, ScenarioPerspectives } from "@/lib/oracle";
import {
  amount,
  describeChange,
  LINEAGE,
  months,
  numbersOf,
  runningTotal,
  showTotal,
  showValue,
  signed,
  TOTAL_LABEL,
  variableSpec,
  readable,
  wordsOf,
  type Future,
} from "@/lib/futures";
import { perspectivesQuery } from "./queries";
import { quietButton } from "./future-inspector";
import styles from "./futures.module.css";

/** Two futures of the same colour still need telling apart. */
const DASH = [undefined, "7 5", "2 4"];

export function FutureCompare({
  analysisId,
  futures,
  onRemove,
  onAdd,
  onClose,
}: {
  analysisId: string;
  futures: Future[];
  onRemove: (id: string) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const [everything, setEverything] = useState(false);
  const ids = futures.map((f) => f.id);
  const { data: rows, isError, refetch } = useQuery({
    queryKey: ["compare", analysisId, ids.join()],
    queryFn: () => api.post<CompareRow[]>(`/analyses/${analysisId}/compare`, { scenarioIds: ids }),
  });
  const stories = useQueries({ queries: futures.map((f) => perspectivesQuery(f.id)) }).map((q) => q.data as ScenarioPerspectives | undefined);

  const dash = futures.map((f, i) => DASH[futures.slice(0, i).filter((o) => o.lineage === f.lineage).length]);
  const columns = { gridTemplateColumns: `minmax(120px, 0.8fr) repeat(${futures.length}, minmax(170px, 1fr))` };

  const keys = [...new Set(futures.flatMap((f) => numbersOf(f.scenario).map(([k]) => k)))];
  const words = [...new Set(futures.flatMap((f) => wordsOf(f.scenario).map(([k]) => k)))];
  const line = (label: string, cells: (string | null)[]) => ({ label, cells, same: new Set(cells).size === 1 });
  const assumptions = [
    ...keys.map((k) =>
      line(
        variableSpec(k)!.label,
        futures.map((f) => showValue(k, f.scenario.variables?.[k]))
      )
    ),
    ...words.map((k) =>
      line(
        readable(k),
        futures.map((f) => String(wordsOf(f.scenario).find(([w]) => w === k)?.[1] ?? "not set"))
      )
    ),
  ];
  const results = (["totalProfit", "totalRevenue", "totalCosts", "finalSubscribers", "breakEvenMonth"] as const).map((k) =>
    line(
      TOTAL_LABEL[k],
      futures.map((f) => (f.scenario.outcomes?.totals ? showTotal(k, f.scenario.outcomes.totals[k], f.scenario.outcomes.totals.totalProfit) : "Not calculated"))
    )
  );
  const shown = (rows: ReturnType<typeof line>[]) => (everything ? rows : rows.filter((r) => !r.same));
  const hidden = [...assumptions, ...results].filter((r) => r.same).length;

  const lists: [string, (s: ScenarioPerspectives["story"], f: Future) => string[]][] = [
    ["Opportunities", (s) => s?.opportunities ?? []],
    ["Risks", (s, f) => (s?.risks?.length ? s.risks : (f.scenario.risks ?? []))],
    ["Key moments", (s) => (s?.milestones ?? []).map((m) => `${m.month ? `Month ${m.month}` : (m.when ?? "Later")}: ${m.title}`)],
    ["What has to hold", (s) => s?.dependencies ?? []],
  ];

  return (
    <section aria-label="Comparison" className="absolute inset-0 z-20 overflow-auto bg-background">
      <div className="mx-auto max-w-[1180px] px-4 pb-16 pt-5 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={onClose} className={`${quietButton} inline-flex items-center gap-2`}>
            <ArrowLeft aria-hidden className="h-4 w-4" /> Back to the map
          </button>
          {futures.length < 3 && (
            <button type="button" onClick={onAdd} className={quietButton}>
              Add another future
            </button>
          )}
        </div>
        <h2 className="mt-8 text-[clamp(26px,3vw,38px)] font-light leading-tight tracking-[-0.03em]">
          Where these futures part ways
        </h2>

        <Chart futures={futures} dash={dash} />

        {isError ? (
          <p role="alert" className="mt-8">
            The comparison couldn&apos;t be calculated.{" "}
            <button type="button" onClick={() => void refetch()} className="font-medium underline underline-offset-4">
              Try again
            </button>
          </p>
        ) : (
          rows?.slice(1).map((r) => {
            const d = r.difference;
            if (!d) return null;
            const profit = d.outcomes.find((o) => o.key === "totalProfit");
            const gap = profit && profit.from !== null && profit.to !== null ? profit.to - profit.from : null;
            return (
              <div key={r.id} className="mt-8 max-w-[70ch] text-lg leading-relaxed">
                <h3 className="text-xl font-medium">
                  Why {r.name} differs from {rows[0].name}
                </h3>
                {gap !== null && (
                  <p className="mt-1">{gap === 0 ? "They end with the same profit." : `It ends ${amount(Math.abs(gap))} ${gap > 0 ? "better" : "worse"} off.`}</p>
                )}
                {d.changes.length > 0 ? (
                  <ol className="mt-2">
                    {d.changes.slice(0, 5).map((c) => (
                      <li key={c.keys.join()} className="flex flex-wrap justify-between gap-x-6 border-t border-border py-2 text-base">
                        <span>{describeChange(c)}</span>
                        {c.effect !== null && <span className="tabular-nums text-secondary">{signed(c.effect)} on its own</span>}
                      </li>
                    ))}
                    {d.together !== null && d.together !== 0 && (
                      <li className="flex flex-wrap justify-between gap-x-6 border-t border-border py-2 text-base text-secondary">
                        <span>The changes acting on each other</span>
                        <span className="tabular-nums">{signed(d.together)}</span>
                      </li>
                    )}
                  </ol>
                ) : (
                  <p className="mt-1 text-secondary">Their numbers are the same. The difference is in what is described below.</p>
                )}
              </div>
            );
          })
        )}

        <div className="mt-12 overflow-x-auto" role="table" aria-label="Side by side">
          <div className="min-w-fit text-base">
            <div role="row" className="sticky top-0 grid gap-x-5 bg-background pb-3" style={columns}>
              <span role="columnheader" className="sr-only">
                Dimension
              </span>
              <span aria-hidden />
              {futures.map((f, i) => (
                <div key={f.id} role="columnheader" className="flex items-start justify-between gap-2">
                  <div>
                    <svg aria-hidden width="44" height="6" className="mb-1.5">
                      <line x1="0" x2="44" y1="3" y2="3" stroke={LINEAGE[f.lineage].color} strokeWidth="3" strokeDasharray={dash[i]} />
                    </svg>
                    <span className="font-medium leading-tight">{f.scenario.name}</span>
                  </div>
                  {futures.length > 2 && (
                    <button type="button" onClick={() => onRemove(f.id)} aria-label={`Remove ${f.scenario.name}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-white/10">
                      <X aria-hidden className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Rows title="Assumptions" rows={shown(assumptions)} columns={columns} />
            <Rows title="Calculated results" rows={shown(results)} columns={columns} />
            {lists.map(([label, get]) => {
              const cells = futures.map((f, i) => get(stories[i]?.story, f));
              // What they all share explains nothing about why they part.
              const own = cells.map((c, i) => (everything ? c : c.filter((t) => !cells.every((o, j) => j === i || o.includes(t)))));
              if (own.every((c) => c.length === 0)) return null;
              return (
                <div key={label} role="row" className="grid gap-x-5 border-t border-border py-3" style={columns}>
                  <span role="rowheader" className="text-secondary">
                    {label}
                  </span>
                  {own.map((items, i) => (
                    <div key={futures[i].id} role="cell">
                      {items.length === 0 ? (
                        <span className="text-secondary">{stories[i] ? "Nothing of its own" : "Being written"}</span>
                      ) : (
                        <ul className={styles.lines}>
                          {items.map((t) => (
                            <li key={t} className="leading-snug">
                              {t}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
        {(hidden > 0 || everything) && (
          <button type="button" onClick={() => setEverything(!everything)} className={`${quietButton} mt-5`}>
            {everything ? "Show only the differences" : `Show ${hidden} ${hidden === 1 ? "thing" : "things"} they have in common`}
          </button>
        )}
      </div>
    </section>
  );
}

function Rows({ title, rows, columns }: { title: string; rows: { label: string; cells: (string | null)[] }[]; columns: React.CSSProperties }) {
  if (rows.length === 0) return null;
  return (
    <>
      <h3 className="mt-6 pb-2 text-[15px] font-semibold">{title}</h3>
      {rows.map((r) => (
        <div key={r.label} role="row" className="grid gap-x-5 border-t border-border py-2.5" style={columns}>
          <span role="rowheader" className="text-secondary">
            {r.label}
          </span>
          {r.cells.map((c, i) => (
            <span key={i} role="cell" className="tabular-nums">
              {c}
            </span>
          ))}
        </div>
      ))}
    </>
  );
}

/** Total profit so far in each future, on one scale. */
function Chart({ futures, dash }: { futures: Future[]; dash: (string | undefined)[] }) {
  const lines = futures.map((f) => runningTotal(f.scenario));
  const longest = Math.max(...lines.map((l) => l.length));
  if (longest < 2) return null;
  const all = lines.flat();
  const low = Math.min(0, ...all);
  const high = Math.max(0, ...all);
  const x = (i: number) => (i / (longest - 1)) * 1000;
  const y = (v: number) => 8 + (1 - (v - low) / (high - low || 1)) * 224;
  return (
    <figure className="mt-6">
      <figcaption className="text-[15px] text-secondary">Total profit so far, over {months(longest)}. Below the grey line, money has been lost.</figcaption>
      <div className="relative mt-3 h-[240px]">
        <svg viewBox="0 0 1000 240" preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden>
          <line x1="0" x2="1000" y1={y(0)} y2={y(0)} stroke="#4a4a4a" vectorEffect="non-scaling-stroke" />
          {lines.map((l, i) => (
            <polyline
              key={futures[i].id}
              points={l.map((v, m) => `${x(m)},${y(v)}`).join(" ")}
              fill="none"
              stroke={LINEAGE[futures[i].lineage].color}
              strokeWidth={2.5}
              strokeDasharray={dash[i]}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </div>
    </figure>
  );
}
