/**
 * QA Fase 06 (Calendário): telas no Supabase de DESENVOLVIMENTO.
 * Larguras 360/768/769/1440 (com e sem toque), criar, permissões, estados,
 * fuso, mais de 200 atrasadas e datas impossíveis.
 * Contas "e2e-f051-qa-f06t-*" são desativadas no fim; os dados criados são apagados ou arquivados.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/calendario-fase06.e2e.ts
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, type Account, type Row, type Session } from "./fase051-contas.ts";
import { fortalezaDay } from "../../src/modules/calendar/domain/calendar.ts";
import { addDays } from "../../src/modules/calendar/components/view-logic.ts";

const BASE = process.env.E2E_BASE_URL!;
const SHOTS = process.env.QA_SHOTS ?? "";
const RUN = `qa06t-${Date.now().toString(36)}`;
const TODAY = fortalezaDay(new Date().toISOString());
const at = (day: string, time: string) => `${day}T${time}:00-03:00`;

let browser: Browser;
let admin: Session;
let manager: Account, supervisor: Account, v1: Account, v2: Account, bulk: Account, empty: Account;
type Deal = { id: string; client_id: string };
let deal1: Deal, deal2: Deal;
const ENGLISH = /TypeError|Failed to fetch|NetworkError|Load failed/i;
const LONG = `${"SemEspaco".repeat(18)}${RUN}`.slice(-200);

async function deal(s: Session, label: string): Promise<Deal> {
  const r = await crm(s).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] QA06T ${label} ${RUN}`, client_type: "pf", phone: "85988887777" },
    p_opportunity: { title: `[E2E] QA06T ${label} ${RUN}` },
  });
  assert.equal(r.error, null, r.error?.message);
  const o = r.data as Row;
  return { id: o.id as string, client_id: o.client_id as string };
}
async function task(s: Session, row: Row) {
  const r = await crm(s).from("activities").insert({ company_id: A, activity_type: "call", ...row }).select("id").single();
  assert.equal(r.error, null, r.error?.message);
  return r.data!.id as string;
}
const onDeal = (d: Deal) => ({ opportunity_id: d.id, client_id: d.client_id });
const read = async (id: string) => (await crm(admin).from("activities").select("*").eq("id", id).single()).data as Row;
const give = async (d: Deal, owner: string) =>
  assert.equal((await crm(admin).from("opportunities").update({ owner_id: owner }).eq("id", d.id)).error, null);

type Opened = { page: Page; errors: string[]; bodies: string[] };
async function open(who: { email: string; password: string }, width: number, opts: { touch?: boolean; tz?: string } = {}): Promise<Opened> {
  const context = await browser.newContext({
    viewport: { width, height: width < 800 ? 780 : 900 }, locale: "pt-BR", hasTouch: !!opts.touch,
    isMobile: !!opts.touch && width < 800, timezoneId: opts.tz ?? "America/Fortaleza",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const errors: string[] = [], bodies: string[] = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("response", async (r) => {
    if (/\/rest\/v1\/(rpc\/countable_)?activities/.test(r.url()) && r.request().method() === "GET") {
      const text = await r.text().catch(() => "");
      bodies.push(text);
      }
  });
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(who.email);
  await page.getByLabel("Senha", { exact: true }).fill(who.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  return { page, errors, bodies };
}
/** Leitura da lista (função do banco) e gravação (tabela) das atividades. */
const ACTIVITIES = "**/rest/v1/{activities,rpc/countable_activities}*";
async function go(page: Page, query = "") {
  await page.goto(`${BASE}/calendario${query}`);
  await page.getByRole("group", { name: "Visão do calendário" }).waitFor();
  await page.getByLabel("Carregando o calendário").waitFor({ state: "detached" });
  await page.waitForTimeout(400);
}
const pressed = (page: Page) => page.getByRole("group", { name: "Visão do calendário" }).locator('[aria-pressed="true"]').innerText();
const cards = (page: Page, text: string) => page.locator('[data-testid="calendar-activity"]').filter({ hasText: text });
const close = (p: Page) => p.context().close();
/** Rolagem lateral da página ou elemento que sai da tela. */
const overflow = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const w = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > w) out.push(`página ${document.documentElement.scrollWidth} > ${w}`);
  for (const el of document.querySelectorAll<HTMLElement>("main *, header *")) {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > w + 1 && !el.closest(".truncate, [data-sonner-toaster]")) { out.push(`${el.tagName} ${el.className.toString().slice(0, 60)} até ${Math.round(r.right)}`); break; }
  }
  const main = document.querySelector("main");
  if (main && main.scrollWidth > main.clientWidth + 1) out.push(`main ${main.scrollWidth} > ${main.clientWidth}`);
  return out;
});

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch();
  admin = await adminA();
  manager = await account(admin, "f06t-ger", "QA Gerente F06T", "manager");
  supervisor = await account(admin, "f06t-sup", "QA Supervisora F06T", "supervisor");
  v1 = await account(admin, "f06t-v1", "QA Vendedor Um F06T", "seller");
  v2 = await account(admin, "f06t-v2", "QA Vendedor Dois F06T", "seller");
  bulk = await account(admin, "f06t-lote", "QA Vendedor Lote F06T", "seller");
  empty = await account(admin, "f06t-vazio", "QA Vendedor Vazio F06T", "seller");
  deal1 = await deal(v1, "d1");
  deal2 = await deal(v2, "d2");
  // 23:59, para a tarefa de hoje não virar atrasada quando o teste roda à noite.
  await task(v1, { ...onDeal(deal1), title: `hoje ${RUN}`, due_at: at(TODAY, "23:59") });
  await task(v1, { ...onDeal(deal1), title: LONG, due_at: at(TODAY, "09:00") });
  for (let i = 0; i < 5; i++) await task(v1, { ...onDeal(deal1), title: `cheio ${i} ${RUN}`, due_at: at(TODAY, `1${i}:00`) });
  await task(v1, { ...onDeal(deal1), title: `atrasada ${RUN}`, due_at: at(addDays(TODAY, -3), "10:00") });
  await task(v2, { ...onDeal(deal2), title: `do-v2 ${RUN}`, due_at: at(TODAY, "16:00") });
});

