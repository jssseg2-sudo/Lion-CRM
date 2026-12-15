/**
 * QA Fase 06f: a internet cai com um formulário aberto, em celular de 360 px, Supabase de DESENVOLVIMENTO.
 * Diferente do teste do Frontend, aqui a queda dura de verdade (75 s ou mais, sem nenhum empurrão),
 * e depois o caso segue: sinal oscilando, tentativa de salvar sem internet, volta da internet e
 * conferência no banco (nada gravado sozinho; salvar de novo grava uma vez só).
 *
 * Três jeitos de ficar sem internet:
 *   "sinal ruim": o aparelho acha que está conectado, e o pedido falha;
 *   "modo avião": o aparelho sabe que está desconectado;
 *   "pendurado":  o pedido sai e nunca responde.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06f-qa.e2e.ts
 * (SHOTS=<pasta> salva capturas. MODES="modo avião" roda um jeito só.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Locator, type Page, type Route } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, URL_, type Account, type Row, type Session } from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RUN = `qa06fq-${Date.now().toString(36)}`;
type Mode = "sinal ruim" | "modo avião" | "pendurado";
const MODES = (process.env.MODES?.split(",") ?? ["sinal ruim", "modo avião", "pendurado"]) as Mode[];
const LONG_MS = 75_000;

let browser: Browser;
let admin: Session;
let manager: Account, target: Account;
const deals = {} as Record<Mode, { id: string; client_id: string }>;
const measures: string[] = [];

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  admin = await adminA();
  manager = await account(admin, "f06fq-ger", "[E2E] QA Gerente 06F-Q", "manager");
  target = await account(admin, "f06fq-alvo", "[E2E] QA Alvo 06F-Q", "seller");
  let n = 0;
  for (const mode of MODES) {
    const made = await crm(manager).rpc("create_opportunity", {
      p_company_id: A, p_client_id: null,
      p_client: { name: `[E2E] Padaria ${RUN} ${mode}`, client_type: "pj", phone: `8597777${String(1000 + n++)}` },
      p_opportunity: { title: `[E2E] Usina ${RUN} ${mode}` },
    });
    assert.equal(made.error, null, made.error?.message);
    const o = made.data as Row;
    deals[mode] = { id: o.id as string, client_id: o.client_id as string };
    for (const [kind, done] of [["visitar", false], ["editar", false], ["concluir", false], ["reabrir", true]] as const) {
      const r = await crm(manager).from("activities").insert({
        company_id: A, activity_type: "call", opportunity_id: deals[mode].id, client_id: deals[mode].client_id,
        owner_id: manager.id, title: `[E2E] ${kind} ${mode} ${RUN}`, due_at: new Date().toISOString(),
        completed_at: done ? new Date().toISOString() : null,
      });
      assert.equal(r.error, null, r.error?.message);
    }
  }
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  console.log(measures.sort().join("\n"));
  const now = new Date().toISOString();
  await crm(admin).from("activities").delete().eq("company_id", A).like("title", `%${RUN}%`);
  for (const [table, col] of [["opportunities", "title"], ["clients", "name"]] as const) {
    await crm(admin).from(table).update({ archived_at: now }).eq("company_id", A).like(col, `%${RUN}%`);
  }
  const ids = [manager?.id, target?.id].filter(Boolean) as string[];
  if (ids.length) await deactivate(admin, ids);
});

async function open(path: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 }, locale: "pt-BR", timezoneId: "America/Fortaleza",
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(120_000);
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(manager.email);
  await page.getByLabel("Senha", { exact: true }).fill(manager.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState("networkidle").catch(() => {});
  return page;
}

const hung = new WeakMap<Page, Route[]>();
async function cut(page: Page, mode: Mode) {
  if (mode === "modo avião") await page.context().setOffline(true);
  else if (mode === "sinal ruim") await page.route(`${URL_}/**`, (route) => route.abort());
  else {
    hung.set(page, []);
    await page.route(`${URL_}/**`, (route) => { hung.get(page)!.push(route); });
  }
}
async function restore(page: Page, mode: Mode) {
  if (mode === "modo avião") return page.context().setOffline(false);
  await page.unroute(`${URL_}/**`);
  for (const r of hung.get(page) ?? []) await r.abort().catch(() => {});
}
/** Sinal oscilando e o usuário trocando de aplicativo. */
const flap = (page: Page) =>
  page.evaluate(() => {
    dispatchEvent(new Event("offline"));
    dispatchEvent(new Event("online"));
    dispatchEvent(new Event("visibilitychange"));
  });

