/**
 * Testes de segurança e isolamento do schema crm (Fase 02).
 * Rodam num Postgres descartável (PGlite) com o SQL real do Lion-systems.
 * Nenhum banco real é acessado.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import {
  LION_SYSTEMS_FIXTURES, applyCrmMigrations, asUser, catalogSnapshot, createBaseDb,
  crmMigrationFiles, errorOf, fixturePath, sha256,
} from "./helpers/db.ts";

const COMPANY_A = "aaaaaaaa-0000-4000-8000-000000000001";
const COMPANY_B = "bbbbbbbb-0000-4000-8000-000000000002";

const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin comercial da A (técnica no Lion-systems)
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor da A
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin comercial da B
  davi: "00000000-0000-4000-8000-0000000da710",  // vinculado à A no Lion-systems, sem associação comercial
  eva: "00000000-0000-4000-8000-0000000e7a00",   // membro comercial INATIVO da A
  fabio: "00000000-0000-4000-8000-0000000fab10", // membro comercial da A, com vínculo Lion-systems inativo (não importa mais)
  gina: "00000000-0000-4000-8000-0000000619a0",  // membro comercial da A, perfil bloqueado
  hugo: "00000000-0000-4000-8000-000000000400",  // usuário sem nenhum vínculo
} as const;

let db: PGlite;
let publicBefore: unknown;
let authBefore: unknown;
let stageLead: string;
let stageNegotiation: string;
let clientA: string;

const as = <T>(user: keyof typeof U, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const count = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).rows[0].n);

before(async () => {
  db = await createBaseDb();
  publicBefore = await catalogSnapshot(db, "public");
  authBefore = await catalogSnapshot(db, "auth");

  await applyCrmMigrations(db);

  // Dados de teste criados como superusuário (equivale ao painel/SQL Editor).
  await db.exec(`
    insert into public.companies (id, name) values ('${COMPANY_A}', 'Empresa A'), ('${COMPANY_B}', 'Empresa B');
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${U.alice}', 'alice@teste.local', '{"full_name":"Alice"}'),
      ('${U.bruno}', 'bruno@teste.local', '{"full_name":"Bruno"}'),
      ('${U.carla}', 'carla@teste.local', '{"full_name":"Carla"}'),
      ('${U.davi}',  'davi@teste.local',  '{"full_name":"Davi"}'),
      ('${U.eva}',   'eva@teste.local',   '{"full_name":"Eva"}'),
      ('${U.fabio}', 'fabio@teste.local', '{"full_name":"Fábio"}'),
      ('${U.gina}',  'gina@teste.local',  '{"full_name":"Gina"}'),
      ('${U.hugo}',  'hugo@teste.local',  '{"full_name":"Hugo"}');
    insert into public.user_companies (user_id, company_id, role, is_active) values
      ('${U.alice}', '${COMPANY_A}', 'technician', true),
      ('${U.bruno}', '${COMPANY_A}', 'viewer', true),
      ('${U.carla}', '${COMPANY_B}', 'admin', true),
      ('${U.davi}',  '${COMPANY_A}', 'admin', true),
      ('${U.eva}',   '${COMPANY_A}', 'viewer', true),
      ('${U.fabio}', '${COMPANY_A}', 'viewer', false),
      ('${U.gina}',  '${COMPANY_A}', 'viewer', true);
    update public.profiles set is_blocked = true where id = '${U.gina}';
  `);

  // Primeiro admin comercial de cada empresa: somente service_role.
  await asUser(db, {}, async () => {
    await db.query("select crm.bootstrap_admin($1, $2)", [COMPANY_A, U.alice]);
    await db.query("select crm.bootstrap_admin($1, $2)", [COMPANY_B, U.carla]);
    await db.query(
      `insert into crm.members (company_id, user_id, commercial_role, is_active) values
        ($1, $2, 'seller', true), ($1, $3, 'seller', false), ($1, $4, 'seller', true), ($1, $5, 'seller', true)`,
      [COMPANY_A, U.bruno, U.eva, U.fabio, U.gina],
    );
  }, "service_role");

  // Alice (admin A) adiciona os demais membros comerciais da A e configura o funil.
  await as("alice", async () => {
    await db.query("select crm.setup_company_defaults($1)", [COMPANY_A]);
  });
  await as("carla", () => db.query("select crm.setup_company_defaults($1)", [COMPANY_B]));

  const stages = await db.query<{ id: string; name: string }>(
    "select id, name from crm.pipeline_stages where company_id = $1 and pipeline_id = (select id from crm.pipelines where company_id = $1 and is_sales) order by position", [COMPANY_A]);
  stageLead = stages.rows[0].id;
  stageNegotiation = stages.rows.find((s) => s.name === "Negociação")!.id;
});

describe("integridade do ambiente de teste", () => {
  test("as cópias do SQL do Lion-systems são idênticas às do repositório de origem", () => {
    for (const [name, hash] of Object.entries(LION_SYSTEMS_FIXTURES)) {
      assert.equal(sha256(fixturePath(name)), hash, `${name} foi modificado`);
    }
  });
});

const LOGO_POLICY = /CREATE POLICY crm_logo_(insert|update|delete) ON storage\.objects FOR \1 TO authenticated[^;]*;/gi;

describe("8. nenhuma estrutura do Lion-systems foi alterada", () => {
  test("schema public idêntico antes e depois das migrations do CRM", async () => {
    assert.deepEqual(await catalogSnapshot(db, "public"), publicBefore);
  });

  test("schema auth idêntico antes e depois das migrations do CRM", async () => {
    assert.deepEqual(await catalogSnapshot(db, "auth"), authBefore);
  });

  test("migrations do CRM não contêm DDL fora do schema crm", () => {
    const forbidden = /\b(alter|drop|create|comment\s+on)\s+(table|view|function|trigger|policy|index|column)\s+(if\s+(not\s+)?exists\s+)?(public|auth|storage)\./i;
    const onForbidden = /\bon\s+(public|auth|storage)\.\w+\s+(for|using|to)\b/i;
    for (const file of crmMigrationFiles()) {
      // Duas exceções, ambas pedidas e conferidas:
      // - 022 ("excluir membro de vez"): apagar o login que o próprio CRM criou. É dado, não estrutura.
      // - 023 (Configurações): as políticas de escrita do bucket da logo.
      const sql = readFileSync(file, "utf8").replace(/--.*$/gm, "")
        .replace("DELETE FROM auth.users WHERE id = v_user;", "")
        .replace(LOGO_POLICY, "");
      assert.doesNotMatch(sql, forbidden, file);
      assert.doesNotMatch(sql, onForbidden, file);
      assert.doesNotMatch(sql, /\b(insert\s+into|update|delete\s+from)\s+(public|auth)\./i, file);
    }
  });

  test("no Storage, o CRM só cria políticas de escrita presas ao bucket da logo", async () => {
    const r = await db.query<{ name: string; cmd: string; roles: string; regra: string }>(
      `select policyname as name, cmd, roles::text as roles, coalesce(qual, '') || ' ' || coalesce(with_check, '') as regra
         from pg_policies where schemaname = 'storage' order by 1`,
    );
    assert.deepEqual(r.rows.map((p) => [p.name, p.cmd]), [
      ["crm_logo_delete", "DELETE"], ["crm_logo_insert", "INSERT"], ["crm_logo_update", "UPDATE"],
    ]);
    for (const p of r.rows) {
      assert.match(p.regra, /bucket_id = 'crm-company-logos'/, p.name);
      assert.match(p.regra, /is_company_admin/, p.name);
      assert.equal(p.roles, "{authenticated}", p.name);
    }
  });

  test("nenhuma FK do crm aponta para tabelas do Lion-systems ou do auth", async () => {
    const n = await count(`select 1 from pg_constraint c join pg_namespace n on n.oid = c.connamespace
                           where n.nspname = 'crm' and c.contype = 'f' and c.confrelid::regclass::text !~ '^crm\\.'`);
    assert.equal(n, 0);
  });
});

describe("7. autenticação compartilhada continua funcionando", () => {
  test("novo usuário do Supabase Auth ainda recebe perfil pelo gatilho do Lion-systems", async () => {
    const id = "00000000-0000-4000-8000-000000000e01";
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'novo@teste.local', '{\"full_name\":\"Novo\"}')", [id]);
    assert.equal(await count("select 1 from public.profiles where id = $1 and full_name = 'Novo'", [id]), 1);
    assert.equal(await count("select 1 from crm.members where user_id = $1", [id]), 0, "não vira membro comercial sozinho");
  });

  test("auth.uid() identifica o usuário dentro das políticas", async () => {
    const r = await as("alice", () => db.query<{ uid: string }>("select auth.uid()::text as uid"));
    assert.equal(r.rows[0].uid, U.alice);
  });

  test("cargo do Lion-systems não dá cargo comercial: admin do Lion-systems sem associação não acessa", async () => {
    const r = await as("davi", () => db.query("select * from crm.pipeline_stages"));
    assert.equal(r.rows.length, 0);
  });
});

describe("1. usuário autorizado acessa os dados da própria empresa", () => {
  test("admin cria cliente e oportunidade e lê ambos", async () => {
    await as("alice", async () => {
      const c = await db.query<{ id: string }>(
        `insert into crm.clients (company_id, name, document, phone, city, state)
         values ($1, 'Cliente Teste A', '52998224725', '84999990000', 'Natal', 'RN') returning id`, [COMPANY_A]);
      clientA = c.rows[0].id;
      await db.query(
        `insert into crm.opportunities (company_id, client_id, stage_id, owner_id, title, estimated_value)
         values ($1, $2, $3, $4, 'Usina 10 kWp', 45000)`, [COMPANY_A, clientA, stageLead, U.bruno]);
      assert.equal(await count("select 1 from crm.clients"), 1);
      assert.equal(await count("select 1 from crm.opportunities"), 1);
      assert.equal(await count("select 1 from crm.pipeline_stages"), 33);
    });
  });

  test("vendedor da mesma empresa lê e atualiza", async () => {
    await as("bruno", async () => {
      assert.equal(await count("select 1 from crm.clients"), 1);
      const r = await db.query("update crm.clients set city = 'Parnamirim' where id = $1", [clientA]);
      assert.equal(r.affectedRows, 1);
    });
  });
});

describe("2. usuário de outra empresa não acessa os dados comerciais", () => {
  test("leitura: Carla (empresa B) não vê nada da A", async () => {
    await as("carla", async () => {
      assert.equal(await count("select 1 from crm.clients where company_id = $1", [COMPANY_A]), 0);
      assert.equal(await count("select 1 from crm.opportunities"), 0);
      assert.equal(await count("select 1 from crm.members where company_id = $1", [COMPANY_A]), 0);
      assert.equal(await count("select 1 from crm.audit_log where company_id = $1", [COMPANY_A]), 0);
      assert.equal(await count("select 1 from crm.pipeline_stages where company_id = $1", [COMPANY_A]), 0);
    });
  });

  test("escrita: Carla não insere na A, não altera nem exclui registros da A", async () => {
    await as("carla", async () => {
      const err = await errorOf(db.query("insert into crm.clients (company_id, name) values ($1, 'Invasor')", [COMPANY_A]));
      assert.match(err ?? "", /row-level security/);
      const upd = await db.query("update crm.clients set name = 'Hack' where id = $1", [clientA]);
      assert.equal(upd.affectedRows, 0);
      const del = await db.query("delete from crm.clients where id = $1", [clientA]);
      assert.equal(del.affectedRows, 0);
    });
    assert.equal(await count("select 1 from crm.clients where id = $1 and name = 'Cliente Teste A'", [clientA]), 1);
  });

  test("Carla não se coloca como membro da empresa A", async () => {
    const err = await as("carla", () => errorOf(db.query(
      "insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, 'admin')", [COMPANY_A, U.carla])));
    assert.notEqual(err, null);
  });

  test("FK composta impede oportunidade da B apontar para cliente da A", async () => {
    const stageB = (await db.query<{ id: string }>(
      "select id from crm.pipeline_stages where company_id = $1 limit 1", [COMPANY_B])).rows[0].id;
    const err = await as("carla", () => errorOf(db.query(
      "insert into crm.opportunities (company_id, client_id, stage_id, title) values ($1, $2, $3, 'Cruzada')",
      [COMPANY_B, clientA, stageB])));
    assert.match(err ?? "", /foreign key/);
  });

  test("registro não muda de empresa", async () => {
    const err = await as("alice", () => errorOf(db.query(
      "update crm.clients set company_id = $1 where id = $2", [COMPANY_B, clientA])));
    assert.notEqual(err, null);
  });
});

describe("3. usuário sem associação não acessa dados", () => {
  for (const user of ["davi", "hugo"] as const) {
    test(`${user} não lê nem grava`, async () => {
      await as(user, async () => {
        for (const t of ["members", "pipeline_stages", "lead_sources", "clients", "opportunities", "activities", "notes", "audit_log"]) {
          assert.equal(await count(`select 1 from crm.${t}`), 0, t);
        }
        const err = await errorOf(db.query("insert into crm.clients (company_id, name) values ($1, 'X Y')", [COMPANY_A]));
        assert.match(err ?? "", /row-level security/);
      });
    });
  }

  test("papel anon não tem acesso ao schema crm", async () => {
    const err = await asUser(db, null, () => errorOf(db.query("select * from crm.clients")), "anon");
    assert.match(err ?? "", /permission denied/);
  });
});

describe("4/5. leitura e escrita respeitam RLS e privilégio mínimo", () => {
  test("vendedor não exclui cliente (só admin)", async () => {
    const del = await as("bruno", () => db.query("delete from crm.clients where id = $1", [clientA]));
    assert.equal(del.affectedRows, 0);
  });

  test("vendedor não altera membros nem etapas", async () => {
    await as("bruno", async () => {
      const m = await db.query("update crm.members set commercial_role = 'admin' where user_id = $1", [U.bruno]);
      assert.equal(m.affectedRows, 0);
      const s = await db.query("update crm.pipeline_stages set name = 'X' where id = $1", [stageLead]);
      assert.equal(s.affectedRows, 0);
      const err = await errorOf(db.query("select crm.setup_company_defaults($1)", [COMPANY_A]));
      assert.match(err ?? "", /administradores/);
    });
  });

  test("histórico é somente leitura para usuários", async () => {
    await as("alice", async () => {
      assert.match((await errorOf(db.query(
        "insert into crm.audit_log (company_id, entity_type, entity_id, action) values ($1, 'client', $2, 'fake')",
        [COMPANY_A, clientA]))) ?? "", /permission denied/);
      assert.match((await errorOf(db.query("delete from crm.audit_log"))) ?? "", /permission denied/);
      assert.match((await errorOf(db.query("update crm.audit_log set action = 'x'"))) ?? "", /permission denied/);
    });
  });

  test("authenticated não executa bootstrap_admin", async () => {
    const err = await as("bruno", () => errorOf(db.query("select crm.bootstrap_admin($1, $2)", [COMPANY_A, U.bruno])));
    assert.match(err ?? "", /permission denied/);
  });

  test("responsável precisa ser membro comercial ativo", async () => {
    await as("alice", async () => {
      for (const owner of [U.davi, U.eva, U.carla]) {
        const err = await errorOf(db.query(
          "insert into crm.opportunities (company_id, client_id, stage_id, owner_id, title) values ($1, $2, $3, $4, 'Teste dono')",
          [COMPANY_A, clientA, stageLead, owner]));
        assert.match(err ?? "", /membro comercial ativo/, owner);
      }
    });
  });

  test("created_by é sempre o usuário logado", async () => {
    const r = await as("bruno", () => db.query<{ created_by: string }>(
      "insert into crm.notes (company_id, client_id, body, created_by) values ($1, $2, 'Ligou hoje', $3) returning created_by",
      [COMPANY_A, clientA, U.alice]));
    assert.equal(r.rows[0].created_by, U.bruno);
  });
});

describe("6. usuários inativos não operam no CRM", () => {
  for (const [user, motivo] of [["eva", "membro comercial inativo"], ["gina", "perfil bloqueado"]] as const) {
    test(`${user} (${motivo}) não lê nem grava`, async () => {
      await as(user, async () => {
        assert.equal(await count("select 1 from crm.clients"), 0);
        assert.equal(await count("select 1 from crm.pipeline_stages"), 0);
        const err = await errorOf(db.query("insert into crm.clients (company_id, name) values ($1, 'Inativo')", [COMPANY_A]));
        assert.match(err ?? "", /row-level security/);
      });
    });
  }

  // Fase 05.1: o acesso vale por crm.members; public.user_companies não é mais exigido.
  test("fabio (vínculo inativo no Lion-systems, membro ativo no CRM) entra no CRM", async () => {
    await as("fabio", async () => {
      assert.equal(await count("select 1 from crm.pipeline_stages"), 33);
      assert.equal(await count("select 1 from crm.clients"), 0, "vendedor não vê cliente de outra pessoa");
    });
  });
});

describe("histórico registra movimentações", () => {
  test("mudança de etapa grava usuário, etapa anterior e nova", async () => {
    await as("bruno", () => db.query(
      "update crm.opportunities set stage_id = $1 where client_id = $2", [stageNegotiation, clientA]));
    const r = await db.query<{ action: string; description: string; actor_id: string; changes: Record<string, { old: string; new: string }> }>(
      "select action, description, actor_id::text, changes from crm.audit_log where entity_type = 'opportunity' and action = 'stage_changed'");
    assert.equal(r.rows.length, 1);
    assert.equal(r.rows[0].actor_id, U.bruno);
    assert.equal(r.rows[0].description, 'Etapa alterada de "Lead recebido" para "Negociação"');
    assert.equal(r.rows[0].changes.stage_id.old, stageLead);
    assert.equal(r.rows[0].changes.stage_id.new, stageNegotiation);
  });

  test("criação e alteração cadastral ficam no histórico do cliente", async () => {
    const r = await db.query<{ action: string }>(
      "select action from crm.audit_log where entity_type = 'client' and entity_id = $1 order by id", [clientA]);
    assert.deepEqual(r.rows.map((x) => x.action), ["created", "updated"]);
  });

  test("ganho preenche won_at", async () => {
    const won = (await db.query<{ id: string }>(
      "select id from crm.pipeline_stages where company_id = $1 and stage_type = 'won' and pipeline_id = (select id from crm.pipelines where company_id = $1 and is_sales)", [COMPANY_A])).rows[0].id;
    await as("alice", () => db.query("update crm.opportunities set stage_id = $1 where client_id = $2", [won, clientA]));
    assert.equal(await count("select 1 from crm.opportunities where client_id = $1 and won_at is not null and lost_at is null", [clientA]), 1);
  });
});

describe("validações de dados", () => {
  test("CPF/CNPJ duplicado na mesma empresa é recusado", async () => {
    const err = await as("alice", () => errorOf(db.query(
      "insert into crm.clients (company_id, name, document) values ($1, 'Duplicado', '52998224725')", [COMPANY_A])));
    assert.match(err ?? "", /duplicate key/);
  });

  test("o mesmo documento pode existir em outra empresa", async () => {
    const r = await as("carla", () => db.query(
      "insert into crm.clients (company_id, name, document) values ($1, 'Outro', '52998224725')", [COMPANY_B]));
    assert.equal(r.affectedRows, 1);
  });

  test("formatos inválidos são recusados", async () => {
    await as("alice", async () => {
      for (const [col, val] of [["document", "123"], ["state", "rn"], ["postal_code", "59000-000"], ["email", "sem-arroba"]]) {
        const err = await errorOf(db.query(`insert into crm.clients (company_id, name, ${col}) values ($1, 'Inválido', $2)`, [COMPANY_A, val]));
        assert.match(err ?? "", /check constraint|CPF\/CNPJ inválido/, col);
      }
    });
  });
});
