/**
 * Fase 08c (QA): vários funis nas telas, no Supabase de DESENVOLVIMENTO.
 * Achados M1, B3, B4 e B6 (docs/relatorios/FASE-08.md), corrigidos na 08c.1.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase08c-tela.e2e.ts
 * (E2E_SCREENSHOTS=<pasta> salva capturas.)
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { adminA, COMPANY_A as A, crm, type Row, type Session } from "./fase051-contas.ts";
import { abrirResumo, botaoFunil } from "./funil-tela.ts";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
const RUN = `f08ct-${Date.now().toString(36)}`;
const BIG = `[E2E] QA limite ${RUN}`;

let browser: Browser;
let admin: Session;
let big: string | null = null;
let column: string | null = null;
let settingsBefore: Row | null = null;

const ok = <T = Row>(r: { data: unknown; error: { message: string } | null }) => {
  assert.equal(r.error, null, r.error?.message);
  return r.data as T;
};
const pipelines = async () => ok<Row[]>(await crm(admin).from("pipelines").select("id,name,is_sales").eq("company_id", A).order("position"));
const byName = async (name: string) => (await pipelines()).find((p) => p.name === name)!.id as string;
const stages = async (pipelineId: string) =>
  ok<Row[]>(await crm(admin).from("pipeline_stages").select("id,name,stage_type,stage_key").eq("pipeline_id", pipelineId).order("position"));
/** Passagens do negócio no funil (08.1a: enviar não cria outro card). */
const sentTo = async (id: string, funnel: string) => ok<Row[]>(await crm(admin).from("card_passages").select("id")
  .eq("opportunity_id", id).eq("pipeline_id", await byName(funnel)).is("removed_at", null));

