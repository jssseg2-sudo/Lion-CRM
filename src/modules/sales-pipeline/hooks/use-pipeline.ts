import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/components/feedback/toaster";
import { useCompany } from "@/core/auth/company-context";
import { ALL_PIPELINES } from "@/core/shared/pipelines";
import { OFFLINE_MESSAGE } from "@/core/shared/network-error";
import { funnelErrorMessage } from "../domain/funnels";
import { DEFAULT_PIPELINE_RULES, rulesFromSettings, type PipelineRules } from "../domain/pipeline";
import * as svc from "../services/pipeline-service";
import * as settingsSvc from "../services/pipeline-settings-service";
import { useUnconfirmedReset } from "./use-unconfirmed-reset";
import type { Opportunity, Pipeline } from "../types";

/** Intervalo de atualização automática do funil (outras pessoas movendo cards). */
const AUTO_REFRESH_MS = 30_000;

export const pipelineKeys = {
  all: (companyId: string) => ["crm", "pipeline", companyId] as const,
  pipelines: (companyId: string) => ["crm", "pipeline", companyId, "pipelines"] as const,
  /** Sem funil = "Vendas" ("sales"). */
  stages: (companyId: string, pipelineId = "sales") => ["crm", "pipeline", companyId, "stages", pipelineId] as const,
  sources: (companyId: string) => ["crm", "pipeline", companyId, "sources"] as const,
  settings: (companyId: string) => ["crm", "pipeline", companyId, "settings"] as const,
  directory: (companyId: string) => ["crm", "pipeline", companyId, "directory"] as const,
  opportunities: (companyId: string, pipelineId = "sales") => ["crm", "pipeline", companyId, "opportunities", pipelineId] as const,
  detail: (companyId: string, id: string) => ["crm", "pipeline", companyId, "detail", id] as const,
};

export function useCompanyId() {
  return useCompany().current.company_id;
}

/** Colunas ativas de um funil (sem funil = "Vendas"; ALL_PIPELINES = todos). */
export function useStages(pipelineId?: string, enabled = true) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: pipelineKeys.stages(companyId, pipelineId),
    queryFn: () => svc.fetchStages(companyId, pipelineId),
    staleTime: 60_000,
    enabled,
  });
}

export function useLeadSources() {
  const companyId = useCompanyId();
  return useQuery({ queryKey: pipelineKeys.sources(companyId), queryFn: () => svc.fetchLeadSources(companyId), staleTime: 5 * 60_000 });
}

/** Linha de regras gravada da empresa (null = vale o padrão). Usada pela tela de configurações. */
export function useCompanySettings() {
  const companyId = useCompanyId();
  return useQuery({ queryKey: pipelineKeys.settings(companyId), queryFn: () => settingsSvc.fetchCompanySettings(companyId) });
}

/**
 * Regras do funil (dias para parada, propostas pendentes). Se não for possível
 * ler, o funil continua com os padrões e `failed` avisa na tela; nunca bloqueia o quadro.
 */
export function usePipelineRules(pipelineId?: string): { rules: PipelineRules; loading: boolean; failed: boolean } {
  const companyId = useCompanyId();
  const q = useQuery({
    queryKey: [...pipelineKeys.settings(companyId), "rules", pipelineId ?? "sales"],
    queryFn: () => settingsSvc.fetchPipelineRules(companyId, pipelineId),
    staleTime: 60_000,
    retry: 1,
  });
  return { rules: q.data ?? DEFAULT_PIPELINE_RULES, loading: q.isPending, failed: q.isError && !q.data };
}

function useInvalidateSettings() {
  const companyId = useCompanyId();
  const qc = useQueryClient();
  // Não devolve a promessa: sem rede a recarga leva ~16 s e o botão ficaria em "Salvando…".
  return () => { void qc.invalidateQueries({ queryKey: pipelineKeys.settings(companyId) }); };
}

export function useSaveSettings() {
  const companyId = useCompanyId();
  const invalidate = useInvalidateSettings();
  return useMutation({
    mutationFn: (input: { stalledDays: number; proposalStageKeys: string[] }) => settingsSvc.saveCompanySettings({ companyId, ...input }),
    onSuccess: () => notify.success("Regras do funil salvas"),
    onSettled: invalidate,
  });
}

export function useResetSettings() {
  const companyId = useCompanyId();
  const qc = useQueryClient();
  const invalidate = useInvalidateSettings();
  return useMutation({
    mutationFn: () => {
      useUnconfirmedReset.getState().set(companyId, null);
      return settingsSvc.resetCompanySettings(companyId);
    },
    // Marcado aqui, e não na tela: vale mesmo que a pessoa saia da tela antes da resposta.
    onMutate: () => ({ askedAt: Date.now() }),
    onError: (error, _v, context) => {
      if (error.message === OFFLINE_MESSAGE && context) useUnconfirmedReset.getState().set(companyId, context.askedAt);
    },
    onSuccess: () => {
      // O banco já está no padrão: a tela mostra isso mesmo que a releitura falhe (sinal que caiu agora).
      qc.setQueryData(pipelineKeys.settings(companyId), null);
      const pipelines = qc.getQueryData<Pipeline[]>(pipelineKeys.pipelines(companyId)) ?? [];
      for (const [key] of qc.getQueriesData({ queryKey: [...pipelineKeys.settings(companyId), "rules"] })) {
        const own = pipelines.find((p) => (key.at(-1) === "sales" ? p.is_sales : p.id === key.at(-1)));
        qc.setQueryData(key, rulesFromSettings(null, own));
      }
      notify.success("Regras voltaram ao padrão");
    },
    onSettled: invalidate,
  });
}

