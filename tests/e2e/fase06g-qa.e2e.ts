/**
 * QA Fase 06g, Supabase de DESENVOLVIMENTO.
 *   G1: "Nova oportunidade" em 360 px e 320 px com nomes de 80+ caracteres (com e sem espaços).
 *   G2: Regras do funil sem rede, com a rede de volta, com a releitura falhando ou atrasada
 *       depois de salvar (a tela não pode voltar ao valor antigo).
 *   (c): por que o e2e de Membros às vezes lê 7 logo depois de recarregar.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06g-qa.e2e.ts
 * (SHOTS=<pasta> salva capturas.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, excluir, URL_, type Account, type Row, type Session } from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";
import { abrirResumo } from "./funil-tela.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RUN = `qa06gq-${Date.now().toString(36)}`;
const SPACED = `[E2E] Associação Comunitária dos Pequenos Produtores Rurais e Artesãos do Vale do Jaguaribe ${RUN}`;
const SOLID = `[E2E]${RUN}${"Eletrometalurgica".repeat(5)}`;
const SETTINGS = "**/rest/v1/company_settings*";
const MODES = ["sinal ruim", "modo avião"] as const;
type Mode = (typeof MODES)[number];

let browser: Browser;
let admin: Session;
let manager: Account;
let original: Row[] = [];
const clients: Record<string, string> = {};
const notes: string[] = [];
const note = (text: string) => notes.push(text);

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  assert.ok(SPACED.length >= 80 && SOLID.length >= 80, "os nomes de teste precisam ter 80+ caracteres");
  admin = await adminA();
  original = (await crm(admin).from("company_settings").select("*").eq("company_id", A)).data ?? [];
  manager = await account(admin, "f06gq-ger", "[E2E] QA Gerente 06G-Q", "manager");
  let n = 0;
  for (const name of [SPACED, SOLID]) {
    const made = await crm(manager).rpc("create_opportunity", {
      p_company_id: A, p_client_id: null,
      p_client: { name, client_type: "pj", phone: `8596666${String(1000 + n++)}`, city: "São Gonçalo do Amarante", state: "CE" },
      p_opportunity: { title: `[E2E] Base ${RUN} ${n}` },
    });
    assert.equal(made.error, null, made.error?.message);
    clients[name] = (made.data as Row).client_id as string;
  }
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  console.log(notes.join("\n"));
  if (original.length) {
    const { stalled_days, proposal_stage_keys } = original[0];
    await crm(admin).from("company_settings").upsert({ company_id: A, stalled_days, proposal_stage_keys }, { onConflict: "company_id" });
  } else await crm(admin).from("company_settings").delete().eq("company_id", A);
  const now = new Date().toISOString();
  for (const [table, col] of [["opportunities", "title"], ["clients", "name"]] as const) {
    await crm(admin).from(table).update({ archived_at: now }).eq("company_id", A).like(col, `%${RUN}%`);
  }
  if (manager) await excluir(admin, [manager.id]);
});

async function withPage(path: string, run: (page: Page) => Promise<void>, width = 360) {
  const context = await browser.newContext({
    viewport: { width, height: 780 }, locale: "pt-BR", timezoneId: "America/Fortaleza",
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(120_000);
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
    assert.deepEqual(errors, [], "erro de JavaScript na tela");
  } finally {
    await context.close();
  }
}

/** Quanto o diálogo rola para o lado e quais campos ficam cortados. */
async function measure(page: Page, dialog: Locator, name: string) {
  await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  return dialog.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const cut = [...el.querySelectorAll("input, select, textarea, button, legend, label, p")]
      .filter((c) => { const r = c.getBoundingClientRect(); return r.width > 1 && (r.left < box.left - 1 || r.right > box.right + 1); })
      .map((c) => c.id || c.textContent?.trim().slice(0, 30) || c.tagName);
    return { wide: el.scrollWidth - el.clientWidth, scrolled: el.scrollLeft, cut, out: box.left < -0.5 || box.right > document.documentElement.clientWidth + 0.5 };
  });
}
async function fits(page: Page, dialog: Locator, name: string) {
  const found = await measure(page, dialog, name);
  // A ficha do cliente já é mais larga que telas abaixo de 353 px (botões do topo, anterior à 06g),
  // então ali a janela fica deslocada com a página. O que se cobra é a janela em si.
  const out = name.startsWith("320-") && name.includes("-ficha-") ? found.out : false;
  assert.deepEqual(found, { wide: 0, scrolled: 0, cut: [], out }, `${name}: ${JSON.stringify(found)}`);
}

