/**
 * Fase 08a: antes e depois da migration 019, num banco que já tem dados.
 * O funil de hoje vira "Vendas" e, com o filtro em Vendas, nenhum número muda.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createBaseDb, crmMigrationFiles } from "./helpers/db.ts";

const MIGRATION = "20261214200000_crm_pipelines.sql";
const A = "aaaaaaaa-0000-4000-8000-000000000001";
const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor
  beto: "00000000-0000-4000-8000-0000000be700",  // vendedor
} as const;
type User = keyof typeof U;

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);

type Snapshot = Awaited<ReturnType<typeof snapshot>>;
let antes: Snapshot;
let depois: Snapshot;

/** Tudo o que as telas mostram hoje, mais o que a migration não pode tocar. */
async function snapshot() {
  const source = (await one<{ id: string }>("select id from crm.lead_sources where company_id = $1 and name = 'Indicação'", [A])).id;
  const stage = (await one<{ id: string }>(
    "select id from crm.pipeline_stages where company_id = $1 and stage_key = 'won' and position = 8", [A])).id;
  const filters: [string, (string | null)[]][] = [
    ["tudo", [null, null, null]], ["responsável", [U.bruno, null, null]],
    ["origem", [null, source, null]], ["etapa", [null, null, stage]],
  ];
  const overviews: Record<string, unknown> = {};
  const lists: Record<string, string[]> = {};
  for (const user of ["alice", "marta", "bruno", "beto"] as const) {
    for (const [label, [owner, src, stg]] of filters) {
      overviews[`${user}/${label}`] = await as(user, async () => (await one<{ r: unknown }>(
        "select crm.report_overview($1, '2026-11-01', '2026-11-30', $2, $3, $4) as r", [A, owner, src, stg])).r);
    }
    lists[user] = await as(user, async () => (await rows<{ title: string }>(
      "select title from crm.countable_activities($1) order by title", [A])).map((a) => a.title));
  }
  return {
    overviews,
    lists,
    stages: await rows("select id, name, position, stage_type, stage_key, color, is_active, updated_at from crm.pipeline_stages order by id"),
    deals: await rows(`select id, stage_id, owner_id, title, estimated_value, last_movement_at, won_at, lost_at, lost_reason,
                              updated_at, archived_at from crm.opportunities order by id`),
    history: await rows("select id from crm.audit_log where entity_type in ('client', 'opportunity', 'activity', 'note') order by id"),
  };
}

