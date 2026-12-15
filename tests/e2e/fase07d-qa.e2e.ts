/**
 * QA Fase 07d: R1 (o mesmo número para o vendedor e para o supervisor), segurança das
 * funções crm.countable_*, e casos de borda de G3 e G4, no Supabase de DESENVOLVIMENTO.
 *
 * Contas "e2e-f051-qa-f07dq-*" são desativadas no fim; atividades são apagadas, negócios e
 * clientes "[E2E]" desta execução são arquivados e as regras do funil voltam ao que eram.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase07d-qa.e2e.ts
 * (SHOTS=<pasta> salva capturas.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import {
  account, adminA, COMPANY_A as A, COMPANY_B as B, crm, deactivate, excluir, mk, provisionTemp, signIn, URL_,
  type Account, type Row, type Session,
} from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";
import { fortalezaDay } from "../../src/modules/calendar/domain/calendar.ts";
import { fetchCalendarActivities, fetchOverdueActivities } from "../../src/modules/calendar/services/calendar-service.ts";
import { reportPeriod } from "../../src/modules/reports/domain/report.ts";
import { fetchExportActivities } from "../../src/modules/reports/services/export-service.ts";
import { fetchReport } from "../../src/modules/reports/services/report-service.ts";
import type { ReportQuery } from "../../src/modules/reports/types.ts";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.SHOTS ?? "";
const RUN = `qa07dq-${Date.now().toString(36)}`;
const today = fortalezaDay(new Date().toISOString());
const month = reportPeriod("month", today);
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const OLD = ago(72); // atrasada de dias anteriores: entra no bloco "Atrasadas" do Calendário
const SETTINGS = `${URL_}/rest/v1/company_settings*`;

type Db = NonNullable<Parameters<typeof fetchReport>[1]>;
const db = (s: { c: Session["c"] }) => crm(s) as unknown as Db;

let browser: Browser;
let admin: Session;
let supervisor: Account, v1: Account, v2: Account, manager: Account;
let sources: Row[] = [];
let stages: Row[] = [];
let original: Row | null = null;
const acts: string[] = [];
const extraUsers: string[] = [];

async function deal(owner: Account, title: string, client: Row = {}, opp: Row = {}) {
  const made = await crm(owner).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] Cli ${title} ${RUN}`, client_type: "pf", phone: "85988887777", ...client },
    p_opportunity: { title: `[E2E] ${title} ${RUN}`, estimated_value: "100", owner_id: owner.id, ...opp },
  });
  assert.equal(made.error, null, made.error?.message);
  const o = made.data as Row;
  return { id: o.id as string, client_id: o.client_id as string };
}

async function task(ownerId: string, target: { id?: string; client_id: string }, title: string, due = OLD, done: string | null = null) {
  const r = await crm(supervisor).from("activities").insert({
    company_id: A, activity_type: "call", owner_id: ownerId, opportunity_id: target.id ?? null, client_id: target.client_id,
    title: `[E2E] ${title} ${RUN}`, due_at: due, completed_at: done,
  }).select("id").single();
  assert.equal(r.error, null, r.error?.message);
  acts.push((r.data as Row).id as string);
  return (r.data as Row).id as string;
}

const archive = async (table: "opportunities" | "clients", id: string) => {
  const r = await crm(admin).from(table).update({ archived_at: new Date().toISOString() }).eq("id", id);
  assert.equal(r.error, null, r.error?.message);
};

const q = (f: Partial<ReportQuery> = {}): ReportQuery => ({ companyId: A, ...month, ...f }) as ReportQuery;

/** Os números de `ownerId` em cada lugar, pedidos por `viewer`. */
async function numbers(viewer: Session, ownerId: string, f: Partial<ReportQuery> = {}) {
  const report = await fetchReport(q({ ownerId, ...f }), db(viewer));
  const csv = (await fetchExportActivities(q({ ownerId, ...f }), db(viewer))).filter((a) => a.title.includes(RUN));
  const base = {
    cartaoAtrasadas: report.now.overdue_count,
    tabelaAtrasadas: report.sellers.find((s) => s.user_id === ownerId)?.overdue_count ?? 0,
    concluidas: report.in_period.done_count,
    csvAtrasadas: csv.filter((a) => !a.completed_at && Date.parse(a.due_at) < Date.now()).length,
    csvConcluidas: csv.filter((a) => a.completed_at).length,
  };
  if (f.sourceId || f.stageId) return base; // o Calendário não tem filtro de origem/etapa
  const overdue = await fetchOverdueActivities({ companyId: A, before: today, ownerId }, db(viewer));
  const period = await fetchCalendarActivities({ companyId: A, ...month, ownerId }, db(viewer));
  return {
    ...base,
    calendarioAtrasadas: overdue.filter((a) => a.title.includes(RUN)).length,
    calendarioConcluidas: period.filter((a) => a.title.includes(RUN) && a.completed_at).length,
  };
}
const expectAll = (got: Record<string, number>, late: number, done: number, who: string) => {
  for (const [key, value] of Object.entries(got)) assert.equal(value, /atrasadas/i.test(key) ? late : done, `${who}: ${key}`);
};

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  admin = await adminA();
  supervisor = await account(admin, "f07dq-sup", "[E2E] QA Supervisor 07DQ", "supervisor");
  manager = await account(admin, "f07dq-ger", "[E2E] QA Gerente 07DQ", "manager");
  v1 = await account(admin, "f07dq-v1", "[E2E] QA Vendedor A 07DQ", "seller");
  v2 = await account(admin, "f07dq-v2", "[E2E] QA Vendedor B 07DQ", "seller");
  sources = (await crm(admin).from("lead_sources").select("id, name").eq("company_id", A)).data as Row[];
  // Fase 08a: cada funil tem as próprias etapas; este teste trabalha no Vendas.
  stages = (await crm(admin).from("pipeline_stages").select("id, name, stage_type, pipelines!inner(is_sales)")
    .eq("company_id", A).eq("pipelines.is_sales", true)).data as Row[];
  original = ((await crm(admin).from("company_settings").select("*").eq("company_id", A)).data as Row[])[0] ?? null;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (admin) {
    for (const id of acts) await crm(admin).from("activities").delete().eq("id", id);
    const now = new Date().toISOString();
    for (const [table, col] of [["opportunities", "title"], ["clients", "name"]] as const) {
      await crm(admin).from(table).update({ archived_at: now }).eq("company_id", A).like(col, `%${RUN}%`).is("archived_at", null);
    }
    if (original) await crm(admin).from("company_settings").upsert(original, { onConflict: "company_id" });
    else await crm(admin).from("company_settings").delete().eq("company_id", A);
    const ids = [supervisor, manager, v1, v2].filter(Boolean).map((a) => a.id).concat(extraUsers);
    await excluir(admin, ids);
  }
});

