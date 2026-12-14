/**
 * Fase 08.1a: antes e depois da migration 021, num banco que já tem cópias
 * ("Enviar para outro funil" antigo). As cópias viram passagens do negócio de
 * origem, nada se perde e os números de Vendas não mudam.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createBaseDb, crmMigrationFiles } from "./helpers/db.ts";

const MIGRATION = "20261215090000_crm_card_unico.sql";
const A = "aaaaaaaa-0000-4000-8000-000000000001";
const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor
  beto: "00000000-0000-4000-8000-0000000be700",  // vendedor
} as const;
type User = keyof typeof U;
type Deal = { id: string; client_id: string; pipeline_id: string; stage_id: string };

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const run = <T = Record<string, unknown>>(user: User, sql: string, params: unknown[] = []) => as(user, () => one<T>(sql, params));

const funnel = async (name: string) =>
  (await one<{ id: string }>("select id from crm.pipelines where company_id = $1 and name = $2", [A, name])).id;
const stage = async (funnelName: string, name: string) =>
  (await one<{ id: string }>(
    "select s.id from crm.pipeline_stages s join crm.pipelines p on p.id = s.pipeline_id where p.company_id = $1 and p.name = $2 and s.name = $3",
    [A, funnelName, name])).id;

/** Números e listas que as telas mostram, por pessoa e por filtro, mais as contagens. */
async function snapshot() {
  const source = (await one<{ id: string }>("select id from crm.lead_sources where company_id = $1 and name = 'Indicação'", [A])).id;
  const filters: [string, (string | null)[]][] = [
    ["tudo", [null, null, null]], ["de bruno", [U.bruno, null, null]], ["de beto", [U.beto, null, null]],
    ["origem", [null, source, null]], ["etapa", [null, null, await stage("Vendas", "Venda ganha")]],
  ];
  const overviews: Record<string, unknown> = {};
  const lists: Record<string, string[]> = {};
  for (const user of ["alice", "marta", "bruno", "beto"] as const) {
    for (const [label, [owner, src, stg]] of filters) {
      overviews[`${user}/${label}`] = (await run<{ r: unknown }>(user,
        "select crm.report_overview($1, '2000-01-01', '2100-12-31', $2, $3, $4) as r", [A, owner, src, stg])).r;
    }
    lists[user] = await as(user, async () => (await rows<{ title: string }>(
      "select title from crm.countable_activities($1, p_pipeline_id => crm.sales_pipeline_id($1)) order by title", [A])).map((a) => a.title));
  }
  return {
    overviews,
    lists,
    totals: await one<{ deals: number; activities: number; notes: number }>(
      `select (select count(*)::int from crm.opportunities) as deals,
              (select count(*)::int from crm.activities) as activities,
              (select count(*)::int from crm.notes) as notes`),
  };
}

let antes: Awaited<ReturnType<typeof snapshot>>;
let depois: Awaited<ReturnType<typeof snapshot>>;
const card: Record<string, Deal> = {};
const copy: Record<string, Deal> = {};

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
  await run("alice", "select crm.setup_company_defaults($1)", [A]);
  const source = (await one<{ id: string }>("select id from crm.lead_sources where company_id = $1 and name = 'Indicação'", [A])).id;

  let n = 0;
  const deal = async (funnelName: string) => {
    n++;
    const d = await run<Deal>("bruno", "select * from crm.create_opportunity($1, null, $2, $3)",
      [A, JSON.stringify({ name: `Cliente ${n}`, client_type: "pf" }),
        JSON.stringify({ title: `Obra ${n}`, estimated_value: String(n * 1000), lead_source_id: source,
          pipeline_id: await funnel(funnelName) })]);
    await note("bruno", d, `obs ${n}`);
    return d;
  };
  const task = (user: User, d: Deal, title: string) => run(user,
    "insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at) values ($1, $2, $3, 'call', $4, '2026-02-01T09:00:00-03:00') returning id",
    [A, d.id, d.client_id, title]);
  const note = (user: User, d: Deal, body: string) => run(user,
    "insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1, $2, $3, $4) returning id",
    [A, d.id, d.client_id, body]);
  const send = async (d: Deal, funnelName: string, owner: User = "bruno") => run<Deal>("marta",
    "select * from crm.enviar_para_outro_funil($1, $2, $3)", [d.id, await funnel(funnelName), U[owner]]);
  const move = async (d: Deal, funnelName: string, to: string) => run("marta", "select crm.move_opportunity($1, $2, $3)",
    [d.id, await stage(funnelName, to), (await one<Deal>("select * from crm.opportunities where id = $1", [d.id])).stage_id]);

  // 1: SDR → Vendas, com outro vendedor na cópia, que ganha a venda.
  card.sdr = await deal("SDR");
  await task("bruno", card.sdr, "1 no SDR");
  copy.vendas = await send(card.sdr, "Vendas", "beto");
  await task("beto", copy.vendas, "1 em Vendas");
  await note("beto", copy.vendas, "fechou");
  await move(copy.vendas, "Vendas", "Venda ganha");
  // 2: venda enviada para Projetos, com tarefa na cópia.
  card.projeto = await deal("Vendas");
  await move(card.projeto, "Vendas", "Venda ganha");
  copy.projeto = await send(card.projeto, "Projetos");
  await task("bruno", copy.projeto, "2 em Projetos");
  await note("bruno", copy.projeto, "medir telhado");
  // 3: cópia arquivada.
  card.arquivada = await deal("Vendas");
  copy.arquivada = await send(card.arquivada, "Instalação");
  await db.query("update crm.opportunities set archived_at = now() where id = $1", [copy.arquivada.id]);
  // 4: corrente SDR → Projetos → Compras.
  card.corrente = await deal("SDR");
  copy.meio = await send(card.corrente, "Projetos");
  copy.ponta = await send(copy.meio, "Compras");
  // 5: origem arquivada com cópia ativa fica separada.
  card.solto = await deal("Vendas");
  copy.solta = await send(card.solto, "Compras");
  await db.query("update crm.opportunities set archived_at = now() where id = $1", [card.solto.id]);

  antes = await snapshot();
  for (const file of files.slice(index)) await db.exec(readFileSync(file, "utf8"));
  depois = await snapshot();
});

