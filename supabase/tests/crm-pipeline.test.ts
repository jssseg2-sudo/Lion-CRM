/**
 * Regras de negócio do funil de vendas (Fase 03) no banco.
 * Postgres descartável (PGlite) com o SQL real do Lion-systems e todas as
 * migrations do CRM. Nenhum banco real é acessado.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { applyCrmMigrations, asUser, createBaseDb, errorOf } from "./helpers/db.ts";

const A = "aaaaaaaa-0000-4000-8000-0000000000a1";
const B = "bbbbbbbb-0000-4000-8000-0000000000b2";
const U = {
  alice: "00000000-0000-4000-8000-0000000a1100", // admin comercial da A
  bruno: "00000000-0000-4000-8000-0000000b2200", // vendedor da A
  carla: "00000000-0000-4000-8000-0000000c3300", // admin comercial da B
  davi: "00000000-0000-4000-8000-0000000d4400",  // vinculado à A, sem associação comercial
  eva: "00000000-0000-4000-8000-0000000e5500",   // membro comercial INATIVO da A
} as const;

let db: PGlite;
const stage: Record<string, string> = {};

const as = <T>(user: keyof typeof U, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).rows[0].n);

type Opp = { id: string; client_id: string; stage_id: string; lost_reason: string | null; lost_at: string | null; won_at: string | null; next_activity_at: string | null };

async function createOpp(user: keyof typeof U, title: string, client: Record<string, unknown> = { name: `Cliente ${title}` }, extra: Record<string, unknown> = {}) {
  return as(user, () => one<Opp>(
    "select * from crm.create_opportunity($1, null, $2::jsonb, $3::jsonb)",
    [A, JSON.stringify(client), JSON.stringify({ title, ...extra })]));
}

const move = (user: keyof typeof U, oppId: string, to: string, expected: string | null, lost: string | null = null, note: string | null = null) =>
  as(user, () => one<Opp>("select * from crm.move_opportunity($1, $2, $3, $4, $5)", [oppId, to, expected, lost, note]));

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`
    insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B');
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${U.alice}', 'alice@teste.local', '{"full_name":"Alice Admin"}'),
      ('${U.bruno}', 'bruno@teste.local', '{"full_name":"Bruno Vendedor"}'),
      ('${U.carla}', 'carla@teste.local', '{"full_name":"Carla B"}'),
      ('${U.davi}',  'davi@teste.local',  '{"full_name":"Davi"}'),
      ('${U.eva}',   'eva@teste.local',   '{"full_name":"Eva Inativa"}');
    insert into public.user_companies (user_id, company_id, role, is_active) values
      ('${U.alice}', '${A}', 'admin', true), ('${U.bruno}', '${A}', 'viewer', true),
      ('${U.carla}', '${B}', 'admin', true), ('${U.davi}', '${A}', 'admin', true),
      ('${U.eva}', '${A}', 'viewer', true);
  `);
  await asUser(db, {}, async () => {
    await db.query("select crm.bootstrap_admin($1, $2)", [A, U.alice]);
    await db.query("select crm.bootstrap_admin($1, $2)", [B, U.carla]);
    await db.query(
      "insert into crm.members (company_id, user_id, commercial_role, is_active) values ($1, $2, 'seller', true), ($1, $3, 'seller', false)",
      [A, U.bruno, U.eva]);
  }, "service_role");
  await as("alice", async () => {
    await db.query("select crm.setup_company_defaults($1)", [A]);
  });
  await as("carla", () => db.query("select crm.setup_company_defaults($1)", [B]));
  const rows = (await db.query<{ id: string; stage_key: string }>(
    "select id, stage_key from crm.pipeline_stages where company_id = $1", [A])).rows;
  for (const r of rows) stage[r.stage_key] = r.id;
});

describe("etapas padrão", () => {
  test("as 9 etapas recebem chave estável na ordem do funil", async () => {
    const r = await db.query<{ stage_key: string }>(
      "select stage_key from crm.pipeline_stages where company_id = $1 and pipeline_id = (select id from crm.pipelines where company_id = $1 and is_sales) order by position", [A]);
    assert.deepEqual(r.rows.map((x) => x.stage_key), [
      "lead_received", "first_contact", "qualification", "technical_visit",
      "proposal_drafting", "proposal_sent", "negotiation", "won", "lost",
    ]);
  });
});

describe("criar oportunidade", () => {
  test("cria cliente novo e oportunidade na primeira etapa, com histórico e autor", async () => {
    const opp = await createOpp("bruno", "Usina 10 kWp", { name: "Maria Souza", phone: "85999990000", city: "Fortaleza", state: "ce" }, { owner_id: U.bruno, estimated_value: "45000.50", project_type: "Solar residencial" });
    assert.equal(opp.stage_id, stage.lead_received);
    const client = await one<{ name: string; state: string; created_by: string }>(
      "select name, state, created_by::text from crm.clients where id = $1", [opp.client_id]);
    assert.deepEqual(client, { name: "Maria Souza", state: "CE", created_by: U.bruno });
    const audit = await count("select 1 from crm.audit_log where entity_type = 'opportunity' and entity_id = $1 and action = 'created' and actor_id = $2", [opp.id, U.bruno]);
    assert.equal(audit, 1);
  });

  test("usa cliente existente quando informado", async () => {
    const first = await createOpp("alice", "Projeto 1", { name: "Cliente recorrente" });
    const second = await as("alice", () => one<Opp>(
      "select * from crm.create_opportunity($1, $2, null, $3::jsonb)", [A, first.client_id, JSON.stringify({ title: "Projeto 2" })]));
    assert.equal(second.client_id, first.client_id);
  });

  test("é atômico: se a oportunidade é inválida, o cliente novo não fica gravado", async () => {
    const before = await count("select 1 from crm.clients where company_id = $1", [A]);
    const err = await errorOf(createOpp("alice", "x", { name: "Cliente órfão" }));
    assert.ok(err);
    assert.equal(await count("select 1 from crm.clients where company_id = $1", [A]), before);
  });

  test("responsável precisa ser membro ativo (Eva está inativa)", async () => {
    const err = await errorOf(createOpp("alice", "Com Eva", undefined, { owner_id: U.eva }));
    assert.match(err ?? "", /membro comercial ativo/);
  });

  test("Carla (empresa B) não cria oportunidade na A nem usa cliente da A", async () => {
    const own = await createOpp("alice", "Da empresa A");
    assert.ok(await errorOf(as("carla", () => db.query(
      "select crm.create_opportunity($1, null, $2::jsonb, $3::jsonb)", [A, JSON.stringify({ name: "Invasor" }), JSON.stringify({ title: "Invasão" })]))));
    assert.ok(await errorOf(as("carla", () => db.query(
      "select crm.create_opportunity($1, $2, null, $3::jsonb)", [B, own.client_id, JSON.stringify({ title: "Cliente alheio" })]))));
  });

  test("Davi (sem associação comercial) não cria", async () => {
    assert.ok(await errorOf(createOpp("davi", "Sem acesso")));
  });
});

describe("mover oportunidade", () => {
  test("registra data/hora, usuário, etapa anterior e nova (com nomes)", async () => {
    const opp = await createOpp("bruno", "Movimentação");
    const moved = await move("bruno", opp.id, stage.qualification, stage.lead_received);
    assert.equal(moved.stage_id, stage.qualification);
    const log = await one<{ actor_id: string; description: string; occurred_at: string; changes: Record<string, { old: string; new: string }> }>(
      "select actor_id::text, description, occurred_at, changes from crm.audit_log where entity_id = $1 and action = 'stage_changed'", [opp.id]);
    assert.equal(log.actor_id, U.bruno);
    assert.equal(log.description, 'Etapa alterada de "Lead recebido" para "Qualificação"');
    assert.deepEqual(log.changes.stage_name, { old: "Lead recebido", new: "Qualificação" });
    assert.deepEqual(log.changes.stage_id, { old: stage.lead_received, new: stage.qualification });
    assert.ok(log.occurred_at);
    assert.equal(log.changes.last_movement_at, undefined, "coluna derivada não polui o histórico");
  });

  test("recusa se outra pessoa já moveu (não sobrescreve em silêncio)", async () => {
    const opp = await createOpp("bruno", "Concorrência"); // negócio do Bruno: admin e dono mexem
    await move("alice", opp.id, stage.first_contact, stage.lead_received);
    const err = await errorOf(move("bruno", opp.id, stage.negotiation, stage.lead_received));
    assert.match(err ?? "", /movida por outra pessoa/);
    const now = await one<{ stage_id: string }>("select stage_id from crm.opportunities where id = $1", [opp.id]);
    assert.equal(now.stage_id, stage.first_contact);
    assert.equal(await count("select 1 from crm.audit_log where entity_id = $1 and action = 'stage_changed'", [opp.id]), 1);
  });

  test("Venda perdida exige motivo (pela função e por update direto)", async () => {
    const opp = await createOpp("bruno", "Perda");
    assert.match(await errorOf(move("bruno", opp.id, stage.lost, stage.lead_received)) ?? "", /motivo da perda/);
    assert.match(await errorOf(move("bruno", opp.id, stage.lost, stage.lead_received, "  ")) ?? "", /motivo da perda/);
    assert.match(await errorOf(as("bruno", () => db.query("update crm.opportunities set stage_id = $1 where id = $2", [stage.lost, opp.id]))) ?? "", /motivo da perda/);
    const lost = await move("bruno", opp.id, stage.lost, stage.lead_received, "  Preço acima do orçamento ");
    assert.equal(lost.lost_reason, "Preço acima do orçamento");
    assert.ok(lost.lost_at);
  });

  test("não permite apagar o motivo enquanto estiver perdida", async () => {
    const opp = await createOpp("bruno", "Perda 2");
    await move("bruno", opp.id, stage.lost, stage.lead_received, "Sem retorno");
    assert.match(await errorOf(as("bruno", () => db.query("update crm.opportunities set lost_reason = '' where id = $1", [opp.id]))) ?? "", /motivo/);
  });

  test("reabrir uma venda perdida limpa motivo e data, e o motivo fica no histórico", async () => {
    const opp = await createOpp("bruno", "Reabrir");
    await move("bruno", opp.id, stage.lost, stage.lead_received, "Desistiu");
    const reopened = await move("bruno", opp.id, stage.negotiation, stage.lost);
    assert.equal(reopened.lost_reason, null);
    assert.equal(reopened.lost_at, null);
    const log = await one<{ changes: Record<string, { old: string }> }>(
      "select changes from crm.audit_log where entity_id = $1 and action = 'stage_changed' order by id desc limit 1", [opp.id]);
    assert.equal(log.changes.lost_reason.old, "Desistiu");
  });

  test("ganho preenche won_at", async () => {
    const opp = await createOpp("alice", "Ganho");
    const won = await move("alice", opp.id, stage.won, stage.lead_received);
    assert.ok(won.won_at);
  });

  test("observação opcional é gravada junto com a movimentação", async () => {
    const opp = await createOpp("bruno", "Com nota");
    await move("bruno", opp.id, stage.proposal_sent, stage.lead_received, null, "Proposta enviada por e-mail");
    const note = await one<{ body: string; created_by: string }>("select body, created_by::text from crm.notes where opportunity_id = $1", [opp.id]);
    assert.deepEqual(note, { body: "Proposta enviada por e-mail", created_by: U.bruno });
  });

  test("etapa inativa não recebe cards", async () => {
    const opp = await createOpp("alice", "Etapa inativa");
    await as("alice", () => db.query("update crm.pipeline_stages set is_active = false where id = $1", [stage.technical_visit]));
    try {
      assert.match(await errorOf(move("alice", opp.id, stage.technical_visit, stage.lead_received)) ?? "", /inativa/);
    } finally {
      await as("alice", () => db.query("update crm.pipeline_stages set is_active = true where id = $1", [stage.technical_visit]));
    }
  });

  test("update direto não burla motivo nem datas de ganho/perda (revisão independente)", async () => {
    const opp = await createOpp("bruno", "Burla");
    await move("bruno", opp.id, stage.lost, stage.lead_received, "Motivo real");
    // Apagar data e motivo de uma perdida.
    assert.match(await errorOf(as("bruno", () => db.query("update crm.opportunities set lost_at = null, lost_reason = null where id = $1", [opp.id]))) ?? "", /motivo/);
    // Datas são do sistema: o valor enviado é ignorado.
    await as("bruno", () => db.query("update crm.opportunities set lost_at = '2020-01-01', won_at = now(), last_movement_at = '2020-01-01' where id = $1", [opp.id]));
    const r = await one<{ lost_at: string; won_at: string | null; last_movement_at: string }>("select lost_at::text, won_at::text, last_movement_at::text from crm.opportunities where id = $1", [opp.id]);
    assert.doesNotMatch(r.lost_at, /^2020/);
    assert.doesNotMatch(r.last_movement_at, /^2020/);
    assert.equal(r.won_at, null);
    // Aberta não aceita datas/motivo de ganho ou perda, nem data retroativa ao mover.
    const open = await createOpp("bruno", "Aberta");
    await as("bruno", () => db.query("update crm.opportunities set won_at = now(), lost_at = now(), lost_reason = 'abc' where id = $1", [open.id]));
    const o = await one<{ won_at: string | null; lost_at: string | null; lost_reason: string | null }>("select won_at, lost_at, lost_reason from crm.opportunities where id = $1", [open.id]);
    assert.deepEqual(o, { won_at: null, lost_at: null, lost_reason: null });
    await as("bruno", () => db.query("update crm.opportunities set stage_id = $1, won_at = '2020-01-01' where id = $2", [stage.won, open.id]));
    const w = await one<{ won_at: string }>("select won_at::text from crm.opportunities where id = $1", [open.id]);
    assert.doesNotMatch(w.won_at, /^2020/);
  });

  test("arquivada não muda de etapa nem por update direto", async () => {
    const opp = await createOpp("alice", "Arquivada 2");
    await as("alice", () => db.query("update crm.opportunities set archived_at = now() where id = $1", [opp.id]));
    assert.match(await errorOf(as("alice", () => db.query("update crm.opportunities set stage_id = $1 where id = $2", [stage.qualification, opp.id]))) ?? "", /arquivada/);
  });

  test("oportunidade arquivada não é movida", async () => {
    const opp = await createOpp("alice", "Arquivada");
    await as("alice", () => db.query("update crm.opportunities set archived_at = now() where id = $1", [opp.id]));
    assert.match(await errorOf(move("alice", opp.id, stage.qualification, stage.lead_received)) ?? "", /arquivada/);
  });

  test("Carla (empresa B) não move oportunidade da A", async () => {
    const opp = await createOpp("alice", "Isolamento");
    assert.match(await errorOf(move("carla", opp.id, stage.qualification, stage.lead_received)) ?? "", /não encontrada/);
    const now = await one<{ stage_id: string }>("select stage_id from crm.opportunities where id = $1", [opp.id]);
    assert.equal(now.stage_id, stage.lead_received);
  });

  test("anon não executa as funções do funil", async () => {
    const err = await asUser(db, null, () => errorOf(db.query("select crm.move_opportunity(gen_random_uuid(), gen_random_uuid(), null)")), "anon");
    assert.match(err ?? "", /permission denied/);
  });
});

describe("próxima atividade", () => {
  test("acompanha as atividades abertas sem gerar histórico de oportunidade", async () => {
    const opp = await createOpp("bruno", "Atividades");
    const insertAct = (due: string) => as("bruno", () => one<{ id: string }>(
      "insert into crm.activities (company_id, opportunity_id, activity_type, title, due_at, owner_id) values ($1, $2, 'call', 'Ligar', $3, $4) returning id",
      [A, opp.id, due, U.bruno]));
    const next = async () => (await one<{ t: string | null }>("select next_activity_at::text as t from crm.opportunities where id = $1", [opp.id])).t;

    const later = await insertAct("2027-01-20T12:00:00Z");
    const sooner = await insertAct("2027-01-10T12:00:00Z");
    assert.match((await next()) ?? "", /^2027-01-10/);
    await as("bruno", () => db.query("update crm.activities set completed_at = now() where id = $1", [sooner.id]));
    assert.match((await next()) ?? "", /^2027-01-20/);
    await as("alice", () => db.query("delete from crm.activities where id = $1", [later.id]));
    assert.equal(await next(), null);
    assert.equal(await count("select 1 from crm.audit_log where entity_id = $1 and action = 'updated'", [opp.id]), 0);
  });
});

describe("diretório de membros", () => {
  test("membro vê nomes da própria empresa, inclusive inativos marcados", async () => {
    const r = await as("bruno", () => db.query<{ user_id: string; full_name: string; is_active: boolean; commercial_role: string }>(
      "select user_id::text, full_name, is_active, commercial_role from crm.company_directory($1)", [A]));
    const byName = Object.fromEntries(r.rows.map((x) => [x.full_name, x]));
    assert.deepEqual(Object.keys(byName).sort(), ["Alice Admin", "Bruno Vendedor", "Eva Inativa"]);
    assert.equal(byName["Eva Inativa"].is_active, false);
    assert.equal(byName["Alice Admin"].commercial_role, "admin");
  });

  test("e-mail só para administrador: vendedor recebe nulo, admin recebe o e-mail", async () => {
    type Row = { full_name: string; email: string | null; avatar_url: string | null; job_title: string | null };
    const sql = "select full_name, email, avatar_url, job_title from crm.company_directory($1)";
    const seller = await as("bruno", () => db.query<Row>(sql, [A]));
    assert.equal(seller.rows.length, 3);
    assert.ok(seller.rows.every((r) => r.email === null), "vendedor não pode receber e-mail de ninguém, nem o próprio");
    assert.ok(seller.rows.every((r) => r.full_name), "o nome continua vindo");
    const admin = await as("alice", () => db.query<Row>(sql, [A]));
    const emails = Object.fromEntries(admin.rows.map((r) => [r.full_name, r.email]));
    assert.deepEqual(emails, { "Alice Admin": "alice@teste.local", "Bruno Vendedor": "bruno@teste.local", "Eva Inativa": "eva@teste.local" });
  });

  test("colunas esperadas (022 acrescenta is_deleted) e e-mail nunca escapa pela ordenação", async () => {
    const r = await as("bruno", () => db.query("select * from crm.company_directory($1)", [A]));
    assert.deepEqual(r.fields.map((f) => f.name), ["user_id", "full_name", "email", "avatar_url", "commercial_role", "job_title", "is_active", "is_deleted"]);
  });

  test("outra empresa, sem associação e anon não veem nada", async () => {
    assert.equal((await as("carla", () => db.query("select * from crm.company_directory($1)", [A]))).rows.length, 0);
    assert.equal((await as("davi", () => db.query("select * from crm.company_directory($1)", [A]))).rows.length, 0);
    const err = await asUser(db, null, () => errorOf(db.query("select * from crm.company_directory($1)", [A])), "anon");
    assert.match(err ?? "", /permission denied/);
  });
});
