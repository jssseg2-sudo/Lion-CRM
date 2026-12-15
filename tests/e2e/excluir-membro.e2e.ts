/**
 * "Excluir membro de vez" na tela, no Supabase de DESENVOLVIMENTO.
 *
 * Só mexe em contas "e2e-f051-qa-excluir*" criadas aqui (excluídas no fim) e
 * em um cliente/card "[E2E]" desta execução (arquivado no fim). Ficam no banco
 * os registros de "membro excluído", que não têm como ser apagados.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/excluir-membro.e2e.ts
 * (E2E_SCREENSHOTS=<pasta> salva capturas.)
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, deactivate, excluir, listMembers, type Account, type Row, type Session } from "./fase051-contas.ts";
import { arquivarDaExecucao } from "./limpeza";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
const RUN = `excl-${Date.now().toString(36)}`;
const TITLE = `[E2E] Excluir membro ${RUN}`;
const NOTE = `[E2E] Nota de quem será excluído ${RUN}`;
const DONE = `[E2E] Ligação feita ${RUN}`;
const OPEN = `[E2E] Visita pendente ${RUN}`;
const VICTIM = "[E2E] Será Excluído";
const RECEIVER = "[E2E] Recebe Negócios";
const MANAGER = "[E2E] Gerente Sem Excluir";
const GONE = "Membro excluído";

type Who = { email: string; password: string };

let browser: Browser;
let admin: Session;
let victim: Account;
let receiver: Account;
let manager: Account;
let card: string;
let client: string;

const ok = <T = Row>(r: { data: unknown; error: { message: string } | null }) => {
  assert.equal(r.error, null, r.error?.message);
  return r.data as T;
};
const adminUser = (): Who => ({ email: env.E2E_ADMIN_EMAIL!, password: env.E2E_ADMIN_PASSWORD! });

async function withPage(who: Who, width: number, run: (page: Page) => Promise<void>) {
  const context = await browser.newContext({
    locale: "pt-BR", timezoneId: "America/Fortaleza",
    ...(width < 600
      ? { viewport: { width, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: { width, height: 900 } }),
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
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(700); // animações de entrada
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

async function openMembers(page: Page) {
  await page.goto(`${BASE}/membros`);
  await page.getByRole("heading", { name: "Equipe comercial" }).waitFor();
  await page.getByRole("button", { name: /^Editar / }).first().waitFor();
}
const button = (page: Page, verb: "Editar" | "Excluir", name: string) => page.getByRole("button", { name: `${verb} ${name}`, exact: true });
const showInactive = (page: Page) => page.getByRole("checkbox", { name: /^Mostrar inativos/ });
const noSideScroll = async (page: Page) => {
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => {
    const wide = [...document.querySelectorAll("table")].some((t) => t.offsetParent !== null && t.parentElement!.scrollWidth > t.parentElement!.clientWidth + 1);
    return !wide && document.documentElement.scrollWidth <= window.innerWidth &&
      [...document.querySelectorAll('[role="dialog"]')].every((d) => d.scrollWidth <= d.clientWidth + 1);
  }), "sobra para o lado");
};
/** Textos das opções de todos os seletores visíveis na tela. */
const options = (page: Page) => page.locator("select option").allTextContents();
const assertNotListed = async (page: Page, where: string) => {
  const all = await options(page);
  assert.ok(all.length > 1, `${where}: nenhum seletor para conferir`);
  assert.ok(!all.some((t) => t.includes(GONE) || t.includes(VICTIM)), `${where}: excluído aparece na lista de escolha`);
};

