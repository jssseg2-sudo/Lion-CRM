/**
 * Fase 08.1b: card único em vários funis, no Supabase de DESENVOLVIMENTO.
 * Ficha ("Onde está", "Responsáveis"), linha do tempo única com filtros, funil
 * de quem registrou pelo outro funil e a configuração do administrador.
 *
 * Usa a conta de vendedor "e2e-f051-qa-f08b-v" (a mesma da 08b), desativada no
 * fim. Cards e clientes "[E2E]" desta execução são arquivados; os funis de
 * teste não recebem card e são apagados.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase081b-card.e2e.ts
 * (E2E_SCREENSHOTS=<pasta> salva capturas.)
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, type Account, type Row, type Session } from "./fase051-contas.ts";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
const RUN = `f081b-${Date.now().toString(36)}`;
const TITLE = `[E2E] Card único ${RUN}`;
const NOTE = `[E2E] Nota pela Instalação ${RUN}`;
const TASK = `[E2E] Vistoria pela Instalação ${RUN}`;
const FROM = `[E2E] Origem ${RUN}`;
const TO = `[E2E] Destino ${RUN}`;

type Who = { email: string; password: string };

let browser: Browser;
let admin: Session;
let seller: Account;
let card: string;
let install: string;

const ok = <T = Row>(r: { data: unknown; error: { message: string } | null }) => {
  assert.equal(r.error, null, r.error?.message);
  return r.data as T;
};

async function withPage(who: Who, width: number, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    locale: "pt-BR", timezoneId: "America/Fortaleza",
    ...(width < 600
      ? { viewport: { width, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: { width, height: 900 } }),
  });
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

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

const toast = (page: Page, text: string) => page.getByText(text).first().waitFor();
const funnelsOfCard = (page: Page) => page.getByRole("list", { name: "Funis do card" });
const timeline = (page: Page) => page.getByRole("list", { name: "Linha do tempo do card" });
/** Nada passa da largura da tela, nem a página nem o conteúdo da ficha. */
const fitsWidth = async (page: Page) => {
  await page.waitForTimeout(500); // a ficha entra deslizando
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth &&
    [...document.querySelectorAll('[role="dialog"] section, [role="dialog"] form')]
      .every((el) => el.getBoundingClientRect().right <= window.innerWidth + 1)), "sobra para o lado");
};
const passage = async (pipelineId: string) => ok<Row[]>(await crm(admin).from("card_passages")
  .select("id,responsible_id").eq("opportunity_id", card).eq("pipeline_id", pipelineId).is("removed_at", null))[0];

before(async () => {
  admin = await adminA();
  seller = await account(admin, "f08b-v", "[E2E] Vendedor 08B", "seller");
  install = ok<Row>(await crm(admin).from("pipelines").select("id").eq("company_id", A).eq("name", "Instalação").single()).id as string;
  card = ok<Row>(await crm(admin).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: TITLE, client_type: "pf", phone: "85988887777" },
    p_opportunity: { title: TITLE, estimated_value: "100", owner_id: seller.id },
  })).id as string;
  ok(await crm(admin).rpc("enviar_para_outro_funil", { p_opportunity_id: card, p_pipeline_id: install }));
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (!admin) return;
  const now = new Date().toISOString();
  const clients = ok<Row[]>(await crm(admin).from("clients").select("id").eq("company_id", A).like("name", `%${RUN}%`));
  for (const { id } of clients) {
    await crm(admin).from("opportunities").update({ archived_at: now }).eq("client_id", id as string).is("archived_at", null);
    await crm(admin).from("clients").update({ archived_at: now }).eq("id", id as string);
  }
  const temp = ok<Row[]>(await crm(admin).from("pipelines").select("id").eq("company_id", A).like("name", `%${RUN}%`));
  for (const { id } of temp) {
    for (const rule of ok<Row[]>(await crm(admin).from("pipeline_sequences").select("id").eq("from_pipeline_id", id as string))) {
      await crm(admin).rpc("delete_sequence_rule", { p_rule_id: rule.id as string });
    }
  }
  for (const { id } of temp) ok(await crm(admin).rpc("delete_pipeline", { p_pipeline_id: id }));
  if (seller) await deactivate(admin, [seller.id]);
});

const adminUser = (): Who => ({ email: env.E2E_ADMIN_EMAIL!, password: env.E2E_ADMIN_PASSWORD! });

test("gestão vê onde o card está e define os responsáveis", async () => {
  await withPage(adminUser(), 1440, async (page) => {
    await page.goto(`${BASE}/funil?oportunidade=${card}`);
    const funnels = funnelsOfCard(page);
    await funnels.getByText("Instalação", { exact: true }).waitFor();
    await funnels.getByText("Vendas", { exact: true }).waitFor();
    await funnels.getByText("Você está aqui").waitFor();

    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Técnico", { exact: true }).selectOption(seller.id);
    await toast(page, "Responsável atualizado");
    await sheet.getByLabel("Responsável em Instalação").selectOption(admin.id);
    await page.waitForLoadState("networkidle").catch(() => {});
    assert.equal((await passage(install)).responsible_id, admin.id);
    const roles = ok<Row[]>(await crm(admin).from("card_roles").select("user_id").eq("opportunity_id", card));
    assert.ok(roles.some((r) => r.user_id === seller.id), "o papel Técnico não foi gravado");
    await shot(page, "081b-ficha-gestao-computador");
  });
});

