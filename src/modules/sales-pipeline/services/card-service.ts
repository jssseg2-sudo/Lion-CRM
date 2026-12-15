/**
 * Card único em vários funis (Fase 08.1): passagens, papéis, sequência entre
 * funis e linha do tempo. Quem pode o quê é decidido pelo banco (migration 021,
 * arquivo 20261215090000); aqui só se chama e se traduz o erro.
 */
import { crmDb } from "../../../core/database/supabase.ts";
import type { CardPassage, CardRole, CardRoleType, Pipeline, SequenceRule, TimelineItem, TimelineType } from "../types.ts";
import { fail } from "./pipeline-service.ts";

type CrmDb = ReturnType<typeof crmDb>;
type Result = { data: unknown; error: Parameters<typeof fail>[0] | null };

/** Espera a consulta, traduz o erro e devolve o resultado. */
async function read<T = void>(request: PromiseLike<Result>): Promise<T> {
  const { data, error } = await request;
  if (error) fail(error);
  return data as T;
}

// --- Passagens (o card em cada funil) -------------------------------------------
/** Funis em que o card está, na ordem em que entrou. */
export const fetchCardPassages = (opportunityId: string, db: CrmDb = crmDb()) =>
  read<CardPassage[]>(db.from("card_passages")
    .select("id, opportunity_id, pipeline_id, stage_id, responsible_id, entered_at, last_movement_at, won_at, lost_at, " +
      "lost_reason, removed_at, pipeline:pipelines!card_passages_pipeline_fk(name), " +
      "stage:pipeline_stages!card_passages_stage_fk(name, stage_type)")
    .eq("opportunity_id", opportunityId).is("removed_at", null).order("entered_at").order("id"));

/** Só gerente/supervisor/admin. null = sem responsável. */
export const setPassageResponsible = (passageId: string, userId: string | null, db: CrmDb = crmDb()) =>
  read<CardPassage>(db.rpc("set_passage_responsible", { p_passage_id: passageId, p_user_id: userId }));

/** Tira o card de um funil (menos o de origem). Só gerente/supervisor/admin. */
export const removePassage = (passageId: string, db: CrmDb = crmDb()) =>
  read(db.rpc("remove_passage", { p_passage_id: passageId }));

// --- Papéis do card ---------------------------------------------------------------
export const fetchCardRoleTypes = (companyId: string, db: CrmDb = crmDb()) =>
  read<CardRoleType[]>(db.from("card_role_types")
    .select("id, name, position, is_active, is_owner").eq("company_id", companyId).order("position"));

export const fetchCardRoles = (opportunityId: string, db: CrmDb = crmDb()) =>
  read<CardRole[]>(db.from("card_roles").select("role_id, user_id").eq("opportunity_id", opportunityId));

/** Só gerente/supervisor/admin. null = tira a pessoa do papel. */
export const setCardRole = (opportunityId: string, roleId: string, userId: string | null, db: CrmDb = crmDb()) =>
  read(db.rpc("set_card_role", { p_opportunity_id: opportunityId, p_role_id: roleId, p_user_id: userId }));

// Daqui para baixo, só o administrador.
export const createCardRole = (companyId: string, name: string, db: CrmDb = crmDb()) =>
  read<CardRoleType>(db.rpc("create_card_role", { p_company_id: companyId, p_name: name.trim() }));

export const renameCardRole = (roleId: string, name: string, db: CrmDb = crmDb()) =>
  read<CardRoleType>(db.rpc("rename_card_role", { p_role_id: roleId, p_name: name.trim() }));

export const setCardRoleActive = (roleId: string, active: boolean, db: CrmDb = crmDb()) =>
  read<CardRoleType>(db.rpc("set_card_role_active", { p_role_id: roleId, p_active: active }));

/** Papel do setor do funil; null = sem papel (a passagem fica com o dono). */
export const setPipelineSectorRole = (pipelineId: string, roleId: string | null, db: CrmDb = crmDb()) =>
  read<Pipeline>(db.rpc("set_pipeline_sector_role", { p_pipeline_id: pipelineId, p_role_id: roleId }));

// --- Sequência entre funis ----------------------------------------------------------
export const fetchSequenceRules = (companyId: string, db: CrmDb = crmDb()) =>
  read<SequenceRule[]>(db.from("pipeline_sequences")
    .select("id, from_pipeline_id, from_stage_id, to_pipeline_id").eq("company_id", companyId).order("created_at"));

/** `fromStageId` null = qualquer coluna de ganho/concluído. */
export const createSequenceRule = (fromPipelineId: string, toPipelineId: string, fromStageId: string | null = null, db: CrmDb = crmDb()) =>
  read<SequenceRule>(db.rpc("create_sequence_rule",
    { p_from_pipeline_id: fromPipelineId, p_to_pipeline_id: toPipelineId, p_from_stage_id: fromStageId }));

export const updateSequenceRule = (
  ruleId: string, fromPipelineId: string, toPipelineId: string, fromStageId: string | null = null, db: CrmDb = crmDb(),
) => read<SequenceRule>(db.rpc("update_sequence_rule",
  { p_rule_id: ruleId, p_from_pipeline_id: fromPipelineId, p_to_pipeline_id: toPipelineId, p_from_stage_id: fromStageId }));

export const deleteSequenceRule = (ruleId: string, db: CrmDb = crmDb()) =>
  read(db.rpc("delete_sequence_rule", { p_rule_id: ruleId }));

// --- Linha do tempo -----------------------------------------------------------------
/** Atividades, observações e movimentações do card, da mais nova para a mais antiga. */
export const fetchCardTimeline = (
  opportunityId: string, filter: { types?: TimelineType[]; pipelineId?: string } = {}, db: CrmDb = crmDb(),
) => read<TimelineItem[]>(db.rpc("card_timeline", {
  p_opportunity_id: opportunityId,
  p_types: filter.types?.length ? filter.types : null,
  p_pipeline_id: filter.pipelineId ?? null,
}));
