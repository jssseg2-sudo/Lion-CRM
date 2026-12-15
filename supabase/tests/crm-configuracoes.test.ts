/**
 * Fase 08d (PLANO): Configurações, parte 1 (migration 023). Primeiro, a
 * conversão dos textos antigos num banco que já tem negócios (nada se perde e
 * os Relatórios não mudam); depois, cada regra, inclusive quem não pode.
 */
import { before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createBaseDb, crmMigrationFiles } from "./helpers/db.ts";

const MIGRATION = "20261217090000_crm_configuracoes.sql";
const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const BUCKET = "crm-company-logos";

const U = {
  alice: "00000000-0000-4000-8000-00000000a11c", // admin da A
  marta: "00000000-0000-4000-8000-0000000a1700", // gerente da A
  bruno: "00000000-0000-4000-8000-0000000b0b00", // vendedor da A
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
} as const;
type User = keyof typeof U;
type Deal = {
  id: string; client_id: string; stage_id: string; lost_reason: string | null; lost_reason_id: string | null;
  project_type: string | null; project_type_id: string | null;
};
type Item = { id: string; name: string; is_active: boolean; is_other: boolean; category: string | null };

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const run = <T = Record<string, unknown>>(user: User, sql: string, params: unknown[] = []) => as(user, () => one<T>(sql, params));
const all = <T = Record<string, unknown>>(user: User, sql: string, params: unknown[] = []) => as(user, () => rows<T>(sql, params));
/** hint do erro (ou o código, quando não há hint); "" quando passou. */
async function failure(user: User, sql: string, params: unknown[] = []) {
  try {
    await run(user, sql, params);
    return "";
  } catch (error) {
    const e = error as { code?: string; hint?: string };
    return e.hint || e.code || "erro";
  }
}

const stage = async (funnelName: string, type: "open" | "lost" | "won", company = A) =>
  (await one<{ id: string }>(
    `select s.id from crm.pipeline_stages s join crm.pipelines p on p.id = s.pipeline_id
      where p.company_id = $1 and p.name = $2 and s.stage_type = $3 order by s.position limit 1`,
    [company, funnelName, type])).id;
const item = async (table: "loss_reasons" | "project_types", name: string, company = A) =>
  one<Item>(`select * from crm.${table} where company_id = $1 and name = $2`, [company, name]);
const deal = async (id: string) => one<Deal>("select * from crm.opportunities where id = $1", [id]);

let n = 0;
const newDeal = (user: User, extra: Record<string, unknown> = {}) =>
  run<Deal>(user, "select * from crm.create_opportunity($1, null, $2, $3)",
    [A, JSON.stringify({ name: `Cliente ${++n}`, client_type: "pf" }), JSON.stringify({ title: `Obra ${n}`, ...extra })]);
/** Chamada de antes desta entrega: só o texto do motivo. */
const lose = async (user: User, d: Deal, reason: string) =>
  run<Deal>(user, "select * from crm.move_opportunity($1, $2, $3, $4)",
    [d.id, await stage("Vendas", "lost"), (await deal(d.id)).stage_id, reason]);
const loseById = async (user: User, d: Deal, reasonId: string, text: string | null = null) =>
  run<Deal>(user, "select * from crm.move_opportunity($1, $2, $3, $4, null, $5)",
    [d.id, await stage("Vendas", "lost"), (await deal(d.id)).stage_id, text, reasonId]);

async function seed() {
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [company, user, role] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "bruno", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], role]);
  }
  await run("alice", "select crm.setup_company_defaults($1)", [A]);
  await run("carla", "select crm.setup_company_defaults($1)", [B]);
}