after(async () => {
  await browser?.close();
  await crm(admin).from("activities").delete().eq("company_id", A).like("title", `%${RUN.slice(-8)}%`);
  const now = new Date().toISOString();
  for (const [table, col] of [["opportunities", "title"], ["clients", "name"]] as const) {
    const found = (await crm(admin).from(table).select("id").eq("company_id", A).like(col, `%${RUN}%`)).data ?? [];
    for (const { id } of found) {
      const gone = await crm(admin).from(table).delete().eq("id", id).select("id");
      if (gone.error || !gone.data?.length) await crm(admin).from(table).update({ archived_at: now }).eq("id", id);
    }
  }
  await deactivate(admin, [manager, supervisor, v1, v2, bulk, empty].map((a) => a.id));
});

describe("larguras, toque, rolagem lateral e console", () => {
  for (const [width, touch, expected] of [
    [360, true, "Agenda"], [360, false, "Agenda"], [768, true, "Agenda"], [768, false, "Agenda"],
    [769, false, "Mês"], [769, true, "Mês"], [1440, false, "Mês"], [1440, true, "Mês"],
  ] as const) {
    test(`${width}px ${touch ? "com" : "sem"} toque`, async () => {
      const problems: string[] = [];
      for (const [who, label] of [[v1, "vendedor"], [admin, "admin"]] as const) {
        const { page, errors, bodies } = await open(who, width, { touch });
        await go(page);
        assert.equal(await pressed(page), expected, `visão inicial (${label})`);
        for (const view of ["mes", "semana", "dia", "agenda"]) {
          await go(page, `?visao=${view}&dia=${TODAY}`);
          problems.push(...(await overflow(page)).map((o) => `${label} ${view}: ${o}`));
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/${label}-${view}-${width}${touch ? "-toque" : ""}.png`, fullPage: true });
        }
        assert.equal(bodies.join("").includes("85988887777"), false, "telefone na consulta");
        assert.ok(bodies.length > 0);
        assert.equal(/"(phone|whatsapp|document|address|email)":/.test(bodies.join("")), false, "dado pessoal na consulta");
        problems.push(...errors.map((e) => `${label}: ${e}`));
        await close(page);
      }
      assert.deepEqual(problems, []);
    });
  }
});

describe("criar pela tela", () => {
  for (const [width, touch] of [[1440, false], [360, true]] as const) {
    test(`com oportunidade e só com cliente, ${width}px`, async () => {
      const { page, errors } = await open(v1, width, { touch });
      await go(page, "?visao=agenda");
      for (const [kind, box, pick, title] of [
        ["Oportunidade", "Buscar oportunidade", `QA06T d1 ${RUN}`, `nova-op-${width} ${RUN}`],
        ["Só o cliente", "Buscar cliente", `QA06T d1 ${RUN}`, `nova-cli-${width} ${RUN}`],
      ] as const) {
        await page.getByRole("button", { name: "Nova atividade", exact: true }).first().click();
        const dlg = page.getByRole("dialog");
        await dlg.getByRole("radio", { name: kind }).click();
        await dlg.getByRole("button", { name: "Criar atividade" }).click();
        await dlg.getByText(kind === "Oportunidade" ? "Escolha a oportunidade." : "Escolha o cliente.").waitFor();
        await dlg.getByLabel(box).fill(pick);
        await dlg.getByRole("list", { name: "Resultados" }).getByRole("button").first().click();
        await dlg.getByLabel("Título").fill(title);
        await dlg.getByLabel("Data e hora").fill(`${addDays(TODAY, 1)}T08:15`);
        assert.equal(await dlg.getByLabel("Responsável").count(), 0, "vendedor vê Responsável");
        assert.deepEqual(await overflow(page), []);
        await dlg.getByRole("button", { name: "Criar atividade" }).click();
        await dlg.waitFor({ state: "detached" });
        await cards(page, title).waitFor();
        const row = (await crm(admin).from("activities").select("*").eq("title", title).single()).data!;
        assert.equal(row.owner_id, v1.id);
        assert.equal(row.opportunity_id, kind === "Oportunidade" ? deal1.id : null);
        assert.equal(row.client_id, deal1.client_id);
        assert.equal(new Date(row.due_at).toISOString(), new Date(at(addDays(TODAY, 1), "08:15")).toISOString());
      }
      assert.deepEqual(errors, []);
      await close(page);
    });
  }
});

describe("filtro de vendedor", () => {
  test("vendedor não tem; supervisor, gerente e admin têm e funciona", async () => {
    const seller = await open(v1, 1440);
    await go(seller.page, "?visao=agenda");
    assert.equal(await seller.page.getByLabel("Filtrar por vendedor").count(), 0);
    assert.equal(await cards(seller.page, `do-v2 ${RUN}`).count(), 0);
    await close(seller.page);
    for (const who of [supervisor, manager, admin]) {
      const { page, errors } = await open(who, 1440);
      await go(page, "?visao=agenda");
      await cards(page, `do-v2 ${RUN}`).waitFor();
      await page.getByLabel("Filtrar por vendedor").selectOption(v2.id);
      await cards(page, `hoje ${RUN}`).waitFor({ state: "detached" });
      await cards(page, `do-v2 ${RUN}`).waitFor();
      assert.deepEqual(errors, []);
      await close(page);
    }
  });
});

describe("reabrir e permissão recusada", () => {
  test("Reabrir some para quem perdeu o negócio (lista, mês e detalhes) e fica nas demais", async () => {
    const d = await deal(v1, "esconde");
    const day = addDays(TODAY, 2);
    const lost = await task(v1, { ...onDeal(d), title: `perdida ${RUN}`, due_at: at(day, "09:00"), completed_at: new Date().toISOString() });
    await task(v1, { ...onDeal(deal1), title: `minha-feita ${RUN}`, due_at: at(day, "10:00"), completed_at: new Date().toISOString() });
    await give(d, v2.id);
    assert.equal((await read(lost)).owner_id, v1.id);

    for (const width of [360, 1440]) {
      const { page, errors } = await open(v1, width, { touch: width === 360 });
      await go(page, `?visao=dia&dia=${day}`);
      assert.equal(await cards(page, `perdida ${RUN}`).getByRole("button", { name: "Reabrir" }).count(), 0);
      assert.equal(await cards(page, `minha-feita ${RUN}`).getByRole("button", { name: "Reabrir" }).count(), 1);
      await cards(page, `perdida ${RUN}`).getByText(`perdida ${RUN}`).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByText("Oportunidade não disponível para você").waitFor();
      assert.equal(await sheet.getByRole("button", { name: "Reabrir" }).count(), 0);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/sem-reabrir-${width}.png` });
      if (width === 1440) {
        await go(page, `?visao=mes&dia=${day}`);
        assert.equal(await page.getByRole("button", { name: `Reabrir perdida ${RUN}` }).count(), 0);
        assert.equal(await page.getByRole("button", { name: `Reabrir minha-feita ${RUN}` }).count(), 1);
      }
      assert.deepEqual(errors, []);
      await close(page);
    }
  });

  test("negócio passa com a tela aberta: aviso em português e a tela volta atrás", async () => {
    const d = await deal(v1, "corrida");
    const day = addDays(TODAY, 4);
    await task(v1, { ...onDeal(d), title: `feita-corrida ${RUN}`, due_at: at(day, "09:00"), completed_at: new Date().toISOString() });
    await task(v1, { ...onDeal(d), title: `aberta-corrida ${RUN}`, due_at: at(day, "10:00") });
    const { page } = await open(v1, 1440);
    await go(page, `?visao=dia&dia=${day}`);
    await cards(page, `feita-corrida ${RUN}`).getByRole("button", { name: "Reabrir" }).waitFor();
    await give(d, v2.id);
    await cards(page, `feita-corrida ${RUN}`).getByRole("button", { name: "Reabrir" }).click();
    await page.getByText("Este negócio passou para outra pessoa").waitFor();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/erro-permissao.png` });
    await cards(page, `feita-corrida ${RUN}`).getByText("Concluída").waitFor();
    const open2 = cards(page, `aberta-corrida ${RUN}`);
    // A releitura pode tirar o cartão da tela a qualquer momento (comportamento certo).
    const clicked = await open2.getByRole("button", { name: "Concluir" }).click({ timeout: 2000 }).then(() => true, () => false);
    if (clicked) await page.getByText("Atividade não encontrada ou sem permissão.").waitFor();
    else await open2.waitFor({ state: "detached" });
    await close(page);
  });
});

describe("estados: vazio, carregando, erro", () => {
  test("vazio nas quatro visões", async () => {
    const { page, errors } = await open(empty, 1440);
    await go(page, "?visao=agenda");
    await page.getByText("Nada marcado nos próximos dias").waitFor();
    await go(page, "?visao=dia");
    await page.getByText("Nada marcado neste dia").waitFor();
    for (const view of ["mes", "semana"]) {
      await go(page, `?visao=${view}`);
      await page.getByText("Nenhuma atividade neste período").waitFor();
    }
    assert.deepEqual(errors, []);
    await close(page);
  });

  test("carregando, falha ao carregar com 'Tentar de novo' e falha ao salvar", async () => {
    const { page } = await open(v1, 360, { touch: true });
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route(ACTIVITIES, async (route) => { await held; await route.continue(); });
    await page.goto(`${BASE}/calendario?visao=agenda`);
    await page.getByLabel("Carregando o calendário").waitFor();
    release();
    await page.getByLabel("Carregando o calendário").waitFor({ state: "detached" });
    await page.unroute(ACTIVITIES);

    await page.route(ACTIVITIES, (route) => route.abort());
    await page.goto(`${BASE}/calendario?visao=agenda`);
    await page.getByText("Não foi possível carregar o calendário").waitFor({ timeout: 40_000 });
    const text = await page.locator("main").innerText();
    assert.match(text, /Sem conexão\. Confira a internet e tente de novo\./);
    assert.doesNotMatch(text, ENGLISH);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/erro-carga-360.png` });
    await page.unroute(ACTIVITIES);
    await page.getByRole("button", { name: "Tentar de novo" }).click();
    await cards(page, `hoje ${RUN}`).waitFor();

    await page.route(ACTIVITIES, (route) => (route.request().method() === "PATCH" ? route.abort() : route.continue()));
    await cards(page, `hoje ${RUN}`).getByRole("button", { name: "Concluir" }).click();
    await page.getByText("Não foi possível salvar").waitFor();
    await page.waitForTimeout(500);
    const toast = await page.locator("body").innerText();
    assert.match(toast, /Sem conexão\. Confira a internet/);
    assert.doesNotMatch(toast, ENGLISH);
    assert.equal(await cards(page, `hoje ${RUN}`).getAttribute("data-state"), "open");
    await close(page);
  });
});