test("nota e atividade criadas pela Instalação ficam na Instalação e a linha do tempo filtra", async () => {
  await withPage(adminUser(), 360, async (page) => {
    await page.goto(`${BASE}/funil?oportunidade=${card}`);
    await funnelsOfCard(page).getByRole("button", { name: "Ir para o funil Instalação" }).click();
    await funnelsOfCard(page).getByRole("button", { name: "Ir para o funil Vendas" }).waitFor();

    const sheet = page.getByRole("dialog");
    await sheet.getByRole("tab", { name: "Atividades" }).click();
    await sheet.getByRole("radio", { name: "Nota" }).click();
    await sheet.getByLabel("Nova observação").fill(NOTE);
    await sheet.getByRole("button", { name: "Adicionar observação" }).click();
    await timeline(page).getByText(NOTE).waitFor();

    await sheet.getByRole("radio", { name: "Próxima atividade" }).click();
    await sheet.getByLabel("Tipo", { exact: true }).selectOption("technical_visit");
    await sheet.getByLabel("Título", { exact: true }).fill(TASK);
    await sheet.getByRole("button", { name: "Criar atividade" }).click();
    await sheet.getByRole("region", { name: "Atividades pendentes" }).getByText(TASK).waitFor();
    await timeline(page).getByText(TASK).waitFor();

    const note = ok<Row>(await crm(admin).from("notes").select("pipeline_id").eq("opportunity_id", card).eq("body", NOTE).single());
    const task = ok<Row>(await crm(admin).from("activities").select("pipeline_id").eq("opportunity_id", card).eq("title", TASK).single());
    assert.equal(note.pipeline_id, install, "a nota ficou no funil de origem");
    assert.equal(task.pipeline_id, install, "a atividade ficou no funil de origem");

    const type = sheet.getByLabel("Filtrar por tipo");
    const funnel = sheet.getByLabel("Filtrar por funil");
    await type.selectOption({ label: "Nota" });
    await timeline(page).getByText(TASK).waitFor({ state: "detached" });
    assert.equal(await timeline(page).getByRole("listitem").count(), 1);
    await timeline(page).getByText("Nota · Instalação").waitFor();
    await funnel.selectOption({ label: "Vendas" });
    await sheet.getByText("Nada com esses filtros").waitFor();
    await type.selectOption("");
    assert.equal(await timeline(page).getByText(NOTE).count(), 0, "o filtro por funil deixou passar a nota da Instalação");
    await funnel.selectOption("");
    await timeline(page).getByText(NOTE).waitFor();
    await fitsWidth(page);
    await timeline(page).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await shot(page, "081b-linha-do-tempo-360");
  });
});

test("vendedor consulta a mesma ficha, sem atribuir responsáveis", async () => {
  await withPage(seller, 360, async (page) => {
    await page.goto(`${BASE}/funil?oportunidade=${card}`);
    const sheet = page.getByRole("dialog");
    await funnelsOfCard(page).getByText("Instalação", { exact: true }).waitFor();
    await sheet.getByRole("list", { name: "Papéis do card" }).getByText("Técnico").waitFor();
    assert.equal(await sheet.getByRole("combobox", { name: "Técnico", exact: true }).count(), 0, "vendedor troca papel");
    assert.equal(await sheet.getByLabel("Responsável em Instalação").count(), 0, "vendedor troca o responsável do funil");
    await fitsWidth(page);
    await shot(page, "081b-ficha-vendedor-360");
    await sheet.getByRole("tab", { name: "Atividades" }).click();
    await timeline(page).getByText(NOTE).waitFor();
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "detached" });
    await page.locator('[data-testid="opportunity-card"]', { hasText: TITLE }).getByText("Também em Instalação").waitFor();
  });
});

test("admin configura a sequência entre funis e o papel do setor", async () => {
  for (const name of [FROM, TO]) ok(await crm(admin).rpc("create_pipeline", { p_company_id: A, p_name: name }));
  await withPage(adminUser(), 360, async (page) => {
    await page.goto(`${BASE}/funil/configuracoes/funis`);
    await page.getByRole("radiogroup", { name: "Funil" }).getByRole("radio", { name: FROM, exact: true }).click();
    await page.getByLabel(`Quem cuida do card no funil ${FROM}`).selectOption({ label: "Técnico" });
    await toast(page, "Papel do setor salvo");
    const saved = ok<Row>(await crm(admin).from("pipelines").select("sector_role_id").eq("company_id", A).eq("name", FROM).single());
    assert.ok(saved.sector_role_id, "o papel do setor não foi gravado");

    await page.getByRole("tab", { name: "Sequência" }).click();
    const dialog = page.getByRole("dialog");
    const create = async (from: string, to: string) => {
      await page.getByRole("button", { name: "Nova regra" }).click();
      await dialog.getByLabel("Do funil").selectOption({ label: from });
      await dialog.getByLabel("Abrir no funil").selectOption({ label: to });
      await dialog.getByRole("button", { name: "Salvar regra" }).click();
    };
    await create(FROM, TO);
    await toast(page, "Regra salva");
    await page.getByRole("list", { name: `Regras do funil ${FROM}` }).getByText(TO).waitFor();
    await create(TO, FROM);
    await dialog.getByRole("alert").filter({ hasText: "círculo" }).waitFor();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await fitsWidth(page);
    await shot(page, "081b-sequencia-360");
    await page.getByRole("button", { name: `Apagar regra de ${FROM} para ${TO}` }).click();
    await dialog.getByRole("button", { name: "Apagar regra" }).click();
    await toast(page, "Regra apagada");
    await page.getByRole("list", { name: `Regras do funil ${FROM}` }).waitFor({ state: "detached" });

    await page.getByRole("tab", { name: "Papéis do card" }).click();
    const roles = page.getByRole("list", { name: "Papéis", exact: true });
    await roles.getByText("Fixo").waitFor();
    await roles.getByRole("button", { name: "Renomear o papel Técnico" }).waitFor();
    await fitsWidth(page);
    await shot(page, "081b-papeis-360");
  });
});
