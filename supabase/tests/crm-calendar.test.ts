/**
 * Fase 06a (Calendário): o banco já garante quem vê e altera cada atividade.
 * Aqui se prova isso para a consulta por período e para as ações do calendário.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { periodBounds } from "../../src/modules/calendar/domain/calendar.ts";
import { applyCrmMigrations, asUser, createBaseDb, crmMigrationFiles, errorOf } from "./helpers/db.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin da A
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente da A
  sara: "00000000-0000-4000-8000-00000005a1a0",  // supervisora da A
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor da A
  beto: "00000000-0000-4000-8000-0000000be700",  // vendedor da A
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
} as const;
type User = keyof typeof U;

let db: PGlite;
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const affected = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).affectedRows;

/** O mesmo recorte do serviço: empresa, due_at >= início, < fim e, se pedido, o responsável. */
async function period(user: User, from: string, to: string, ownerId: string | null = null) {
  const { start, end } = periodBounds(from, to);
  return as(user, async () => (await rows<{ title: string }>(
    `select title from crm.activities
      where company_id = $1 and due_at >= $2 and due_at < $3 and ($4::uuid is null or owner_id = $4)
      order by due_at, id`, [A, start, end, ownerId])).map((r) => r.title));
}

const deals: Record<string, { id: string; client_id: string }> = {};
const tasks: Record<string, string> = {};

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [company, user, role] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"],
    [A, "bruno", "seller"], [A, "beto", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], role]);
  }
  await db.query("select crm.setup_company_defaults($1)", [A]);

  for (const seller of ["bruno", "beto"] as const) {
    deals[seller] = await as(seller, () => one<{ id: string; client_id: string }>(
      "select id, client_id from crm.create_opportunity($1, null, $2, $3)",
      [A, JSON.stringify({ name: `Cliente de ${seller}`, client_type: "pf" }), JSON.stringify({ title: `Obra de ${seller}` })]));
  }
  // 15/12 às 22h em Fortaleza (16/12 à 01h em UTC), 16/12 à 00h e uma do Beto no dia 15.
  for (const [seller, title, due] of [
    ["bruno", "bruno-22h", "2026-12-15T22:00:00-03:00"],
    ["bruno", "bruno-meia-noite", "2026-12-16T00:00:00-03:00"],
    ["beto", "beto-manha", "2026-12-15T09:00:00-03:00"],
  ] as const) {
    tasks[title] = (await as(seller, () => one<{ id: string }>(
      `insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at)
       values ($1, $2, $3, 'call', $4, $5) returning id`, [A, deals[seller].id, deals[seller].client_id, title, due]))).id;
  }
});

describe("período no fuso de Fortaleza", () => {
  test("22h entra no dia 15; meia-noite já é dia 16", async () => {
    assert.deepEqual(await period("alice", "2026-12-15", "2026-12-15"), ["beto-manha", "bruno-22h"]);
    assert.deepEqual(await period("alice", "2026-12-16", "2026-12-16"), ["bruno-meia-noite"]);
    assert.deepEqual(await period("alice", "2026-12-15", "2026-12-16"), ["beto-manha", "bruno-22h", "bruno-meia-noite"]);
  });
});

describe("quem vê o quê", () => {
  test("vendedor só recebe as próprias, mesmo filtrando pelo colega", async () => {
    assert.deepEqual(await period("bruno", "2026-12-15", "2026-12-16"), ["bruno-22h", "bruno-meia-noite"]);
    assert.deepEqual(await period("beto", "2026-12-15", "2026-12-16"), ["beto-manha"]);
    assert.deepEqual(await period("beto", "2026-12-15", "2026-12-16", U.bruno), []);
  });

  test("supervisor, gerente e admin veem o time e filtram por vendedor", async () => {
    for (const user of ["sara", "marta", "alice"] as const) {
      assert.equal((await period(user, "2026-12-15", "2026-12-16")).length, 3, user);
      assert.deepEqual(await period(user, "2026-12-15", "2026-12-16", U.beto), ["beto-manha"], user);
    }
  });

  test("outra empresa não recebe nada", async () => {
    assert.deepEqual(await period("carla", "2026-12-15", "2026-12-16"), []);
  });
});

