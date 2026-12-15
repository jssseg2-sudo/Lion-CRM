/**
 * Fase 05.1: RLS por cargo, senha provisória e acesso sem user_companies.
 * Cada bloco tenta o que o cargo NÃO pode e confere que o banco recusa.
 */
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
  nina: "00000000-0000-4000-8000-000000000171",  // conta nova, senha provisória
  davi: "00000000-0000-4000-8000-0000000da710",  // conta sem membro
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
} as const;
type User = keyof typeof U;

const CPF = "52998224725";

let db: PGlite;
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await one<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).n);
const affected = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).affectedRows;
const denied = async (user: User, sql: string, params: unknown[] = []) =>
  (await as(user, () => errorOf(db.query(sql, params)))) ?? "(passou sem erro)";

let stage: Record<string, string>;
let brunoDeal: { id: string; client_id: string };
let betoDeal: { id: string; client_id: string };
let brunoTask: string;

async function newDeal(user: User, title: string, client: Record<string, string>) {
  return as(user, () => one<{ id: string; client_id: string }>(
    "select id, client_id from crm.create_opportunity($1, null, $2, $3)", [A, JSON.stringify(client), JSON.stringify({ title })]));
}

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values ($1, $2, $3, $4)",
      [id, `${name}@teste.local`, `hash-inicial-${name}`, JSON.stringify({ full_name: name })]);
  }
  // De propósito, ninguém tem linha em public.user_companies.
  for (const [company, user, role] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"],
    [A, "bruno", "seller"], [A, "beto", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], role]);
  }
  await db.query("select crm.setup_company_defaults($1)", [A]);
  stage = Object.fromEntries((await rows<{ stage_key: string; id: string }>(
    "select stage_key, id from crm.pipeline_stages where company_id = $1", [A])).map((s) => [s.stage_key, s.id]));

  brunoDeal = await newDeal("bruno", "Casa do Bruno", { name: "Cliente do Bruno", client_type: "pf" });
  // create_opportunity não recebe CPF: o documento entra pelo cadastro do cliente.
  await as("bruno", () => db.query("update crm.clients set document = $2 where id = $1", [brunoDeal.client_id, CPF]));
  betoDeal = await newDeal("beto", "Loja do Beto", { name: "Cliente do Beto", client_type: "pf" });
  brunoTask = (await as("bruno", () => one<{ id: string }>(
    `insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at)
     values ($1, $2, $3, 'call', 'Ligar', now() + interval '1 day') returning id`, [A, brunoDeal.id, brunoDeal.client_id]))).id;
  await as("bruno", () => db.query("insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1, $2, $3, 'segredo do Bruno')",
    [A, brunoDeal.id, brunoDeal.client_id]));
});

describe("acesso sem public.user_companies", () => {
  test("membro ativo entra mesmo sem vínculo no Lion Systems", async () => {
    assert.equal(await as("bruno", () => count("select 1 from crm.pipeline_stages")), 33);
    const me = await as("bruno", () => rows<{ company_name: string; full_name: string; commercial_role: string }>(
      "select company_name, full_name, commercial_role from crm.my_memberships()"));
    assert.deepEqual(me, [{ company_name: "Empresa A", full_name: "bruno", commercial_role: "seller" }]);
  });

  test("o nome do membro fica em crm.members e o diretório usa esse nome", async () => {
    await as("alice", () => db.query("select crm.update_member($1, $2, 'seller', null, 'Bruno Souza')", [A, U.bruno]));
    const r = await as("bruno", () => one<{ full_name: string }>(
      "select full_name from crm.company_directory($1) where user_id = $2", [A, U.bruno]));
    assert.equal(r.full_name, "Bruno Souza");
    assert.equal((await one<{ full_name: string }>("select full_name from public.profiles where id = $1", [U.bruno])).full_name, "bruno");
  });

  test("conta sem membro não entra", async () => {
    assert.equal(await as("davi", () => count("select 1 from crm.pipeline_stages")), 0);
    assert.equal(await as("davi", () => count("select 1 from crm.my_memberships()")), 0);
  });
});

