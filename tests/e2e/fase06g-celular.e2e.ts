/**
 * Fase 06g: dois ajustes de celular (360 px), Supabase de DESENVOLVIMENTO.
 *   G1: "Nova oportunidade" com nome de cliente longo não rola para o lado nem corta campos.
 *   G2: sem rede, "Salvar regras" e "Voltar ao padrão" liberam junto com o aviso.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06g-celular.e2e.ts
 * (SHOTS=<pasta> salva capturas.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, URL_, type Account, type Row, type Session } from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RUN = `qa06g-${Date.now().toString(36)}`;
const LONG_NAME = `[E2E] Cooperativa Agroindustrial dos Produtores de Caju do Sertão Central do Ceará ${RUN}`;
const MODES = ["sinal ruim", "modo avião"] as const;

let browser: Browser;
let admin: Session;
let manager: Account;
let clientId: string;
let createdSettings = false;

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  assert.ok(LONG_NAME.length >= 80, "o nome de teste precisa ter 80 caracteres ou mais");
  admin = await adminA();
  manager = await account(admin, "f06g-ger", "[E2E] QA Gerente 06G", "manager");
  const made = await crm(manager).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: LONG_NAME, client_type: "pj", phone: "85988885555", city: "São Gonçalo do Amarante" },
    p_opportunity: { title: `[E2E] Usina ${RUN}` },
  });
  assert.equal(made.error, null, made.error?.message);
  clientId = (made.data as Row).client_id as string;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  const now = new Date().toISOString();
  for (const [table, col] of [["opportunities", "title"], ["clients", "name"]] as const) {
    await crm(admin).from(table).update({ archived_at: now }).eq("company_id", A).like(col, `%${RUN}%`);
  }
  if (manager) await deactivate(admin, [manager.id]);
});

async function withPage(path: string, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 }, locale: "pt-BR", timezoneId: "America/Fortaleza",
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  try {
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
    await run(page);
  } finally {
    await context.close();
  }
}

/** O diálogo não rola para o lado e todo campo e botão está inteiro dentro dele. */
async function expectFits(page: Page, dialog: Locator, name: string) {
  await page.waitForTimeout(400); // fim da animação de abertura
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  const found = await dialog.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const cut = [...el.querySelectorAll("input, select, textarea, button")]
      .filter((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1); })
      .map((c) => c.id || c.textContent?.trim().slice(0, 30) || c.tagName);
    return { wide: el.scrollWidth - el.clientWidth, cut, out: box.left < 0 || box.right > window.innerWidth };
  });
  assert.ok(found.wide <= 0, `${name}: o diálogo rola ${found.wide}px para o lado`);
  assert.deepEqual(found.cut, [], `${name}: campos cortados`);
  assert.ok(!found.out, `${name}: o diálogo passa da tela`);
}

const PROJECT_FIELDS = ["#no-project", "#no-title", "#no-value", "#no-source", "#no-owner", "#no-stage", "#no-close"];
const CLIENT_FIELDS = ["#no-client", "#no-type", "#no-phone", "#no-whats", "#no-city", "#no-state", "#no-email"];
async function expectFields(dialog: Locator, ids: string[]) {
  for (const id of ids) assert.ok(await dialog.locator(id).isVisible(), `campo ${id} não apareceu`);
}

describe("G1: Nova oportunidade com nome de cliente longo", () => {
  test("aberta pela ficha do cliente", () => withPage(`/clientes/${clientId}`, async (page) => {
    await page.getByRole("button", { name: "Nova oportunidade" }).first().click();
    const d = page.getByRole("dialog");
    await d.locator("#no-project").waitFor();
    await expectFields(d, PROJECT_FIELDS);
    await expectFits(page, d, "ficha-cliente-escolhido");
    await d.getByRole("button", { name: "Trocar" }).click();
    await expectFields(d, [...CLIENT_FIELDS, ...PROJECT_FIELDS]);
    await expectFits(page, d, "ficha-cadastro-rapido");
  }));

  test("aberta pelo Funil, com a sugestão de cadastro parecido", () => withPage("/funil", async (page) => {
    await page.getByRole("button", { name: "Nova oportunidade" }).click();
    const d = page.getByRole("dialog");
    await d.locator("#no-client").fill(RUN);
    await d.locator("#no-client").fill(LONG_NAME.slice(6, 40));
    const similar = d.getByRole("region", { name: "Clientes já cadastrados" });
    await similar.waitFor();
    await expectFields(d, [...CLIENT_FIELDS, ...PROJECT_FIELDS]);
    await expectFits(page, d, "funil-sugestao");
    await similar.getByRole("button").filter({ hasText: RUN }).click();
    await d.getByRole("button", { name: "Trocar" }).waitFor();
    await expectFits(page, d, "funil-cliente-escolhido");
  }));
});

/** O aviso de erro sai na hora (antes eram ~16 s) e o botão volta ao normal junto com ele. */
async function released(page: Page, button: Locator, name: string) {
  const alert = page.getByRole("alert").filter({ hasText: OFFLINE_MESSAGE }).first();
  const fast = await alert.waitFor({ timeout: 5000 }).then(() => true, () => false);
  assert.ok(fast, `${name}: sem aviso de erro em 5 s (botão preso em "Salvando…")`);
  const free = await button.and(page.locator(":enabled")).waitFor({ timeout: 1500 }).then(() => true, () => false);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[^a-z0-9]+/gi, "-")}.png` });
  assert.ok(free, `${name}: o botão continuou preso depois do aviso`);
}

async function cut(page: Page, mode: (typeof MODES)[number]) {
  if (mode === "modo avião") await page.context().setOffline(true);
  else await page.route(`${URL_}/**`, (route) => route.abort());
}

describe("G2: Regras do funil sem rede", () => {
  before(async () => {
    // "Voltar ao padrão" só liga com regras próprias; cria se a empresa usa o padrão.
    const now = await crm(manager).from("company_settings").select("company_id").eq("company_id", A);
    assert.equal(now.error, null, now.error?.message);
    if (now.data!.length) return;
    await withPage("/funil/configuracoes", async (page) => {
      await page.locator("#cfg-days").fill("8");
      await page.getByRole("button", { name: "Salvar regras" }).click();
      await page.getByText("Regras do funil salvas").waitFor();
      createdSettings = true;
    });
  });

  after(async () => {
    if (!createdSettings) return;
    await withPage("/funil/configuracoes", async (page) => {
      await page.getByRole("button", { name: "Voltar ao padrão" }).click();
      await page.getByText("Regras voltaram ao padrão").waitFor();
    });
  });

  for (const mode of MODES) {
    test(`Salvar regras, ${mode}`, () => withPage("/funil/configuracoes", async (page) => {
      const days = page.locator("#cfg-days");
      const other = (await days.inputValue()) === "9" ? "10" : "9";
      await days.fill(other);
      await cut(page, mode);
      await page.getByRole("button", { name: "Salvar regras" }).click();
      await released(page, page.getByRole("button", { name: "Salvar regras" }), `salvar ${mode}`);
      assert.equal(await days.inputValue(), other, "o que foi digitado mudou");
    }));

    test(`Voltar ao padrão, ${mode}`, () => withPage("/funil/configuracoes", async (page) => {
      const reset = page.getByRole("button", { name: "Voltar ao padrão" });
      await reset.and(page.locator(":enabled")).waitFor();
      await cut(page, mode);
      await reset.click();
      await released(page, reset, `voltar ao padrao ${mode}`);
    }));
  }
});