describe("fuso, atrasadas, arrastar, texto malicioso e URL torta", () => {
  test("navegador em Tóquio mostra o dia e a hora de Fortaleza; atrasada em vermelho no topo", async () => {
    const { page, errors } = await open(v1, 360, { tz: "Asia/Tokyo", touch: true });
    await go(page, `?visao=dia&dia=${TODAY}`);
    assert.match(await cards(page, `hoje ${RUN}`).innerText(), /23:59/);
    await go(page, "?visao=agenda");
    const block = page.locator('section[aria-labelledby="atrasadas"]');
    await block.getByText(`atrasada ${RUN}`).waitFor();
    assert.equal(await block.getByText(`hoje ${RUN}`).count(), 0);
    assert.equal(await cards(page, `atrasada ${RUN}`).count(), 1, "atrasada repetida");
    assert.equal(await cards(page, `atrasada ${RUN}`).getAttribute("data-state"), "overdue");
    assert.deepEqual(errors, []);
    await close(page);
  });

  test("arrastar no computador muda o dia e mantém a hora; concluída não arrasta", async () => {
    const from = `${TODAY.slice(0, 7)}-08`, to = `${TODAY.slice(0, 7)}-17`;
    const id = await task(v1, { ...onDeal(deal1), title: `arrasta ${RUN}`, due_at: at(from, "14:45") });
    const done = await task(v1, { ...onDeal(deal1), title: `parada ${RUN}`, due_at: at(from, "15:00"), completed_at: new Date().toISOString() });
    const { page, errors } = await open(v1, 1440);
    await go(page, `?visao=mes&dia=${TODAY}`);
    for (const title of [`arrasta ${RUN}`, `parada ${RUN}`]) {
      const src = (await page.locator('[data-testid="calendar-pill"]').filter({ hasText: title }).boundingBox())!;
      const dst = (await page.locator(`[data-testid="calendar-day"][data-day="${to}"]`).boundingBox())!;
      await page.mouse.move(src.x + 40, src.y + src.height / 2);
      await page.mouse.down();
      await page.mouse.move(dst.x + 60, dst.y + 70, { steps: 12 });
      await page.mouse.up();
      await page.waitForTimeout(1500);
    }
    assert.equal(new Date((await read(id)).due_at as string).toISOString(), new Date(at(to, "14:45")).toISOString());
    assert.equal(new Date((await read(done)).due_at as string).toISOString(), new Date(at(from, "15:00")).toISOString());
    assert.equal(await page.getByRole("dialog").count(), 0, "soltar abriu janela");
    assert.deepEqual(errors, []);
    await close(page);
  });

  test("título com HTML aparece como texto; URL torta não derruba a tela", async () => {
    const title = `<img src=x onerror="window.__xss=1">${RUN}`;
    await task(v1, { ...onDeal(deal1), title, due_at: at(TODAY, "07:00") });
    const { page } = await open(v1, 1440);
    await go(page, `?visao=dia&dia=${TODAY}`);
    await cards(page, title).waitFor();
    assert.equal(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), undefined);
    const broken: string[] = [];
    for (const q of ["?visao=xyz&dia=abc", "?visao=mes&dia=2026-02-30", "?visao=mes&dia=0000-01-01", "?visao=mes&dia=9999-12-31",
      "?visao=semana&dia=9999-12-31", "?visao=dia&dia=9999-12-31", "?visao=mes&dia=1999-12-31", "?visao=semana&dia=2101-01-01",
      "?visao=agenda&dia=9999-12-31", "?visao=agenda&dia=0000-01-01", "?visao=dia&dia=-000001-01-01", "?visao=dia&dia=275760-09-14",
      ...["mes", "semana", "dia", "agenda"].flatMap((v) => [`?visao=${v}&dia=2000-01-01`, `?visao=${v}&dia=2100-12-31`])]) {
      const tab = await page.context().newPage();
      let timer: NodeJS.Timeout | undefined;
      const result = await Promise.race([
        (async () => {
          await tab.goto(`${BASE}/calendario${q}`, { timeout: 15_000 });
          // Espera o acesso comercial carregar (pode passar de 3 s) e só então confere se a tela continua de pé.
          const views = tab.getByRole("group", { name: "Visão do calendário" });
          await views.waitFor({ timeout: 12_000 }).catch(() => {});
          await tab.waitForTimeout(3000);
          if (await views.count()) return "ok";
          return (await tab.locator("body").innerText({ timeout: 5000 })).slice(0, 110).replace(/\n/g, " ");
        })().catch((e: Error) => e.message.split("\n")[0]),
        new Promise<string>((r) => (timer = setTimeout(() => r("aba travada por mais de 20 s"), 20_000))),
      ]);
      clearTimeout(timer);
      console.log("url", q, "->", result);
      if (result !== "ok") broken.push(`${q}: ${result}`);
      await Promise.race([tab.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000).unref())]);
    }
    assert.deepEqual(broken, [], "URLs que derrubam a tela");
    await close(page);
  });

  test("setas nas bordas de 2000 e 2100 não saem da faixa nem quebram", async () => {
    const { page, errors } = await open(v1, 1440);
    for (const view of ["mes", "semana", "dia"]) {
      for (const [day, arrow] of [["2000-01-01", "Anterior"], ["2100-12-31", "Próximo"]] as const) {
        await go(page, `?visao=${view}&dia=${day}`);
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: arrow, exact: true }).click();
        await page.waitForTimeout(1500);
        const body = await page.locator("body").innerText();
        const shown = new URL(page.url()).searchParams.get("dia") ?? "";
        assert.ok(shown >= "2000-01-01" && shown <= "2100-12-31", `${view} ${arrow}: ${shown}`);
        assert.doesNotMatch(body, /Esta tela não abriu|Não foi possível|Data inválida|NaN|Invalid/, `${view} ${arrow}`);
      }
    }
    assert.deepEqual(errors, []);
    await close(page);
  });
});