describe("ações do calendário", () => {
  const actions = [
    "update crm.activities set completed_at = now() where id = $1",
    "update crm.activities set completed_at = null where id = $1",
    "update crm.activities set due_at = now() where id = $1",
    "update crm.activities set title = 'invadida', activity_type = 'other', description = 'x' where id = $1",
  ];

  test("vendedor não altera a atividade do colega (nem outra empresa)", async () => {
    const snapshot = () => one("select * from crm.activities where id = $1", [tasks["bruno-22h"]]);
    const original = await snapshot();
    for (const user of ["beto", "carla"] as const) {
      for (const sql of actions) assert.equal(await as(user, () => affected(sql, [tasks["bruno-22h"]])), 0, `${user}: ${sql}`);
    }
    assert.deepEqual(await snapshot(), original);
  });

  test("concluir, reabrir e mudar data atualizam a próxima atividade da oportunidade", async () => {
    const next = async () => (await one<{ d: string | null }>(
      "select to_char(next_activity_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as d from crm.opportunities where id = $1",
      [deals.bruno.id])).d;
    const run = (sql: string, id: string) => as("bruno", () => affected(sql, [id]));
    assert.equal(await next(), "2026-12-16 01:00");
    assert.equal(await run(actions[0], tasks["bruno-22h"]), 1);
    assert.equal(await next(), "2026-12-16 03:00");
    assert.equal(await run(actions[1], tasks["bruno-22h"]), 1);
    assert.equal(await next(), "2026-12-16 01:00");
    assert.equal(await run("update crm.activities set due_at = '2026-12-20T10:00:00-03:00' where id = $1", tasks["bruno-22h"]), 1);
    assert.equal(await next(), "2026-12-16 03:00");
  });

  test("gestor altera a atividade do time; vendedor não passa a própria para outro", async () => {
    for (const user of ["sara", "marta", "alice"] as const) {
      assert.equal(await as(user, () => affected("update crm.activities set title = title where id = $1", [tasks["beto-manha"]])), 1, user);
    }
    const error = await as("bruno", () => errorOf(db.query("update crm.activities set owner_id = $2 where id = $1",
      [tasks["bruno-22h"], U.beto])));
    assert.match(error ?? "", /passar uma tarefa/);
  });
});

describe("atividade só com cliente e atrasadas antigas", () => {
  test("o vendedor cria só com o próprio cliente e ela fica com ele; no do colega é recusado", async () => {
    const insert = `insert into crm.activities (company_id, client_id, activity_type, title, due_at)
                    values ($1, $2, 'call', 'so-cliente', '2026-01-05T10:00:00-03:00') returning id, owner_id`;
    const mine = await as("bruno", () => one<{ id: string; owner_id: string }>(insert, [A, deals.bruno.client_id]));
    assert.equal(mine.owner_id, U.bruno);
    tasks["so-cliente"] = mine.id;
    const error = await as("bruno", () => errorOf(db.query(insert, [A, deals.beto.client_id])));
    assert.match(error ?? "", /Cliente não encontrado/);
  });

  test("atrasadas em aberto antes do dia, respeitando quem vê", async () => {
    const overdue = (user: User, before: string) => as(user, async () => (await rows<{ title: string }>(
      `select title from crm.activities where company_id = $1 and completed_at is null and due_at < $2 order by due_at, id`,
      [A, periodBounds(before, before).start])).map((r) => r.title));
    assert.deepEqual(await overdue("bruno", "2026-01-06"), ["so-cliente"]);
    assert.deepEqual(await overdue("bruno", "2026-01-05"), []);
    assert.deepEqual(await overdue("beto", "2026-01-06"), []);
    assert.deepEqual(await overdue("marta", "2026-01-06"), ["so-cliente"]);
  });
});

