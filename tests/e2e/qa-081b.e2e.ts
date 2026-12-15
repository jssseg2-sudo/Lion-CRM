/**
 * QA da 08.1b no Supabase de DESENVOLVIMENTO: vendedor sem papel no card,
 * participante que não é responsável e funil da atividade no Calendário.
 * Contas "e2e-f051-qa-q081b-*", desativadas no fim; dados "[E2E]" arquivados.
 *
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/qa-081b.e2e.ts
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, type Account, type Row, type Session } from "./fase051-contas.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const RUN = `q081b-${Date.now().toString(36)}`;
const TITLE = `[E2E] QA card ${RUN}`;
const TASK = `[E2E] QA tarefa Instalação ${RUN}`;
const NOTE = `[E2E] QA nota ${RUN}`;

let browser: Browser;
let admin: Session;
let owner: Account;
let other: Account;
let card: string;
let client: string;
let install: string;

const ok = <T = Row>(r: { data: unknown; error: { message: string } | null }) => {
  assert.equal(r.error, null, r.error?.message);
  return r.data as T;
};
const count = async (s: Session, table: string, column = "opportunity_id") =>
  ok<Row[]>(await crm(s).from(table).select("*").eq(column, card)).length;
const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(d);

async function withPage(who: { email: string; password: string }, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ locale: "pt-BR", timezoneId: "America/Fortaleza", viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${BASE}/entrar`);
    await page.getByLabel("E-mail").fill(who.email);
    await page.getByLabel("Senha", { exact: true }).fill(who.password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

const settle = async (page: Page) => {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);
};

before(async () => {
  admin = await adminA();
  owner = await account(admin, "q081b-dono", "[E2E] QA Dono 081B", "seller");
  other = await account(admin, "q081b-fora", "[E2E] QA Fora 081B", "seller");
  install = ok<Row>(await crm(admin).from("pipelines").select("id").eq("company_id", A).eq("name", "Instalação").single()).id as string;
  const made = ok<Row>(await crm(admin).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: TITLE, client_type: "pf", phone: "85988886666" },
    p_opportunity: { title: TITLE, estimated_value: "100", owner_id: owner.id },
  }));
  card = made.id as string;
  client = made.client_id as string;
  ok(await crm(admin).rpc("enviar_para_outro_funil", { p_opportunity_id: card, p_pipeline_id: install, p_owner_id: admin.id }));
  ok(await crm(admin).from("notes").insert({ company_id: A, opportunity_id: card, client_id: client, body: NOTE }));
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (!admin) return;
  const now = new Date().toISOString();
  if (client) {
    await crm(admin).from("opportunities").update({ archived_at: now }).eq("client_id", client).is("archived_at", null);
    await crm(admin).from("clients").update({ archived_at: now }).eq("id", client);
  }
  await deactivate(admin, [owner?.id, other?.id].filter(Boolean) as string[]);
});

test("vendedor sem papel no card não lê, não escreve e não move", async () => {
  assert.equal(await count(other, "opportunities", "id"), 0, "lê o negócio");
  for (const t of ["card_passages", "card_roles", "activities", "notes"]) assert.equal(await count(other, t), 0, `lê ${t}`);
  assert.equal(await count(other, "audit_log", "entity_id"), 0, "lê o audit_log");
  assert.equal(ok<Row[]>(await crm(other).from("clients").select("id").eq("id", client)).length, 0, "lê o cliente");
  assert.equal(ok<Row[]>(await crm(other).rpc("card_timeline", { p_opportunity_id: card })).length, 0, "lê a linha do tempo");

  const passages = ok<Row[]>(await crm(admin).from("card_passages").select("pipeline_id,stage_id").eq("opportunity_id", card));
  for (const p of passages) {
    const next = ok<Row[]>(await crm(admin).from("pipeline_stages").select("id").eq("pipeline_id", p.pipeline_id as string).neq("id", p.stage_id as string).order("position"))[0];
    const moved = await crm(other).rpc("move_opportunity", { p_opportunity_id: card, p_to_stage_id: next.id, p_expected_stage_id: p.stage_id });
    assert.ok(moved.error, "moveu o card");
  }
  assert.ok((await crm(other).rpc("enviar_para_outro_funil", { p_opportunity_id: card, p_pipeline_id: install })).error, "enviou");
  assert.ok((await crm(other).from("notes").insert({ company_id: A, opportunity_id: card, client_id: client, body: NOTE })).error, "escreveu nota");
  assert.ok((await crm(other).from("activities").insert({
    company_id: A, opportunity_id: card, client_id: client, activity_type: "call", title: TASK,
    owner_id: other.id, due_at: new Date().toISOString(), pipeline_id: install,
  })).error, "criou atividade em card alheio");

  await withPage(other, async (page) => {
    await page.goto(`${BASE}/funil?oportunidade=${card}`);
    await settle(page);
    assert.equal(await page.getByText(TITLE).count(), 0, "o card aparece na tela");
    assert.equal(await page.getByText(NOTE).count(), 0);
  });
});

test("dono não responsável na Instalação não move lá e não vê o botão", async () => {
  await withPage(owner, async (page) => {
    await page.goto(`${BASE}/funil?oportunidade=${card}`);
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Mover etapa" }).waitFor();
    await sheet.getByRole("button", { name: "Ir para o funil Instalação" }).click();
    await sheet.getByRole("button", { name: "Ir para o funil Vendas" }).waitFor();
    await settle(page);
    assert.equal(await sheet.getByRole("button", { name: "Mover etapa" }).count(), 0, "botão Mover para quem não é responsável");
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    const onBoard = page.locator('[data-testid="opportunity-card"]', { hasText: TITLE });
    await onBoard.waitFor();
    await onBoard.getByRole("button").last().click();
    const items = await page.getByRole("menuitem").allInnerTexts();
    console.log("menu do card para quem não é responsável:", JSON.stringify(items));
    await page.getByRole("menuitem", { name: "Em andamento" }).click();
    const confirm = page.getByRole("dialog");
    if (await confirm.count()) await confirm.getByRole("button", { name: /Mover|Confirmar|Salvar/ }).last().click();
    await page.getByText("Só quem é responsável pelo card neste funil").first().waitFor();
    console.log("mover pelo menu: o banco recusou e a tela explicou");
  });
});

test("atividade criada pela Instalação aparece no Calendário com o funil", async () => {
  const due = new Date(Date.now() + 86_400_000);
  ok(await crm(admin).from("activities").insert({
    company_id: A, opportunity_id: card, client_id: client, activity_type: "technical_visit", title: TASK,
    owner_id: admin.id, due_at: due.toISOString(), pipeline_id: install,
  }));
  await withPage(admin, async (page) => {
    await page.goto(`${BASE}/calendario?visao=agenda`);
    const item = page.locator('[data-testid="calendar-activity"]', { hasText: TASK });
    await item.first().waitFor();
    await item.first().getByText("Funil Instalação", { exact: true }).waitFor();
    await item.first().getByText(TASK).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByText("Funil", { exact: true }).waitFor();
    await sheet.getByText("Instalação", { exact: true }).waitFor();
  });
  console.log("dia da tarefa:", day(due));
});

test("participante sem responsabilidade consulta, mas não altera o negócio", async () => {
  const roles = ok<Row[]>(await crm(admin).from("card_role_types").select("id,name,is_owner,is_active").eq("company_id", A));
  const sectors = ok<Row[]>(await crm(admin).from("pipelines").select("sector_role_id").in("id",
    ok<Row[]>(await crm(admin).from("card_passages").select("pipeline_id").eq("opportunity_id", card)).map((p) => p.pipeline_id as string)));
  const role = roles.find((r) => !r.is_owner && r.is_active && !sectors.some((s) => s.sector_role_id === r.id))!;
  ok(await crm(admin).rpc("set_card_role", { p_opportunity_id: card, p_role_id: role.id, p_user_id: other.id }));
  assert.equal(await count(other, "opportunities", "id"), 1);
  for (const p of ok<Row[]>(await crm(admin).from("card_passages").select("pipeline_id,stage_id").eq("opportunity_id", card))) {
    const next = ok<Row[]>(await crm(admin).from("pipeline_stages").select("id").eq("pipeline_id", p.pipeline_id as string).neq("id", p.stage_id as string).order("position"))[0];
    for (const who of p.pipeline_id === install ? [other, owner] : [other]) {
      const moved = await crm(who).rpc("move_opportunity", { p_opportunity_id: card, p_to_stage_id: next.id, p_expected_stage_id: p.stage_id });
      assert.equal(moved.error?.hint, "not_responsible", `moveu sem ser responsável: ${moved.error?.message}`);
    }
  }
  assert.ok((await crm(other).rpc("set_card_role", { p_opportunity_id: card, p_role_id: role.id, p_user_id: owner.id })).error, "trocou papel");
  assert.ok((await crm(other).rpc("enviar_para_outro_funil", { p_opportunity_id: card, p_pipeline_id: install })).error, "enviou");
  const edit = await crm(other).from("opportunities").update({ estimated_value: 1 }).eq("id", card).select("id");
  assert.equal(edit.data?.length ?? 0, 0, "editou o negócio");
  await withPage(other, async (page) => {
    await page.goto(`${BASE}/funil?oportunidade=${card}`);
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("list", { name: "Funis do card" }).getByText("Instalação", { exact: true }).waitFor();
    await settle(page);
    for (const name of ["Mover etapa", "Arquivar", "Editar informações", "Enviar para outro funil", "Passar para outro vendedor"]) {
      assert.equal(await sheet.getByRole("button", { name }).count(), 0, `participante vê o botão ${name}`);
    }
    assert.equal(await sheet.getByRole("combobox").count(), 0, "participante vê seletor de responsável");
  });
});
