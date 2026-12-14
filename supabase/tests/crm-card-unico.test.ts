/**
 * Fase 08.1a (PLANO): card único em vários funis (migration 021). Cada regra é
 * conferida no banco, inclusive a tentativa de quem não pode. As disputas de
 * verdade (duas conexões) ficam nos testes remotos.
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
  bia: "00000000-0000-4000-8000-0000000b1a00",   // vendedora da A
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
} as const;
type User = keyof typeof U;

type Deal = { id: string; client_id: string; pipeline_id: string; stage_id: string; owner_id: string | null };
type Passage = {
  id: string; pipeline_id: string; stage_id: string; responsible_id: string | null;
  won_at: string | null; lost_at: string | null; lost_reason: string | null; removed_at: string | null;
};

let db: PGlite;
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await one<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).n);
const run = <T = Record<string, unknown>>(user: User, sql: string, params: unknown[] = []) =>
  as(user, () => one<T>(sql, params));
/** Mensagem e hint do erro ("" quando passou). */
async function failure(user: User, sql: string, params: unknown[] = []) {
  try {
    await run(user, sql, params);
    return { message: "", hint: "" };
  } catch (error) {
    const e = error as { message: string; hint?: string };
    return { message: e.message, hint: e.hint ?? "" };
  }
}

const funnel = async (name: string, company = A) =>
  (await one<{ id: string }>("select id from crm.pipelines where company_id = $1 and name = $2", [company, name])).id;
const stage = async (funnelName: string, name: string) =>
  (await one<{ id: string }>(
    "select s.id from crm.pipeline_stages s join crm.pipelines p on p.id = s.pipeline_id where p.company_id = $1 and p.name = $2 and s.name = $3",
    [A, funnelName, name])).id;
const role = async (name: string) =>
  (await one<{ id: string }>("select id from crm.card_role_types where company_id = $1 and name = $2", [A, name])).id;

let n = 0;
const newDeal = (user: User, extra: Record<string, unknown> = {}) =>
  run<Deal>(user, "select * from crm.create_opportunity($1, null, $2, $3)",
    [A, JSON.stringify({ name: `Cliente ${++n}`, client_type: "pf" }), JSON.stringify({ title: `Obra ${n}`, ...extra })]);
const passage = async (dealId: string, funnelName: string) => one<Passage>(
  "select t.* from crm.card_passages t join crm.pipelines p on p.id = t.pipeline_id where t.opportunity_id = $1 and p.name = $2 and t.removed_at is null",
  [dealId, funnelName]);
const funnelsOf = async (dealId: string) => (await rows<{ name: string }>(
  "select p.name from crm.card_passages t join crm.pipelines p on p.id = t.pipeline_id where t.opportunity_id = $1 and t.removed_at is null order by p.position",
  [dealId])).map((r) => r.name);
/** Move o card de um funil, da etapa atual para a coluna pedida. */
const move = async (user: User, dealId: string, funnelName: string, to: string, lostReason: string | null = null) =>
  run(user, "select * from crm.move_opportunity($1, $2, $3, $4)",
    [dealId, await stage(funnelName, to), (await passage(dealId, funnelName)).stage_id, lostReason]);
const sees = (user: User, dealId: string) =>
  as(user, () => count("select 1 from crm.opportunities where id = $1", [dealId]));

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [company, user, userRole] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"],
    [A, "bruno", "seller"], [A, "beto", "seller"], [A, "bia", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], userRole]);
  }
  await run("alice", "select crm.setup_company_defaults($1)", [A]);
  await run("carla", "select crm.setup_company_defaults($1)", [B]);
});

