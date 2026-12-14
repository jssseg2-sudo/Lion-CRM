/**
 * Fase 08a (PLANO 6d): vários funis com colunas próprias (migration 019).
 * Cada regra é conferida no banco, inclusive a tentativa de quem não pode.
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
  carla: "00000000-0000-4000-8000-0000000ca71a", // admin da B
} as const;
type User = keyof typeof U;

type Pipeline = { id: string; name: string; position: number; is_active: boolean; is_sales: boolean; stalled_days: number | null };
type Stage = { id: string; name: string; position: number; stage_type: string; stage_key: string | null; is_active: boolean; color: string | null };
type Deal = {
  id: string; client_id: string; pipeline_id: string; stage_id: string; owner_id: string | null;
  title: string; origin_opportunity_id: string | null;
};

let db: PGlite;
const as = <T>(user: User, fn: () => Promise<T>) => asUser(db, { sub: U[user] }, fn);
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await one<{ n: number }>(`select count(*)::int as n from (${sql}) x`, params)).n);
/** Chama como o usuário e devolve a primeira linha. */
const run = <T = Record<string, unknown>>(user: User, sql: string, params: unknown[] = []) =>
  as(user, () => one<T>(sql, params));
/** Chama como o usuário e devolve a mensagem de erro. */
const denied = async (user: User, sql: string, params: unknown[] = []) =>
  (await as(user, () => errorOf(db.query(sql, params)))) ?? "(passou sem erro)";

const pipeline = (name: string, company = A) =>
  one<Pipeline>("select * from crm.pipelines where company_id = $1 and name = $2", [company, name]);
const stages = (pipelineId: string) =>
  rows<Stage>("select * from crm.pipeline_stages where pipeline_id = $1 order by position", [pipelineId]);
const stageNames = async (pipelineId: string) => (await stages(pipelineId)).map((s) => s.name);
const stageByName = async (pipelineId: string, name: string) => (await stages(pipelineId)).find((s) => s.name === name)!;
const deal = (id: string) => one<Deal & Record<string, unknown>>("select * from crm.opportunities where id = $1", [id]);

/** Cria um negócio com cliente novo, como a tela faz. */
const newDeal = (user: User, title: string, extra: Record<string, unknown> = {}) =>
  run<Deal>(user, "select * from crm.create_opportunity($1, null, $2, $3)",
    [A, JSON.stringify({ name: `Cliente ${title}`, client_type: "pf" }), JSON.stringify({ title, ...extra })]);

const send = (user: User, dealId: string, pipelineId: string, owner: string | null = null) =>
  run<Deal>(user, "select * from crm.enviar_para_outro_funil($1, $2, $3)", [dealId, pipelineId, owner]);

let vendas: Pipeline;
let projetos: Pipeline;

before(async () => {
  db = await createBaseDb();
  await applyCrmMigrations(db);
  await db.exec(`insert into public.companies (id, name) values ('${A}', 'Empresa A'), ('${B}', 'Empresa B')`);
  for (const [name, id] of Object.entries(U)) {
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)",
      [id, `${name}@teste.local`, JSON.stringify({ full_name: name })]);
  }
  for (const [company, user, role] of [
    [A, "alice", "admin"], [A, "marta", "manager"], [A, "sara", "supervisor"],
    [A, "bruno", "seller"], [A, "beto", "seller"], [B, "carla", "admin"],
  ] as const) {
    await db.query("insert into crm.members (company_id, user_id, commercial_role) values ($1, $2, $3)", [company, U[user], role]);
  }
  await run("alice", "select crm.setup_company_defaults($1)", [A]);
  await run("carla", "select crm.setup_company_defaults($1)", [B]);
  vendas = await pipeline("Vendas");
  projetos = await pipeline("Projetos");
});