describe("G1: Nova oportunidade com nome de 80+ caracteres", () => {
  for (const width of [360, 320]) {
    for (const [kind, name] of [["com espaços", SPACED], ["sem espaços", SOLID]] as const) {
      const id = `${width}-${kind.replace(/ /g, "-")}`;

      test(`pela ficha, ${width}px, nome ${kind}`, () => withPage(`/clientes/${clients[name]}`, async (page) => {
        await page.getByRole("button", { name: "Nova oportunidade" }).first().click();
        const d = page.getByRole("dialog");
        await d.locator("#no-project").waitFor();
        await fits(page, d, `${id}-ficha-escolhido`);
        await d.getByRole("button", { name: "Trocar" }).click();
        await d.locator("#no-client").fill(name.slice(0, 45));
        await d.getByRole("region", { name: "Clientes já cadastrados" }).waitFor();
        await fits(page, d, `${id}-ficha-sugestao`);
        await d.locator("#no-client").fill(name);
        await d.locator("#no-phone").fill("85966661000");
        await fits(page, d, `${id}-ficha-digitado`);
        await d.getByRole("region", { name: "Clientes já cadastrados" }).getByRole("button").filter({ hasText: RUN }).first().click();
        await d.getByRole("button", { name: "Trocar" }).waitFor();
        await fits(page, d, `${id}-ficha-reescolhido`);
      }, width));

      test(`pelo Funil, ${width}px, nome ${kind}, e grava uma vez`, () => withPage("/funil", async (page) => {
        await page.getByRole("button", { name: "Nova oportunidade" }).first().click();
        const d = page.getByRole("dialog");
        await d.locator("#no-client").fill(name.slice(0, 45));
        const similar = d.getByRole("region", { name: "Clientes já cadastrados" });
        await similar.waitFor();
        await fits(page, d, `${id}-funil-sugestao`);
        await similar.getByRole("button").filter({ hasText: RUN }).first().click();
        await d.getByRole("button", { name: "Trocar" }).waitFor();
        await fits(page, d, `${id}-funil-escolhido`);
        const title = `[E2E] Criada ${RUN} ${id}`;
        await d.locator("#no-project").selectOption({ label: "Usina solar 10 kWp" });
        await d.locator("#no-title").fill(title);
        await d.getByRole("button", { name: "Criar oportunidade" }).click();
        await d.waitFor({ state: "detached" });
        const made = await crm(admin).from("opportunities").select("client_id").eq("company_id", A).eq("title", title);
        assert.deepEqual(made.data, [{ client_id: clients[name] }]);
        const same = await crm(admin).from("clients").select("id").eq("company_id", A).eq("name", name);
        assert.equal(same.data!.length, 1, "cliente duplicado");
      }, width));
    }
  }

  test("outros diálogos e telas com o nome longo (registro, fora do escopo)", () => withPage(`/clientes/${clients[SOLID]}`, async (page) => {
    const width = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const name of [SPACED, SOLID]) {
      const kind = name === SPACED ? "com espaços" : "sem espaços";
      await page.goto(`${BASE}/clientes/${clients[name]}`);
      await page.getByRole("button", { name: "Nova oportunidade" }).first().waitFor();
      note(`ficha do cliente (${kind}): página rola ${await width()}px`);
      await page.getByRole("button", { name: "Editar", exact: true }).first().click();
      note(`Editar cliente (${kind}): ${JSON.stringify(await measure(page, page.getByRole("dialog"), `extra-editar-${kind}`))}`);
      await page.keyboard.press("Escape");
    }
    await page.goto(`${BASE}/clientes`);
    await page.getByRole("button", { name: "Novo cliente" }).first().click();
    const d = page.getByRole("dialog");
    await d.locator("#cf-phone").fill("85966661001");
    await d.getByText(RUN, { exact: false }).first().waitFor();
    note(`Novo cliente com aviso de duplicado: ${JSON.stringify(await measure(page, d, "extra-novo-cliente"))}`);
    await page.goto(`${BASE}/calendario?visao=agenda`);
    await page.getByRole("button", { name: "Nova atividade", exact: true }).first().click();
    await d.getByRole("radio", { name: "Só o cliente" }).click();
    await d.getByLabel("Buscar cliente").fill(SOLID.slice(0, 25));
    await d.getByRole("list", { name: "Resultados" }).getByRole("button").first().waitFor();
    note(`Nova atividade, resultados: ${JSON.stringify(await measure(page, d, "extra-atividade-busca"))}`);
    await d.getByRole("list", { name: "Resultados" }).getByRole("button").first().click();
    note(`Nova atividade, escolhido: ${JSON.stringify(await measure(page, d, "extra-atividade-escolhido"))}`);
  }));
});

