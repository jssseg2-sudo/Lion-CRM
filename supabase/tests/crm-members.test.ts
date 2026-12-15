/**
 * Testes de banco da Fase 05: membros e configurações do funil.
 * Rodam num Postgres descartável (PGlite) com o SQL real do Lion-systems.
 * Cobrem: isolamento entre empresas, vendedor não gerencia, anon bloqueado,
 * último administrador, is_active_member restrito e crm.company_settings.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { applyCrmMigrations, asUser, createBaseDb, errorOf } from "./helpers/db.ts";

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";

const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin comercial da A (único no início)
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor da A
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin comercial da B (único)
  davi: "00000000-0000-4000-8000-0000000da710",  // vínculo ativo na A, ainda não é membro
  eva: "00000000-0000-4000-8000-0000000e7a00",   // vínculo ativo na A, ainda não é membro
  fabio: "00000000-0000-4000-8000-0000000fab10", // vínculo INATIVO na A
  gina: "00000000-0000-4000-8000-0000000619a0",  // vínculo ativo na A, perfil BLOQUEADO
  hugo: "00000000-0000-4000-8000-000000000400",  // sem vínculo nenhum
  iara: "00000000-0000-4000-8000-0000000a1a00",  // vínculo ativo só na B (não é membro)
} as const;

let db: PGlite;
const as = <T>(user: keyof typeof U, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const asService = <T>(fn: () => Promise<T>) => asUser(db, {}, fn, "service_role");
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
const count = async (sql: string, params: unknown[] = []) =>
  Number((await db.query<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).rows[0].n);

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);

  await db.exec(`
    insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B');
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${U.alice}', 'alice@teste.local', '{"full_name":"Alice"}'),
      ('${U.bruno}', 'bruno@teste.local', '{"full_name":"Bruno"}'),
      ('${U.carla}', 'carla@teste.local', '{"full_name":"Carla"}'),
      ('${U.davi}',  'davi@teste.local',  '{"full_name":"Davi"}'),
      ('${U.eva}',   'eva@teste.local',   '{"full_name":"Eva"}'),
      ('${U.fabio}', 'fabio@teste.local', '{"full_name":"Fábio"}'),
      ('${U.gina}',  'gina@teste.local',  '{"full_name":"Gina"}'),
      ('${U.hugo}',  'hugo@teste.local',  '{"full_name":"Hugo"}'),
      ('${U.iara}',  'iara@teste.local',  '{"full_name":"Iara"}');
    insert into public.user_companies (user_id, company_id, role, is_active) values
      ('${U.alice}', '${A}', 'technician', true),
      ('${U.bruno}', '${A}', 'viewer', true),
      ('${U.carla}', '${B}', 'admin', true),
      ('${U.davi}',  '${A}', 'viewer', true),
      ('${U.eva}',   '${A}', 'viewer', true),
      ('${U.fabio}', '${A}', 'viewer', false),
      ('${U.gina}',  '${A}', 'viewer', true),
      ('${U.iara}',  '${B}', 'viewer', true);
    update public.profiles set is_blocked = true where id = '${U.gina}';
  `);

  await asService(async () => {
    await db.query("select crm.bootstrap_admin($1, $2)", [A, U.alice]);
    await db.query("select crm.bootstrap_admin($1, $2)", [B, U.carla]);
  });
  // Bruno entra como vendedor da A pelo caminho novo (add_member) e o funil é configurado.
  await as("alice", async () => {
    await db.query("select crm.add_member($1, $2, 'seller', 'Consultor')", [A, U.bruno]);
    await db.query("select crm.setup_company_defaults($1)", [A]);
  });
  await as("carla", () => db.query("select crm.setup_company_defaults($1)", [B]));
});

// ---------------------------------------------------------------------------
describe("listar membros (crm.list_company_members)", () => {
  test("admin vê todos os membros da empresa com nome e e-mail", async () => {
    const r = await as("alice", () => rows<{ full_name: string; email: string; commercial_role: string }>(
      "select full_name, email, commercial_role from crm.list_company_members($1)", [A]));
    assert.deepEqual(r.map((m) => m.full_name).sort(), ["Alice", "Bruno"]);
    assert.ok(r.every((m) => m.email?.endsWith("@teste.local")));
  });

  test("vendedor lê a lista, mas o e-mail vem vazio", async () => {
    const r = await as("bruno", () => rows<{ full_name: string; email: string | null }>(
      "select full_name, email from crm.list_company_members($1)", [A]));
    assert.equal(r.length, 2);
    assert.ok(r.every((m) => m.email === null));
    assert.ok(r.every((m) => m.full_name));
  });

  test("não devolve campos além do necessário (sem telefone, foto, bloqueio)", async () => {
    const r = await as("alice", () => db.query("select * from crm.list_company_members($1)", [A]));
    assert.deepEqual(r.fields.map((f) => f.name),
      ["member_id", "user_id", "full_name", "email", "commercial_role", "job_title", "is_active", "has_access", "created_at", "updated_at",
        "must_change_password", "can_manage", "can_reset_password"]);
  });

  test("outra empresa, usuário sem associação e anon não veem nada", async () => {
    assert.equal(await as("carla", () => count("select * from crm.list_company_members($1)", [A])), 0);
    assert.equal(await as("davi", () => count("select * from crm.list_company_members($1)", [A])), 0);
    assert.equal(await as("hugo", () => count("select * from crm.list_company_members($1)", [A])), 0);
    const err = await asUser(db, null, () => errorOf(db.query("select * from crm.list_company_members($1)", [A])), "anon");
    assert.match(err ?? "", /permission denied/);
  });

  test("has_access vem da conta liberada, não do vínculo no Lion Systems (D05 revista)", async () => {
    await as("alice", () => db.query("select crm.add_member($1, $2, 'seller')", [A, U.davi]));
    await db.exec(`update public.user_companies set is_active = false where user_id = '${U.davi}' and company_id = '${A}'`);
    const r = await as("alice", () => rows<{ is_active: boolean; has_access: boolean }>(
      "select is_active, has_access from crm.list_company_members($1) where full_name = 'Davi'", [A]));
    assert.deepEqual(r[0], { is_active: true, has_access: true });
    await db.exec(`update public.profiles set is_blocked = true where id = '${U.davi}'`);
    const blocked = await as("alice", () => rows<{ has_access: boolean }>(
      "select has_access from crm.list_company_members($1) where full_name = 'Davi'", [A]));
    assert.equal(blocked[0].has_access, false);
    // volta ao estado original e remove o Davi para não afetar os outros testes
    await db.exec(`update public.profiles set is_blocked = false where id = '${U.davi}'`);
    await db.exec(`update public.user_companies set is_active = true where user_id = '${U.davi}' and company_id = '${A}'`);
    await db.query("delete from crm.members where user_id = $1", [U.davi]);
  });
});

// ---------------------------------------------------------------------------
describe("quem pode ser incluído (crm.list_addable_users)", () => {
  test("admin vê só quem tem vínculo ativo, perfil liberado e ainda não é membro", async () => {
    const r = await as("alice", () => rows<{ full_name: string }>(
      "select full_name from crm.list_addable_users($1)", [A]));
    // Davi e Eva: sim. Alice/Bruno já são membros; Fábio vínculo inativo; Gina bloqueada; Hugo sem vínculo; Iara só na B.
    assert.deepEqual(r.map((x) => x.full_name), ["Davi", "Eva"]);
  });

  test("devolve só id, nome e e-mail", async () => {
    const r = await as("alice", () => db.query("select * from crm.list_addable_users($1)", [A]));
    assert.deepEqual(r.fields.map((f) => f.name), ["user_id", "full_name", "email"]);
  });

  test("vendedor, admin de outra empresa, sem associação e anon são recusados", async () => {
    for (const user of ["bruno", "carla", "davi", "hugo"] as const) {
      const err = await as(user, () => errorOf(db.query("select * from crm.list_addable_users($1)", [A])));
      assert.match(err ?? "", /Apenas administradores/, user);
    }
    const err = await asUser(db, null, () => errorOf(db.query("select * from crm.list_addable_users($1)", [A])), "anon");
    assert.match(err ?? "", /permission denied/);
  });

  test("a lista da B não mostra gente da A (e vice-versa)", async () => {
    const r = await as("carla", () => rows<{ full_name: string }>(
      "select full_name from crm.list_addable_users($1)", [B]));
    assert.deepEqual(r.map((x) => x.full_name), ["Iara"]);
  });
});

// ---------------------------------------------------------------------------
describe("incluir membro (crm.add_member)", () => {
  test("admin inclui como vendedor; cargo aparado, created_by e histórico gravados", async () => {
    const r = await as("alice", () => rows<{ commercial_role: string; job_title: string; is_active: boolean; created_by: string }>(
      "select commercial_role, job_title, is_active, created_by from crm.add_member($1, $2, 'seller', '  Consultora de vendas  ')", [A, U.davi]));
    assert.deepEqual(r[0], { commercial_role: "seller", job_title: "Consultora de vendas", is_active: true, created_by: U.alice });
    assert.equal(await count("select 1 from crm.audit_log where entity_type = 'member' and action = 'created' and actor_id = $1", [U.alice]) >= 1, true);
  });

  test("quem entrou passa a ter acesso e sai da lista de incluíveis", async () => {
    assert.equal(await as("davi", () => count("select 1 from crm.pipeline_stages")), 33);
    const r = await as("alice", () => rows<{ full_name: string }>("select full_name from crm.list_addable_users($1)", [A]));
    assert.deepEqual(r.map((x) => x.full_name), ["Eva"]);
  });

  test("pode incluir como administrador", async () => {
    const r = await as("alice", () => rows<{ commercial_role: string }>("select commercial_role from crm.add_member($1, $2, 'admin')", [A, U.eva]));
    assert.equal(r[0].commercial_role, "admin");
    // volta para vendedor para não interferir nos testes do último admin
    await as("alice", () => db.query("select crm.update_member($1, $2, 'seller', null)", [A, U.eva]));
  });

  test("não inclui duas vezes (membro inativo deve ser reativado)", async () => {
    const err = await as("alice", () => errorOf(db.query("select crm.add_member($1, $2, 'seller')", [A, U.davi])));
    assert.match(err ?? "", /já é membro/);
  });

  test("recusa usuário sem vínculo ativo, de vínculo inativo, bloqueado ou só da outra empresa", async () => {
    for (const user of ["hugo", "fabio", "gina", "iara", "carla"] as const) {
      const err = await as("alice", () => errorOf(db.query("select crm.add_member($1, $2, 'seller')", [A, U[user]])));
      assert.match(err ?? "", /vínculo ativo/, user);
    }
  });

  test("recusa cargo inválido e cargo longo demais", async () => {
    assert.match((await as("alice", () => errorOf(db.query("select crm.add_member($1, $2, 'owner')", [A, U.hugo])))) ?? "", /Cargo comercial inválido/);
    assert.match((await as("alice", () => errorOf(db.query("select crm.add_member($1, $2, null)", [A, U.hugo])))) ?? "", /Cargo comercial inválido/);
    const long = "x".repeat(121);
    assert.match((await as("alice", () => errorOf(db.query("select crm.add_member($1, $2, 'seller', $3)", [A, U.hugo, long])))) ?? "", /120 caracteres/);
  });

  test("vendedor, admin de outra empresa, sem associação e anon não incluem", async () => {
    for (const user of ["bruno", "carla", "hugo"] as const) {
      const err = await as(user, () => errorOf(db.query("select crm.add_member($1, $2, 'seller')", [A, U.hugo])));
      assert.match(err ?? "", /Apenas administradores/, user);
    }
    const err = await asUser(db, null, () => errorOf(db.query("select crm.add_member($1, $2, 'seller')", [A, U.hugo])), "anon");
    assert.match(err ?? "", /permission denied/);
    assert.equal(await count("select 1 from crm.members where user_id = $1", [U.hugo]), 0);
  });

  test("admin da B não inclui em nome da A nem usa a A como porta de entrada", async () => {
    const err = await as("carla", () => errorOf(db.query("select crm.add_member($1, $2, 'admin')", [A, U.carla])));
    assert.match(err ?? "", /Apenas administradores/);
    assert.equal(await count("select 1 from crm.members where company_id = $1 and user_id = $2", [A, U.carla]), 0);
  });
});

// ---------------------------------------------------------------------------
describe("editar cargo e ativar/desativar", () => {
  test("admin edita cargo comercial e job_title (espaços aparados, vazio limpa)", async () => {
    let r = await as("alice", () => rows<{ job_title: string | null }>("select job_title from crm.update_member($1, $2, 'seller', '  Gerente comercial ')", [A, U.bruno]));
    assert.equal(r[0].job_title, "Gerente comercial");
    r = await as("alice", () => rows<{ job_title: string | null }>("select job_title from crm.update_member($1, $2, 'seller', '   ')", [A, U.bruno]));
    assert.equal(r[0].job_title, null);
  });

  test("a alteração fica no histórico com autor e valores", async () => {
    const r = await rows<{ actor_id: string; changes: Record<string, { old: unknown; new: unknown }> }>(
      `select actor_id::text, changes from crm.audit_log
        where entity_type = 'member' and action = 'updated' and changes ? 'job_title' order by id desc limit 1`);
    assert.equal(r[0].actor_id, U.alice);
    assert.equal(r[0].changes.job_title.new, null);
  });

  test("cargo longo demais e cargo comercial inválido são recusados; membro inexistente também", async () => {
    assert.match((await as("alice", () => errorOf(db.query("select crm.update_member($1, $2, 'seller', $3)", [A, U.bruno, "y".repeat(121)])))) ?? "", /120 caracteres/);
    assert.match((await as("alice", () => errorOf(db.query("select crm.update_member($1, $2, 'root')", [A, U.bruno])))) ?? "", /Cargo comercial inválido/);
    assert.match((await as("alice", () => errorOf(db.query("select crm.update_member($1, $2, 'seller')", [A, U.hugo])))) ?? "", /Membro não encontrado/);
  });

  test("vendedor não edita nem ativa/desativa (nem a si mesmo)", async () => {
    for (const sql of [
      "select crm.update_member($1, $2, 'admin')",
      "select crm.set_member_active($1, $2, false)",
    ]) {
      const err = await as("bruno", () => errorOf(db.query(sql, [A, U.bruno])));
      assert.match(err ?? "", /Apenas administradores/, sql);
    }
    // e pelo caminho direto o RLS também segura
    const upd = await as("bruno", () => db.query("update crm.members set commercial_role = 'admin' where user_id = $1", [U.bruno]));
    assert.equal(upd.affectedRows, 0);
    assert.equal(await count("select 1 from crm.members where user_id = $1 and commercial_role = 'seller'", [U.bruno]), 1);
  });

  test("admin de outra empresa não mexe nos membros da A", async () => {
    for (const sql of ["select crm.update_member($1, $2, 'admin')", "select crm.set_member_active($1, $2, false)"]) {
      const err = await as("carla", () => errorOf(db.query(sql, [A, U.bruno])));
      assert.match(err ?? "", /Apenas administradores/, sql);
    }
    const upd = await as("carla", () => db.query("update crm.members set is_active = false where user_id = $1", [U.bruno]));
    assert.equal(upd.affectedRows, 0);
  });

  test("anon não executa as funções de gestão", async () => {
    for (const sql of [
      "select crm.update_member($1, $2, 'seller')",
      "select crm.set_member_active($1, $2, false)",
    ]) {
      const err = await asUser(db, null, () => errorOf(db.query(sql, [A, U.bruno])), "anon");
      assert.match(err ?? "", /permission denied/, sql);
    }
  });

  test("desativar tira o acesso; reativar devolve; user_id não muda", async () => {
    await as("alice", () => db.query("select crm.set_member_active($1, $2, false)", [A, U.bruno]));
    assert.equal(await as("bruno", () => count("select 1 from crm.pipeline_stages")), 0);
    // continua listado, marcado como inativo, para o histórico
    const r = await as("alice", () => rows<{ is_active: boolean; has_access: boolean }>(
      "select is_active, has_access from crm.list_company_members($1) where full_name = 'Bruno'", [A]));
    assert.deepEqual(r[0], { is_active: false, has_access: false });
    await as("alice", () => db.query("select crm.set_member_active($1, $2, true)", [A, U.bruno]));
    assert.equal(await as("bruno", () => count("select 1 from crm.pipeline_stages")), 33);
    const err = await as("alice", () => errorOf(db.query("update crm.members set user_id = $1 where user_id = $2", [U.hugo, U.bruno])));
    assert.match(err ?? "", /user_id de um membro/);
  });

  test("desativar e reativar não dependem do vínculo no Lion Systems", async () => {
    await as("alice", () => db.query("select crm.add_member($1, $2, 'seller')", [A, U.eva]).catch(() => null));
    await db.exec(`delete from public.user_companies where user_id = '${U.eva}' and company_id = '${A}'`);
    const off = await as("alice", () => db.query("select crm.set_member_active($1, $2, false)", [A, U.eva]));
    assert.equal(off.rows.length, 1);
    const on = await as("alice", () => db.query("select crm.set_member_active($1, $2, true)", [A, U.eva]));
    assert.equal(on.rows.length, 1);
    assert.equal(await as("eva", () => count("select 1 from crm.pipeline_stages")), 33);
    await as("alice", () => db.query("select crm.set_member_active($1, $2, false)", [A, U.eva]));
    await db.exec(`insert into public.user_companies (user_id, company_id, role, is_active) values ('${U.eva}', '${A}', 'viewer', true)`);
  });
});

// ---------------------------------------------------------------------------
describe("último administrador ativo", () => {
  const LAST = /pelo menos um administrador ativo/;

  test("o único admin não se desativa, não se rebaixa e não é excluído (função e SQL direto)", async () => {
    for (const sql of [
      "select crm.set_member_active($1, $2, false)",
      "select crm.update_member($1, $2, 'seller')",
      "update crm.members set is_active = false where company_id = $1 and user_id = $2",
      "update crm.members set commercial_role = 'seller' where company_id = $1 and user_id = $2",
    ]) {
      const err = await as("alice", () => errorOf(db.query(sql, [A, U.alice])));
      assert.match(err ?? "", LAST, sql);
    }
    // Desde a 022, excluir é só por crm.delete_member (testes em crm-excluir-membro).
    const del = await as("alice", () => errorOf(db.query("delete from crm.members where company_id = $1 and user_id = $2", [A, U.alice])));
    assert.match(del ?? "", /permission denied/);
    assert.equal(await count("select 1 from crm.members where user_id = $1 and commercial_role = 'admin' and is_active", [U.alice]), 1);
  });

  test("a regra vale até para service_role e SQL Editor (no banco, não só na tela)", async () => {
    const errSvc = await asService(() => errorOf(db.query("update crm.members set is_active = false where company_id = $1 and user_id = $2", [A, U.alice])));
    assert.match(errSvc ?? "", LAST);
    const errSuper = await errorOf(db.query("delete from crm.members where company_id = $1 and user_id = $2", [A, U.alice]));
    assert.match(errSuper ?? "", LAST);
  });

  test("o erro chega com código PT409 e dica last_admin (a tela reconhece)", async () => {
    try {
      await as("alice", () => db.query("select crm.set_member_active($1, $2, false)", [A, U.alice]));
      assert.fail("deveria recusar");
    } catch (e) {
      const pg = e as { code?: string; hint?: string };
      assert.equal(pg.code, "PT409");
      assert.equal(pg.hint, "last_admin");
    }
  });

  test("empresas são independentes: a Carla é o único admin da B e isso não afeta a A", async () => {
    const err = await as("carla", () => errorOf(db.query("select crm.set_member_active($1, $2, false)", [B, U.carla])));
    assert.match(err ?? "", LAST);
  });

  test("com um segundo admin efetivo, o primeiro pode sair; o que sobra fica protegido", async () => {
    await as("alice", () => db.query("select crm.update_member($1, $2, 'admin', 'Diretor')", [A, U.bruno]));
    await as("alice", () => db.query("select crm.update_member($1, $2, 'seller')", [A, U.alice]));   // rebaixar Alice: ok
    // agora o Bruno é o único admin
    const err = await as("bruno", () => errorOf(db.query("select crm.set_member_active($1, $2, false)", [A, U.bruno])));
    assert.match(err ?? "", LAST);
    // Alice (agora vendedora) já não gerencia
    const denied = await as("alice", () => errorOf(db.query("select crm.update_member($1, $2, 'admin')", [A, U.alice])));
    assert.match(denied ?? "", /Apenas administradores/);
    // Bruno devolve o cargo à Alice e fica tudo como antes
    await as("bruno", () => db.query("select crm.update_member($1, $2, 'admin')", [A, U.alice]));
    await as("bruno", () => db.query("select crm.update_member($1, $2, 'seller')", [A, U.bruno]));
  });

  test("rebaixar ou desativar um vendedor nunca é barrado", async () => {
    await as("alice", () => db.query("select crm.set_member_active($1, $2, false)", [A, U.bruno]));
    await as("alice", () => db.query("select crm.set_member_active($1, $2, true)", [A, U.bruno]));
  });

  test("admin sem acesso de fato (perfil bloqueado) não conta como outro administrador", async () => {
    await db.exec(`insert into public.user_companies (user_id, company_id, role, is_active) values ('${U.gina}', '${A}', 'viewer', true) on conflict do nothing`);
    await asService(() => db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, 'admin')", [A, U.gina]));
    const err = await as("alice", () => errorOf(db.query("select crm.set_member_active($1, $2, false)", [A, U.alice])));
    assert.match(err ?? "", LAST);
    await db.exec(`delete from crm.members where company_id = '${A}' and user_id = '${U.gina}'`);
  });

  test("dois admins não se removem ao mesmo tempo (bloqueio por empresa)", async () => {
    await as("alice", () => db.query("select crm.update_member($1, $2, 'admin')", [A, U.bruno]));
    // Sequência equivalente à corrida: o primeiro sai; o segundo, que antes via o outro, agora é recusado.
    await as("alice", () => db.query("select crm.set_member_active($1, $2, false)", [A, U.bruno]));
    const err = await as("alice", () => errorOf(db.query("select crm.set_member_active($1, $2, false)", [A, U.alice])));
    assert.match(err ?? "", LAST);
    await as("alice", () => db.query("select crm.set_member_active($1, $2, true)", [A, U.bruno]));
    await as("alice", () => db.query("select crm.update_member($1, $2, 'seller')", [A, U.bruno]));
  });

  test("bootstrap_admin continua funcionando (caminho de recuperação)", async () => {
    await asService(() => db.query("select crm.bootstrap_admin($1, $2)", [A, U.alice]));
    assert.equal(await count("select 1 from crm.members where user_id = $1 and company_id = $2 and commercial_role = 'admin' and is_active", [U.alice, A]), 1);
  });
});

// ---------------------------------------------------------------------------
describe("crm.is_active_member só responde sobre a própria empresa", () => {
  test("membro da A consulta a A normalmente", async () => {
    const r = await as("alice", () => rows<{ a: boolean; b: boolean }>(
      "select crm.is_active_member($1, $2) as a, crm.is_active_member($1, $3) as b", [A, U.bruno, U.hugo]));
    assert.deepEqual(r[0], { a: true, b: false });
  });

  test("admin da B, usuário sem associação e inativos perguntam sobre a A e recebem falso", async () => {
    for (const user of ["carla", "hugo", "iara"] as const) {
      const r = await as(user, () => rows<{ ok: boolean }>("select crm.is_active_member($1, $2) as ok", [A, U.bruno]));
      assert.equal(r[0].ok, false, user);
    }
  });

  test("não dá para descobrir membros da A mesmo sendo membro da B", async () => {
    const r = await as("carla", () => rows<{ ok: boolean }>("select crm.is_active_member($1, $2) as ok", [A, U.alice]));
    assert.equal(r[0].ok, false);
  });

  test("service_role e SQL Editor (sem usuário logado) continuam validando responsáveis", async () => {
    const r = await asService(() => rows<{ ok: boolean }>("select crm.is_active_member($1, $2) as ok", [A, U.bruno]));
    assert.equal(r[0].ok, true);
  });

  test("anon não executa", async () => {
    const err = await asUser(db, null, () => errorOf(db.query("select crm.is_active_member($1, $2)", [A, U.bruno])), "anon");
    assert.match(err ?? "", /permission denied/);
  });

  test("a validação de responsável da oportunidade continua funcionando", async () => {
    await as("alice", async () => {
      const c = await db.query<{ id: string }>("insert into crm.clients (company_id, name) values ($1, 'Cliente M') returning id", [A]);
      const stage = (await db.query<{ id: string }>("select id from crm.pipeline_stages where company_id = $1 order by position limit 1", [A])).rows[0].id;
      const ok = await db.query("insert into crm.opportunities (company_id, client_id, stage_id, owner_id, title) values ($1, $2, $3, $4, 'Com dono')",
        [A, c.rows[0].id, stage, U.bruno]);
      assert.equal(ok.affectedRows, 1);
      const err = await errorOf(db.query("insert into crm.opportunities (company_id, client_id, stage_id, owner_id, title) values ($1, $2, $3, $4, 'Dono de fora')",
        [A, c.rows[0].id, stage, U.carla]));
      assert.match(err ?? "", /membro comercial ativo/);
    });
  });
});

// ---------------------------------------------------------------------------
describe("configurações do funil (crm.company_settings)", () => {
  const upsert = `insert into crm.company_settings (company_id, stalled_days, proposal_stage_keys)
                  values ($1, $2, $3) on conflict (company_id) do update
                  set stalled_days = excluded.stalled_days, proposal_stage_keys = excluded.proposal_stage_keys
                  returning stalled_days, proposal_stage_keys, updated_by::text as updated_by`;

  test("sem linha: nada gravado (o app usa 7 dias e proposal_drafting + proposal_sent)", async () => {
    assert.equal(await as("alice", () => count("select 1 from crm.company_settings")), 0);
  });

  test("admin grava; membro lê; chaves repetidas são unificadas; updated_by é o autor", async () => {
    const r = await as("alice", () => rows<{ stalled_days: number; proposal_stage_keys: string[]; updated_by: string }>(
      upsert, [A, 10, ["proposal_sent", "negotiation", "proposal_sent"]]));
    assert.equal(r[0].stalled_days, 10);
    assert.deepEqual(r[0].proposal_stage_keys, ["negotiation", "proposal_sent"]);
    assert.equal(r[0].updated_by, U.alice);
    const seen = await as("bruno", () => rows<{ stalled_days: number }>("select stalled_days from crm.company_settings where company_id = $1", [A]));
    assert.equal(seen[0].stalled_days, 10);
  });

  test("padrão da tabela é 7 dias e elaboração + enviada", async () => {
    await as("carla", () => db.query("insert into crm.company_settings (company_id) values ($1)", [B]));
    const r = await as("carla", () => rows<{ stalled_days: number; proposal_stage_keys: string[] }>(
      "select stalled_days, proposal_stage_keys from crm.company_settings where company_id = $1", [B]));
    assert.equal(r[0].stalled_days, 7);
    assert.deepEqual(r[0].proposal_stage_keys, ["proposal_drafting", "proposal_sent"]);
  });

  test("vendedor lê mas não cria, não altera e não exclui", async () => {
    await as("bruno", async () => {
      assert.match((await errorOf(db.query(upsert, [A, 3, ["proposal_sent"]]))) ?? "", /row-level security/);
      const upd = await db.query("update crm.company_settings set stalled_days = 1 where company_id = $1", [A]);
      assert.equal(upd.affectedRows, 0);
      const del = await db.query("delete from crm.company_settings where company_id = $1", [A]);
      assert.equal(del.affectedRows, 0);
    });
    assert.equal(await count("select 1 from crm.company_settings where company_id = $1 and stalled_days = 10", [A]), 1);
  });

  test("isolamento: a B não lê nem altera as configurações da A, e vice-versa", async () => {
    await as("carla", async () => {
      assert.equal(await count("select 1 from crm.company_settings where company_id = $1", [A]), 0);
      const upd = await db.query("update crm.company_settings set stalled_days = 1 where company_id = $1", [A]);
      assert.equal(upd.affectedRows, 0);
      // o gatilho de validação (INVOKER) vê zero etapas da A e recusa antes mesmo do RLS: o que importa é não gravar\n      assert.notEqual(await errorOf(db.query("insert into crm.company_settings (company_id) values ($1)", [A])), null);
    });
    await as("alice", async () => {
      assert.equal(await count("select 1 from crm.company_settings where company_id = $1", [B]), 0);
      const upd = await db.query("update crm.company_settings set stalled_days = 1 where company_id = $1", [B]);
      assert.equal(upd.affectedRows, 0);
    });
  });

  test("sem associação e anon não leem nem gravam", async () => {
    for (const user of ["hugo", "iara"] as const) {
      await as(user, async () => {
        assert.equal(await count("select 1 from crm.company_settings"), 0, user);
        assert.notEqual(await errorOf(db.query("insert into crm.company_settings (company_id) values ($1)", [A])), null, user);
      });
    }
    const err = await asUser(db, null, () => errorOf(db.query("select * from crm.company_settings")), "anon");
    assert.match(err ?? "", /permission denied/);
  });

  test("validações: dias fora de 1–365, etapa inexistente, etapa que não é aberta, lista nula", async () => {
    await as("alice", async () => {
      for (const days of [0, -3, 366]) {
        assert.match((await errorOf(db.query(upsert, [A, days, ["proposal_sent"]]))) ?? "", /check constraint/, String(days));
      }
      assert.match((await errorOf(db.query(upsert, [A, 7, ["nao_existe"]]))) ?? "", /não existe ou não é uma etapa aberta/);
      assert.match((await errorOf(db.query(upsert, [A, 7, ["won"]]))) ?? "", /não existe ou não é uma etapa aberta/);
      assert.match((await errorOf(db.query(upsert, [A, 7, ["proposal_sent", null]]))) ?? "", /Etapa inválida/);
      assert.match((await errorOf(db.query("update crm.company_settings set proposal_stage_keys = null where company_id = $1", [A]))) ?? "", /Etapa inválida|null/);
    });
    assert.equal(await count("select 1 from crm.company_settings where company_id = $1 and stalled_days = 10", [A]), 1, "nada foi gravado pelas tentativas");
  });

  test("lista vazia é válida (nenhuma etapa conta como proposta pendente)", async () => {
    const r = await as("alice", () => rows<{ proposal_stage_keys: string[] }>(upsert, [A, 10, []]));
    assert.deepEqual(r[0].proposal_stage_keys, []);
  });

  test("a empresa não muda; uma linha só por empresa", async () => {
    await as("alice", async () => {
      assert.match((await errorOf(db.query("update crm.company_settings set company_id = $1 where company_id = $2", [B, A]))) ?? "", /company_id não pode ser alterado|row-level security/);
      assert.match((await errorOf(db.query("insert into crm.company_settings (company_id) values ($1)", [A]))) ?? "", /duplicate key/);
    });
  });

  test("alterações ficam no histórico com autor", async () => {
    const r = await rows<{ action: string; actor_id: string }>(
      "select action, actor_id::text from crm.audit_log where entity_type = 'company_settings' and company_id = $1 order by id", [A]);
    assert.equal(r[0].action, "created");
    assert.ok(r.length >= 2);
    assert.ok(r.every((x) => x.actor_id === U.alice));
  });

  test("admin volta ao padrão excluindo a linha; vendedor não consegue", async () => {
    const del = await as("alice", () => db.query("delete from crm.company_settings where company_id = $1", [A]));
    assert.equal(del.affectedRows, 1);
    assert.equal(await as("alice", () => count("select 1 from crm.company_settings")), 0);
  });
});