describe("funis que já vêm prontos", () => {
  test("Vendas, SDR, Projetos, Compras e Instalação, nessa ordem", async () => {
    const list = await rows<Pipeline>("select * from crm.pipelines where company_id = $1 order by position", [A]);
    assert.deepEqual(list.map((p) => [p.name, p.is_sales, p.is_active]), [
      ["Vendas", true, true], ["SDR", false, true], ["Projetos", false, true],
      ["Compras", false, true], ["Instalação", false, true],
    ]);
    assert.equal((await stages(vendas.id)).length, 9);
    for (const p of list.slice(1)) {
      assert.deepEqual((await stages(p.id)).map((s) => [s.name, s.stage_type]), [
        ["A fazer", "open"], ["Em andamento", "open"], ["Concluído", "won"], ["Perdido/Cancelado", "lost"],
      ], p.name);
    }
  });

  test("rodar a configuração de novo não duplica nem recria funil apagado", async () => {
    await run("alice", "select crm.setup_company_defaults($1)", [A]);
    assert.equal(await count("select 1 from crm.pipelines where company_id = $1", [A]), 5);
    assert.equal(await count("select 1 from crm.pipeline_stages where company_id = $1", [A]), 25);
    const sdr = await pipeline("SDR", B);
    await run("carla", "select crm.delete_pipeline($1)", [sdr.id]);
    await run("carla", "select crm.setup_company_defaults($1)", [B]);
    assert.equal(await count("select 1 from crm.pipelines where company_id = $1", [B]), 4);
  });
});

describe("só o administrador mexe em funis e colunas", () => {
  test("cada função de edição recusa gerente, supervisora, vendedor e gente de fora", async () => {
    const open = await stageByName(projetos.id, "A fazer");
    const calls: [string, unknown[]][] = [
      ["select crm.create_pipeline($1, 'Intruso')", [A]],
      ["select crm.rename_pipeline($1, 'Intruso')", [projetos.id]],
      ["select crm.reorder_pipelines($1, $2)", [A, [projetos.id]]],
      ["select crm.set_pipeline_active($1, false)", [projetos.id]],
      ["select crm.delete_pipeline($1)", [projetos.id]],
      ["select crm.create_stage($1, 'Intrusa')", [projetos.id]],
      ["select crm.rename_stage($1, 'Intrusa')", [open.id]],
      ["select crm.set_stage_color($1, '#000000')", [open.id]],
      ["select crm.reorder_stages($1, $2)", [projetos.id, [open.id]]],
      ["select crm.set_stage_active($1, false)", [open.id]],
      ["select crm.delete_stage($1)", [open.id]],
    ];
    const before = JSON.stringify([await rows("select * from crm.pipelines order by id"), await rows("select * from crm.pipeline_stages order by id")]);
    for (const user of ["marta", "sara", "bruno", "carla"] as const) {
      for (const [sql, params] of calls) {
        // Quem é de outra empresa nem enxerga o funil: recebe "não encontrado".
        assert.match(await denied(user, sql, params), /Só o administrador|não encontrad/, `${user}: ${sql}`);
      }
    }
    assert.equal(
      JSON.stringify([await rows("select * from crm.pipelines order by id"), await rows("select * from crm.pipeline_stages order by id")]),
      before, "nada mudou");
  });

  test("escrita direta na tabela também é barrada", async () => {
    for (const user of ["marta", "sara", "bruno", "carla"] as const) {
      await as(user, async () => {
        for (const sql of [
          "update crm.pipelines set name = 'x' where company_id = $1",
          "delete from crm.pipelines where company_id = $1",
          "update crm.pipeline_stages set name = 'x' where company_id = $1",
          "delete from crm.pipeline_stages where company_id = $1",
        ]) {
          assert.equal((await db.query(sql, [A])).affectedRows, 0, `${user}: ${sql}`);
        }
      });
      assert.match(await denied(user, "insert into crm.pipelines (company_id, name) values ($1, 'x')", [A]), /row-level security/);
      assert.match(await denied(user,
        "insert into crm.pipeline_stages (company_id, pipeline_id, name, position) values ($1, $2, 'x', 1)", [A, projetos.id]),
        /row-level security/);
    }
  });

  test("visitante não executa nada", async () => {
    for (const sql of [
      `select crm.create_pipeline('${A}', 'x')`, `select crm.delete_stage('${vendas.id}')`,
      `select crm.set_pipeline_stalled_days('${vendas.id}', 3)`,
      `select crm.enviar_para_outro_funil('${vendas.id}', '${projetos.id}')`,
    ]) {
      assert.match((await errorOf(asUser(db, null, () => db.query(sql), "anon"))) ?? "", /permission denied/, sql);
    }
    assert.match((await errorOf(asUser(db, null, () => db.query("select 1 from crm.pipelines"), "anon"))) ?? "", /permission denied/);
  });

  test("todos da empresa enxergam os funis; a outra empresa não", async () => {
    for (const user of ["alice", "marta", "sara", "bruno"] as const) {
      assert.equal(await as(user, () => count("select 1 from crm.pipelines")), 5, user);
    }
    assert.equal(await as("carla", () => count("select 1 from crm.pipelines where company_id = $1", [A])), 0);
  });
});