describe("mais de 200 atrasadas", () => {
  test("mostra as 200 mais antigas e o aviso", async () => {
    const client = (await crm(bulk).from("clients").insert({ company_id: A, name: `[E2E] QA06T lote ${RUN}`, client_type: "pf" }).select("id").single()).data!;
    const insert = async (from: number, n: number) => {
      const r = await crm(bulk).from("activities").insert(Array.from({ length: n }, (_, i) => ({
        company_id: A, client_id: client.id, activity_type: "call", title: `lote ${String(from + i).padStart(3, "0")} ${RUN}`,
        due_at: at(addDays(TODAY, -300 + from + i), "09:00"),
      })));
      assert.equal(r.error, null, r.error?.message);
    };
    await insert(0, 200);
    const { page, errors } = await open(bulk, 360, { touch: true });
    await go(page, "?visao=agenda");
    const heading = page.locator("#atrasadas");
    const notice = page.getByText("Mostrando as mais antigas");
    const shown = page.locator('section[aria-labelledby="atrasadas"] [data-testid="calendar-activity"]');
    assert.equal(await heading.innerText(), "Atrasadas (200)");
    assert.equal(await notice.count(), 0, "aviso com exatamente 200");
    await insert(200, 1);
    await go(page, "?visao=agenda");
    assert.equal(await heading.innerText(), "Atrasadas (200+)");
    await insert(201, 4);
    await go(page, "?visao=agenda");
    assert.equal(await heading.innerText(), "Atrasadas (200+)");
    await notice.waitFor();
    assert.equal(await shown.count(), 200);
    await cards(page, `lote 000 ${RUN}`).waitFor();
    assert.equal(await cards(page, `lote 204 ${RUN}`).count(), 0);
    assert.deepEqual(await overflow(page), []);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/atrasadas-200-360.png` });

    // Depois de concluir uma (lista ajustada na memória, antes da nova busca) o "+" continua.
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route(ACTIVITIES, async (route) => {
      if (route.request().method() === "GET") await held;
      await route.continue();
    });
    await cards(page, `lote 000 ${RUN}`).getByRole("button", { name: "Concluir" }).click();
    await page.waitForTimeout(1500);
    assert.match(await heading.innerText(), /^Atrasadas \(\d+\+\)$/, "o + sumiu ao concluir");
    await notice.waitFor();
    release();
    await cards(page, `lote 200 ${RUN}`).waitFor();
    assert.equal(await heading.innerText(), "Atrasadas (200+)");
    assert.deepEqual(errors, []);
    await close(page);
  });
});

const BAD_TIMES = ["-infinity", "4000-01-01T00:00:00+00:00 BC", "20000-01-01T00:00:00+00:00", "infinity"];
const BAD_DAYS = ["-infinity", "4000-01-01 BC", "20000-01-01", "infinity"];
const TIME_KEYS = ["due_at", "completed_at", "next_activity_at", "created_at", "updated_at", "last_movement_at", "won_at", "lost_at", "occurred_at", "changed_at"];
/** Troca as datas de tudo o que o servidor responde (o banco já não deixa gravar). */
async function poison(page: Page, time: string, day: string) {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) =>
      [k, x && TIME_KEYS.includes(k) ? time : x && k === "expected_close_date" ? day : walk(x)]));
  };
  await page.route("**/rest/v1/**", async (route) => {
    const response = await route.fetch();
    const json = await response.json().catch(() => undefined);
    await route.fulfill(json === undefined ? { response } : { response, json: walk(json) });
  });
}
const CRASH = /Esta tela não abriu|Unexpected Application Error|Invalid Date|Invalid time|NaN/;

describe("A1: data inválida vinda do servidor não derruba tela nenhuma", () => {
  BAD_TIMES.forEach((time, i) => {
    test(`datas = ${time}: Calendário, Funil (quadro e painel) e ficha do cliente`, async () => {
      const d = await deal(v2, `bomba ${i}`);
      await task(v2, { ...onDeal(d), title: `bomba ${i} ${RUN}`, due_at: at(TODAY, "11:00") });
      await task(v2, { ...onDeal(d), title: `bomba feita ${i} ${RUN}`, due_at: at(TODAY, "12:00"), completed_at: new Date().toISOString() });
      assert.equal((await crm(v2).from("notes").insert({ company_id: A, opportunity_id: d.id, client_id: d.client_id, body: `nota ${RUN}` })).error, null);
      const { page, errors } = await open(admin, i % 2 ? 1440 : 360, { touch: i % 2 === 0 });
      await poison(page, time, BAD_DAYS[i]);
      const fails: string[] = [];
      const check = async (where: string) => {
        const body = await page.locator("body").innerText();
        const bad = body.match(CRASH);
        if (bad) {
          fails.push(`${where}: ${bad[0]}`);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/quebra-${i}-${fails.length}.png` });
        }
        return body;
      };
      for (const view of ["agenda", "mes", "semana", "dia"]) {
        await go(page, `?visao=${view}&dia=${TODAY}`);
        const body = await check(`calendário ${view}`);
        if (view === "agenda") {
          assert.match(body, /Data inválida \(\d+/);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/invalida-agenda-${i}.png` });
          await cards(page, `bomba ${i} ${RUN}`).first().getByText(`bomba ${i} ${RUN}`, { exact: true }).click();
          await page.getByRole("dialog").waitFor();
          await check("calendário detalhes");
          await page.keyboard.press("Escape");
        }
      }
      await page.goto(`${BASE}/funil`);
      await page.getByTestId("opportunity-card").first().waitFor();
      await page.waitForTimeout(1500);
      await check("funil quadro");
      await page.goto(`${BASE}/funil?oportunidade=${d.id}`);
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("tab", { name: "Resumo" }).waitFor();
      for (const tab of ["Resumo", "Atividades", "Observações", "Histórico"]) {
        await sheet.getByRole("tab", { name: tab }).click();
        await page.waitForTimeout(1200);
        await check(`funil painel ${tab}`);
        if (SHOTS && tab === "Atividades") await page.screenshot({ path: `${SHOTS}/invalida-painel-${i}.png` });
      }
      await page.goto(`${BASE}/clientes/${d.client_id}`);
      await page.getByText(`[E2E] QA06T bomba ${i} ${RUN}`).first().waitFor();
      await page.waitForTimeout(1500);
      await check("ficha do cliente");
      for (const path of ["/", "/clientes"]) {
        await page.goto(`${BASE}${path}`);
        await page.waitForTimeout(2500);
        await check(path);
      }
      fails.push(...errors.filter((e) => /pageerror|Invalid time|RangeError/.test(e)));
      await close(page);
      assert.deepEqual(fails, []);
    });
  });

  test("erro inesperado numa tela mostra aviso em português, com o menu de pé", async () => {
    const { page } = await open(v1, 1440);
    await page.route(ACTIVITIES, async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as Row[];
      await route.fulfill({ response, json: json.map((a) => ({ ...a, activity_type: "tipo-que-nao-existe" })) });
    });
    await page.goto(`${BASE}/calendario?visao=agenda`);
    await page.getByText("Esta tela não abriu").waitFor();
    const body = await page.locator("body").innerText();
    assert.doesNotMatch(body, /Unexpected Application Error|TypeError|Cannot read|at \w+ \(/);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tela-nao-abriu.png` });
    await page.unroute(ACTIVITIES);
    await page.getByRole("link", { name: "Funil" }).first().click();
    await page.getByTestId("opportunity-card").first().waitFor();
    await close(page);
  });
});

