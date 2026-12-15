/**
 * Fase 08c (QA): vários funis, pela API, no Supabase de DESENVOLVIMENTO.
 *
 * Confere as regras da seção 6d do PLANO (quem pode o quê, colunas obrigatórias,
 * card preso ao seu funil, envio para outro funil, histórico) e disputas entre
 * dois pedidos ao mesmo tempo. Desde a 08.1a (migration 021) enviar não copia:
 * abre uma passagem do mesmo negócio no outro funil. M1, B1, B2 e B5 do relatório (docs/relatorios/FASE-08.md)
 * foram corrigidos na migration 020.
 *
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase08c-qa.e2e.ts
 *
 * Limpeza: os funis de teste nunca recebem card (assim podem ser apagados);
 * cards só nos funis que já existem, arquivados no fim; a coluna de teste em
 * "Compras" é esvaziada e apagada; contas "e2e-f051-qa-f08c-*" são desativadas.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  account, adminA, COMPANY_A as A, COMPANY_B as B, crm, deactivate, mk, signIn, type Account, type Row, type Session,
} from "./fase051-contas.ts";

const RUN = `f08c-${Date.now().toString(36)}`;
const FUNNEL = `[E2E] QA funil ${RUN}`;
const FUNNEL2 = `[E2E] QA outro ${RUN}`;

let admin: Session, adminB: Session;
let seller: Account, seller2: Account, manager: Account, supervisor: Account;
let pipes: Row[] = [];
let temp: Row, temp2: Row;
let order: string[] = [];
const extraColumns: string[] = [];

const ok = <T = Row>(r: { data: unknown; error: { message: string } | null }) => {
  assert.equal(r.error, null, r.error?.message);
  return r.data as T;
};
type Answer = { data: unknown; error: { code?: string; message: string } | null };
/** Recusado = erro, ou nenhuma linha alterada. */
const refused = (r: Answer, what: string) =>
  assert.ok(r.error || !(r.data as unknown[] | null)?.length, `${what}: foi aceito`);

const pipelines = async (s: Session = admin) =>
  ok<Row[]>(await crm(s).from("pipelines").select("id,name,position,is_active,is_sales,stalled_days").eq("company_id", A).order("position"));
const stages = async (pipelineId: string) =>
  ok<Row[]>(await crm(admin).from("pipeline_stages").select("id,name,position,stage_type,stage_key,is_active,color")
    .eq("pipeline_id", pipelineId).order("position"));
const named = (name: string) => pipes.find((p) => p.name === name)!;
const sales = () => pipes.find((p) => p.is_sales)!;
const card = async (id: string) =>
  ok<Row>(await crm(admin).from("opportunities")
    .select("id,client_id,pipeline_id,stage_id,owner_id,title,estimated_value,origin_opportunity_id,updated_at,last_movement_at,archived_at")
    .eq("id", id).single());
/** Funis em que o negócio está (passagens ativas), incluindo o de origem. */
const passages = async (id: string) =>
  ok<Row[]>(await crm(admin).from("card_passages").select("id,pipeline_id,stage_id,responsible_id")
    .eq("opportunity_id", id).is("removed_at", null));

