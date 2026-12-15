/**
 * Acesso a dados do funil de vendas. Sempre pelo schema crm (crmDb()) e
 * sempre filtrando pela empresa ativa; o RLS do banco é a garantia final.
 */
import { crmDb } from "@/core/database/supabase";
import { ALL_PIPELINES, salesPipelineQuery } from "@/core/shared/pipelines";
import { isNetworkError, OFFLINE_MESSAGE } from "@/core/shared/network-error";
import { DATE_RANGE_MESSAGE, isDateInRange } from "@/lib/datetime";
import type {
  Activity, ActivityType, AuditEntry, ClientMatch, DirectoryMember, LeadSource, Note, Opportunity, PipelineStage,
} from "../types";

const DEAL_FIELDS =
  "id, company_id, client_id, pipeline_id, stage_id, origin_opportunity_id, owner_id, title, project_type, estimated_value, lead_source_id, " +
  "expected_close_date, next_activity_at, last_movement_at, won_at, lost_at, lost_reason, created_at, updated_at, archived_at, ";
const CLIENT_EMBED = "(id, name, phone, whatsapp, city, state, client_type)";
const OPPORTUNITY_COLUMNS = DEAL_FIELDS + "client:clients!opportunities_client_fk" + CLIENT_EMBED;
/** Visão crm.card_board: uma linha por passagem do card em um funil. */
const BOARD_COLUMNS = DEAL_FIELDS + "passage_id, home_pipeline_id, responsible_id, other_pipeline_ids, " +
  "client:board_client" + CLIENT_EMBED;

/** Erro com mensagem amigável em português (as mensagens do banco já são em pt-BR). */
export class PipelineError extends Error {
  constructor(message: string, readonly code?: string, readonly hint?: string) {
    super(message);
  }
  get isStageConflict() {
    return this.hint === "stage_conflict" || this.code === "PT409";
  }
}

export type PgError = { message: string; code?: string; hint?: string | null; details?: string | null };

/**
 * Regras do banco têm texto próprio em português. O resto (erro interno do Postgres ou da
 * API, em inglês técnico) não vai para a tela.
 */
const RULE_CODES = ["P0001", "P0002", "PT409", "22023", "23503", "23514"];
const RAW_DATABASE_TEXT = /violates|constraint|relation|syntax|column "/i;
export const UNKNOWN_ERROR_MESSAGE = "Não foi possível concluir. Tente de novo; se continuar, avise o administrador.";

export function fail(error: PgError): never {
  if (isNetworkError(error.message)) throw new PipelineError(OFFLINE_MESSAGE, "network");
  const friendly: Record<string, string> = {
    "42501": "Você não tem permissão para esta ação.",
    "23505": "Já existe um registro com esses dados.",
  };
  // Regras com texto próprio do banco: documento de cliente de outro vendedor, repasse, responsável do funil e nome repetido.
  const fromDatabase = ["duplicate_document", "transfer_not_allowed", "not_responsible", "duplicate_name"].includes(error.hint ?? "");
  const isRule = RULE_CODES.includes(error.code ?? "") && !RAW_DATABASE_TEXT.test(error.message);
  let message = fromDatabase ? error.message : friendly[error.code ?? ""] ?? (isRule ? error.message : UNKNOWN_ERROR_MESSAGE);
  if (error.code === "PGRST301") message = "Sua sessão expirou. Entre de novo.";
  if (error.message.includes("_date_range")) message = DATE_RANGE_MESSAGE; // restrições da migration 015
  throw new PipelineError(message, error.code, error.hint ?? undefined);
}

function normalizeOpportunity(row: Record<string, unknown>): Opportunity {
  const o = row as unknown as Opportunity;
  return { ...o, estimated_value: o.estimated_value === null ? null : Number(o.estimated_value) };
}

/** Sem funil informado vale "Vendas". null = empresa sem funis (ainda não configurada). */
async function pipelineOrSales(companyId: string, pipelineId: string | undefined, db: ReturnType<typeof crmDb>) {
  if (pipelineId) return pipelineId;
  const { data, error } = await salesPipelineQuery(db, companyId);
  if (error) fail(error);
  return (data as { id: string } | null)?.id ?? null;
}

/**
 * Colunas de um funil (padrão: "Vendas"; ALL_PIPELINES traz as de todos).
 * `includeInactive` é para a tela de administração reativar colunas.
 */
