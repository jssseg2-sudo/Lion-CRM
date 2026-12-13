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

  test("conta do CRM que depois vira super administradora não deveria aceitar senha nova", async () => {
    await user(NEW, "nova-qa@example.com");
    const { id } = await one<{ id: string }>("select crm.register_member($1, $2, $3, 'seller', 'Conta Nova', null, true) as id", [ADMIN, A, NEW]);
    await db.query("insert into public.profiles (id, email, is_super_admin) values ($1, 'nova-qa@example.com', true) on conflict (id) do update set is_super_admin = true", [NEW]);
    assert.equal(await hintOf(db.query("select crm.prepare_password_reset($1, $2)", [ADMIN, id])), "reset_not_allowed");
  });
});

describe("super administrador e e-mail não confirmado (correções da migration 013)", () => {
  const ALLOWS = "select crm.account_allows_reset($1, $2) as ok";
  const allows = async (id: string) => (await one<{ ok: boolean }>(ALLOWS, [A, id])).ok;

  test("senha nova é recusada pela marca no login ou pela lista de e-mails", async () => {
    const id = "00000000-0000-4000-8000-000000000172";
    await user(id, "promovida-qa@example.com");
    await db.query("select crm.register_member($1, $2, $3, 'seller', 'Promovida', null, true)", [ADMIN, A, id]);
    assert.equal(await allows(id), true);

    await db.query("update auth.users set raw_app_meta_data = '{\"is_super_admin\": true}' where id = $1", [id]);
    assert.equal(await allows(id), false, "marca no login");
    await db.query("update auth.users set raw_app_meta_data = '{}' where id = $1", [id]);
    assert.equal(await allows(id), true);

    await db.query("insert into public.super_admin_emails (email) values ('Promovida-QA@example.com')");
    assert.equal(await allows(id), false, "lista de e-mails");
  });

  test("conta com e-mail nunca confirmado não é vinculada", async () => {
    const id = "00000000-0000-4000-8000-000000000173";
    await user(id, "sem-confirmar-qa@example.com");
    await db.query("update auth.users set email_confirmed_at = null where id = $1", [id]);
    assert.equal(await hintOf(prepare(ADMIN, "sem-confirmar-qa@example.com")), "email_not_confirmed");

    await db.query("update auth.users set email_confirmed_at = now() where id = $1", [id]);
    assert.equal((await prepare(ADMIN, "sem-confirmar-qa@example.com")).id, id);
  });
});

describe("gravação direta em crm.members", () => {
  test("gerente não inclui por INSERT uma conta que add_member recusaria", async () => {
    await user(OUTSIDER, "de-fora-qa@example.com");
    await assert.rejects(asUser(db, { sub: MANAGER }, () =>
      db.query("select crm.add_member($1, $2, 'seller', null)", [A, OUTSIDER])));
    await assert.rejects(asUser(db, { sub: MANAGER }, () =>
      db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, 'seller')", [A, OUTSIDER])));
  });

  test("vendedor não lê a marca de senha provisória dos colegas", async () => {
    const r = await asUser(db, { sub: SELLER }, () =>
      db.query("select must_change_password from crm.members where user_id <> $1", [SELLER]).catch(() => ({ rows: [] })));
    assert.equal(r.rows.length, 0);
  });
});
