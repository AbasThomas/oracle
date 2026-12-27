/**
 * Turns what the pipeline actually did into what people read and hear.
 *
 * Pure functions over the event log, findings and debate records: nothing here
 * invents progress. If an event didn't happen, there is no line for it.
 */

import type { Utterance } from "./voice-session";
import {
  AGENT_META,
  type AgentExecution,
  type DebateMessage,
  type Finding,
  type LoggedEvent,
} from "./oracle";
import { cleanForSpeech, composeDebateSpeech, composeInvestigationStart } from "./tts/speech-composer";

/** The five specialists whose work makes up the investigation, in running order. */
export const INVESTIGATORS = ["STRATEGIST", "SKEPTIC", "RED_TEAM", "ADVOCATE", "RESEARCHER"] as const;

const FINISHED = ["COMPLETED", "FAILED", "SKIPPED"];

export function agentKey(name: string | null | undefined): string {
  return (name ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

export function agentLabel(name: string | null | undefined): string {
  const key = agentKey(name);
  return AGENT_META[key]?.label ?? (name || "ORACLE");
}

/** Text for reading: no database ids, tidy spacing. */
export function displayText(text: string): string {
  return text
    .replace(/\b(?:c[a-z0-9]{20,}|[a-f0-9]{24,})\b/gi, "that finding")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function sentences(text: string, max: number): string {
  return cleanForSpeech(text)
    .split(/(?<=[.?!])\s+/)
    .filter(Boolean)
    .slice(0, max)
    .join(" ");
}

function asSentence(text: string): string {
  const t = displayText(text);
  return /[.?!]$/.test(t) ? t : `${t}.`;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function listOf(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];
const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);

// ─── Investigation ────────────────────────────────────────────────────────────

export type ActivityKind = "briefing" | "started" | "progress" | "finding" | "finished" | "failed" | "ready";

export interface Activity {
  id: string;
  at: string;
  agent: string;
  kind: ActivityKind;
  text: string;
  findingId?: string;
  category?: string;
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);

/** One entry per meaningful event, oldest first. */
export function buildActivity(
  events: LoggedEvent[],
  executions: AgentExecution[],
  findings: Finding[],
): Activity[] {
  const out: Activity[] = [];
  for (const event of events) {
    const data = event.data ?? {};
    const agent = agentKey(str(data.agent));
    const entry = (kind: ActivityKind, id: string, text: string, more: Partial<Activity> = {}) =>
      out.push({ id, at: event.timestamp, agent: agent || "ORACLE", kind, text, ...more });

    if (event.type === "analysis.started") {
      entry(
        "briefing",
        "briefing",
        "I've briefed the five specialists. They report in one at a time, starting with the Strategist.",
      );
      continue;
    }
    if (!(INVESTIGATORS as readonly string[]).includes(agent)) continue;

    switch (event.type) {
      case "agent.started":
        entry("started", `start-${agent}`, str(data.narration) ?? composeInvestigationStart(agent));
        break;
      case "agent.progress":
        if (data.kind === "evidence") {
          const count = Number(data.count) || 0;
          entry(
            "progress",
            `evidence-${agent}`,
            count > 0
              ? `I've found ${plural(count, "source")}. Now I'm checking which ones hold up.`
              : "I found no outside sources, so I'll mark anything I can't verify.",
          );
        }
        break;
      case "finding.created": {
        const findingId = str(data.findingId) ?? undefined;
        entry(
          "finding",
          `finding-${findingId ?? out.length}`,
          displayText(str(data.title) ?? "New finding"),
          {
            findingId,
            category: str(data.category)?.toLowerCase(),
          },
        );
        break;
      }
      case "agent.completed":
        entry(
          "finished",
          `done-${agent}`,
          sentences(str(data.spoken_summary) ?? str(data.summary) ?? "", 3) ||
            `I've finished, with ${plural(Number(data.findingsCount) || 0, "finding")}.`,
        );
        break;
      case "agent.failed":
        entry("failed", `failed-${agent}`, "I couldn't finish my part of this investigation.");
        break;
    }
  }
  if (out.length > 0) return dedupe(out);

  // No event log (older analyses): rebuild the outcome from the saved results.
  for (const agent of INVESTIGATORS) {
    const exec = executions.find((e) => e.agentType === agent);
    if (!exec) continue;
    const mine = findings.filter((f) => f.agentExecutionId === exec.id);
    for (const f of mine) {
      out.push({
        id: `finding-${f.id}`,
        at: f.createdAt,
        agent,
        kind: "finding",
        text: displayText(f.title),
        findingId: f.id,
        category: f.category.toLowerCase(),
      });
    }
    if (exec.status === "COMPLETED") {
      out.push({
        id: `done-${agent}`,
        at: exec.completedAt ?? exec.startedAt ?? "",
        agent,
        kind: "finished",
        text:
          sentences(exec.output?.summary ?? "", 3) ||
          `I've finished, with ${plural(mine.length, "finding")}.`,
      });
    }
  }
  return out;
}

/** A retried agent reports twice. Only its latest word on each point counts. */
function dedupe(entries: Activity[]): Activity[] {
  const last = new Map(entries.map((e, i) => [e.id, i]));
  return entries.filter((e, i) => last.get(e.id) === i);
}

export function investigationFinished(executions: AgentExecution[]): boolean {
  return INVESTIGATORS.every((agent) => {
    const exec = executions.find((e) => e.agentType === agent);
    return !!exec && FINISHED.includes(exec.status);
  });
}

const CATEGORY_NOUN: Record<string, [string, string]> = {
  opportunity: ["opportunity", "opportunities"],
  recommendation: ["recommendation", "recommendations"],
  risk: ["risk", "risks"],
  weakness: ["weakness", "weaknesses"],
  assumption: ["assumption to test", "assumptions to test"],
};

export function categoryLabel(category: string | null | undefined): string {
  const key = (category ?? "").toLowerCase();
  if (key === "assumption") return "Assumption";
  return key ? key[0].toUpperCase() + key.slice(1) : "Finding";
}

export function countByCategory(findings: Finding[]): { category: string; label: string; count: number }[] {
  return Object.entries(CATEGORY_NOUN)
    .map(([category, [one, many]]) => {
      const count = findings.filter((f) => f.category.toLowerCase() === category).length;
      return { category, count, label: count === 1 ? one : many };
    })
    .filter((c) => c.count > 0);
}

/** ORACLE's closing line, from the real totals. */
export function composeInvestigationSummary(findings: Finding[], executions: AgentExecution[]): string {
  const missing = INVESTIGATORS.filter(
    (a) => executions.find((e) => e.agentType === a)?.status !== "COMPLETED",
  ).map(agentLabel);
  const finished = INVESTIGATORS.length - missing.length;
  const counts = countByCategory(findings).map((c) => `${c.count} ${c.label}`);
  return [
    "Investigation complete.",
    counts.length > 0
      ? `${numberWord(finished)} ${finished === 1 ? "specialist" : "specialists"} surfaced ${listOf(counts)}.`
      : "The specialists published no findings.",
    missing.length > 0 ? `The ${listOf(missing)} couldn't finish, so that view is missing.` : "",
    counts.length > 0 ? "The findings are ready for discussion." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

const DISCOVERY_ORDER: Record<string, string[]> = {
  STRATEGIST: ["recommendation", "opportunity"],
  ADVOCATE: ["opportunity", "recommendation"],
  SKEPTIC: ["assumption", "weakness", "risk"],
  RED_TEAM: ["risk", "weakness"],
  RESEARCHER: ["risk", "opportunity", "weakness"],
};

const DISCOVERY_LEAD: Record<string, string[]> = {
  opportunity: ["I think there's an opening here.", "Here's something in our favour.", "I've found an opportunity."],
  recommendation: ["Here's what I'd do.", "I have a suggestion.", "If it were up to me:"],
  risk: ["Here's what worries me.", "I've found a risk.", "This one could hurt."],
  weakness: ["There's a weak spot here.", "I've found a soft spot.", "This part doesn't hold up yet."],
  assumption: ["We're assuming something here.", "Nobody's checked this yet.", "This needs testing."],
};

/** Stable small number from a string: varied across lines, the same on replay. */
function hash(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

function pick(options: string[], seed: string): string {
  return options[hash(seed) % options.length];
}

/**
 * How a line is delivered. People don't leave the same silence every time or
 * talk at one speed: they cut in, hesitate before giving ground, and take a
 * breath before a new subject.
 */
function deliver(id: string, gap: number, pace = 1): { gap: number; pace: number } {
  const h = hash(id);
  return {
    gap: Math.round(gap * (0.82 + ((h % 37) / 36) * 0.36)),
    pace: Number((pace * (0.98 + (((h >> 5) % 21) / 20) * 0.04)).toFixed(3)),
  };
}

/** The one finding worth interrupting for: closest to the agent's job, then most certain. */
function headline(agent: string, entries: Activity[], findings: Finding[]): Activity | null {
  const order = DISCOVERY_ORDER[agent] ?? [];
  const rank = (e: Activity) => {
    const i = order.indexOf(e.category ?? "");
    return i < 0 ? order.length : i;
  };
  const sure = (e: Activity) => findings.find((f) => f.id === e.findingId)?.confidence ?? 0;
  return [...entries].sort((a, b) => rank(a) - rank(b) || sure(b) - sure(a))[0] ?? null;
}

/**
 * What is worth saying aloud, in order. An agent that has moved on no longer
 * announces what it was about to do, so the voice never describes stale work.
 */
export function buildInvestigationScript(
  activity: Activity[],
  findings: Finding[],
  closing: string | null,
): Utterance[] {
  const script: Utterance[] = [];
  const say = (id: string, agentType: string, text: string, rawText = text) =>
    script.push({
      id,
      agentType,
      text: cleanForSpeech(text),
      rawText,
      stage: "INVESTIGATION",
      // Carrying on is quicker than handing over to someone else.
      ...deliver(id, script[script.length - 1]?.agentType === agentType ? 380 : 650),
    });

  const agents = [...new Set(activity.map((a) => a.agent))];
  for (const agent of agents) {
    const mine = activity.filter((a) => a.agent === agent);
    const kind = (k: ActivityKind) => mine.find((a) => a.kind === k);
    const over = kind("finished") ?? kind("failed");
    if (agent === "ORACLE") {
      if (activity.length === mine.length || !activity.some((a) => a.kind === "finished")) {
        for (const a of mine) say(a.id, agent, a.text);
      }
      continue;
    }
    if (!over) {
      const latest = kind("progress") ?? kind("started");
      if (latest) say(latest.id, agent, latest.text);
      continue;
    }
    if (over.kind === "finished") {
      const top = headline(
        agent,
        mine.filter((a) => a.kind === "finding"),
        findings,
      );
      if (top)
        say(
          `say-${top.id}`,
          agent,
          `${pick(DISCOVERY_LEAD[top.category ?? ""] ?? ["I've found something."], agent + top.id)} ${asSentence(top.text)}`,
        );
    }
    say(over.id, agent, over.text);
  }
  if (closing) say("investigation-ready", "ORACLE", closing);
  return script;
}

// ─── Debate ───────────────────────────────────────────────────────────────────

export type LineKind = "open" | "present" | "challenge" | "answer" | "followup" | "close";

export interface DebateLine {
  id: string;
  speaker: string;
  target: string | null;
  kind: LineKind;
  /** e.g. "Challenges", "Concedes". */
  action: string;
  text: string;
  findingIds: string[];
  /** The stored message behind this line, when there is one. */
  messageId?: string;
  resolved?: boolean;
}

export interface DebateExchange {
  id: string;
  /** Whose finding is on the table. */
  owner: string;
  topic: string;
  lines: DebateLine[];
}

export interface DebateScript {
  opening: DebateLine | null;
  exchanges: DebateExchange[];
  closing: DebateLine | null;
  lines: DebateLine[];
  unresolved: number;
  /** Someone who has been challenged and hasn't answered yet. */
  awaiting: string | null;
}

const ACTION: Record<string, string> = {
  CHALLENGE: "Challenges",
  DEFENSE: "Defends",
  COUNTERARGUMENT: "Pushes back",
  REVISION: "Revises",
  CONCESSION: "Concedes",
};

/**
 * Puts stored messages into the order of a conversation: a finding is put on the
 * table, challenged, and answered, before the next one comes up.
 */
export function buildDebateScript(
  messages: DebateMessage[],
  findings: Finding[],
  opts: { live: boolean; complete: boolean },
): DebateScript {
  const findingById = new Map(findings.map((f) => [f.id, f]));
  const sorted = [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const challenges = sorted.filter((m) => m.messageType.toUpperCase() === "CHALLENGE");
  const isFollowUp = (m: DebateMessage) => m.round >= 3;
  const answers = sorted.filter((m) => m.messageType.toUpperCase() !== "CHALLENGE" && !isFollowUp(m));
  const followUps = sorted.filter((m) => m.messageType.toUpperCase() !== "CHALLENGE" && isFollowUp(m));
  const used = new Set<string>();

  const toLine = (m: DebateMessage, target: string | null): DebateLine => {
    const type = m.messageType.toUpperCase();
    return {
      id: m.id,
      messageId: m.id,
      speaker: agentKey(m.authorAgent),
      target,
      kind: type === "CHALLENGE" ? "challenge" : isFollowUp(m) ? "followup" : "answer",
      action: !isFollowUp(m)
        ? (ACTION[type] ?? "Responds")
        : type === "CONCESSION"
          ? "Accepts"
          : "Isn't convinced",
      text: displayText(m.content),
      findingIds: (m.referencedFindings ?? []).filter((id) => findingById.has(id)),
      resolved: m.resolutionStatus?.toUpperCase() === "RESOLVED",
    };
  };

  const owners = [...new Set(challenges.map((m) => agentKey(m.targetAgent)).filter(Boolean))];
  const exchanges: DebateExchange[] = owners.map((owner) => {
    const mine = challenges.filter((m) => agentKey(m.targetAgent) === owner);
    const replies = answers.filter((m) => agentKey(m.authorAgent) === owner);
    const lines: DebateLine[] = [];
    const presented = new Set<string>();
    let topic = "";
    for (const challenge of mine) {
      const finding = (challenge.referencedFindings ?? []).map((id) => findingById.get(id)).find(Boolean);
      if (finding && !presented.has(finding.id)) {
        presented.add(finding.id);
        topic ||= displayText(finding.title);
        lines.push({
          id: `present-${finding.id}`,
          speaker: owner,
          target: null,
          kind: "present",
          action: "Presents",
          text: `${asSentence(finding.title)} ${sentences(displayText(finding.description), 1)}`.trim(),
          findingIds: [finding.id],
        });
      }
      const challenger = agentKey(challenge.authorAgent);
      lines.push(toLine(challenge, owner));
      const reply = replies.find((r) => !used.has(r.id) && agentKey(r.targetAgent) === challenger);
      if (reply) {
        used.add(reply.id);
        lines.push(toLine(reply, challenger));
      }
    }
    for (const r of replies) {
      if (used.has(r.id)) continue;
      used.add(r.id);
      const to = agentKey(r.targetAgent);
      lines.push(toLine(r, AGENT_META[to] ? to : agentKey(mine[mine.length - 1].authorAgent)));
    }
    // The challenger has the last word on whether that settled it.
    for (const m of followUps) {
      if (agentKey(m.targetAgent) !== owner) continue;
      used.add(m.id);
      lines.push(toLine(m, owner));
    }
    return { id: owner, owner, topic: topic || `${agentLabel(owner)}'s findings`, lines };
  });

  // Anything that belongs to no exchange still gets heard.
  const strays = [...answers, ...followUps].filter((m) => !used.has(m.id));
  if (strays.length > 0) {
    exchanges.push({
      id: "further",
      owner: agentKey(strays[0].authorAgent),
      topic: "Further points",
      lines: strays.map((m) => {
        const to = agentKey(m.targetAgent);
        return toLine(m, AGENT_META[to] ? to : null);
      }),
    });
  }

  const unresolved = opts.complete
    ? challenges.filter((m) => m.resolutionStatus?.toUpperCase() !== "RESOLVED").length
    : 0;
  const has = exchanges.length > 0;
  const opening: DebateLine | null = has
    ? {
        id: "debate-open",
        speaker: "ORACLE",
        target: exchanges[0].owner,
        kind: "open",
        action: "Opens",
        text: `Okay! Let's put these findings to the test. ${agentLabel(exchanges[0].owner)}, do you want to start us off?`,
        findingIds: [],
      }
    : null;
  const closing: DebateLine | null =
    has && opts.complete
      ? {
          id: "debate-close",
          speaker: "ORACLE",
          target: "JUDGE",
          kind: "close",
          action: "Closes",
          text: composeDebateClosing(challenges.length, unresolved),
          findingIds: [],
        }
      : null;

  const last = exchanges[exchanges.length - 1];
  const awaiting =
    opts.live && last && last.id !== "further" && !last.lines.some((l) => l.kind === "answer")
      ? last.owner
      : null;

  return {
    opening,
    exchanges,
    closing,
    lines: [
      ...(opening ? [opening] : []),
      ...exchanges.flatMap((e) => e.lines),
      ...(closing ? [closing] : []),
    ],
    unresolved,
    awaiting,
  };
}

export function composeDebateClosing(challenges: number, unresolved: number): string {
  const outcome =
    unresolved === 0
      ? "and every one was answered"
      : `and ${unresolved === 1 ? "one is" : `${unresolved} are`} still open`;
  return `Okay, that's everyone! The specialists raised ${plural(challenges, "challenge")}, ${outcome}. Judge, it's over to you.`;
}

const PRESENT_LEAD = ["So, here's where I landed.", "Right! Here's mine.", "Okay. This is what I'd put on the table."];

/** Silence before each kind of line, and how briskly it's said. */
function delivery(line: DebateLine, previous: DebateLine | undefined): { gap: number; pace: number } {
  const giving = line.action === "Concedes" || line.action === "Accepts";
  switch (line.kind) {
    case "open":
      return deliver(line.id, 300);
    case "close":
      return deliver(line.id, 950, 0.98);
    case "present":
      return deliver(line.id, previous?.kind === "open" ? 420 : 900);
    case "challenge":
      return deliver(line.id, line.speaker === "RED_TEAM" ? 170 : 300, 1.02);
    case "followup":
      return giving ? deliver(line.id, 520, 0.97) : deliver(line.id, 150, 1.04);
    case "answer":
      if (giving) return deliver(line.id, 620, 0.95);
      return line.action === "Pushes back" ? deliver(line.id, 140, 1.04) : deliver(line.id, 290);
  }
}

export function debateUtterances(lines: DebateLine[]): Utterance[] {
  const leads = new Map<string, string>();
  return lines.map((line, i) => {
    let text: string;
    if (line.kind === "open" || line.kind === "close") {
      text = cleanForSpeech(line.text);
    } else if (line.kind === "present") {
      // Never introduce two findings the same way in one debate.
      const lead = leads.get(line.speaker) ?? PRESENT_LEAD[leads.size % PRESENT_LEAD.length];
      const again = leads.has(line.speaker);
      leads.set(line.speaker, lead);
      text = cleanForSpeech(`${again ? "There's also this." : lead} ${line.text}`);
    } else {
      text = composeDebateSpeech({
        authorAgent: line.speaker,
        messageType:
          line.kind === "challenge" ? "CHALLENGE" : line.action === "Concedes" ? "CONCESSION" : "DEFENSE",
        content: line.text,
        targetAgent: line.target,
      });
    }
    return {
      id: line.id,
      agentType: line.speaker,
      text,
      rawText: line.text,
      stage: "DEBATE",
      ...delivery(line, lines[i - 1]),
    };
  });
}
