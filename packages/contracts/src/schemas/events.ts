import { z } from "zod";

export const AnalysisEventTypeSchema = z.enum([
  "analysis.started",
  "analysis.stage_changed",
  "agent.started",
  "agent.thinking",
  "agent.progress",
  "agent.output",
  "agent.completed",
  "agent.failed",
  "provider.fallback",
  "finding.created",
  "research.completed",
  "debate.started",
  "debate.message",
  "debate.completed",
  "verdict.completed",
  "analysis.synthesizing",
  "scenario.created",
  "simulation.completed",
  "analysis.completed",
  "analysis.failed",
]);

export const AnalysisEventSchema = z.object({
  type: AnalysisEventTypeSchema,
  analysisId: z.string(),
  data: z.record(z.unknown()).default({}),
  timestamp: z.string(),
});

export type AnalysisEventType = z.infer<typeof AnalysisEventTypeSchema>;
export type AnalysisEvent = z.infer<typeof AnalysisEventSchema>;