describe("N1: reabrir tarefa concluída depois que o negócio passou", () => {
  const reopen = "update crm.activities set completed_at = null where id = $1";
  const complete = "update crm.activities set completed_at = now() where id = $1";
  const state = () => one("select completed_at, opportunity_id, owner_id from crm.activities where id = $1", [tasks["bruno-22h"]]);
  const denied = (user: User, sql: string) => as(user, () => errorOf(db.query(sql, [tasks["bruno-22h"]])));
  const give = (to: User) => as("alice", () => affected("update crm.opportunities set owner_id = $2 where id = $1", [deals.bruno.id, U[to]]));

  test("o antigo vendedor não reabre nem tira a tarefa do negócio para reabrir depois", async () => {
    assert.equal(await as("bruno", () => affected(complete, [tasks["bruno-22h"]])), 1);
    assert.equal(await give("beto"), 1);
    const before = await state();
    assert.match((await denied("bruno", reopen)) ?? "", /passou para outra pessoa/);
    assert.match((await denied("bruno", "update crm.activities set opportunity_id = null where id = $1")) ?? "", /passou para outra pessoa/);
    assert.deepEqual(await state(), before);
    assert.equal(await as("beto", () => affected(reopen, [tasks["bruno-22h"]])), 0, "o novo dono não altera tarefa do colega");
  });

  test("supervisor, gerente e admin reabrem", async () => {
    for (const user of ["sara", "marta", "alice"] as const) {
      assert.equal(await as(user, () => affected(reopen, [tasks["bruno-22h"]])), 1, user);
      assert.equal(await as(user, () => affected(complete, [tasks["bruno-22h"]])), 1, user);
    }
  });

  test("com o negócio de volta, o vendedor reabre; tarefa só de cliente também", async () => {
    assert.equal(await give("bruno"), 1);
    assert.equal(await as("bruno", () => affected(reopen, [tasks["bruno-22h"]])), 1);
    assert.equal(await as("bruno", () => affected(complete, [tasks["so-cliente"]])), 1);
    assert.equal(await as("bruno", () => affected(reopen, [tasks["so-cliente"]])), 1);
  });
});