const days = (page: Page) => page.locator("#cfg-days");
const saveButton = (page: Page) => page.getByRole("button", { name: /^(Salvar regras|Salvando…)$/ });
const resetButton = (page: Page) => page.getByRole("button", { name: /^(Voltar ao padrão|Voltando…)$/ });
const stored = async () => ((await crm(admin).from("company_settings").select("stalled_days").eq("company_id", A)).data ?? [])[0]?.stalled_days ?? null;
const custom = async (value: number) => {
  const r = await crm(admin).from("company_settings").upsert({ company_id: A, stalled_days: value, proposal_stage_keys: ["proposal_sent"] }, { onConflict: "company_id" });
  assert.equal(r.error, null, r.error?.message);
};
const waitDays = (page: Page, value: string, timeout = 20_000) =>
  page.waitForFunction((v) => (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value === v, value, { timeout });

async function cut(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(true);
  else await page.route(`${URL_}/**`, (route) => route.abort());
}
async function restore(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(false);
  else await page.unroute(`${URL_}/**`);
}

/** Clica sem rede e mede quando o aviso aparece e quando o botão volta a ficar livre. */
async function offlineClick(page: Page, button: Locator, label: string) {
  const start = Date.now();
  await button.click();
  await page.getByRole("alert").filter({ hasText: OFFLINE_MESSAGE }).first().waitFor({ timeout: 5000 });
  const warned = Date.now() - start;
  await button.and(page.locator(":enabled")).waitFor({ timeout: 1500 });
  note(`${label}: aviso em ${warned} ms, botão livre em +${Date.now() - start - warned} ms`);
}

/** Guarda todos os valores que o campo de dias mostrar daqui em diante. */
async function watchDays(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { seen: string[]; timer?: number };
    clearInterval(w.timer);
    w.seen = [];
    w.timer = window.setInterval(() => {
      const v = (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value;
      if (v !== undefined && w.seen.at(-1) !== v) w.seen.push(v);
    }, 16);
  });
}
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen);