describe("vendedor não alcança o que é de outro vendedor", () => {
  test("não vê cliente, negócio, tarefa, observação nem histórico do colega", async () => {
    await as("beto", async () => {
      assert.equal(await count("select 1 from crm.clients where id = $1", [brunoDeal.client_id]), 0);
      assert.equal(await count("select 1 from crm.opportunities where id = $1", [brunoDeal.id]), 0);
      assert.equal(await count("select 1 from crm.activities where id = $1", [brunoTask]), 0);
      assert.equal(await count("select 1 from crm.notes"), 0);
      assert.equal(await count("select 1 from crm.audit_log where entity_id in ($1, $2, $3)", [brunoDeal.id, brunoDeal.client_id, brunoTask]), 0);
      assert.equal(await count("select 1 from crm.audit_log where entity_type in ('member', 'pipeline_stage', 'company_settings')"), 0);
      // e continua vendo o que é dele
      assert.equal(await count("select 1 from crm.clients"), 1);
      assert.equal(await count("select 1 from crm.opportunities"), 1);
      assert.ok((await count("select 1 from crm.audit_log where entity_id = $1", [betoDeal.id])) >= 1);
    });
  });

  test("não altera o que é do colega", async () => {
    await as("beto", async () => {
      assert.equal(await affected("update crm.clients set name = 'x' where id = $1", [brunoDeal.client_id]), 0);
      assert.equal(await affected("update crm.opportunities set title = 'x' where id = $1", [brunoDeal.id]), 0);
      assert.equal(await affected("update crm.opportunities set owner_id = $2 where id = $1", [brunoDeal.id, U.beto]), 0);
      assert.equal(await affected("update crm.activities set completed_at = now() where id = $1", [brunoTask]), 0);
    });
    assert.match(await denied("beto", "select crm.move_opportunity($1, $2, $3)", [brunoDeal.id, stage.negotiation, stage.lead_received]), /não encontrada/);
  });

  test("não pendura negócio, tarefa ou observação em registro do colega", async () => {
    assert.match(await denied("beto", "insert into crm.opportunities (company_id, client_id, stage_id, title) values ($1, $2, $3, 'intruso')",
      [A, brunoDeal.client_id, stage.lead_received]), /Cliente não encontrado|row-level security/);
    assert.match(await denied("beto", "select crm.create_opportunity($1, $2, null, $3)",
      [A, brunoDeal.client_id, JSON.stringify({ title: "intruso" })]), /não encontrad|row-level security/i);
    assert.match(await denied("beto",
      "insert into crm.activities (company_id, opportunity_id, activity_type, title, due_at) values ($1, $2, 'call', 'x', now())", [A, brunoDeal.id]),
      /não encontrad|row-level security|não pertence/i);
    assert.match(await denied("beto", "insert into crm.notes (company_id, opportunity_id, body) values ($1, $2, 'x')", [A, brunoDeal.id]),
      /row-level security|não encontrad|não pertence/i);
    assert.match(await denied("beto", "insert into crm.notes (company_id, client_id, body) values ($1, $2, 'x')", [A, brunoDeal.client_id]),
      /row-level security/);
    assert.equal(await count("select 1 from crm.opportunities where client_id = $1", [brunoDeal.client_id]), 1);
  });

  test("não passa o próprio negócio nem a própria tarefa, e não cria em nome de outro", async () => {
    assert.match(await denied("beto", "update crm.opportunities set owner_id = $2 where id = $1", [betoDeal.id, U.bruno]),
      /Só supervisor, gerente ou administrador/);
    assert.match(await denied("beto", "update crm.opportunities set owner_id = null where id = $1", [betoDeal.id]), /Só supervisor/);
    assert.match(await denied("beto", "insert into crm.opportunities (company_id, client_id, stage_id, owner_id, title) values ($1, $2, $3, $4, 'x')",
      [A, betoDeal.client_id, stage.lead_received, U.bruno]), /Só supervisor/);
    assert.match(await denied("beto", "insert into crm.activities (company_id, client_id, owner_id, activity_type, title, due_at) values ($1, $2, $3, 'call', 'x', now())",
      [A, betoDeal.client_id, U.bruno]), /Só supervisor/);
  });

  test("CPF de cliente de outro vendedor: avisa sem mostrar o cadastro", async () => {
    const insert = "insert into crm.clients (company_id, name, client_type, document) values ($1, 'Tentativa', 'pf', $2)";
    try {
      await as("beto", () => db.query(insert, [A, CPF]));
      assert.fail("deveria recusar");
    } catch (e) {
      const err = e as { code?: string; hint?: string; message: string; detail?: string };
      assert.equal(err.code, "23505");
      assert.equal(err.hint, "duplicate_document");
      assert.equal(err.message, "Já existe um cliente com esse documento, fale com seu supervisor");
      assert.equal(err.detail, undefined);
    }
    assert.match(await denied("beto", "update crm.clients set document = $2 where id = $1", [betoDeal.client_id, CPF]), /fale com seu supervisor/);
    assert.equal(await as("beto", () => count("select 1 from crm.find_client_duplicates($1, $2, null, null, null, null)", [A, CPF])), 0);
    // quem enxerga o cliente recebe o aviso normal de duplicidade
    assert.match(await denied("sara", insert, [A, CPF]), /duplicate key/);
    assert.match(await denied("bruno", insert, [A, CPF]), /duplicate key/);
  });

  test("não exclui cliente, não gerencia membros e não configura o funil", async () => {
    assert.match(await denied("beto", "select crm.delete_client($1)", [betoDeal.client_id]), /administrador/i);
    assert.match(await denied("beto", "select crm.set_member_active($1, $2, false)", [A, U.bruno]), /Apenas administradores/);
    assert.match(await denied("beto", "select crm.setup_company_defaults($1)", [A]), /Apenas administradores/);
    await as("beto", async () => {
      assert.equal(await affected("update crm.pipeline_stages set name = 'x' where company_id = $1", [A]), 0);
    });
  });
});

