/**
 * Regras do cadastro de clientes (Fase 04) no banco: CPF/CNPJ, duplicidade,
 * exclusão segura, isolamento entre empresas e histórico.
 * Postgres descartável (PGlite); nenhum banco real é acessado.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { applyCrmMigrations, asUser, createBaseDb, errorOf } from "./helpers/db.ts";
import { isValidCnpj, isValidCpf } from "../../src/lib/brazil.ts";

const A = "aaaaaaaa-0000-4000-8000-0000000000a1";
const B = "bbbbbbbb-0000-4000-8000-0000000000b2";
const U = {
  alice: "00000000-0000-4000-8000-0000000a1100", // admin comercial da A
  bruno: "00000000-0000-4000-8000-0000000b2200", // vendedor da A
  carla: "00000000-0000-4000-8000-0000000c3300", // admin comercial da B
  davi: "00000000-0000-4000-8000-0000000d4400",  // vinculado à A, sem associação comercial
} as const;

const CPF = { ok: "52998224725", ok2: "11144477735", bad: "52998224724", same: "11111111111" };
const CNPJ = { ok: "11222333000181", bad: "11222333000182", alfa: "12ABC34501DE35", alfaBad: "12ABC34501DE36" };

let db: PGlite;
const as = <T>(user: keyof typeof U, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).rows[0].n);

async function insertClient(user: keyof typeof U, data: Record<string, unknown>, company = A) {
  const cols = Object.keys(data);
  const vals = cols.map((_, i) => `$${i + 2}`);
  return as(user, () => one<{ id: string; name: string; email: string | null }>(
    `insert into crm.clients (company_id, ${cols.join(", ")}) values ($1, ${vals.join(", ")}) returning id, name, email`,
    [company, ...Object.values(data)]));
}

type Dup = { id: string; reasons: string[]; archived_at: string | null };
const dups = (user: keyof typeof U, args: { document?: string; phone?: string; whatsapp?: string; email?: string; name?: string; exclude?: string }, company = A) =>
  as(user, async () => (await db.query<Dup>(
    "select id, reasons, archived_at from crm.find_client_duplicates($1, $2, $3, $4, $5, $6, $7)",
    [company, args.document ?? null, args.phone ?? null, args.whatsapp ?? null, args.email ?? null, args.name ?? null, args.exclude ?? null])).rows);

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`
    insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B');
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${U.alice}', 'alice@teste.local', '{"full_name":"Alice Admin"}'),
      ('${U.bruno}', 'bruno@teste.local', '{"full_name":"Bruno Vendedor"}'),
      ('${U.carla}', 'carla@teste.local', '{"full_name":"Carla B"}'),
      ('${U.davi}',  'davi@teste.local',  '{"full_name":"Davi"}');
    insert into public.user_companies (user_id, company_id, role, is_active) values
      ('${U.alice}', '${A}', 'admin', true), ('${U.bruno}', '${A}', 'viewer', true),
      ('${U.carla}', '${B}', 'admin', true), ('${U.davi}', '${A}', 'admin', true);
  `);
  await asUser(db, {}, async () => {
    await db.query("select crm.bootstrap_admin($1, $2)", [A, U.alice]);
    await db.query("select crm.bootstrap_admin($1, $2)", [B, U.carla]);
  }, "service_role");
  await as("alice", async () => {
    await db.query("insert into crm.members (company_id, user_id, commercial_role, is_active) values ($1, $2, 'seller', true)", [A, U.bruno]);
    await db.query("select crm.setup_company_defaults($1)", [A]);
  });
  await as("carla", () => db.query("select crm.setup_company_defaults($1)", [B]));
});

describe("CPF/CNPJ", () => {
  test("banco e app concordam nos dígitos verificadores", async () => {
    for (const doc of [CPF.ok, CPF.ok2, CPF.bad, CPF.same, CNPJ.ok, CNPJ.bad, CNPJ.alfa, CNPJ.alfaBad, "123", "00000000000000", "AAAAAAAAAAAAAA"]) {
      const r = await one<{ v: boolean }>("select crm.is_valid_cpf_cnpj($1) as v", [doc]);
      const app = doc.length === 11 ? isValidCpf(doc) : isValidCnpj(doc);
      assert.equal(r.v, app, doc);
    }
    assert.equal((await one<{ v: boolean }>("select crm.is_valid_cpf_cnpj($1) as v", [CPF.ok])).v, true);
    assert.equal((await one<{ v: boolean }>("select crm.is_valid_cpf_cnpj($1) as v", [CNPJ.ok])).v, true);
  });

  test("aceita CNPJ alfanumérico (desde 07/2026), normaliza minúsculas e recusa DV errado", async () => {
    const c = await insertClient("bruno", { name: "Empresa Nova", client_type: "pj", document: "12abc34501de35" });
    const doc = await one<{ document: string }>("select document from crm.clients where id = $1", [c.id]);
    assert.equal(doc.document, CNPJ.alfa);
    assert.match(await errorOf(insertClient("bruno", { name: "Alfa errado", client_type: "pj", document: CNPJ.alfaBad })) ?? "", /CPF\/CNPJ inválido/);
    const r = await dups("bruno", { document: "12.abc.345/01de-35" });
    assert.equal(r[0]?.id, c.id, "duplicidade normaliza máscara e caixa");
  });

  test("recusa CPF com dígito errado ou repetido, e documento incoerente com o tipo", async () => {
    assert.match(await errorOf(insertClient("bruno", { name: "Doc errado", document: CPF.bad })) ?? "", /CPF\/CNPJ inválido/);
    assert.match(await errorOf(insertClient("bruno", { name: "Doc repetido", document: CPF.same })) ?? "", /CPF\/CNPJ inválido/);
    assert.match(await errorOf(insertClient("bruno", { name: "PF com CNPJ", client_type: "pf", document: CNPJ.ok })) ?? "", /Pessoa física usa CPF/);
    assert.match(await errorOf(insertClient("bruno", { name: "PJ com CPF", client_type: "pj", document: CPF.ok })) ?? "", /Pessoa física usa CPF/);
  });

  test("aceita documento válido, normaliza nome e e-mail e registra autor e histórico", async () => {
    const c = await insertClient("bruno", { name: "  Empresa Solar Ltda ", client_type: "pj", document: CNPJ.ok, email: " Contato@Solar.COM " });
    assert.equal(c.name, "Empresa Solar Ltda");
    assert.equal(c.email, "contato@solar.com");
    const audit = await count("select 1 from crm.audit_log where entity_type = 'client' and entity_id = $1 and action = 'created' and actor_id = $2", [c.id, U.bruno]);
    assert.equal(audit, 1);
  });

  test("o mesmo CPF não se repete entre clientes ativos da empresa, mas pode existir em outra empresa", async () => {
    await insertClient("bruno", { name: "Titular do CPF", document: CPF.ok });
    assert.ok(await errorOf(insertClient("alice", { name: "Duplicado", document: CPF.ok })));
    const other = await insertClient("carla", { name: "Mesmo CPF na B", document: CPF.ok }, B);
    assert.ok(other.id);
  });

  test("editar outro campo de um cliente antigo não revalida o documento", async () => {
    const c = await insertClient("alice", { name: "Legado", document: CPF.ok2 });
    // simula registro antigo com documento inválido gravado antes da regra
    await db.query("alter table crm.clients disable trigger clients_validate");
    await db.query("update crm.clients set document = $1 where id = $2", [CPF.bad, c.id]);
    await db.query("alter table crm.clients enable trigger clients_validate");
    await as("alice", () => db.query("update crm.clients set city = 'Fortaleza' where id = $1", [c.id]));
    assert.match(await errorOf(as("alice", () => db.query("update crm.clients set document = $1 where id = $2", [CPF.same, c.id]))) ?? "", /inválido/);
  });
});

describe("duplicidade", () => {
  let base: { id: string };
  before(async () => {
    base = await insertClient("bruno", { name: "João  da Silva", phone: "85988887777", whatsapp: "85977776666", email: "joao@exemplo.com" });
  });

  test("encontra por telefone (cruzando telefone e WhatsApp), e-mail e nome normalizado", async () => {
    const byWhats = await dups("bruno", { phone: "85977776666" });
    assert.deepEqual(byWhats.find((d) => d.id === base.id)?.reasons, ["phone"]);
    const byMail = await dups("bruno", { email: " JOAO@exemplo.com" });
    assert.deepEqual(byMail.find((d) => d.id === base.id)?.reasons, ["email"]);
    const byName = await dups("bruno", { name: "joão da   silva" });
    assert.deepEqual(byName.find((d) => d.id === base.id)?.reasons, ["name"]);
    const all = await dups("bruno", { phone: "85988887777", email: "joao@exemplo.com", name: "João da Silva" });
    assert.deepEqual(all.find((d) => d.id === base.id)?.reasons, ["phone", "email", "name"]);
  });

  test("documento vem primeiro e ignora o próprio cliente na edição", async () => {
    const owner = await insertClient("bruno", { name: "Dono do CNPJ", client_type: "pj", document: "45997418000153" });
    const r = await dups("bruno", { document: "45997418000153", phone: "85988887777" });
    assert.equal(r[0].id, owner.id);
    assert.deepEqual(r[0].reasons, ["document"]);
    const self = await dups("bruno", { document: "45997418000153", exclude: owner.id });
    assert.equal(self.some((d) => d.id === owner.id), false);
  });

  test("mostra arquivados (para restaurar em vez de duplicar)", async () => {
    const c = await insertClient("bruno", { name: "Cliente Arquivado", phone: "85911112222" });
    await as("bruno", () => db.query("update crm.clients set archived_at = now() where id = $1", [c.id]));
    const r = await dups("bruno", { phone: "85911112222" });
    assert.ok(r.find((d) => d.id === c.id)?.archived_at);
  });

  test("sem dado identificador não devolve nada; nome curto não conta", async () => {
    assert.equal((await dups("bruno", {})).length, 0);
    assert.equal((await dups("bruno", { name: "Jo" })).length, 0);
  });

  test("não vaza clientes de outra empresa nem para quem não é membro", async () => {
    assert.equal((await dups("carla", { phone: "85988887777" }, A)).length, 0);
    assert.equal((await dups("carla", { phone: "85988887777" }, B)).length, 0);
    assert.equal((await dups("davi", { phone: "85988887777" })).length, 0);
  });
});

describe("arquivar e restaurar", () => {
  test("arquivar libera o documento; restaurar com documento já em uso é recusado", async () => {
    const old = await insertClient("alice", { name: "Primeiro dono", document: "39053344705" });
    await as("alice", () => db.query("update crm.clients set archived_at = now() where id = $1", [old.id]));
    const neo = await insertClient("alice", { name: "Novo dono", document: "39053344705" });
    assert.ok(neo.id);
    const err = await errorOf(as("alice", () => db.query("update crm.clients set archived_at = null where id = $1", [old.id])));
    assert.match(err ?? "", /duplicate key|clients_company_document_key/);
    const log = await one<{ action: string }>("select action from crm.audit_log where entity_id = $1 order by id desc limit 1", [old.id]);
    assert.equal(log.action, "archived");
  });
});

describe("excluir", () => {
  test("administrador exclui cliente sem oportunidades, com observações e atividades só do cliente", async () => {
    const c = await insertClient("alice", { name: "Para excluir" });
    await as("alice", async () => {
      await db.query("insert into crm.notes (company_id, client_id, body) values ($1, $2, 'nota')", [A, c.id]);
      await db.query("insert into crm.activities (company_id, client_id, activity_type, title, due_at) values ($1, $2, 'call', 'Ligar', now())", [A, c.id]);
      await db.query("select crm.delete_client($1)", [c.id]);
    });
    assert.equal(await count("select 1 from crm.clients where id = $1", [c.id]), 0);
    assert.equal(await count("select 1 from crm.notes where client_id = $1", [c.id]), 0);
    assert.equal(await count("select 1 from crm.audit_log where entity_type = 'client' and entity_id = $1 and action = 'deleted' and actor_id = $2", [c.id, U.alice]), 1, "o histórico guarda a exclusão");
  });

  test("não apaga observação de oportunidade de outro cliente (recusa)", async () => {
    const opp = await as("bruno", () => one<{ id: string; client_id: string }>(
      "select * from crm.create_opportunity($1, null, $2::jsonb, $3::jsonb)",
      [A, JSON.stringify({ name: "Cliente original" }), JSON.stringify({ title: "Projeto trocado" })]));
    await as("bruno", () => db.query("insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1, $2, $3, 'nota da oportunidade')", [A, opp.id, opp.client_id]));
    const other = await insertClient("bruno", { name: "Cliente novo da oportunidade" });
    await as("bruno", () => db.query("update crm.opportunities set client_id = $1 where id = $2", [other.id, opp.id]));
    const err = await errorOf(as("alice", () => db.query("select crm.delete_client($1)", [opp.client_id])));
    assert.match(err ?? "", /Arquive em vez de excluir/);
    assert.equal(await count("select 1 from crm.notes where opportunity_id = $1", [opp.id]), 1);
  });

  test("recusa (409) quando há oportunidade, mesmo arquivada", async () => {
    const opp = await as("bruno", () => one<{ id: string; client_id: string }>(
      "select * from crm.create_opportunity($1, null, $2::jsonb, $3::jsonb)",
      [A, JSON.stringify({ name: "Com oportunidade" }), JSON.stringify({ title: "Projeto" })]));
    await as("bruno", () => db.query("update crm.opportunities set archived_at = now() where id = $1", [opp.id]));
    const err = await as("alice", () => db.query("select crm.delete_client($1)", [opp.client_id]).then(() => null, (e: { message: string; code?: string }) => e));
    assert.match(err?.message ?? "", /Arquive em vez de excluir/);
    assert.equal(err?.code, "PT409");
    assert.equal(await count("select 1 from crm.clients where id = $1", [opp.client_id]), 1);
  });

  test("vendedor não exclui (nem pela função, nem por DELETE direto)", async () => {
    const c = await insertClient("bruno", { name: "Do vendedor" });
    assert.match(await errorOf(as("bruno", () => db.query("select crm.delete_client($1)", [c.id]))) ?? "", /Só administradores/);
    await as("bruno", () => db.query("delete from crm.clients where id = $1", [c.id]));
    assert.equal(await count("select 1 from crm.clients where id = $1", [c.id]), 1);
  });

  test("administrador de outra empresa não enxerga nem exclui", async () => {
    const c = await insertClient("alice", { name: "Da empresa A" });
    assert.match(await errorOf(as("carla", () => db.query("select crm.delete_client($1)", [c.id]))) ?? "", /não encontrado/);
    assert.equal(await count("select 1 from crm.clients where id = $1", [c.id]), 1);
  });
});

describe("isolamento e acesso", () => {
  test("Carla (B) não lê, não edita e não cria cliente na A", async () => {
    const c = await insertClient("alice", { name: "Sigiloso A" });
    assert.equal((await as("carla", () => db.query("select id from crm.clients where id = $1", [c.id]))).rows.length, 0);
    await as("carla", () => db.query("update crm.clients set name = 'Invadido' where id = $1", [c.id]));
    assert.equal((await one<{ name: string }>("select name from crm.clients where id = $1", [c.id])).name, "Sigiloso A");
    assert.ok(await errorOf(insertClient("carla", { name: "Intruso" }, A)));
  });

  test("anon não executa as funções de clientes", async () => {
    for (const sql of [
      "select crm.find_client_duplicates(gen_random_uuid(), '52998224725')",
      "select crm.delete_client(gen_random_uuid())",
    ]) {
      const err = await asUser(db, null, () => errorOf(db.query(sql)), "anon");
      assert.match(err ?? "", /permission denied/, sql);
    }
  });

  test("contagem de oportunidades por cliente via relação (lista)", async () => {
    const opp = await as("bruno", () => one<{ client_id: string }>(
      "select * from crm.create_opportunity($1, null, $2::jsonb, $3::jsonb)",
      [A, JSON.stringify({ name: "Cliente com 2" }), JSON.stringify({ title: "Primeira" })]));
    await as("bruno", () => db.query("select crm.create_opportunity($1, $2, null, $3::jsonb)", [A, opp.client_id, JSON.stringify({ title: "Segunda" })]));
    const n = await as("bruno", () => count("select 1 from crm.opportunities where client_id = $1", [opp.client_id]));
    assert.equal(n, 2);
  });
});
