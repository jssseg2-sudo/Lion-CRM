/**
 * O que vai em cada um dos 4 CSV dos Relatórios. Recebe as linhas já lidas do
 * banco (com o RLS) e devolve cabeçalhos e valores em português.
 */
import { ACTIVITY_TYPE_LABEL, type ActivityType } from "../../../core/shared/activities.ts";
import { formatCep, formatDocument, formatPhone } from "../../../lib/brazil.ts";
import { toDate, toFortalezaInput } from "../../../lib/datetime.ts";
import { periodBounds } from "../../calendar/domain/calendar.ts";
import type { ReportSeller } from "../types.ts";
import { csvNumber, type CsvCell, type CsvTable } from "./csv.ts";

export type ExportKind = "deals" | "clients" | "activities" | "sellers";

/** Nomes que vêm de outras tabelas (equipe e origens), por id. */
export type Names = Map<string, string>;

export type DealRow = {
  title: string;
  project_type: string | null;
  estimated_value: number | string | null;
  owner_id: string | null;
  lead_source_id: string | null;
  expected_close_date: string | null;
  created_at: string;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  stage: { name: string; stage_type: "open" | "won" | "lost" } | null;
  client: { name: string; city: string | null; state: string | null } | null;
  pipeline: { name: string } | null;
};

export type ClientRow = {
  client_type: "pf" | "pj";
  name: string;
  document: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  postal_code: string | null;
  street: string | null;
  street_number: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  lead_source_id: string | null;
  notes: string | null;
  created_at: string;
};

type ClientRef = { name: string; archived_at: string | null };
export type ActivityRow = {
  activity_type: ActivityType;
  title: string;
  description: string | null;
  due_at: string;
  completed_at: string | null;
  owner_id: string | null;
  client: ClientRef | null;
  opportunity: {
    title: string;
    archived_at: string | null;
    lead_source_id: string | null;
    stage_id: string;
    client: ClientRef | null;
  } | null;
};

/** "14/12/2026 09:30" no horário de Fortaleza: o Excel reconhece como data. */
export function csvDateTime(value: string | null) {
  if (!value || !toDate(value)) return "";
  const [day, time] = toFortalezaInput(new Date(value)).split("T");
  return `${csvDay(day)} ${time}`;
}

/** "2026-12-14" → "14/12/2026". */
export function csvDay(value: string | null) {
  return value ? value.slice(0, 10).split("-").reverse().join("/") : "";
}

const money = (value: number | string | null) => (value === null ? "" : csvNumber(Number(value), 2));
const nameOf = (names: Names, id: string | null, none: string) => (id ? names.get(id) ?? "" : none);
const percent = (rate: number | null) => (rate === null ? "" : `${csvNumber(Math.round(rate * 10000) / 100)}%`);
const yes = (flag: boolean) => (flag ? "Sim" : "Não");

const SITUATION = { open: "Aberto", won: "Ganho", lost: "Perdido" } as const;

/**
 * Negócios do período: os que entraram, foram ganhos ou perdidos entre `from` e
 * `to`. As colunas Sim/Não batem com os números da tela.
 */
export function dealsTable(rows: DealRow[], from: string, to: string, team: Names, sources: Names): CsvTable {
  const { start, end } = periodBounds(from, to);
  const [first, limit] = [Date.parse(start), Date.parse(end)];
  const inside = (value: string | null) => value !== null && Date.parse(value) >= first && Date.parse(value) < limit;

  const lines: CsvCell[][] = [];
  for (const d of rows) {
    const type = d.stage?.stage_type ?? "open";
    const isNew = inside(d.created_at);
    const isWon = type === "won" && inside(d.won_at);
    const isLost = type === "lost" && inside(d.lost_at);
    if (!isNew && !isWon && !isLost) continue;
    lines.push([
      d.title, d.client?.name, d.project_type, d.stage?.name, SITUATION[type],
      money(d.estimated_value), nameOf(sources, d.lead_source_id, ""), nameOf(team, d.owner_id, "Sem responsável"),
      csvDateTime(d.created_at), type === "won" ? csvDateTime(d.won_at) : "", type === "lost" ? csvDateTime(d.lost_at) : "",
      type === "lost" ? d.lost_reason : "", csvDay(d.expected_close_date), d.client?.city, d.client?.state,
      yes(isNew), yes(isWon), yes(isLost), d.pipeline?.name,
    ]);
  }
  return {
    headers: ["Negócio", "Cliente", "Tipo de projeto", "Etapa", "Situação", "Valor (R$)", "Origem", "Responsável",
      "Entrada", "Ganho em", "Perdido em", "Motivo da perda", "Previsão de fechamento", "Cidade", "UF",
      "Novo no período", "Ganho no período", "Perdido no período", "Funil"],
    rows: lines,
  };
}

