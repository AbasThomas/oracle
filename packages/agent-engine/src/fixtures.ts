import type { AgentType } from "@oracle/contracts";
import type { AgentInput } from "./types";

/**
 * Deterministic fixtures used by MockProvider so the full pipeline
 * (agents → debate → verdict → scenarios) can be exercised without
 * an AI key. Findings are generic but structurally valid.
 */

function base(agent: string, summary: string) {
  return { agent, summary, assumptions: [] as string[], risks: [] as string[], confidence: 0.6, evidence: [] as unknown[] };
}

export function specialistFixture(type: AgentType, input: AgentInput): unknown {
  const t = input.decision.title;
  const o = input.decision.objective;
  switch (type) {
    case "STRATEGIST":
      return {
        ...base("strategist", `Strategic read on "${t}": several viable paths exist depending on risk appetite.`),
        findings: [
          {
            title: "Phased entry reduces downside",
            description: `A pilot or limited-scope version of ${t} can validate demand before full commitment toward: ${o}`,
            category: "opportunity",
            reasoning: "Staged investment preserves optionality and surfaces early demand signals.",
            confidence: 0.7,
            evidenceIds: [],
          },
          {
            title: "Leverage existing assets",
            description: "Current team, brand and customer relationships can be reused to lower the cost of the decision.",
            category: "opportunity",
            reasoning: "Sunk capabilities reduce incremental investment needed.",
            confidence: 0.65,
            evidenceIds: [],
          },
        ],
        assumptions: ["Existing capabilities transfer to the new context", "Decision-maker has authority to execute"],
        risks: ["Opportunity cost of delayed full commitment"],
        confidence: 0.66,
      };
    case "SKEPTIC":
      return {
        ...base("skeptic", `Skeptical read on "${t}": the plan likely underestimates execution drag.`),
        findings: [
          {
            title: "Unvalidated demand assumption",
            description: `The objective "${o}" assumes demand that has not been measured in the target context.`,
            category: "assumption",
            reasoning: "No evidence in the decision context quantifies willingness to pay or adoption.",
            confidence: 0.8,
            evidenceIds: [],
          },
          {
            title: "Timeline optimism",
            description: "The stated time horizon may not account for regulatory, hiring or iteration delays.",
            category: "weakness",
            reasoning: "Plans without buffer typically slip 30-50% in new domains.",
            confidence: 0.6,
            evidenceIds: [],
          },
        ],
        assumptions: ["Target market behaves like the current one"],
        risks: ["Proceeding on unverified assumptions wastes capital"],
        confidence: 0.7,
      };
    case "RED_TEAM":
      return {
        ...base("red_team", `Adversarial read on "${t}": the most likely failure is slow adoption compounding fixed costs.`),
        findings: [
          {
            title: "Slow adoption burns runway",
            description: "If uptake is slower than projected, fixed operating costs continue while revenue lags.",
            category: "risk",
            reasoning: "Subscription/recurring models are especially sensitive to slow early traction.",
            confidence: 0.75,
            evidenceIds: [],
          },
          {
            title: "Competitive response",
            description: "Incumbents in the target space can copy or undercut once the move is visible.",
            category: "risk",
            reasoning: "Visible expansion invites fast follower response.",
            confidence: 0.55,
            evidenceIds: [],
          },
        ],
        assumptions: [],
        risks: ["Runway exhaustion before product-market fit", "Key-person dependency during launch"],
        confidence: 0.68,
      };
    case "ADVOCATE":
      return {
        ...base("advocate", `The case for "${t}": downside is bounded while upside is asymmetric.`),
        findings: [
          {
            title: "Asymmetric payoff",
            description: `A successful ${t} could compound beyond the stated objective: ${o}`,
            category: "opportunity",
            reasoning: "Option value of learning plus potential scale justifies a bounded bet.",
            confidence: 0.6,
            evidenceIds: [],
          },
          {
            title: "Risks are manageable with gates",
            description: "Milestone-based funding and kill criteria can cap downside at each stage.",
            category: "recommendation",
            reasoning: "Structured experimentation converts risk into information.",
            confidence: 0.65,
            evidenceIds: [],
          },
        ],
        assumptions: ["Team can execute at required velocity"],
        risks: ["Over-optimism in early metrics"],
        confidence: 0.62,
      };
    case "RESEARCHER":
      return {
        ...base("researcher", "No external evidence was retrieved; findings are analytical placeholders pending a search provider."),
        findings: [
          {
            title: "Evidence gap on market size",
            description: "No retrieved sources quantify the addressable market for this decision; treat market-size claims as unverified.",
            category: "assumption",
            reasoning: "Search provider returned no results; cannot confirm external data.",
            confidence: 0.9,
            evidenceIds: [],
          },
        ],
        assumptions: ["External research unavailable in this environment"],
        risks: ["Decisions made without market evidence carry higher uncertainty"],
        confidence: 0.4,
      };
    default:
      return base("agent", "Generic analysis complete.");
  }
}