async function deal(owner: Session, label: string, extra: Row = {}) {
  const made = ok(await crm(owner).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] ${label} ${RUN}`, client_type: "pf", phone: "85988887777" },
    p_opportunity: { title: `[E2E] ${label} ${RUN}`, estimated_value: "1000", owner_id: owner.id, ...extra },
  }));
  return made.id as string;
}
const send = (who: Session, id: string, pipeline: unknown, owner: string | null = null) =>
  crm(who).rpc("enviar_para_outro_funil", { p_opportunity_id: id, p_pipeline_id: pipeline, p_owner_id: owner });

before(async () => {
  admin = await adminA();
  adminB = await signIn(process.env.CRM_TEST_ADMIN_B_EMAIL!, process.env.CRM_TEST_ADMIN_B_PASSWORD!);
  seller = await account(admin, "f08c-v", "[E2E] Vendedor 08C", "seller");
  seller2 = await account(admin, "f08c-v2", "[E2E] Vendedor 08C dois", "seller");
  manager = await account(admin, "f08c-ger", "[E2E] Gerente 08C", "manager");
  supervisor = await account(admin, "f08c-sup", "[E2E] Supervisor 08C", "supervisor");
  order = (await pipelines()).map((p) => p.id as string);
  temp = ok(await crm(admin).rpc("create_pipeline", { p_company_id: A, p_name: FUNNEL }));
  temp2 = ok(await crm(admin).rpc("create_pipeline", { p_company_id: A, p_name: FUNNEL2 }));
  pipes = await pipelines();
});

after(async () => {
  if (!admin) return;
  const now = new Date().toISOString();
  const clients = ok<Row[]>(await crm(admin).from("clients").select("id").eq("company_id", A).like("name", `%${RUN}%`));
  // Coluna de teste: desarquiva, devolve à 1ª coluna, arquiva e apaga a coluna.
  for (const column of extraColumns) {
    const found = (await crm(admin).from("pipeline_stages").select("id,pipeline_id").eq("id", column)).data as Row[] | null;
    if (!found?.length) continue;
    const first = (await stages(found[0].pipeline_id as string))[0].id as string;
    const inside = ok<Row[]>(await crm(admin).from("opportunities").select("id").eq("stage_id", column));
    for (const { id } of inside) {
      ok(await crm(admin).from("opportunities").update({ archived_at: null }).eq("id", id as string).select("id"));
      ok(await crm(admin).from("opportunities").update({ stage_id: first }).eq("id", id as string).select("id"));
    }
    ok(await crm(admin).rpc("delete_stage", { p_stage_id: column }));
  }
  for (const { id } of clients) {
    await crm(admin).from("opportunities").update({ archived_at: now }).eq("client_id", id as string).is("archived_at", null);
    await crm(admin).from("clients").update({ archived_at: now }).eq("id", id as string);
  }
  if (order.length) ok(await crm(admin).rpc("reorder_pipelines", { p_company_id: A, p_pipeline_ids: order }));
  for (const f of [temp, temp2]) if (f) ok(await crm(admin).rpc("delete_pipeline", { p_pipeline_id: f.id }));
  await deactivate(admin, [seller, seller2, manager, supervisor].filter(Boolean).map((a) => a.id));
});

describe("quem mexe em funis e colunas (pela API)", () => {
  test("gerente, supervisor, vendedor e outra empresa não alteram nada", async () => {
    const before = JSON.stringify([await pipelines(), await stages(temp.id as string)]);
    const cols = await stages(temp.id as string);
    const open = cols[0].id as string;
    const calls: [string, Row][] = [
      ["create_pipeline", { p_company_id: A, p_name: `[E2E] invasor ${RUN}` }],
      ["rename_pipeline", { p_pipeline_id: temp.id, p_name: `[E2E] invasor ${RUN}` }],
      ["reorder_pipelines", { p_company_id: A, p_pipeline_ids: [temp2.id] }],
      ["set_pipeline_active", { p_pipeline_id: temp.id, p_active: false }],
      ["delete_pipeline", { p_pipeline_id: temp2.id }],
      ["create_stage", { p_pipeline_id: temp.id, p_name: "Invasora" }],
      ["rename_stage", { p_stage_id: open, p_name: "Invasora" }],
      ["set_stage_color", { p_stage_id: open, p_color: "#000000" }],
      ["reorder_stages", { p_pipeline_id: temp.id, p_stage_ids: cols.map((c) => c.id).reverse() }],
      ["set_stage_active", { p_stage_id: open, p_active: false }],
      ["delete_stage", { p_stage_id: open }],
    ];
    for (const [who, s] of [["gerente", manager], ["supervisor", supervisor], ["vendedor", seller], ["admin da B", adminB]] as const) {
      for (const [fn, args] of calls) assert.ok((await crm(s).rpc(fn, args)).error, `${who} conseguiu chamar ${fn}`);
      const t = () => crm(s).from("pipelines");
      const c = () => crm(s).from("pipeline_stages");
      refused(await t().insert({ company_id: A, name: `[E2E] invasor ${RUN}`, position: 99 }).select("id"), `${who} insert funil`);
      refused(await t().update({ name: `[E2E] invasor ${RUN}`, stalled_days: 2 }).eq("id", temp.id as string).select("id"), `${who} update funil`);
      refused(await t().delete().eq("id", temp2.id as string).select("id"), `${who} delete funil`);
      refused(await c().insert({ company_id: A, pipeline_id: temp.id, name: "Invasora", position: 9, stage_type: "open" }).select("id"), `${who} insert coluna`);
      refused(await c().update({ name: "Invasora" }).eq("id", open).select("id"), `${who} update coluna`);
      refused(await c().delete().eq("id", open).select("id"), `${who} delete coluna`);
      await crm(s).rpc("add_default_pipelines", { p_company_id: A });
      await crm(s).rpc("add_default_columns", { p_company_id: A, p_pipeline_id: temp.id });
      await crm(s).rpc("setup_company_defaults", { p_company_id: A });
    }
    assert.equal(JSON.stringify([await pipelines(), await stages(temp.id as string)]), before, "algo mudou");
  });

  test("dias para parado: gerente e admin mudam; vendedor e supervisor não", async () => {
    const args = { p_pipeline_id: temp.id, p_days: 3 };
    for (const s of [seller, supervisor, adminB]) assert.ok((await crm(s).rpc("set_pipeline_stalled_days", args)).error);
    ok(await crm(manager).rpc("set_pipeline_stalled_days", args));
    for (const days of [0, 366, -1]) {
      assert.ok((await crm(admin).rpc("set_pipeline_stalled_days", { p_pipeline_id: temp.id, p_days: days })).error, `aceitou ${days}`);
    }
  });

  test("sem login: não lê funis e não executa nenhuma função", async () => {
    const anon = { c: mk() };
    for (const table of ["pipelines", "pipeline_stages"]) {
      const r = await crm(anon).from(table).select("id").limit(1);
      assert.ok(r.error || !r.data?.length, `visitante leu ${table}`);
    }
    for (const [fn, args] of [
      ["setup_company_defaults", { p_company_id: A }], ["add_default_pipelines", { p_company_id: A }],
      ["create_pipeline", { p_company_id: A, p_name: "x" }], ["set_pipeline_stalled_days", { p_pipeline_id: temp.id, p_days: 9 }],
      ["enviar_para_outro_funil", { p_opportunity_id: temp.id, p_pipeline_id: temp.id }],
      ["report_overview", { p_company_id: A, p_from: "2026-12-01", p_to: "2026-12-31" }],
    ] as [string, Row][]) {
      const r = await crm(anon).rpc(fn, args);
      assert.equal(r.error?.code, "42501", `${fn}: ${r.error?.code ?? "executou"}`);
    }
  });

  test("outra empresa não vê os funis nem envia card desta", async () => {
    assert.deepEqual(await pipelines(adminB), []);
    const id = await deal(admin, "Alvo da B");
    assert.ok((await send(adminB, id, named("SDR").id)).error);
    const bSales = ok<Row[]>(await crm(adminB).from("pipelines").select("id").eq("company_id", B).eq("is_sales", true));
    if (bSales.length) assert.ok((await send(admin, id, bSales[0].id)).error, "enviou para funil de outra empresa");
    assert.equal((await passages(id)).length, 1, "só o funil de origem");
  });
});

describe("regras de funis e colunas", () => {
  test("não sobra funil sem coluna de ganho/perdido e o tipo não muda", async () => {
    const cols = await stages(temp.id as string);
    for (const type of ["won", "lost"]) {
      const id = cols.find((c) => c.stage_type === type)!.id as string;
      assert.ok((await crm(admin).rpc("set_stage_active", { p_stage_id: id, p_active: false })).error, `desativou a única ${type}`);
      assert.ok((await crm(admin).rpc("delete_stage", { p_stage_id: id })).error, `apagou a única ${type}`);
      refused(await crm(admin).from("pipeline_stages").update({ stage_type: "open" }).eq("id", id).select("id"), `mudou o tipo ${type}`);
      refused(await crm(admin).from("pipeline_stages").delete().eq("id", id).select("id"), `delete direto ${type}`);
    }
  });

  test("Vendas não se desativa, não se apaga e não perde a marca", async () => {
    const id = sales().id as string;
    assert.ok((await crm(admin).rpc("set_pipeline_active", { p_pipeline_id: id, p_active: false })).error);
    assert.ok((await crm(admin).rpc("delete_pipeline", { p_pipeline_id: id })).error);
    refused(await crm(admin).from("pipelines").delete().eq("id", id).select("id"), "delete direto");
    refused(await crm(admin).from("pipelines").update({ is_sales: false }).eq("id", id).select("id"), "is_sales");
    refused(await crm(admin).from("pipelines").update({ is_sales: true }).eq("id", temp.id as string).select("id"), "segundo funil de vendas");
  });

  test("nomes: único no funil, repete entre funis, sem vazio nem cor inválida", async () => {
    const id = temp.id as string;
    ok(await crm(admin).rpc("create_stage", { p_pipeline_id: id, p_name: "Vistoria" }));
    for (const name of ["vistoria", "  VISTORIA  ", "Concluído", "   ", "", "x".repeat(81)]) {
      assert.ok((await crm(admin).rpc("create_stage", { p_pipeline_id: id, p_name: name })).error, `aceitou "${name.slice(0, 20)}"`);
    }
    ok(await crm(admin).rpc("create_stage", { p_pipeline_id: temp2.id, p_name: "Vistoria" }));
    const open = (await stages(id))[0].id as string;
    for (const color of ["red", "#12345", "#000000;background:url(x)"]) {
      assert.ok((await crm(admin).rpc("set_stage_color", { p_stage_id: open, p_color: color })).error, `aceitou cor ${color}`);
    }
    for (const name of [` ${FUNNEL2.toUpperCase()} `, "  ", "vendas"]) {
      assert.ok((await crm(admin).rpc("rename_pipeline", { p_pipeline_id: id, p_name: name })).error, `aceitou funil "${name}"`);
    }
  });

  test("escrita direta do admin com espaço sobrando não cria coluna repetida", async () => {
    const r = await crm(admin).from("pipeline_stages")
      .insert({ company_id: A, pipeline_id: temp.id, name: "  Vistoria  ", position: 50, stage_type: "open" }).select("id,name");
    if (!r.error) await crm(admin).rpc("delete_stage", { p_stage_id: (r.data as Row[])[0].id });
    assert.ok(r.error, `aceitou uma segunda coluna "  Vistoria  "`);
  });

  for (const type of ["won", "lost"] as const) {
    test(`disputa: desativar as duas colunas "${type}" ao mesmo tempo`, async () => {
      const id = temp2.id as string;
      const second = ok(await crm(admin).rpc("create_stage", { p_pipeline_id: id, p_name: `Segunda ${type}`, p_stage_type: type }));
      const pair = (await stages(id)).filter((c) => c.stage_type === type).map((c) => c.id as string);
      assert.equal(pair.length, 2);
      let broken = 0;
      for (let i = 0; i < 15; i++) {
        await Promise.all(pair.map((s) => crm(admin).rpc("set_stage_active", { p_stage_id: s, p_active: false })));
        if (!(await stages(id)).some((c) => c.stage_type === type && c.is_active)) broken++;
        for (const s of pair) await crm(admin).rpc("set_stage_active", { p_stage_id: s, p_active: true });
      }
      ok(await crm(admin).rpc("delete_stage", { p_stage_id: second.id }));
      assert.equal(broken, 0, `${broken} de 15 vezes o funil ficou sem coluna "${type}" ativa`);
    });
  }

  test("disputa: card movido para a coluna enquanto ela é desativada", async () => {
    const compras = named("Compras").id as string;
    const column = ok(await crm(admin).rpc("create_stage", { p_pipeline_id: compras, p_name: `[E2E] QA ${RUN}` })).id as string;
    extraColumns.push(column);
    const first = (await stages(compras))[0].id as string;
    const id = await deal(admin, "Disputa", { pipeline_id: compras });
    let broken = 0;
    for (let i = 0; i < 15; i++) {
      await Promise.all([
        crm(admin).rpc("move_opportunity", { p_opportunity_id: id, p_to_stage_id: column, p_expected_stage_id: first }),
        crm(admin).rpc("set_stage_active", { p_stage_id: column, p_active: false }),
      ]);
      const inColumn = (await card(id)).stage_id === column;
      const active = (await stages(compras)).find((c) => c.id === column)!.is_active;
      if (inColumn && !active) broken++;
      await crm(admin).rpc("set_stage_active", { p_stage_id: column, p_active: true });
      if (inColumn) ok(await crm(admin).rpc("move_opportunity", { p_opportunity_id: id, p_to_stage_id: first, p_expected_stage_id: column }));
    }
    assert.equal(broken, 0, `${broken} de 15 vezes o card ficou numa coluna desativada`);
  });

  test("coluna só com card arquivado: não se apaga (e o card some da contagem)", async () => {
    const compras = named("Compras").id as string;
    const column = ok(await crm(admin).rpc("create_stage", { p_pipeline_id: compras, p_name: `[E2E] QA arquivo ${RUN}` })).id as string;
    extraColumns.push(column);
    const id = await deal(admin, "Arquivado", { pipeline_id: compras });
    const first = (await stages(compras))[0].id as string;
    ok(await crm(admin).rpc("move_opportunity", { p_opportunity_id: id, p_to_stage_id: column, p_expected_stage_id: first }));
    ok(await crm(admin).from("opportunities").update({ archived_at: new Date().toISOString() }).eq("id", id).select("id"));
    assert.equal((await crm(admin).rpc("delete_stage", { p_stage_id: column })).error?.code, "23503");
    assert.equal((await crm(admin).rpc("delete_pipeline", { p_pipeline_id: compras })).error?.code, "23503");
    assert.ok((await pipelines()).some((p) => p.id === compras));
    // Desativar pode: não há card à vista.
    ok(await crm(admin).rpc("set_stage_active", { p_stage_id: column, p_active: false }));
  });

  test("funil desativado não recebe card novo nem envio; o cadastro continua", async () => {
    const id = await deal(admin, "Para funil parado");
    ok(await crm(admin).rpc("set_pipeline_active", { p_pipeline_id: temp2.id, p_active: false }));
    assert.ok((await send(admin, id, temp2.id)).error);
    const made = await crm(admin).rpc("create_opportunity", {
      p_company_id: A, p_client_id: null, p_client: { name: `[E2E] parado ${RUN}`, client_type: "pf" },
      p_opportunity: { title: `[E2E] parado ${RUN}`, pipeline_id: temp2.id },
    });
    assert.ok(made.error, "criou card em funil desativado");
    assert.ok((await pipelines()).some((p) => p.id === temp2.id && !p.is_active));
    ok(await crm(admin).rpc("set_pipeline_active", { p_pipeline_id: temp2.id, p_active: true }));
  });
});

describe("cards e envio para outro funil", () => {
  test("o card não troca de funil por nenhum caminho de edição", async () => {
    const id = await deal(seller, "Preso em Vendas");
    const before = await card(id);
    const sdr = named("SDR").id as string;
    const sdrFirst = (await stages(sdr))[0].id as string;
    for (const [who, s] of [["vendedor", seller], ["admin", admin]] as const) {
      refused(await crm(s).from("opportunities").update({ stage_id: sdrFirst }).eq("id", id).select("id"), `${who} stage`);
      refused(await crm(s).from("opportunities").update({ pipeline_id: sdr }).eq("id", id).select("id"), `${who} funil`);
      refused(await crm(s).from("opportunities").update({ pipeline_id: sdr, stage_id: sdrFirst }).eq("id", id).select("id"), `${who} os dois`);
      assert.ok((await crm(s).rpc("move_opportunity", { p_opportunity_id: id, p_to_stage_id: sdrFirst, p_expected_stage_id: before.stage_id })).error);
    }
    assert.deepEqual(await card(id), before);
  });

  test("vendedor envia o próprio: mesmo negócio, 1ª coluna do outro funil, sem mexer no original", async () => {
    const id = await deal(seller, "Envio do vendedor");
    const before = await card(id);
    const sdr = named("SDR").id as string;
    const made = ok(await send(seller, id, sdr));
    const sector = ok(await crm(admin).from("pipelines").select("sector_role_id").eq("id", sdr).single()).sector_role_id;
    assert.deepEqual([made.opportunity_id, made.pipeline_id, made.stage_id, made.responsible_id],
      [id, sdr, (await stages(sdr))[0].id, sector ? null : seller.id]); // papel do setor vago = sem responsável
    assert.equal((await passages(id)).length, 2);
    assert.deepEqual(await card(id), before);
    const log = ok<Row[]>(await crm(seller).from("audit_log").select("action,actor_id,description").eq("entity_id", id).eq("action", "passage_opened"));
    assert.equal(log.length, 1);
    assert.equal(log[0].actor_id, seller.id);
    // Passagem só se mexe pelas funções, nem o admin escreve direto.
    for (const s of [seller, admin]) {
      const t = () => crm(s).from("card_passages");
      refused(await t().update({ responsible_id: s.id }).eq("id", made.id as string).select("id"), "update direto");
      refused(await t().delete().eq("id", made.id as string).select("id"), "delete direto");
      refused(await crm(s).from("opportunities").update({ origin_opportunity_id: id }).eq("id", id).select("id"), "criou ligação de cópia");
    }
    assert.equal((await passages(id)).length, 2);
  });

  test("vendedor não envia card de colega nem troca o responsável", async () => {
    const mine = await deal(seller, "Meu");
    const theirs = await deal(seller2, "Do colega");
    const sdr = named("SDR").id as string;
    assert.ok((await send(seller, theirs, sdr)).error, "enviou card de colega");
    for (const owner of [seller2.id, admin.id]) assert.ok((await send(seller, mine, sdr, owner)).error, "trocou o responsável");
    // Por escrita direta, ligando a um card que ele não vê.
    const c = await card(theirs);
    refused(await crm(seller).from("opportunities").insert({
      company_id: A, client_id: c.client_id, stage_id: (await stages(sdr))[0].id, title: `[E2E] forjado ${RUN}`,
      owner_id: seller.id, origin_opportunity_id: theirs,
    }).select("id"), "ligou a card de colega");
    refused(await crm(seller).from("card_passages").insert({
      company_id: A, opportunity_id: theirs, pipeline_id: sdr, stage_id: (await stages(sdr))[0].id, responsible_id: seller.id,
    }).select("id"), "entrou no card de colega");
    assert.equal((await passages(mine)).length + (await passages(theirs)).length, 2);
  });

  test("supervisor, gerente e admin enviam trocando o responsável, só para membro ativo da empresa", async () => {
    const sdr = named("SDR").id as string;
    const id = await deal(seller, "Troca de responsável");
    for (const [n, s] of [supervisor, manager, admin].entries()) {
      const made = ok(await send(s, id, [sdr, named("Projetos").id, named("Instalação").id][n], seller2.id));
      assert.equal(made.responsible_id, seller2.id);
    }
    assert.equal((await card(id)).owner_id, seller.id);
    ok(await crm(admin).rpc("set_member_active", { p_company_id: A, p_user_id: seller2.id, p_is_active: false }));
    const toInactive = await send(supervisor, id, named("Compras").id, seller2.id);
    ok(await crm(admin).rpc("set_member_active", { p_company_id: A, p_user_id: seller2.id, p_is_active: true }));
    assert.ok(toInactive.error, "passou para membro desativado");
    assert.ok((await send(supervisor, id, named("Financeiro").id, adminB.id)).error, "passou para gente de outra empresa");
    assert.equal((await passages(id)).length, 4);
  });

  test("destino inválido e card arquivado são recusados; o funil de origem devolve a passagem", async () => {
    const id = await deal(admin, "Destino inválido");
    const [home] = await passages(id);
    assert.equal(ok(await send(admin, id, sales().id)).id, home.id);
    assert.ok((await send(admin, id, "00000000-0000-4000-8000-000000000000")).error, "funil que não existe");
    ok(await crm(admin).from("opportunities").update({ archived_at: new Date().toISOString() }).eq("id", id).select("id"));
    assert.ok((await send(admin, id, named("SDR").id)).error, "card arquivado");
    assert.equal((await passages(id)).length, 1);
  });

  test("o mesmo card não entra duas vezes no mesmo funil", async () => {
    const install = named("Instalação").id;
    const one = await deal(admin, "Envio repetido");
    const first = ok(await send(admin, one, install));
    assert.equal(ok(await send(admin, one, install)).id, first.id);
    const two = await deal(admin, "Envio simultâneo");
    const answers = await Promise.all([1, 2, 3].map(() => send(admin, two, named("Projetos").id)));
    assert.equal(new Set(answers.map((r) => ok(r).id)).size, 1);
    assert.deepEqual([(await passages(one)).length, (await passages(two)).length], [2, 2]);
  });

  test("Vendas é o padrão dos Relatórios e outro funil não muda seus números", async () => {
    const id = await deal(seller, "Venda que segue");
    const overview = async (extra: Row = {}) => ok(await crm(admin).rpc("report_overview",
      { p_company_id: A, p_from: "2026-12-01", p_to: "2026-12-31", p_owner_id: seller.id, ...extra }));
    const install = named("Instalação").id as string;
    const before = await overview();
    assert.deepEqual(await overview({ p_pipeline_id: sales().id }), before);
    const installBefore = JSON.stringify(await overview({ p_pipeline_id: install }));
    ok(await send(admin, id, install, seller.id));
    assert.deepEqual(await overview(), before);
    const installAfter = JSON.stringify(await overview({ p_pipeline_id: install }));
    assert.notEqual(installAfter, installBefore);
    // Ganhar em Vendas soma só em Vendas e abre os funis seguintes, sem repetir Instalação.
    const won = (await stages(sales().id as string)).find((c) => c.stage_type === "won")!.id;
    ok(await crm(seller).rpc("move_opportunity", { p_opportunity_id: id, p_to_stage_id: won, p_expected_stage_id: (await card(id)).stage_id }));
    assert.notDeepEqual(await overview(), before);
    assert.equal(JSON.stringify(await overview({ p_pipeline_id: install })), installAfter);
    const funnels = (await passages(id)).map((p) => pipes.find((x) => x.id === p.pipeline_id)!.name).sort();
    assert.deepEqual(funnels, ["Compras", "Financeiro", "Instalação", "Projetos", "Vendas"]);
  });
});

test("toda mudança de funil e coluna fica no histórico, com quem fez", async () => {
  const id = temp.id as string;
  const column = ok(await crm(admin).rpc("create_stage", { p_pipeline_id: id, p_name: "Histórico" })).id as string;
  const steps: [string, string, Row][] = [
    [id, "rename_pipeline", { p_pipeline_id: id, p_name: `${FUNNEL} novo` }],
    [id, "set_pipeline_active", { p_pipeline_id: id, p_active: false }],
    [id, "set_pipeline_active", { p_pipeline_id: id, p_active: true }],
    [id, "set_pipeline_stalled_days", { p_pipeline_id: id, p_days: 11 }],
    [id, "reorder_pipelines", { p_company_id: A, p_pipeline_ids: [id] }],
    [column, "rename_stage", { p_stage_id: column, p_name: "Histórico 2" }],
    [column, "set_stage_color", { p_stage_id: column, p_color: "#112233" }],
    [column, "reorder_stages", { p_pipeline_id: id, p_stage_ids: [column] }],
    [column, "set_stage_active", { p_stage_id: column, p_active: false }],
    [column, "delete_stage", { p_stage_id: column }],
  ];
  const entries = async (entity: string) =>
    ok<Row[]>(await crm(admin).from("audit_log").select("id,action,actor_id").eq("entity_id", entity).order("id"));
  assert.ok((await entries(id)).some((e) => e.actor_id === admin.id), "criação do funil sem registro");
  assert.ok((await entries(column)).some((e) => e.actor_id === admin.id), "criação da coluna sem registro");
  for (const [entity, fn, args] of steps) {
    const n = (await entries(entity)).length;
    ok(await crm(admin).rpc(fn, args));
    const now = await entries(entity);
    assert.ok(now.length > n, `${fn} sem registro`);
    assert.equal(now.at(-1)!.actor_id, admin.id, `${fn} sem autor`);
  }
});
