/**
 * Edge Function crm-members com conta falsa: o "Auth" é a tabela auth.users
 * do PGlite e as funções do banco são as reais, chamadas como service_role.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { applyCrmMigrations, asUser, createBaseDb } from "./helpers/db.ts";
import { createHandler, generatePassword, type DbError, type MembersBackend } from "../functions/crm-members/handler.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin da A
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente da A
  sara: "00000000-0000-4000-8000-00000005a1a0",  // supervisora da A
  davi: "00000000-0000-4000-8000-0000000da710",  // tem conta (com vínculo no Lion Systems), sem CRM
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
} as const;
type User = keyof typeof U;

let db: PGlite;
const logs: string[] = [];
const passwords: string[] = [];
const deleted: string[] = [];
/** Falha forçada de uma função do banco, para testar a limpeza. */
let failRpc: string | null = null;

const hash = (password: string) => `falso$${createHash("sha256").update(password).digest("hex")}`;

const backend: MembersBackend = {
  async getCallerId(token) {
    return Object.values(U).find((id) => `token-${id}` === token) ?? null;
  },
  async rpc(name, args) {
    if (name === failRpc) return { data: null, error: { code: "XX000", message: "detalhe interno do banco" } };
    const keys = Object.keys(args);
    const sql = `select crm.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    try {
      const r = await asUser(db, {}, () => db.query<{ r: unknown }>(sql, keys.map((k) => args[k])), "service_role");
      return { data: r.rows[0].r, error: null };
    } catch (e) {
      return { data: null, error: e as DbError };
    }
  },
  async createUser({ email, password, fullName }) {
    passwords.push(password);
    const id = randomUUID();
    await db.query("insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ($1, $2, $3, $4)",
      [id, email, hash(password), JSON.stringify({ full_name: fullName })]);
    return { userId: id };
  },
  async deleteUser(userId) {
    deleted.push(userId);
    await db.query("delete from public.profiles where id = $1", [userId]);
    await db.query("delete from auth.users where id = $1", [userId]);
  },
  async setPassword(userId, password) {
    passwords.push(password);
    await db.query("update auth.users set encrypted_password = $2 where id = $1", [userId, hash(password)]);
    return {};
  },
};

const handler = createHandler(backend);

type Reply = { status?: string; userId?: string; memberId?: string; temporaryPassword?: string; error?: { code: string; message: string } };

async function call(user: User | null, body: unknown, init: { method?: string } = {}) {
  const res = await handler(new Request("http://localhost/crm-members", {
    method: init.method ?? "POST",
    headers: user ? { authorization: `Bearer token-${U[user]}` } : {},
    body: init.method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  }));
  return { http: res.status, headers: res.headers, body: (await res.json()) as Reply };
}

const create = (over: Record<string, unknown> = {}) =>
  ({ action: "create", companyId: A, email: "novo@teste.local", fullName: "Pessoa Nova", role: "seller", ...over });

const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await one<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).n);
const rowsSeenBy = (userId: string) =>
  asUser(db, { sub: userId }, () => count("select 1 from crm.pipeline_stages"));

before(async () => {
  console.error = (...args: unknown[]) => { logs.push(args.join(" ")); };
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ($1, $2, $3, $4)",
      [id, `${name}@teste.local`, hash(`senha-de-${name}`), JSON.stringify({ full_name: name })]);
  }
  await db.query("insert into public.user_companies (user_id, company_id, role, is_active) values ($1, $2, 'viewer', true)", [U.davi, A]);
  for (const [company, user, role] of [[A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"], [B, "carla", "admin"]] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], role]);
  }
  await db.query("select crm.setup_company_defaults($1)", [A]);
});

describe("quem chama", () => {
  test("sem token ou com token inválido: 401", async () => {
    for (const user of [null, "ninguem" as User]) {
      const r = await call(user, create());
      assert.equal(r.http, 401);
      assert.equal(r.body.error?.code, "not_authenticated");
    }
  });

  test("OPTIONS responde CORS e GET é recusado", async () => {
    const options = await handler(new Request("http://localhost/crm-members", { method: "OPTIONS" }));
    assert.equal(options.status, 204);
    assert.equal(options.headers.get("access-control-allow-origin"), "*");
    assert.equal((await call("alice", null, { method: "GET" })).http, 405);
  });

  test("supervisor, usuário sem CRM e admin de outra empresa não cadastram", async () => {
    for (const user of ["sara", "davi", "carla"] as const) {
      const r = await call(user, create());
      assert.equal(r.http, 403, user);
      assert.equal(r.body.error?.code, "forbidden", user);
    }
    assert.equal(await count("select 1 from auth.users where email = 'novo@teste.local'"), 0);
  });

  test("gerente não cria gerente nem administrador", async () => {
    for (const role of ["manager", "admin"]) {
      const r = await call("marta", create({ role }));
      assert.equal(r.http, 403, role);
    }
    assert.equal(await count("select 1 from auth.users where email = 'novo@teste.local'"), 0);
  });

  test("entradas inválidas: 400 sem tocar em nada", async () => {
    for (const body of [
      "não é json", [], { action: "apagar" }, create({ companyId: "1" }), create({ email: "sem-arroba" }),
      create({ fullName: "A" }), create({ role: "owner" }), create({ jobTitle: "x".repeat(121) }),
      { action: "reset_password", memberId: "abc" },
    ]) {
      const r = await call("alice", body);
      assert.equal(r.http, 400, JSON.stringify(body));
      assert.equal(r.body.error?.code, "invalid_request");
    }
    assert.equal(passwords.length, 0);
  });
});

describe("criar membro", () => {
  let created: Reply;

  test("conta nova: senha provisória na resposta, uma vez, e troca obrigatória ligada", async () => {
    const r = await call("marta", create({ email: "  NOVO@teste.local ", fullName: "  Pessoa   Nova ", jobTitle: "Consultora" }));
    assert.equal(r.http, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    created = r.body;
    assert.equal(created.status, "created");
    assert.equal(created.temporaryPassword, passwords.at(-1));
    const m = await one<Record<string, unknown>>(
      "select full_name, commercial_role, job_title, must_change_password, created_by::text as created_by from crm.members where id = $1",
      [created.memberId]);
    assert.deepEqual(m, {
      full_name: "Pessoa Nova", commercial_role: "seller", job_title: "Consultora", must_change_password: true, created_by: U.marta,
    });
    assert.equal(await rowsSeenBy(created.userId!), 0, "antes de trocar a senha não vê nada");
  });

  test("a conta criada não ganha vínculo nem pedido no Lion Systems", async () => {
    assert.equal(await count("select 1 from public.user_companies where user_id = $1", [created.userId]), 0);
  });

  test("repetir o e-mail: já é membro, e a senha não muda", async () => {
    const before = await one<{ p: string }>("select encrypted_password as p from auth.users where id = $1", [created.userId]);
    const r = await call("alice", create());
    assert.equal(r.http, 409);
    assert.equal(r.body.error?.code, "already_member");
    assert.deepEqual(await one("select encrypted_password as p from auth.users where id = $1", [created.userId]), before);
  });

  test("e-mail que já tem conta: só vincula, sem tocar na senha", async () => {
    const used = passwords.length;
    const r = await call("alice", create({ email: "davi@teste.local", fullName: "Davi Lima", role: "supervisor" }));
    assert.equal(r.http, 200);
    assert.equal(r.body.status, "linked");
    assert.equal(r.body.userId, U.davi);
    assert.equal(r.body.temporaryPassword, undefined);
    assert.equal(passwords.length, used);
    assert.equal((await one<{ p: string }>("select encrypted_password as p from auth.users where id = $1", [U.davi])).p, hash("senha-de-davi"));
    assert.equal(await rowsSeenBy(U.davi), 25);
  });

  test("conta com e-mail nunca confirmado: 409 email_not_confirmed, sem vincular", async () => {
    await db.query("insert into auth.users (id, email, encrypted_password, email_confirmed_at) values (gen_random_uuid(), 'pendente@teste.local', 'h', null)");
    const used = passwords.length;
    const r = await call("alice", create({ email: "pendente@teste.local" }));
    assert.equal(r.http, 409);
    assert.equal(r.body.error?.code, "email_not_confirmed");
    assert.match(r.body.error?.message ?? "", /nunca foi confirmado/);
    assert.equal(passwords.length, used);
  });

  test("se o vínculo falhar, o login recém-criado é apagado", async () => {
    failRpc = "register_member";
    const r = await call("alice", create({ email: "falha@teste.local" }));
    failRpc = null;
    assert.equal(r.http, 500);
    assert.equal(r.body.error?.code, "internal");
    assert.doesNotMatch(r.body.error?.message ?? "", /detalhe interno/);
    assert.equal(deleted.length, 1);
    assert.equal(await count("select 1 from auth.users where email = 'falha@teste.local'"), 0);
  });

  test("gerar nova senha: liga a troca de novo e a antiga deixa de valer", async () => {
    // a pessoa troca a senha e libera o acesso
    await db.query("update auth.users set encrypted_password = $2 where id = $1", [created.userId, hash("escolhida-por-ela")]);
    await asUser(db, { sub: created.userId }, () => db.query("select crm.complete_password_change()"));
    assert.equal(await rowsSeenBy(created.userId!), 25);

    const r = await call("marta", { action: "reset_password", memberId: created.memberId });
    assert.equal(r.http, 200);
    assert.equal(r.body.status, "reset");
    assert.notEqual(r.body.temporaryPassword, created.temporaryPassword);
    assert.equal(await rowsSeenBy(created.userId!), 0);
    const log = await one<{ actor_id: string }>(
      "select actor_id::text from crm.audit_log where entity_id = $1 and action = 'password_reset'", [created.memberId]);
    assert.equal(log.actor_id, U.marta);
  });

  test("não gera senha de conta que não nasceu no CRM (protege o Lion Systems)", async () => {
    const member = await one<{ id: string }>("select id from crm.members where user_id = $1", [U.davi]);
    const before = passwords.length;
    const r = await call("alice", { action: "reset_password", memberId: member.id });
    assert.equal(r.http, 409);
    assert.equal(r.body.error?.code, "reset_not_allowed");
    assert.equal(passwords.length, before);
  });

  test("conta do CRM que depois ganhou vínculo no Lion Systems também fica protegida", async () => {
    await db.query("insert into public.user_companies (user_id, company_id, role, is_active) values ($1, $2, 'viewer', true)", [created.userId, A]);
    const r = await call("alice", { action: "reset_password", memberId: created.memberId });
    assert.equal(r.body.error?.code, "reset_not_allowed");
    await db.query("delete from public.user_companies where user_id = $1", [created.userId]);
  });

  test("supervisor não gera senha; gerente não gera senha de gerente nem de admin; outra empresa não acha o membro", async () => {
    assert.equal((await call("sara", { action: "reset_password", memberId: created.memberId })).http, 403);
    for (const target of ["alice", "marta"] as const) {
      const member = await one<{ id: string }>("select id from crm.members where user_id = $1", [U[target]]);
      assert.equal((await call("marta", { action: "reset_password", memberId: member.id })).http, 403, target);
    }
    const r = await call("carla", { action: "reset_password", memberId: created.memberId });
    assert.equal(r.http, 404);
    assert.equal(r.body.error?.code, "member_not_found");
  });

  test("nenhuma senha aparece no banco do CRM, no histórico ou nos logs", async () => {
    assert.ok(passwords.length >= 2);
    const dump = JSON.stringify([
      (await db.query("select * from crm.members")).rows,
      (await db.query("select * from crm.member_accounts")).rows,
      (await db.query("select * from crm.audit_log")).rows,
    ]) + logs.join("\n");
    for (const password of passwords) assert.equal(dump.includes(password), false);
    assert.ok(logs.length > 0, "a falha forçada deve ter sido registrada só pelo código");
  });
});

describe("senha provisória gerada", () => {
  test("tem 16 caracteres, com os quatro tipos e sem os que se confundem", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const p = generatePassword();
      assert.equal(p.length, 16);
      for (const pattern of [/[a-z]/, /[A-Z]/, /[2-9]/, /[!@#$%*?_-]/]) assert.match(p, pattern);
      assert.doesNotMatch(p, /[0O1lIo]/);
      seen.add(p);
    }
    assert.equal(seen.size, 200);
  });
});
