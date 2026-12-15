/**
 * Fase 08b: telas dos vários funis, no Supabase de DESENVOLVIMENTO.
 *
 * O administrador monta um funil, o vendedor envia o próprio card para
 * "Instalação" e o gerente confere que não edita colunas. Imagens em 360 px e
 * no computador.
 *
 * Contas "e2e-f051-qa-f08b-*" são desativadas no fim; cards e clientes "[E2E]"
 * desta execução são arquivados e o funil de teste é apagado.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase08b-funis.e2e.ts
 * (E2E_SCREENSHOTS=<pasta> salva capturas.)
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, type Account, type Row, type Session } from "./fase051-contas.ts";
import { abrirResumo, botaoFunil, escolherFunil } from "./funil-tela.ts";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
const RUN = `f08b-${Date.now().toString(36)}`;
const FUNNEL = `[E2E] Funil ${RUN}`;
const RENAMED = `[E2E] Obra ${RUN}`;

type Size = "celular" | "computador";
type Who = { email: string; password: string };

let browser: Browser;
let admin: Session;
let seller: Account, manager: Account;
const activities: string[] = [];

async function withPage(who: Who, size: Size, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    locale: "pt-BR", timezoneId: "America/Fortaleza",
    ...(size === "celular"
      ? { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1440, height: 900 } }),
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

/** Nada de rolagem lateral da página (o quadro rola dentro dele). */
const fitsWidth = async (page: Page) =>
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "a página rola de lado");

const picker = (page: Page) => page.getByRole("radiogroup", { name: "Funil" });
const pick = (page: Page, name: string) => picker(page).getByRole("radio", { name, exact: true }).click();
const toast = (page: Page, text: string) => page.getByText(text).first().waitFor();
const columnRows = (page: Page, funnel: string) =>
  page.getByRole("list", { name: `Colunas do funil ${funnel}` }).locator('[data-testid="funnel-column-row"] div > p:first-child');

async function openKanban(page: Page) {
  await page.goto(`${BASE}/funil`);
  await botaoFunil(page).waitFor();
  await page.locator('[data-testid="kanban-column"]').first().waitFor();
}

async function openColumns(page: Page) {
  await page.goto(`${BASE}/funil/configuracoes/funis`);
  await page.getByRole("heading", { name: "Funis e colunas" }).waitFor();
}

