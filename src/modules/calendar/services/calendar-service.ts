/**
 * Acesso a dados do Calendário: consultas, criação e ações numa atividade.
 * Quem pode ver e alterar o quê é decidido pelo banco (RLS e gatilhos de crm.activities):
 * vendedor só as próprias; supervisor, gerente e admin, o time todo.
 */
import { crmDb } from "../../../core/database/supabase.ts";
import { DATE_RANGE_MESSAGE } from "../../../lib/datetime.ts";
import { CalendarInputError, overdueLimit, parseDueAt, periodBounds, toActivityPatch } from "../domain/calendar.ts";
import type { ActivityEdit, CalendarActivity, CalendarQuery, NewCalendarActivity, OverdueQuery } from "../types.ts";

type CrmDb = ReturnType<typeof crmDb>;

export class CalendarError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

const NOT_FOUND = "Atividade não encontrada ou sem permissão.";
export const OFFLINE_MESSAGE = "Sem conexão. Confira a internet e tente de novo.";
const UNEXPECTED = "Não foi possível concluir a ação. Tente de novo.";

/** Falha de rede no Chrome, Firefox, Safari e Node (não chegou resposta do servidor). */
const NETWORK_ERROR = /failed to fetch|fetch failed|networkerror|load failed|aborterror|timeouterror/i;
/** Recusas que o banco já explica em português (gatilho da tarefa concluída). */
const EXPLAINED = ["reopen_not_allowed", "done_task_locked"];

type DbError = { message: string; code?: string; hint?: string };

/** Nunca repassa texto técnico em inglês: só o que o próprio CRM escreveu em português. */
function friendlyMessage({ message, code = "", hint = "" }: DbError) {
  if (NETWORK_ERROR.test(message)) return OFFLINE_MESSAGE;
  if (EXPLAINED.includes(hint)) return message;
  if (message.includes("_date_range")) return DATE_RANGE_MESSAGE;
  if (code === "42501") return "Você não tem permissão para esta ação.";
  if (code.startsWith("PGRST30")) return "Sua sessão expirou. Entre de novo.";
  // Gatilhos do CRM (ex.: responsável inativo). As mensagens nativas do Postgres têm "violates".
  if ((code === "23503" || code === "23514") && !message.includes("violates")) return message;
  return UNEXPECTED;
}