describe("A1: datas fora da faixa (migration 015)", () => {
  const impossible = ["-infinity", "infinity", "4000-01-01 00:00:00+00 BC", "20000-01-01 00:00:00+00",
    "1999-12-31 23:59:59-03", "2101-01-01 00:00:00-03"];
  const rejected = async (sql: string, params: unknown[], constraint: string) =>
    assert.match((await errorOf(db.query(sql, params))) ?? "", new RegExp(constraint), `${constraint} ${params[0]}`);

  test("cada coluna recusa; os extremos e o vazio passam", async () => {
    const task = tasks["beto-manha"];
    const deal = deals.beto;
    for (const value of impossible) {
      await rejected("update crm.activities set due_at = $1 where id = $2", [value, task], "activities_due_at_date_range");
      await rejected("update crm.activities set completed_at = $1 where id = $2", [value, task], "activities_completed_at_date_range");
      await rejected("update crm.opportunities set next_activity_at = $1 where id = $2", [value, deal.id], "opportunities_next_activity_at_date_range");
      await rejected("update crm.opportunities set created_at = $1 where id = $2", [value, deal.id], "opportunities_created_at_date_range");
      await rejected("update crm.clients set created_at = $1 where id = $2", [value, deal.client_id], "clients_created_at_date_range");
      await rejected("update crm.clients set archived_at = $1 where id = $2", [value, deal.client_id], "clients_archived_at_date_range");
      await rejected("insert into crm.notes (created_at, company_id, client_id, body) values ($1, $2, $3, 'x')",
        [value, A, deal.client_id], "notes_created_at_date_range");
    }
    for (const value of ["-infinity", "infinity", "20000-01-01", "1999-12-31", "2101-01-01"]) {
      await rejected("update crm.opportunities set expected_close_date = $1 where id = $2", [value, deal.id],
        "opportunities_expected_close_date_date_range");
    }
    for (const value of ["2000-01-01 00:00:00-03", "2100-12-31 23:59:59-03"]) {
      assert.equal(await affected("update crm.activities set completed_at = $1 where id = $2", [value, task]), 1);
    }
    assert.equal(await affected("update crm.activities set completed_at = null where id = $1", [task]), 1);
  });

  test("o vendedor não grava data impossível pela API; won_at, lost_at e movimento o gatilho ignora", async () => {
    assert.match((await as("beto", () => errorOf(db.query(
      "insert into crm.activities (company_id, client_id, activity_type, title, due_at) values ($1, $2, 'call', 'ruim', '-infinity')",
      [A, deals.beto.client_id])))) ?? "", /activities_due_at_date_range/);
    assert.equal(await as("beto", () => affected(
      "update crm.opportunities set won_at = '-infinity', lost_at = 'infinity', last_movement_at = '-infinity' where id = $1",
      [deals.beto.id])), 1);
    assert.deepEqual(await one("select won_at, lost_at, isfinite(last_movement_at) ok from crm.opportunities where id = $1",
      [deals.beto.id]), { won_at: null, lost_at: null, ok: true });
  });

  test("a migration conserta o que já estava fora antes de criar a restrição", async () => {
    const old = await createBaseDb();
    const files = crmMigrationFiles();
    const cut = files.findIndex((f) => f.includes("crm_date_ranges"));
    for (const file of files.slice(0, cut)) await old.exec(readFileSync(file, "utf8"));
    await old.exec(`
      insert into public.companies (id, name) values ('${A}', 'Empresa A');
      insert into crm.clients (company_id, name, created_at, archived_at)
        values ('${A}', 'Antigo', '-infinity', 'infinity');
      insert into crm.activities (company_id, client_id, activity_type, title, due_at, completed_at)
        select '${A}', id, 'call', t.title, t.due::timestamptz, t.done::timestamptz from crm.clients,
          (values ('aberta', 'infinity', null), ('feita', '2020-01-01', '-infinity'), ('boa', '2020-02-02', null)) t(title, due, done)`);
    for (const file of files.slice(cut)) await old.exec(readFileSync(file, "utf8"));
    const result = await old.query<{ title: string; due_ok: boolean; done: boolean }>(
      `select title, due_at between '2000-01-01' and '2101-01-01' due_ok, completed_at is not null done
         from crm.activities order by title`);
    assert.deepEqual(result.rows, [
      { title: "aberta", due_ok: true, done: false },
      { title: "boa", due_ok: true, done: false },
      { title: "feita", due_ok: true, done: true },
    ]);
    const client = await old.query("select isfinite(created_at) a, isfinite(archived_at) b from crm.clients");
    assert.deepEqual(client.rows, [{ a: true, b: true }]);
    await old.close();
  });
});

describe("D38: tarefa concluída de negócio que passou não muda", () => {
  let task: string;
  const give = (to: User) => as("alice", () => affected("update crm.opportunities set owner_id = $2 where id = $1", [deals.bruno.id, U[to]]));
  const edits = ["title = 'outro'", "description = 'outra'", "due_at = now()", "activity_type = 'other'",
    "completed_at = now()", "title = title"];
  const tryEdit = (user: User, set: string) => as(user, () => errorOf(db.query(`update crm.activities set ${set} where id = $1`, [task])));
  const snapshot = () => one("select title, description, due_at, activity_type, completed_at from crm.activities where id = $1", [task]);

  before(async () => {
    await give("bruno");
    task = (await as("bruno", () => one<{ id: string }>(
      `insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at, completed_at)
       values ($1, $2, $3, 'call', 'fechada', now(), now()) returning id`, [A, deals.bruno.id, deals.bruno.client_id]))).id;
    assert.equal(await tryEdit("bruno", "title = 'ainda sou dono'"), null);
    await give("beto");
  });

  test("o antigo vendedor não altera nada", async () => {
    const before = await snapshot();
    for (const set of edits) assert.match((await tryEdit("bruno", set)) ?? "", /passou para outra pessoa/, set);
    assert.deepEqual(await snapshot(), before);
  });

  test("supervisor, gerente e admin alteram", async () => {
    for (const user of ["sara", "marta", "alice"] as const) {
      assert.equal(await as(user, () => affected("update crm.activities set title = $2 where id = $1", [task, `por ${user}`])), 1, user);
    }
  });

  test("com o negócio de volta, o vendedor altera", async () => {
    await give("bruno");
    assert.equal(await tryEdit("bruno", "description = 'voltou'"), null);
  });
});