describe("administrador: funis", () => {
  test("cria (já com 4 colunas), renomeia, reordena e registra no histórico", async () => {
    const created = await run<Pipeline>("alice", "select * from crm.create_pipeline($1, '  Pós-venda ')", [A]);
    assert.equal(created.name, "Pós-venda");
    assert.equal(created.position, 6);
    assert.deepEqual(await stageNames(created.id), ["A fazer", "Em andamento", "Concluído", "Perdido/Cancelado"]);

    await run("alice", "select crm.rename_pipeline($1, 'Garantia')", [created.id]);
    await run("alice", "select crm.reorder_pipelines($1, $2)", [A, [created.id, vendas.id]]);
    assert.deepEqual((await rows<Pipeline>("select name from crm.pipelines where company_id = $1 order by position", [A])).map((p) => p.name),
      ["Garantia", "Vendas", "SDR", "Projetos", "Compras", "Instalação"]);

    const log = await rows<{ action: string }>(
      "select action from crm.audit_log where entity_type = 'pipeline' and entity_id = $1", [created.id]);
    assert.ok(log.some((l) => l.action === "created") && log.some((l) => l.action === "updated"));
    assert.equal(await as("bruno", () => count("select 1 from crm.audit_log where entity_type in ('pipeline', 'pipeline_stage')")), 0);

    await run("alice", "select crm.delete_pipeline($1)", [created.id]);
    assert.equal(await count("select 1 from crm.pipelines where id = $1", [created.id]), 0);
    assert.equal(await count("select 1 from crm.pipeline_stages where pipeline_id = $1", [created.id]), 0);
    assert.equal(await count("select 1 from crm.audit_log where entity_id = $1 and action = 'deleted'", [created.id]), 1);
    await run("alice", "select crm.reorder_pipelines($1, $2)", [A, [vendas.id]]);
  });

  test("nome repetido é recusado, sem sobrar funil pela metade", async () => {
    assert.match(await denied("alice", "select crm.create_pipeline($1, 'vendas')", [A]), /Já existe um funil/);
    assert.match(await denied("alice", "select crm.rename_pipeline($1, 'SDR')", [projetos.id]), /Já existe um funil/);
    assert.match(await denied("alice", "select crm.create_pipeline($1, '   ')", [A]), /check constraint/);
    assert.equal(await count("select 1 from crm.pipelines where company_id = $1", [A]), 5);
  });

  test("desativa e reativa; Vendas não pode ser desativado nem apagado", async () => {
    const compras = await pipeline("Compras");
    await run("alice", "select crm.set_pipeline_active($1, false)", [compras.id]);
    assert.equal((await pipeline("Compras")).is_active, false);
    await run("alice", "select crm.set_pipeline_active($1, true)", [compras.id]);
    assert.equal((await pipeline("Compras")).is_active, true);

    assert.match(await denied("alice", "select crm.set_pipeline_active($1, false)", [vendas.id]), /vendas não pode ser desativado/);
    assert.match(await denied("alice", "select crm.delete_pipeline($1)", [vendas.id]), /vendas não pode ser apagado/);
    assert.match(await denied("alice", "delete from crm.pipelines where id = $1", [vendas.id]), /vendas não pode ser apagado/);
    assert.match(await denied("alice", "update crm.pipelines set is_sales = false where id = $1", [vendas.id]), /não pode ser alterada/);
    assert.match(await denied("alice", "update crm.pipelines set is_sales = true where id = $1", [compras.id]), /não pode ser alterada/);
  });
});

