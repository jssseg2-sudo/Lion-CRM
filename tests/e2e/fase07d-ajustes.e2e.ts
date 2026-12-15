/**
 * Fase 07d: três ajustes de tela, no Supabase de DESENVOLVIMENTO.
 *   R2: vendedor desativado com números sai "(inativo)" na tabela, na lista e no CSV.
 *   G3: a ficha do cliente não rola para o lado em 320 px.
 *   G4: "Voltar ao padrão" com a rede caindo não deixa o valor antigo como se valesse.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase07d-ajustes.e2e.ts
 * (SHOTS=<pasta> salva as capturas.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, excluir, URL_, type Account, type Row, type Session } from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RUN = `qa07d-${Date.now().toString(36)}`;
const MODES = ["sinal ruim", "modo avião"] as const;
type Mode = (typeof MODES)[number];
const SETTINGS = `${URL_}/rest/v1/company_settings*`;

let browser: Browser;
let admin: Session;
let manager: Account;
let gone: Account;
let clientId: string;
let original: Row | null = null;

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  admin = await adminA();
  manager = await account(admin, "f07d-ger", "[E2E] QA Gerente 07D", "manager");
  gone = await account(admin, "f07d-ex", "[E2E] QA Ex-vendedor 07D", "seller");

  const made = await crm(gone).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] Cooperativa dos Produtores de Caju do Sertão Central ${RUN}`, client_type: "pj", phone: "85988885555" },
    p_opportunity: { title: `[E2E] Usina ${RUN}`, estimated_value: "15000", owner_id: gone.id },
  });
  assert.equal(made.error, null, made.error?.message);
  clientId = (made.data as Row).client_id as string;
  // Os três botões de contato e um e-mail comprido: o pior caso do cabeçalho.
  const full = await crm(admin).from("clients")
    .update({ whatsapp: "85988885555", email: `contato.financeiro.${RUN}@cooperativa-exemplo.com.br` }).eq("id", clientId);
  assert.equal(full.error, null, full.error?.message);

  // Um negócio do gerente, para haver alguém ativo na tabela.
  const own = await crm(manager).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] Padaria ${RUN}`, client_type: "pj", phone: "85977774444" },
    p_opportunity: { title: `[E2E] Telhado ${RUN}`, estimated_value: "900", owner_id: manager.id },
  });
  assert.equal(own.error, null, own.error?.message);
  await deactivate(admin, [gone.id]);

  const row = await crm(admin).from("company_settings").select("*").eq("company_id", A);
  assert.equal(row.error, null, row.error?.message);
  original = (row.data as Row[])[0] ?? null;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  const now = new Date().toISOString();
  for (const [table, col] of [["opportunities", "title"], ["clients", "name"]] as const) {
    await crm(admin).from(table).update({ archived_at: now }).eq("company_id", A).like(col, `%${RUN}%`);
  }
  // As regras do funil voltam a ser o que eram antes do teste.
  if (original) await crm(admin).from("company_settings").upsert(original, { onConflict: "company_id" });
  else await crm(admin).from("company_settings").delete().eq("company_id", A);
  await excluir(admin, [manager?.id, gone?.id].filter(Boolean) as string[]);
});

async function withPage(path: string, width: number, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    locale: "pt-BR", timezoneId: "America/Fortaleza",
    ...(width < 600
      ? { viewport: { width, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: { width, height: 860 } }),
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${BASE}/entrar`);
    await page.getByLabel("E-mail").fill(manager.email);
    await page.getByLabel("Senha", { exact: true }).fill(manager.password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
    await page.goto(`${BASE}${path}`);
    await page.waitForLoadState("networkidle").catch(() => {});
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function noSideScroll(page: Page, width: number, name: string) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(wide <= width, `${name}: a página tem ${wide}px numa tela de ${width}px`);
}

const shot = async (page: Page, name: string, fullPage = true) => {
  if (!SHOTS) return;
  await page.waitForTimeout(600); // espera a animação de entrada
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};

describe("R2: vendedor desativado nos Relatórios", () => {
  for (const width of [320, 360]) {
    test(`lista em ${width} px mostra "(inativo)"`, () => withPage("/relatorios", width, async (page) => {
      const list = page.getByRole("list", { name: "Desempenho por vendedor" });
      await list.getByRole("heading", { name: `${gone.name} (inativo)`, exact: true }).waitFor();
      // Quem está ativo continua sem a marca.
      await list.getByRole("heading", { name: manager.name, exact: true }).waitFor();
      await noSideScroll(page, width, "relatórios");
      await shot(page, `${width}-vendedor-inativo-pagina`);
      if (SHOTS) {
        const card = list.locator("li").filter({ hasText: gone.name });
        await card.scrollIntoViewIfNeeded();
        await shot(page, `${width}-vendedor-inativo`, false);
      }
    }));
  }

  test("tabela no computador e o CSV de desempenho trazem a marca", () => withPage("/relatorios", 1366, async (page) => {
    const table = page.getByRole("table", { name: "Desempenho por vendedor" });
    await table.getByRole("cell", { name: `${gone.name} (inativo)`, exact: true }).waitFor();
    await table.getByRole("cell", { name: manager.name, exact: true }).waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Desempenho por vendedor/ }).click(),
    ]);
    const lines = readFileSync((await download.path())!, "utf8").split("\r\n");
    assert.ok(lines.some((l) => l.startsWith(`${gone.name} (inativo);`)), "CSV sem a marca");
    assert.ok(lines.some((l) => l.startsWith(`${manager.name};`)), "marca em quem está ativo");
  }));
});

describe("G3: ficha do cliente em tela estreita", () => {
  for (const width of [320, 360]) {
    test(`sem rolagem lateral em ${width} px, em todas as abas`, () => withPage(`/clientes/${clientId}`, width, async (page) => {
      for (const name of ["Ligar", "WhatsApp", "E-mail"]) await page.getByRole("link", { name, exact: true }).waitFor();
      await noSideScroll(page, width, "ficha");
      for (const button of ["Nova oportunidade", "Editar", "Mais ações"]) {
        const box = await page.getByRole("button", { name: button }).first().boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width, `botão "${button}" fora da tela`);
      }
      await shot(page, `${width}-ficha`);
      for (const tab of [/^Oportunidades/, /^Observações/, /^Histórico/]) {
        await page.getByRole("tab", { name: tab }).click();
        await page.waitForTimeout(300);
        await noSideScroll(page, width, `ficha, aba ${tab.source.slice(1)}`);
      }
    }));
  }
});

async function cut(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(true);
}
async function restore(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(false);
  await page.unroute(SETTINGS);
}
const customRules = async (days: number) => {
  const r = await crm(admin).from("company_settings")
    .upsert({ company_id: A, stalled_days: days, proposal_stage_keys: ["proposal_sent"] }, { onConflict: "company_id" });
  assert.equal(r.error, null, r.error?.message);
};
const stored = async () => ((await crm(admin).from("company_settings").select("stalled_days").eq("company_id", A)).data ?? []).length;
const waitDays = (page: Page, value: string) =>
  page.waitForFunction((v) => (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value === v, value, { timeout: 40_000 });

describe("G4: Voltar ao padrão com a rede caindo", () => {
  for (const mode of MODES) {
    test(`gravou e a releitura falhou (${mode}): o campo já mostra o padrão`, async () => {
      await customRules(5);
      await withPage("/funil/configuracoes", 360, async (page) => {
        await waitDays(page, "5");
        // Digitado e não salvo: "voltar ao padrão" também descarta.
        await page.locator("#cfg-days").fill("9");
        await page.route(SETTINGS, async (route) => {
          if (route.request().method() === "GET") return route.abort();
          if (route.request().method() !== "DELETE") return route.continue();
          const response = await route.fetch();
          await cut(page, mode);
          await route.fulfill({ response });
        });
        await page.getByRole("button", { name: "Voltar ao padrão" }).click();
        await page.getByText("Regras voltaram ao padrão").first().waitFor();
        assert.equal(await stored(), 0);
        await page.locator("[data-stale-notice]").first().waitFor({ timeout: 40_000 });
        assert.equal(await page.locator("#cfg-days").inputValue(), "7");
        await page.getByText("Esta empresa usa o padrão").waitFor();
        assert.equal(await page.getByRole("button", { name: "Salvar regras" }).isDisabled(), true);
        assert.equal(await page.getByRole("button", { name: "Voltar ao padrão" }).isDisabled(), true);
        await noSideScroll(page, 360, "regras");
        await shot(page, `360-regras-${mode.replace(/ /g, "-")}-gravou`);
        await restore(page, mode);
        await page.getByRole("button", { name: "Tentar de novo" }).click({ timeout: 5000 }).catch(() => {});
        await page.locator("[data-stale-notice]").first().waitFor({ state: "detached" });
        assert.equal(await page.locator("#cfg-days").inputValue(), "7");
      });
    });

    // Os dois jeitos de ficar sem resposta: o banco gravou, ou o pedido nem chegou.
    for (const arrived of [true, false]) {
      const what = arrived ? "a resposta se perdeu" : "o pedido não chegou";
      test(`${what} (${mode}): mostra o pedido sem afirmar, depois mostra o salvo`, async () => {
        await customRules(5);
        await withPage("/funil/configuracoes", 360, async (page) => {
          await waitDays(page, "5");
          await page.route(SETTINGS, async (route) => {
            const method = route.request().method();
            if (method === "GET") return route.abort();
            if (method !== "DELETE") return route.continue();
            if (arrived) await route.fetch(); // o banco recebe e grava, a resposta não chega
            await cut(page, mode);
            await route.abort();
          });
          await page.getByRole("button", { name: "Voltar ao padrão" }).click();
          const alert = page.getByRole("alert").filter({ hasText: "não deu para confirmar se foi salvo" });
          await alert.filter({ hasText: OFFLINE_MESSAGE }).waitFor({ timeout: 40_000 });
          assert.equal(await stored(), arrived ? 0 : 1);
          assert.equal(await page.locator("#cfg-days").inputValue(), "7", "campo com o valor antigo");
          await page.getByText("Ainda sem confirmação de qual regra").waitFor();
          assert.equal(await page.getByRole("button", { name: "Salvar regras" }).isDisabled(), true);
          assert.equal(await page.getByText("Regras voltaram ao padrão", { exact: true }).count(), 0, "avisou sucesso sem resposta");
          await shot(page, `360-regras-${mode.replace(/ /g, "-")}-${arrived ? "sem-resposta" : "nao-chegou"}`);
          await page.locator("[data-stale-notice]").first().waitFor({ timeout: 40_000 });
          assert.equal(await page.locator("#cfg-days").inputValue(), "7");
          await restore(page, mode);
          await page.getByRole("button", { name: "Tentar de novo" }).click({ timeout: 5000 }).catch(() => {});
          await waitDays(page, arrived ? "7" : "5");
          await page.getByText(arrived ? "Esta empresa usa o padrão" : "Esta empresa usa regras próprias").waitFor();
          await alert.waitFor({ state: "detached" });
        });
      });
    }
  }
});
