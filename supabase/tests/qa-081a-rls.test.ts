/** QA e Segurança: sondas de RLS da Fase 08.1a. */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { applyCrmMigrations, asUser, createBaseDb, errorOf } from "./helpers/db.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";

const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin da A
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente da A
  sara: "00000000-0000-4000-8000-00000005a1a0",  // supervisora da A
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor da A
  beto: "00000000-0000-4000-8000-0000000be700",  // vendedor da A
  bia: "00000000-0000-4000-8000-0000000b1a00",   // vendedora da A
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
} as const;
type User = keyof typeof U;

type Deal = { id: string; client_id: string; pipeline_id: string; stage_id: string; owner_id: string | null };
type Passage = {
  id: string; pipeline_id: string; stage_id: string; responsible_id: string | null;
  won_at: string | null; lost_at: string | null; lost_reason: string | null; removed_at: string | null;
};

let db: PGlite;
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await one<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).n);
const run = <T = Record<string, unknown>>(user: User, sql: string, params: unknown[] = []) =>
  as(user, () => one<T>(sql, params));
/** Mensagem e hint do erro ("" quando passou). */
async function failure(user: User, sql: string, params: unknown[] = []) {
  try {
    await run(user, sql, params);
    return { message: "", hint: "" };
  } catch (error) {
    const e = error as { message: string; hint?: string };
    return { message: e.message, hint: e.hint ?? "" };
  }
}

const funnel = async (name: string, company = A) =>
  (await one<{ id: string }>("select id from crm.pipelines where company_id = $1 and name = $2", [company, name])).id;
const stage = async (funnelName: string, name: string) =>
  (await one<{ id: string }>(
    "select s.id from crm.pipeline_stages s join crm.pipelines p on p.id = s.pipeline_id where p.company_id = $1 and p.name = $2 and s.name = $3",
    [A, funnelName, name])).id;
const role = async (name: string) =>
  (await one<{ id: string }>("select id from crm.card_role_types where company_id = $1 and name = $2", [A, name])).id;

let n = 0;
const newDeal = (user: User, extra: Record<string, unknown> = {}) =>
  run<Deal>(user, "select * from crm.create_opportunity($1, null, $2, $3)",
    [A, JSON.stringify({ name: `Cliente ${++n}`, client_type: "pf" }), JSON.stringify({ title: `Obra ${n}`, ...extra })]);
const passage = async (dealId: string, funnelName: string) => one<Passage>(
  "select t.* from crm.card_passages t join crm.pipelines p on p.id = t.pipeline_id where t.opportunity_id = $1 and p.name = $2 and t.removed_at is null",
  [dealId, funnelName]);
const funnelsOf = async (dealId: string) => (await rows<{ name: string }>(
  "select p.name from crm.card_passages t join crm.pipelines p on p.id = t.pipeline_id where t.opportunity_id = $1 and t.removed_at is null order by p.position",
  [dealId])).map((r) => r.name);
/** Move o card de um funil, da etapa atual para a coluna pedida. */
const move = async (user: User, dealId: string, funnelName: string, to: string, lostReason: string | null = null) =>
  run(user, "select * from crm.move_opportunity($1, $2, $3, $4)",
    [dealId, await stage(funnelName, to), (await passage(dealId, funnelName)).stage_id, lostReason]);
const sees = (user: User, dealId: string) =>
  as(user, () => count("select 1 from crm.opportunities where id = $1", [dealId]));

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [company, user, userRole] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"],
    [A, "bruno", "seller"], [A, "beto", "seller"], [A, "bia", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], userRole]);
  }
  await run("alice", "select crm.setup_company_defaults($1)", [A]);
  await run("carla", "select crm.setup_company_defaults($1)", [B]);
});