describe("administrador: colunas", () => {
  test("cria antes do fechamento, renomeia, muda a cor, reordena e apaga vazia", async () => {
    const sdr = await pipeline("SDR");
    const created = await run<Stage>("alice", "select * from crm.create_stage($1, 'Aguardando retorno')", [sdr.id]);
    assert.equal(created.stage_type, "open");
    assert.match(created.stage_key!, /^etapa_[g-p]*[a-p_]+$/);
    assert.deepEqual(await stageNames(sdr.id), ["A fazer", "Em andamento", "Aguardando retorno", "Concluído", "Perdido/Cancelado"]);

    await run("alice", "select crm.rename_stage($1, 'Retornar')", [created.id]);
    await run("alice", "select crm.set_stage_color($1, '#FF8800')", [created.id]);
    assert.equal((await stageByName(sdr.id, "Retornar")).color, "#FF8800");
    await run("alice", "select crm.set_stage_color($1)", [created.id]);
    assert.equal((await stageByName(sdr.id, "Retornar")).color, null);
    assert.match(await denied("alice", "select crm.set_stage_color($1, 'vermelho')", [created.id]), /check constraint/);

    await run("alice", "select crm.reorder_stages($1, $2)", [sdr.id, [created.id]]);
    assert.equal((await stageNames(sdr.id))[0], "Retornar");
    assert.match(await denied("alice", "select crm.reorder_stages($1, $2)", [sdr.id, [(await stages(vendas.id))[0].id]]),
      /não encontrada neste funil/);

    await run("alice", "select crm.delete_stage($1)", [created.id]);
    assert.deepEqual(await stageNames(sdr.id), ["A fazer", "Em andamento", "Concluído", "Perdido/Cancelado"]);
  });

  test("nome único dentro do funil, mas pode repetir em outro", async () => {
    const sdr = await pipeline("SDR");
    assert.match(await denied("alice", "select crm.create_stage($1, 'a fazer')", [sdr.id]), /Já existe uma coluna/);
    assert.match(await denied("alice", "select crm.rename_stage($1, 'Concluído')", [(await stageByName(sdr.id, "A fazer")).id]),
      /Já existe uma coluna/);
    await run("alice", "select crm.create_stage($1, 'Lead recebido')", [sdr.id]); // nome que Vendas já usa
    await run("alice", "select crm.delete_stage($1)", [(await stageByName(sdr.id, "Lead recebido")).id]);
  });

  test("gravação direta: os espaços das pontas saem e o nome repetido é recusado", async () => {
    const insert = `insert into crm.pipeline_stages (company_id, pipeline_id, name, position, stage_type)
                    values ($1, $2, $3, 90, 'open') returning id, name`;
    const made = await run<Stage>("alice", insert, [A, projetos.id, "  Vistoria direta  "]);
    assert.equal(made.name, "Vistoria direta");
    assert.match(await denied("alice", insert, [A, projetos.id, " vistoria DIRETA "]), /duplicate key/);
    const renamed = await run<Stage>("alice", "update crm.pipeline_stages set name = '  Laudo ' where id = $1 returning name", [made.id]);
    assert.equal(renamed.name, "Laudo");
    await run("alice", "select crm.delete_stage($1)", [made.id]);
  });

  test("tipo e funil da coluna não mudam", async () => {
    const won = await stageByName(projetos.id, "Concluído");
    assert.match(await denied("alice", "update crm.pipeline_stages set stage_type = 'open' where id = $1", [won.id]), /tipo da coluna/);
    assert.match(await denied("alice", "update crm.pipeline_stages set pipeline_id = $2 where id = $1", [won.id, vendas.id]),
      /não pode mudar de funil/);
  });

  test("todo funil ativo mantém 1 aberta, 1 ganho e 1 perdido", async () => {
    const [aberta1, aberta2, ganho, perdido] = await stages(projetos.id);
    const msg = /pelo menos uma coluna aberta, uma de ganho e uma de perdido/;
    for (const s of [ganho, perdido]) {
      assert.match(await denied("alice", "select crm.set_stage_active($1, false)", [s.id]), msg, s.name);
      assert.match(await denied("alice", "select crm.delete_stage($1)", [s.id]), msg, s.name);
      assert.match(await denied("alice", "delete from crm.pipeline_stages where id = $1", [s.id]), msg, s.name);
    }
    await run("alice", "select crm.set_stage_active($1, false)", [aberta1.id]);
    assert.match(await denied("alice", "select crm.set_stage_active($1, false)", [aberta2.id]), msg);
    assert.match(await denied("alice", "select crm.delete_stage($1)", [aberta2.id]), msg);
    await run("alice", "select crm.set_stage_active($1, true)", [aberta1.id]);
    // Funil novo por escrita direta, sem colunas, também não passa.
    assert.match(await denied("alice", "insert into crm.pipelines (company_id, name) values ($1, 'Vazio')", [A]), msg);
    assert.equal(await count("select 1 from crm.pipelines where name = 'Vazio'"), 0);
  });

  test("funil desativado só volta se tiver as três colunas", async () => {
    const p = await run<Pipeline>("alice", "select * from crm.create_pipeline($1, 'Temporário')", [A]);
    await run("alice", "select crm.set_pipeline_active($1, false)", [p.id]);
    await run("alice", "select crm.delete_stage($1)", [(await stageByName(p.id, "Concluído")).id]);
    assert.match(await denied("alice", "select crm.set_pipeline_active($1, true)", [p.id]), /pelo menos uma coluna/);
    await run("alice", "select crm.create_stage($1, 'Feito', 'won')", [p.id]);
    await run("alice", "select crm.set_pipeline_active($1, true)", [p.id]);
    await run("alice", "select crm.delete_pipeline($1)", [p.id]);
  });
});

