"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { agentColor } from "@/lib/agent-colors";
import { agentLabel, displayText } from "@/lib/narration";
import {
  displayDecisionTitle,
  type Analysis,
  type VerdictAction,
  type VerdictCondition,
  type VerdictPoint,
  type VerdictRisk,
  type VerdictSource,
} from "@/lib/oracle";
import {
  CLASSIFICATION,
  draftFromAssumption,
  draftFromCondition,
  type Exchange,
  type Position,
  type Trace,
  type VerdictReport,
} from "@/lib/verdict";
import type { VoiceSession } from "@/lib/voice-session";
import type { FutureDraft } from "./futures-view";
import { VerdictReveal } from "./verdict-reveal";
import styles from "./verdict.module.css";

interface Props {
  analysis: Analysis;
  report: VerdictReport;
  decidedAt?: string;
  voice: VoiceSession;
  /** Names of the futures that exist so far. Empty while they are being modelled. */
  futures: { id: string; name: string }[];
  futuresPending: boolean;
  onStage: (stage: "investigate" | "debate" | "futures") => void;
  onTest: (draft: FutureDraft) => void;
  onAsk: (question: string) => void;
}

export function VerdictView({
  analysis,
  report,
  decidedAt,
  voice,
  futures,
  futuresPending,
  onStage,
  onTest,
  onAsk,
}: Props) {
  const page = useRef<HTMLDivElement>(null);
  const reading = useRef<HTMLDivElement>(null);
  const name = report.classification ? CLASSIFICATION[report.classification].name : null;
  const { trace } = report;
  const openPoints = report.exchanges.filter((e) => !e.settled);
  const test = futures.length > 0 ? onTest : null;

  const sections = [
    { id: "for", label: "The case for", show: report.strengths.length > 0 },
    { id: "against", label: "The case against", show: report.weaknesses.length > 0 || report.exchanges.length > 0 },
    { id: "assumptions", label: "What it depends on", show: report.assumptions.length > 0 || report.questions.length > 0 },
    { id: "positions", label: "Where each agent stands", show: report.positions.length > 0 },
    { id: "risks", label: "Risks", show: report.risks.length > 0 },
    { id: "change", label: "What would change it", show: report.conditions.length > 0 },
    { id: "actions", label: "What to do next", show: report.actions.length > 0 },
  ].filter((s) => s.show);
  const shows = (id: string) => sections.some((s) => s.id === id);
  const current = useCurrentSection(page, sections.map((s) => s.id).join());

  const scrollTo = (el: Element | null | undefined) =>
    el?.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });

  const source = (sources: VerdictSource[]) => <Sources traces={trace(sources)} onAsk={onAsk} />;

  return (
    <div ref={page} className={styles.page} tabIndex={-1}>
      <VerdictReveal
        analysisId={analysis.id}
        report={report}
        executions={analysis.agentExecutions ?? []}
        voice={voice}
        onRead={() => scrollTo(reading.current)}
      />

      <div ref={reading} className="border-t border-border">
        <article className={styles.report}>
          <nav aria-label="In this report" className={`${styles.contents} hidden lg:block`}>
            <ul className="space-y-1">
              {sections.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => scrollTo(document.getElementById(`verdict-${s.id}`))}
                    aria-current={current === s.id ? "true" : undefined}
                    className={`min-h-[36px] text-left text-[15px] leading-snug transition-colors hover:text-foreground ${
                      current === s.id ? "text-white" : "text-secondary"
                    }`}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="min-w-0">
            <header>
              <p className={styles.quiet}>You asked</p>
              <h2 className="mt-1">{displayDecisionTitle(analysis.decision.title)}</h2>
              <p className="mt-6 text-xl leading-snug">
                {name && <strong className="font-semibold">{name}. </strong>}
                {report.recommendation}
              </p>
              <p className={`${styles.quiet} mt-4 max-w-[60ch]`}>{report.basis}</p>
              <dl className={`${styles.quiet} mt-4 flex flex-wrap gap-x-8 gap-y-1 text-[15px]`}>
                {decidedAt && (
                  <div className="flex gap-2">
                    <dt>Decided</dt>
                    <dd className="text-foreground">
                      {new Date(decidedAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
                    </dd>
                  </div>
                )}
                <div className="flex gap-2">
                  <dt>Reference</dt>
                  <dd className="tabular-nums text-foreground">{analysis.id.slice(-8)}</dd>
                </div>
              </dl>
              {!report.classification && (
                <p className={`${styles.quiet} mt-4 max-w-[60ch]`}>
                  The Judge didn&apos;t record a classification for this analysis, so its recommendation stands on its own.
                </p>
              )}
            </header>

            {shows("for") && (
              <Section id="for" title="The case for going ahead">
                <Points points={report.strengths} source={source} />
              </Section>
            )}

            {shows("against") && (
              <Section id="against" title="The case against">
                {report.weaknesses.length > 0 && <Points points={report.weaknesses} source={source} />}
                {report.exchanges.length > 0 && (
                  <>
                    <h3 className="mt-14 text-xl font-medium">Challenges raised in the debate</h3>
                    <ul className={`${styles.rows} mt-5`}>
                      {report.exchanges.map((e) => (
                        <li key={e.challenge.id} className="py-5">
                          <Challenge exchange={e} />
                        </li>
                      ))}
                    </ul>
                    <TextButton onClick={() => onStage("debate")}>Go back to the full debate</TextButton>
                  </>
                )}
              </Section>
            )}

            {shows("assumptions") && (
              <Section id="assumptions" title="What it depends on">
                {report.assumptions.length > 0 && (
                  <>
                    <p className={`${styles.quiet} mt-4`}>
                      The verdict holds only if these turn out to be true.
                      {!test && futuresPending && " You can test them once the futures have been modelled."}
                    </p>
                    <Points
                      points={report.assumptions}
                      source={source}
                      action={test && ((p) => <TextButton onClick={() => test(draftFromAssumption(p.text))}>Test this assumption</TextButton>)}
                    />
                  </>
                )}
                {report.questions.length > 0 && (
                  <>
                    <h3 className="mt-14 text-xl font-medium">Nobody could establish</h3>
                    <Points points={report.questions} source={source} />
                  </>
                )}
              </Section>
            )}

            {shows("positions") && (
              <Section id="positions" title="Where each agent stands">
                {openPoints.length > 0 && (
                  <p className="mt-4">
                    They still disagree on {openPoints.length === 1 ? "one point" : `${openPoints.length} points`}:{" "}
                    {openPoints
                      .map((e) => `the ${agentLabel(e.challenge.speaker)} and the ${agentLabel(e.challenge.target)}`)
                      .filter((v, i, all) => all.indexOf(v) === i)
                      .join("; ")}
                    .
                  </p>
                )}
                <ul className={`${styles.rows} mt-6`}>
                  {report.positions.map((p) => (
                    <li key={p.agent} className="py-6">
                      <AgentPosition position={p} trace={trace} onAsk={onAsk} />
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {shows("risks") && (
              <Section id="risks" title="What could go wrong">
                <ul className={`${styles.rows} mt-6`}>
                  {report.risks.map((r) => (
                    <li key={r.title} className="py-7">
                      <Risk risk={r}>{source(r.sources)}</Risk>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {shows("change") && (
              <Section id="change" title="What would change this verdict">
                <Conditions conditions={report.conditions} source={source} onTest={test} />
              </Section>
            )}

            {shows("actions") && (
              <Section id="actions" title="What to do next">
                <ol className={`${styles.rows} mt-6`}>
                  {report.actions.map((a, i) => (
                    <li key={a.title} className="grid grid-cols-[2.2rem_minmax(0,1fr)] py-6">
                      <span className="text-xl font-medium tabular-nums text-secondary">{i + 1}</span>
                      <Action action={a}>{source(a.sources)}</Action>
                    </li>
                  ))}
                </ol>
              </Section>
            )}
          </div>
        </article>
      </div>

      <IntoFutures
        title={displayDecisionTitle(analysis.decision.title)}
        futures={futures}
        pending={futuresPending}
        onGo={() => onStage("futures")}
      />
    </div>
  );
}

function useCurrentSection(page: React.RefObject<HTMLDivElement | null>, ids: string) {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    const read = () => {
      const line = el.getBoundingClientRect().top + el.clientHeight * 0.35;
      let at: string | null = null;
      for (const id of ids.split(",")) {
        const top = document.getElementById(`verdict-${id}`)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) at = id;
      }
      setCurrent(at);
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    return () => el.removeEventListener("scroll", read);
  }, [page, ids]);
  return current;
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={`verdict-${id}`} aria-label={title} className={styles.section}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-[44px] items-center text-left text-[15px] font-medium underline decoration-white/30 underline-offset-[5px] transition-colors hover:decoration-white"
    >
      {children}
    </button>
  );
}

function AgentName({ agent }: { agent: string }) {
  return (
    <span className="font-semibold" style={{ color: agentColor(agent) }}>
      {agentLabel(agent)}
    </span>
  );
}

function Points({
  points,
  source,
  action,
}: {
  points: VerdictPoint[];
  source: (s: VerdictSource[]) => ReactNode;
  action?: ((p: VerdictPoint) => ReactNode) | null;
}) {
  return (
    <ul className={`${styles.rows} mt-6`}>
      {points.map((p) => (
        <li key={p.text} className="py-5">
          <p className="text-lg leading-snug">{p.text}</p>
          <div className="mt-1 flex flex-col items-start">
            {action?.(p)}
            {source(p.sources)}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Who a statement rests on. Opens to the finding, its sources and the argument about it. */
function Sources({ traces, onAsk }: { traces: Trace[]; onAsk: (q: string) => void }) {
  if (traces.length === 0) return null;
  const agents = [...new Set(traces.map((t) => t.agent))];
  return (
    <details className={`${styles.source} w-full`}>
      <summary>
        <span>Based on</span>
        {agents.map((a) => (a ? <AgentName key={a} agent={a} /> : <span key="web">an outside source</span>))}
      </summary>
      <div className="mt-2 space-y-8 border-l border-border pb-2 pl-5">
        {traces.map((t) => (
          <TraceBody key={t.key} trace={t} onAsk={onAsk} />
        ))}
      </div>
    </details>
  );
}

function TraceBody({ trace, onAsk }: { trace: Trace; onAsk: (q: string) => void }) {
  return (
    <div>
      <p className="font-medium">
        {trace.agent && (
          <>
            <AgentName agent={trace.agent} />{" "}
          </>
        )}
        {trace.title}
      </p>
      {trace.body && <p className="mt-1 text-base text-secondary">{trace.body}</p>}
      {trace.evidence.length > 0 ? (
        <ul className="mt-2">
          {trace.evidence.map((e) => (
            <li key={e.id}>
              <a
                href={/^https?:\/\//i.test(e.url) ? e.url : undefined}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center text-[15px] underline decoration-white/30 underline-offset-[5px] hover:decoration-white"
              >
                {e.title}
                {e.publisher ? `, ${e.publisher}` : ""}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        trace.body && <p className={`${styles.quiet} mt-1 text-[15px]`}>No outside source backs this up.</p>
      )}
      {trace.exchanges.map((e) => (
        <Exchanged key={e.challenge.id} exchange={e} />
      ))}
      <TextButton onClick={() => onAsk(`About "${trace.title}": `)}>Ask ORACLE about this</TextButton>
    </div>
  );
}

function Exchanged({ exchange }: { exchange: Exchange }) {
  return (
    <div className="mt-4 space-y-2 text-base">
      {[exchange.challenge, ...exchange.replies].map((l) => (
        <p key={l.id}>
          <AgentName agent={l.speaker} /> <span className="text-secondary">{l.text}</span>
        </p>
      ))}
      <Outcome exchange={exchange} />
    </div>
  );
}

function Outcome({ exchange }: { exchange: Exchange }) {
  return (
    <p className={`text-[15px] ${exchange.settled ? styles.quiet : "font-medium text-white"}`}>{exchange.outcome}.</p>
  );
}

function Challenge({ exchange }: { exchange: Exchange }) {
  const { challenge, replies, finding } = exchange;
  return (
    <>
      <p className={`${styles.quiet} text-[15px]`}>
        <AgentName agent={challenge.speaker} /> to the <AgentName agent={challenge.target ?? ""} />
        {finding && <>, on “{displayText(finding.title)}”</>}
      </p>
      <p className="mt-1.5 text-lg leading-snug">{challenge.text}</p>
      <div className="mt-2">
        <Outcome exchange={exchange} />
      </div>
      {replies.length > 0 && (
        <details className={styles.source}>
          <summary>How they answered</summary>
          <div className="mt-1 space-y-2 border-l border-border pb-2 pl-5 text-base">
            {replies.map((l) => (
              <p key={l.id}>
                <AgentName agent={l.speaker} /> <span className="text-secondary">{l.text}</span>
              </p>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function AgentPosition({
  position: p,
  trace,
  onAsk,
}: {
  position: Position;
  trace: (s: VerdictSource[]) => Trace[];
  onAsk: (q: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const loud = p.standing === "disputed" || p.standing === "conceded";
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h3 className="text-lg">
          <AgentName agent={p.agent} />
        </h3>
        <span className={`text-[15px] ${loud ? "font-medium text-white" : styles.quiet}`}>{p.status}</span>
      </div>
      <p className="mt-1.5">{p.position}</p>
      {p.contribution && (
        <p className={`${styles.quiet} mt-1`}>
          Main contribution: <span className="text-foreground">{p.contribution}</span>
        </p>
      )}
      {p.findings.length > 0 && (
        <details className={styles.source} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>
            {p.findings.length === 1 ? "The finding" : `${p.findings.length} findings`}
            {p.exchanges.length > 0 ? " and the argument" : ""}
          </summary>
          {open && (
            <div className="mt-2 space-y-8 border-l border-border pb-2 pl-5">
              {trace(p.findings.map((f) => ({ type: "finding", id: f.id }))).map((t) => (
                <TraceBody key={t.key} trace={t} onAsk={onAsk} />
              ))}
            </div>
          )}
        </details>
      )}
    </>
  );
}

const SEVERITY = { CRITICAL: "Critical", HIGH: "High", MODERATE: "Moderate", LOW: "Low" };

function Risk({ risk, children }: { risk: VerdictRisk; children: ReactNode }) {
  return (
    <div className={styles.risk} data-severity={risk.severity}>
      <p className={`text-[15px] ${risk.severity === "CRITICAL" ? "font-semibold" : styles.quiet}`}>
        {risk.severity ? SEVERITY[risk.severity] : "Severity not rated"}
      </p>
      <h4 className="mt-1">{risk.title}</h4>
      {risk.explanation && <p className="mt-2">{risk.explanation}</p>}
      {(risk.consequence || risk.mitigation) && (
        <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {risk.consequence && (
            <div>
              <dt className={`${styles.quiet} text-[15px]`}>If it happens</dt>
              <dd>{risk.consequence}</dd>
            </div>
          )}
          {risk.mitigation && (
            <div>
              <dt className={`${styles.quiet} text-[15px]`}>How to guard against it</dt>
              <dd>{risk.mitigation}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="mt-2">{children}</div>
    </div>
  );
}

function Conditions({
  conditions,
  source,
  onTest,
}: {
  conditions: VerdictCondition[];
  source: (s: VerdictSource[]) => ReactNode;
  onTest: ((d: FutureDraft) => void) | null;
}) {
  const groups = [
    { title: "Would strengthen the case", items: conditions.filter((c) => c.effect === "STRENGTHENS") },
    { title: "Would weaken it", items: conditions.filter((c) => c.effect === "WEAKENS") },
    { title: "Would make a difference", items: conditions.filter((c) => !c.effect) },
  ].filter((g) => g.items.length > 0);
  return groups.map((g) => (
    <div key={g.title} className="mt-10">
      <h3 className="text-xl font-medium">{g.title}</h3>
      <ul className={`${styles.rows} mt-4`}>
        {g.items.map((c) => (
          <li key={c.if} className="py-5">
            <p className="text-lg leading-snug">{/^if\b/i.test(c.if) ? c.if : `If ${c.if[0].toLowerCase()}${c.if.slice(1)}`}</p>
            <p className="mt-1.5 text-secondary">
              {c.then[0].toUpperCase() + c.then.slice(1)}
              {/[.!?]$/.test(c.then) ? "" : "."}
            </p>
            <div className="mt-1 flex flex-col items-start">
              {onTest && <TextButton onClick={() => onTest(draftFromCondition(c.if))}>Test this in Futures</TextButton>}
              {source(c.sources)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  ));
}

const PRIORITY = { FIRST: "Do this first", NEXT: "Next", LATER: "Later" };

function Action({ action: a, children }: { action: VerdictAction; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-xl font-medium leading-snug">{a.title}</h3>
      {a.priority && <p className={`${styles.quiet} text-[15px]`}>{PRIORITY[a.priority]}</p>}
      {a.explanation && <p className="mt-2">{a.explanation}</p>}
      {a.purpose && (
        <p className="mt-2">
          <span className={styles.quiet}>Why: </span>
          {a.purpose}
        </p>
      )}
      {a.dependsOn && (
        <p className="mt-1">
          <span className={styles.quiet}>Needs: </span>
          {a.dependsOn}
        </p>
      )}
      <div className="mt-1">{children}</div>
    </div>
  );
}

// ─── The way into Futures ─────────────────────────────────────────────────────

/** The decision as the root of what comes next. Branches carry real names or none. */
function IntoFutures({
  title,
  futures,
  pending,
  onGo,
}: {
  title: string;
  futures: { id: string; name: string }[];
  pending: boolean;
  onGo: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.35 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const go = () => {
    setLeaving(true);
    setTimeout(onGo, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 520);
  };
  const named = futures.slice(0, 5);
  const branches = useMemo(() => {
    const n = named.length || 3;
    return Array.from({ length: n }, (_, i) => 30 + (i * 240) / Math.max(1, n - 1));
  }, [named.length]);

  return (
    <section
      ref={ref}
      aria-label="Possible futures"
      className={styles.futures}
      {...(seen ? { "data-seen": "" } : {})}
      {...(leaving ? { "data-leaving": "" } : {})}
    >
      <div className="mx-auto grid max-w-[1120px] items-center gap-12 px-5 py-20 lg:grid-cols-2 lg:px-11 lg:py-32">
        <div>
          <h2 className="max-w-[18ch] text-[clamp(30px,4vw,50px)] font-light leading-[1.1] tracking-[-0.03em]">
            What happens if you choose differently?
          </h2>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-secondary">
            A verdict tells you what the evidence supports today. Change an assumption and see where it leads. This
            verdict stays exactly as it is.
          </p>
          <button
            type="button"
            onClick={go}
            disabled={futures.length === 0 && !pending}
            className="btn btn-primary mt-8"
          >
            Explore possible futures
          </button>
          {futures.length === 0 && (
            <p role="status" className="mt-3 text-[15px] text-secondary">
              {pending ? "The Simulator is still modelling them." : "No futures were modelled for this analysis."}
            </p>
          )}
        </div>
        <div aria-hidden className="relative">
          <svg viewBox="0 0 520 300" className="block w-full overflow-visible">
            <circle cx="162" cy="150" r="6" fill="#F5F5F5" />
            {branches.map((y, i) => (
              <path key={i} d={`M 168 150 C 260 150 240 ${y} 350 ${y}`} pathLength={1} fill="none" stroke="#F5F5F5" strokeOpacity={0.55} strokeWidth="1.5" />
            ))}
          </svg>
          {named.map((f, i) => (
            <span
              key={f.id}
              className="absolute left-[69%] line-clamp-2 w-[31%] -translate-y-1/2 text-[15px] leading-tight"
              style={{ top: `${(branches[i] / 300) * 100}%` }}
            >
              {f.name}
            </span>
          ))}
          <span className="absolute left-0 top-1/2 line-clamp-5 w-[27%] -translate-y-1/2 text-right text-sm leading-tight text-secondary">{title}</span>
        </div>
      </div>
    </section>
  );
}
