/**
 * Turns the saved verdict, findings and debate into the report people read.
 *
 * Pure functions. Every line traces back to a saved record; where the Judge
 * didn't say something, the report says so or leaves it out.
 */

import { agentLabel, buildDebateScript, displayText, INVESTIGATORS, type DebateLine } from "./narration";
import type {
  AgentExecution,
  DebateMessage,
  Evidence,
  Finding,
  Verdict,
  VerdictAction,
  VerdictClassification,
  VerdictCondition,
  VerdictPoint,
  VerdictRisk,
  VerdictSource,
} from "./oracle";
import { cleanForSpeech } from "./tts/speech-composer";
import type { Utterance } from "./voice-session";

/** Set in lines, because the words are the biggest thing on the page. */
export const CLASSIFICATION: Record<VerdictClassification, { lines: string[]; name: string; spoken: string }> = {
  PROCEED: { lines: ["Proceed"], name: "Proceed", spoken: "My verdict is: proceed." },
  PROCEED_WITH_CONDITIONS: {
    lines: ["Proceed", "with conditions"],
    name: "Proceed with conditions",
    spoken: "My verdict is: proceed, but with conditions.",
  },
  RECONSIDER: { lines: ["Reconsider"], name: "Reconsider", spoken: "My verdict is: reconsider." },
  DO_NOT_PROCEED: { lines: ["Do not", "proceed"], name: "Do not proceed", spoken: "My verdict is: do not proceed." },
  INSUFFICIENT_EVIDENCE: {
    lines: ["Insufficient", "evidence"],
    name: "Insufficient evidence",
    spoken: "My verdict is: there is not enough evidence to decide.",
  },
};

/** Older verdicts have no saved classification. Only the Judge's exact words count. */
function statedClassification(verdict: Verdict): VerdictClassification | null {
  const text = `${verdict.summary} ${verdict.assessment}`;
  const stated: [RegExp, VerdictClassification][] = [
    [/\bdo not proceed\b/i, "DO_NOT_PROCEED"],
    [/\bproceed with conditions\b/i, "PROCEED_WITH_CONDITIONS"],
    [/\binsufficient evidence\b/i, "INSUFFICIENT_EVIDENCE"],
  ];
  const found = stated.filter(([re]) => re.test(text));
  return found.length === 1 ? found[0][1] : null;
}

export interface Exchange {
  challenge: DebateLine;
  replies: DebateLine[];
  /** The finding under discussion. */
  finding: Finding | null;
  settled: boolean;
  /** e.g. "The Strategist revised the claim". */
  outcome: string;
}

export interface Trace {
  key: string;
  /** Who said it. Null for an outside source. */
  agent: string | null;
  title: string;
  body: string;
  evidence: Evidence[];
  exchanges: Exchange[];
}

export type Standing = "held" | "revised" | "conceded" | "disputed" | "unchallenged" | "challenger" | "missing";

export interface Position {
  agent: string;
  position: string;
  contribution: string | null;
  standing: Standing;
  /** The standing in words. */
  status: string;
  findings: Finding[];
  exchanges: Exchange[];
}

export interface VerdictReport {
  classification: VerdictClassification | null;
  recommendation: string;
  explanation: string;
  reason: { label: string; text: string } | null;
  intro: string;
  basis: string;
  strengths: VerdictPoint[];
  weaknesses: VerdictPoint[];
  opportunities: VerdictPoint[];
  assumptions: VerdictPoint[];
  questions: VerdictPoint[];
  risks: VerdictRisk[];
  conditions: VerdictCondition[];
  actions: VerdictAction[];
  exchanges: Exchange[];
  positions: Position[];
  trace: (sources: VerdictSource[]) => Trace[];
}

const SEVERITY_ORDER = ["CRITICAL", "HIGH", "MODERATE", "LOW"];
const severityRank = (r: VerdictRisk) => (r.severity ? SEVERITY_ORDER.indexOf(r.severity) : SEVERITY_ORDER.length);

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const firstSentences = (text: string, n: number) =>
  displayText(text)
    .split(/(?<=[.?!])\s+/)
    .slice(0, n)
    .join(" ");
const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