describe("o que já vem configurado", () => {
  test("8 papéis, papel do setor por funil e a sequência de partida", async () => {
    assert.deepEqual((await rows<{ name: string; is_owner: boolean }>(
      "select name, is_owner from crm.card_role_types where company_id = $1 order by position", [A])).map((r) => r.name),
      ["Vendedor", "SDR", "Técnico", "Projetista", "Instalador", "Pós-venda", "Financeiro", "Compras"]);
    assert.deepEqual((await rows<{ p: string; r: string }>(
      `select p.name as p, t.name as r from crm.pipelines p join crm.card_role_types t on t.id = p.sector_role_id
        where p.company_id = $1 order by p.position`, [A])).map((x) => `${x.p}:${x.r}`),
      ["Vendas:Vendedor", "SDR:SDR", "Projetos:Projetista", "Compras:Compras", "Instalação:Instalador",
        "Financeiro:Financeiro", "Pós-venda:Pós-venda"]);
    assert.deepEqual((await rows<{ x: string }>(
      `select f.name || '>' || t.name as x from crm.pipeline_sequences q
         join crm.pipelines f on f.id = q.from_pipeline_id join crm.pipelines t on t.id = q.to_pipeline_id
        where q.company_id = $1 order by 1`, [A])).map((r) => r.x),
      ["Instalação>Pós-venda", "SDR>Vendas", "Vendas>Compras", "Vendas>Financeiro", "Vendas>Instalação", "Vendas>Projetos"]);
    await run("alice", "select crm.setup_company_defaults($1)", [A]);
    assert.equal(await count("select 1 from crm.pipeline_sequences where company_id = $1", [A]), 6);
  });
});

describe("sequência entre funis", () => {
  test("SDR → Vendas → Financeiro, Projetos, Compras e Instalação → Pós-venda, sem cópia e sem repetir", async () => {
    const d = await newDeal("bruno", { pipeline_id: await funnel("SDR"), estimated_value: "1000" });
    const cards = await count("select 1 from crm.opportunities");
    assert.deepEqual(await funnelsOf(d.id), ["SDR"]);
    assert.equal((await passage(d.id, "SDR")).responsible_id, U.bruno);
    await move("bruno", d.id, "SDR", "Concluído");
    assert.deepEqual(await funnelsOf(d.id), ["Vendas", "SDR"]);
    await move("bruno", d.id, "Vendas", "Venda ganha");
    assert.deepEqual(await funnelsOf(d.id), ["Vendas", "SDR", "Projetos", "Compras", "Instalação", "Financeiro"]);
    for (const name of ["Projetos", "Compras", "Instalação", "Financeiro"]) {
      const p = await passage(d.id, name);
      assert.equal(p.stage_id, await stage(name, "A fazer"), name);
      assert.equal(p.responsible_id, null, `${name}: papel vazio = sem responsável`);
    }
    // Voltar e ganhar de novo não duplica nada.
    await move("bruno", d.id, "Vendas", "Negociação");
    await move("bruno", d.id, "Vendas", "Venda ganha");
    assert.equal(await count("select 1 from crm.card_passages where opportunity_id = $1", [d.id]), 6);

    await move("marta", d.id, "Instalação", "Concluído");
    assert.ok((await funnelsOf(d.id)).includes("Pós-venda"));
    assert.equal(await count("select 1 from crm.opportunities"), cards, "nenhuma cópia");
    assert.equal(await count("select 1 from crm.audit_log where entity_id = $1 and action = 'passage_opened'", [d.id]), 6);
    assert.equal(await count("select 1 from crm.audit_log where entity_id = $1 and action = 'stage_changed'", [d.id]), 5);
  });

  test("regra por coluna escolhida, destino desativado é pulado e só o admin mexe", async () => {
    const [projetos, compras, financeiro] = [await funnel("Projetos"), await funnel("Compras"), await funnel("Financeiro")];
    const doing = await stage("Projetos", "Em andamento");
    for (const user of ["marta", "sara", "bruno", "carla"] as const) {
      assert.match((await failure(user, "select crm.create_sequence_rule($1, $2)", [projetos, compras])).message,
        /Só o administrador|não encontrad/, user);
      assert.match((await failure(user, "insert into crm.pipeline_sequences (company_id, from_pipeline_id, to_pipeline_id) values ($1, $2, $3)",
        [A, projetos, compras])).message, /permission denied/, user);
    }
    const rule = await run<{ id: string }>("alice", "select * from crm.create_sequence_rule($1, $2, $3)", [projetos, financeiro, doing]);
    assert.equal((await failure("alice", "select crm.create_sequence_rule($1, $2, $3)", [projetos, financeiro, doing])).hint,
      "duplicate_name");
    const d = await newDeal("bruno", { pipeline_id: projetos });
    await move("bruno", d.id, "Projetos", "Em andamento");
    assert.deepEqual(await funnelsOf(d.id), ["Projetos", "Financeiro"]);

    await run("alice", "select crm.update_sequence_rule($1, $2, $3, null)", [rule.id, projetos, compras]);
    await run("alice", "select crm.set_pipeline_active($1, false)", [compras]);
    await move("bruno", d.id, "Projetos", "Concluído");
    assert.deepEqual(await funnelsOf(d.id), ["Projetos", "Financeiro"], "destino desativado não abre");
    await run("alice", "select crm.set_pipeline_active($1, true)", [compras]);
    await run("alice", "select crm.delete_sequence_rule($1)", [rule.id]);
    assert.equal(await count("select 1 from crm.pipeline_sequences where id = $1", [rule.id]), 0);
    assert.equal(await count("select 1 from crm.audit_log where entity_type = 'pipeline_sequence' and entity_id = $1", [rule.id]), 3);
  });

  test("laço e funil desativado são recusados", async () => {
    const [vendas, sdr, posVenda, instalacao] =
      [await funnel("Vendas"), await funnel("SDR"), await funnel("Pós-venda"), await funnel("Instalação")];
    const sql = "select crm.create_sequence_rule($1, $2)";
    assert.equal((await failure("alice", sql, [vendas, sdr])).hint, "sequence_loop", "volta direta");
    assert.equal((await failure("alice", sql, [posVenda, sdr])).hint, "sequence_loop", "volta por três funis");
    assert.equal((await failure("alice", sql, [sdr, sdr])).hint, "sequence_loop", "para si mesmo");
    const rule = await one<{ id: string }>(
      "select id from crm.pipeline_sequences where from_pipeline_id = $1 and to_pipeline_id = $2", [instalacao, posVenda]);
    assert.equal((await failure("alice", "select crm.update_sequence_rule($1, $2, $3)", [rule.id, instalacao, sdr])).hint,
      "sequence_loop", "editar também");
    await run("alice", "select crm.set_pipeline_active($1, false)", [posVenda]);
    assert.equal((await failure("alice", sql, [await funnel("Financeiro"), posVenda])).hint, "pipeline_inactive");
    await run("alice", "select crm.set_pipeline_active($1, true)", [posVenda]);
    assert.match((await failure("alice", sql, [sdr, await funnel("SDR", B)])).message, /não encontrad/);
  });
});