before(async () => {
  db = await createBaseDb();
  const files = crmMigrationFiles();
  const index = files.findIndex((f) => basename(f) === MIGRATION);
  for (const file of files.slice(0, index)) await db.exec(readFileSync(file, "utf8"));

  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [user, role] of [["alice", "admin"], ["marta", "manager"], ["bruno", "seller"], ["beto", "seller"]] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [A, U[user], role]);
  }
  await db.query("select crm.setup_company_defaults($1)", [A]);
  const source = (await one<{ id: string }>("select id from crm.lead_sources where company_id = $1 and name = 'Indicação'", [A])).id;

  // Datas do passado: com os gatilhos desligados, como no teste de relatórios.
  const triggers = (action: string) => db.exec(["clients", "opportunities", "activities"]
    .map((t) => `alter table crm.${t} ${action} trigger user;`).join("\n"));
  await triggers("disable");
  let n = 0;
  async function deal(owner: string | null, key: string, extra: {
    value?: number; won?: string; lost?: string; idle?: string; archived?: boolean; source?: string;
  } = {}) {
    const client = (await one<{ id: string }>(
      "insert into crm.clients (company_id, name, client_type, created_by) values ($1, 'Cliente', 'pf', $2) returning id", [A, owner])).id;
    const id = (await one<{ id: string }>(
      `insert into crm.opportunities (company_id, client_id, stage_id, owner_id, title, estimated_value, lead_source_id,
         created_at, won_at, lost_at, lost_reason, last_movement_at, archived_at)
       values ($1, $2, (select id from crm.pipeline_stages where company_id = $1 and stage_key = $3), $4, 'Obra', $5, $6,
         '2026-11-05T12:00:00-03:00', $7, $8, $9, now() - $10::interval, $11) returning id`,
      [A, client, key, owner, extra.value ?? 100, extra.source ?? null, extra.won ?? null, extra.lost ?? null,
        extra.lost ? "Preço" : null, extra.idle ?? "1 hour", extra.archived ? "2026-12-01T12:00:00Z" : null])).id;
    // Cada negócio com uma tarefa do responsável, e uma só do cliente.
    for (const opportunity of [id, null]) {
      await db.query(
        `insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at, owner_id, created_by)
         values ($1, $2, $3, 'call', $4, '2026-02-01T09:00:00-03:00', $5, $5)`,
        [A, opportunity, client, `tarefa ${String(++n).padStart(2, "0")}`, owner]);
    }
  }
  await deal(U.bruno, "first_contact", { idle: "10 days", source });
  await deal(U.bruno, "proposal_sent", { value: 2000.5 });
  await deal(U.bruno, "won", { value: 5000, won: "2026-11-30T23:59:59-03:00", source });
  await deal(U.bruno, "lost", { lost: "2026-11-15T12:00:00-03:00" });
  await deal(U.bruno, "won", { value: 99999, won: "2026-11-05T12:00:00-03:00", archived: true });
  await deal(U.beto, "proposal_drafting", { idle: "9 days" });
  await deal(U.beto, "won", { value: 10000, won: "2026-11-10T00:00:00-03:00" });
  await deal(null, "lead_received", { value: 50 });
  await triggers("enable");

  antes = await snapshot();
  await db.exec(readFileSync(files[index], "utf8"));
  for (const file of files.slice(index + 1)) await db.exec(readFileSync(file, "utf8"));
  depois = await snapshot();
});

describe("migration 019 sobre um banco com dados", () => {
  test("os relatórios, com o filtro em Vendas, dão os mesmos números", async () => {
    // Confere que o "antes" tem o que comparar.
    assert.equal((antes.overviews["alice/tudo"] as { in_period: { won_count: number } }).in_period.won_count, 2);
    assert.deepEqual(depois.overviews, antes.overviews);
  });

  test("as listas de atividades (Calendário e CSV) continuam iguais, sem filtro e em Vendas", async () => {
    assert.ok(antes.lists.alice.length >= 10);
    assert.deepEqual(depois.lists, antes.lists);
    for (const user of ["alice", "marta", "bruno", "beto"] as const) {
      const vendas = await as(user, async () => (await rows<{ title: string }>(
        `select title from crm.countable_activities($1, p_pipeline_id =>
           (select id from crm.pipelines where company_id = $1 and is_sales)) order by title`, [A])).map((a) => a.title));
      assert.deepEqual(vendas, antes.lists[user], user);
    }
  });

  test("etapas, negócios, datas e histórico não mudam", () => {
    assert.deepEqual(depois.deals, antes.deals);
    assert.deepEqual(depois.history, antes.history);
    const ids = new Set((antes.stages as { id: string }[]).map((s) => s.id));
    assert.deepEqual((depois.stages as { id: string }[]).filter((s) => ids.has(s.id)), antes.stages);
  });

  test("tudo o que existia está em Vendas e os funis novos nascem vazios", async () => {
    const list = await rows<{ name: string; stages: number; deals: number }>(
      `select p.name,
              (select count(*)::int from crm.pipeline_stages s where s.pipeline_id = p.id) as stages,
              (select count(*)::int from crm.opportunities o where o.pipeline_id = p.id) as deals
         from crm.pipelines p where p.company_id = $1 order by p.position`, [A]);
    assert.deepEqual(list, [
      { name: "Vendas", stages: 9, deals: 8 }, { name: "SDR", stages: 4, deals: 0 }, { name: "Projetos", stages: 4, deals: 0 },
      { name: "Compras", stages: 4, deals: 0 }, { name: "Instalação", stages: 4, deals: 0 }, { name: "Financeiro", stages: 4, deals: 0 }, { name: "Pós-venda", stages: 4, deals: 0 },
    ]);
  });
});
