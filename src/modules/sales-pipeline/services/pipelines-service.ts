/**
 * Vários funis: lista, administração (só admin; o banco confere) e envio de um
 * card para outro funil. As regras estão na migration 019, funções do schema crm.
 */
import { crmDb } from "../../../core/database/supabase.ts";
import type { Pipeline, PipelineStage, StageType } from "../types.ts";
import { fail } from "./pipeline-service.ts";

type CrmDb = ReturnType<typeof crmDb>;

/** Chama uma função do banco e devolve o resultado, com o erro já em português. */
async function call<T = void>(db: CrmDb, name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) fail(error);
  return data as T;
}

/** Todos os funis da empresa, inclusive os desativados (o seletor mostra só os ativos). */
export async function fetchPipelines(companyId: string, db: CrmDb = crmDb()): Promise<Pipeline[]> {
  const { data, error } = await db.from("pipelines")
    .select("id, name, position, is_active, is_sales, stalled_days, sector_role_id")
    .eq("company_id", companyId)
    .order("position");
  if (error) fail(error);
  return (data ?? []) as Pipeline[];
}

// --- Funis ----------------------------------------------------------------------
/** O funil novo já nasce com "A fazer", "Em andamento", "Concluído" e "Perdido/Cancelado". */
export const createPipeline = (companyId: string, name: string, db: CrmDb = crmDb()) =>
  call<Pipeline>(db, "create_pipeline", { p_company_id: companyId, p_name: name.trim() });

export const renamePipeline = (pipelineId: string, name: string, db: CrmDb = crmDb()) =>
  call<Pipeline>(db, "rename_pipeline", { p_pipeline_id: pipelineId, p_name: name.trim() });

/** Ids na ordem nova. */
export const reorderPipelines = (companyId: string, pipelineIds: string[], db: CrmDb = crmDb()) =>
  call(db, "reorder_pipelines", { p_company_id: companyId, p_pipeline_ids: pipelineIds });

export const setPipelineActive = (pipelineId: string, active: boolean, db: CrmDb = crmDb()) =>
  call<Pipeline>(db, "set_pipeline_active", { p_pipeline_id: pipelineId, p_active: active });

/** Só funil sem cards e que não seja "Vendas". */
export const deletePipeline = (pipelineId: string, db: CrmDb = crmDb()) =>
  call(db, "delete_pipeline", { p_pipeline_id: pipelineId });

/** Gerente ou admin. null = volta ao padrão da empresa. */
export const setPipelineStalledDays = (pipelineId: string, days: number | null, db: CrmDb = crmDb()) =>
  call<Pipeline>(db, "set_pipeline_stalled_days", { p_pipeline_id: pipelineId, p_days: days });

// --- Colunas --------------------------------------------------------------------
export const createStage = (
  pipelineId: string, name: string, type: StageType = "open", color: string | null = null, db: CrmDb = crmDb(),
) => call<PipelineStage>(db, "create_stage", { p_pipeline_id: pipelineId, p_name: name.trim(), p_stage_type: type, p_color: color });

export const renameStage = (stageId: string, name: string, db: CrmDb = crmDb()) =>
  call<PipelineStage>(db, "rename_stage", { p_stage_id: stageId, p_name: name.trim() });

/** Cor "#RRGGBB"; null tira a cor. */
export const setStageColor = (stageId: string, color: string | null, db: CrmDb = crmDb()) =>
  call<PipelineStage>(db, "set_stage_color", { p_stage_id: stageId, p_color: color });

export const reorderStages = (pipelineId: string, stageIds: string[], db: CrmDb = crmDb()) =>
  call(db, "reorder_stages", { p_pipeline_id: pipelineId, p_stage_ids: stageIds });

export const setStageActive = (stageId: string, active: boolean, db: CrmDb = crmDb()) =>
  call<PipelineStage>(db, "set_stage_active", { p_stage_id: stageId, p_active: active });

/** Só coluna sem cards. */
export const deleteStage = (stageId: string, db: CrmDb = crmDb()) => call(db, "delete_stage", { p_stage_id: stageId });

// --- Cards entre funis -------------------------------------------------------------
/**
 * "Enviar para outro funil": abre uma passagem do MESMO card na 1ª coluna aberta do
 * destino (repetir não duplica). O `id` devolvido é o da passagem. Sem `ownerId`,
 * fica com quem tem o papel do setor; só a gestão escolhe outra pessoa.
 */
export const sendToPipeline = (opportunityId: string, pipelineId: string, ownerId: string | null = null, db: CrmDb = crmDb()) =>
  call<{ id: string; pipeline_id: string; stage_id: string }>(db, "enviar_para_outro_funil",
    { p_opportunity_id: opportunityId, p_pipeline_id: pipelineId, p_owner_id: ownerId });

/** Colunas do funil com card arquivado (uma linha por card): o banco não deixa apagá-las. */
export async function fetchArchivedStageIds(companyId: string, pipelineId: string, db: CrmDb = crmDb()): Promise<string[]> {
  const { data, error } = await db.from("card_board").select("stage_id")
    .eq("company_id", companyId).eq("pipeline_id", pipelineId).or("archived_at.not.is.null,removed_at.not.is.null");
  if (error) fail(error);
  return ((data ?? []) as { stage_id: string }[]).map((r) => r.stage_id);
}

export type CardLink = {
  id: string;
  title: string;
  pipeline_id: string;
  archived_at: string | null;
  pipeline: { name: string } | null;
};

const LINK_COLUMNS = "id, title, pipeline_id, archived_at, pipeline:pipelines!opportunities_pipeline_fk(name)";

/**
 * Ligações de um card: de onde veio e para onde foi enviado. O RLS esconde o que a
 * pessoa não vê: `origin` null com `origin_opportunity_id` preenchido = card de outro.
 */
export async function fetchCardLinks(
  card: { id: string; company_id: string; origin_opportunity_id: string | null }, db: CrmDb = crmDb(),
): Promise<{ origin: CardLink | null; sent: CardLink[] }> {
  // Cópias que viraram passagem (migration 021) não são mais outro card.
  const links = () => db.from("opportunities").select(LINK_COLUMNS).eq("company_id", card.company_id).is("merged_into_id", null);
  const [origin, sent] = await Promise.all([
    card.origin_opportunity_id ? links().eq("id", card.origin_opportunity_id).maybeSingle() : { data: null, error: null },
    links().eq("origin_opportunity_id", card.id).order("created_at"),
  ]);
  if (origin.error) fail(origin.error);
  if (sent.error) fail(sent.error);
  return { origin: (origin.data ?? null) as CardLink | null, sent: (sent.data ?? []) as unknown as CardLink[] };
}