export function useDirectory() {
  const companyId = useCompanyId();
  return useQuery({ queryKey: pipelineKeys.directory(companyId), queryFn: () => svc.fetchDirectory(companyId), staleTime: 5 * 60_000 });
}

export function useOpportunities(pipelineId?: string, enabled = true) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: pipelineKeys.opportunities(companyId, pipelineId),
    queryFn: () => svc.fetchOpportunities(companyId, pipelineId),
    refetchInterval: AUTO_REFRESH_MS,
    refetchOnWindowFocus: true,
    enabled,
  });
}

/** Cards de todos os funis: só para achar um link que aponta para outro funil. */
export function useFindOpportunity(id: string | null) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: pipelineKeys.opportunities(companyId, ALL_PIPELINES),
    queryFn: () => svc.fetchOpportunities(companyId, ALL_PIPELINES),
    enabled: Boolean(id),
  });
}

/**
 * Move um card. Atualiza a tela na hora (otimista) e, se o banco recusar,
 * desfaz e explica o motivo; nada é perdido em silêncio.
 */
export function useMoveOpportunity(pipelineId?: string) {
  const companyId = useCompanyId();
  const qc = useQueryClient();
  const key = pipelineKeys.opportunities(companyId, pipelineId);

  return useMutation({
    mutationFn: svc.moveOpportunity,
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Opportunity[]>(key)?.find((o) => o.id === input.opportunityId);
      qc.setQueryData<Opportunity[]>(key, (list) =>
        list?.map((o) => (o.id === input.opportunityId
          ? { ...o, stage_id: input.toStageId, last_movement_at: new Date().toISOString(), lost_reason: input.lostReason ?? null }
          : o)),
      );
      return { previous };
    },
    onError: (error, _input, ctx) => {
      // Desfaz só o card afetado (outros movimentos em andamento continuam na tela).
      if (ctx?.previous) qc.setQueryData<Opportunity[]>(key, (list) => list?.map((o) => (o.id === ctx.previous!.id ? ctx.previous! : o)));
      const conflict = error instanceof svc.PipelineError && error.isStageConflict;
      notify.error(conflict ? "Card já tinha sido movido" : "Não foi possível mover", funnelErrorMessage(error));
    },
    onSuccess: () => notify.success("Movimentação registrada"),
    onSettled: (_d, _e, input) => {
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: pipelineKeys.detail(companyId, input.opportunityId) });
    },
  });
}

export function useCreateOpportunity() {
  const companyId = useCompanyId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { clientId: string | null; client: svc.NewClientInput | null; opportunity: svc.NewOpportunityPayload }) =>
      svc.createOpportunity(companyId, args.clientId, args.client, args.opportunity),
    onSuccess: () => {
      notify.success("Oportunidade criada");
      // Prefixo comum ["crm"]: a lista e a ficha de clientes também mostram oportunidades.
      qc.invalidateQueries({ queryKey: ["crm"] });
    },
    onError: (error) => notify.error("Não foi possível criar", funnelErrorMessage(error)),
  });
}

/** Mutação genérica do detalhe: recarrega funil e detalhe ao terminar. */
function useDetailMutation<T>(opportunityId: string, fn: (input: T) => Promise<unknown>, success: string) {
  const companyId = useCompanyId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => notify.success(success),
    onError: (error) => notify.error("Não foi possível salvar", error.message),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["crm"] });
      qc.invalidateQueries({ queryKey: pipelineKeys.detail(companyId, opportunityId) });
    },
  });
}

export function useUpdateOpportunity(id: string) {
  return useDetailMutation(id, (patch: svc.OpportunityPatch) => svc.updateOpportunity(id, patch), "Alterações salvas");
}

export function useArchiveOpportunity(id: string) {
  return useDetailMutation(id, () => svc.archiveOpportunity(id), "Oportunidade arquivada");
}

export function useAddNote(opp: Opportunity) {
  return useDetailMutation(opp.id, (body: string) => svc.addNote(opp.company_id, opp.id, opp.client_id, body), "Observação registrada");
}

export function useAddActivity(opp: Opportunity) {
  return useDetailMutation(
    opp.id,
    (input: Omit<svc.NewActivityInput, "companyId" | "opportunityId" | "clientId">) =>
      svc.addActivity({ ...input, companyId: opp.company_id, opportunityId: opp.id, clientId: opp.client_id }),
    "Atividade registrada",
  );
}

export function useCompleteActivity(opportunityId: string) {
  return useDetailMutation(opportunityId, (activityId: string) => svc.completeActivity(activityId), "Atividade concluída");
}

/** Observações, atividades e histórico de uma oportunidade (carregados juntos). */
export function useOpportunityDetail(opp: Opportunity | null) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: pipelineKeys.detail(companyId, opp?.id ?? "none"),
    enabled: Boolean(opp),
    queryFn: async () => {
      const [notes, activities] = await Promise.all([svc.fetchNotes(opp!.id), svc.fetchActivities(opp!.id)]);
      const history = await svc.fetchHistory(companyId, opp!.id, [...notes.map((n) => n.id), ...activities.map((a) => a.id)]);
      return { notes, activities, history };
    },
  });
}

/** Clientes já cadastrados que batem com o nome/telefone digitado (evita duplicidade). */
export function useClientSearch(query: string) {
  const companyId = useCompanyId();
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(t);
  }, [query]);
  return useQuery({
    queryKey: ["crm", "pipeline", companyId, "client-search", debounced],
    queryFn: () => svc.searchClients(companyId, debounced),
    enabled: debounced.trim().length >= 2,
    staleTime: 10_000,
  });
}
