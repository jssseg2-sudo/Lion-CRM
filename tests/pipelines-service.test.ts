/** Fase 08a: os serviços de vários funis pedem ao banco o que a tela espera (banco de mentira). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_PIPELINES } from "../src/core/shared/pipelines.ts";
import { rulesFromSettings } from "../src/modules/sales-pipeline/domain/pipeline.ts";
import { fetchOpportunities, fetchStages, PipelineError } from "../src/modules/sales-pipeline/services/pipeline-service.ts";
import {
  createPipeline, fetchCardLinks, sendToPipeline, setStageColor,
} from "../src/modules/sales-pipeline/services/pipelines-service.ts";

type Call = [string, ...unknown[]];
type Answer = { data?: unknown; error?: { message: string; code?: string; hint?: string } | null };
type Db = NonNullable<Parameters<typeof fetchCardLinks>[1]>;

/** Cada consulta grava os métodos chamados e recebe a resposta que o teste decidir. */
function fakeDb(answer: (calls: Call[]) => Answer = () => ({})) {
  const queries: Call[][] = [];
  const builder = (first: Call) => {
    const calls: Call[] = [first];
    queries.push(calls);
    const proxy: unknown = new Proxy({}, {
      get: (_t, name: string) => name === "then"
        ? (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve({ data: null, error: null, ...answer(calls) }).then(ok, ko)
        : (...args: unknown[]) => { calls.push([name, ...args]); return proxy; },
    });
    return proxy;
  };
  const db = { from: (t: string) => builder(["from", t]), rpc: (fn: string, args: unknown) => builder(["rpc", fn, args]) };
  return { db: db as unknown as Db, queries };
}
const has = (calls: Call[], ...expected: Call) => calls.some((c) => JSON.stringify(c) === JSON.stringify(expected));
const sales = (q: Call[]) => (q[0][1] === "pipelines" ? { data: { id: "vendas" } } : { data: [] });

test("sem funil informado, colunas e cards são os de Vendas", async () => {
  for (const [table, load] of [
    ["pipeline_stages", (db: Db) => fetchStages("c", undefined, {}, db)],
    ["opportunities", (db: Db) => fetchOpportunities("c", undefined, db)],
  ] as const) {
    const { db, queries } = fakeDb(sales);
    await load(db);
    assert.ok(has(queries[0], "eq", "is_sales", true));
    assert.equal(queries[1][0][1], table);
    assert.ok(has(queries[1], "eq", "pipeline_id", "vendas"));
  }
});

test("funil escolhido ou todos: uma consulta só", async () => {
  const one = fakeDb(sales);
  await fetchOpportunities("c", "sdr", one.db);
  assert.equal(one.queries.length, 1);
  assert.ok(has(one.queries[0], "eq", "pipeline_id", "sdr"));

  const all = fakeDb(sales);
  await fetchStages("c", ALL_PIPELINES, { includeInactive: true }, all.db);
  assert.equal(all.queries.length, 1);
  assert.ok(!all.queries[0].some((c) => c[1] === "pipeline_id" || c[1] === "is_active"));
});

test("empresa ainda sem funis: lista vazia", async () => {
  const { db, queries } = fakeDb(() => ({ data: null }));
  assert.deepEqual(await fetchStages("c", undefined, {}, db), []);
  assert.deepEqual(await fetchOpportunities("c", undefined, db), []);
  assert.equal(queries.length, 2);
});

test("funções do banco: nomes dos argumentos e nome sem espaços nas pontas", async () => {
  const { db, queries } = fakeDb();
  await createPipeline("c", "  Pós-venda ", db);
  await setStageColor("e1", null, db);
  await sendToPipeline("o1", "sdr", null, db);
  assert.deepEqual(queries.map((q) => q[0]), [
    ["rpc", "create_pipeline", { p_company_id: "c", p_name: "Pós-venda" }],
    ["rpc", "set_stage_color", { p_stage_id: "e1", p_color: null }],
    ["rpc", "enviar_para_outro_funil", { p_opportunity_id: "o1", p_pipeline_id: "sdr", p_owner_id: null }],
  ]);
});

test("nome repetido mostra a frase do banco; falta de permissão, a frase padrão", async () => {
  const messageOf = async (error: Answer["error"]) =>
    createPipeline("c", "Vendas", fakeDb(() => ({ error })).db)
      .then(() => "", (e) => (assert.ok(e instanceof PipelineError), e.message));
  assert.equal(await messageOf({ message: "Já existe um funil com esse nome", code: "23505", hint: "duplicate_name" }),
    "Já existe um funil com esse nome");
  assert.match(await messageOf({ message: "permission denied", code: "42501" }), /não tem permissão/);
});

test("ligações do card: origem escondida pelo RLS vem nula, e os enviados em ordem", async () => {
  const card = { id: "o2", company_id: "c", origin_opportunity_id: "o1" };
  const { db, queries } = fakeDb((q) => (q.some((c) => c[0] === "maybeSingle") ? { data: null } : { data: [{ id: "o3" }] }));
  const links = await fetchCardLinks(card, db);
  assert.equal(links.origin, null);
  assert.deepEqual(links.sent.map((l) => l.id), ["o3"]);
  assert.ok(has(queries[0], "eq", "id", "o1"));
  assert.ok(has(queries[1], "eq", "origin_opportunity_id", "o2"));

  const direct = fakeDb(() => ({ data: [] }));
  await fetchCardLinks({ ...card, origin_opportunity_id: null }, direct.db);
  assert.equal(direct.queries.length, 1, "sem origem, só procura os enviados");
});

test("dias para parada do funil valem mais que os da empresa", () => {
  const company = { company_id: "c", stalled_days: 10, proposal_stage_keys: [], updated_at: "" };
  assert.equal(rulesFromSettings(company, { stalled_days: 3 }).stalledDays, 3);
  assert.equal(rulesFromSettings(company, { stalled_days: null }).stalledDays, 10);
  assert.equal(rulesFromSettings(null, { stalled_days: 3 }).stalledDays, 3);
  assert.equal(rulesFromSettings(null, null).stalledDays, 7);
});