export interface DebateTurnFixture {
  messages: {
    authorAgent: string;
    targetAgent: string;
    messageType: "CHALLENGE" | "DEFENSE" | "COUNTERARGUMENT" | "REVISION" | "CONCESSION";
    referencedFindingId: string;
    content: string;
  }[];
}

type FixtureTurn = [
  type: "CHALLENGE" | "DEFENSE" | "COUNTERARGUMENT" | "REVISION" | "CONCESSION",
  line: (finding: string) => string,
];

/** Keyed "speaker>listener". Generic, but written the way the live prompts ask for. */
const CHALLENGE_LINES: Record<string, FixtureTurn> = {
  "skeptic>strategist": ["CHALLENGE", (f) => `Hold on! "${f}" — who's actually tested that? Show me one number that isn't a guess.`],
  "red_team>strategist": ["CHALLENGE", () => "Okay... say it goes badly. What breaks first, and how soon would we even notice?"],
  "skeptic>advocate": ["CHALLENGE", (f) => `Oh, I want to like this, I do! But "${f}" is hope, not evidence. What if the upside never shows up?`],
  "red_team>advocate": ["CHALLENGE", () => "Wait! What if a bigger rival copies the idea in month one? What's left of your case then?"],
  "skeptic>researcher": ["CHALLENGE", (f) => `"${f}". Right... So how much don't we know, and does it change the answer?`],
  "red_team>researcher": ["CHALLENGE", () => "No, no, hold on! Here's what bothers me. If we've got this wrong, we won't find out until the money's gone."],
};

const REPLY_LINES: Record<string, FixtureTurn> = {
  "strategist>skeptic": ["REVISION", () => "Nobody has. Not yet! That's exactly why I'd start small: run a pilot, get your number, and then decide."],
  "strategist>red_team": ["DEFENSE", () => "The budget, probably. So we agree what we're willing to lose before we start, and we stop when we hit it."],
  "advocate>skeptic": ["DEFENSE", () => "Then we've lost a little, and we've learned a lot! That's the whole point: the downside has a floor, and the upside doesn't."],
  "advocate>red_team": ["CONCESSION", () => "Hmm... less, I'll admit. A head start helps, but it won't hold off a serious competitor for long."],
  "researcher>skeptic": ["CONCESSION", () => "Quite a lot, honestly. And yes, it could change the answer. I'd treat this as an open question, not a finding."],
  "researcher>red_team": ["DEFENSE", () => "Not if we look first! A handful of customer interviews costs almost nothing, and they'd tell us early."],
};

const FOLLOW_UP_LINES: Record<string, FixtureTurn> = {
  "skeptic>strategist": ["CONCESSION", () => "Okayy! A small test, I can live with."],
  "red_team>strategist": ["CONCESSION", () => "Good! Write that number down now, though, before anyone gets attached."],
  "skeptic>advocate": ["COUNTERARGUMENT", () => "Oh, come on! A floor you haven't measured isn't a floor. I'd still want that figure."],
  "red_team>advocate": ["CONCESSION", () => "Thank you! Then let's not pretend the head start is the plan."],
  "skeptic>researcher": ["CONCESSION", () => "That I respect. Let's go and find out."],
  "red_team>researcher": ["CONCESSION", () => "Fine! Interviews first, then spend. Okay?"],
};

