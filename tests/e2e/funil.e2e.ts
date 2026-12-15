/**
 * Teste de ponta a ponta (Playwright) do Funil de vendas contra o Supabase de
 * DESENVOLVIMENTO, com login real e o app rodando em `npm run dev`.
 *
 * - Recusa rodar se a URL do Supabase não for a do projeto de dev.
 * - Os registros criados levam o prefixo "[E2E]" e são arquivados no fim.
 *
 * Execução:  npm run dev  (em outro terminal)  e  npm run test:e2e
 * Credenciais em .env.e2e.local (ignorado pelo Git): E2E_BASE_URL, E2E_EMAIL,
 * E2E_PASSWORD, CRM_DEV_PROJECT_REF, VITE_SUPABASE_URL. Opcional: E2E_SCREENSHOTS (pasta).
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { abrirResumo, botaoFunil } from "./funil-tela.ts";
import { arquivarDaExecucao } from "./limpeza";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
if (!env.E2E_EMAIL || !env.E2E_PASSWORD) throw new Error("Defina E2E_EMAIL e E2E_PASSWORD em .env.e2e.local");
if (!env.CRM_DEV_PROJECT_REF || !(env.VITE_SUPABASE_URL ?? "").includes(env.CRM_DEV_PROJECT_REF) || (env.VITE_SUPABASE_URL ?? "").includes("egwhcudzvuiymgeqxaph")) {
  throw new Error("Recusado: o E2E só roda contra o projeto Supabase de desenvolvimento.");
}

const RUN = `[E2E] ${new Date().toISOString().slice(0, 16).replace("T", " ")} ${Math.random().toString(36).slice(2, 6)}`;
let browser: Browser;
let page: Page;

async function shot(name: string, p: Page = page) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false });
}

const column = (name: string) => page.locator('[data-testid="kanban-column"]', { has: page.getByRole("heading", { name, exact: true }) });
const card = () => page.locator('[data-testid="opportunity-card"]', { hasText: RUN });

async function dragTo(source: Locator, target: Locator) {
  const s = (await source.boundingBox())!;
  const t = (await target.boundingBox())!;
  await page.mouse.move(s.x + s.width / 2, s.y + 20);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width / 2 + 10, s.y + 30, { steps: 5 });
  await page.mouse.move(t.x + t.width / 2, t.y + 80, { steps: 20 });
  await page.waitForTimeout(150);
  await page.mouse.up();
}

before(async () => {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: "pt-BR", timezoneId: "America/Fortaleza", deviceScaleFactor: 2 });
  page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(env.E2E_EMAIL!);
  await page.getByLabel("Senha").fill(env.E2E_PASSWORD!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
});

after(async () => {
  await browser?.close();
  // Arquiva o cliente e o card desta execução, mesmo que um teste tenha falhado.
  await arquivarDaExecucao(RUN);
});

test("funil abre com as 9 etapas na ordem e indicadores reais", async () => {
  await page.goto(`${BASE}/funil`);
  await botaoFunil(page, "Vendas").waitFor();
  await page.locator('[data-testid="kanban-column"]').first().waitFor();
  // O resumo começa fechado e a página não rola: quem rola são as colunas.
  assert.equal(await page.getByRole("heading", { name: "Oportunidades em andamento" }).count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), "a página do funil rola para baixo");
  const names = await page.locator('[data-testid="kanban-column"] h3').allTextContents();
  assert.deepEqual(names, [
    "Lead recebido", "Primeiro contato", "Qualificação", "Visita técnica / Levantamento",
    "Proposta em elaboração", "Proposta enviada", "Negociação", "Venda ganha", "Venda perdida",
  ]);
  await abrirResumo(page);
  await page.getByRole("list", { name: "Indicadores do funil" }).waitFor();
  // A escolha de abrir o resumo fica guardada no navegador.
  await page.reload();
  await page.getByRole("list", { name: "Indicadores do funil" }).waitFor();
});

test("cria oportunidade com cliente novo e ela aparece em Lead recebido", async () => {
  await page.getByRole("button", { name: "Nova oportunidade" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome completo / Razão social").fill(RUN);
  await dialog.getByLabel("Telefone").fill("(85) 99999-0001");
  await dialog.getByLabel("Cidade").fill("Fortaleza");
  await dialog.getByLabel("Tipo de projeto").selectOption({ label: "Usina solar 10 kWp" });
  await dialog.getByLabel("Valor estimado (R$)").fill("45.000,50");
  await shot("01-nova-oportunidade");
  await dialog.getByRole("button", { name: "Criar oportunidade" }).click();
  await dialog.waitFor({ state: "hidden" });
  await column("Lead recebido").locator('[data-testid="opportunity-card"]', { hasText: RUN }).waitFor();
  await assert.doesNotReject(card().getByText("R$ 45.000,50").waitFor());
  await shot("02-kanban-com-card");
});

test("arrastar para Primeiro contato grava a movimentação no histórico", async () => {
  await dragTo(card(), column("Primeiro contato"));
  await column("Primeiro contato").locator('[data-testid="opportunity-card"]', { hasText: RUN }).waitFor();
  await page.getByText("Movimentação registrada").first().waitFor();
  // Recarrega: a etapa vem do banco, não só da tela.
  await page.reload();
  await column("Primeiro contato").locator('[data-testid="opportunity-card"]', { hasText: RUN }).waitFor();

  await card().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("tab", { name: "Atividades" }).click();
  const timeline = sheet.getByRole("list", { name: "Linha do tempo do card" });
  await timeline.getByText('Etapa alterada de "Lead recebido" para "Primeiro contato"').waitFor();
  await timeline.getByText(env.E2E_AUTHOR_NAME ?? "E2E Funil (teste automatizado)").first().waitFor();
  await shot("03-historico");
});

test("registra contato, cria próxima atividade e adiciona observação", async () => {
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("tab", { name: "Atividades" }).click();
  await sheet.getByRole("radio", { name: "Contato feito" }).click();
  await sheet.getByLabel("Título", { exact: true }).fill("Primeira ligação feita");
  await sheet.getByRole("button", { name: "Registrar contato" }).click();
  await sheet.getByText("Primeira ligação feita").waitFor();

  await sheet.getByRole("radio", { name: "Próxima atividade" }).click();
  await sheet.getByLabel("Tipo", { exact: true }).selectOption("technical_visit");
  await sheet.getByLabel("Título", { exact: true }).fill("Visita para levantamento");
  await sheet.getByRole("button", { name: "Criar atividade" }).click();
  await sheet.getByRole("region", { name: "Atividades pendentes" }).getByText("Visita para levantamento").waitFor();

  await sheet.getByRole("radio", { name: "Nota" }).click();
  await sheet.getByLabel("Nova observação").fill("Cliente quer orçamento com e sem baterias.");
  await sheet.getByRole("button", { name: "Adicionar observação" }).click();
  const timeline = sheet.getByRole("list", { name: "Linha do tempo do card" });
  await timeline.getByText("Cliente quer orçamento com e sem baterias.").waitFor();
  await timeline.getByText("Primeira ligação feita").waitFor();
  await timeline.getByText("Visita para levantamento").waitFor();
  await shot("04-detalhe-atividades");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  await card().getByText(/Sem próxima atividade/).waitFor({ state: "detached" });
});

test("Venda perdida exige motivo e mostra o motivo no card", async () => {
  await card().getByRole("button", { name: /Ações de/ }).click();
  await page.getByRole("menuitem", { name: "Venda perdida" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Confirmar perda" }).click();
  await dialog.getByText("Informe o motivo da perda").waitFor();
  await dialog.getByLabel("Motivo da perda (obrigatório)").selectOption({ label: "Outro" });
  await dialog.getByLabel("Descreva o motivo (obrigatório)").fill("Preço acima do orçamento (teste E2E)");
  await shot("05-motivo-perda");
  await dialog.getByRole("button", { name: "Confirmar perda" }).click();
  await dialog.waitFor({ state: "hidden" });
  await column("Venda perdida").locator('[data-testid="opportunity-card"]', { hasText: RUN }).getByText("Motivo: Preço acima do orçamento (teste E2E)").waitFor();
});

test("pesquisa e foco rápido encontram a oportunidade", async () => {
  await page.getByLabel("Pesquisar oportunidades").fill(RUN);
  await page.getByText(/1 oportunidade encontrada/).waitFor();
  await page.getByRole("radio", { name: "Perdidas" }).click();
  await card().waitFor();
  await page.getByRole("radio", { name: "Paradas" }).click();
  await card().waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Limpar filtros" }).click();
});

test("celular (390 px) e tema escuro", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "pt-BR", timezoneId: "America/Fortaleza", storageState: await page.context().storageState() });
  const mobile = await ctx.newPage();
  await mobile.goto(`${BASE}/funil`);
  await mobile.locator('[data-testid="kanban-column"]').first().waitFor();
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight), "a página do funil rola para baixo no celular");
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `página não pode rolar na horizontal (sobra ${overflow}px)`);
  await shot("06-celular", mobile);
  await mobile.evaluate(() => { localStorage.setItem("lion-crm-theme", "dark"); });
  await mobile.reload();
  await mobile.locator('[data-testid="kanban-column"]').first().waitFor();
  await shot("07-celular-escuro", mobile);
  await ctx.close();
});

test("arquivar remove do funil (histórico preservado)", async () => {
  await page.getByLabel("Pesquisar oportunidades").fill(RUN);
  await card().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Arquivar" }).click();
  await page.getByRole("dialog", { name: "Arquivar oportunidade?" }).getByRole("button", { name: "Arquivar" }).click();
  await card().waitFor({ state: "detached" });
});