before(async () => {
  admin = await adminA();
  victim = await account(admin, "excluir", VICTIM, "seller");
  receiver = await account(admin, "excluir-recebe", RECEIVER, "seller");
  manager = await account(admin, "excluir-gerente", MANAGER, "manager");
  // Tudo criado por quem vai ser excluído, para o histórico ter esse autor.
  card = ok<Row>(await crm(victim).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: TITLE, client_type: "pf", phone: "85988887777" },
    p_opportunity: { title: TITLE, estimated_value: "100", owner_id: victim.id },
  })).id as string;
  client = ok<Row>(await crm(victim).from("opportunities").select("client_id").eq("id", card).single()).client_id as string;
  const base = { company_id: A, opportunity_id: card, client_id: client };
  ok(await crm(victim).from("notes").insert({ ...base, body: NOTE }));
  const due = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const done = ok<Row>(await crm(victim).from("activities").insert({ ...base, activity_type: "call", title: DONE, due_at: due }).select("id").single());
  ok(await crm(victim).from("activities").update({ completed_at: new Date().toISOString() }).eq("id", done.id as string));
  ok(await crm(victim).from("activities").insert({ ...base, activity_type: "technical_visit", title: OPEN, due_at: due }));
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (!admin) return;
  await arquivarDaExecucao(RUN);
  await excluir(admin, [victim, receiver, manager].filter(Boolean).map((a) => a.id));
});

test("gerente não vê o botão Excluir", async () => {
  await withPage(manager, 1440, async (page) => {
    await openMembers(page);
    await button(page, "Editar", VICTIM).waitFor();
    assert.equal(await page.getByRole("button", { name: /^Excluir / }).count(), 0);
  });
});

test("inativos ficam escondidos até marcar; o administrador não vê Excluir na própria linha", async () => {
  await deactivate(admin, [manager.id]);
  const me = (await listMembers(admin)).data.find((m) => m.user_id === admin.id)!.full_name as string;
  for (const width of [1280, 360]) {
    await withPage(adminUser(), width, async (page) => {
      await openMembers(page);
      assert.equal(await showInactive(page).isChecked(), false, "o filtro deveria começar desligado");
      assert.equal(await button(page, "Editar", MANAGER).count(), 0, "inativo apareceu sem marcar o filtro");
      await button(page, "Excluir", VICTIM).waitFor();
      await button(page, "Editar", me).waitFor();
      assert.equal(await button(page, "Excluir", me).count(), 0);
      await noSideScroll(page);
      await shot(page, `membros-${width}`);
      await showInactive(page).check();
      await button(page, "Excluir", MANAGER).waitFor();
      await noSideScroll(page);
      await shot(page, `membros-inativos-${width}`);
    });
  }
});

test("360 px: o diálogo cabe, pede quem recebe e Cancelar não muda nada", async () => {
  await withPage(adminUser(), 360, async (page) => {
    await openMembers(page);
    await button(page, "Excluir", VICTIM).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Excluir membro de vez" }).waitFor();
    await dialog.getByText("Não dá para desfazer.").waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Excluir de vez" }).isDisabled(), true);
    const who = await dialog.getByLabel("Quem recebe os negócios").locator("option").allTextContents();
    assert.ok(who.some((t) => t.startsWith(RECEIVER)));
    assert.ok(!who.some((t) => t.startsWith(VICTIM) || t.startsWith(MANAGER)), "quem sai ou um inativo pode receber");
    await dialog.getByLabel("Quem recebe os negócios").selectOption(receiver.id);
    await noSideScroll(page);
    await shot(page, "dialogo-360");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await dialog.waitFor({ state: "hidden" });
  });
  assert.ok((await listMembers(admin)).data.some((m) => m.user_id === victim.id), "Cancelar não pode excluir");
});

