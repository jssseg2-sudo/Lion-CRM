/**
 * QA Fase 06e (R1): sem internet em celular de 360 px, Supabase de DESENVOLVIMENTO.
 * Dois jeitos de ficar sem internet:
 *   "sinal ruim": o aparelho acha que está conectado, mas o servidor não responde;
 *   "modo avião": o aparelho sabe que está desconectado (navigator.onLine = false).
 * As contas e os dados criados são desativados, apagados ou arquivados no fim.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06e-sem-internet.e2e.ts
 * (SHOTS=<pasta> salva uma captura de cada caso.)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import {
  account, adminA, COMPANY_A as A, crm, deactivate, listMembers, provisionTemp, signIn, strongPassword, URL_,
  type Account, type Row, type Session,
} from "./fase051-contas.ts";
import { OFFLINE_MESSAGE } from "../../src/core/shared/network-error.ts";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS ?? "";
const RUN = `qa06e-${Date.now().toString(36)}`;
const ENGLISH = /TypeError|Failed to fetch|fetch failed|NetworkError|Load failed|FunctionsFetchError|Failed to send a request|AbortError/i;
const CRASH = /Unexpected Application Error|Esta tela não abriu|Invalid time value/i;
const GHOST_EMAIL = `e2e-f051-qa-f06e-fantasma-${Date.now().toString(36)}@example.com`;

type Mode = "sinal ruim" | "modo avião";
let browser: Browser;
let admin: Session;
let manager: Account, target: Account;
let pending: { email: string; temp: string; userId: string };
let deal: { id: string; client_id: string };
const tasks: Record<string, string> = {};

before(async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  admin = await adminA();
  manager = await account(admin, "f06e-ger", "[E2E] QA Gerente 06E", "manager");
  target = await account(admin, "f06e-alvo", "[E2E] QA Alvo 06E", "seller");
  const email = "e2e-f051-qa-f06e-senha@example.com";
  const p = await provisionTemp(admin, email, "[E2E] QA Primeiro Acesso 06E", "seller");
  pending = { email, temp: p.temp, userId: p.userId };
  const made = await crm(manager).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] Mercadinho ${RUN}`, client_type: "pj", phone: "85988887777" },
    p_opportunity: { title: `[E2E] Usina ${RUN}` },
  });
  assert.equal(made.error, null, made.error?.message);
  const o = made.data as Row;
  deal = { id: o.id as string, client_id: o.client_id as string };
  for (const mode of ["sinal ruim", "modo avião"]) {
    const r = await crm(manager).from("activities").insert({
      company_id: A, activity_type: "call", opportunity_id: deal.id, client_id: deal.client_id,
      title: `[E2E] ligar ${mode} ${RUN}`, due_at: new Date().toISOString(),
    }).select("id").single();
    assert.equal(r.error, null, r.error?.message);
    tasks[mode] = r.data!.id as string;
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
  const ids = [manager?.id, target?.id, pending?.userId].filter(Boolean) as string[];
  const ghost = (await listMembers(admin)).data.find((m) => m.email === GHOST_EMAIL);
  if (ghost) ids.push(ghost.user_id as string);
  await deactivate(admin, ids);
});

async function open(who: { email: string; password: string }, path: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 360, height: 780 }, locale: "pt-BR", timezoneId: "America/Fortaleza",
    isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(90_000);
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(who.email);
  await page.getByLabel("Senha", { exact: true }).fill(who.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  if (path) {
    await page.goto(`${BASE}${path}`);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(800);
  }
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
/** Troca de tela como o menu faz, sem recarregar o app. */
const navigate = (page: Page, path: string) =>
  page.evaluate((to) => { history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate")); }, path);

/** Espera o aviso em português; se não vier, descreve o que ficou na tela. */
async function expectOffline(page: Page, name: string) {
  const seen = await page.getByText(OFFLINE_MESSAGE).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const loading = await page.locator('[aria-busy="true"]').count();
  const waiting = await page.getByRole("button", { name: /Salvando|Gerando|Criando/ }).count();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[^a-z0-9]+/gi, "-")}.png` });
  assert.doesNotMatch(text, ENGLISH, `${name}: texto em inglês`);
  assert.doesNotMatch(text, CRASH, `${name}: tela quebrada`);
  assert.ok(seen, `${name}: sem aviso em 20 s (blocos carregando: ${loading}; botões esperando: ${waiting})`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(wide <= 0, `${name}: rolagem lateral de ${wide}px`);
}

for (const mode of ["sinal ruim", "modo avião"] as Mode[]) {
  describe(`${mode}: abrir uma tela`, () => {
    const screens: [string, () => string][] = [
      ["Funil", () => "/funil"],
      ["Clientes", () => "/clientes"],
      ["ficha do cliente", () => `/clientes/${deal.client_id}`],
      ["Membros", () => "/membros"],
      ["Calendário", () => "/calendario"],
    ];
    for (const [label, path] of screens) {
      test(label, async () => {
        const page = await open(manager, "/relatorios");
        try {
          await cut(page, mode);
          await navigate(page, path());
          await expectOffline(page, `${mode} abrir ${label}`);
        } finally {
          await page.context().close();
        }
      });
    }
  });

  describe(`${mode}: gravar`, () => {
    /** Prepara com internet, corta, grava, confere o aviso e que nada é enviado quando a rede volta. */
    async function action(o: {
      name: string; who?: () => { email: string; password: string }; path: () => string;
      prepare: (page: Page) => Promise<() => Promise<void>>;
      written: () => Promise<boolean>;
      /** O que a tela não pode mostrar depois da falha. */
      screen?: (page: Page) => Promise<void>;
    }) {
      const page = await open((o.who ?? (() => manager))(), o.path());
      try {
        const send = await o.prepare(page);
        await cut(page, mode);
        await send();
        let failure: unknown;
        await expectOffline(page, `${mode} ${o.name}`)
          .then(() => o.screen?.(page))
          .catch((e) => { failure = e; });
        await restore(page, mode);
        await page.waitForTimeout(8000);
        const late = await o.written();
        const problems = [
          failure ? (failure as Error).message : "",
          late ? "o pedido foi enviado sozinho depois que a internet voltou" : "",
        ].filter(Boolean);
        assert.equal(problems.length, 0, problems.join(" | "));
      } finally {
        await page.context().close();
      }
    }

    const count = async (table: string, col: string, value: string) =>
      ((await crm(admin).from(table).select("id").eq("company_id", A).eq(col, value)).data ?? []).length;

    test("Membros: criar membro", () => action({
      name: "criar membro", path: () => "/membros",
      prepare: async (page) => {
        await page.getByRole("button", { name: "Novo membro" }).click();
        const d = page.getByRole("dialog");
        await d.locator("#new-name").fill("[E2E] QA Fantasma 06E");
        await d.getByLabel("E-mail").fill(GHOST_EMAIL);
        return () => d.getByRole("button", { name: "Salvar" }).click();
      },
      written: async () => (await listMembers(admin)).data.some((m) => m.email === GHOST_EMAIL),
    }));

    test("Membros: nova senha", () => action({
      name: "nova senha", path: () => "/membros",
      prepare: async (page) => {
        await page.getByRole("button", { name: `Gerar nova senha provisória para ${target.name}` }).filter({ visible: true }).click();
        return () => page.getByRole("dialog").getByRole("button", { name: "Gerar senha" }).click();
      },
      written: () => signIn(target.email, target.password).then(() => false, () => true),
    }));

    test("Membros: troca da senha provisória", () => action({
      name: "troca de senha", who: () => ({ email: pending.email, password: pending.temp }), path: () => "",
      prepare: async (page) => {
        const password = strongPassword();
        await page.locator("#first-password").fill(password);
        await page.locator("#first-confirm").fill(password);
        return () => page.getByRole("button", { name: "Salvar e entrar" }).click();
      },
      written: () => signIn(pending.email, pending.temp).then(() => false, () => true),
    }));

    test("Clientes: cadastrar cliente", () => {
      const name = `[E2E] Cliente ${mode} ${RUN}`;
      return action({
        name: "cadastrar cliente", path: () => "/clientes",
        prepare: async (page) => {
          await page.getByRole("button", { name: "Novo cliente" }).click();
          const d = page.getByRole("dialog");
          await d.locator("#cf-name").fill(name);
          await d.locator("#cf-phone").fill("85977776666");
          return () => d.getByRole("button", { name: "Cadastrar cliente" }).click();
        },
        written: async () => (await count("clients", "name", name)) > 0,
      });
    });

    test("ficha do cliente: observação", () => {
      const body = `[E2E] nota ${mode} ${RUN}`;
      return action({
        name: "observacao", path: () => `/clientes/${deal.client_id}`,
        prepare: async (page) => {
          await page.getByRole("tab", { name: /Observações/ }).click();
          await page.locator("#client-note").fill(body);
          return () => page.getByRole("button", { name: "Adicionar observação" }).click();
        },
        written: async () => (await count("notes", "body", body)) > 0,
      });
    });

    test("Funil: criar atividade no painel", () => {
      const title = `[E2E] retorno ${mode} ${RUN}`;
      return action({
        name: "atividade no funil", path: () => `/funil?oportunidade=${deal.id}`,
        prepare: async (page) => {
          const sheet = page.getByRole("dialog");
          await sheet.getByRole("tab", { name: "Atividades" }).click();
          await sheet.getByLabel("Título").fill(title);
          return () => sheet.getByRole("button", { name: "Criar atividade" }).click();
        },
        written: async () => (await count("activities", "title", title)) > 0,
      });
    });

    test("Calendário: concluir atividade", () => action({
      name: "concluir no calendario", path: () => "/calendario?visao=agenda",
      prepare: async (page) => {
        const card = page.getByTestId("calendar-activity").filter({ hasText: `ligar ${mode} ${RUN}` });
        await card.first().waitFor();
        return () => card.first().getByRole("button", { name: /Concluir/ }).first().click();
      },
      screen: async (page) => {
        const done = page.getByText(/^(Atividade concluída|Concluída)$/).filter({ visible: true });
        assert.equal(await done.count(), 0, "a tela mostra como concluída uma tarefa que não foi salva");
      },
      written: async () => ((await crm(admin).from("activities").select("completed_at").eq("id", tasks[mode]).single()).data as Row).completed_at !== null,
    }));
  });
}

test("modo avião: fechar e tentar de novo não duplica a atividade do funil", async () => {
  const title = `[E2E] repetida ${RUN}`;
  const page = await open(manager, `/funil?oportunidade=${deal.id}`);
  try {
    const sheet = page.getByRole("dialog");
    const send = async () => {
      await sheet.getByRole("tab", { name: "Atividades" }).click();
      await sheet.getByLabel("Título").fill(title);
      await sheet.getByRole("button", { name: "Criar atividade" }).click();
      await page.waitForTimeout(3000);
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
    };
    // As atividades precisam ter carregado antes de cortar a internet.
    await sheet.getByRole("tab", { name: "Atividades" }).click();
    await sheet.getByLabel("Título").waitFor();
    await cut(page, "modo avião");
    await send();
    // Se o quadro continuar na tela, a pessoa abre o negócio e tenta outra vez.
    // Se virou a tela de "Sem conexão", não há como repetir.
    const card = page.getByTestId("opportunity-card").filter({ hasText: RUN }).first();
    if (await card.isVisible()) {
      await card.click();
      await send();
    }
    await restore(page, "modo avião");
    await page.waitForTimeout(10_000);
    const rows = (await crm(admin).from("activities").select("id").eq("company_id", A).eq("title", title)).data ?? [];
    assert.equal(rows.length, 0, `${rows.length} atividades gravadas depois que a internet voltou`);
  } finally {
    await page.context().close();
  }
});