describe("mover a passagem", () => {
  test("só o responsável, gerente e admin; só no mesmo funil; trava contra disputa", async () => {
    const d = await newDeal("bruno");
    const projetos = await funnel("Projetos");
    await run("bruno", "select crm.enviar_para_outro_funil($1, $2)", [d.id, projetos]);
    const [todo, doing, done] = [await stage("Projetos", "A fazer"), await stage("Projetos", "Em andamento"),
      await stage("Projetos", "Concluído")];
    const sql = "select * from crm.move_opportunity($1, $2, $3)";
    assert.equal((await failure("bruno", sql, [d.id, doing, todo])).hint, "not_responsible", "o dono não move outro setor");
    assert.equal((await failure("beto", sql, [d.id, doing, todo])).message, "Oportunidade não encontrada");

    await run("sara", "select crm.set_card_role($1, $2, $3)", [d.id, await role("Projetista"), U.beto]);
    const moved = await run<Deal>("beto", sql, [d.id, doing, todo]);
    assert.deepEqual([moved.pipeline_id, moved.stage_id], [projetos, doing], "devolve a etapa do funil movido");
    assert.equal((await one<Deal>("select * from crm.opportunities where id = $1", [d.id])).stage_id, d.stage_id, "Vendas não muda");
    assert.equal((await failure("beto", sql, [d.id, done, todo])).hint, "stage_conflict");
    assert.equal((await failure("alice", sql, [d.id, await stage("Vendas", "Negociação"), doing])).hint, "cross_pipeline");
    assert.equal((await failure("beto", sql, [d.id, await stage("Vendas", "Negociação"), d.stage_id])).hint, "not_responsible");
    assert.match((await failure("beto", sql, [d.id, await stage("Projetos", "Perdido/Cancelado"), doing])).message, /motivo/);
    await move("beto", d.id, "Projetos", "Concluído");
    assert.ok((await passage(d.id, "Projetos")).won_at);
    await move("beto", d.id, "Projetos", "Perdido/Cancelado", "Desistiu");
    const p = await passage(d.id, "Projetos");
    assert.deepEqual([p.won_at, p.lost_reason, Boolean(p.lost_at)], [null, "Desistiu", true]);
    await move("marta", d.id, "Projetos", "A fazer");
  });

  test("escrita direta na etapa: quem não é responsável pelo funil é barrado", async () => {
    const d = await newDeal("bruno", { pipeline_id: await funnel("Projetos") });
    await run("marta", "select crm.set_card_role($1, $2, $3)", [d.id, await role("Projetista"), U.beto]);
    const doing = await stage("Projetos", "Em andamento");
    assert.equal((await failure("bruno", "update crm.opportunities set stage_id = $2 where id = $1", [d.id, doing])).hint,
      "not_responsible");
    await move("beto", d.id, "Projetos", "Em andamento");
    assert.equal((await passage(d.id, "Projetos")).stage_id, doing);
  });

  test("tirar de um funil: só a gestão; o de origem não sai; depois pode abrir de novo", async () => {
    const d = await newDeal("bruno");
    const compras = await funnel("Compras");
    const first = await run<Passage>("bruno", "select * from crm.enviar_para_outro_funil($1, $2)", [d.id, compras]);
    const sql = "select crm.remove_passage($1)";
    assert.equal((await failure("bruno", sql, [first.id])).hint, "not_responsible");
    assert.equal((await failure("marta", sql, [(await passage(d.id, "Vendas")).id])).hint, "home_passage");
    await run("marta", sql, [first.id]);
    assert.deepEqual(await funnelsOf(d.id), ["Vendas"]);
    await run("bruno", "select crm.enviar_para_outro_funil($1, $2)", [d.id, compras]);
    assert.deepEqual(await funnelsOf(d.id), ["Vendas", "Compras"]);
    assert.equal(await count("select 1 from crm.audit_log where entity_id = $1 and action = 'passage_removed'", [d.id]), 1);
  });
});

