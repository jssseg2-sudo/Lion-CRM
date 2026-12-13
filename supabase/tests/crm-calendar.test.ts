/**
 * Fase 06a (Calendário): o banco já garante quem vê e altera cada atividade.
 * Aqui se prova isso para a consulta por período e para as ações do calendário.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { periodBounds } from "../../src/modules/calendar/domain/calendar.ts";
import { applyCrmMigrations, asUser, createBaseDb, errorOf } from "./helpers/db.ts";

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
