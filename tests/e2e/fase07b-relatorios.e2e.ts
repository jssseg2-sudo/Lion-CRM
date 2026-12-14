/**
 * Fase 07b: telas dos Relatórios e os 4 CSV, por cargo, no Supabase de DESENVOLVIMENTO.
 * Celular de 360 px e computador; sem internet dos dois jeitos ("sinal ruim" e "modo avião").
 * Os números da tela são comparados com crm.report_overview chamada pela mesma conta,
 * filtrada no vendedor criado aqui (assim outros testes no dev não mudam o resultado).
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase07b-relatorios.e2e.ts
 * (SHOTS=<pasta> salva as capturas.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, URL_, type Account, type Row, type Session } from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";
import { fortalezaDay } from "../../src/modules/calendar/domain/calendar.ts";
import { reportPeriod } from "../../src/modules/reports/domain/report.ts";
import { formatBRL } from "../../src/modules/sales-pipeline/domain/pipeline.ts";
import type { Report } from "../../src/modules/reports/types.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RUN = `qa07b-${Date.now().toString(36)}`;
const MODES = ["sinal ruim", "modo avião"] as const;
type Mode = (typeof MODES)[number];
/** Passa do tempo em que os dados são considerados novos; antes disso o app não atualiza. */
const STALE_MS = 31_000;
const LOSS_REASON = 'Preço; achou "caro" demais';

const today = fortalezaDay(new Date().toISOString());
const month = reportPeriod("month", today);
const br = (day: string) => day.split("-").reverse().join("/");
const spaces = (text: string) => text.replace(/\s+/g, " ").trim();

let browser: Browser;
let admin: Session;
let manager: Account;
let seller: Account;