function fail(error: DbError): never {
  const code = NETWORK_ERROR.test(error.message) ? "network" : error.code;
  throw new CalendarError(friendlyMessage(error), code);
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
/** Máximo de atrasadas antigas por consulta (as mais antigas primeiro). */
export const OVERDUE_LIMIT = 200;

/** Atividades de oportunidade ou cliente arquivado ficam de fora, como no funil. */
const isVisible = (r: Row) =>
  !r.opportunity?.archived_at && !r.opportunity?.client?.archived_at && !r.client?.archived_at;

const activitiesOf = (companyId: string, db: CrmDb) =>
  db.from("activities").select(COLUMNS, { count: "exact" }).eq("company_id", companyId);

/** Lê em páginas, em ordem de data, até acabar ou juntar `max` atividades visíveis. */
async function readRows(select: () => ReturnType<typeof activitiesOf>, max = Infinity): Promise<Row[]> {
  const rows: Row[] = [];
  let read = 0;
  for (;;) {
    const { data, error, count } = await select().order("due_at").order("id").range(read, read + PAGE_SIZE - 1);
    if (error) fail(error);
    const page = (data ?? []) as unknown as Row[];
    read += page.length;
    rows.push(...page.filter(isVisible));
    if (page.length === 0 || read >= (count ?? 0) || rows.length >= max) return rows.slice(0, max);
  }
}

/** Acrescenta os nomes (equipe numa consulta só) e devolve o formato da tela. */
async function toActivities(companyId: string, rowsPromise: Promise<Row[]>, db: CrmDb): Promise<CalendarActivity[]> {
  const [rows, team] = await Promise.all([rowsPromise, db.rpc("company_directory", { p_company_id: companyId })]);
  if (team.error) fail(team.error);
  const names = new Map(((team.data ?? []) as { user_id: string; full_name: string | null }[])
    .map((m) => [m.user_id, m.full_name?.trim() || null]));

  return rows.map(({ client, opportunity, ...activity }) => ({
    ...activity,
    owner_name: activity.owner_id ? names.get(activity.owner_id) ?? null : null,
    opportunity_title: opportunity?.title ?? null,
    client_id: activity.client_id ?? opportunity?.client?.id ?? null,
    client_name: client?.name ?? opportunity?.client?.name ?? null,
  }));
}

/**
 * Atividades do período, em ordem de data, com os nomes de cliente, oportunidade e responsável.
 * São duas consultas no total (atividades e equipe), não uma por item.
 */
export async function fetchCalendarActivities(query: CalendarQuery, db: CrmDb = crmDb()): Promise<CalendarActivity[]> {
  const { start, end } = periodBounds(query.from, query.to);
  const select = () => {
    const q = activitiesOf(query.companyId, db).gte("due_at", start).lt("due_at", end);
    return query.ownerId ? q.eq("owner_id", query.ownerId) : q;
  };
  return toActivities(query.companyId, readRows(select), db);
}

/** Lista de atrasadas. `hasMore` só vem (true) quando ficou alguma de fora do limite. */
export type OverdueActivities = CalendarActivity[] & { hasMore?: true };

/**
 * Atrasadas anteriores ao dia `before` (para a Agenda não esconder pendência antiga):
 * sem conclusão, com data já vencida e antes de 00:00 de Fortaleza desse dia.
 * No máximo OVERDUE_LIMIT, das mais antigas para as mais novas; lê uma a mais
 * para saber se sobrou alguma (`hasMore`).
 */
export async function fetchOverdueActivities(query: OverdueQuery, db: CrmDb = crmDb(), now: Date = new Date()): Promise<OverdueActivities> {
  const limit = overdueLimit(query.before, now);
  const select = () => {
    const q = activitiesOf(query.companyId, db).is("completed_at", null).lt("due_at", limit);
    return query.ownerId ? q.eq("owner_id", query.ownerId) : q;
  };
  const rows = readRows(select, OVERDUE_LIMIT + 1);
  const [items, found] = await Promise.all([
    toActivities(query.companyId, rows.then((all) => all.slice(0, OVERDUE_LIMIT)), db) as Promise<OverdueActivities>,
    rows,
  ]);
  if (found.length > OVERDUE_LIMIT) items.hasMore = true;
  return items;
}

/**
 * Cria uma atividade ligada a uma oportunidade ou só a um cliente. Devolve o id.
 * Com oportunidade, o cliente gravado é o dela (como no funil).
 * Sem `ownerId`, o banco deixa a tarefa com o próprio vendedor; para gestor fica sem responsável.
 */
export async function createCalendarActivity(input: NewCalendarActivity, db: CrmDb = crmDb()): Promise<string> {
  const opportunityId = input.opportunityId || null;
  let clientId = input.clientId || null;
  if (!opportunityId && !clientId) throw new CalendarInputError("Escolha um cliente ou uma oportunidade.");
  const fields = toActivityPatch({ title: input.title, type: input.type, description: input.description ?? null });
  const dueAt = parseDueAt(input.dueAt);

  if (opportunityId) {
    const opp = await db.from("opportunities").select("client_id")
      .eq("company_id", input.companyId).eq("id", opportunityId).maybeSingle();
    if (opp.error) fail(opp.error);
    if (!opp.data) throw new CalendarError("Oportunidade não encontrada.", "not_found");
    const dealClient = (opp.data as { client_id: string }).client_id;
    if (clientId && clientId !== dealClient) throw new CalendarInputError("O cliente não é o desta oportunidade.");
    clientId = dealClient;
  }

  const { data, error } = await db.from("activities").insert({
    company_id: input.companyId,
    opportunity_id: opportunityId,
    client_id: clientId,
    ...fields,
    due_at: dueAt,
    owner_id: input.ownerId ?? null,
  }).select("id").single();
  if (error) fail(error);
  return (data as { id: string }).id;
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