/** Cria um card em "Vendas" pelo banco, com o responsável pedido. */
async function deal(owner: { id: string; c: Session["c"] }, label: string) {
  const made = await crm(owner).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] ${label} ${RUN}`, client_type: "pf", phone: "85988887777" },
    p_opportunity: { title: `[E2E] ${label} ${RUN}`, estimated_value: "100", owner_id: owner.id },
  });
  assert.equal(made.error, null, made.error?.message);
  return (made.data as Row).id as string;
}

before(async () => {
  admin = await adminA();
  seller = await account(admin, "f08b-v", "[E2E] Vendedor 08B", "seller");
  manager = await account(admin, "f08b-ger", "[E2E] Gerente 08B", "manager");
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (!admin) return;
  for (const id of activities) await crm(admin).from("activities").delete().eq("id", id);
  const now = new Date().toISOString();
  const clients = (await crm(admin).from("clients").select("id").eq("company_id", A).like("name", `%${RUN}%`)).data as Row[] | null;
  for (const { id } of clients ?? []) {
    await crm(admin).from("opportunities").update({ archived_at: now }).eq("client_id", id as string).is("archived_at", null);
    await crm(admin).from("clients").update({ archived_at: now }).eq("id", id as string);
  }
  // Sobra só se o teste parou no meio.
  const funnels = (await crm(admin).from("pipelines").select("id").eq("company_id", A).like("name", `%${RUN}%`)).data as Row[] | null;
  for (const { id } of funnels ?? []) await crm(admin).rpc("delete_pipeline", { p_pipeline_id: id });
  await deactivate(admin, [seller, manager].filter(Boolean).map((a) => a.id));
});

const adminUser = (): Who => ({ email: env.E2E_ADMIN_EMAIL!, password: env.E2E_ADMIN_PASSWORD! });

test("admin cria funil e coluna, renomeia, reordena e apaga a coluna vazia", async () => {
  await withPage(adminUser(), "computador", async (page) => {
    await openColumns(page);
    await page.getByRole("button", { name: "Novo funil" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nome do funil").fill(FUNNEL);
    await dialog.getByRole("button", { name: "Criar funil" }).click();
    await page.getByRole("heading", { name: `Funil ${FUNNEL}` }).waitFor();
    await columnRows(page, FUNNEL).nth(3).waitFor();

    await page.getByRole("button", { name: "Nova coluna" }).click();
    await dialog.getByLabel("Nome da coluna").fill("Vistoria");
    await dialog.getByRole("button", { name: "Criar coluna" }).click();
    await toast(page, "Coluna criada");
    await columnRows(page, FUNNEL).nth(4).waitFor();
    assert.deepEqual(await columnRows(page, FUNNEL).allTextContents(),
      ["A fazer", "Em andamento", "Vistoria", "Concluído", "Perdido/Cancelado"]);

    await page.getByRole("button", { name: "Renomear", exact: true }).click();
    await dialog.getByLabel("Nome do funil").fill(RENAMED);
    await dialog.getByRole("button", { name: "Salvar nome" }).click();
    await page.getByRole("heading", { name: `Funil ${RENAMED}` }).waitFor();

    await page.getByRole("button", { name: "Opções de Vistoria" }).click();
    await page.getByRole("menuitem", { name: "Renomear" }).click();
    await dialog.getByLabel("Nome da coluna").fill("Vistoria técnica");
    await dialog.getByRole("button", { name: "Salvar nome" }).click();
    await toast(page, "Coluna renomeada");

    await page.getByRole("button", { name: "Subir Vistoria técnica" }).click();
    await toast(page, "Ordem salva");
    // Recarrega: a ordem vem do banco, não só da tela.
    await page.reload();
    await pick(page, RENAMED);
    await columnRows(page, RENAMED).nth(4).waitFor();
    assert.deepEqual(await columnRows(page, RENAMED).allTextContents(),
      ["A fazer", "Vistoria técnica", "Em andamento", "Concluído", "Perdido/Cancelado"]);
    await shot(page, "08b-colunas-computador");

    await page.getByRole("button", { name: "Opções de Vistoria técnica" }).click();
    await page.getByRole("menuitem", { name: "Apagar" }).click();
    await dialog.getByRole("button", { name: "Apagar coluna" }).click();
    await toast(page, "Coluna apagada");
    await page.getByText("Vistoria técnica", { exact: true }).waitFor({ state: "detached" });
  });

  await withPage(adminUser(), "celular", async (page) => {
    await openColumns(page);
    await pick(page, RENAMED);
    await columnRows(page, RENAMED).nth(3).waitFor();
    await fitsWidth(page);
    await shot(page, "08b-colunas-360");
    await page.getByRole("list", { name: `Colunas do funil ${RENAMED}` }).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(page, "08b-colunas-lista-360");

    await page.getByRole("button", { name: "Apagar funil" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Apagar funil" }).click();
    await toast(page, "Funil apagado");
    await picker(page).getByRole("radio", { name: RENAMED }).waitFor({ state: "detached" });
  });
});

test("coluna com card não é apagada: a tela explica o que fazer", async () => {
  await deal(admin, "Card preso");
  await withPage(adminUser(), "computador", async (page) => {
    await openColumns(page);
    await pick(page, "Vendas");
    const rows = columnRows(page, "Vendas");
    await rows.first().waitFor();
    await page.getByRole("list", { name: "Colunas do funil Vendas" }).getByText(/^\d+ cards?$/).first().waitFor();
    await page.getByRole("button", { name: "Opções de Lead recebido" }).click();
    await page.getByRole("menuitem", { name: "Apagar" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: /A coluna “Lead recebido” tem \d+ cards?/ }).waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Apagar coluna" }).count(), 0);
    await dialog.getByRole("button", { name: "Entendi" }).click();
    await rows.filter({ hasText: "Lead recebido" }).waitFor();
  });
});

test("vendedor envia o próprio card para Instalação e marca a venda como ganha", async () => {
  const id = await deal(seller, "Obra ganha");

  await withPage(seller, "computador", async (page) => {
    await openKanban(page);
    await shot(page, "08b-kanban-seletor-computador");
    await abrirResumo(page);
    assert.equal(await page.getByRole("link", { name: "Funis e colunas" }).count(), 0, "vendedor não vê a configuração");
    await botaoFunil(page).click();
    await page.getByRole("menuitemradio", { name: "Vendas", exact: true }).waitFor();
    assert.equal(await page.getByRole("menuitem").count(), 0, "o seletor do vendedor tem atalho de configuração");
    await page.keyboard.press("Escape");

    await page.goto(`${BASE}/funil?oportunidade=${id}`);
    await page.getByRole("button", { name: "Enviar para outro funil" }).click();
    const send = page.getByRole("dialog", { name: "Enviar para outro funil" });
    await send.getByLabel("Funil de destino").selectOption({ label: "Instalação" });
    await shot(page, "08b-enviar-computador");
    await send.getByRole("button", { name: "Cancelar" }).click();
  });

  await withPage(seller, "celular", async (page) => {
    await openKanban(page);
    await fitsWidth(page);
    await shot(page, "08b-kanban-seletor-360");
    await page.locator('[data-testid="kanban-column"]').first().evaluate((el) => el.scrollIntoView({ block: "start" }));
    await shot(page, "08b-kanban-quadro-360");

    await page.goto(`${BASE}/funil?oportunidade=${id}`);
    await page.getByRole("button", { name: "Enviar para outro funil" }).click();
    const send = page.getByRole("dialog", { name: "Enviar para outro funil" });
    await send.getByLabel("Funil de destino").selectOption({ label: "Instalação" });
    assert.equal(await send.getByLabel("Responsável nesse funil").count(), 0, "vendedor não troca o responsável");
    await shot(page, "08b-enviar-360");
    await send.getByRole("button", { name: "Enviar card" }).click();
    await toast(page, "Card enviado para o funil “Instalação”");

    // É o mesmo card: aparece nos dois funis, com um histórico só.
    const funnels = page.getByRole("list", { name: "Funis do card" });
    await funnels.getByText("Instalação", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Atividades" }).click();
    await page.getByRole("list", { name: "Linha do tempo do card" }).getByText('Aberto no funil "Instalação"').waitFor();
    await page.getByRole("tab", { name: "Resumo" }).click();
    await funnels.getByRole("button", { name: "Ir para o funil Instalação" }).click();
    await funnels.getByRole("button", { name: "Ir para o funil Vendas" }).waitFor();
    await fitsWidth(page);
    await shot(page, "081b-mesmo-card-instalacao-360");

    await funnels.getByRole("button", { name: "Ir para o funil Vendas" }).click();
    await funnels.getByRole("button", { name: "Ir para o funil Instalação" }).waitFor();
    await page.getByRole("button", { name: "Mover etapa" }).click();
    const move = page.getByRole("dialog").last();
    await move.getByLabel("Nova etapa").selectOption({ label: "Venda ganha" });
    await move.getByRole("button", { name: "Mover", exact: true }).click();
    await toast(page, "Movimentação registrada");

    // O funil escolhido é lembrado.
    await page.goto(`${BASE}/funil`);
    await escolherFunil(page, "Instalação");
    await page.locator('[data-testid="opportunity-card"]', { hasText: RUN }).waitFor();
    await page.reload();
    await botaoFunil(page, "Instalação").waitFor();
  });
});

test("admin abre a configuração pelo seletor, com o Resumo fechado", async () => {
  await withPage(adminUser(), "celular", async (page) => {
    await openKanban(page);
    await botaoFunil(page).click();
    await page.getByRole("menuitem", { name: "Regras do funil" }).waitFor();
    await page.getByRole("menuitem", { name: "Funis e colunas" }).click();
    await page.getByRole("heading", { name: "Funis e colunas" }).waitFor();
  });
});

test("gerente ajusta o prazo, mas não edita funis nem colunas", async () => {
  await withPage(manager, "computador", async (page) => {
    await openColumns(page);
    await page.getByRole("button", { name: "Salvar prazo" }).waitFor();
    for (const name of ["Novo funil", "Nova coluna", "Apagar funil", "Renomear"]) {
      assert.equal(await page.getByRole("button", { name, exact: true }).count(), 0, `gerente vê "${name}"`);
    }
    assert.equal(await page.getByRole("list", { name: /Colunas do funil/ }).count(), 0);
  });
});

test("Relatórios começam no funil Vendas e trocam de funil", async () => {
  for (const size of ["celular", "computador"] as const) {
    await withPage(adminUser(), size, async (page) => {
      await page.goto(`${BASE}/relatorios`);
      const funnel = page.getByLabel("Funil", { exact: true });
      await funnel.waitFor();
      assert.equal(await funnel.inputValue(), "");
      await funnel.selectOption({ label: "Instalação" });
      await page.getByRole("region", { name: "Números do período" }).waitFor();
      if (size === "celular") await page.getByRole("button", { name: /^Filtros/ }).click();
      await page.getByLabel("Origem").selectOption({ label: "Indicação" });
      await page.getByText("Atividades em negócios de colegas não entram nos totais filtrados.").waitFor();
      await page.getByRole("region", { name: "Números do período" }).waitFor();
      await fitsWidth(page);
      await shot(page, `08b-relatorios-${size === "celular" ? "360" : "computador"}`);
    });
  }
});

test("Calendário, ficha, regras e link mostram o card de outro funil", async () => {
  const funnel = await crm(admin).from("pipelines").select("id").eq("company_id", A).eq("name", "Instalação").single();
  assert.equal(funnel.error, null, funnel.error?.message);
  const title = `[E2E] Obra em campo ${RUN}`;
  const made = await crm(admin).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: title, client_type: "pf", phone: "85988887777" },
    p_opportunity: { title, estimated_value: "100", owner_id: admin.id, pipeline_id: (funnel.data as Row).id },
  });
  assert.equal(made.error, null, made.error?.message);
  const opp = made.data as Row;
  const task = await crm(admin).from("activities").insert({
    company_id: A, activity_type: "call", owner_id: admin.id, opportunity_id: opp.id, client_id: opp.client_id,
    title: `[E2E] Ligar para a obra ${RUN}`, due_at: new Date().toISOString(),
  }).select("id").single();
  assert.equal(task.error, null, task.error?.message);
  activities.push((task.data as Row).id as string);

  for (const size of ["celular", "computador"] as const) {
    const suffix = size === "celular" ? "360" : "computador";
    await withPage(adminUser(), size, async (page) => {
      await page.goto(`${BASE}/clientes/${opp.client_id as string}`);
      await page.getByRole("tab", { name: /^Oportunidades/ }).click();
      const inFunnel = page.getByText(/Funil Instalação/).first();
      await inFunnel.waitFor();
      await inFunnel.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await fitsWidth(page);
      await shot(page, `08b-ficha-${suffix}`);

      await page.goto(`${BASE}/calendario?visao=agenda`);
      const inCalendar = page.getByText("Funil Instalação", { exact: true }).first();
      await inCalendar.waitFor();
      if (size === "celular") await inCalendar.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await fitsWidth(page);
      await shot(page, `08b-calendario-${suffix}`);

      // Card de outro funil aberto pelo endereço.
      await page.goto(`${BASE}/funil?oportunidade=${opp.id as string}`);
      await page.getByRole("dialog").getByRole("heading", { name: title }).waitFor();

      await page.goto(`${BASE}/funil/configuracoes`);
      await page.getByRole("heading", { name: "Regras do funil" }).waitFor();
      await page.getByText("Funil Instalação").first().waitFor();
      await page.getByText("Funil Instalação").first().evaluate((el) => el.scrollIntoView({ block: "center" }));
      await fitsWidth(page);
      await shot(page, `08b-regras-${suffix}`);
    });
  }
});
