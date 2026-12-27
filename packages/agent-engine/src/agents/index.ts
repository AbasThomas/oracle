import type { AgentType } from "@oracle/contracts";
import { createSearchProvider } from "../providers";
import { createRoutedAIProvider } from "../router";
import type { AIProvider, SearchProvider } from "../providers/types";
import { AdvocateAgent } from "./advocate";
import { BaseAgent } from "./base";
import { RedTeamAgent } from "./red-team";
import { ResearcherAgent } from "./researcher";
import { SkepticAgent } from "./skeptic";
import { StrategistAgent } from "./strategist";
import type { Agent } from "../types";

export function createSpecialistAgents(
  provider?: AIProvider,
  search?: SearchProvider
): Agent[] {
  const ai = provider ?? createRoutedAIProvider();
  const srch = search ?? createSearchProvider();
  return [
    new StrategistAgent(ai),
    new SkepticAgent(ai),
    new RedTeamAgent(ai),
    new AdvocateAgent(ai),
    new ResearcherAgent(ai, srch),
  ];
}

export function agentForType(type: AgentType, agents: Agent[]): Agent | undefined {
  return agents.find((a) => a.type === type);
}

export { BaseAgent };
export { StrategistAgent, SkepticAgent, RedTeamAgent, AdvocateAgent, ResearcherAgent };