describe("supervisor vê tudo e passa negócios, mas não gerencia", () => {
  test("vê os registros de todos os vendedores", async () => {
    await as("sara", async () => {
      assert.equal(await count("select 1 from crm.clients"), 2);
      assert.equal(await count("select 1 from crm.opportunities"), 2);
      assert.equal(await count("select 1 from crm.activities"), 1);
      assert.equal(await count("select 1 from crm.notes"), 1);
    });
  });

  test("não cadastra, edita nem desativa membros", async () => {
    for (const [sql, params] of [
      ["select crm.add_member($1, $2, 'seller')", [A, U.davi]],
      ["select crm.update_member($1, $2, 'supervisor')", [A, U.bruno]],
      ["select crm.set_member_active($1, $2, false)", [A, U.bruno]],
    ] as const) assert.match(await denied("sara", sql, [...params]), /Apenas administradores/, sql);
    assert.match(await denied("sara", "insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, 'seller')", [A, U.davi]),
      /permission denied/);
    await as("sara", async () => {
      assert.equal(await affected("update crm.members set is_active = false where user_id = $1", [U.bruno]), 0);
      assert.equal(await affected("update crm.members set commercial_role = 'admin' where user_id = $1", [U.sara]), 0);
    });
  });

  test("não configura o funil nem exclui cliente", async () => {
    assert.match(await denied("sara", "select crm.setup_company_defaults($1)", [A]), /Apenas administradores/);
    assert.match(await denied("sara", "insert into crm.company_settings (company_id) values ($1)", [A]), /row-level security/);
    assert.match(await denied("sara", "insert into crm.lead_sources (company_id, name) values ($1, 'x')", [A]), /row-level security/);
    assert.match(await denied("sara", "select crm.delete_client($1)", [brunoDeal.client_id]), /administrador/i);
  });

  test("passa o negócio do Beto para o Bruno: tarefa em aberto vai junto e o acesso muda", async () => {
    const task = await as("beto", () => one<{ id: string }>(
      "insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at) values ($1, $2, $3, 'call', 'Retornar', now()) returning id",
      [A, betoDeal.id, betoDeal.client_id]));
    assert.equal(await as("sara", () => affected("update crm.opportunities set owner_id = $2 where id = $1", [betoDeal.id, U.bruno])), 1);

    await as("bruno", async () => {
      assert.equal(await count("select 1 from crm.opportunities where id = $1", [betoDeal.id]), 1);
      assert.equal(await count("select 1 from crm.clients where id = $1", [betoDeal.client_id]), 1, "cliente com negócio dele");
      assert.equal(await count("select 1 from crm.activities where id = $1", [task.id]), 1);
    });
    await as("beto", async () => {
      assert.equal(await count("select 1 from crm.opportunities where id = $1", [betoDeal.id]), 0);
      assert.equal(await count("select 1 from crm.activities where id = $1", [task.id]), 0);
      assert.equal(await count("select 1 from crm.clients where id = $1", [betoDeal.client_id]), 1, "foi ele que cadastrou");
    });
    const log = await one<{ actor_id: string }>(
      "select actor_id::text from crm.audit_log where entity_id = $1 and changes ? 'owner_id' order by id desc limit 1", [betoDeal.id]);
    assert.equal(log.actor_id, U.sara);
    await as("sara", () => db.query("update crm.opportunities set owner_id = $2 where id = $1", [betoDeal.id, U.beto]));
  });

  test("não passa negócio para quem não é membro da empresa", async () => {
    for (const user of ["davi", "carla"] as const) {
      assert.match(await denied("sara", "update crm.opportunities set owner_id = $2 where id = $1", [betoDeal.id, U[user]]),
        /membro comercial ativo/, user);
    }
  });
});