describe("datas digitadas fora da faixa", () => {
  test("Calendário e Funil avisam em português e não gravam", async () => {
    const d = await deal(v1, "digitada");
    const id = await task(v1, { ...onDeal(d), title: `digitada ${RUN}`, due_at: at(TODAY, "13:00") });
    const RANGE = "A data precisa estar entre 01/01/2000 e 31/12/2100.";
    const { page, errors } = await open(v1, 1440);
    let sent = 0;
    page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/rest/v1/activities")) sent++; });
    await go(page, `?visao=dia&dia=${TODAY}`);
    for (const value of ["1999-12-31T23:59", "2101-01-01T00:00"]) {
      await page.getByRole("button", { name: "Nova atividade", exact: true }).first().click();
      const dlg = page.getByRole("dialog");
      await dlg.getByLabel("Buscar oportunidade").fill(`QA06T digitada ${RUN}`);
      await dlg.getByRole("list", { name: "Resultados" }).getByRole("button").first().click();
      await dlg.getByLabel("Data e hora").fill(value);
      await dlg.getByRole("button", { name: "Criar atividade" }).click();
      await dlg.getByText(RANGE).waitFor();
      await page.keyboard.press("Escape");
      await dlg.waitFor({ state: "detached" });
      await cards(page, `digitada ${RUN}`).getByText(`digitada ${RUN}`, { exact: true }).click();
      await dlg.getByRole("button", { name: "Mudar data" }).click();
      await page.getByLabel("Nova data e hora (Fortaleza)").fill(value);
      await page.getByRole("button", { name: "Salvar data" }).click();
      await page.getByText(RANGE).waitFor();
      await go(page, `?visao=dia&dia=${TODAY}`);
    }
    assert.equal(new Date((await read(id)).due_at as string).toISOString(), new Date(at(TODAY, "13:00")).toISOString());

    await page.goto(`${BASE}/funil?oportunidade=${d.id}`);
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Editar informações" }).click();
    await sheet.getByLabel("Previsão de fechamento").fill("2101-01-01");
    await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
    await sheet.getByText(RANGE).waitFor();
    await sheet.getByRole("button", { name: "Cancelar" }).click();
    await sheet.getByRole("tab", { name: "Atividades" }).click();
    for (const [mode, label, button] of [["atividade", "Quando", "Criar atividade"], ["contato", "Quando foi", "Registrar contato"]] as const) {
      if (mode === "contato") {
        await sheet.getByRole("radio", { name: /contato/i }).click();
        // Trocar o modo preenche o campo com "agora"; espera isso antes de digitar, como uma pessoa faria.
        await page.waitForTimeout(800);
      }
      await sheet.getByLabel(label, { exact: true }).fill("1999-05-05T10:00");
      await sheet.getByRole("button", { name: button, exact: true }).click();
      await sheet.getByText(RANGE).waitFor();
      await page.waitForTimeout(1500);
      assert.equal(sent, 0, `${mode}: enviou ao servidor com data fora da faixa`);
    }
    const count = await crm(admin).from("activities").select("id").eq("opportunity_id", d.id);
    assert.equal(count.data!.length, 1, "gravou data fora da faixa");

    await page.goto(`${BASE}/funil`);
    await page.getByRole("button", { name: "Nova oportunidade" }).first().click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Previsão de fechamento").fill("1999-01-01");
    await form.getByRole("button", { name: "Criar oportunidade" }).click();
    await form.getByText(RANGE).waitFor();
    assert.deepEqual(errors, []);
    await close(page);
  });
});