export async function fetchStages(
  companyId: string, pipelineId?: string, options: { includeInactive?: boolean } = {}, db = crmDb(),
): Promise<PipelineStage[]> {
  const pipeline = await pipelineOrSales(companyId, pipelineId, db);
  if (!pipeline) return [];
  let q = db
    .from("pipeline_stages")
    .select("id, pipeline_id, name, position, stage_type, stage_key, color, is_active")
    .eq("company_id", companyId);
  if (pipeline !== ALL_PIPELINES) q = q.eq("pipeline_id", pipeline);
  if (!options.includeInactive) q = q.eq("is_active", true);
  const { data, error } = await q.order("position");
  if (error) fail(error);
  return (data ?? []) as PipelineStage[];
}

export async function fetchLeadSources(companyId: string): Promise<LeadSource[]> {
  const { data, error } = await crmDb()
    .from("lead_sources")
    .select("id, name, is_active")
    .eq("company_id", companyId)
    .order("name");
  if (error) fail(error);
  return (data ?? []) as LeadSource[];
}

export async function fetchDirectory(companyId: string): Promise<DirectoryMember[]> {
  const { data, error } = await crmDb().rpc("company_directory", { p_company_id: companyId });
  if (error) fail(error);
  return (data ?? []) as DirectoryMember[];
}

/** Máximo de oportunidades carregadas no Kanban (as movimentadas mais recentemente). */
export const OPPORTUNITY_LIMIT = 2000;

/**
 * Cards de um funil (padrão: "Vendas"): a etapa, as datas e o responsável são os
 * da passagem do card nesse funil. ALL_PIPELINES traz um por card (funil de origem).
 */
export async function fetchOpportunities(companyId: string, pipelineId?: string, db = crmDb()): Promise<Opportunity[]> {
  const pipeline = await pipelineOrSales(companyId, pipelineId, db);
  if (!pipeline) return [];
  const all = pipeline === ALL_PIPELINES;
  let q = db
    .from(all ? "opportunities" : "card_board")
    .select(all ? OPPORTUNITY_COLUMNS : BOARD_COLUMNS)
    .eq("company_id", companyId)
    .is("archived_at", null);
  if (!all) q = q.eq("pipeline_id", pipeline).is("removed_at", null);
  const { data, error } = await q.order("last_movement_at", { ascending: false }).limit(OPPORTUNITY_LIMIT);
  if (error) fail(error);
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeOpportunity);
}

export type MoveInput = {
  opportunityId: string;
  toStageId: string;
  expectedStageId: string;
  lostReason?: string | null;
  note?: string | null;
};

export async function moveOpportunity(input: MoveInput): Promise<void> {
  const { error } = await crmDb().rpc("move_opportunity", {
    p_opportunity_id: input.opportunityId,
    p_to_stage_id: input.toStageId,
    p_expected_stage_id: input.expectedStageId,
    p_lost_reason: input.lostReason ?? null,
    p_note: input.note ?? null,
  });
  if (error) fail(error);
}

export type NewClientInput = {
  client_type: "pf" | "pj";
  name: string;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  lead_source_id: string | null;
};

export type NewOpportunityPayload = {
  title: string;
  project_type: string | null;
  estimated_value: number | null;
  lead_source_id: string | null;
  owner_id: string | null;
  stage_id: string | null;
  expected_close_date: string | null;
  /** Sem stage_id, o card entra na 1ª coluna deste funil (padrão: "Vendas"). */
  pipeline_id?: string | null;
};

export async function createOpportunity(companyId: string, clientId: string | null, client: NewClientInput | null, opp: NewOpportunityPayload) {
  const { data, error } = await crmDb().rpc("create_opportunity", {
    p_company_id: companyId,
    p_client_id: clientId,
    p_client: client,
    p_opportunity: { ...opp, estimated_value: opp.estimated_value === null ? null : String(opp.estimated_value) },
  });
  if (error) fail(error);
  return data as { id: string };
}

