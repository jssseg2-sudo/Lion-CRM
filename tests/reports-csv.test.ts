/** Fase 07b: os CSV dos Relatórios abrem certo no Excel em português. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CSV_BOM, csvCell, csvNumber, toCsv } from "../src/modules/reports/domain/csv.ts";
import {
  activitiesTable, clientsTable, csvDateTime, csvDay, dealsTable, exportFileName, sellersTable,
  type ActivityRow, type ClientRow, type DealRow,
} from "../src/modules/reports/domain/export.ts";
import { EXPORT_PAGE_SIZE, fetchExportActivities, fetchExportDeals } from "../src/modules/reports/services/export-service.ts";

test("arquivo com BOM, ';' e CRLF, com os acentos inteiros em UTF-8", () => {
  const csv = toCsv({ headers: ["Negócio", "Situação"], rows: [["Instalação João", "Proposta à vista"]] });
  assert.equal(csv, `${CSV_BOM}Negócio;Situação\r\nInstalação João;Proposta à vista\r\n`);
  const bytes = new TextEncoder().encode(csv);
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes), csv);
});

test("aspas, ';' e quebra de linha vão entre aspas, com as aspas dobradas", () => {
  assert.equal(csvCell('Obra "Sol"; fase 2'), '"Obra ""Sol""; fase 2"');
  assert.equal(csvCell("linha 1\nlinha 2"), '"linha 1\nlinha 2"');
  assert.equal(csvCell("com, vírgula"), "com, vírgula");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(undefined), "");
  assert.equal(csvCell(0), "0");
});

test("número com vírgula decimal e sem separador de milhar", () => {
  assert.equal(csvNumber(1234567.5, 2), "1234567,50");
  assert.equal(csvCell(12.25), "12,25");
  assert.equal(csvCell(-3), "-3");
});

test("texto digitado que começa como fórmula não é executado pelo Excel", () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell("+55 (85) 99999-0000"), "'+55 (85) 99999-0000");
  assert.equal(csvCell("@soma"), "'@soma");
  assert.equal(csvCell("- ligar amanhã"), "'- ligar amanhã");
  assert.equal(csvCell("-12,50"), "-12,50");
});

test("datas em dd/mm/aaaa no horário de Fortaleza", () => {
  assert.equal(csvDateTime("2026-12-14T02:30:00.000Z"), "13/12/2026 23:30");
  assert.equal(csvDateTime(null), "");
  assert.equal(csvDay("2026-12-31"), "31/12/2026");
});

const team = new Map([["u1", "Ana Conceição"]]);
const sources = new Map([["s1", "Indicação"]]);

const deal = (title: string, patch: Partial<DealRow>): DealRow => ({
  title, project_type: "Solar", estimated_value: "15000.5", owner_id: "u1", lead_source_id: "s1", expected_close_date: "2026-12-20",
  created_at: "2026-10-01T12:00:00Z", won_at: null, lost_at: null, lost_reason: null,
  stage: { name: "Novo lead", stage_type: "open" }, client: { name: "João", city: "Fortaleza", state: "CE" }, pipeline: { name: "Vendas" }, ...patch,
});

test("negócios do período: só o que entrou, foi ganho ou perdido nos dias de Fortaleza", () => {
  const table = dealsTable([
    deal("virada antes", { created_at: "2026-12-01T02:59:59Z" }),
    deal("novo no 1º minuto", { created_at: "2026-12-01T03:00:00Z" }),
    deal("ganho", { won_at: "2026-12-10T12:00:00Z", stage: { name: "Ganho", stage_type: "won" } }),
    deal("perdido", { owner_id: null, lost_at: "2027-01-01T02:59:00Z", lost_reason: "Preço", stage: { name: "Perdido", stage_type: "lost" } }),
    deal("data de ganho antiga numa etapa aberta", { won_at: "2026-12-10T12:00:00Z" }),
  ], "2026-12-01", "2026-12-31", team, sources);
  const col = (name: string) => table.rows.map((r) => r[table.headers.indexOf(name)]);
  assert.deepEqual(col("Negócio"), ["novo no 1º minuto", "ganho", "perdido"]);
  assert.deepEqual(col("Novo no período"), ["Sim", "Não", "Não"]);
  assert.deepEqual(col("Ganho no período"), ["Não", "Sim", "Não"]);
  assert.deepEqual(col("Perdido no período"), ["Não", "Não", "Sim"]);
  assert.deepEqual(col("Valor (R$)"), ["15000,50", "15000,50", "15000,50"]);
  assert.deepEqual(col("Responsável"), ["Ana Conceição", "Ana Conceição", "Sem responsável"]);
  assert.deepEqual(col("Motivo da perda"), ["", "", "Preço"]);
  assert.deepEqual(col("Funil"), ["Vendas", "Vendas", "Vendas"]);
});

test("clientes: documento, telefone, CEP e origem legíveis", () => {
  const row: ClientRow = {
    client_type: "pf", name: "Maria Simões", document: "52998224725", phone: "85999990000", whatsapp: null, email: null,
    postal_code: "60000000", street: "Rua A", street_number: "10", district: "Centro", city: "Fortaleza", state: "CE",
    lead_source_id: "s1", notes: "Ligar; urgente", created_at: "2026-12-01T12:00:00Z",
  };
  const csv = toCsv(clientsTable([row], sources));
  assert.ok(csv.includes('Maria Simões;Pessoa física;529.982.247-25;(85) 99999-0000;;;60000-000;Rua A;10;Centro;Fortaleza;CE;Indicação;"Ligar; urgente";01/12/2026 09:00'));
});

test("atividades: arquivados de fora, filtro de origem ou etapa exige negócio, situação em português", () => {
  const act = (title: string, patch: Partial<ActivityRow>): ActivityRow => ({
    activity_type: "call", title, description: null, due_at: "2026-12-10T12:00:00Z", completed_at: null, owner_id: "u1",
    client: { name: "João", archived_at: null }, opportunity: null, ...patch,
  });
  const opportunity = { title: "Obra", archived_at: null, lead_source_id: "s1", stage_id: "e1", client: null };
  const rows = [
    act("atrasada", {}),
    act("pendente", { due_at: "2026-12-20T12:00:00Z", opportunity }),
    act("feita", { completed_at: "2026-12-11T12:00:00Z", opportunity }),
    act("negócio arquivado", { opportunity: { ...opportunity, archived_at: "2026-12-01T00:00:00Z" } }),
    act("cliente arquivado", { client: { name: "X", archived_at: "2026-12-01T00:00:00Z" } }),
  ];
  const now = new Date("2026-12-14T12:00:00Z");
  const all = activitiesTable(rows, {}, team, now);
  assert.deepEqual(all.rows.map((r) => [r[0], r[4]]), [["atrasada", "Atrasada"], ["pendente", "Pendente"], ["feita", "Concluída"]]);
  assert.equal(all.rows[0][1], "Ligação");
  assert.deepEqual(activitiesTable(rows, { sourceId: "s1" }, team, now).rows.map((r) => r[0]), ["pendente", "feita"]);
  // A etapa é da passagem do card no funil: quem filtra é o banco (countable_activities).
  assert.equal(activitiesTable(rows, { stageId: "outra" }, team, now).rows.length, all.rows.length);
});

test("vendedores: conversão em %, valor com vírgula e linha sem responsável", () => {
  const seller = { new_count: 3, won_count: 2, won_value: 2500.4, lost_count: 1, overdue_count: 4 };
  const table = sellersTable([
    { ...seller, user_id: "u1", full_name: "Ana", conversion_rate: 0.6667 },
    { ...seller, user_id: null, full_name: null, conversion_rate: null },
  ], "2026-12-01", "2026-12-31");
  assert.deepEqual(table.rows[0], ["Ana", "01/12/2026", "31/12/2026", 3, 2, "2500,40", 1, "66,67%", 4]);
  assert.deepEqual([table.rows[1][0], table.rows[1][7]], ["Sem responsável", ""]);
});

test("nome do arquivo diz o que é e de quando", () => {
  assert.equal(exportFileName("deals", "2026-12-01", "2026-12-31", "2026-12-14"), "lion-negocios-2026-12-01-a-2026-12-31.csv");
  assert.equal(exportFileName("clients", "2026-12-01", "2026-12-31", "2026-12-14"), "lion-clientes-2026-12-14.csv");
});

test("leitura em páginas até acabar, com o período de Fortaleza e os filtros", async () => {
  const calls: unknown[][] = [];
  const total = EXPORT_PAGE_SIZE + 5;
  const builder = () => {
    const q: Record<string, unknown> = {};
    for (const name of ["from", "select", "eq", "is", "or", "order"]) {
      q[name] = (...args: unknown[]) => (calls.push([name, ...args]), q);
    }
    q.maybeSingle = async () => ({ data: { id: "vendas" }, error: null });
    q.range = async (first: number, last: number) => ({
      data: Array.from({ length: Math.max(0, Math.min(last + 1, total) - first) }, () => ({})), error: null, count: total,
    });
    return q;
  };
  const db = { from: (table: string) => (builder().from as (t: string) => unknown)(table) } as never;
  const rows = await fetchExportDeals({ companyId: "c", from: "2026-12-01", to: "2026-12-31", ownerId: "u1" }, db);
  assert.equal(rows.length, total);
  assert.ok(calls.some(([n, column]) => n === "from" && column === "card_board"));
  assert.ok(calls.some(([n, column, value]) => n === "eq" && column === "responsible_id" && value === "u1"));
  assert.ok(calls.some(([n, column, value]) => n === "eq" && column === "counts_for_me" && value === true));
  assert.ok(calls.some(([n, column, value]) => n === "eq" && column === "is_sales" && value === true), "acha o funil Vendas");
  assert.ok(calls.some(([n, column, value]) => n === "eq" && column === "pipeline_id" && value === "vendas"));

  calls.length = 0;
  await fetchExportDeals({ companyId: "c", from: "2026-12-01", to: "2026-12-31", pipelineId: "sdr" }, db);
  assert.ok(calls.some(([n, column, value]) => n === "eq" && column === "pipeline_id" && value === "sdr"));
  assert.ok(!calls.some(([n, column]) => n === "eq" && column === "is_sales"), "com funil escolhido, não procura Vendas");
  const or = calls.find(([n]) => n === "or")?.[1] as string;
  assert.ok(or.includes('and(won_at.gte."2026-12-01T03:00:00.000Z",won_at.lt."2027-01-01T03:00:00.000Z")'), or);
});

test("atividades vêm da função do banco (mesma regra do Calendário), com origem, etapa, período e vendedor", async () => {
  const calls: unknown[][] = [];
  const q: Record<string, unknown> = {};
  for (const name of ["select", "eq", "or", "order"]) q[name] = (...args: unknown[]) => (calls.push([name, ...args]), q);
  q.range = async () => ({ data: [], error: null, count: 0 });
  const sales: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) sales[name] = () => sales;
  sales.maybeSingle = async () => ({ data: { id: "vendas" }, error: null });
  const db = { from: () => sales, rpc: (...args: unknown[]) => (calls.push(["rpc", ...args]), q) } as never;
  const period = { companyId: "c", from: "2026-12-01", to: "2026-12-31" };

  await fetchExportActivities({ ...period, ownerId: "u1", sourceId: "s1", stageId: "e1" }, db);
  assert.deepEqual(calls[0], ["rpc", "countable_activities",
    { p_company_id: "c", p_pipeline_id: "vendas", p_source_id: "s1", p_stage_id: "e1" },
    { get: true, count: "exact" }]);
  assert.ok(calls.some(([n, column, value]) => n === "eq" && column === "owner_id" && value === "u1"));
  assert.ok((calls.find(([n]) => n === "or")?.[1] as string).includes('due_at.gte."2026-12-01T03:00:00.000Z"'));

  calls.length = 0;
  await fetchExportActivities(period, db);
  // Sem filtro, o argumento nem vai: numa leitura GET, "null" chegaria ao banco como texto.
  // O funil vai sempre: sem escolha, "Vendas", como os números da tela.
  assert.deepEqual(calls[0][2], { p_company_id: "c", p_pipeline_id: "vendas" });
});