describe("G2: Regras do funil sem rede e com a rede de volta", () => {
  for (const mode of MODES) {
    test(`Salvar regras, ${mode}`, async () => {
      await custom(3);
      await withPage("/funil/configuracoes", async (page) => {
        await waitDays(page, "3");
        await days(page).fill("9");
        await cut(page, mode);
        await watchDays(page);
        await offlineClick(page, saveButton(page), `salvar, ${mode}`);
        // A releitura falha ~16 s depois: aparece a faixa e o digitado continua.
        await page.locator("[data-stale-notice]").first().waitFor({ timeout: 40_000 });
        assert.equal(await stored(), 3, "gravou sem rede");
        await restore(page, mode);
        await page.waitForTimeout(3000);
        assert.deepEqual(await seen(page), ["9"], "o campo mudou sozinho");
        assert.equal(await stored(), 3, "reenviou sozinho quando a rede voltou");
        await saveButton(page).click();
        await page.getByText("Regras do funil salvas").first().waitFor();
        await page.waitForTimeout(2500);
        assert.equal(await stored(), 9);
        assert.deepEqual(await seen(page), ["9"], "voltou a mostrar valor antigo depois de salvar");
        assert.equal(await saveButton(page).isDisabled(), true, "a tela ainda acha que há mudança por salvar");
        assert.equal(await page.locator("[data-stale-notice]").count(), 0, "a faixa não saiu");
        await page.reload();
        await waitDays(page, "9");
      });
    });

    test(`Voltar ao padrão, ${mode}`, async () => {
      await custom(4);
      await withPage("/funil/configuracoes", async (page) => {
        await waitDays(page, "4");
        await cut(page, mode);
        await offlineClick(page, resetButton(page), `voltar ao padrão, ${mode}`);
        assert.equal(await stored(), 4, "apagou sem rede");
        await restore(page, mode);
        await page.waitForTimeout(2000);
        assert.equal(await stored(), 4, "reenviou sozinho quando a rede voltou");
        await resetButton(page).click();
        await page.getByText("Regras voltaram ao padrão").first().waitFor();
        await waitDays(page, "7");
        assert.equal(await stored(), null);
        await page.getByText("Esta empresa usa o padrão").waitFor();
        await page.reload();
        await waitDays(page, "7");
      });
    });

    test(`a rede cai logo depois de salvar (grava, mas não relê), ${mode}`, async () => {
      await custom(3);
      await withPage("/funil/configuracoes", async (page) => {
        await waitDays(page, "3");
        await days(page).fill("11");
        await page.route(SETTINGS, async (route) => {
          if (route.request().method() === "GET") return route.abort();
          const response = await route.fetch();
          if (mode === "modo avião") await page.context().setOffline(true);
          await route.fulfill({ response });
        });
        await watchDays(page);
        await saveButton(page).click();
        await page.getByText("Regras do funil salvas").first().waitFor();
        assert.equal(await stored(), 11);
        await page.locator("[data-stale-notice]").first().waitFor({ timeout: 40_000 });
        assert.deepEqual(await seen(page), ["11"], "a tela mostrou o valor antigo depois de salvar");
        note(`rede cai após salvar, ${mode}: campo 11, botão Salvar ${(await saveButton(page).isDisabled()) ? "travado" : "liberado (a tela ainda não releu)"}`);
        await page.unroute(SETTINGS);
        await restore(page, mode === "modo avião" ? mode : "sinal ruim");
        await page.waitForTimeout(1500);
        const retry = page.getByRole("button", { name: "Tentar de novo" });
        if (await retry.count()) await retry.click();
        await page.locator("[data-stale-notice]").first().waitFor({ state: "detached" });
        assert.equal(await days(page).inputValue(), "11");
        assert.equal(await saveButton(page).isDisabled(), true);
      });
    });

    test(`a rede cai logo depois de voltar ao padrão, ${mode}`, async () => {
      await custom(5);
      await withPage("/funil/configuracoes", async (page) => {
        await waitDays(page, "5");
        await page.route(SETTINGS, async (route) => {
          if (route.request().method() === "GET") return route.abort();
          const response = await route.fetch();
          if (mode === "modo avião") await page.context().setOffline(true);
          await route.fulfill({ response });
        });
        await resetButton(page).click();
        await page.getByText("Regras voltaram ao padrão").first().waitFor();
        assert.equal(await stored(), null);
        await page.locator("[data-stale-notice]").first().waitFor({ timeout: 40_000 });
        note(`rede cai após voltar ao padrão, ${mode}: campo mostra ${await days(page).inputValue()} (banco: padrão 7), com a faixa "Sem conexão"; Salvar ${(await saveButton(page).isDisabled()) ? "travado" : "liberado"}`);
        assert.equal(await saveButton(page).isDisabled(), true);
        await page.unroute(SETTINGS);
        if (mode === "modo avião") await page.context().setOffline(false);
        await page.waitForTimeout(1500);
        const retry = page.getByRole("button", { name: "Tentar de novo" });
        if (await retry.count()) await retry.click();
        await waitDays(page, "7");
        assert.equal(await stored(), null);
      });
    });
  }
});