describe("migration 021 sobre um banco com cópias", () => {
  test("os relatórios e as atividades de Vendas dão os mesmos números", () => {
    assert.equal((antes.overviews["alice/tudo"] as { in_period: { won_count: number } }).in_period.won_count, 2);
    assert.deepEqual(depois.overviews, antes.overviews);
    assert.deepEqual(depois.lists, antes.lists);
  });

  test("nada se perde: mesmas linhas, agora no card de origem", async () => {
    assert.deepEqual(depois.totals, antes.totals);
    const passages = async (dealId: string) => (await rows<{ name: string; removed: boolean }>(
      `select p.name, t.removed_at is not null as removed from crm.card_passages t
         join crm.pipelines p on p.id = t.pipeline_id where t.opportunity_id = $1 order by p.position`, [dealId]))
      .map((r) => (r.removed ? `${r.name} (retirada)` : r.name));
    assert.deepEqual(await passages(card.sdr.id), ["Vendas", "SDR"]);
    assert.deepEqual(await passages(card.projeto.id), ["Vendas", "Projetos"]);
    assert.deepEqual(await passages(card.arquivada.id), ["Vendas", "Instalação (retirada)"]);
    assert.deepEqual(await passages(card.corrente.id), ["SDR", "Projetos", "Compras"]);
    assert.deepEqual(await passages(card.solto.id), ["Vendas"]);

    const merged = await rows<{ id: string; merged_into_id: string }>(
      "select id, merged_into_id from crm.opportunities where merged_into_id is not null");
    assert.deepEqual(new Map(merged.map((m) => [m.id, m.merged_into_id])), new Map([
      [copy.vendas.id, card.sdr.id], [copy.projeto.id, card.projeto.id], [copy.arquivada.id, card.arquivada.id],
      [copy.meio.id, card.corrente.id], [copy.ponta.id, card.corrente.id],
    ]));
    assert.equal((await one<{ n: number }>(
      `select (select count(*) from crm.activities a join crm.opportunities o on o.id = a.opportunity_id where o.merged_into_id is not null)
            + (select count(*) from crm.notes x join crm.opportunities o on o.id = x.opportunity_id where o.merged_into_id is not null) as n`)).n, 0);
    assert.equal((await one<{ n: number }>("select count(*)::int as n from crm.audit_log where action = 'card_merged'")).n, 5);
    const sold = await one<{ estimated_value: string; owner_id: string }>(
      "select estimated_value, owner_id from crm.opportunities where id = $1", [card.sdr.id]);
    assert.deepEqual([Number(sold.estimated_value), sold.owner_id], [1000, U.beto]);
  });

  test("quem era do SDR vê o card inteiro; a linha do tempo traz o histórico da cópia", async () => {
    const items = await as("bruno", () => rows<{ type: string; title: string | null; body: string | null }>(
      "select type, title, body from crm.card_timeline($1)", [card.sdr.id]));
    assert.ok(items.some((i) => i.title === "1 em Vendas"));
    assert.ok(items.some((i) => i.body === "fechou"));
    assert.ok(items.some((i) => i.title === "1 no SDR"));
  });

  test("card unido não volta", async () => {
    await assert.rejects(run("alice", "update crm.opportunities set archived_at = null where id = $1 returning id", [copy.vendas.id]),
      /unido a outro/);
  });
});