function buildExchanges(debate: DebateMessage[], findings: Finding[]): Exchange[] {
  const byId = new Map(findings.map((f) => [f.id, f]));
  const out: Exchange[] = [];
  for (const { lines } of buildDebateScript(debate, findings, { live: false, complete: true }).exchanges) {
    for (const challenge of lines.filter((l) => l.kind === "challenge")) {
      const { speaker, target } = challenge;
      const between = lines.filter(
        (l) =>
          (l.kind === "answer" && l.speaker === target && l.target === speaker) ||
          (l.kind === "followup" && l.speaker === speaker && l.target === target)
      );
      // Two challenges from one agent: keep replies with the finding they name.
      const sameFinding = between.filter((l) => l.findingIds.some((id) => challenge.findingIds.includes(id)));
      const replies = sameFinding.length > 0 ? sameFinding : between;
      const answer = replies.find((l) => l.kind === "answer");
      const who = `The ${agentLabel(target)}`;
      const settled = !!challenge.resolved;
      out.push({
        challenge,
        replies,
        finding: byId.get(challenge.findingIds[0]) ?? null,
        settled,
        outcome: !answer
          ? "Never answered"
          : !settled
            ? `Still open. The ${agentLabel(speaker)} wasn't convinced`
            : answer.action === "Concedes"
              ? `${who} conceded the point`
              : answer.action === "Revises"
                ? `${who} revised the claim`
                : `${who} answered it`,
      });
    }
  }
  return out;
}

function buildPositions(executions: AgentExecution[], findings: Finding[], exchanges: Exchange[]): Position[] {
  return INVESTIGATORS.map((agent): Position | null => {
    const exec = executions.find((e) => e.agentType === agent);
    if (!exec) return null;
    const mine = findings.filter((f) => f.agentExecutionId === exec.id);
    const base = { agent, findings: mine };
    if (exec.status !== "COMPLETED") {
      return {
        ...base,
        position: "Didn't finish investigating, so this view is missing from the verdict.",
        contribution: null,
        standing: "missing",
        status: "Not heard",
        exchanges: [],
      };
    }
    const received = exchanges.filter((e) => e.challenge.target === agent);
    const raised = exchanges.filter((e) => e.challenge.speaker === agent);
    const open = received.filter((e) => !e.settled).length;
    const gave = (action: string) => received.some((e) => e.replies.some((r) => r.action === action));
    const [standing, status]: [Standing, string] =
      open > 0
        ? ["disputed", "Still disputed"]
        : gave("Concedes")
          ? ["conceded", "Gave ground"]
          : gave("Revises")
            ? ["revised", "Revised under challenge"]
            : received.length > 0
              ? ["held", "Held up under challenge"]
              : raised.length > 0
                ? [
                    "challenger",
                    `Raised ${count(raised.length, "challenge")}, ${
                      raised.filter((e) => !e.settled).length || "none"
                    } still open`,
                  ]
                : ["unchallenged", "Not challenged"];
    const top = [...mine].sort((a, b) => b.confidence - a.confidence)[0];
    return {
      ...base,
      position:
        firstSentences(exec.output?.spoken_summary ?? exec.output?.summary ?? "", 2) ||
        `Published ${count(mine.length, "finding")}.`,
      contribution: top ? displayText(top.title) : null,
      standing,
      status,
      exchanges: [...received, ...raised],
    };
  }).filter((p): p is Position => !!p);
}