describe("papéis e quem vê o card", () => {
  test("quem tem papel vê o card inteiro; quem perde deixa de ver", async () => {
    const d = await newDeal("bruno");
    await run("bruno", "insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1, $2, $3, 'Telhado cerâmico') returning id",
      [A, d.id, d.client_id]);
    const tecnico = await role("Técnico");
    assert.equal(await sees("beto", d.id), 0);
    await run("sara", "select crm.set_card_role($1, $2, $3)", [d.id, tecnico, U.beto]);
    const view = () => as("beto", async () => [
      await count("select 1 from crm.opportunities where id = $1", [d.id]),
      await count("select 1 from crm.clients where id = $1", [d.client_id]),
      await count("select 1 from crm.notes where opportunity_id = $1", [d.id]),
      await count("select 1 from crm.card_passages where opportunity_id = $1", [d.id]),
      await count("select 1 from crm.card_board where id = $1", [d.id]),
      await count("select 1 from crm.card_roles where opportunity_id = $1", [d.id]),
      await count("select 1 from crm.card_timeline($1)", [d.id]),
    ]);
    assert.deepEqual(await view(), [1, 1, 1, 1, 1, 1, 2]);
    // Vê e registra, mas não edita o negócio nem o cliente.
    await run("beto", "insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at) values ($1, $2, $3, 'technical_visit', 'Vistoria', now()) returning id",
      [A, d.id, d.client_id]);
    for (const sql of ["update crm.opportunities set title = 'x' where id = $1", "update crm.clients set name = 'x' where id = $2"]) {
      assert.equal(await as("beto", async () => (await db.query(sql.replace("$2", "$1"), [sql.includes("$2") ? d.client_id : d.id])).affectedRows), 0, sql);
    }
    // Nem abre outro negócio para o cliente só por ver o card.
    assert.match((await failure("beto", "select crm.create_opportunity($1, $2, null, $3)",
      [A, d.client_id, JSON.stringify({ title: "Meu" })])).message, /não encontrad/i);

    await run("marta", "select crm.set_card_role($1, $2, null)", [d.id, tecnico]);
    // Sem papel, some tudo (a tarefa aberta dele passa para quem fica no card).
    assert.deepEqual(await view(), [0, 0, 0, 0, 0, 0, 0]);
    assert.equal(await count("select 1 from crm.audit_log where entity_id = $1 and action = 'role_changed'", [d.id]), 2);
  });

  test("1 pessoa por papel; o papel do setor define o responsável; vendedor não troca", async () => {
    const d = await newDeal("bruno");
    await run("bruno", "select crm.enviar_para_outro_funil($1, $2)", [d.id, await funnel("Instalação")]);
    const instalador = await role("Instalador");
    assert.equal((await failure("bruno", "select crm.set_card_role($1, $2, $3)", [d.id, instalador, U.bruno])).hint,
      "transfer_not_allowed");
    await run("marta", "select crm.set_card_role($1, $2, $3)", [d.id, instalador, U.beto]);
    assert.equal((await passage(d.id, "Instalação")).responsible_id, U.beto);
    await run("marta", "select crm.set_card_role($1, $2, $3)", [d.id, instalador, U.bia]);
    assert.equal((await passage(d.id, "Instalação")).responsible_id, U.bia);
    assert.equal(await count("select 1 from crm.card_roles where opportunity_id = $1 and role_id = $2", [d.id, instalador]), 1);
    assert.equal(await sees("beto", d.id), 0);

    const id = (await passage(d.id, "Instalação")).id;
    assert.equal((await failure("bruno", "select crm.set_passage_responsible($1, $2)", [id, U.bruno])).hint, "transfer_not_allowed");
    await run("sara", "select crm.set_passage_responsible($1, $2)", [id, U.beto]);
    assert.equal(await count("select 1 from crm.card_roles where opportunity_id = $1 and role_id = $2 and user_id = $3",
      [d.id, instalador, U.beto]), 1, "o papel acompanha");
    assert.match((await failure("marta", "select crm.set_card_role($1, $2, $3)", [d.id, instalador, U.carla])).message, /membro/);
  });

  test("o papel Vendedor é o dono do negócio; tarefas de quem continua no card não mudam de mão", async () => {
    const d = await newDeal("bruno", { pipeline_id: await funnel("SDR") });
    const task = (user: User, title: string) => run<{ id: string }>(user,
      "insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at) values ($1, $2, $3, 'call', $4, now()) returning id",
      [A, d.id, d.client_id, title]);
    await task("bruno", "do SDR");
    await run("marta", "select crm.set_card_role($1, $2, $3)", [d.id, await role("Vendedor"), U.beto]);
    assert.equal((await one<Deal>("select * from crm.opportunities where id = $1", [d.id])).owner_id, U.beto);
    assert.equal((await passage(d.id, "SDR")).responsible_id, U.bruno, "o SDR continua no papel");
    assert.equal(await sees("bruno", d.id), 1);
    assert.equal(await count("select 1 from crm.activities where opportunity_id = $1 and owner_id = $2", [d.id, U.bruno]), 1);
  });

  test("só o administrador mexe nos papéis e no papel do setor", async () => {
    const projetos = await funnel("Projetos");
    const projetista = await role("Projetista");
    for (const user of ["marta", "sara", "bruno", "carla"] as const) {
      for (const [sql, params] of [
        ["select crm.create_card_role($1, 'Intruso')", [A]],
        ["select crm.rename_card_role($1, 'Intruso')", [projetista]],
        ["select crm.set_card_role_active($1, false)", [projetista]],
        ["select crm.set_pipeline_sector_role($1)", [projetos]],
      ] as [string, unknown[]][]) {
        assert.match((await failure(user, sql, params)).message, /Só o administrador|não encontrad/, `${user}: ${sql}`);
      }
      assert.match((await failure(user, "insert into crm.card_role_types (company_id, name) values ($1, 'x')", [A])).message,
        /permission denied/, user);
    }
    const created = await run<{ id: string }>("alice", "select * from crm.create_card_role($1, ' Engenheiro ')", [A]);
    assert.equal((await failure("alice", "select crm.create_card_role($1, 'engenheiro')", [A])).hint, "duplicate_name");
    await run("alice", "select crm.rename_card_role($1, 'Engenharia')", [created.id]);
    await run("alice", "select crm.set_card_role_active($1, false)", [created.id]);
    const d = await newDeal("bruno");
    assert.equal((await failure("marta", "select crm.set_card_role($1, $2, $3)", [d.id, created.id, U.beto])).hint, "role_inactive");
    assert.equal((await failure("alice", "select crm.set_card_role_active($1, false)", [projetista])).hint, "role_in_use");
    assert.equal((await failure("alice", "select crm.set_card_role_active($1, false)", [await role("Vendedor")])).hint, "owner_role");
    assert.ok(await count("select 1 from crm.audit_log where entity_type = 'card_role_type' and entity_id = $1", [created.id]) >= 3);
    await run("alice", "select crm.set_pipeline_sector_role($1, null)", [projetos]);
    const p = await run<Passage>("bruno", "select * from crm.enviar_para_outro_funil($1, $2)", [d.id, projetos]);
    assert.equal(p.responsible_id, U.bruno, "sem papel do setor, fica com o dono");
    await run("alice", "select crm.set_pipeline_sector_role($1, $2)", [projetos, projetista]);
  });
});