export function debateFixture(
  author: string,
  target: string,
  kind: "challenge" | "response" | "followup",
  referencedFindingId: string,
  findingTitle: string,
  /** For a response: everyone who challenged the author, answered one by one. */
  challengers: string[] = [target]
): unknown {
  const [lines, fallback]: [Record<string, FixtureTurn>, FixtureTurn] =
    kind === "challenge"
      ? [CHALLENGE_LINES, ["CHALLENGE", (f) => `Hold on! "${f}" — what are we basing that on?`]]
      : kind === "followup"
        ? [FOLLOW_UP_LINES, ["CONCESSION", () => "Okay! That's fair."]]
        : [REPLY_LINES, ["DEFENSE", (f) => `I'd stand by "${f}", but let's treat it as something to test.`]];
  const listeners = kind === "response" ? [...new Set(challengers)].slice(0, 3) : [target];
  return {
    messages: listeners.map((listener) => {
      const [messageType, line] = lines[`${author}>${listener}`] ?? fallback;
      return { authorAgent: author, targetAgent: listener, messageType, referencedFindingId, content: line(findingTitle) };
    }),
  };
}

export function judgeFixture(input: { decisionTitle: string }): unknown {
  return {
    classification: "PROCEED_WITH_CONDITIONS",
    summary: "Go ahead, but only as a small paid pilot until someone has measured real demand.",
    assessment: `The case for "${input.decisionTitle}" is promising, and a staged start keeps the downside small. What's missing is proof. Nobody has shown that enough people would pay, and that gap decides the outcome.`,
    strengths: [
      { text: "A phased start tests demand before the full budget is committed.", refs: ["F1", "D3"] },
      { text: "The existing team, brand and customers lower the cost of trying.", refs: ["F2"] },
    ],
    weaknesses: [
      { text: "Demand in the target market is assumed, not measured.", refs: ["F3", "F9"] },
      { text: "The timeline leaves no room for regulatory or hiring delays.", refs: ["F4"] },
    ],
    risks: [
      {
        title: "Slow adoption burns the runway",
        explanation: "Fixed costs continue whether or not customers arrive.",
        consequence: "The money could run out before the idea has had a fair test.",
        severity: "critical",
        mitigation: "Agree the most you are willing to lose, and stop when you reach it.",
        refs: ["F5"],
      },
      {
        title: "A bigger rival copies the move",
        explanation: "The launch is visible, and incumbents can undercut it.",
        consequence: "A head start alone would not protect the position for long.",
        severity: "moderate",
        mitigation: "Compete on something a rival can't copy quickly, such as existing customer relationships.",
        refs: ["F6"],
      },
    ],
    opportunities: ["The pilot leaves something reusable even if the launch stops there."],
    unresolvedAssumptions: [
      { text: "Enough people in the target market will pay for this.", kind: "assumption", refs: ["F3"] },
      { text: "The team can run a pilot without neglecting existing customers.", kind: "assumption", refs: ["F2"] },
      { text: "How large is the reachable market?", kind: "question", refs: ["F9"] },
    ],
    conditions: [
      { if: "A paid pilot shows people will buy at the planned price", then: "the main objection falls away and a full launch is easier to justify", effect: "strengthens", refs: ["F1", "F3"] },
      { if: "Uptake is slow while fixed costs keep running", then: "the launch should pause before the agreed loss limit is reached", effect: "weakens", refs: ["F5"] },
    ],
    recommendations: [
      { title: "Set a loss limit", explanation: "Write down the amount and the date at which you would stop.", priority: "first", purpose: "Keeps a slow start from draining the main business.", refs: ["F5", "F8"] },
      { title: "Run a small paid pilot", explanation: "Charge real customers the planned price.", priority: "next", purpose: "Replaces the demand assumption with a number.", dependsOn: "An agreed loss limit.", refs: ["F1", "F3"] },
      { title: "Interview target customers", explanation: "Ask how they solve this today and what they pay.", priority: "next", purpose: "Begins to close the market-size gap.", refs: ["F9"] },
    ],
    confidence: 0.62,
  };
}