type Field = [css: string, value: string];
type Case = {
  name: string;
  path: (mode: Mode) => string;
  /** Abre o formulário e devolve onde ele está. */
  openForm: (page: Page, mode: Mode) => Promise<Locator>;
  fields: (mode: Mode) => Field[];
  /** Botão de salvar, dentro do escopo. */
  submit: (scope: Locator) => Locator;
  /** Quantas linhas no banco correspondem ao que este formulário grava. */
  count?: (mode: Mode) => Promise<number>;
};

const tag = (mode: Mode, what: string) => `${what} ${RUN} ${mode}`;
async function rows(table: string, column: string, value: string) {
  const r = await crm(admin).from(table).select("id").eq("company_id", A).like(column, `%${value}%`);
  assert.equal(r.error, null, r.error?.message);
  return r.data!.length;
}
const sheet = async (page: Page, tab?: string) => {
  const d = page.getByRole("dialog");
  if (tab) await d.getByRole("tab", { name: tab }).click();
  return d;
};
const dialog = async (page: Page, button: string) => {
  await page.getByRole("button", { name: button, exact: true }).first().click();
  return page.getByRole("dialog");
};
const typed = (d: Locator) => d.locator('button[type="submit"]');

const CASES: Case[] = [
  {
    name: "Funil, Nova oportunidade",
    path: () => "/funil",
    openForm: (p) => dialog(p, "Nova oportunidade"),
    fields: (m) => [["#no-client", tag(m, "[E2E] Lead")], ["#no-phone", "85912345678"], ["#no-city", "Fortaleza"], ["#no-title", tag(m, "[E2E] Titulo")], ["#no-value", "12.500,00"]],
    submit: typed,
    count: (m) => rows("opportunities", "title", tag(m, "[E2E] Titulo")),
  },
  {
    name: "Painel, nova atividade",
    path: (m) => `/funil?oportunidade=${deals[m].id}`,
    openForm: (p) => sheet(p, "Atividades"),
    fields: (m) => [["#act-title", tag(m, "[E2E] painel")], ["#act-desc", "Levar a fatura"], ["#act-due", "2027-02-10T09:30"]],
    submit: typed,
    count: (m) => rows("activities", "title", tag(m, "[E2E] painel")),
  },
  {
    name: "Painel, editar informações",
    path: (m) => `/funil?oportunidade=${deals[m].id}`,
    openForm: async (p) => { const d = await sheet(p); await d.getByRole("button", { name: "Editar informações" }).click(); return d; },
    fields: (m) => [["#ed-project", tag(m, "projeto")], ["#ed-value", "45000,00"]],
    submit: typed,
    count: (m) => rows("opportunities", "project_type", tag(m, "projeto")),
  },
  {
    name: "Painel, observação",
    path: (m) => `/funil?oportunidade=${deals[m].id}`,
    openForm: async (p) => { const d = await sheet(p, "Atividades"); await d.getByRole("radio", { name: "Nota" }).click(); return d; },
    fields: (m) => [["#note-body", tag(m, "obs-funil")]],
    submit: typed,
    count: (m) => rows("notes", "body", tag(m, "obs-funil")),
  },
  {
    name: "Funil, registrar venda perdida",
    path: (m) => `/funil?oportunidade=${deals[m].id}`,
    openForm: async (p) => {
      await p.getByRole("dialog").getByRole("button", { name: "Mover etapa" }).click();
      const d = p.getByRole("dialog").filter({ has: p.locator("#move-stage") }).last();
      await d.locator("#move-stage").selectOption({ label: "Venda perdida" });
      // O motivo vem da lista da empresa; "Outro" abre o texto livre.
      await d.getByLabel("Motivo da perda (obrigatório)").selectOption({ label: "Outro" });
      return d;
    },
    fields: (m) => [["#move-lost", tag(m, "motivo: preço")], ["#move-note", "Voltar em março"]],
    submit: typed,
  },
  {
    name: "Calendário, Nova atividade",
    path: () => "/calendario?visao=agenda",
    openForm: async (p, m) => {
      const d = await dialog(p, "Nova atividade");
      await d.locator("#cal-target").fill(`Usina ${RUN} ${m}`);
      await d.getByRole("list", { name: "Resultados" }).getByRole("button").first().click();
      return d;
    },
    fields: (m) => [["#cal-title", tag(m, "[E2E] agenda")], ["#cal-description", "Confirmar telhado"]],
    submit: typed,
    count: (m) => rows("activities", "title", tag(m, "[E2E] agenda")),
  },
  {
    name: "Calendário, editar atividade",
    path: () => "/calendario?visao=agenda",
    openForm: async (p, m) => {
      await p.getByText(`[E2E] editar ${m} ${RUN}`).first().click();
      const d = p.getByRole("dialog");
      await d.getByRole("button", { name: "Editar" }).click();
      return d;
    },
    fields: (m) => [["#cal-edit-description", tag(m, "descricao")]],
    submit: (d) => d.getByRole("button", { name: /^Salvar$|^Salvando/ }),
    count: (m) => rows("activities", "description", tag(m, "descricao")),
  },
  {
    name: "Clientes, Novo cliente",
    path: () => "/clientes",
    openForm: (p) => dialog(p, "Novo cliente"),
    fields: (m) => [["#cf-name", tag(m, "[E2E] Novo")]],
    submit: typed,
    count: (m) => rows("clients", "name", tag(m, "[E2E] Novo")),
  },
  {
    name: "Ficha, observação",
    path: (m) => `/clientes/${deals[m].client_id}`,
    openForm: async (p) => { await p.getByRole("tab", { name: /Observações/ }).click(); return p.locator("form:has(#client-note)"); },
    fields: (m) => [["#client-note", tag(m, "obs-ficha")]],
    submit: typed,
    count: (m) => rows("notes", "body", tag(m, "obs-ficha")),
  },
  {
    name: "Ficha, editar cliente",
    path: (m) => `/clientes/${deals[m].client_id}`,
    openForm: (p) => dialog(p, "Editar"),
    fields: (m) => [["#cf-name", tag(m, "[E2E] Renomeada")]],
    submit: typed,
    count: (m) => rows("clients", "name", tag(m, "[E2E] Renomeada")),
  },
  {
    name: "Ficha, Nova oportunidade",
    path: (m) => `/clientes/${deals[m].client_id}`,
    openForm: (p) => dialog(p, "Nova oportunidade"),
    fields: (m) => [["#no-title", tag(m, "[E2E] pela ficha")]],
    submit: typed,
    count: (m) => rows("opportunities", "title", tag(m, "[E2E] pela ficha")),
  },
  {
    name: "Membros, Novo membro",
    path: () => "/membros",
    openForm: (p) => dialog(p, "Novo membro"),
    fields: () => [["#new-name", "Pessoa do Teste QA"], ["#new-email", `nao-criar-${RUN}@example.com`]],
    submit: typed,
  },
  {
    name: "Membros, editar membro",
    path: () => "/membros",
    openForm: async (p) => { await p.getByRole("button", { name: `Editar ${target.name}` }).first().click(); return p.getByRole("dialog"); },
    fields: (m) => [["#edit-title", `Consultor ${m}`]],
    submit: typed,
  },
  {
    name: "Regras do funil",
    path: () => "/funil/configuracoes",
    openForm: async (p) => p.locator("form:has(#cfg-days)"),
    fields: () => [["#cfg-days", "19"]],
    submit: typed,
  },
];

