/**
 * Acesso a dados do Calendário: consulta por período e ações numa atividade.
 * Quem pode ver e alterar o quê é decidido pelo RLS do banco (crm.activities):
 * vendedor só as próprias; supervisor, gerente e admin, o time todo.
 * Para CRIAR atividade, use addActivity do módulo Funil.
 */
import { crmDb } from "../../../core/database/supabase.ts";
import { parseDueAt, periodBounds, toActivityPatch } from "../domain/calendar.ts";
import type { ActivityEdit, CalendarActivity, CalendarQuery } from "../types.ts";

type CrmDb = ReturnType<typeof crmDb>;

export class CalendarError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

const NOT_FOUND = "Atividade não encontrada ou sem permissão.";

function fail(error: { message: string; code?: string }): never {
  const message = error.code === "42501" ? "Você não tem permissão para esta ação." : error.message;
  throw new CalendarError(message, error.code);
}

// Só o que a tela mostra: nada de telefone, documento ou endereço do cliente.
const COLUMNS =
  "id, activity_type, title, description, due_at, completed_at, owner_id, opportunity_id, client_id, " +
  "client:clients!activities_client_fk(name, archived_at), " +
  "opportunity:opportunities!activities_opportunity_fk(title, archived_at, " +
  "client:clients!opportunities_client_fk(id, name, archived_at))";

type ClientRef = { id?: string; name: string; archived_at: string | null };
type Row = Omit<CalendarActivity, "owner_name" | "opportunity_title" | "client_name"> & {
  client: ClientRef | null;
  opportunity: { title: string; archived_at: string | null; client: ClientRef | null } | null;
};

/** A API do Supabase devolve no máximo 1000 linhas por vez; um mês do time pode passar disso. */
export const PAGE_SIZE = 1000;

async function fetchRows(query: CalendarQuery, db: CrmDb): Promise<Row[]> {
  const { start, end } = periodBounds(query.from, query.to);
  const rows: Row[] = [];
  for (;;) {
    let select = db.from("activities").select(COLUMNS, { count: "exact" })
      .eq("company_id", query.companyId).gte("due_at", start).lt("due_at", end);
    if (query.ownerId) select = select.eq("owner_id", query.ownerId);
    const { data, error, count } = await select.order("due_at").order("id").range(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) fail(error);
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page);
    if (page.length === 0 || rows.length >= (count ?? 0)) return rows;
  }
}

/**
 * Atividades do período, em ordem de data, com os nomes de cliente, oportunidade e responsável.
 * São duas consultas no total (atividades e equipe), não uma por item.
 * Atividades de oportunidade ou cliente arquivado ficam de fora, como no funil.
 */
export async function fetchCalendarActivities(query: CalendarQuery, db: CrmDb = crmDb()): Promise<CalendarActivity[]> {
  const [rows, team] = await Promise.all([
    fetchRows(query, db),
    db.rpc("company_directory", { p_company_id: query.companyId }),
  ]);
  if (team.error) fail(team.error);
  const names = new Map(((team.data ?? []) as { user_id: string; full_name: string | null }[])
    .map((m) => [m.user_id, m.full_name?.trim() || null]));

  return rows
    .filter((r) => !r.opportunity?.archived_at && !r.opportunity?.client?.archived_at && !r.client?.archived_at)
    .map(({ client, opportunity, ...activity }) => ({
      ...activity,
      owner_name: activity.owner_id ? names.get(activity.owner_id) ?? null : null,
      opportunity_title: opportunity?.title ?? null,
      client_id: activity.client_id ?? opportunity?.client?.id ?? null,
      client_name: client?.name ?? opportunity?.client?.name ?? null,
    }));
}

/**
 * Altera uma atividade. O RLS não dá erro quando a linha é de outra pessoa: só
 * não altera nada. Por isso conferimos se alguma linha voltou.
 */
async function updateRow(companyId: string, id: string, patch: Record<string, unknown>, db: CrmDb) {
  const { data, error } = await db.from("activities").update(patch).eq("company_id", companyId).eq("id", id).select("id");
  if (error) fail(error);
  if (!data?.length) throw new CalendarError(NOT_FOUND, "not_found");
}

/** Conclui. Se já estava concluída, mantém a data da primeira conclusão. */
export async function completeCalendarActivity(companyId: string, id: string, db: CrmDb = crmDb()) {
  const { data, error } = await db.from("activities").update({ completed_at: new Date().toISOString() })
    .eq("company_id", companyId).eq("id", id).is("completed_at", null).select("id");
  if (error) fail(error);
  if (data?.length) return;
  const current = await db.from("activities").select("completed_at").eq("company_id", companyId).eq("id", id).maybeSingle();
  if (current.error) fail(current.error);
  if (!current.data?.completed_at) throw new CalendarError(NOT_FOUND, "not_found");
}

export async function reopenCalendarActivity(companyId: string, id: string, db: CrmDb = crmDb()) {
  await updateRow(companyId, id, { completed_at: null }, db);
}

/** Muda a data. `dueAt` é ISO com fuso (na tela: fromFortalezaInput do valor do campo). */
export async function rescheduleCalendarActivity(companyId: string, id: string, dueAt: string, db: CrmDb = crmDb()) {
  await updateRow(companyId, id, { due_at: parseDueAt(dueAt) }, db);
}

export async function editCalendarActivity(companyId: string, id: string, edit: ActivityEdit, db: CrmDb = crmDb()) {
  await updateRow(companyId, id, toActivityPatch(edit), db);
}