async function deal(owner: Account, title: string, value: string, end?: "won" | "lost") {
  const made = await crm(owner).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] Conceição ${title} ${RUN}`, client_type: "pf", phone: "85988885555" },
    p_opportunity: { title: `[E2E] ${title} ${RUN}`, estimated_value: value, owner_id: owner.id },
  });
  assert.equal(made.error, null, made.error?.message);
  const o = made.data as Row;
  if (end) {
    const stage = await crm(owner).from("pipeline_stages").select("id").eq("pipeline_id", o.pipeline_id as string).eq("stage_type", end).limit(1).single();
    assert.equal(stage.error, null, stage.error?.message);
    const moved = await crm(owner).rpc("move_opportunity", {
      p_opportunity_id: o.id, p_to_stage_id: (stage.data as Row).id, p_expected_stage_id: o.stage_id,
      p_lost_reason: end === "lost" ? LOSS_REASON : null, p_note: null,
    });
    assert.equal(moved.error, null, moved.error?.message);
  }
  return { id: o.id as string, client_id: o.client_id as string };
}

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  admin = await adminA();
  manager = await account(admin, "f07b-ger", "[E2E] QA Gerente 07B", "manager");
  seller = await account(admin, "f07b-ven", "[E2E] QA Vendedor João 07B", "seller");

  const open = await deal(seller, "Usina aberta", "20000");
  await deal(seller, "Usina ganha", "1234567.89", "won");
  await deal(seller, "Usina perdida", "8000", "lost");
  await deal(manager, "Obra do gerente", "999");

  const activity = (title: string, due: Date, done = false) => ({
    company_id: A, activity_type: "call", opportunity_id: open.id, client_id: open.client_id,
    title: `[E2E] ${title} ${RUN}`, due_at: due.toISOString(), completed_at: done ? new Date().toISOString() : null,
  });
  for (const row of [activity("medição atrasada", new Date(Date.now() - 3_600_000)), activity("ligação feita", new Date(), true)]) {
    const r = await crm(seller).from("activities").insert(row);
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
  await deactivate(admin, [manager, seller].filter(Boolean).map((a) => a.id));
});

async function withPage(who: Account, device: "celular" | "computador", run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    locale: "pt-BR", timezoneId: "America/Fortaleza",
    ...(device === "celular"
      ? { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1366, height: 860 } }),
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
    await page.goto(`${BASE}/relatorios`);
    await page.getByRole("heading", { name: "No período" }).waitFor();
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function report(who: Account, ownerId: string | null, from = month.from, to = month.to) {
  const r = await crm(who).rpc("report_overview", { p_company_id: A, p_from: from, p_to: to, p_owner_id: ownerId });
  assert.equal(r.error, null, r.error?.message);
  return r.data as Report;
}

const stat = (page: Page, section: string, label: string) =>
  page.getByRole("region", { name: section }).locator("li")
    .filter({ has: page.getByText(label, { exact: true }) }).locator("[data-stat-value]");

/** Cada cartão mostra o mesmo número do banco. */
async function expectNumbers(page: Page, r: Report) {
  const rate = r.in_period.conversion_rate;
  const expected: [string, string, string][] = [
    ["Números de agora", "Em aberto", String(r.now.open_count)],
    ["Números de agora", "Em proposta", String(r.now.proposal_count)],
    ["Números de agora", "Parados", String(r.now.stalled_count)],
    ["Números de agora", "Atividades atrasadas", String(r.now.overdue_count)],
    ["Números do período", "Negócios novos", String(r.in_period.new_count)],
    ["Números do período", "Ganhos", String(r.in_period.won_count)],
    ["Números do período", "Valor vendido", spaces(formatBRL(r.in_period.won_value))],
    ["Números do período", "Perdidos", String(r.in_period.lost_count)],
    ["Números do período", "Conversão", rate === null ? "—" : `${Math.round(rate * 100)}%`],
    ["Números do período", "Atividades concluídas", String(r.in_period.done_count)],
  ];
  for (const [section, label, value] of expected) {
    const card = stat(page, section, label);
    await card.waitFor();
    // Depois de trocar um filtro o número demora um instante a chegar.
    for (let i = 0; i < 40 && spaces(await card.innerText()) !== value; i++) await page.waitForTimeout(250);
    assert.equal(spaces(await card.innerText()), value, `${section} / ${label}`);
  }
}

async function noSideScroll(page: Page, name: string) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(wide <= 0, `${name}: rolagem lateral de ${wide}px`);
}

const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(600); // espera a animação de entrada
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

/** Clica no botão da planilha e devolve o nome, o texto e as linhas do arquivo. */
async function exported(page: Page, button: RegExp) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  const bytes = readFileSync((await download.path())!);
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], "sem o BOM");
  const text = bytes.subarray(3).toString("utf8");
  assert.ok(!text.includes("�"), "acento quebrado");
  return { name: download.suggestedFilename(), text, lines: text.trimEnd().split("\r\n") };
}

const mine = (lines: string[]) => lines.filter((l) => l.includes(RUN));

describe("vendedor no celular", () => {
  test("só os próprios números, sem filtro nem tabela do time, em 2 colunas e sem rolagem lateral", () =>
    withPage(seller, "celular", async (page) => {
      const r = await report(seller, null);
      assert.equal(r.in_period.won_value, 1234567.89);
      await expectNumbers(page, r);
      await page.getByRole("button", { name: /^Filtros/ }).click();
      await page.getByLabel("Origem").waitFor();
      assert.equal(await page.getByLabel("Vendedor", { exact: true }).count(), 0);
      assert.equal(await page.getByRole("heading", { name: "Desempenho por vendedor" }).count(), 0);
      assert.equal(await page.getByRole("button", { name: /^Desempenho por vendedor/ }).count(), 0);
      await page.getByText(LOSS_REASON).waitFor();

      const cards = page.getByRole("region", { name: "Números de agora" }).locator("li");
      const [first, second, third] = await Promise.all([0, 1, 2].map((i) => cards.nth(i).boundingBox()));
      assert.equal(first!.y, second!.y, "os dois primeiros cartões lado a lado");
      assert.ok(third!.y > first!.y && third!.x === first!.x, "o terceiro cartão vai para a linha de baixo");
      await noSideScroll(page, "vendedor");
      await shot(page, "360-vendedor");
      await page.evaluate(() => localStorage.setItem("lion-crm-theme", "dark"));
      await page.reload();
      await page.getByText(LOSS_REASON).waitFor();
      await noSideScroll(page, "vendedor no tema escuro");
      await shot(page, "360-vendedor-escuro");
    }));

  test("os CSV dele não trazem negócio de outra pessoa", () =>
    withPage(seller, "celular", async (page) => {
      const deals = await exported(page, /^Negócios do período/);
      assert.equal(mine(deals.lines).length, 3);
      assert.ok(!deals.text.includes("Obra do gerente"));
      const clients = await exported(page, /^Clientes/);
      assert.equal(mine(clients.lines).length, 3);
      assert.ok(!clients.text.includes("Obra do gerente"));
      const own = await exported(page, /^Meu desempenho/);
      assert.equal(own.lines.length, 2, "cabeçalho e a própria linha");
      assert.ok(own.lines[1].startsWith(seller.name));
      await noSideScroll(page, "vendedor depois de exportar");
    }));
});

describe("gerente", () => {
  test("celular: filtra por vendedor e vê o time em lista", () =>
    withPage(manager, "celular", async (page) => {
      const list = page.getByRole("list", { name: "Desempenho por vendedor" });
      await list.getByRole("heading", { name: seller.name }).waitFor();
      assert.equal(await page.getByRole("table").isVisible(), false);
      await page.getByRole("button", { name: /^Filtros/ }).click();
      await page.getByLabel("Vendedor", { exact: true }).selectOption(seller.id);
      await expectNumbers(page, await report(manager, seller.id));
      assert.equal(await list.getByRole("heading").count(), 1);
      await noSideScroll(page, "gerente no celular");
      await shot(page, "360-gerente-filtrado");
      await page.getByRole("button", { name: "Limpar filtros" }).click();
      await list.getByRole("heading", { name: manager.name }).waitFor();
      await noSideScroll(page, "gerente no celular, time todo");
      await shot(page, "360-gerente-time");
    }));

  test("computador: tabela, grade e os 4 CSV com acentos e vírgula decimal", () =>
    withPage(manager, "computador", async (page) => {
      const row = page.getByRole("table").getByRole("row").filter({ hasText: seller.name });
      await row.waitFor();
      assert.match(spaces(await row.innerText()), /R\$ 1\.234\.567,89 50% 1$/);
      await shot(page, "computador-gerente");
      await page.getByLabel("Vendedor", { exact: true }).selectOption(seller.id);
      await expectNumbers(page, await report(manager, seller.id));

      const deals = await exported(page, /^Negócios do período/);
      assert.equal(deals.name, `lion-negocios-${month.from}-a-${month.to}.csv`);
      assert.ok(deals.lines[0].startsWith("Negócio;Cliente;Tipo de projeto;Etapa;Situação;Valor (R$);"));
      assert.equal(mine(deals.lines).length, 3);
      const won = deals.lines.find((l) => l.includes("Usina ganha"))!;
      assert.ok(won.includes(";Ganho;1234567,89;") && won.endsWith("Sim;Sim;Não;Vendas"), won); // Fase 08a: coluna "Funil" no fim
      assert.ok(deals.text.includes('"Preço; achou ""caro"" demais"'), "motivo com ; e aspas");

      const activities = await exported(page, /^Atividades/);
      assert.ok(activities.lines[0].startsWith("Atividade;Tipo;Marcada para;Concluída em;Situação;"));
      assert.deepEqual(mine(activities.lines).map((l) => l.split(";")[4]), ["Atrasada", "Concluída"]);

      const sellers = await exported(page, /^Desempenho por vendedor/);
      assert.equal(sellers.lines.length, 2);
      assert.ok(sellers.lines[1].includes(`${seller.name};${br(month.from)};${br(month.to)};3;1;1234567,89;1;50%;1`), sellers.lines[1]);

      // Clientes não têm vendedor: saem todos os que o gerente vê.
      const clients = await exported(page, /^Clientes/);
      assert.ok(clients.lines[0].startsWith("Nome;Tipo;CPF/CNPJ;Telefone;"));
      assert.equal(mine(clients.lines).length, 4);
      assert.ok(mine(clients.lines).every((l) => l.includes("Conceição") && l.includes("(85) 98888-5555")));
      await noSideScroll(page, "computador");
    }));

  test("períodos prontos e datas escolhidas; datas erradas avisam e travam a exportação", () =>
    withPage(manager, "celular", async (page) => {
      const caption = page.getByRole("region", { name: "Números do período" }).locator("p").first();
      for (const [label, preset] of [["Esta semana", "week"], ["Mês passado", "last_month"], ["Este mês", "month"]] as const) {
        await page.getByRole("radio", { name: label }).click();
        const p = reportPeriod(preset, today);
        await caption.filter({ hasText: `De ${br(p.from)} a ${br(p.to)}` }).waitFor();
      }
      await page.getByRole("radio", { name: "Escolher datas" }).click();
      assert.equal(await page.getByLabel("De", { exact: true }).inputValue(), month.from);
      await page.getByLabel("De", { exact: true }).fill(today);
      await page.getByLabel("Até", { exact: true }).fill(today);
      await caption.filter({ hasText: `De ${br(today)} a ${br(today)}` }).waitFor();

      await page.getByLabel("Até", { exact: true }).fill("2020-01-01");
      await page.getByRole("alert").filter({ hasText: "O fim do período é anterior ao início." }).waitFor();
      assert.equal(await page.getByRole("button", { name: /^Negócios do período/ }).isDisabled(), true);
      await caption.filter({ hasText: `De ${br(today)} a ${br(today)}` }).waitFor();
      await noSideScroll(page, "datas escolhidas");
      await shot(page, "360-datas-erradas");
    }));
});

async function cut(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(true);
  else await page.route(`${URL_}/**`, (route) => route.abort());
}
async function restore(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(false);
  else await page.unroute(`${URL_}/**`);
}

for (const mode of MODES) {
  describe(`${mode}`, () => {
    test("com números na tela: faixa 'Sem conexão', nada some; sem dados: tela de erro; a volta se recupera", () =>
      withPage(manager, "celular", async (page) => {
        const value = stat(page, "Números do período", "Valor vendido");
        const before = await value.innerText();
        await page.waitForTimeout(STALE_MS);
        await cut(page, mode);
        // Sinal oscilando: o navegador avisa que voltou, a tela tenta atualizar e não consegue.
        await page.evaluate(() => { dispatchEvent(new Event("offline")); dispatchEvent(new Event("online")); });
        const notice = page.locator("[data-stale-notice]").filter({ hasText: OFFLINE_MESSAGE });
        await notice.waitFor({ timeout: 30_000 });
        assert.equal(await value.innerText(), before);
        assert.equal(await page.getByText("Não foi possível carregar").count(), 0);
        await noSideScroll(page, mode);
        await shot(page, `360-${mode.replace(/ /g, "-")}-com-dados`);

        await page.getByRole("button", { name: /^Negócios do período/ }).click();
        await page.locator("[data-sonner-toast]").filter({ hasText: OFFLINE_MESSAGE }).first().waitFor();

        // Período que ainda não foi carregado: não há o que mostrar.
        await page.getByRole("radio", { name: "Mês passado" }).click();
        const error = page.getByRole("alert").filter({ hasText: "Não foi possível carregar o relatório" });
        await error.filter({ hasText: OFFLINE_MESSAGE }).waitFor({ timeout: 30_000 });
        await noSideScroll(page, mode);
        await shot(page, `360-${mode.replace(/ /g, "-")}-sem-dados`);

        await restore(page, mode);
        await error.getByRole("button", { name: "Tentar de novo" }).click({ timeout: 5000 }).catch(() => {});
        await page.getByRole("heading", { name: "No período" }).waitFor();
        await notice.waitFor({ state: "detached" });
      }));
  });
}
