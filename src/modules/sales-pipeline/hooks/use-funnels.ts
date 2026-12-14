import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/components/feedback/toaster";
import { useUiStore } from "@/core/shared/ui-store";
import { funnelErrorMessage, pickPipeline, type FunnelSubject } from "../domain/funnels";
import { fetchStages } from "../services/pipeline-service";
import * as svc from "../services/pipelines-service";
import type { Opportunity } from "../types";
import { pipelineKeys, useCompanyId } from "./use-pipeline";

/** Todos os funis da empresa, inclusive os desativados. */
export function usePipelines() {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: pipelineKeys.pipelines(companyId),
    queryFn: () => svc.fetchPipelines(companyId),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Funil aberto na tela. Lembra a última escolha de cada empresa. */
export function useSelectedPipeline() {
  const companyId = useCompanyId();
  const query = usePipelines();
  const remembered = useUiStore((s) => s.lastPipeline[companyId]);
  const remember = useUiStore((s) => s.setLastPipeline);
  const [forced, setForced] = useState<string | null>(null);
  const pipelines = query.data ?? [];
  const current = pickPipeline(pipelines, forced, remembered);
  const select = (id: string) => {
    setForced(id);
    remember(companyId, id);
  };
  // `show` abre o funil de um link sem trocar o funil lembrado.
  return { query, pipelines, current, select, show: setForced };
}

/** Colunas de um funil, inclusive as desativadas (tela de administração). */
export function useStagesAdmin(pipelineId: string | undefined) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...pipelineKeys.stages(companyId, pipelineId), "with-inactive"],
    queryFn: () => fetchStages(companyId, pipelineId, { includeInactive: true }),
    enabled: Boolean(pipelineId),
  });
}

/** Coluna de cada card arquivado do funil (só para saber o que dá para apagar). */
export function useArchivedStageIds(pipelineId: string | undefined) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...pipelineKeys.all(companyId), "archived", pipelineId],
    queryFn: () => svc.fetchArchivedStageIds(companyId, pipelineId!),
    enabled: Boolean(pipelineId),
  });
}

/** "Veio de" e "enviado para" de um card. */
export function useCardLinks(opp: Opportunity) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...pipelineKeys.detail(companyId, opp.id), "links"],
    queryFn: () => svc.fetchCardLinks(opp),
  });
}

/**
 * Mudança em funis ou colunas (ou envio de card): avisa o resultado e recarrega o que
 * depende disso (funil, ficha do cliente, calendário e relatórios).
 */
export function useFunnelMutation<T, R = unknown>(
  fn: (input: T) => Promise<R>, success: string | ((input: T) => string), subject: FunnelSubject = "column",
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_result, input) => notify.success(typeof success === "string" ? success : success(input)),
    onError: (error) => notify.error("Não foi possível concluir", funnelErrorMessage(error, subject)),
    // Fica "salvando" até a tela reler o que mudou.
    onSettled: () => qc.invalidateQueries({ queryKey: ["crm"] }),
  });
}