export function simulatorFixture(input: { decisionTitle: string }): unknown {
  return {
    scenarios: [
      {
        name: "Optimistic",
        scenarioType: "OPTIMISTIC",
        description: `Strong early traction for "${input.decisionTitle}" — demand exceeds plan and the venture reaches break-even ahead of schedule.`,
        assumptions: { demandLevel: "high", churnRate: 0.03, growthRate: 0.15 },
        variables: {
          initialSubscribers: 500,
          monthlyPrice: 2000,
          monthlyChurnRate: 0.03,
          monthlyGrowthRate: 0.15,
          operatingCosts: 400000,
          months: 12,
        },
        risks: ["Scaling operations may strain quality"],
        recommendations: ["Prepare hiring and infrastructure plan for 2x growth"],
      },
      {
        name: "Baseline",
        scenarioType: "BASELINE",
        description: `Plan executes roughly as described for "${input.decisionTitle}" — steady growth, break-even mid-horizon.`,
        assumptions: { demandLevel: "moderate", churnRate: 0.05, growthRate: 0.08 },
        variables: {
          initialSubscribers: 200,
          monthlyPrice: 2000,
          monthlyChurnRate: 0.05,
          monthlyGrowthRate: 0.08,
          operatingCosts: 400000,
          months: 12,
        },
        risks: ["Slower than hoped early traction delays break-even"],
        recommendations: ["Track weekly cohort retention and adjust spend"],
      },
      {
        name: "Adverse",
        scenarioType: "ADVERSE",
        description: `Weak uptake for "${input.decisionTitle}" — churn is high and the venture burns cash without reaching break-even.`,
        assumptions: { demandLevel: "low", churnRate: 0.09, growthRate: 0.02 },
        variables: {
          initialSubscribers: 80,
          monthlyPrice: 1500,
          monthlyChurnRate: 0.09,
          monthlyGrowthRate: 0.02,
          operatingCosts: 400000,
          months: 12,
        },
        risks: ["Runway exhaustion", "Sunk-cost pressure to continue"],
        recommendations: ["Define kill criteria at month 4 and preserve optionality to pivot"],
      },
    ],
  };
}

export function chatFixture(input: {
  decisionTitle: string;
  verdictAssessment?: string | null;
  scenarioNames?: string[];
  scenarioName?: string | null;
  message?: string;
  /** Monthly churn of the scenario being viewed, if it has one. */
  churn?: number | null;
}): unknown {
  const scenarioBit = input.scenarioName
    ? ` Regarding "${input.scenarioName}": this branch inherits the parent scenario's assumptions with your modifications applied — compare its simulated totals against the baseline before committing.`
    : input.scenarioNames && input.scenarioNames.length > 0
      ? ` Currently explored futures: ${input.scenarioNames.join(", ")}.`
      : "";
  return {
    answer: `Based on the investigation of "${input.decisionTitle}": ${
      input.verdictAssessment ?? "the analysis is still in progress — check back once the verdict is ready."
    }${scenarioBit}`,
    suggestions: [
      "What are the biggest risks?",
      "Why did the Skeptic disagree?",
      "What evidence supports this conclusion?",
    ],
    ...(input.churn && /what (?:if|would)|alternative|try/i.test(input.message ?? "")
      ? {
          proposal: {
            name: "Twice as many leave",
            change: "Customers leave twice as fast",
            variables: { monthlyChurnRate: Math.min(1, input.churn * 2) },
          },
        }
      : {}),
  };
}

