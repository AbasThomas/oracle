import { api } from "@/lib/api";
import type { ScenarioDetail, ScenarioPerspectives } from "@/lib/oracle";

/** Written once per future on the server, then read back. */
export const perspectivesQuery = (id: string) => ({
  queryKey: ["perspectives", id],
  queryFn: () => api.post<ScenarioPerspectives>(`/scenarios/${id}/perspectives`, {}),
  staleTime: Infinity,
  retry: 1,
});

export const detailQuery = (id: string) => ({
  queryKey: ["scenario", id],
  queryFn: () => api.get<ScenarioDetail>(`/scenarios/${id}`),
  staleTime: Infinity,
});