export function buildVerdictReport(
  verdict: Verdict,
  executions: AgentExecution[],
  findings: Finding[],
  debate: DebateMessage[],
  evidence: Evidence[]
): VerdictReport {
  const detail = executions.find((e) => e.agentType === "JUDGE" && e.output?.verdict)?.output?.verdict;
  const points = (texts: string[] | null): VerdictPoint[] => (texts ?? []).map((text) => ({ text, sources: [] }));

  const strengths = detail?.strengths ?? points(verdict.strengths);
  const weaknesses = detail?.weaknesses ?? points(verdict.weaknesses);
  const open = detail?.open ?? points(verdict.unresolvedAssumptions).map((p) => ({ ...p, kind: "ASSUMPTION" as const }));
  const risks = (detail?.risks ?? (verdict.risks ?? []).map((title): VerdictRisk => ({ title, sources: [] })))
    .slice()
    .sort((a, b) => severityRank(a) - severityRank(b));
  const classification = detail?.classification ?? statedClassification(verdict);

  const exchanges = buildExchanges(debate, findings);
  const execById = new Map(executions.map((e) => [e.id, e.agentType]));
  const findingById = new Map(findings.map((f) => [f.id, f]));
  const evidenceById = new Map(evidence.map((e) => [e.id, e]));

  const trace = (sources: VerdictSource[]): Trace[] => {
    const out: Trace[] = [];
    for (const source of sources) {
      if (source.type === "finding") {
        const f = findingById.get(source.id);
        if (!f) continue;
        out.push({
          key: f.id,
          agent: execById.get(f.agentExecutionId ?? "") ?? null,
          title: displayText(f.title),
          body: displayText(f.description),
          evidence: evidence.filter((e) => e.findingId === f.id),
          exchanges: exchanges.filter((e) => e.challenge.findingIds.includes(f.id)),
        });
      } else if (source.type === "evidence") {
        const e = evidenceById.get(source.id);
        if (e) out.push({ key: e.id, agent: null, title: e.title, body: e.excerpt ?? "", evidence: [e], exchanges: [] });
      }
    }
    // A debate turn already shown under its finding isn't repeated.
    for (const source of sources) {
      if (source.type !== "debate") continue;
      const has = (e: Exchange) => [e.challenge, ...e.replies].some((l) => l.messageId === source.id);
      const exchange = exchanges.find(has);
      if (!exchange || out.some((t) => t.exchanges.includes(exchange))) continue;
      const line = [exchange.challenge, ...exchange.replies].find((l) => l.messageId === source.id)!;
      out.push({
        key: source.id,
        agent: line.speaker,
        title: exchange.finding ? `On "${displayText(exchange.finding.title)}"` : "In the debate",
        body: "",
        evidence: [],
        exchanges: [exchange],
      });
    }
    return out;
  };

  const positions = buildPositions(executions, findings, exchanges);
  const heard = positions.filter((p) => p.standing !== "missing").length;
  const still = exchanges.filter((e) => !e.settled).length;
  const goingAhead = classification === "PROCEED";
  const reason =
    goingAhead && strengths[0]
      ? { label: "The strongest reason", text: strengths[0].text }
      : classification && weaknesses[0]
        ? { label: "What holds it back", text: weaknesses[0].text }
        : null;

  return {
    classification,
    recommendation: displayText(verdict.summary),
    explanation: displayText(verdict.assessment),
    reason,
    intro: `I've weighed ${count(findings.length, "finding")}${
      exchanges.length > 0 ? ` and ${count(exchanges.length, "challenge")}` : ""
    }.`,
    basis: [
      `${count(heard, "specialist")} contributed ${count(findings.length, "finding")}.`,
      exchanges.length > 0
        ? `${count(exchanges.length, "challenge was", "challenges were")} raised in the debate, and ${
            still === 0 ? "all were settled" : `${still} ${still === 1 ? "is" : "are"} still open`
          }.`
        : "No debate was recorded.",
      evidence.length > 0
        ? `${count(evidence.length, "outside source was", "outside sources were")} reviewed.`
        : "No outside sources were found, so this rests on reasoning alone.",
    ].join(" "),
    strengths,
    weaknesses,
    opportunities: detail?.opportunities ?? points(verdict.opportunities),
    assumptions: open.filter((p) => p.kind === "ASSUMPTION"),
    questions: open.filter((p) => p.kind === "QUESTION"),
    risks,
    conditions: detail?.conditions ?? [],
    actions: detail?.actions ?? (verdict.recommendations ?? []).map((title) => ({ title, sources: [] })),
    exchanges,
    positions,
    trace,
  };
}

/** What the Judge says aloud: only what is written at the top of the page. */
export function verdictUtterances(report: VerdictReport): Utterance[] {
  const say = (id: string, rawText: string, text = rawText, gap = 600): Utterance => ({
    id: `verdict-${id}`,
    agentType: "JUDGE",
    text: cleanForSpeech(text),
    rawText,
    stage: "VERDICT",
    gap,
  });
  const name = report.classification ? CLASSIFICATION[report.classification] : null;
  return [
    // The voice bar shows the intro, so it never gives the verdict away before the page does.
    say("class", report.intro, `${report.intro} ${name?.spoken ?? ""}`.trim()),
    // The verdict hangs in the air for a moment.
    say("recommendation", report.recommendation, undefined, 900),
    ...(report.explanation ? [say("explanation", report.explanation)] : []),
    ...(report.reason ? [say("reason", report.reason.text, `${report.reason.label}: ${lowerFirst(report.reason.text)}`, 700)] : []),
  ];
}

/** A change to try in Futures, in the person's words. The numbers come next, there. */
export function draftFromAssumption(text: string) {
  const plain = text.replace(/[.?!]+$/, "");
  return { name: `If not: ${plain}`.slice(0, 120), note: `Suppose this isn't true: ${lowerFirst(plain)}` };
}
export function draftFromCondition(text: string) {
  const plain = text.replace(/^if\s+/i, "").replace(/[.?!]+$/, "");
  return { name: `If ${lowerFirst(plain)}`.slice(0, 120), note: `Suppose this happens: ${lowerFirst(plain)}` };
}
