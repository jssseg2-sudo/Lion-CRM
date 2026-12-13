/**
 * QA da Fase 05.1: o que não dá para provar no Supabase de desenvolvimento.
 * O dev não tem public.super_admin_emails, então a recusa do e-mail de super
 * administrador é conferida aqui, sobre a cópia real do SQL do Lion Systems.
 * Roda em PGlite (banco descartável, na memória).
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { applyCrmMigrations, asUser, createBaseDb } from "../supabase/tests/helpers/db.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const ADMIN = "00000000-0000-4000-8000-00000000a11c";
const MANAGER = "00000000-0000-4000-8000-0000000a1700";
const SELLER = "00000000-0000-4000-8000-0000000b0b00";
const NEW = "00000000-0000-4000-8000-000000000171";
const OUTSIDER = "00000000-0000-4000-8000-0000000da710";
const RESERVED = "reservado-qa@example.com";

let db: PGlite;
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const hintOf = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as { hint?: string }).hint ?? (e as Error).message;
  }
};
const prepare = (actor: string, email: string, role = "seller") =>
  one<{ id: string | null }>("select crm.prepare_member_account($1, $2, $3, $4) as id", [actor, A, email, role]);
const user = (id: string, email: string) =>
  db.query("insert into auth.users (id, email, encrypted_password) values ($1, $2, 'hash')", [id, email]);

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.query("insert into public.companies (id, name) values ($1, 'Empresa A')", [A]);
  await db.query("insert into public.super_admin_emails (email) values ($1)", [RESERVED]);
  for (const [id, email, role] of [[ADMIN, "adm@teste.local", "admin"], [MANAGER, "ger@teste.local", "manager"], [SELLER, "vend@teste.local", "seller"]]) {
    await user(id, email);
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [A, id, role]);
  }
});

describe("e-mail de super administrador do Lion Systems", () => {
  test("admin e gerente não criam conta com e-mail reservado, mesmo mudando maiúsculas e espaços", async () => {
    for (const actor of [ADMIN, MANAGER]) {
      for (const email of [RESERVED, `  ${RESERVED.toUpperCase()} `]) {
        assert.equal(await hintOf(prepare(actor, email)), "reserved_email");
      }
    }
  });

  test("e-mail comum passa (conta nova) e o vendedor não passa da porta", async () => {
    assert.equal((await prepare(ADMIN, "comum-qa@example.com")).id, null);
    assert.equal(await hintOf(prepare(SELLER, "comum-qa@example.com")), "role_not_allowed");
  });

  test("conta do CRM que depois vira super administradora não deveria aceitar senha nova", { todo: "ACHADO baixo: account_allows_reset não olha is_super_admin" }, async () => {
    await user(NEW, "nova-qa@example.com");
    const { id } = await one<{ id: string }>("select crm.register_member($1, $2, $3, 'seller', 'Conta Nova', null, true) as id", [ADMIN, A, NEW]);
    await db.query("insert into public.profiles (id, email, is_super_admin) values ($1, 'nova-qa@example.com', true) on conflict (id) do update set is_super_admin = true", [NEW]);
    assert.equal(await hintOf(db.query("select crm.prepare_password_reset($1, $2)", [ADMIN, id])), "reset_not_allowed");
  });
});

describe("gravação direta em crm.members", () => {
  test("gerente não inclui por INSERT uma conta que add_member recusaria", { todo: "ACHADO baixo: o INSERT direto não exige vínculo no Lion Systems nem convite" }, async () => {
    await user(OUTSIDER, "de-fora-qa@example.com");
    await assert.rejects(asUser(db, { sub: MANAGER }, () =>
      db.query("select crm.add_member($1, $2, 'seller', null)", [A, OUTSIDER])));
    await assert.rejects(asUser(db, { sub: MANAGER }, () =>
      db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, 'seller')", [A, OUTSIDER])));
  });

  test("vendedor não lê a marca de senha provisória dos colegas", { todo: "ACHADO baixo: a coluna must_change_password é visível a qualquer membro" }, async () => {
    const r = await asUser(db, { sub: SELLER }, () =>
      db.query("select must_change_password from crm.members where user_id <> $1", [SELLER]).catch(() => ({ rows: [] })));
    assert.equal(r.rows.length, 0);
  });
});
