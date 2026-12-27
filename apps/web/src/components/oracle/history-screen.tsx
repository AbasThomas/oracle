"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Search, Trash2 } from "lucide-react";
import { ANALYSIS_LIST_KEY, statusLabel, type AnalysisListItem, type AnalysisListResponse } from "@/lib/analysis-list";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { displayDecisionTitle, STAGE_LABELS, timeAgo } from "@/lib/oracle";
import { signInFrom } from "@/lib/pending-decision";
import { Confirm } from "./modal";
import { TopBar } from "./top-bar";

const PAGE = 20;
const FILTERS = [
  { key: "", label: "All" },
  { key: "ready", label: "Verdict ready" },
  { key: "active", label: "In progress" },
  { key: "stopped", label: "Unfinished" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

const titleOf = (a: AnalysisListItem) => (a.decision ? displayDecisionTitle(a.decision.title) : "Untitled decision");

/** What happened to it, in one line. */
function story(a: AnalysisListItem): string {
  const futures = a._count?.scenarios ?? 0;
  const parts = [statusLabel(a.status)];
  if (a.status === "COMPLETED" && futures > 0) parts.push(`${futures} ${futures === 1 ? "future" : "futures"}`);
  else if (statusLabel(a.status) === "In progress" && a.currentStage && STAGE_LABELS[a.currentStage]) parts[0] = `In progress, ${STAGE_LABELS[a.currentStage].toLowerCase()}`;
  else if (a.status === "FAILED" || a.status === "CANCELLED") parts.push("open it to carry on");
  return parts.join(", ");
}

export function HistoryScreen() {
  const { user, loading } = useAuth();
  const client = useQueryClient();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("");
  const [doomed, setDoomed] = useState<AnalysisListItem | null>(null);
  const [said, setSaid] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const list = useInfiniteQuery({
    queryKey: [...ANALYSIS_LIST_KEY, "all", search, filter],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({ page: String(pageParam), pageSize: String(PAGE) });
      if (search) query.set("search", search);
      if (filter) query.set("state", filter);
      return api.get<AnalysisListResponse>(`/analyses?${query}`);
    },
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * PAGE < last.total ? pages.length + 1 : undefined),
    enabled: !!user,
    placeholderData: keepPreviousData,
    refetchOnMount: "always",
    // Something running changes while you look at it.
    refetchInterval: (q) => (q.state.data?.pages.some((p) => p.items.some((a) => statusLabel(a.status) === "In progress")) ? 8000 : false),
  });
  // A new investigation arriving between pages can shift one onto the next page.
  const items = [...new Map((list.data?.pages ?? []).flatMap((p) => p.items).map((a) => [a.id, a])).values()];
  const total = list.data?.pages[0]?.total ?? 0;
  const narrowed = !!search || !!filter;

  const remove = useMutation({
    mutationFn: (a: AnalysisListItem) => api.delete(`/analyses/${a.id}`),
    onSuccess: async (_, a) => {
      setSaid(`Deleted “${titleOf(a)}”.`);
      setDoomed(null);
      await client.invalidateQueries({ queryKey: ANALYSIS_LIST_KEY });
      heading.current?.focus({ preventScroll: true });
    },
  });
  // The dialog keeps its words while it closes.
  const lastDoomed = useRef<AnalysisListItem | null>(null);
  if (doomed) lastDoomed.current = doomed;

  const clear = () => {
    setTyped("");
    setSearch("");
    setFilter("");
  };

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <TopBar />
      <main className="w-full max-w-[1120px] flex-1 px-5 pb-20 pt-8 lg:px-11 lg:pt-12">
        <h1 ref={heading} tabIndex={-1} className="page-title outline-none">
          History
        </h1>

        {!loading && !user ? (
          <Note title="Sign in to see your investigations" text="Everything you've asked ORACLE is kept with your account.">
            <Link href={signInFrom("/app/history")} className="btn btn-primary">
              Sign in
            </Link>
          </Note>
        ) : (
          <>
            {(items.length > 0 || narrowed) && (
              <div className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative md:w-[340px]">
                  <Search aria-hidden className="pointer-events-none absolute left-0 top-1/2 h-5 w-5 -translate-y-1/2 text-secondary" />
                  <input
                    type="search"
                    value={typed}
                    maxLength={200}
                    onChange={(e) => setTyped(e.target.value)}
                    aria-label="Search your decisions"
                    placeholder="Search your decisions"
                    className="field-line pl-8 [&::-webkit-search-cancel-button]:hidden"
                  />
                </div>
                <div role="group" aria-label="Show" className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 lg:mx-0 lg:px-1">
                  {FILTERS.map((f) => (
                    <button key={f.key} type="button" aria-pressed={filter === f.key} onClick={() => setFilter(f.key)} className={`btn btn-sm ${filter === f.key ? "btn-primary" : "btn-secondary"}`}>
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p role="status" className="mt-6 min-h-[24px] text-base text-secondary">
              {said || (items.length > 0 ? `${total} ${total === 1 ? "investigation" : "investigations"}` : "")}
            </p>

            {list.isError && items.length === 0 ? (
              <Note title="Your history couldn't load" text="Nothing is lost. This is only a problem fetching the list.">
                <button type="button" onClick={() => void list.refetch()} className="btn btn-primary">
                  Try again
                </button>
              </Note>
            ) : !list.data ? (
              <Rows />
            ) : items.length === 0 ? (
              narrowed ? (
                <Note title="Nothing matches" text={search ? `No decision has “${search}” in its title${filter ? " under this filter" : ""}.` : "No investigations are in this state right now."}>
                  <button type="button" onClick={clear} className="btn btn-secondary">
                    Show everything
                  </button>
                </Note>
              ) : (
                <Note title="Nothing here yet" text="Each decision you put to ORACLE is kept here, with its findings, debate, verdict and every future you explore.">
                  <Link href="/app" className="btn btn-primary">
                    Start your first decision
                  </Link>
                </Note>
              )
            ) : (
              <>
                <ul className={`mt-2 border-b border-border transition-opacity ${list.isPlaceholderData ? "opacity-50" : ""}`}>
                  {items.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 border-t border-border">
                      <Link href={`/app/analysis/${a.id}`} className="group min-w-0 flex-1 py-5">
                        <span className="line-clamp-2 text-xl font-light leading-snug tracking-[-0.01em] underline-offset-[6px] group-hover:underline group-hover:decoration-1">{titleOf(a)}</span>
                        <span className="mt-1 flex flex-wrap gap-x-6 text-[15px] text-secondary">
                          <span>{story(a)}</span>
                          <time dateTime={a.createdAt} title={new Date(a.createdAt).toLocaleString()}>
                            {timeAgo(a.createdAt)}
                          </time>
                        </span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          remove.reset();
                          setSaid("");
                          setDoomed(a);
                        }}
                        aria-label={`Delete ${titleOf(a)}`}
                        title="Delete"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors hover:text-foreground"
                      >
                        <Trash2 className="h-[18px] w-[18px]" />
                      </button>
                    </li>
                  ))}
                </ul>
                {list.hasNextPage && (
                  <button type="button" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage} className="btn btn-secondary mt-8">
                    {list.isFetchingNextPage ? "Loading more" : "Show more"}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </main>

      <Confirm
        open={!!doomed}
        onClose={() => setDoomed(null)}
        onConfirm={() => doomed && remove.mutate(doomed)}
        busy={remove.isPending}
        error={remove.isError ? "It couldn't be deleted. Check your connection and try again." : null}
        title="Delete this investigation?"
        action={remove.isPending ? "Deleting" : "Delete"}
      >
        “{lastDoomed.current && titleOf(lastDoomed.current)}” goes for good, with its findings, debate, verdict and futures.
      </Confirm>
    </div>
  );
}

function Note({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 max-w-lg">
      <h2 className="text-2xl font-light tracking-[-0.02em]">{title}</h2>
      <p className="mt-3 text-base leading-relaxed text-secondary">{text}</p>
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Rows() {
  return (
    <div role="status" aria-label="Loading your investigations" className="mt-2">
      {[68, 52, 76, 44].map((w) => (
        <div key={w} aria-hidden className="border-t border-border py-5">
          <div className="ghost h-6" style={{ width: `${w}%` }} />
          <div className="ghost mt-3 h-4 w-40" />
        </div>
      ))}
    </div>
  );
}
