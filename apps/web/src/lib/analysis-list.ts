export interface AnalysisListItem {
  id: string;
  status: string;
  currentStage: string | null;
  createdAt: string;
  completedAt?: string | null;
  decision: { id: string; title: string } | null;
  _count?: { scenarios: number };
}

export interface AnalysisListResponse {
  items: AnalysisListItem[];
  total: number;
}

/** Prefix of every cached list, so one invalidation refreshes them all. */
export const ANALYSIS_LIST_KEY = ["analyses"] as const;

/** Pipeline status in the words a person would use for it. */
export function statusLabel(status: string): string {
  if (status === "COMPLETED") return "Verdict ready";
  if (status === "FAILED") return "Couldn't finish";
  if (status === "CANCELLED") return "Stopped";
  return "In progress";
}
