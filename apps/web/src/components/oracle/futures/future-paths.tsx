"use client";

import { useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import { isCalculated, LINEAGE, profitWords, type FutureTree } from "@/lib/futures";
import styles from "./futures.module.css";

/** The map for a phone: each path runs down the page and opens in place. */
export function FuturePaths({
  tree,
  title,
  verdict,
  selected,
  picking,
  onSelect,
}: {
  tree: FutureTree;
  title: string;
  verdict: string | null;
  selected: string | null;
  picking: string[] | null;
  onSelect: (id: string) => void;
}) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const item = (id: string) => {
    const f = tree.get(id)!;
    const s = f.scenario;
    const at = picking?.indexOf(id) ?? -1;
    const open = !closed.has(id);
    return (
      <li key={id} style={{ "--lineage": LINEAGE[f.lineage].color } as CSSProperties} className="pt-5">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => onSelect(id)}
            aria-pressed={picking ? at >= 0 : selected === id}
            className="flex min-h-[48px] min-w-0 flex-1 gap-3 text-left"
          >
            <span
              aria-hidden
              className="mt-1.5 grid h-3 w-3 shrink-0 place-items-center rounded-full"
              style={{
                background: f.origin === "person" ? "transparent" : "var(--lineage)",
                boxShadow: f.origin === "person" ? "inset 0 0 0 2.5px var(--lineage)" : undefined,
              }}
            />
            <span className="min-w-0">
              <span className="block text-lg font-medium leading-tight">{s.name}</span>
              <span className="mt-1 line-clamp-2 text-[15px] leading-snug text-secondary">{s.description}</span>
              <span className="mt-1 block text-[15px]">
                {isCalculated(s) ? profitWords(s.outcomes!.totals!.totalProfit) : "Described, not calculated"}
              </span>
            </span>
          </button>
          {picking && at >= 0 && <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white text-sm font-semibold text-black">{at + 1}</span>}
          {f.children.length > 0 && !picking && (
            <button
              type="button"
              onClick={() => toggle(id)}
              aria-expanded={open}
              aria-label={`${open ? "Hide" : "Show"} the ${f.children.length} inside ${s.name}`}
              className="flex h-11 min-w-11 items-center justify-center gap-1 text-[15px]"
            >
              {!open && f.children.length}
              <ChevronDown aria-hidden className={`h-5 w-5 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
        {f.children.length > 0 && (open || picking) && <ul>{f.children.map(item)}</ul>}
      </li>
    );
  };

  return (
    <div className="h-full overflow-y-auto px-5 pb-24 pt-5">
      <p className="text-[15px] text-secondary">Your decision</p>
      <p className="mt-0.5 text-2xl font-semibold leading-tight">{title}</p>
      {verdict && <p className="mt-1 text-base">{verdict}</p>}
      <ul className={styles.paths}>{[...tree.values()].filter((f) => !f.parentId).map((f) => item(f.id))}</ul>
    </div>
  );
}
