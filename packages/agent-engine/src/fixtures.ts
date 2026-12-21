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

export function debateFixture(
  author: string,
  target: string,
  kind: "challenge" | "response",
  referencedFindingId: string,
  findingTitle: string
): unknown {
  if (kind === "challenge") {
    return {
      messages: [
        {
          authorAgent: author,
          targetAgent: target,
          messageType: "CHALLENGE",
          referencedFindingId,
          content: `The finding "${findingTitle}" rests on an assumption that has not been validated against external evidence. What data supports the projected outcome?`,
        },
      ],
    };
  }
  return {
    messages: [
      {
        authorAgent: author,
        targetAgent: target,
        messageType: "DEFENSE",
        referencedFindingId,
        content: `Re "${findingTitle}": the reasoning holds under the stated constraints, though confidence is reduced pending validation. I propose treating it as a testable hypothesis with explicit kill criteria rather than a settled conclusion.`,
      },
    ],
  };
}

export function judgeFixture(input: { decisionTitle: string }): unknown {
  return {
    summary: `Investigation of "${input.decisionTitle}" surfaced real opportunities alongside material unvalidated assumptions.`,
    assessment:
      "Conditionally favorable. The decision has asymmetric upside if executed with staged gates, but proceeds on assumptions that require validation before full commitment.",
    strengths: ["Clear objective and bounded downside via phased approach", "Multiple strategic options identified"],
    weaknesses: ["Key demand assumptions unverified", "Timeline may be optimistic"],
    risks: ["Slow adoption compounding fixed costs", "Competitive response"],
    opportunities: ["Reuse of existing assets", "Optionality from pilot stage"],
    unresolvedAssumptions: ["Target-market demand", "Execution capacity"],
    recommendations: [
      "Run a paid pilot with explicit success metrics before full commitment",
      "Set kill criteria and milestone-based funding",
      "Commission external market research to close the evidence gap",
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
  };
}
