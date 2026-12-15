import { useQuery } from "@tanstack/react-query";
import * as svc from "../services/card-service";
import { fetchActivities } from "../services/pipeline-service";
import { pipelineKeys, useCompanyId } from "./use-pipeline";

/** Tudo do card fica sob a chave do detalhe: qualquer mudança nele recarrega junto. */
function useCardQuery<T>(opportunityId: string, part: string, queryFn: () => Promise<T>) {
  const companyId = useCompanyId();
  return useQuery({ queryKey: [...pipelineKeys.detail(companyId, opportunityId), part], queryFn });
}

/** Funis em que o card está. */
export const useCardPassages = (id: string) => useCardQuery(id, "passages", () => svc.fetchCardPassages(id));
export const useCardRoles = (id: string) => useCardQuery(id, "roles", () => svc.fetchCardRoles(id));
export const useCardTimeline = (id: string) => useCardQuery(id, "timeline", () => svc.fetchCardTimeline(id));
export const useCardActivities = (id: string) => useCardQuery(id, "activities", () => fetchActivities(id));

/** Papéis da empresa, inclusive os desativados. */
export function useCardRoleTypes() {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...pipelineKeys.all(companyId), "role-types"],
    queryFn: () => svc.fetchCardRoleTypes(companyId),
    staleTime: 60_000,
  });
}

export function useSequenceRules() {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...pipelineKeys.all(companyId), "sequences"],
    queryFn: () => svc.fetchSequenceRules(companyId),
  });
}