export function interpretFixture(input: { text: string }): unknown {
  const firstLine = input.text.split("\n")[0].trim();
  const title =
    firstLine.length > 3 && firstLine.length <= 96
      ? firstLine
      : `${firstLine.slice(0, 88)}${firstLine.length > 88 ? "…" : ""}`;
  return {
    title,
    objective: input.text.slice(0, 600),
    category: "other",
    assumptions: [
      "Budget, timeline and constraints are unspecified",
      "Success criteria have not been defined",
    ],
    clarifyingQuestions: [
      "What is your budget or time horizon for this decision?",
      "What would make this decision a clear success or failure?",
    ],
  };
}

export function perspectivesFixture(input: {
  scenarioName: string;
  scenarioType: string;
  isBranch?: boolean;
}): unknown {
  const takes: Record<string, string> = {
    STRATEGIST: `"${input.scenarioName}" opens the strongest growth path if early traction holds — the strategic optionality is worth protecting.`,
    SKEPTIC: `"${input.scenarioName}" assumes favorable conditions; the underlying demand and willingness-to-pay evidence remains thin.`,
    RED_TEAM: `"${input.scenarioName}" concentrates execution risk — the failure modes identified in the investigation still apply here.`,
    RESEARCHER: `"${input.scenarioName}" is consistent with the external evidence gathered, though sources are thinner for this branch.`,
    ADVOCATE: `"${input.scenarioName}" makes the strongest case for proceeding — early learning and positioning advantages compound.`,
    SIMULATOR: `"${input.scenarioName}" (${input.scenarioType}) projects different measurable outcomes under its stated assumptions — compare totals before committing.`,
  };
  return {
    perspectives: Object.entries(takes).map(([agent, take]) => ({ agent, take })),
    story: {
      narrative: `In "${input.scenarioName}", the first weeks decide most of what follows. Early customers either stay and bring others, or leave before the idea has proved itself.`,
      opportunities: ["A smaller launch leaves room to learn before spending more"],
      risks: ["Early numbers could look better than they are"],
      constraints: ["The team can only support one new market at a time"],
      dependencies: ["Someone owns retention from the first month"],
      wouldChangeIt: ["More customers leaving than expected in the first quarter"],
      milestones: [
        { month: 1, when: "At launch", title: "First paying customers", detail: "The offer meets real buyers for the first time.", dependsOn: ["Starting customers"] },
        { month: 4, when: "Early on", title: "Do they stay?", detail: "The first renewals show whether people keep paying.", turningPoint: true, dependsOn: ["Customers lost each month"] },
        { month: 9, when: "Later", title: "Expand or hold", detail: "There is enough evidence to put in more money, or to stop.", turningPoint: true, dependsOn: ["Monthly growth", "Running costs per month"] },
      ],
      ...(input.isBranch
        ? { versusParent: { risksUp: ["Less room for a slow start"], risksDown: [], opportunitiesGained: ["A clearer test of demand"], opportunitiesLost: [] } }
        : {}),
    },
  };
}

/** Two narrower futures that move real inputs, when there are any to move. */
export function grownBranchesFixture(input: { scenarioName: string; variables: Record<string, unknown> }): unknown {
  const n = (key: string) => (typeof input.variables[key] === "number" ? (input.variables[key] as number) : null);
  const churn = n("monthlyChurnRate");
  const costs = n("operatingCosts");
  return {
    branches: [
      {
        name: "Customers stay longer",
        description: `Within "${input.scenarioName}", fewer people cancel once they have started.`,
        assumptions: { retention: "better than expected" },
        variables: churn === null ? {} : { monthlyChurnRate: Math.round(churn * 600) / 1000 },
        risks: ["Retention may only hold for the earliest customers"],
      },
      {
        name: "Costs creep up",
        description: `Within "${input.scenarioName}", support and staffing cost more than planned.`,
        assumptions: { costControl: "weaker than planned" },
        variables: costs === null ? {} : { operatingCosts: Math.round(costs * 1.3) },
        risks: ["Higher costs shorten the time left to prove demand"],
      },
    ],
  };
}