describe("linha do tempo e números", () => {
  test("atividades, notas e movimentações juntas, com funil, filtro por tipo e por funil", async () => {
    const d = await newDeal("bruno");
    const [vendas, compras] = [await funnel("Vendas"), await funnel("Compras")];
    await run("bruno", "select crm.enviar_para_outro_funil($1, $2)", [d.id, compras]);
    await run("bruno", "insert into crm.activities (company_id, opportunity_id, client_id, pipeline_id, activity_type, title, due_at) values ($1, $2, $3, $4, 'call', 'Cotar', now()) returning id",
      [A, d.id, d.client_id, compras]);
    await run("bruno", "insert into crm.notes (company_id, opportunity_id, client_id, body) values ($1, $2, $3, 'Sem pressa') returning id",
      [A, d.id, d.client_id]);
    await move("marta", d.id, "Compras", "Em andamento");
    const items = (types: string[] | null, pipelineId: string | null) => as("bruno", () =>
      rows<{ type: string; pipeline_name: string; author_id: string; occurred_at: string }>(
        "select * from crm.card_timeline($1, $2, $3)", [d.id, types, pipelineId]));
    const all = await items(null, null);
    assert.deepEqual(all.map((i) => i.type).sort(), ["call", "movement", "movement", "movement", "note"]);
    assert.ok(all.every((i) => i.author_id && i.occurred_at && i.pipeline_name));
    assert.deepEqual((await items(["note"], null)).map((i) => [i.type, i.pipeline_name]), [["note", "Vendas"]]);
    assert.deepEqual((await items(null, compras)).map((i) => i.type).sort(), ["call", "movement", "movement"]);
    assert.deepEqual((await items(["movement"], vendas)).map((i) => i.pipeline_name), ["Vendas"]);
    assert.equal((await failure("bruno",
      "insert into crm.notes (company_id, opportunity_id, client_id, pipeline_id, body) values ($1, $2, $3, $4, 'x')",
      [A, d.id, d.client_id, await funnel("Financeiro")])).hint, "not_in_pipeline");
    assert.equal(await as("beto", () => count("select 1 from crm.card_timeline($1)", [d.id])), 0);
  });

  test("participar de um card não soma o negócio do colega nos números do vendedor", async () => {
    const overview = (user: User) => run<{ r: { now: { open_count: number } } }>(user,
      "select crm.report_overview($1, '2000-01-01', '2100-12-31') as r", [A]).then((x) => x.r.now.open_count);
    const [antes, gestor] = [await overview("bia"), await overview("alice")];
    const d = await newDeal("bruno", { estimated_value: "900" });
    await run("marta", "select crm.set_card_role($1, $2, $3)", [d.id, await role("Técnico"), U.bia]);
    assert.equal(await sees("bia", d.id), 1);
    assert.equal(await overview("bia"), antes);
    assert.equal(await overview("alice"), gestor + 1);
  });

  test("ninguém pergunta pela participação de outra pessoa num card", async () => {
    assert.match((await errorOf(run("bruno", "select crm.user_in_card($1, $2)", [A, U.bia]))) ?? "", /permission denied/);
  });

  test("visitante não executa nada", async () => {
    for (const sql of [
      `select crm.set_card_role('${A}', '${A}')`, `select crm.create_sequence_rule('${A}', '${A}')`,
      `select crm.card_timeline('${A}')`, `select crm.remove_passage('${A}')`, "select 1 from crm.card_board",
      "select 1 from crm.card_passages",
    ]) {
      assert.match((await errorOf(asUser(db, null, () => db.query(sql), "anon"))) ?? "", /permission denied/, sql);
    }
  });
});