export function clientsTable(rows: ClientRow[], sources: Names): CsvTable {
  return {
    headers: ["Nome", "Tipo", "CPF/CNPJ", "Telefone", "WhatsApp", "E-mail", "CEP", "Endereço", "Número", "Bairro",
      "Cidade", "UF", "Origem", "Observações", "Cadastrado em"],
    rows: rows.map((c) => [
      c.name, c.client_type === "pf" ? "Pessoa física" : "Pessoa jurídica", formatDocument(c.document),
      formatPhone(c.phone), formatPhone(c.whatsapp), c.email, formatCep(c.postal_code), c.street, c.street_number,
      c.district, c.city, c.state, nameOf(sources, c.lead_source_id, ""), c.notes, csvDateTime(c.created_at),
    ]),
  };
}

export type ActivityFilter = { sourceId?: string | null; stageId?: string | null };

/**
 * Atividades marcadas ou concluídas no período. Seguem a regra dos números:
 * negócio ou cliente arquivado fica de fora e, com filtro de origem ou etapa,
 * atividade sem negócio não entra.
 */
export function activitiesTable(rows: ActivityRow[], filter: ActivityFilter, team: Names, now: Date): CsvTable {
  const shown = rows.filter((a) =>
    !a.client?.archived_at && !a.opportunity?.archived_at && !a.opportunity?.client?.archived_at
    && (!filter.sourceId || a.opportunity?.lead_source_id === filter.sourceId)
    && (!filter.stageId || a.opportunity?.stage_id === filter.stageId));
  return {
    headers: ["Atividade", "Tipo", "Marcada para", "Concluída em", "Situação", "Responsável", "Cliente", "Negócio", "Descrição"],
    rows: shown.map((a) => [
      a.title, ACTIVITY_TYPE_LABEL[a.activity_type], csvDateTime(a.due_at), csvDateTime(a.completed_at),
      a.completed_at ? "Concluída" : Date.parse(a.due_at) < now.getTime() ? "Atrasada" : "Pendente",
      nameOf(team, a.owner_id, "Sem responsável"), a.client?.name ?? a.opportunity?.client?.name,
      a.opportunity?.title, a.description,
    ]),
  };
}

/** Quem está desativado, para marcar "(inativo)" na tabela e na planilha de desempenho. */
export function inactiveIds(team: { user_id: string; is_active: boolean }[]) {
  return new Set(team.filter((m) => !m.is_active).map((m) => m.user_id));
}

/** Nome na tabela por vendedor. `user_id` nulo = negócios e atividades sem responsável. */
export function sellerName(seller: Pick<ReportSeller, "user_id" | "full_name">, inactive?: ReadonlySet<string>) {
  if (!seller.user_id) return "Sem responsável";
  const name = seller.full_name?.trim() || "Membro";
  return inactive?.has(seller.user_id) ? `${name} (inativo)` : name;
}

export function sellersTable(sellers: ReportSeller[], from: string, to: string, inactive?: ReadonlySet<string>): CsvTable {
  return {
    headers: ["Vendedor", "Período de", "Período até", "Novos", "Ganhos", "Valor vendido (R$)", "Perdidos",
      "Conversão", "Atividades atrasadas (hoje)"],
    rows: sellers.map((s) => [
      sellerName(s, inactive), csvDay(from), csvDay(to), Number(s.new_count), Number(s.won_count), money(s.won_value),
      Number(s.lost_count), percent(s.conversion_rate === null ? null : Number(s.conversion_rate)), Number(s.overdue_count),
    ]),
  };
}

export function exportFileName(kind: ExportKind, from: string, to: string, today: string) {
  const name = { deals: "negocios", clients: "clientes", activities: "atividades", sellers: "vendedores" }[kind];
  return kind === "clients" ? `lion-${name}-${today}.csv` : `lion-${name}-${from}-a-${to}.csv`;
}
