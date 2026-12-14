/**
 * Regras do funil por empresa (crm.company_settings): dias para "parada" e
 * etapas de "propostas pendentes". Sem linha no banco valem os padrões do
 * app (domain/pipeline.ts). Leitura: qualquer membro. Gravação: só admin
 * (a RLS e os gatilhos do banco garantem; a tela só esconde os botões).
 */
import { crmDb } from "@/core/database/supabase";
import { DEFAULT_PIPELINE_RULES, rulesFromSettings, validateStalledDays, type PipelineRules } from "../domain/pipeline";
import type { CompanySettings } from "../types";
import { PipelineError, fail } from "./pipeline-service";

const SETTINGS_COLUMNS = "company_id, stalled_days, proposal_stage_keys, updated_at";

/** Linha gravada da empresa, ou null quando ainda vale o padrão. */
export async function fetchCompanySettings(companyId: string): Promise<CompanySettings | null> {
  const { data, error } = await crmDb()
    .from("company_settings")
    .select(SETTINGS_COLUMNS)
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) fail(error);
  return (data as CompanySettings | null) ?? null;
}

/** Regras prontas para um funil (padrão: "Vendas"): os dias do funil valem mais que os da empresa. */
export async function fetchPipelineRules(companyId: string, pipelineId?: string): Promise<PipelineRules> {
  const query = crmDb().from("pipelines").select("stalled_days").eq("company_id", companyId);
  const [settings, pipeline] = await Promise.all([
    fetchCompanySettings(companyId),
    (pipelineId ? query.eq("id", pipelineId) : query.eq("is_sales", true)).maybeSingle(),
  ]);
  if (pipeline.error) fail(pipeline.error);
  return rulesFromSettings(settings, pipeline.data as { stalled_days: number | null } | null);
}

export type SaveSettingsInput = {
  companyId: string;
  stalledDays: number;
  /** stage_key das etapas abertas que contam como proposta pendente (lista vazia é válida). */
  proposalStageKeys: string[];
};

/** Cria ou atualiza as regras da empresa (somente admin comercial). */
export async function saveCompanySettings(input: SaveSettingsInput): Promise<CompanySettings> {
  const problem = validateStalledDays(input.stalledDays);
  if (problem) throw new PipelineError(problem, "23514");

  const { data, error } = await crmDb()
    .from("company_settings")
    .upsert(
      { company_id: input.companyId, stalled_days: input.stalledDays, proposal_stage_keys: input.proposalStageKeys },
      { onConflict: "company_id" },
    )
    .select(SETTINGS_COLUMNS)
    .single();
  if (error) fail(error);
  return data as CompanySettings;
}

/** Volta ao padrão do app apagando a linha da empresa (somente admin). */
export async function resetCompanySettings(companyId: string): Promise<void> {
  const { error } = await crmDb().from("company_settings").delete().eq("company_id", companyId);
  if (error) fail(error);
}

export { DEFAULT_PIPELINE_RULES };
