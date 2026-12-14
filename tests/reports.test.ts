/** Fase 07a: períodos prontos e mensagens do serviço de Relatórios. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { reportPeriod } from "../src/modules/reports/domain/report.ts";
import { fetchReport, ReportError } from "../src/modules/reports/services/report-service.ts";

test("esta semana vai de domingo a sábado, este mês e mês passado inteiros", () => {
  assert.deepEqual(reportPeriod("week", "2026-12-13"), { from: "2026-12-13", to: "2026-12-19" });
  assert.deepEqual(reportPeriod("week", "2027-01-01"), { from: "2026-12-27", to: "2027-01-02" });
  assert.deepEqual(reportPeriod("month", "2028-02-15"), { from: "2028-02-01", to: "2028-02-29" });
  assert.deepEqual(reportPeriod("last_month", "2027-01-31"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(reportPeriod("last_month", "2026-03-31"), { from: "2026-02-01", to: "2026-02-28" });
});

const query = { companyId: "c", from: "2026-11-01", to: "2026-11-30", ownerId: "", sourceId: null };
type Db = NonNullable<Parameters<typeof fetchReport>[1]>;
const fake = (result: unknown, seen: unknown[] = []) =>
  ({ rpc: async (name: string, args: unknown) => (seen.push([name, args]), result) }) as unknown as Db;

test("filtro vazio vai como nulo, numa chamada só", async () => {
  const seen: unknown[] = [];
  await fetchReport(query, fake({ data: {}, error: null }, seen));
  assert.deepEqual(seen, [["report_overview", {
    p_company_id: "c", p_from: "2026-11-01", p_to: "2026-11-30", p_owner_id: null, p_source_id: null, p_stage_id: null, p_pipeline_id: null,
  }]]);
});

test("erros saem em português, sem texto técnico", async () => {
  const messageOf = async (error: unknown) =>
    fetchReport(query, fake({ data: null, error })).then(() => "", (e) => (assert.ok(e instanceof ReportError), e.message));
  assert.match(await messageOf({ message: "TypeError: Failed to fetch" }), /Sem conexão/);
  assert.equal(await messageOf({ message: "O fim do período é anterior ao início.", code: "22023", hint: "report_input" }),
    "O fim do período é anterior ao início.");
  assert.match(await messageOf({ message: "permission denied", code: "42501" }), /não tem permissão/);
  assert.match(await messageOf({ message: "JWT expired", code: "PGRST303" }), /sessão expirou/);
  assert.match(await messageOf({ message: "syntax error at or near", code: "42601" }), /Não foi possível carregar/);
});