describe("gerente: só vendedor e supervisor", () => {
  test("não cria gerente nem administrador (função e SQL direto)", async () => {
    for (const role of ["manager", "admin"]) {
      assert.match(await denied("marta", "select crm.add_member($1, $2, $3)", [A, U.davi, role]), /só podem cadastrar/, role);
      assert.match(await denied("marta", "insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [A, U.davi, role]),
        /permission denied/, role);
      assert.match(await denied("marta", "select crm.update_member($1, $2, $3)", [A, U.bruno, role]), /só podem cadastrar/, role);
      assert.match(await denied("marta", "update crm.members set commercial_role = $2 where user_id = $1", [U.bruno, role]),
        /row-level security/, role);
    }
  });

  test("não edita nem desativa administrador ou outro gerente (nem se promove)", async () => {
    for (const target of ["alice", "marta"] as const) {
      assert.match(await denied("marta", "select crm.update_member($1, $2, 'seller')", [A, U[target]]), /só podem cadastrar/, target);
      assert.match(await denied("marta", "select crm.set_member_active($1, $2, false)", [A, U[target]]), /só podem cadastrar/, target);
      await as("marta", async () => {
        assert.equal(await affected("update crm.members set commercial_role = 'seller' where user_id = $1", [U[target]]), 0, target);
      });
      assert.match(await denied("marta", "delete from crm.members where user_id = $1", [U[target]]), /permission denied/, target);
    }
  });

  test("gerencia vendedor e supervisor e muda as regras do funil, mas não as colunas", async () => {
    await as("marta", async () => {
      await db.query("select crm.update_member($1, $2, 'supervisor')", [A, U.beto]);
      await db.query("select crm.update_member($1, $2, 'seller')", [A, U.beto]);
      await db.query("select crm.set_member_active($1, $2, false)", [A, U.beto]);
      await db.query("select crm.set_member_active($1, $2, true)", [A, U.beto]);
      await db.query("insert into crm.company_settings (company_id, stalled_days) values ($1, 5)", [A]);
      assert.equal(await affected("update crm.pipeline_stages set color = '#123456' where company_id = $1", [A]), 0);
      assert.equal(await count("select 1 from crm.opportunities"), 2);
    });
  });

  test("a lista de membros diz quem ela pode gerenciar e só mostra esses e-mails", async () => {
    const list = await as("marta", () => rows<{ full_name: string; email: string | null; can_manage: boolean; can_reset_password: boolean }>(
      "select full_name, email, can_manage, can_reset_password from crm.list_company_members($1)", [A]));
    const by = Object.fromEntries(list.map((m) => [m.full_name, m]));
    assert.deepEqual([by.alice.can_manage, by.alice.email], [false, null]);
    assert.deepEqual([by.beto.can_manage, by.beto.email], [true, "beto@teste.local"]);
    assert.equal(by.beto.can_reset_password, false, "conta não foi criada pelo CRM");
  });

  test("excluir cliente continua só para administrador", async () => {
    assert.match(await denied("marta", "select crm.delete_client($1)", [brunoDeal.client_id]), /administrador/i);
  });
});

describe("senha provisória", () => {
  before(async () => {
    await db.query("insert into crm.members (company_id, user_id, commercial_role, must_change_password) values ($1, $2, 'admin', true)",
      [A, U.nina]);
    await db.query("insert into crm.member_accounts (user_id, company_id, password_fingerprint) values ($1, $2, crm.password_fingerprint($1))",
      [U.nina, A]);
  });

  test("com a troca pendente o banco nega tudo, mesmo para administrador", async () => {
    await as("nina", async () => {
      for (const table of ["clients", "opportunities", "activities", "notes", "pipelines", "pipeline_stages", "lead_sources", "members", "company_settings", "audit_log"]) {
        assert.equal(await count(`select 1 from crm.${table}`), 0, table);
      }
      for (const fn of ["list_company_members", "company_directory"]) {
        assert.equal(await count(`select 1 from crm.${fn}($1)`, [A]), 0, fn);
      }
      assert.match((await errorOf(db.query("insert into crm.clients (company_id, name) values ($1, 'x')", [A]))) ?? "", /row-level security/);
      assert.match((await errorOf(db.query("select crm.add_member($1, $2, 'seller')", [A, U.davi]))) ?? "", /Apenas administradores/);
      const me = await rows<{ must_change_password: boolean }>("select must_change_password from crm.my_memberships()");
      assert.deepEqual(me, [{ must_change_password: true }]);
    });
  });

  test("a pessoa não desliga a marca por conta própria", async () => {
    assert.match(await denied("nina", "update crm.members set must_change_password = false where user_id = $1", [U.nina]), /permission denied/);
    assert.match(await denied("alice", "update crm.members set must_change_password = false where user_id = $1", [U.nina]), /permission denied/);
    assert.match(await denied("nina", "select crm.complete_password_change()"), /Troque a senha provisória/);
    assert.match(await denied("nina", "select * from crm.member_accounts"), /permission denied/);
  });

  test("administrador que ainda não trocou a senha não conta como segundo administrador", async () => {
    assert.match(await denied("alice", "select crm.set_member_active($1, $2, false)", [A, U.alice]), /pelo menos um administrador/);
  });

  test("depois de trocar a senha no Auth, a própria pessoa libera o acesso", async () => {
    await db.query("update auth.users set encrypted_password = 'hash-escolhido' where id = $1", [U.nina]);
    assert.equal((await as("nina", () => one<{ ok: boolean }>("select crm.complete_password_change() as ok"))).ok, true);
    assert.equal(await as("nina", () => count("select 1 from crm.pipeline_stages")), 33);
    assert.equal((await as("nina", () => one<{ ok: boolean }>("select crm.complete_password_change() as ok"))).ok, false);
  });
});

describe("funções reservadas à Edge Function", () => {
  test("nem o administrador logado nem anon executam", async () => {
    for (const [sql, params] of [
      ["select crm.prepare_member_account($1, $2, 'x@y.com', 'admin')", [U.alice, A]],
      ["select crm.register_member($1, $2, $3, 'admin', 'Davi', null, false)", [U.alice, A, U.davi]],
      ["select crm.prepare_password_reset($1, $1)", [U.alice]],
      ["select crm.register_password_reset($1, $1)", [U.alice]],
      ["select crm.act_as($1)", [U.alice]],
      ["select crm.password_fingerprint($1)", [U.alice]],
    ] as const) {
      assert.match(await denied("alice", sql, [...params]), /permission denied/, sql);
      const anon = await asUser(db, null, () => errorOf(db.query(sql, [...params])), "anon");
      assert.match(anon ?? "", /permission denied/, sql);
    }
  });
});

describe("correções do QA (migration 013)", () => {
  const owner = async (id: string) =>
    (await one<{ o: string | null }>("select owner_id::text as o from crm.activities where id = $1", [id])).o;
  const assign = (dealId: string, userId: string | null) =>
    as("sara", () => db.query("update crm.opportunities set owner_id = $2 where id = $1", [dealId, userId]));

  test("M1: passando por 'sem responsável', as tarefas abertas acompanham o negócio", async () => {
    const newTask = (title: string, completed: boolean) => as("beto", () => one<{ id: string }>(
      `insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at, completed_at)
       values ($1, $2, $3, 'call', $4, now(), case when $5 then now() end) returning id`,
      [A, betoDeal.id, betoDeal.client_id, title, completed]));
    const open = (await newTask("aberta", false)).id;
    const done = (await newTask("concluida", true)).id;

    await assign(betoDeal.id, null);
    assert.equal(await owner(open), null);
    assert.equal(await owner(done), U.beto, "concluída fica com quem fez");
    assert.equal(await as("beto", () => count("select 1 from crm.activities where id = $1", [open])), 0);
    assert.equal(await as("sara", () => count("select 1 from crm.activities where id = $1", [open])), 1);

    await assign(betoDeal.id, U.bruno);
    assert.equal(await owner(open), U.bruno);
    assert.equal(await as("bruno", () => count("select 1 from crm.activities where id = $1", [open])), 1);
    assert.equal(await as("beto", () => count("select 1 from crm.activities where id = $1", [open])), 0);
    await assign(betoDeal.id, U.beto);
  });

  test("M1: tarefa aberta que estava com outra pessoa também vai para o novo responsável", async () => {
    const id = (await as("sara", () => one<{ id: string }>(
      `insert into crm.activities (company_id, opportunity_id, client_id, owner_id, activity_type, title, due_at)
       values ($1, $2, $3, $4, 'call', 'da supervisora', now()) returning id`,
      [A, betoDeal.id, betoDeal.client_id, U.sara]))).id;
    await assign(betoDeal.id, U.bruno);
    assert.equal(await owner(id), U.bruno);
    await assign(betoDeal.id, U.beto);
  });

  test("B4: ninguém logado inclui membro por INSERT direto", async () => {
    for (const user of ["alice", "marta", "sara", "bruno"] as const) {
      assert.match(await denied(user, "insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, 'seller')", [A, U.davi]),
        /permission denied/, user);
    }
  });

  test("B5: a marca de senha provisória não é lida direto nem pelo histórico", async () => {
    for (const user of ["alice", "marta", "sara", "bruno"] as const) {
      assert.match(await denied(user, "select must_change_password from crm.members"), /permission denied/, user);
      assert.match(await denied(user, "select * from crm.members"), /permission denied/, user);
      assert.equal(await as(user, () => count("select 1 from crm.audit_log where changes ? 'must_change_password'")), 0, user);
    }
    assert.equal(await count("select 1 from crm.audit_log where changes ? 'must_change_password'"), 0);
    // As colunas comuns continuam legíveis.
    assert.ok(await as("bruno", () => count("select id, full_name, commercial_role from crm.members")) > 1);
  });
});