describe("migration 023 sobre negócios que já existem", () => {
  const report = async () => (await run<{ r: { loss_reasons: unknown[] } }>("alice",
    "select crm.report_overview($1, '2000-01-01', '2100-12-31') as r", [A])).r;
  const texts = async () => ({
    deals: await rows("select id, project_type, lost_reason, lost_at, updated_at from crm.opportunities order by id"),
    passages: await rows("select id, stage_id, lost_reason, lost_at, updated_at from crm.card_passages order by id"),
  });
  let antes: { report: Awaited<ReturnType<typeof report>>; texts: Awaited<ReturnType<typeof texts>> };

  before(async () => {
    db = await createBaseDb();
    const files = crmMigrationFiles();
    const index = files.findIndex((f) => basename(f) === MIGRATION);
    for (const file of files.slice(0, index)) await db.exec(readFileSync(file, "utf8"));
    await seed();
    for (const project_type of ["Residencial", "  residencial ", "Telhado   colonial", "Telhado colonial", "  ", null]) {
      await newDeal("bruno", { project_type });
    }
    for (const reason of ["Preço alto", "preço alto", "  Preço   alto ", "Sumiu do mapa", "Adiou o projeto"]) {
      await lose("bruno", await newDeal("bruno"), reason);
    }
    antes = { report: await report(), texts: await texts() };
    for (const file of files.slice(index)) await db.exec(readFileSync(file, "utf8"));
  });

  test("relatórios e textos iguais; nenhuma data mexida", async () => {
    assert.ok(antes.report.loss_reasons.length >= 3);
    assert.deepEqual(await report(), antes.report);
    assert.deepEqual(await texts(), antes.texts);
  });

  test("todo texto vira item e o negócio passa a apontar para ele", async () => {
    const semId = await one<{ n: number }>(
      `select (select count(*) from crm.opportunities where crm.clean_text(lost_reason) <> '' and lost_reason_id is null)
            + (select count(*) from crm.card_passages where crm.clean_text(lost_reason) <> '' and lost_reason_id is null)
            + (select count(*) from crm.opportunities where crm.clean_text(project_type) <> '' and project_type_id is null) as n`);
    assert.equal(Number(semId.n), 0);
    const errados = await one<{ n: number }>(
      `select (select count(*) from crm.opportunities o join crm.loss_reasons r on r.id = o.lost_reason_id
                where r.name <> crm.clean_text(o.lost_reason))
            + (select count(*) from crm.opportunities o join crm.project_types p on p.id = o.project_type_id
                where p.name <> crm.clean_text(o.project_type)) as n`);
    assert.equal(Number(errados.n), 0);
  });

  test("mesma limpeza do relatório, sem juntar maiúsculas", async () => {
    const names = (await rows<{ name: string }>(
      "select name from crm.loss_reasons where company_id = $1 and category is null order by name", [A])).map((r) => r.name);
    assert.deepEqual([...names].sort(), ["Preço alto", "Sumiu do mapa", "preço alto"].sort());
    assert.ok(await item("project_types", "Telhado colonial"));
    assert.ok(await item("project_types", "residencial"));
    assert.ok(await item("project_types", "Residencial"));
  });

  test("empresas existentes recebem as listas e as origens novas, sem repetir", async () => {
    for (const company of [A, B]) {
      const count = async (table: string) =>
        Number((await one<{ n: number }>(`select count(*)::int as n from crm.${table} where company_id = $1`, [company])).n);
      assert.equal(await count("lead_sources"), 12);
      assert.ok(await count("loss_reasons") >= 14);
      assert.ok(await count("project_types") >= 9);
    }
    const categorias = await rows<{ category: string }>(
      "select distinct category from crm.loss_reasons where company_id = $1 and category is not null", [B]);
    assert.equal(categorias.length, 9);
  });
});

