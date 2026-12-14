/**
 * Leitura das linhas dos CSV (D40): consultas paginadas com o RLS de quem
 * exporta, como no Calendário. Cada um só baixa o que já pode ver na tela.
 */
import { crmDb } from "../../../core/database/supabase.ts";
import { salesPipelineQuery } from "../../../core/shared/pipelines.ts";
import { periodBounds } from "../../calendar/domain/calendar.ts";
import type { ActivityRow, ClientRow, DealRow, Names } from "../domain/export.ts";
import type { ReportQuery } from "../types.ts";
import { reportFail, type DbError } from "./report-service.ts";

type CrmDb = ReturnType<typeof crmDb>;

/** A API do Supabase devolve no máximo 1000 linhas por vez. */
export const EXPORT_PAGE_SIZE = 1000;
const FAILED = "Não foi possível gerar a planilha. Tente de novo.";

type Page = PromiseLike<{ data: unknown; error: DbError | null; count: number | null }>;

async function readAll<T>(page: (first: number, last: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await page(rows.length, rows.length + EXPORT_PAGE_SIZE - 1);
    if (error) reportFail(error, FAILED);
    const found = (data ?? []) as T[];
    rows.push(...found);
    if (found.length === 0 || rows.length >= (count ?? 0)) return rows;
  }
}

/** "Entre início e fim" para um `or` de mais de uma data. */
const between = (column: string, start: string, end: string) => `and(${column}.gte."${start}",${column}.lt."${end}")`;

// crm.card_board: a passagem do card no funil. "Responsável" é o desse funil.
const DEAL_COLUMNS =
  "title, project_type, estimated_value, owner_id:responsible_id, lead_source_id, expected_close_date, created_at, won_at, lost_at, " +
  "lost_reason, stage:board_stage(name, stage_type), client:board_client(name, city, state), pipeline:board_pipeline(name)";

/** O funil do relatório: o escolhido ou "Vendas", o mesmo padrão de report_overview. */
async function reportPipeline(query: ReportQuery, db: CrmDb) {
  if (query.pipelineId) return query.pipelineId;
  const { data, error } = await salesPipelineQuery(db, query.companyId);
  if (error) reportFail(error, FAILED);
  return (data as { id: string } | null)?.id ?? null;
}

/** Negócios não arquivados do funil que entraram, foram ganhos ou perdidos no período. */
export async function fetchExportDeals(query: ReportQuery, db: CrmDb = crmDb()) {
  const pipelineId = await reportPipeline(query, db);
  if (!pipelineId) return [];
  const { start, end } = periodBounds(query.from, query.to);
  const dates = ["created_at", "won_at", "lost_at"].map((c) => between(c, start, end)).join(",");
  return readAll<DealRow>((first, last) => {
    // counts_for_me: o vendedor baixa o que é dele, como nos números da tela.
    let q = db.from("card_board").select(DEAL_COLUMNS, { count: "exact" })
      .eq("company_id", query.companyId).eq("pipeline_id", pipelineId).is("archived_at", null).is("removed_at", null)
      .eq("counts_for_me", true).or(dates);
    if (query.ownerId) q = q.eq("responsible_id", query.ownerId);
    if (query.sourceId) q = q.eq("lead_source_id", query.sourceId);
    if (query.stageId) q = q.eq("stage_id", query.stageId);
    return q.order("created_at").order("id").range(first, last);
  });
}

const CLIENT_COLUMNS =
  "client_type, name, document, phone, whatsapp, email, postal_code, street, street_number, district, city, state, " +
  "lead_source_id, notes, created_at";

/** Clientes não arquivados. Não têm vendedor nem etapa: dos filtros, só a origem vale. */
export function fetchExportClients(query: Pick<ReportQuery, "companyId" | "sourceId">, db: CrmDb = crmDb()) {
  return readAll<ClientRow>((first, last) => {
    let q = db.from("clients").select(CLIENT_COLUMNS, { count: "exact" })
      .eq("company_id", query.companyId).is("archived_at", null);
    if (query.sourceId) q = q.eq("lead_source_id", query.sourceId);
    return q.order("name").order("id").range(first, last);
  });
}

// Sobre uma função, a API só ordena e filtra por coluna pedida: o id vai junto para a ordem das páginas.
const ACTIVITY_COLUMNS =
  "id, activity_type, title, description, due_at, completed_at, owner_id, " +
  "client:clients!activities_client_fk(name, archived_at), " +
  "opportunity:opportunities!activities_opportunity_fk(title, archived_at, lead_source_id, " +
  "client:clients!opportunities_client_fk(name, archived_at))";

/**
 * Atividades marcadas ou concluídas no período, pela mesma regra dos números e do Calendário:
 * o banco tira as de negócio ou cliente arquivado e aplica funil, origem e etapa.
 */
export async function fetchExportActivities(query: ReportQuery, db: CrmDb = crmDb()) {
  const pipelineId = await reportPipeline(query, db);
  if (!pipelineId) return [];
  const { start, end } = periodBounds(query.from, query.to);
  const dates = ["due_at", "completed_at"].map((c) => between(c, start, end)).join(",");
  return readAll<ActivityRow>((first, last) => {
    const filters = {
      p_company_id: query.companyId,
      p_pipeline_id: pipelineId,
      ...(query.sourceId ? { p_source_id: query.sourceId } : {}),
      ...(query.stageId ? { p_stage_id: query.stageId } : {}),
    };
    let q = db.rpc("countable_activities", filters, { get: true, count: "exact" }).select(ACTIVITY_COLUMNS).or(dates);
    if (query.ownerId) q = q.eq("owner_id", query.ownerId);
    return q.order("due_at").order("id").range(first, last);
  });
}

/** Nome de cada pessoa da empresa (o e-mail só vem para o admin). */
export async function fetchTeamNames(companyId: string, db: CrmDb = crmDb()): Promise<Names> {
  const { data, error } = await db.rpc("company_directory", { p_company_id: companyId });
  if (error) reportFail(error, FAILED);
  const people = (data ?? []) as { user_id: string; full_name: string | null; email: string | null }[];
  return new Map(people.map((p) => [p.user_id, p.full_name?.trim() || p.email || "Membro"]));
}

export async function fetchSourceNames(companyId: string, db: CrmDb = crmDb()): Promise<Names> {
  const { data, error } = await db.from("lead_sources").select("id, name").eq("company_id", companyId);
  if (error) reportFail(error, FAILED);
  return new Map(((data ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]));
}