/** Busca clientes já cadastrados (nome, telefone ou documento) para evitar duplicidade. */
export async function searchClients(companyId: string, query: string): Promise<ClientMatch[]> {
  const text = query.trim().replace(/[%,()*"\\:]/g, " ").trim();
  if (text.length < 2) return [];
  const digits = text.replace(/\D/g, "");
  const filters = [`name.ilike.%${text}%`];
  if (digits.length >= 4) filters.push(`phone.ilike.%${digits}%`, `whatsapp.ilike.%${digits}%`, `document.ilike.%${digits}%`);
  const { data, error } = await crmDb()
    .from("clients")
    .select("id, name, phone, whatsapp, city, state, client_type, document")
    .eq("company_id", companyId)
    .is("archived_at", null)
    .or(filters.join(","))
    .order("name")
    .limit(8);
  if (error) fail(error);
  return (data ?? []) as ClientMatch[];
}

export type OpportunityPatch = Partial<Pick<Opportunity,
  "title" | "project_type" | "estimated_value" | "lead_source_id" | "owner_id" | "expected_close_date">>;

export async function updateOpportunity(id: string, patch: OpportunityPatch) {
  const { error } = await crmDb().from("opportunities").update(patch).eq("id", id);
  if (error) fail(error);
}

export async function archiveOpportunity(id: string) {
  const { error } = await crmDb().from("opportunities").update({ archived_at: new Date().toISOString() }).eq("id", id);
  if (error) fail(error);
}

// --- Detalhe: observações, atividades e histórico -------------------------

export async function fetchNotes(opportunityId: string): Promise<Note[]> {
  const { data, error } = await crmDb()
    .from("notes")
    .select("id, opportunity_id, pipeline_id, body, created_by, created_at")
    .eq("opportunity_id", opportunityId)
    .order("created_at", { ascending: false });
  if (error) fail(error);
  return (data ?? []) as Note[];
}

/** Sem `pipelineId`, o banco marca o funil de origem do card. */
export async function addNote(companyId: string, opportunityId: string, clientId: string, body: string, pipelineId?: string) {
  const { error } = await crmDb().from("notes").insert({
    company_id: companyId, opportunity_id: opportunityId, client_id: clientId, body: body.trim(),
    ...(pipelineId ? { pipeline_id: pipelineId } : {}),
  });
  if (error) fail(error);
}

export async function fetchActivities(opportunityId: string): Promise<Activity[]> {
  const { data, error } = await crmDb()
    .from("activities")
    .select("id, opportunity_id, pipeline_id, activity_type, title, description, due_at, completed_at, owner_id, created_by, created_at")
    .eq("opportunity_id", opportunityId)
    .order("due_at", { ascending: false });
  if (error) fail(error);
  return (data ?? []) as Activity[];
}

export type NewActivityInput = {
  companyId: string;
  opportunityId: string;
  clientId: string;
  type: ActivityType;
  title: string;
  description: string | null;
  dueAt: string;
  ownerId: string | null;
  /** true = contato já realizado (registrado como concluído agora). */
  completed: boolean;
  /** Funil em que foi criada; sem ele, o banco marca o funil de origem do card. */
  pipelineId?: string;
};

export async function addActivity(input: NewActivityInput) {
  if (!isDateInRange(input.dueAt)) throw new PipelineError(DATE_RANGE_MESSAGE);
  const { error } = await crmDb().from("activities").insert({
    company_id: input.companyId,
    opportunity_id: input.opportunityId,
    client_id: input.clientId,
    activity_type: input.type,
    title: input.title.trim(),
    description: input.description?.trim() || null,
    due_at: input.dueAt,
    owner_id: input.ownerId,
    completed_at: input.completed ? new Date().toISOString() : null,
    ...(input.pipelineId ? { pipeline_id: input.pipelineId } : {}),
  });
  if (error) fail(error);
}

export async function completeActivity(id: string) {
  const { error } = await crmDb().from("activities").update({ completed_at: new Date().toISOString() }).eq("id", id);
  if (error) fail(error);
}

/** Histórico da oportunidade e dos registros ligados a ela (atividades e observações). */
export async function fetchHistory(companyId: string, opportunityId: string, relatedIds: string[]): Promise<AuditEntry[]> {
  const ids = [opportunityId, ...relatedIds];
  const { data, error } = await crmDb()
    .from("audit_log")
    .select("id, entity_type, entity_id, action, description, changes, actor_id, occurred_at")
    .eq("company_id", companyId)
    .in("entity_id", ids)
    .order("occurred_at", { ascending: false })
    .limit(200);
  if (error) fail(error);
  return (data ?? []) as AuditEntry[];
}

/** Cria as 9 etapas e as origens padrão (só admin comercial; o banco confere). */
export async function setupCompanyDefaults(companyId: string) {
  const { error } = await crmDb().rpc("setup_company_defaults", { p_company_id: companyId });
  if (error) fail(error);
}