const HANG_CASES = ["Funil, Nova oportunidade", "Painel, nova atividade", "Calendário, Nova atividade", "Ficha, editar cliente"];

async function assertKept(page: Page, scope: Locator, fields: Field[], name: string) {
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  assert.doesNotMatch(text, /Não foi possível carregar|Unexpected Application Error|Esta tela não abriu/, `${name}: a tela de erro entrou`);
  assert.doesNotMatch(text, /TypeError|Failed to fetch|fetch failed|NetworkError|AbortError/i, `${name}: texto técnico em inglês`);
  assert.equal(new URL(page.url()).pathname.startsWith("/entrar"), false, `${name}: foi para o login`);
  for (const [css, value] of fields) {
    assert.equal(await scope.locator(css).inputValue({ timeout: 2000 }), value, `${name}: perdeu o que foi digitado em ${css}`);
  }
}

/** Qualquer aviso de falha que não seja a própria faixa. */
const failure = (page: Page) =>
  page.locator("[data-sonner-toast], [role=alert]").filter({ hasText: OFFLINE_MESSAGE }).first();

async function run(c: Case, mode: Mode) {
  const label = `${mode} | ${c.name}`;
  const page = await open(c.path(mode));
  try {
    const scope = await c.openForm(page, mode);
    const fields = c.fields(mode);
    for (const [css, value] of fields) await scope.locator(css).fill(value);
    const last = scope.locator(fields.at(-1)![0]);
    await last.focus();
    const focusId = await last.getAttribute("id");

    // 1. Queda longa, sem nenhum empurrão.
    await cut(page, mode);
    await page.waitForTimeout(LONG_MS);
    await assertKept(page, scope, fields, `${label} (75 s)`);
    const natural = await page.locator("[data-stale-notice]").count();

    // 2. Sinal oscilando.
    await flap(page);
    await page.waitForTimeout(20_000);
    await assertKept(page, scope, fields, `${label} (oscilando)`);
    const notices = scope.locator("[data-stale-notice]");
    const inScope = await notices.count();
    const anywhere = await page.locator("[data-stale-notice]").count();
    assert.equal(await page.evaluate(() => document.activeElement?.id), focusId, `${label}: o cursor saiu do campo`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(wide <= 0, `${label}: rolagem lateral de ${wide}px`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${label.replace(/[^a-z0-9]+/gi, "-")}.png` });

    if (mode === "pendurado") {
      measures.push(`${label}: faixa aos 75 s=${natural}, após oscilar=${anywhere}`);
      await restore(page, mode);
      await page.waitForTimeout(5000);
      await assertKept(page, scope, fields, `${label} (voltou)`);
      return;
    }

    // 3. Tentar salvar sem internet: aviso, botão liberado, nada gravado.
    const button = c.submit(scope);
    const start = Date.now();
    await button.click();
    await failure(page).waitFor({ timeout: 40_000 });
    const warned = Date.now();
    await button.and(page.locator(":enabled")).waitFor({ timeout: 40_000 });
    const released = Date.now();
    await assertKept(page, scope, fields, `${label} (salvar sem internet)`);
    if (c.count) assert.equal(await c.count(mode), 0, `${label}: gravou sem internet`);

    // 4. A internet volta: nada é enviado sozinho e o que foi digitado continua.
    await restore(page, mode);
    await flap(page);
    await page.waitForTimeout(8000);
    await assertKept(page, scope, fields, `${label} (voltou)`);
    if (c.count) assert.equal(await c.count(mode), 0, `${label}: reenviou sozinho quando a internet voltou`);
    const left = await page.locator("[data-stale-notice]").count();
    measures.push(`${label}: faixa aos 75 s=${natural}, após oscilar=${anywhere} (no formulário=${inScope}), ` +
      `faixa depois de voltar=${left}, aviso ao salvar em ${warned - start} ms, botão livre ${released - warned} ms depois`);

    // 5. Salvar de novo grava uma vez só.
    if (c.count) {
      await button.click();
      await assert.doesNotReject(async () => {
        for (let i = 0; i < 40 && (await c.count!(mode)) === 0; i++) await page.waitForTimeout(500);
      });
      await page.waitForTimeout(3000);
      assert.equal(await c.count(mode), 1, `${label}: deveria ter gravado uma vez`);
    }
  } finally {
    await page.context().close();
  }
}

/** Botões que mudam uma atividade sem formulário: aviso, volta ao estado anterior e libera. */
async function toggle(mode: Mode, kind: "concluir" | "reabrir") {
  const label = `${mode} | Calendário, ${kind}`;
  const title = `[E2E] ${kind} ${mode} ${RUN}`;
  const page = await open("/calendario?visao=agenda");
  try {
    await page.getByText(title).first().click();
    const d = page.getByRole("dialog");
    const button = d.getByRole("button", { name: kind === "concluir" ? "Concluir" : "Reabrir" });
    await button.waitFor();
    await cut(page, mode);
    const start = Date.now();
    await button.click();
    await failure(page).waitFor({ timeout: 40_000 });
    const warned = Date.now();
    await button.and(page.locator(":enabled")).waitFor({ timeout: 40_000 });
    measures.push(`${label}: aviso em ${warned - start} ms, botão livre ${Date.now() - warned} ms depois`);
    await restore(page, mode);
    await flap(page);
    await page.waitForTimeout(8000);
    const r = await crm(admin).from("activities").select("completed_at").eq("company_id", A).eq("title", title).single();
    assert.equal(r.data!.completed_at === null, kind === "concluir", `${label}: mudou no banco sem internet`);
    await button.click();
    await page.waitForTimeout(4000);
    const after_ = await crm(admin).from("activities").select("completed_at").eq("company_id", A).eq("title", title).single();
    assert.equal(after_.data!.completed_at !== null, kind === "concluir", `${label}: não gravou depois que voltou`);
  } finally {
    await page.context().close();
  }
}

/** Sinal caído por tanto tempo que o login vence: ninguém é mandado embora nem perde o que digitou. */
async function expired(mode: Mode) {
  const label = `${mode} | login vencido sem internet`;
  const page = await open("/funil");
  try {
    const d = await dialog(page, "Nova oportunidade");
    const fields: Field[] = [["#no-client", "Cliente do login vencido"]];
    await d.locator("#no-client").fill(fields[0][1]);
    await cut(page, mode);
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("lion-crm-auth")!);
      s.expires_at = Math.floor(Date.now() / 1000) - 60;
      localStorage.setItem("lion-crm-auth", JSON.stringify(s));
    });
    await page.waitForTimeout(LONG_MS);
    await flap(page);
    await page.waitForTimeout(30_000);
    await assertKept(page, d, fields, label);
    await restore(page, mode);
    await flap(page);
    await page.waitForTimeout(40_000);
    await assertKept(page, d, fields, `${label} (voltou)`);
    measures.push(`${label}: faixa depois de voltar=${await page.locator("[data-stale-notice]").count()}`);
  } finally {
    await page.context().close();
  }
}

for (const mode of MODES) {
  describe(mode, { concurrency: 4 }, () => {
    for (const c of CASES) {
      if (mode === "pendurado" && !HANG_CASES.includes(c.name)) continue;
      test(c.name, () => run(c, mode));
    }
    if (mode !== "pendurado") {
      test("Calendário, Concluir", () => toggle(mode, "concluir"));
      test("Calendário, Reabrir", () => toggle(mode, "reabrir"));
      test("login vencido sem internet", () => expired(mode));
    }
  });
}