async function withPage(who: Account, path: string, width: number, run: (page: Page) => Promise<void>) {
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
    await page.getByLabel("E-mail").fill(who.email);
    await page.getByLabel("Senha", { exact: true }).fill(who.password);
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
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const width = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

describe("R1: arquivado não conta para ninguém", () => {
  test("vendedor A e supervisor: relatório, Calendário e CSV com o mesmo número", async (t) => {
    const own = await deal(v1, "Proprio A");
    await task(v1.id, own, "base atrasada");
    await task(v1.id, own, "base concluida", OLD, ago(1));

    const colega = await deal(v2, "Arquivado B");
    const clienteFora = await deal(v2, "Negocio de cliente arquivado");
    const soCliente = await deal(v2, "So cliente arquivado");
    const meu = await deal(v1, "Meu arquivado");
    await task(v1.id, colega, "negocio do B atrasada");
    await task(v1.id, colega, "negocio do B concluida", OLD, ago(1));
    await task(v1.id, clienteFora, "cliente arquivado atrasada");
    await task(v1.id, clienteFora, "cliente arquivado concluida", OLD, ago(1));
    await task(v1.id, { client_id: soCliente.client_id }, "so cliente atrasada");
    await task(v1.id, meu, "meu arquivado atrasada");

    // Antes de arquivar tudo conta: prova que os dados do teste são válidos.
    for (const who of [v1, supervisor]) expectAll(await numbers(who, v1.id), 5, 3, `antes/${who.role}`);

    await archive("opportunities", colega.id);
    await archive("clients", clienteFora.client_id);
    await archive("clients", soCliente.client_id);
    await archive("opportunities", meu.id);
    const seller = await numbers(v1, v1.id);
    const boss = await numbers(supervisor, v1.id);
    t.diagnostic(`vendedor ${JSON.stringify(seller)}`);
    t.diagnostic(`supervisor ${JSON.stringify(boss)}`);
    expectAll(seller, 1, 1, "vendedor");
    expectAll(boss, 1, 1, "supervisor");
  });

  test("telas: cartão dos Relatórios e lista do Calendário batem para o vendedor e para o supervisor", async () => {
    const all = await fetchOverdueActivities({ companyId: A, before: today, ownerId: v1.id }, db(supervisor));
    await withPage(v1, "/calendario?visao=agenda", 1366, async (page) => {
      await page.getByRole("heading", { name: `Atrasadas (${all.length})`, exact: true }).waitFor();
      assert.equal(await page.getByText("negocio do B").count(), 0);
      assert.equal(await page.getByText("cliente arquivado atrasada").count(), 0);
    });
    await withPage(supervisor, "/calendario?visao=agenda", 1366, async (page) => {
      await page.getByRole("combobox", { name: "Filtrar por vendedor" }).selectOption(v1.id);
      await page.getByRole("heading", { name: `Atrasadas (${all.length})`, exact: true }).waitFor();
      assert.equal(await page.getByText("negocio do B").count(), 0);
    });
    await withPage(supervisor, "/relatorios", 1366, async (page) => {
      const row = page.getByRole("table", { name: "Desempenho por vendedor" }).getByRole("row").filter({ hasText: v1.name });
      await row.waitFor();
      assert.equal((await row.getByRole("cell").last().innerText()).trim(), String(all.length));
    });
    await withPage(v1, "/relatorios", 360, async (page) => {
      const card = page.getByText("Atividades atrasadas", { exact: true }).locator("xpath=ancestor::*[2]");
      await card.waitFor();
      assert.match(await card.innerText(), new RegExp(`\\b${all.length}\\b`));
    });
  });
});

describe("segurança das funções novas", () => {
  const FNS = ["countable_activities", "countable_activity_ids"] as const;
  const call = (s: { c: Session["c"] }, fn: (typeof FNS)[number], company = A) =>
    crm(s).rpc(fn, fn === "countable_activities" ? { p_company_id: company } : { p_company_id: company, p_source_id: null, p_stage_id: null });
  const empty = async (s: { c: Session["c"] }, label: string, company = A) => {
    for (const fn of FNS) {
      const r = await call(s, fn, company);
      assert.equal(((r.data ?? []) as unknown[]).length, 0, `${label}: ${fn} devolveu linhas`);
    }
  };

  test("sem login é recusado, por POST e por GET", async () => {
    const anon = { c: mk() };
    for (const fn of FNS) {
      const post = await call(anon, fn);
      assert.equal(post.error?.code, "42501", `${fn}: ${post.error?.code}`);
      const get = await crm(anon).rpc(fn, { p_company_id: A, p_source_id: null as never, p_stage_id: null as never }, { get: true });
      assert.ok(get.error, fn);
      assert.equal(get.data, null);
    }
  });

  test("outra empresa, nos dois sentidos, não recebe nada", async () => {
    const other = await signIn(env.CRM_TEST_ADMIN_B_EMAIL!, env.CRM_TEST_ADMIN_B_PASSWORD!);
    await empty(other, "admin da empresa B pedindo a A");
    await empty(v1, "vendedor da A pedindo a B", B);
    await empty(supervisor, "supervisor da A pedindo a B", B);
  });

  test("supervisor com senha provisória e supervisor desativado não recebem nada", async () => {
    const email = "e2e-f051-qa-f07dq-novo@example.com";
    const made = await provisionTemp(admin, email, "[E2E] QA Novo 07DQ", "supervisor");
    extraUsers.push(made.userId);
    await empty(await signIn(email, made.temp), "senha provisória");

    const old = await account(admin, "f07dq-off", "[E2E] QA Ex-supervisor 07DQ", "supervisor");
    extraUsers.push(old.id);
    assert.ok(((await call(old, "countable_activities")).data as unknown[]).length > 0, "antes de desativar enxergava");
    await deactivate(admin, [old.id]);
    await empty(old, "desativado com a sessão ainda aberta");
  });

  test("vendedor só recebe atividade própria; não descobre origem, etapa nem dados do colega", async (t) => {
    const source = sources[0].id as string;
    const open = stages.filter((s) => s.stage_type === "open");
    const colega = await deal(v2, "Segredo B", { phone: "85911112222", document: "" }, { lead_source_id: source });
    const onDeal = await task(v1.id, colega, "no negocio do B");

    const mine = (await crm(v1).rpc("countable_activity_ids", { p_company_id: A, p_source_id: null, p_stage_id: null })).data as string[];
    const owned = (await crm(admin).from("activities").select("id, owner_id").in("id", mine.slice(0, 200))).data as Row[];
    assert.ok(owned.every((a) => a.owner_id === v1.id), "recebeu id de outra pessoa");
    assert.ok(mine.includes(onDeal), "sem filtro, a própria atividade aparece");

    // Tentar adivinhar: todas as origens e etapas, sozinhas e combinadas.
    const probes: [string | null, string | null][] = [
      ...sources.map((s): [string, null] => [s.id as string, null]),
      ...stages.map((s): [null, string] => [null, s.id as string]),
      ...sources.flatMap((s) => open.map((e): [string, string] => [s.id as string, e.id as string])),
    ];
    for (const [s, e] of probes) {
      const r = await crm(v1).rpc("countable_activity_ids", { p_company_id: A, p_source_id: s, p_stage_id: e });
      assert.equal(r.error, null, r.error?.message);
      assert.ok(!(r.data as string[]).includes(onDeal), "o filtro revelou o negócio do colega");
    }
    t.diagnostic(`${probes.length} combinações de filtro testadas`);

    // Pedindo o negócio e o cliente junto: o RLS de quem pede vale também no que vem embutido.
    const embed = await crm(v1).rpc("countable_activities", { p_company_id: A }, { get: true })
      .select("id, opportunity:opportunities!activities_opportunity_fk(*), client:clients!activities_client_fk(*)").eq("id", onDeal);
    assert.equal(embed.error, null, embed.error?.message);
    const row = (embed.data as unknown as Row[])[0];
    assert.deepEqual([row.opportunity, row.client], [null, null]);

    // Filtro na mão pela coluna do negócio alheio (para pendurar atividade): recusado pelo gatilho.
    const hang = await crm(v1).from("activities").insert({
      company_id: A, activity_type: "call", owner_id: v1.id, opportunity_id: colega.id, client_id: colega.client_id,
      title: `[E2E] pendurada ${RUN}`, due_at: OLD,
    });
    assert.equal(hang.error?.code, "42501", "vendedor pendurou atividade em negócio de colega");
  });

  test("valor inválido no filtro é recusado sem texto do banco vazando dados", async () => {
    const bad = await crm(v1).rpc("countable_activity_ids", { p_company_id: A, p_source_id: "' or 1=1 --", p_stage_id: null });
    assert.equal(bad.error?.code, "22P02");
    const none = await crm(v1).rpc("countable_activity_ids", { p_company_id: null as never, p_source_id: null, p_stage_id: null });
    assert.deepEqual(none.data, []);
  });

  test("efeito documentado: tarefa concluída de negócio repassado some dos totais com filtro (medição)", async (t) => {
    const source = sources[1].id as string;
    const passed = await deal(v1, "Repassado", {}, { lead_source_id: source });
    const team = async () => (await fetchReport(q({ sourceId: source }), db(supervisor))).in_period.done_count;
    const start = await team();
    await task(v1.id, passed, "concluida antes do repasse", OLD, ago(1));
    assert.equal(await team(), start + 1);
    const moved = await crm(admin).from("opportunities").update({ owner_id: v2.id }).eq("id", passed.id);
    assert.equal(moved.error, null, moved.error?.message);
    t.diagnostic(`concluídas da equipe com o filtro de origem: ${start + 1} antes do repasse, ${await team()} depois`);
    assert.equal(await team(), start);
    const semFiltro = await numbers(supervisor, v1.id);
    assert.ok(semFiltro.concluidas >= 1, "sem filtro continua contando");
  });
});

describe("G3: ficha em casos de borda", () => {
  const cases = async () => {
    const long = await deal(v1, "Borda", { name: `[E2E]${"Supercalifragilistico".repeat(5)}${RUN}`, email: `a.${"muitolongo".repeat(8)}@exemplo.com.br`, whatsapp: "85988887777" });
    const gone = await deal(v1, "Fora", { email: "x@exemplo.com.br" });
    await archive("clients", gone.client_id);
    return { "nome-enorme": long.client_id, arquivado: gone.client_id };
  };

  test("nome sem espaços, e-mail enorme e cliente arquivado em 320 px; só as abas rolam", async (t) => {
    for (const [name, id] of Object.entries(await cases())) {
      await withPage(supervisor, `/clientes/${id}`, 320, async (page) => {
        const tabs = page.getByRole("tablist");
        await tabs.waitFor();
        await shot(page, `320-ficha-${name}`);
        assert.ok(await width(page) <= 320, `${name}: página com ${await width(page)}px`);
        const info = await tabs.evaluate((el) => ({
          scroll: el.scrollWidth, client: el.clientWidth, overflow: getComputedStyle(el).overflowX,
        }));
        t.diagnostic(`${name}: abas ${info.scroll}px dentro de ${info.client}px, overflow-x ${info.overflow}`);
        assert.equal(info.overflow, "auto");
        // A última aba é alcançável arrastando só a fileira.
        const last = page.getByRole("tab", { name: "Histórico" });
        await last.click();
        const box = (await last.boundingBox())!;
        assert.ok(box.x >= 0 && box.x + box.width <= 320, "Histórico fora da tela depois de rolar");
        assert.equal(await page.evaluate(() => window.scrollX), 0);
        assert.ok(await width(page) <= 320);
      });
    }
  });
});

describe("G4: casos que o teste do Frontend não cobre", () => {
  const custom = async () => {
    const r = await crm(admin).from("company_settings")
      .upsert({ company_id: A, stalled_days: 5, proposal_stage_keys: ["proposal_sent"] }, { onConflict: "company_id" });
    assert.equal(r.error, null, r.error?.message);
  };
  const days = (page: Page, value: string) => page.waitForFunction(
    (v) => (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value === v, value, { timeout: 40_000 });
  const saved = async () => ((await crm(admin).from("company_settings").select("stalled_days").eq("company_id", A)).data as Row[])[0]?.stalled_days ?? null;
  const save = (page: Page) => page.getByRole("button", { name: "Salvar regras" });

  test("já sem internet antes do clique: avisa, bloqueia Salvar e, ao voltar, mostra o salvo", async () => {
    await custom();
    await withPage(manager, "/funil/configuracoes", 360, async (page) => {
      await days(page, "5");
      await page.context().setOffline(true);
      await page.getByRole("button", { name: "Voltar ao padrão" }).click();
      await page.getByRole("alert").filter({ hasText: "não deu para confirmar se foi salvo" }).waitFor({ timeout: 40_000 });
      assert.equal(await save(page).isDisabled(), true);
      assert.equal(await page.locator("#cfg-days").inputValue(), "7");
      await page.context().setOffline(false);
      await page.getByRole("button", { name: "Tentar de novo" }).click({ timeout: 5000 }).catch(() => {});
      await days(page, "5");
      assert.equal(await saved(), 5);
      assert.equal(await page.getByRole("alert").filter({ hasText: "não deu para confirmar" }).count(), 0);
    });
  });

  /** "Voltar ao padrão" com o banco respondendo erro 500; devolve o aviso mostrado. */
  const refused = async (check: (page: Page, message: string) => Promise<void>) => {
    await custom();
    await withPage(manager, "/funil/configuracoes", 360, async (page) => {
      await days(page, "5");
      await page.route(SETTINGS, (route) => route.request().method() === "DELETE"
        ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "XX000", message: "internal error: relation secreta" }) })
        : route.continue());
      await page.getByRole("button", { name: "Voltar ao padrão" }).click();
      const alert = page.getByRole("alert").first();
      await alert.waitFor();
      await check(page, await alert.innerText());
    });
  };

  test("o servidor recusa (500): mantém o salvo, sem avisar sucesso", () => refused(async (page) => {
    assert.equal(await page.locator("#cfg-days").inputValue(), "5");
    assert.equal(await page.getByText("Regras voltaram ao padrão", { exact: true }).count(), 0);
    assert.equal(await saved(), 5);
  }));

  test("o servidor recusa (500): sem texto técnico do banco na tela", { todo: "Baixo, anterior à 07d: ver docs/relatorios/FASE-07.md" },
    () => refused(async (_page, message) => assert.ok(!/relation|internal error/i.test(message), message)));

  test("sair da tela e voltar ainda sem internet: o que aparece (medição)", async (t) => {
    await custom();
    await withPage(manager, "/funil/configuracoes", 360, async (page) => {
      await days(page, "5");
      await page.route(SETTINGS, async (route) => {
        const method = route.request().method();
        if (method === "GET") return route.abort();
        if (method !== "DELETE") return route.continue();
        await route.fetch();
        await route.abort();
      });
      await page.getByRole("button", { name: "Voltar ao padrão" }).click();
      await page.getByRole("alert").filter({ hasText: OFFLINE_MESSAGE }).first().waitFor({ timeout: 40_000 });
      await page.locator("[data-stale-notice]").first().waitFor({ timeout: 40_000 });
      await page.getByRole("link", { name: "Voltar ao funil" }).click();
      // As regras agora ficam em Configurações, no menu do funil (o Resumo começa fechado).
      await page.getByRole("button", { name: /^Funil:/ }).click();
      await page.getByRole("menuitem", { name: "Regras do funil" }).click();
      await page.locator("#cfg-days").waitFor();
      await page.waitForTimeout(6000);
      t.diagnostic(`ao voltar: campo=${await page.locator("#cfg-days").inputValue()} salvarBloqueado=${await save(page).isDisabled()} avisoSemInternet=${await page.locator("[data-stale-notice]").count()} banco=${await saved()}`);
      await shot(page, "360-regras-voltou-sem-internet");
    });
  });

});