// --- QA e Segurança: sondas de RLS da 08.1a ---------------------------------------
/** Linhas do card que a pessoa enxerga, em todas as portas de leitura. */
const reads = (user: User, d: Deal) => as(user, async () => [
  await count("select 1 from crm.opportunities where id = $1", [d.id]),
  await count("select 1 from crm.card_board where id = $1", [d.id]),
  await count("select 1 from crm.card_passages where opportunity_id = $1", [d.id]),
  await count("select 1 from crm.card_roles where opportunity_id = $1", [d.id]),
  await count("select 1 from crm.clients where id = $1", [d.client_id]),
  await count("select 1 from crm.notes where opportunity_id = $1", [d.id]),
  await count("select 1 from crm.activities where opportunity_id = $1", [d.id]),
  await count("select 1 from crm.card_timeline($1)", [d.id]),
  await count("select 1 from crm.audit_log where entity_id = $1", [d.id]),
]);
const NOTHING = [0, 0, 0, 0, 0, 0, 0, 0, 0];
/** "recusado" se deu erro ou não mexeu em nenhuma linha. */
async function write(user: User, sql: string, params: unknown[] = []) {
  try {
    const affected = await as(user, async () => (await db.query(sql, params)).affectedRows);
    return affected === 0 ? "recusado" : "GRAVOU";
  } catch { return "recusado"; }
}
/** Retrato do card como o banco guarda (sem RLS), para provar que nada mudou. */
const snapshot = async (d: Deal) => JSON.stringify([
  await rows("select title, owner_id, pipeline_id, stage_id, archived_at from crm.opportunities where id = $1", [d.id]),
  await rows("select pipeline_id, stage_id, responsible_id, removed_at, won_at from crm.card_passages where opportunity_id = $1 order by pipeline_id", [d.id]),
  await rows("select role_id, user_id from crm.card_roles where opportunity_id = $1 order by role_id", [d.id]),
  await rows("select id, title, owner_id, completed_at from crm.activities where opportunity_id = $1 order by id", [d.id]),
  await rows("select id, body from crm.notes where opportunity_id = $1 order by id", [d.id]),
]);
async function seeded() {
  const d = await newDeal("bruno");
  await run("bruno", "insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1,$2,$3,'sigiloso') returning id", [A, d.id, d.client_id]);
  await run("bruno", "insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at) values ($1,$2,$3,'technical_visit','Visita', now()) returning id", [A, d.id, d.client_id]);
  return d;
}
/** Todas as gravações que quem não é da gestão nem responsável pode tentar. */
async function attacks(user: User, d: Deal) {
  const vendas = await passage(d.id, "Vendas");
  const vendedor = await role("Vendedor");
  const next = (await one<{ id: string }>("select id from crm.pipeline_stages where pipeline_id=$1 and stage_type='lost' limit 1", [vendas.pipeline_id])).id;
  const projetos = await funnel("Projetos");
  const list: [string, string, unknown[]][] = [
    ["editar negócio", "update crm.opportunities set title='x' where id=$1", [d.id]],
    ["virar dono", "update crm.opportunities set owner_id=$2 where id=$1", [d.id, U[user]]],
    ["editar cliente", "update crm.clients set name='x' where id=$1", [d.client_id]],
    ["editar passagem", "update crm.card_passages set responsible_id=$2 where opportunity_id=$1", [d.id, U[user]]],
    ["dar papel a si", "insert into crm.card_roles (company_id, opportunity_id, role_id, user_id) values ($1,$2,$3,$4)", [A, d.id, vendedor, U[user]]],
    ["editar tarefa alheia", "update crm.activities set title='x' where opportunity_id=$1 and owner_id <> $2", [d.id, U[user]]],
    ["apagar nota", "delete from crm.notes where opportunity_id=$1", [d.id]],
    ["set_card_role", "select crm.set_card_role($1,$2,$3)", [d.id, vendedor, U[user]]],
    ["set_passage_responsible", "select crm.set_passage_responsible($1,$2)", [vendas.id, U[user]]],
    ["remove_passage", "select crm.remove_passage($1)", [vendas.id]],
    ["mover Vendas", "select crm.move_opportunity($1,$2,$3,'sem motivo')", [d.id, next, vendas.stage_id]],
    ["PATCH etapa", "update crm.opportunities set stage_id=$2, lost_reason='abc' where id=$1", [d.id, next]],
    ["enviar a funil", "select crm.enviar_para_outro_funil($1,$2,null)", [d.id, projetos]],
  ];
  const passed: string[] = [];
  for (const [name, sql, params] of list) if (await write(user, sql, params) !== "recusado") passed.push(name);
  return passed;
}

describe("QA 08.1a: RLS", () => {
  test("vendedor de fora e admin de outra empresa: não lêem nem gravam nada", async () => {
    const d = await seeded();
    const before_ = await snapshot(d);
    for (const user of ["beto", "carla"] as const) {
      assert.deepEqual(await reads(user, d), NOTHING, user);
      assert.deepEqual(await attacks(user, d), [], user);
      assert.equal(await write(user, "insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at) values ($1,$2,$3,'call','x', now())", [A, d.id, d.client_id]), "recusado", user);
      assert.equal(await write(user, "insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1,$2,$3,'x')", [A, d.id, d.client_id]), "recusado", user);
    }
    assert.equal(await snapshot(d), before_);
  });

  test("participante (Técnico) lê o card inteiro e não mexe no que é dos outros; sai do papel e perde tudo", async () => {
    const d = await seeded();
    const tecnico = await role("Técnico");
    await run("marta", "select crm.set_card_role($1,$2,$3)", [d.id, tecnico, U.beto]);
    assert.ok((await reads("beto", d)).every((n) => n > 0));
    const before_ = await snapshot(d);
    assert.deepEqual(await attacks("beto", d), []);
    assert.equal(await snapshot(d), before_);
    await run("marta", "select crm.set_card_role($1,$2,null)", [d.id, tecnico]);
    assert.deepEqual(await reads("beto", d), NOTHING);
  });

  test("responsável de um funil move só o dele; dono não troca o funil por fora; papel vago não se move", async () => {
    const d = await seeded();
    await run("sara", "select crm.set_card_role($1,$2,$3)", [d.id, await role("Projetista"), U.beto]);
    await run("bruno", "select crm.enviar_para_outro_funil($1,$2,null)", [d.id, await funnel("Projetos")]);
    assert.equal((await passage(d.id, "Projetos")).responsible_id, U.beto);
    const before_ = await snapshot(d);
    // mover Vendas, editar o negócio etc. continuam recusados para o projetista
    assert.deepEqual((await attacks("beto", d)).filter((a) => a !== "enviar a funil"), []);
    assert.equal(await snapshot(d), before_);
    const projetos = await funnel("Projetos");
    const col = (await one<{ id: string }>("select id from crm.pipeline_stages where pipeline_id=$1 and stage_type='open' order by position limit 1", [projetos])).id;
    assert.equal(await write("bruno", "update crm.opportunities set pipeline_id=$2, stage_id=$3 where id=$1", [d.id, projetos, col]), "recusado", "PATCH de funil");
    assert.equal(await write("bruno", "update crm.opportunities set pipeline_id=$2 where id=$1", [d.id, projetos]), "recusado", "PATCH só de pipeline_id");
    assert.equal(await write("bruno", "update crm.opportunities set merged_into_id=$2 where id=$1", [d.id, d.id]), "recusado", "PATCH de merged_into_id");
    assert.equal(await snapshot(d), before_);
  });
});