describe("Configurações: regras", () => {
  before(async () => {
    db = await createBaseDb();
    for (const file of crmMigrationFiles()) await db.exec(readFileSync(file, "utf8"));
    await seed();
  });

  describe("listas", () => {
    test("empresa nova nasce com origens, motivos com categoria e tipos", async () => {
      const total = async (sql: string) => Number((await one<{ n: number }>(sql, [A])).n);
      assert.equal(await total("select count(*)::int as n from crm.lead_sources where company_id = $1"), 12);
      assert.equal(await total("select count(*)::int as n from crm.loss_reasons where company_id = $1"), 14);
      assert.equal(await total("select count(*)::int as n from crm.project_types where company_id = $1"), 9);
      assert.equal((await item("loss_reasons", "Outro")).is_other, true);
      assert.equal((await item("loss_reasons", "Lead inválido")).category, "Desqualificado");
    });

    test("vendedor só lê: não cria, não altera e não apaga", async () => {
      for (const table of ["lead_sources", "loss_reasons", "project_types"]) {
        const list = await all("bruno", `select id from crm.${table}`);
        assert.ok(list.length > 0);
        assert.equal(await failure("bruno", `insert into crm.${table} (company_id, name) values ($1, 'Do vendedor')`, [A]), "42501");
        const changed = await all("bruno", `update crm.${table} set is_active = false returning id`);
        assert.equal(changed.length, 0);
      }
    });

    test("gerente cria, renomeia e desativa; ninguém apaga; outra empresa não vê", async () => {
      for (const table of ["lead_sources", "loss_reasons", "project_types"]) {
        const created = await run<{ id: string; name: string }>("marta",
          `insert into crm.${table} (company_id, name) values ($1, '  Item   novo ') returning id, name`, [A]);
        assert.equal(created.name, "Item novo");
        assert.equal(await failure("marta", `insert into crm.${table} (company_id, name) values ($1, 'ITEM NOVO')`, [A]),
          "duplicate_name");
        await run("marta", `update crm.${table} set name = 'Item renomeado', is_active = false where id = $1 returning id`, [created.id]);
        for (const user of ["marta", "alice"] as const) {
          assert.equal(await failure(user, `delete from crm.${table} where id = $1`, [created.id]), "42501");
        }
        assert.equal((await all("carla", `select id from crm.${table} where company_id = $1`, [A])).length, 0);
        assert.equal(await failure("carla", `insert into crm.${table} (company_id, name) values ($1, 'Invasão')`, [A]), "42501");
      }
    });

    test('nome curto e o item "Outro" são protegidos', async () => {
      assert.equal(await failure("alice", "insert into crm.loss_reasons (company_id, name) values ($1, 'ab')", [A]), "invalid_name");
      assert.equal(await failure("alice", "insert into crm.project_types (company_id, name) values ($1, '   ')", [A]), "invalid_name");
      assert.equal(await failure("alice", "insert into crm.project_types (company_id, name, is_other) values ($1, 'Falso', true)", [A]),
        "protected_item");
      const outro = await item("loss_reasons", "Outro");
      assert.equal(await failure("alice", "update crm.loss_reasons set name = 'Diversos' where id = $1", [outro.id]), "protected_item");
      assert.equal(await failure("alice", "update crm.loss_reasons set is_active = false where id = $1", [outro.id]), "protected_item");
    });

    test("tudo vai para o histórico", async () => {
      const entities = (await rows<{ entity_type: string }>(
        "select distinct entity_type from crm.audit_log where actor_id = $1", [U.marta])).map((r) => r.entity_type);
      for (const entity of ["lead_source", "loss_reason", "project_type"]) assert.ok(entities.includes(entity), entity);
    });
  });

  describe("negócios e listas", () => {
    test("o item escolhido preenche o texto, e renomear acompanha", async () => {
      const type = await item("project_types", "Residencial");
      const created = await newDeal("bruno", { project_type_id: type.id });
      assert.equal(created.project_type, "Residencial");
      await run("marta", "update crm.project_types set name = 'Casa' where id = $1 returning id", [type.id]);
      assert.equal((await deal(created.id)).project_type, "Casa");
      await run("marta", "update crm.project_types set name = 'Residencial' where id = $1 returning id", [type.id]);
    });

    test("perda pelo id, no formato novo e no antigo; o relatório usa o nome", async () => {
      const reason = await item("loss_reasons", "Financiamento negado");
      const byId = await loseById("bruno", await newDeal("bruno"), reason.id);
      assert.deepEqual([byId.lost_reason, byId.lost_reason_id], ["Financiamento negado", reason.id]);
      const byText = await lose("bruno", await newDeal("bruno"), "  financiamento   NEGADO ");
      assert.deepEqual([byText.lost_reason, byText.lost_reason_id], ["Financiamento negado", reason.id]);
      const report = await all<{ reason: string; lost_count: number }>("alice",
        "select * from crm.report_loss_reasons($1, '2000-01-01', '2100-12-31')", [A]);
      assert.equal(Number(report.find((r) => r.reason === "Financiamento negado")?.lost_count), 2);

      await run("alice", "update crm.loss_reasons set name = 'Banco negou' where id = $1 returning id", [reason.id]);
      assert.equal((await deal(byId.id)).lost_reason, "Banco negou");
      assert.equal((await one<{ lost_reason: string }>(
        "select lost_reason from crm.card_passages where opportunity_id = $1", [byId.id])).lost_reason, "Banco negou");
      const audit = await one<{ n: number }>(
        "select count(*)::int as n from crm.audit_log where entity_id = $1 and changes ? 'lost_reason_id'", [byId.id]);
      assert.ok(Number(audit.n) > 0);
    });

    test('"Outro" aceita texto livre e exige o texto', async () => {
      const outro = await item("loss_reasons", "Outro");
      const d = await newDeal("bruno");
      assert.notEqual(await failure("bruno", "select crm.move_opportunity($1, $2, $3, null, null, $4)",
        [d.id, await stage("Vendas", "lost"), d.stage_id, outro.id]), "");
      const lost = await loseById("bruno", d, outro.id, "Mudou de cidade");
      assert.deepEqual([lost.lost_reason, lost.lost_reason_id], ["Mudou de cidade", outro.id]);
      // Tela antiga com um texto que não está na lista.
      const solto = await lose("bruno", await newDeal("bruno"), "Vizinho desaconselhou");
      assert.deepEqual([solto.lost_reason, solto.lost_reason_id], ["Vizinho desaconselhou", outro.id]);
      const tipo = await newDeal("bruno", { project_type: "Carport" });
      assert.deepEqual([tipo.project_type, tipo.project_type_id], ["Carport", (await item("project_types", "Outro")).id]);
    });

    test("item desativado não entra em negócio novo, mas fica no antigo", async () => {
      const type = await item("project_types", "Industrial");
      const antigo = await newDeal("bruno", { project_type_id: type.id });
      await run("marta", "update crm.project_types set is_active = false where id = $1 returning id", [type.id]);
      assert.equal((await deal(antigo.id)).project_type, "Industrial");
      await run("bruno", "update crm.opportunities set title = 'Outro título' where id = $1 returning id", [antigo.id]);
      assert.equal(await failure("bruno", "select crm.create_opportunity($1, null, $2, $3)",
        [A, JSON.stringify({ name: "Recusado", client_type: "pf" }), JSON.stringify({ title: "Obra recusada", project_type_id: type.id })]),
        "inactive_item");
    });

    test("item de outra empresa é recusado", async () => {
      const alheio = await item("project_types", "Comercial", B);
      assert.equal(await failure("bruno", "select crm.create_opportunity($1, null, $2, $3)",
        [A, JSON.stringify({ name: "Recusado", client_type: "pf" }), JSON.stringify({ title: "Obra recusada", project_type_id: alheio.id })]),
        "invalid_item");
    });

    test("voltar para uma etapa aberta limpa o motivo; o quadro mostra os ids", async () => {
      const type = await item("project_types", "Comercial");
      const reason = await item("loss_reasons", "Parou de responder");
      const d = await loseById("bruno", await newDeal("bruno", { project_type_id: type.id }), reason.id);
      const card = await run<{ lost_reason_id: string; project_type_id: string }>("bruno",
        "select lost_reason_id, project_type_id from crm.card_board where id = $1", [d.id]);
      assert.deepEqual(card, { lost_reason_id: reason.id, project_type_id: type.id });
      const back = await run<Deal>("alice", "select * from crm.move_opportunity($1, $2, $3)",
        [d.id, await stage("Vendas", "open"), await stage("Vendas", "lost")]);
      assert.deepEqual([back.lost_reason, back.lost_reason_id], [null, null]);
    });

    test("perda num segundo funil guarda o id na passagem, sem mexer no card", async () => {
      const lostFunnel = await one<{ name: string; id: string }>(
        `select p.name, p.id from crm.pipelines p join crm.pipeline_stages s on s.pipeline_id = p.id
          where p.company_id = $1 and not p.is_sales and s.stage_type = 'lost' limit 1`, [A])
        ?? await one<{ name: string; id: string }>(
          "select name, id from crm.pipelines where company_id = $1 and name = 'SDR'", [A]);
      if (!(await one("select 1 from crm.pipeline_stages where pipeline_id = $1 and stage_type = 'lost'", [lostFunnel.id]))) {
        await db.query(
          "insert into crm.pipeline_stages (company_id, pipeline_id, name, position, stage_type) values ($1, $2, 'Perdido', 99, 'lost')",
          [A, lostFunnel.id]);
      }
      const d = await newDeal("bruno");
      await run("marta", "select crm.enviar_para_outro_funil($1, $2, $3)", [d.id, lostFunnel.id, U.bruno]);
      const passage = () => one<{ stage_id: string; lost_reason: string | null; lost_reason_id: string | null }>(
        "select * from crm.card_passages where opportunity_id = $1 and pipeline_id = $2", [d.id, lostFunnel.id]);
      const reason = await item("loss_reasons", "Não era quem decide");
      await run("marta", "select crm.move_opportunity($1, $2, $3, null, null, $4)",
        [d.id, await stage(lostFunnel.name, "lost"), (await passage()).stage_id, reason.id]);
      assert.deepEqual([(await passage()).lost_reason, (await passage()).lost_reason_id], [reason.name, reason.id]);
      assert.equal((await deal(d.id)).lost_reason_id, null);
    });
  });

  describe("dados da empresa e logo", () => {
    const save = (user: User, column: string, value: string, company = A) => failure(user,
      `insert into crm.company_profiles (company_id, ${column}) values ($1, $2)
       on conflict (company_id) do update set ${column} = excluded.${column} returning company_id`, [company, value]);

    test("admin grava e o banco limpa; todos da empresa leem", async () => {
      const saved = await run<Record<string, string>>("alice",
        `insert into crm.company_profiles (company_id, legal_name, cnpj, phone, postal_code, state, email, instagram)
         values ($1, '  Empresa A Ltda ', '11.222.333/0001-81', '(85) 99999-0000', '60000-000', 'ce', ' Oi@A.com.br ', '@empresaa')
         returning *`, [A]);
      assert.deepEqual(
        [saved.legal_name, saved.cnpj, saved.phone, saved.postal_code, saved.state, saved.email, saved.timezone],
        ["Empresa A Ltda", "11222333000181", "85999990000", "60000000", "CE", "oi@a.com.br", "America/Fortaleza"]);
      assert.equal((await all("bruno", "select * from crm.company_profiles")).length, 1);
      assert.equal((await all("carla", "select * from crm.company_profiles")).length, 0);
      assert.equal(await save("alice", "cnpj", "12.ABC.345/01DE-35"), "");
      assert.ok(await one("select 1 from crm.audit_log where entity_type = 'company_profile' and actor_id = $1", [U.alice]));
    });

    test("gerente e vendedor não gravam; admin de outra empresa também não", async () => {
      for (const user of ["marta", "bruno", "carla"] as const) {
        assert.equal(await save(user, "legal_name", "Invasor"), "42501", user);
        assert.equal((await all(user, "update crm.company_profiles set legal_name = 'Invasor' where company_id = $1 returning id", [A])).length, 0);
      }
      assert.equal(await failure("alice", "delete from crm.company_profiles where company_id = $1", [A]), "42501");
    });

    test("cada campo inválido tem o seu hint", async () => {
      const cases: [string, string, string][] = [
        ["cnpj", "11.222.333/0001-82", "invalid_cnpj"], ["cnpj", "123.456.789-09", "invalid_cnpj"],
        ["email", "sem-arroba", "invalid_email"], ["phone", "9999", "invalid_phone"],
        ["phone", "85 9999-ABCD", "invalid_phone"], ["postal_code", "123", "invalid_postal_code"],
        ["state", "Ceará", "invalid_state"], ["website", "javascript:alert(1)", "invalid_website"],
        ["facebook", "javascript:alert(1)", "invalid_social"], ["timezone", "America/Sao_Paulo", "invalid_timezone"],
        ["logo_path", `${B}/logo.png`, "invalid_logo_path"], ["logo_path", `${A}/../x.png`, "invalid_logo_path"],
      ];
      for (const [column, value, hint] of cases) assert.equal(await save("alice", column, value), hint, `${column}=${value}`);
      assert.equal(await save("alice", "logo_path", `${A}/logo-1.png`), "");
      assert.equal(await save("alice", "website", "www.empresaa.com.br"), "");
    });

    test("logo: só o admin da empresa envia, na própria pasta, e ninguém lista", async () => {
      const bucket = await one<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(
        "select * from storage.buckets where id = $1", [BUCKET]);
      assert.deepEqual([bucket.public, Number(bucket.file_size_limit), bucket.allowed_mime_types],
        [true, 1048576, ["image/png", "image/jpeg", "image/webp"]]);
      const upload = (user: User, name: string) =>
        failure(user, "insert into storage.objects (bucket_id, name) values ($1, $2)", [BUCKET, name]);
      assert.equal(await upload("alice", `${A}/logo-1.png`), "");
      assert.equal(await upload("marta", `${A}/logo-2.png`), "42501");
      assert.equal(await upload("bruno", `${A}/logo-3.png`), "42501");
      assert.equal(await upload("carla", `${A}/logo-4.png`), "42501");
      assert.equal(await upload("alice", "solto.png"), "42501");
      assert.equal((await all("alice", "select * from storage.objects")).length, 0);
    });
  });

  describe("minha conta", () => {
    const account = (user: User) => run<{ full_name: string; can_change_password: boolean }>(user,
      "select * from crm.my_account($1)", [A]);

    test("troca o próprio nome, só o próprio", async () => {
      await run("bruno", "select crm.update_my_name($1, '  Bruno   da Silva ')", [A]);
      assert.equal((await account("bruno")).full_name, "Bruno da Silva");
      assert.equal((await account("marta")).full_name, "marta");
      assert.equal(await failure("bruno", "select crm.update_my_name($1, 'B')", [A]), "invalid_name");
      assert.equal(await failure("carla", "select crm.update_my_name($1, 'Invasora')", [A]), "42501");
      assert.equal(await account("carla"), undefined);
    });

    test("senha só para conta criada pelo CRM e fora do Lion Systems", async () => {
      assert.equal((await account("bruno")).can_change_password, false);
      await db.query("insert into crm.member_accounts (user_id, company_id) values ($1, $2)", [U.bruno, A]);
      assert.equal((await account("bruno")).can_change_password, true);
      await db.query("insert into public.user_companies (user_id, company_id) values ($1, $2)", [U.bruno, A]);
      assert.equal((await account("bruno")).can_change_password, false);
    });

    test("visitante não chama nada", async () => {
      for (const sql of [`select * from crm.my_account('${A}')`, `select crm.update_my_name('${A}', 'Anônimo')`,
        "select * from crm.loss_reasons", "select * from crm.company_profiles"]) {
        await assert.rejects(asUser(db, null, () => db.query(sql), "anon"), /permission denied/);
      }
    });
  });
});
