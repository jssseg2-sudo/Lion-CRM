/**
 * Fase 06f: a internet cai com dados já na tela, em celular de 360 px, Supabase de DESENVOLVIMENTO.
 *   O1: o que estava sendo digitado continua lá e aparece só a faixa "Sem conexão".
 *   O2: no Calendário, o botão libera junto com o aviso.
 * Dois jeitos de ficar sem internet, como na 06e: "sinal ruim" (o servidor não responde)
 * e "modo avião" (o aparelho sabe que está desconectado).
 * Os casos esperam a atualização de verdade (30 s ou mais), por isso rodam em paralelo.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06f-sem-internet-digitado.e2e.ts
 * (SHOTS=<pasta> salva uma captura de cada caso.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, URL_, type Account, type Row, type Session } from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RUN = `qa06f-${Date.now().toString(36)}`;
const MODES = ["sinal ruim", "modo avião"] as const;
type Mode = (typeof MODES)[number];
/** Passa do tempo em que os dados são considerados novos; antes disso o app não atualiza. */
const STALE_MS = 31_000;

let browser: Browser;
let admin: Session;
let manager: Account;
let deal: { id: string; client_id: string };

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  admin = await adminA();
  manager = await account(admin, "f06f-ger", "[E2E] QA Gerente 06F", "manager");
  const made = await crm(manager).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] Padaria ${RUN}`, client_type: "pj", phone: "85988886666" },
    p_opportunity: { title: `[E2E] Usina ${RUN}` },
  });
  assert.equal(made.error, null, made.error?.message);
  const o = made.data as Row;
  deal = { id: o.id as string, client_id: o.client_id as string };
  for (const mode of MODES) {
    const r = await crm(manager).from("activities").insert({
      company_id: A, activity_type: "call", opportunity_id: deal.id, client_id: deal.client_id,
      title: `[E2E] visitar ${mode} ${RUN}`, due_at: new Date().toISOString(),
    });
    assert.equal(r.error, null, r.error?.message);
  }
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  const now = new Date().toISOString();
  await crm(admin).from("activities").delete().eq("company_id", A).like("title", `%${RUN}%`);
  for (const [table, col] of [["opportunities", "title"], ["clients", "name"]] as const) {
    await crm(admin).from(table).update({ archived_at: now }).eq("company_id", A).like(col, `%${RUN}%`);
  }
  if (manager) await deactivate(admin, [manager.id]);
});

async function open(path: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 }, locale: "pt-BR", timezoneId: "America/Fortaleza",
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(90_000);
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(manager.email);
  await page.getByLabel("Senha", { exact: true }).fill(manager.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  return page;
}

async function cut(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(true);
  else await page.route(`${URL_}/**`, (route) => route.abort());
}
async function restore(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(false);
  else await page.unroute(`${URL_}/**`);
}
/** Sinal oscilando: o navegador avisa que voltou, a tela tenta atualizar e não consegue. */
const flap = (page: Page) =>
  page.evaluate(() => { dispatchEvent(new Event("offline")); dispatchEvent(new Event("online")); });

