/**
 * Fase 06e (R2): o aviso de data inválida some quando a pessoa troca de modo.
 * Celular de 360 px, Supabase de DESENVOLVIMENTO. Nada é gravado pelos formulários;
 * a conta e o negócio criados para o teste são desativados e arquivados no fim.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06e-aviso-data.e2e.ts
 * (SHOTS=<pasta> salva a captura do painel depois da troca.)
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, type Account, type Row, type Session } from "./fase051-contas.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RANGE = "A data precisa estar entre 01/01/2000 e 31/12/2100.";
const OLD = "1999-05-10T10:00";

let browser: Browser;
let page: Page;
let admin: Session;
let seller: Account;
let opp: { id: string; client_id: string };

before(async () => {
  admin = await adminA();
  seller = await account(admin, "f06e-v", "Vendedor Teste E2E", "seller");
  const made = await crm(seller).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] Padaria Sol Nascente ${Date.now().toString(36)}`, client_type: "pj" },
    p_opportunity: { title: "[E2E] Usina solar 12 kWp" },
  });
  assert.equal(made.error, null, made.error?.message);
  const row = made.data as Row;
  opp = { id: row.id as string, client_id: row.client_id as string };

  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 }, locale: "pt-BR", timezoneId: "America/Fortaleza",
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(90_000);
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(seller.email);
  await page.getByLabel("Senha", { exact: true }).fill(seller.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
});

after(async () => {
  await browser?.close();
  if (opp) {
    const now = new Date().toISOString();
    await crm(admin).from("opportunities").update({ archived_at: now }).eq("id", opp.id);
    await crm(admin).from("clients").update({ archived_at: now }).eq("id", opp.client_id);
  }
  if (seller) await deactivate(admin, [seller.id]);
});

test("Funil: o aviso de data some ao trocar entre próxima atividade e contato", async () => {
  await page.goto(`${BASE}/funil?oportunidade=${opp.id}`);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("tab", { name: "Atividades" }).click();
  const warning = sheet.getByText(RANGE);
  const next = sheet.getByRole("radio", { name: "Criar próxima atividade" });
  const contact = sheet.getByRole("radio", { name: "Registrar contato realizado" });

  await sheet.getByLabel("Quando", { exact: true }).fill(OLD);
  await sheet.getByRole("button", { name: "Criar atividade" }).click();
  await warning.waitFor();
  await next.click();
  assert.equal(await warning.count(), 1, "tocar no modo já escolhido não esconde o aviso");
  await contact.click();
  await warning.waitFor({ state: "detached", timeout: 3000 });
  if (SHOTS) {
    await contact.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/r2-funil-depois-da-troca-360.png` });
  }

  await sheet.getByLabel("Quando foi", { exact: true }).fill(OLD);
  await sheet.getByRole("button", { name: "Registrar contato" }).click();
  await warning.waitFor();
  await next.click();
  await warning.waitFor({ state: "detached", timeout: 3000 });
});

test("Calendário: o aviso de data some ao trocar entre oportunidade e só o cliente", async () => {
  await page.goto(`${BASE}/calendario?visao=agenda`);
  await page.getByRole("button", { name: "Nova atividade", exact: true }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Data e hora", { exact: true }).fill(OLD);
  await form.getByRole("button", { name: "Criar atividade" }).click();
  await form.getByText(RANGE).waitFor();
  await form.getByRole("radio", { name: "Só o cliente" }).click();
  await form.getByText(RANGE).waitFor({ state: "detached", timeout: 3000 });
});

test("Novo negócio: o aviso de data não volta quando a janela é reaberta", async () => {
  await page.goto(`${BASE}/funil`);
  const button = page.getByRole("button", { name: "Nova oportunidade" }).first();
  await button.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Previsão de fechamento").fill("1999-05-10");
  await dialog.getByRole("button", { name: "Criar oportunidade" }).click();
  await dialog.getByText(RANGE).waitFor();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await dialog.waitFor({ state: "detached" });
  await button.click();
  await dialog.getByLabel("Previsão de fechamento").waitFor();
  assert.equal(await dialog.getByText(RANGE).count(), 0);
});