describe("R2: desativado com o sistema já aberto (medição)", () => {
  test("supervisor navega entre telas depois que o vendedor é desativado", async (t) => {
    const temp = await account(admin, "f07dq-sai", "[E2E] QA Saindo 07DQ", "seller");
    extraUsers.push(temp.id);
    const own = await deal(temp, "Saindo");
    await task(temp.id, own, "do que sai");
    await withPage(supervisor, "/relatorios", 1366, async (page) => {
      const table = page.getByRole("table", { name: "Desempenho por vendedor" });
      await table.getByRole("cell", { name: temp.name, exact: true }).waitFor();
      await deactivate(admin, [temp.id]);
      await page.getByRole("link", { name: "Calendário" }).first().click();
      await page.waitForTimeout(1500);
      await page.getByRole("link", { name: "Relatórios" }).first().click();
      await table.waitFor();
      await page.waitForTimeout(4000);
      const na = await table.getByRole("cell", { name: `${temp.name} (inativo)`, exact: true }).count();
      const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /^Desempenho por vendedor/ }).click()]);
      const marked = readFileSync((await file.path())!, "utf8").includes(`${temp.name} (inativo);`);
      t.diagnostic(`sem recarregar a página, marca "(inativo)": na tabela ${na > 0}, na planilha ${marked}`);
      await page.reload();
      await table.getByRole("cell", { name: `${temp.name} (inativo)`, exact: true }).waitFor();
    });
  });
});