describe("cards e funis", () => {
  test("sem informar funil, o negócio nasce em Vendas; informando, na 1ª coluna aberta dele", async () => {
    const d = await newDeal("bruno", "Padrão");
    assert.equal(d.pipeline_id, vendas.id);
    assert.equal(d.stage_id, (await stageByName(vendas.id, "Lead recebido")).id);
    const p = await newDeal("bruno", "No Projetos", { pipeline_id: projetos.id });
    assert.equal(p.pipeline_id, projetos.id);
    assert.equal(p.stage_id, (await stageByName(projetos.id, "A fazer")).id);
    // Coluna de um funil com pipeline_id de outro: recusado.
    assert.match(await denied("alice", "select crm.create_opportunity($1, $2, null, $3)",
      [A, d.client_id, JSON.stringify({ title: "Misto", pipeline_id: projetos.id, stage_id: d.stage_id })]), /outro funil/);
  });

  test("o card só anda dentro do próprio funil", async () => {
    const d = await newDeal("bruno", "Preso ao funil");
    const outra = await stageByName(projetos.id, "Em andamento");
    for (const user of ["bruno", "marta", "alice"] as const) {
      assert.match(await denied(user, "select crm.move_opportunity($1, $2, $3)", [d.id, outra.id, d.stage_id]), /mesmo funil/, user);
      assert.match(await denied(user, "update crm.opportunities set stage_id = $2 where id = $1", [d.id, outra.id]), /mesmo funil/);
      assert.match(await denied(user, "update crm.opportunities set pipeline_id = $2 where id = $1", [d.id, projetos.id]), /mesmo funil/);
      assert.match(await denied(user, "update crm.opportunities set pipeline_id = $2, stage_id = $3 where id = $1",
        [d.id, projetos.id, outra.id]), /mesmo funil/);
    }
    await run("bruno", "select crm.move_opportunity($1, $2, $3)",
      [d.id, (await stageByName(vendas.id, "Negociação")).id, d.stage_id]);
  });

  test("coluna e funil com cards não se apagam; coluna com cards não se desativa", async () => {
    const compras = await pipeline("Compras");
    const d = await newDeal("bruno", "Comprar módulos", { pipeline_id: compras.id });
    const [aFazer, emAndamento] = await stages(compras.id);
    assert.match(await denied("alice", "select crm.delete_stage($1)", [aFazer.id]), /tem cards/);
    assert.match(await denied("alice", "delete from crm.pipeline_stages where id = $1", [aFazer.id]), /tem cards/);
    assert.match(await denied("alice", "select crm.set_stage_active($1, false)", [aFazer.id]), /Mova os cards/);
    assert.match(await denied("alice", "select crm.delete_pipeline($1)", [compras.id]), /tem cards/);
    assert.match(await denied("alice", "delete from crm.pipelines where id = $1", [compras.id]), /tem cards/);

    // Movidos os cards, a coluna pode ser desativada (e depois reativada).
    await run("bruno", "select crm.move_opportunity($1, $2, $3)", [d.id, emAndamento.id, aFazer.id]);
    await run("alice", "select crm.set_stage_active($1, false)", [aFazer.id]);
    assert.match(await denied("bruno", "select crm.move_opportunity($1, $2, $3)", [d.id, aFazer.id, emAndamento.id]), /inativa/);
    await run("alice", "select crm.set_stage_active($1, true)", [aFazer.id]);

    // Funil desativado: os cards ficam, mas não andam nem entram novos.
    await run("alice", "select crm.set_pipeline_active($1, false)", [compras.id]);
    assert.match(await denied("bruno", "select crm.move_opportunity($1, $2, $3)", [d.id, aFazer.id, emAndamento.id]), /desativado/);
    assert.match(await denied("alice", "select crm.create_opportunity($1, $2, null, $3)",
      [A, d.client_id, JSON.stringify({ title: "Novo", pipeline_id: compras.id })]), /desativado/);
    await run("alice", "select crm.set_pipeline_active($1, true)", [compras.id]);
  });

  test("o vendedor continua vendo só os cards dele, em todos os funis", async () => {
    await newDeal("beto", "Do Beto", { pipeline_id: projetos.id });
    const seen = await as("bruno", () => rows<{ owner_id: string }>("select distinct owner_id from crm.opportunities"));
    assert.deepEqual(seen.map((r) => r.owner_id), [U.bruno]);
  });
});