test("administrador exclui: a recusa aparece em português e depois o trabalho passa a quem foi escolhido", async () => {
  await withPage(adminUser(), 1280, async (page) => {
    await openMembers(page);
    await button(page, "Excluir", VICTIM).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Quem recebe os negócios").selectOption(receiver.id);
    await shot(page, "dialogo-1280");
    // Quem receberia é desativado com a janela aberta.
    await deactivate(admin, [receiver.id]);
    await dialog.getByRole("button", { name: "Excluir de vez" }).click();
    await dialog.getByRole("alert").filter({ hasText: "Escolha um membro ativo da empresa" }).waitFor();
    await shot(page, "dialogo-recusa-1280");
    assert.ok((await listMembers(admin)).data.some((m) => m.user_id === victim.id));
    ok(await crm(admin).rpc("set_member_active", { p_company_id: A, p_user_id: receiver.id, p_is_active: true }));
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await page.reload();

    await button(page, "Excluir", VICTIM).click();
    await dialog.getByLabel("Quem recebe os negócios").selectOption(receiver.id);
    await dialog.getByRole("button", { name: "Excluir de vez" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText(GONE, { exact: true }).first().waitFor(); // aviso
    await button(page, "Excluir", VICTIM).waitFor({ state: "detached" });
    assert.equal(await button(page, "Editar", VICTIM).count(), 0);
  });
  assert.ok(!(await listMembers(admin)).data.some((m) => m.user_id === victim.id));
  assert.equal(ok<Row>(await crm(admin).from("opportunities").select("owner_id").eq("id", card).single()).owner_id, receiver.id);
  const tasks = ok<Row[]>(await crm(admin).from("activities").select("title,owner_id").eq("opportunity_id", card));
  assert.equal(tasks.find((t) => t.title === OPEN)!.owner_id, receiver.id);
  assert.equal(tasks.find((t) => t.title === DONE)!.owner_id, victim.id, "a concluída fica no histórico de quem fez");
});

test("histórico mostra Membro excluído e nenhum seletor oferece essa pessoa", async () => {
  for (const width of [1440, 360]) {
    await withPage(adminUser(), width, async (page) => {
      await page.goto(`${BASE}/funil?oportunidade=${card}`);
      const sheet = page.getByRole("dialog");
      await sheet.getByLabel("Técnico", { exact: true }).waitFor();
      await assertNotListed(page, "ficha: responsáveis");
      if (width > 600) {
        await sheet.getByRole("button", { name: "Passar para outro vendedor" }).click();
        await page.getByLabel("Novo responsável").waitFor();
        await assertNotListed(page, "passar negócio");
        await page.getByRole("button", { name: "Cancelar" }).click();
      }
      await sheet.getByRole("tab", { name: "Atividades" }).click();
      const history = page.getByRole("list", { name: "Linha do tempo do card" });
      const note = history.getByRole("listitem").filter({ hasText: NOTE });
      await note.getByText(GONE).waitFor();
      await note.scrollIntoViewIfNeeded();
      await noSideScroll(page);
      await shot(page, `linha-do-tempo-${width}`);

      await page.goto(`${BASE}/clientes/${client}`);
      await page.getByRole("tab", { name: "Histórico" }).click();
      await page.getByRole("list", { name: "Histórico do cliente" }).getByText(GONE).first().waitFor();
      await noSideScroll(page);
      await shot(page, `historico-cliente-${width}`);
    });
  }
  await withPage(adminUser(), 1440, async (page) => {
    await page.goto(`${BASE}/funil`);
    await page.getByRole("button", { name: /^Filtros/ }).click();
    await page.locator("#f-owner").waitFor();
    await page.locator("#f-owner option", { hasText: RECEIVER }).waitFor({ state: "attached" });
    await assertNotListed(page, "filtro do funil");

    await page.goto(`${BASE}/calendario`);
    await page.getByLabel("Filtrar por vendedor").locator("option", { hasText: RECEIVER }).waitFor({ state: "attached" });
    await assertNotListed(page, "filtro do calendário");

    await page.goto(`${BASE}/relatorios`);
    await page.locator("#r-ownerId option", { hasText: RECEIVER }).waitFor({ state: "attached" });
    await assertNotListed(page, "filtro dos relatórios");
  });
});

test("excluir um membro inativo", async () => {
  await withPage(adminUser(), 360, async (page) => {
    await openMembers(page);
    await showInactive(page).check();
    await button(page, "Excluir", MANAGER).click();
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.getByText("Só quer bloquear o acesso?").count(), 0);
    await dialog.getByLabel("Quem recebe os negócios").selectOption(receiver.id);
    await dialog.getByRole("button", { name: "Excluir de vez" }).click();
    await dialog.waitFor({ state: "hidden" });
    await button(page, "Editar", MANAGER).waitFor({ state: "detached" });
  });
  assert.ok(!(await listMembers(admin)).data.some((m) => m.user_id === manager.id));
});