describe("D38 na tela", () => {
  test("quem perdeu o negócio não edita a concluída; supervisor edita; tela velha avisa em português", async () => {
    const d = await deal(v1, "d38");
    const day = addDays(TODAY, 6);
    const id = await task(v1, { ...onDeal(d), title: `trancada ${RUN}`, due_at: at(day, "09:00"), completed_at: new Date().toISOString() });

    const stale = await open(v1, 1440);
    await go(stale.page, `?visao=dia&dia=${day}`);
    await cards(stale.page, `trancada ${RUN}`).getByText(`trancada ${RUN}`).click();
    const dlg = stale.page.getByRole("dialog");
    await dlg.getByRole("button", { name: "Editar" }).click();
    await dlg.getByLabel("Título").fill(`reescrita ${RUN}`);
    await give(d, v2.id);
    await dlg.getByRole("button", { name: "Salvar", exact: true }).click();
    await stale.page.getByText(/Este negócio passou para outra pessoa.*alterar a tarefa concluída/).waitFor();
    if (SHOTS) await stale.page.screenshot({ path: `${SHOTS}/d38-tela-velha.png` });
    assert.equal((await read(id)).title, `trancada ${RUN}`);
    await close(stale.page);

    for (const width of [360, 1440]) {
      const { page, errors } = await open(v1, width, { touch: width === 360 });
      await go(page, `?visao=dia&dia=${day}`);
      await cards(page, `trancada ${RUN}`).getByText(`trancada ${RUN}`).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByText("Oportunidade não disponível para você").waitFor();
      for (const name of ["Editar", "Reabrir", "Mudar data"]) assert.equal(await sheet.getByRole("button", { name }).count(), 0, name);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/d38-sem-editar-${width}.png` });
      assert.deepEqual(errors, []);
      await close(page);
    }

    const { page, errors } = await open(supervisor, 1440);
    await go(page, `?visao=dia&dia=${day}`);
    await cards(page, `trancada ${RUN}`).getByText(`trancada ${RUN}`).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Reabrir" }).waitFor();
    await sheet.getByRole("button", { name: "Editar" }).click();
    await sheet.getByLabel("Título").fill(`ajustada ${RUN}`);
    await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
    await page.getByText(`ajustada ${RUN}`).first().waitFor();
    await page.waitForTimeout(1500);
    assert.equal((await read(id)).title, `ajustada ${RUN}`);
    assert.deepEqual(errors, []);
    await close(page);
  });
});

describe("B1: falha de rede nas outras telas", () => {
  test("registra o texto que aparece em Funil, Clientes, ficha e Membros", async () => {
    const { page } = await open(admin, 1440);
    const english: string[] = [];
    for (const [path, pattern] of [["/funil", "**/rest/v1/**opportunities*"], ["/clientes", "**/rest/v1/**"],
      [`/clientes/${deal1.client_id}`, "**/rest/v1/**"], ["/membros", "**/rest/v1/**"]] as const) {
      await page.goto(`${BASE}/`);
      await page.waitForTimeout(2000);
      await page.route(pattern, (route) => route.abort());
      await page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);
      await page.getByText(/Não foi possível carregar|Algo deu errado|Sem conexão/).first().waitFor({ timeout: 40_000 }).catch(() => {});
      const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
      const from = Math.max(0, text.indexOf("Não foi possível"));
      console.log("falha de rede", path, "->", JSON.stringify(text.slice(from, from + 120)));
      if (ENGLISH.test(text)) english.push(path.split("/")[1]);
      await page.unroute(pattern);
    }
    console.log("telas com texto em inglês:", english.join(", ") || "nenhuma");
    assert.deepEqual(english, [], "R1: nenhuma tela mostra o texto técnico em inglês");
    await close(page);
  });
});