describe("enviar para outro funil", () => {
  test("o vendedor envia o card dele: nasce ligado, na 1ª coluna, e o original não muda", async () => {
    const origem = await newDeal("bruno", "Usina do João", { estimated_value: "5000", project_type: "Residencial" });
    const antes = await deal(origem.id);
    const novo = await send("bruno", origem.id, projetos.id);

    assert.equal(novo.pipeline_id, projetos.id);
    assert.equal(novo.stage_id, (await stageByName(projetos.id, "A fazer")).id);
    assert.equal(novo.client_id, origem.client_id);
    assert.equal(novo.owner_id, U.bruno);
    assert.equal(novo.title, "Usina do João");
    assert.equal(novo.origin_opportunity_id, origem.id);
    assert.equal(Number((await deal(novo.id)).estimated_value), 5000);
    assert.deepEqual(await deal(origem.id), antes, "o original não muda");

    const log = await one<{ description: string; actor_id: string; changes: { new_opportunity_id: string } }>(
      "select description, actor_id, changes from crm.audit_log where entity_id = $1 and action = 'sent_to_pipeline'", [origem.id]);
    assert.equal(log.description, 'Enviado para o funil "Projetos"');
    assert.equal(log.actor_id, U.bruno);
    assert.equal(log.changes.new_opportunity_id, novo.id);
  });

  test("o vendedor não envia card de colega nem troca o responsável", async () => {
    const doBruno = await newDeal("bruno", "Só do Bruno");
    const total = () => count("select 1 from crm.opportunities");
    const antes = await total();
    assert.match(await denied("beto", "select crm.enviar_para_outro_funil($1, $2)", [doBruno.id, projetos.id]), /não encontrada/);
    assert.match(await denied("bruno", "select crm.enviar_para_outro_funil($1, $2, $3)", [doBruno.id, projetos.id, U.beto]),
      /passar um negócio para outra pessoa/);
    assert.match(await denied("carla", "select crm.enviar_para_outro_funil($1, $2)", [doBruno.id, projetos.id]), /não encontrada/);
    // Nem por escrita direta: ligar um card seu ao card de um colega.
    assert.match(await denied("beto",
      `insert into crm.opportunities (company_id, client_id, stage_id, title, origin_opportunity_id)
       values ($1, $2, $3, 'espiar', $4)`, [A, doBruno.client_id, doBruno.stage_id, doBruno.id]),
      /não encontrad/);
    assert.equal(await total(), antes);
  });

  test("gerente, supervisora e administrador podem trocar o responsável", async () => {
    const origem = await newDeal("bruno", "Passa adiante");
    // Um card por funil de destino: arquiva o enviado antes de enviar de novo.
    const sendAndArchive = async (user: User, owner: string | null = null) => {
      const novo = await send(user, origem.id, projetos.id, owner);
      await db.query("update crm.opportunities set archived_at = now() where id = $1", [novo.id]);
      return novo.owner_id;
    };
    for (const user of ["marta", "sara", "alice"] as const) {
      assert.equal(await sendAndArchive(user, U.beto), U.beto, user);
      assert.equal(await sendAndArchive(user), U.bruno, `${user} sem informar`);
    }
    assert.match(await denied("marta", "select crm.enviar_para_outro_funil($1, $2, $3)", [origem.id, projetos.id, U.carla]),
      /respons/i);
  });

  test("recusa destino inválido e card arquivado", async () => {
    const origem = await newDeal("bruno", "Destinos");
    const sql = "select crm.enviar_para_outro_funil($1, $2)";
    assert.match(await denied("bruno", sql, [origem.id, vendas.id]), /diferente do atual/);
    assert.match(await denied("bruno", sql, [origem.id, (await pipeline("Vendas", B)).id]), /não encontrado ou desativado/);
    const sdr = await pipeline("SDR");
    await run("alice", "select crm.set_pipeline_active($1, false)", [sdr.id]);
    assert.match(await denied("bruno", sql, [origem.id, sdr.id]), /não encontrado ou desativado/);
    await run("alice", "select crm.set_pipeline_active($1, true)", [sdr.id]);
    await db.query("update crm.clients set archived_at = now() where id = $1", [origem.client_id]);
    assert.match(await denied("alice", sql, [origem.id, projetos.id]), /Cliente arquivado/);
    await db.query("update crm.clients set archived_at = null where id = $1", [origem.client_id]);
    await db.query("update crm.opportunities set archived_at = now() where id = $1", [origem.id]);
    assert.match(await denied("alice", sql, [origem.id, projetos.id]), /arquivada/);
  });

  test("o mesmo card não vai duas vezes ao mesmo funil, até arquivar o que está lá", async () => {
    const origem = await newDeal("bruno", "Sem repetir");
    const sql = "select crm.enviar_para_outro_funil($1, $2)";
    // Vai para o Beto: o Bruno deixa de ver o card de destino e mesmo assim não repete.
    const novo = await send("sara", origem.id, projetos.id, U.beto);
    assert.match(await denied("bruno", sql, [origem.id, projetos.id]), /já foi enviado para esse funil/);
    assert.match(await denied("alice", sql, [origem.id, projetos.id]), /já foi enviado para esse funil/);
    // Gravação direta também não passa.
    assert.match(await denied("alice",
      `insert into crm.opportunities (company_id, client_id, stage_id, title, origin_opportunity_id)
       values ($1, $2, $3, 'repetido', $4)`, [A, origem.client_id, novo.stage_id, origem.id]),
      /opportunities_sent_once_key/);
    await send("bruno", origem.id, (await pipeline("Compras")).id); // outro funil pode
    await db.query("update crm.opportunities set archived_at = now() where id = $1", [novo.id]);
    await send("bruno", origem.id, projetos.id);
    assert.equal(await count("select 1 from crm.opportunities where origin_opportunity_id = $1 and pipeline_id = $2",
      [origem.id, projetos.id]), 2, "um arquivado e um novo");
  });

  test("a ligação entre os cards não pode ser trocada depois", async () => {
    const origem = await newDeal("bruno", "Ligação");
    const outro = await newDeal("bruno", "Outro cliente");
    const novo = await send("bruno", origem.id, projetos.id);
    assert.match(await denied("alice", "update crm.opportunities set origin_opportunity_id = null where id = $1", [novo.id]),
      /não pode ser alterada/);
    assert.match(await denied("alice", "update crm.opportunities set origin_opportunity_id = $2 where id = $1", [outro.id, origem.id]),
      /não pode ser alterada/);
    assert.match(await denied("alice",
      `insert into crm.opportunities (company_id, client_id, stage_id, title, origin_opportunity_id)
       values ($1, $2, $3, 'outro cliente', $4)`, [A, outro.client_id, outro.stage_id, origem.id]),
      /mesmo cliente/);
  });
});