async function deal(label: string, extra: Row = {}) {
  const made = ok(await crm(admin).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] ${label} ${RUN}`, client_type: "pf", phone: "85988887777" },
    p_opportunity: { title: `[E2E] ${label} ${RUN}`, estimated_value: "100", owner_id: admin.id, ...extra },
  }));
  return made.id as string;
}

async function withPage(path: string, width: number, run: (page: Page) => Promise<void>) {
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
    await page.getByLabel("E-mail").fill(env.E2E_ADMIN_EMAIL!);
    await page.getByLabel("Senha", { exact: true }).fill(env.E2E_ADMIN_PASSWORD!);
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
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};
const picker = (page: Page) => page.getByRole("radiogroup", { name: "Funil" });

before(async () => {
  admin = await adminA();
  settingsBefore = ok<Row[]>(await crm(admin).from("company_settings").select("*").eq("company_id", A))[0] ?? null;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (!admin) return;
  if (settingsBefore) ok(await crm(admin).from("company_settings").upsert(settingsBefore, { onConflict: "company_id" }));
  else ok(await crm(admin).from("company_settings").delete().eq("company_id", A));
  if (big) ok(await crm(admin).rpc("delete_pipeline", { p_pipeline_id: big }));
  const now = new Date().toISOString();
  const clients = ok<Row[]>(await crm(admin).from("clients").select("id").eq("company_id", A).like("name", `%${RUN}%`));
  if (column) {
    const first = (await stages(await byName("Compras")))[0].id as string;
    for (const { id } of ok<Row[]>(await crm(admin).from("opportunities").select("id").eq("stage_id", column))) {
      ok(await crm(admin).from("opportunities").update({ archived_at: null }).eq("id", id as string).select("id"));
      ok(await crm(admin).from("opportunities").update({ stage_id: first }).eq("id", id as string).select("id"));
    }
    ok(await crm(admin).rpc("delete_stage", { p_stage_id: column }));
  }
  for (const { id } of clients) {
    await crm(admin).from("opportunities").update({ archived_at: now }).eq("client_id", id as string).is("archived_at", null);
    await crm(admin).from("clients").update({ archived_at: now }).eq("id", id as string);
  }
});

test("celular 360 px: o botão de funil abre a lista, sem rolagem lateral", async () => {
  await withPage("/funil", 360, async (page) => {
    await botaoFunil(page).click();
    const menu = page.getByRole("menu");
    await menu.getByRole("menuitemradio", { name: "Instalação", exact: true }).waitFor();
    assert.ok(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth), "a lista de funis rola de lado");
    await shot(page, "08c-seletor-360");
    await menu.getByRole("menuitemradio", { name: "Instalação", exact: true }).click();
    await botaoFunil(page, "Instalação").waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await shot(page, "08c-seletor-instalacao-360");
  });
});

test("celular 360 px, Funis e colunas: o último funil se alcança rolando o seletor", async (t) => {
  await withPage("/funil/configuracoes/funis", 360, async (page) => {
    const group = picker(page);
    await group.getByRole("radio", { name: "Instalação", exact: true }).waitFor();
    const [total, visible] = await group.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    t.diagnostic(`seletor: ${total}px de conteúdo em ${visible}px`);
    // O funil aberto aparece inteiro, sem ficar debaixo do degradê das pontas (48 px),
    // mesmo quando há vários funis antes dele.
    const folga = await group.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const marcado = el.querySelector('[aria-checked="true"]')!.getBoundingClientRect();
      return {
        esquerda: el.scrollLeft < 1 ? 48 : marcado.left - box.left,
        direita: el.scrollLeft + el.clientWidth > el.scrollWidth - 1 ? 48 : box.right - marcado.right,
      };
    });
    assert.ok(folga.esquerda >= 47 && folga.direita >= 47, `funil aberto coberto na ponta: ${JSON.stringify(folga)}`);
    // B6: o degradê avisa que há mais nomes, e rolar com o dedo não volta sozinho ao funil marcado.
    await group.evaluate((el) => { el.scrollLeft = 0; });
    await page.getByTestId("funnel-more-right").waitFor();
    await page.getByTestId("funnel-more-left").waitFor({ state: "detached" });
    await shot(page, "08c-seletor-admin-360");
    await group.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await page.getByTestId("funnel-more-left").waitFor();
    await page.waitForTimeout(500);
    assert.ok(await group.evaluate((el) => el.scrollLeft > 0), "a rolagem voltou sozinha");
    await group.getByRole("radio", { name: "Instalação", exact: true }).click();
    await group.getByRole("radio", { name: "Instalação", exact: true, checked: true }).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await shot(page, "08c-seletor-admin-instalacao-360");
  });
});

test("erro desconhecido do banco não aparece cru em Funis e colunas", async () => {
  await withPage("/funil/configuracoes/funis", 1366, async (page) => {
    await picker(page).getByRole("radio", { name: "Compras", exact: true }).click();
    await page.route("**/rest/v1/rpc/rename_pipeline*", (route) => route.fulfill({
      status: 500, contentType: "application/json",
      body: JSON.stringify({ code: "XX000", message: 'internal error: relation "crm.secreta" does not exist' }),
    }));
    await page.getByRole("button", { name: "Renomear", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nome do funil").fill("Compras novo");
    await dialog.getByRole("button", { name: "Salvar nome" }).click();
    await page.waitForTimeout(3000);
    const text = await page.locator("body").innerText();
    assert.ok(!/relation|internal error|secreta/i.test(text), "texto técnico na tela");
    await shot(page, "08c-erro-sem-texto-tecnico");
  });
});

test("B3 da 07d: o aviso de não confirmado continua ao sair e voltar sem internet", async () => {
  ok(await crm(admin).from("company_settings")
    .upsert({ company_id: A, stalled_days: 5, proposal_stage_keys: ["proposal_sent"] }, { onConflict: "company_id" }));
  await withPage("/funil/configuracoes", 360, async (page) => {
    await page.waitForFunction(() => (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value === "5");
    await page.route("**/rest/v1/company_settings*", async (route) => {
      const method = route.request().method();
      if (method === "GET") return route.abort();
      if (method !== "DELETE") return route.continue();
      await route.fetch();
      await route.abort();
    });
    const notice = page.getByText("não deu para confirmar").first();
    await page.getByRole("button", { name: "Voltar ao padrão" }).click();
    await notice.waitFor({ timeout: 40_000 });
    await page.getByRole("link", { name: "Voltar ao funil" }).click();
    await abrirResumo(page); // o atalho das regras fica dentro do resumo
    await page.getByRole("link", { name: /Regras/ }).first().click();
    await page.locator("#cfg-days").waitFor();
    await page.waitForTimeout(6000);
    await notice.waitFor({ timeout: 5000 });
    assert.ok(await page.getByRole("button", { name: "Salvar regras" }).isDisabled());
    await shot(page, "08c-b3-voltou-sem-internet-360");
  });
});

/** A primeira resposta do envio se perde; `blind` também derruba a releitura do "enviado para". */
async function loseSendResponse(page: Page) {
  const state = { lost: false, blind: false };
  await page.route("**/rest/v1/rpc/enviar_para_outro_funil*", async (route) => {
    if (state.lost || route.request().method() !== "POST") return route.continue();
    state.lost = true;
    await route.fetch(); // o banco recebe e grava
    await route.abort(); // a resposta não chega
  });
  await page.route("**/rest/v1/opportunities*", (route) =>
    state.blind && route.request().url().includes("origin_opportunity_id=eq.") ? route.abort() : route.continue());
  return state;
}
const sendDialog = async (page: Page) => {
  await page.getByRole("button", { name: "Enviar para outro funil" }).click();
  const send = page.getByRole("dialog", { name: "Enviar para outro funil" });
  await send.getByLabel("Funil de destino").selectOption({ label: "Instalação" });
  return send;
};
const SENT = "Card enviado para o funil “Instalação”";

test("enviar sem resposta: a tela confere que o card chegou e não oferece outro envio", async () => {
  const id = await deal("Resposta perdida");
  await withPage(`/funil?oportunidade=${id}`, 360, async (page) => {
    await loseSendResponse(page);
    const send = await sendDialog(page);
    await send.getByRole("button", { name: "Enviar card" }).click();
    await page.getByText(SENT).first().waitFor({ timeout: 40_000 });
    await send.waitFor({ state: "detached" });
    await page.getByRole("list", { name: "Ligações do card" }).getByText("Enviado para").waitFor();
    const again = await sendDialog(page);
    await again.getByText("Este card já foi enviado para esse funil.").waitFor();
    assert.ok(await again.getByRole("button", { name: "Enviar card" }).isDisabled());
    assert.equal((await sentTo(id, "Instalação")).length, 1);
  });
});

test("enviar sem resposta e tentar de novo não cria card repetido", async () => {
  const id = await deal("Sem internet no envio");
  await withPage(`/funil?oportunidade=${id}`, 360, async (page) => {
    const net = await loseSendResponse(page);
    const send = await sendDialog(page);
    net.blind = true;
    await send.getByRole("button", { name: "Enviar card" }).click();
    await send.getByRole("alert").filter({ hasText: "não deu para saber se o card chegou" }).waitFor({ timeout: 40_000 });
    await page.waitForTimeout(6000); // o aviso flutuante sai da frente
    await shot(page, "08c-envio-sem-resposta-360");
    net.blind = false;
    await send.getByRole("button", { name: "Conferir e enviar" }).click();
    await page.getByText(SENT).first().waitFor({ timeout: 40_000 });
    assert.equal((await sentTo(id, "Instalação")).length, 1);
  });
});

test("coluna só com card arquivado: a tela não oferece o que o banco vai recusar", async () => {
  const compras = await byName("Compras");
  const name = `[E2E] QA tela ${RUN}`;
  column = ok(await crm(admin).rpc("create_stage", { p_pipeline_id: compras, p_name: name })).id as string;
  const first = (await stages(compras))[0].id as string;
  const id = await deal("Arquivado na coluna", { pipeline_id: compras });
  ok(await crm(admin).rpc("move_opportunity", { p_opportunity_id: id, p_to_stage_id: column, p_expected_stage_id: first }));
  ok(await crm(admin).from("opportunities").update({ archived_at: new Date().toISOString() }).eq("id", id).select("id"));
  await withPage("/funil/configuracoes/funis", 360, async (page) => {
    await picker(page).getByRole("radio", { name: "Compras", exact: true }).click();
    await page.getByRole("button", { name: `Opções de ${name}` }).click();
    await page.getByRole("menuitem", { name: "Apagar" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("tem card arquivado").waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Apagar coluna" }).count(), 0, "ofereceu apagar uma coluna com card arquivado");
    await shot(page, "08c-coluna-so-arquivado-360");
    await dialog.getByRole("button", { name: "Desativar" }).click();
    await page.getByText("Coluna desativada").first().waitFor();
  });
});

test("funil só com card arquivado: oferece desativar, não apagar", async () => {
  // Resposta simulada: um funil com card arquivado de verdade não poderia ser apagado depois do teste.
  const name = `[E2E] QA funil ${RUN}`;
  const funnel = ok(await crm(admin).rpc("create_pipeline", { p_company_id: A, p_name: name })).id as string;
  try {
    await withPage("/funil/configuracoes/funis", 360, async (page) => {
      await page.route("**/rest/v1/card_board*", (route) => route.request().url().includes("archived_at.not.is.null")
        ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ stage_id: funnel }]) })
        : route.continue());
      await picker(page).getByRole("radio", { name, exact: true }).click();
      await page.getByRole("button", { name: "Apagar funil" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText("tem card arquivado").waitFor();
      assert.equal(await dialog.getByRole("button", { name: "Apagar funil" }).count(), 0);
      await dialog.getByRole("button", { name: "Desativar funil" }).waitFor();
    });
  } finally {
    ok(await crm(admin).rpc("delete_pipeline", { p_pipeline_id: funnel }));
  }
});

test("limite de 20 propostas: a tela mostra o que está marcado em funil desativado e deixa desmarcar", async () => {
  big = ok(await crm(admin).rpc("create_pipeline", { p_company_id: A, p_name: BIG })).id as string;
  for (let i = 1; i <= 16; i++) ok(await crm(admin).rpc("create_stage", { p_pipeline_id: big, p_name: `Passo ${i}` }));
  const keys = (await stages(big)).filter((s) => s.stage_type === "open").map((s) => s.stage_key as string);
  assert.equal(keys.length, 18);
  ok(await crm(admin).from("company_settings").upsert(
    { company_id: A, stalled_days: 7, proposal_stage_keys: [...keys, "proposal_drafting", "proposal_sent"] }, { onConflict: "company_id" }));
  ok(await crm(admin).rpc("set_pipeline_active", { p_pipeline_id: big, p_active: false }));
  const added = (await stages(await byName("Vendas"))).find((s) => s.name === "Negociação")!.stage_key as string;
  const savedKeys = async () => ok<Row[]>(await crm(admin).from("company_settings").select("proposal_stage_keys")
    .eq("company_id", A))[0].proposal_stage_keys as string[];

  await withPage("/funil/configuracoes", 360, async (page) => {
    await page.getByRole("checkbox", { checked: true }).first().waitFor();
    await page.getByRole("list", { name: "Etapas abertas", exact: true }).getByText("Negociação").click();
    await page.getByRole("button", { name: "Salvar regras" }).click();
    await page.getByRole("alert").filter({ hasText: "18 estão em funis ou colunas desativados" }).waitFor();
    const off = page.getByRole("list", { name: "Etapas em funis ou colunas desativados" });
    assert.equal(await off.getByRole("checkbox").count(), 18);
    await off.getByText(`Funil ${BIG} (funil desativado)`).first().waitFor();
    await off.getByRole("checkbox").first().uncheck();
    await page.getByRole("button", { name: "Salvar regras" }).click();
    for (let i = 0; i < 40 && !(await savedKeys()).includes(added); i++) await page.waitForTimeout(500);
    const after = await savedKeys();
    assert.equal(after.length, 20);
    assert.ok(after.includes(added));
    assert.equal(keys.filter((k) => after.includes(k)).length, 17, "apagou chaves que ninguém desmarcou");
  });
});