/** A faixa aparece em `where`, o que foi digitado continua e a tela de erro não entra. */
async function expectKept(page: Page, where: Page | Locator, fields: [Locator, string][], name: string, timeout = 30_000) {
  const notice = where.locator("[data-stale-notice]").filter({ hasText: OFFLINE_MESSAGE }).first();
  const seen = await notice.waitFor({ timeout }).then(() => true, () => false);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[^a-z0-9]+/gi, "-")}.png` });
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  assert.doesNotMatch(text, /Não foi possível carregar/, `${name}: a tela de erro tomou o lugar dos dados`);
  assert.ok(seen, `${name}: sem a faixa de "Sem conexão"`);
  for (const [field, value] of fields) assert.equal(await field.inputValue(), value, `${name}: o que foi digitado mudou`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(wide <= 0, `${name}: rolagem lateral de ${wide}px`);
}

async function withPage(path: string, run: (page: Page) => Promise<void>) {
  const page = await open(path);
  try {
    await run(page);
  } finally {
    await page.context().close();
  }
}

for (const mode of MODES) {
  describe(`${mode}: o que foi digitado continua`, { concurrency: 4 }, () => {
    test("Funil, Nova oportunidade (atualização automática)", () => withPage("/funil", async (page) => {
      await page.getByRole("button", { name: "Nova oportunidade" }).click();
      const d = page.getByRole("dialog");
      await d.locator("#no-client").fill("Maria do Teste");
      await d.locator("#no-phone").fill("85912345678");
      await cut(page, mode);
      const fields: [Locator, string][] = [[d.locator("#no-client"), "Maria do Teste"], [d.locator("#no-phone"), "85912345678"]];
      await expectKept(page, d, fields, `${mode} nova oportunidade`, 90_000);
      // A internet volta: "Tentar de novo" tira a faixa.
      await restore(page, mode);
      await d.getByRole("button", { name: "Cancelar" }).click();
      const banner = page.locator("[data-stale-notice]");
      await banner.getByRole("button", { name: "Tentar de novo" }).click({ timeout: 5000 }).catch(() => {});
      await banner.waitFor({ state: "detached" });
    }));

    test("Funil, título da atividade no painel (atualização automática)", () =>
      withPage(`/funil?oportunidade=${deal.id}`, async (page) => {
        const sheet = page.getByRole("dialog");
        await sheet.getByRole("tab", { name: "Atividades" }).click();
        await sheet.getByLabel("Título").fill("Retornar na sexta");
        await cut(page, mode);
        await expectKept(page, sheet, [[sheet.getByLabel("Título"), "Retornar na sexta"]], `${mode} atividade no painel`, 90_000);
      }));

    test("Clientes, Novo cliente", () => withPage("/clientes", async (page) => {
      await page.getByRole("button", { name: "Novo cliente" }).click();
      const d = page.getByRole("dialog");
      await d.locator("#cf-name").fill("João do Teste");
      await page.waitForTimeout(STALE_MS);
      await cut(page, mode);
      await flap(page);
      await expectKept(page, d, [[d.locator("#cf-name"), "João do Teste"]], `${mode} novo cliente`);
    }));

    test("ficha do cliente, observação", () => withPage(`/clientes/${deal.client_id}`, async (page) => {
      await page.getByRole("tab", { name: /Observações/ }).click();
      await page.locator("#client-note").fill("Pediu orçamento de 12 placas");
      await page.waitForTimeout(STALE_MS);
      await cut(page, mode);
      await flap(page);
      await expectKept(page, page, [[page.locator("#client-note"), "Pediu orçamento de 12 placas"]], `${mode} observação na ficha`);
    }));

    test("Membros, Novo membro", () => withPage("/membros", async (page) => {
      await page.getByRole("button", { name: "Novo membro" }).click();
      const d = page.getByRole("dialog");
      await d.locator("#new-name").fill("Pessoa do Teste");
      await page.waitForTimeout(STALE_MS);
      await cut(page, mode);
      await flap(page);
      await expectKept(page, d, [[d.locator("#new-name"), "Pessoa do Teste"]], `${mode} novo membro`);
    }));

    test("Calendário, Nova atividade", () => withPage("/calendario?visao=agenda", async (page) => {
      await page.getByRole("button", { name: "Nova atividade" }).click();
      const d = page.getByRole("dialog");
      await d.locator("#cal-title").fill("Levar a proposta");
      await page.waitForTimeout(STALE_MS);
      await cut(page, mode);
      await flap(page);
      await expectKept(page, d, [[d.locator("#cal-title"), "Levar a proposta"]], `${mode} nova atividade`);
    }));

    test("Regras do funil, dias para parada", () => withPage("/funil/configuracoes", async (page) => {
      await page.locator("#cfg-days").fill("9");
      // As regras ficam "novas" por até 60 s.
      await page.waitForTimeout(61_000);
      await cut(page, mode);
      await flap(page);
      await expectKept(page, page, [[page.locator("#cfg-days"), "9"]], `${mode} regras do funil`);
    }));
  });

  describe(`${mode}: no Calendário o botão libera junto com o aviso`, () => {
    /** Depois do aviso, o botão precisa voltar ao normal quase na hora (antes eram ~15 s). */
    async function released(page: Page, button: Locator) {
      const toast = page.locator("[data-sonner-toast]").filter({ hasText: OFFLINE_MESSAGE }).first();
      await toast.waitFor();
      await button.and(page.locator(":enabled")).waitFor({ timeout: 1500 });
    }

    test("Mudar data", () => withPage("/calendario?visao=agenda", async (page) => {
      const card = page.getByTestId("calendar-activity").filter({ hasText: `visitar ${mode} ${RUN}` }).first();
      await card.getByRole("button", { name: "Mudar data" }).click();
      const d = page.getByRole("dialog");
      await d.locator("#cal-new-due").fill("2027-01-15T10:00");
      await cut(page, mode);
      await d.getByRole("button", { name: "Salvar data" }).click();
      await released(page, d.getByRole("button", { name: "Salvar data" }));
      assert.equal(await d.locator("#cal-new-due").inputValue(), "2027-01-15T10:00");
    }));

    test("Editar", () => withPage("/calendario?visao=agenda", async (page) => {
      const card = page.getByTestId("calendar-activity").filter({ hasText: `visitar ${mode} ${RUN}` }).first();
      await card.getByText(`visitar ${mode} ${RUN}`).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("button", { name: "Editar" }).click();
      await sheet.locator("#cal-edit-description").fill("Levar a fatura de energia");
      await cut(page, mode);
      await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
      await released(page, sheet.getByRole("button", { name: "Salvar", exact: true }));
      assert.equal(await sheet.locator("#cal-edit-description").inputValue(), "Levar a fatura de energia");
    }));
  });
}