describe("regras e relatórios por funil", () => {
  type Overview = { now: { open_count: number; stalled_count: number; stalled_days: number; proposal_count: number } };
  const overview = (user: User, pipelineId: string | null) => run<{ r: Overview }>(user,
    "select crm.report_overview($1, '2000-01-01', '2100-12-31', p_pipeline_id => $2) as r", [A, pipelineId]).then((x) => x.r);
  const openIn = (pipelineId: string) => count(
    `select 1 from crm.opportunities o join crm.pipeline_stages s on s.id = o.stage_id
      where o.pipeline_id = $1 and s.stage_type = 'open' and o.archived_at is null`, [pipelineId]);

  test("cada filtro conta só o seu funil, e o padrão é Vendas", async () => {
    const [v, p] = [await openIn(vendas.id), await openIn(projetos.id)];
    assert.ok(v > 0 && p > 0 && v !== p);
    assert.equal((await overview("alice", null)).now.open_count, v);
    assert.equal((await overview("alice", vendas.id)).now.open_count, v);
    assert.equal((await overview("alice", projetos.id)).now.open_count, p);
  });

  test("dias para parado: cada funil tem o seu; sem valor, vale o da empresa", async () => {
    await db.exec("alter table crm.opportunities disable trigger user");
    await db.exec("update crm.opportunities set last_movement_at = now() - interval '5 days'");
    await db.exec("alter table crm.opportunities enable trigger user");

    await run("marta", "select crm.set_pipeline_stalled_days($1, 3)", [projetos.id]); // gerente pode: é regra do funil
    const p = await overview("alice", projetos.id);
    assert.deepEqual([p.now.stalled_days, p.now.stalled_count], [3, await openIn(projetos.id)]);
    const v = await overview("alice", vendas.id);
    assert.deepEqual([v.now.stalled_days, v.now.stalled_count], [7, 0]);

    await run("marta", "insert into crm.company_settings (company_id, stalled_days) values ($1, 4) returning id", [A]);
    assert.equal((await overview("alice", vendas.id)).now.stalled_days, 4);
    assert.equal((await overview("alice", projetos.id)).now.stalled_days, 3);
    await run("alice", "select crm.set_pipeline_stalled_days($1, null)", [projetos.id]);
    assert.equal((await overview("alice", projetos.id)).now.stalled_days, 4);

    for (const user of ["sara", "bruno", "carla"] as const) {
      assert.match(await denied(user, "select crm.set_pipeline_stalled_days($1, 1)", [projetos.id]),
        /Só gerente ou administrador/, user);
    }
    assert.match(await denied("alice", "select crm.set_pipeline_stalled_days($1, 0)", [projetos.id]), /check constraint/);
  });

  test("coluna criada pelo administrador pode contar como proposta; apagada, sai da lista", async () => {
    const stage = await run<Stage>("alice", "select * from crm.create_stage($1, 'Orçando')", [projetos.id]);
    await run("marta", "update crm.company_settings set proposal_stage_keys = $2 where company_id = $1 returning id",
      [A, ["proposal_sent", stage.stage_key]]);
    const d = await newDeal("bruno", "Em orçamento", { pipeline_id: projetos.id, stage_id: stage.id });
    assert.equal((await overview("alice", projetos.id)).now.proposal_count, 1);
    await run("bruno", "select crm.move_opportunity($1, $2, $3)",
      [d.id, (await stageByName(projetos.id, "A fazer")).id, stage.id]);
    await run("alice", "select crm.delete_stage($1)", [stage.id]);
    const s = await one<{ proposal_stage_keys: string[] }>("select proposal_stage_keys from crm.company_settings where company_id = $1", [A]);
    assert.deepEqual(s.proposal_stage_keys, ["proposal_sent"]);
  });

  test("atividades: sem filtro vêm todas (Calendário); com filtro, só as do funil", async () => {
    const naVendas = await newDeal("bruno", "Atividade em Vendas");
    const noProjetos = await newDeal("bruno", "Atividade em Projetos", { pipeline_id: projetos.id });
    const add = (title: string, opportunity: string | null, client: string) => run<{ id: string }>("bruno",
      `insert into crm.activities (company_id, opportunity_id, client_id, activity_type, title, due_at)
       values ($1, $2, $3, 'call', $4, now() + interval '1 day') returning id`, [A, opportunity, client, title]);
    await add("na vendas", naVendas.id, naVendas.client_id);
    await add("no projetos", noProjetos.id, noProjetos.client_id);
    await add("so-cliente", null, naVendas.client_id);
    const titles = async (pipelineId: string | null) => (await as("alice", () => rows<{ title: string }>(
      "select title from crm.countable_activities($1, p_pipeline_id => $2) order by title", [A, pipelineId]))).map((a) => a.title);
    assert.deepEqual(await titles(null), ["na vendas", "no projetos", "so-cliente"]);
    assert.deepEqual(await titles(vendas.id), ["na vendas", "so-cliente"]);
    assert.deepEqual(await titles(projetos.id), ["no projetos"]);
  });
});