/** Atrasa só a leitura das regras (rede lenta). */
const slowRead = (page: Page, ms: number) =>
  page.route(SETTINGS, async (route) => {
    if (route.request().method() === "GET") await new Promise((r) => setTimeout(r, ms));
    await route.continue().catch(() => {});
  });

describe("G2: rede lenta na releitura, depois de salvar", () => {
  test("o campo nunca volta ao valor antigo, nem salvando duas vezes seguidas", async () => {
    await custom(3);
    await withPage("/funil/configuracoes", async (page) => {
      await waitDays(page, "3");
      await slowRead(page, 4000);
      await days(page).fill("5");
      await watchDays(page);
      await saveButton(page).click();
      await page.getByText("Regras do funil salvas").first().waitFor();
      await page.waitForTimeout(6000);
      assert.deepEqual(await seen(page), ["5"]);
      assert.equal(await saveButton(page).isDisabled(), true);
      await days(page).fill("6");
      await watchDays(page);
      await saveButton(page).click();
      await page.waitForTimeout(700);
      await days(page).fill("8");
      await saveButton(page).click();
      await page.waitForTimeout(8000);
      assert.equal(await stored(), 8);
      assert.deepEqual(await seen(page), ["6", "8"]);
      assert.equal(await saveButton(page).isDisabled(), true);
    });
  });

  test("Voltar ao padrão: quanto tempo o valor antigo fica na tela", async () => {
    await custom(3);
    await withPage("/funil/configuracoes", async (page) => {
      await waitDays(page, "3");
      await slowRead(page, 3000);
      await resetButton(page).click();
      await page.getByText("Regras voltaram ao padrão").first().waitFor();
      const start = Date.now();
      const shown = await days(page).inputValue();
      const free = await resetButton(page).isEnabled();
      await waitDays(page, "7");
      note(`voltar ao padrão com leitura de 3 s: logo após o aviso o campo mostra ${shown} (botão ${free ? "liberado" : "travado"}), vira 7 em ${Date.now() - start} ms`);
      assert.equal(await stored(), null);
    });
  });

  test("voltar ao Funil antes da releitura terminar mostra a regra nova", async () => {
    await custom(3);
    await withPage("/funil", async (page) => {
      await abrirResumo(page);
      await page.getByText("3+ dias sem mover").waitFor();
      await page.getByRole("link", { name: "Regras do funil" }).first().click();
      await waitDays(page, "3");
      await slowRead(page, 3000);
      await days(page).fill("12");
      await saveButton(page).click();
      await page.getByText("Regras do funil salvas").first().waitFor();
      await page.getByRole("link", { name: "Voltar ao funil" }).click();
      await page.getByText("12+ dias sem mover").waitFor();
    });
  });
});

describe("(c) por que o teste de Membros leu 7 logo depois de recarregar", () => {
  test("o campo nasce com 7 e vira o valor salvo em seguida, sem salvar nada (só recarregando)", async () => {
    await custom(3);
    await withPage("/funil/configuracoes", async (page) => {
      await waitDays(page, "3");
      await page.addInitScript(() => {
        const w = window as unknown as { first?: string };
        new MutationObserver(() => {
          const el = document.querySelector("#cfg-days") as HTMLInputElement | null;
          if (el && w.first === undefined) w.first = el.value;
        }).observe(document, { childList: true, subtree: true });
      });
      await slowRead(page, 1500); // as regras chegam depois das etapas
      await page.reload();
      await waitDays(page, "3");
      const first = await page.evaluate(() => (window as unknown as { first?: string }).first);
      note(`(c): primeiro valor do campo ao recarregar = ${first}; depois = 3`);
      assert.equal(first, "7");
    });
  });
});
