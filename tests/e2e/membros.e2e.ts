/**
 * Teste de ponta a ponta (Playwright) da Fase 05: Membros e Regras do funil,
 * contra o Supabase de DESENVOLVIMENTO, com login real (vendedor e administrador)
 * e o app rodando em `npm run dev`.
 *
 * Cobre:
 *  1. Visão do vendedor: lista só leitura, sem e-mails, sem botões, sem acesso às regras do funil.
 *  2. Administrador: incluir, editar, desativar/reativar (fluxos completos, conferidos no banco).
 *  3. Último administrador: botão e seletor travados na tela; o banco recusa mesmo com a tela desatualizada.
 *  4. Regras do funil: validações, salvar, voltar ao padrão, e efeito real nos cards "parados" e nas
 *     "propostas pendentes" (para vendedor e administrador).
 *  5. Texto com HTML no cargo não executa (XSS) e rota protegida sem login.
 *
 * Fase 05.1: "Incluir membro" virou "Novo membro" (nome + e-mail). A conta incluída
 * é sempre a de QA "e2e-f051-qa-membros@example.com": na primeira execução ela é
 * criada (senha provisória, que o teste não guarda); depois, só é vinculada.
 *
 * Dados de teste: tudo o que muda na equipe/regras da Empresa Teste A é restaurado no `after`
 * (cargos, ativos, regras do funil; membro incluído é removido; clientes e oportunidades [E2E] são arquivados).
 * A "idade" do card é simulada na RESPOSTA da API (route do Playwright), porque o banco impede
 * mexer em last_movement_at; a regra, os dias e o salvamento são reais.
 *
 * Execução:  npm run dev  (em outro terminal)  e  npm run test:e2e
 * Credenciais em .env.e2e.local (ignorado pelo Git): ver docs/DEVELOPMENT-RULES.md.
 * Necessárias aqui: E2E_EMAIL/E2E_PASSWORD (vendedor), E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD (admin),
 * CRM_DEV_PROJECT_REF, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, CRM_TEST_COMPANY_A.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { abrirResumo } from "./funil-tela.ts";
import { arquivarDaExecucao } from "./limpeza";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
const A = env.CRM_TEST_COMPANY_A ?? "";
for (const k of ["E2E_EMAIL", "E2E_PASSWORD", "E2E_ADMIN_EMAIL", "E2E_ADMIN_PASSWORD", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY", "CRM_TEST_COMPANY_A"]) {
  if (!env[k]) throw new Error(`Defina ${k} em .env.e2e.local`);
}
if (!env.CRM_DEV_PROJECT_REF || !(env.VITE_SUPABASE_URL ?? "").includes(env.CRM_DEV_PROJECT_REF) || (env.VITE_SUPABASE_URL ?? "").includes("egwhcudzvuiymgeqxaph")) {
  throw new Error("Recusado: o E2E só roda contra o projeto Supabase de desenvolvimento.");
}
if (env.VITE_SUPABASE_ANON_KEY!.startsWith("sb_secret_") || env.VITE_SUPABASE_ANON_KEY!.includes("c2VydmljZV9yb2xl")) throw new Error("Recusado: chave administrativa detectada.");

const RUN = `[E2E] Fase05 ${new Date().toISOString().slice(0, 16).replace("T", " ")} ${Math.random().toString(36).slice(2, 6)}`;
const CARGO = `[E2E] cargo ${Math.random().toString(36).slice(2, 6)}`;
const LAST_ADMIN = "A empresa precisa de pelo menos um administrador ativo. Promova outro membro antes de desativar ou rebaixar este.";
const DAY = 86_400_000;
const NEW_EMAIL = "e2e-f051-qa-membros@example.com";
const NEW_NAME = "QA Membro Incluído F051";

type Row = Record<string, unknown>;
type Role = "admin" | "manager" | "supervisor" | "seller";
type Member = { member_id: string; user_id: string; full_name: string | null; email: string | null; commercial_role: Role; job_title: string | null; is_active: boolean; has_access: boolean };

let browser: Browser;
const contexts: BrowserContext[] = [];
let api: SupabaseClient; // administrador da Empresa A pela API (preparar cenários e restaurar)
let adminId = "";
let sellerId = "";
let original: Member[] = [];
let originalSettings: Row[] = [];
const crm = () => api.schema("crm");

async function shot(name: string, p: Page) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: join(SHOTS, `membros-${name}.png`), fullPage: false });
}

async function listMembers(): Promise<Member[]> {
  const { data, error } = await crm().rpc("list_company_members", { p_company_id: A });
  assert.equal(error, null, error?.message);
  return data as Member[];
}
const byId = async (id: string) => (await listMembers()).find((m) => m.user_id === id)!;
/** Exclui de vez quem o teste incluiu (o que for dele passa para o admin). */
async function excluirDaEquipe(memberId: string) {
  const r = await crm().rpc("delete_member", { p_member_id: memberId, p_transfer_to_user_id: adminId });
  assert.equal(r.error, null, r.error?.message);
}
const setRole = async (id: string, role: Role, job?: string | null) => {
  const m = await byId(id);
  const r = await crm().rpc("update_member", { p_company_id: A, p_user_id: id, p_commercial_role: role, p_job_title: job === undefined ? m.job_title : job });
  assert.equal(r.error, null, r.error?.message);
};
const nameOf = (m: Member) => m.full_name?.trim() || m.email || "Sem nome";
const summary = (list: Member[]) => ({
  active: list.filter((m) => m.is_active).length,
  admins: list.filter((m) => m.is_active && m.commercial_role === "admin").length,
  managers: list.filter((m) => m.is_active && m.commercial_role === "manager").length,
  supervisors: list.filter((m) => m.is_active && m.commercial_role === "supervisor").length,
  sellers: list.filter((m) => m.is_active && m.commercial_role === "seller").length,
  inactive: list.filter((m) => !m.is_active).length,
});

async function login(email: string, password: string, viewport = { width: 1600, height: 1000 }) {
  const ctx = await browser.newContext({ viewport, locale: "pt-BR", timezoneId: "America/Fortaleza", deviceScaleFactor: 1 });
  contexts.push(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  return page;
}

async function openMembers(page: Page) {
  await page.goto(`${BASE}/membros`);
  await page.getByRole("heading", { name: "Equipe comercial" }).waitFor();
  await page.getByRole("table", { name: "Membros" }).waitFor();
  // Os inativos ficam escondidos por padrão; estes testes conferem a equipe toda.
  if (await inativos(page).count()) await inativos(page).check();
}
const inativos = (page: Page) => page.getByRole("checkbox", { name: /^Mostrar inativos/ });
const rowOf = (page: Page, name: string) => page.getByRole("table", { name: "Membros" }).getByRole("row").filter({ has: page.getByText(name, { exact: true }) });
const action = (page: Page, verb: "Editar" | "Desativar" | "Reativar", name: string) => page.getByRole("button", { name: `${verb} ${name}`, exact: true });
const statNumber = async (page: Page, label: string) => {
  const text = await page.getByRole("list", { name: "Resumo da equipe" }).getByRole("listitem").filter({ hasText: label }).first().textContent();
  return Number(/^\s*(\d+)/.exec(text ?? "")?.[1]);
};

/** Faz a API devolver as oportunidades [E2E] desta execução com a última movimentação `ageDays` dias atrás. */
async function fakeAging(page: Page) {
  const state = { ageDays: 0, patched: 0 };
  // Um funil lê a visão card_board (card único); "todos os funis" lê opportunities.
  await page.route(/\/rest\/v1\/(opportunities|card_board)\?/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch();
    const body = await res.json().catch(() => null);
    if (Array.isArray(body)) {
      for (const o of body as Row[]) {
        const client = o.client as { name?: string } | undefined;
        if (client?.name?.includes(RUN)) { o.last_movement_at = new Date(Date.now() - state.ageDays * DAY - 3_600_000).toISOString(); state.patched += 1; }
      }
    }
    await route.fulfill({ response: res, json: body });
  });
  return state;
}

async function openFunil(page: Page) {
  await page.goto(`${BASE}/funil`);
  await abrirResumo(page);
  await page.locator('[data-testid="opportunity-card"]', { hasText: RUN }).first().waitFor();
}
const card = (page: Page) => page.locator('[data-testid="opportunity-card"]', { hasText: RUN });

/** Abre a tela de regras e espera o formulário refletir o que está salvo (evita mexer antes das regras chegarem). */
async function openRules(page: Page, expectedDays: string) {
  await page.goto(`${BASE}/funil/configuracoes`);
  await page.getByRole("heading", { name: "Regras do funil" }).waitFor();
  await page.waitForFunction((d) => (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value === d, expectedDays);
}

async function saveRules(page: Page, days: string) {
  await page.getByLabel("Dias sem mudar de etapa").fill(days);
  await page.getByRole("button", { name: "Salvar regras" }).click();
  await page.getByText("Regras do funil salvas").first().waitFor();
}
const settingsRow = async () => ((await crm().from("company_settings").select("*").eq("company_id", A)).data ?? []) as Row[];

before(async () => {
  browser = await chromium.launch();
  api = createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await api.auth.signInWithPassword({ email: env.E2E_ADMIN_EMAIL!, password: env.E2E_ADMIN_PASSWORD! });
  if (error) throw new Error(`login do admin pela API falhou: ${error.message}`);
  adminId = data.user!.id;
  const seller = await createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_ANON_KEY!, { auth: { persistSession: false } }).auth.signInWithPassword({ email: env.E2E_EMAIL!, password: env.E2E_PASSWORD! });
  if (seller.error) throw new Error(`login do vendedor falhou: ${seller.error.message}`);
  sellerId = seller.data.user!.id;
  // Autocura: se uma execução anterior foi interrompida (Ctrl+C, queda de rede), sobram restos de teste no dev.
  // Antes de fotografar o estado "original": a conta de QA incluída pela tela sai da equipe
  // e os cargos escritos por este teste são limpos, para a restauração nunca gravar sujeira como se fosse original.
  for (const m of await listMembers()) {
    if (m.email === NEW_EMAIL) {
      await excluirDaEquipe(m.member_id);
    } else if (/^\[E2E\] cargo|^<img src=x/.test(m.job_title ?? "")) {
      await crm().rpc("update_member", { p_company_id: A, p_user_id: m.user_id, p_commercial_role: m.commercial_role, p_job_title: null });
    }
  }
  original = await listMembers();
  originalSettings = await settingsRow();
  // Pré-condições do cenário de teste.
  assert.equal(original.find((m) => m.user_id === adminId)?.commercial_role, "admin", "E2E_ADMIN precisa ser administrador da Empresa A");
  assert.equal(original.find((m) => m.user_id === sellerId)?.commercial_role, "seller", "E2E_EMAIL precisa ser vendedor da Empresa A");
});

after(async () => {
  // Restaura a equipe e as regras exatamente como estavam.
  try {
    const now = await listMembers();
    // 1) Quem foi incluído pelo teste é excluído (só o admin consegue).
    for (const m of now.filter((x) => !original.some((o) => o.user_id === x.user_id))) {
      await excluirDaEquipe(m.member_id);
    }
    // 2) Administradores primeiro (nunca ficar sem admin), depois o resto.
    const ordered = [...original].sort((a, b) => Number(b.commercial_role === "admin") - Number(a.commercial_role === "admin"));
    for (const o of ordered) {
      const cur = now.find((x) => x.user_id === o.user_id);
      if (!cur || cur.commercial_role !== o.commercial_role || cur.job_title !== o.job_title) {
        await crm().rpc("update_member", { p_company_id: A, p_user_id: o.user_id, p_commercial_role: o.commercial_role, p_job_title: o.job_title });
      }
      if (o.is_active && !cur?.is_active) await crm().rpc("set_member_active", { p_company_id: A, p_user_id: o.user_id, p_is_active: true });
    }
    for (const o of original.filter((x) => !x.is_active)) {
      if (now.find((x) => x.user_id === o.user_id)?.is_active) await crm().rpc("set_member_active", { p_company_id: A, p_user_id: o.user_id, p_is_active: false });
    }
    // 3) Regras do funil.
    if (originalSettings.length === 0) await crm().from("company_settings").delete().eq("company_id", A);
    else await crm().from("company_settings").upsert({ company_id: A, stalled_days: originalSettings[0].stalled_days, proposal_stage_keys: originalSettings[0].proposal_stage_keys }, { onConflict: "company_id" });
  } finally {
    for (const c of contexts) await c.close().catch(() => undefined);
    await browser?.close();
    // 4) Cliente e card [E2E] desta execução são arquivados, mesmo se a restauração acima falhar.
    await arquivarDaExecucao(RUN);
  }
  const finalMembers = (await listMembers()).map((m) => ({ id: m.user_id, r: m.commercial_role, j: m.job_title, a: m.is_active }));
  const wanted = original.map((m) => ({ id: m.user_id, r: m.commercial_role, j: m.job_title, a: m.is_active }));
  const sort = <T extends { id: string }>(l: T[]) => [...l].sort((x, y) => x.id.localeCompare(y.id));
  assert.deepEqual(sort(finalMembers), sort(wanted), "a equipe da Empresa A não voltou ao estado original");
  assert.equal((await settingsRow()).length, originalSettings.length, "as regras do funil não voltaram ao estado original");
  await api.auth.signOut();
});

describe("rota protegida", () => {
  test("sem login, /membros e /funil/configuracoes mandam para a tela de entrada", async () => {
    const ctx = await browser.newContext({ locale: "pt-BR" });
    contexts.push(ctx);
    const p = await ctx.newPage();
    for (const path of ["/membros", "/funil/configuracoes"]) {
      await p.goto(`${BASE}${path}`);
      await p.waitForURL((u) => u.pathname.startsWith("/entrar"));
    }
    await ctx.close();
  });
});

describe("1. visão do vendedor (somente leitura)", () => {
  let page: Page;
  before(async () => { page = await login(env.E2E_EMAIL!, env.E2E_PASSWORD!); });

  test("/membros: lista completa, sem e-mails, sem botões de gestão, sem atalho para as regras", async () => {
    const reply = page.waitForResponse((r) => r.url().includes("/rpc/list_company_members"));
    await openMembers(page);
    const rows = (await (await reply).json()) as Row[];
    assert.ok(rows.length >= 2);
    for (const r of rows) assert.equal(r.email, null, "a API entregou e-mail ao vendedor");

    const table = page.getByRole("table", { name: "Membros" });
    for (const m of original) await table.getByText(nameOf({ ...m, email: null }) === "Sem nome" ? "Sem nome" : (m.full_name ?? "Sem nome"), { exact: true }).first().waitFor();
    await page.getByRole("note").filter({ hasText: "modo leitura" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Novo membro" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: /^(Editar|Desativar|Reativar|Excluir|Gerar nova senha)/ }).count(), 0);
    assert.equal(await page.getByRole("link", { name: "Regras do funil" }).count(), 0);
    assert.equal(await table.getByRole("columnheader", { name: "Ações" }).count(), 0);
    const text = (await page.locator("body").innerText()) + (await page.locator("body").innerHTML());
    assert.ok(!/[\w.+-]+@[\w-]+\.[\w.-]+/.test(text.replace(/crm-[\w-]+@/g, "")), `e-mail visível para o vendedor: ${/[\w.+-]+@[\w-]+\.[\w.-]+/.exec(text)?.[0]}`);
    await table.getByText("Você").waitFor();
    await shot("vendedor-lista", page);
  });

  test("/funil/configuracoes: vendedor cai em Configurações e não abre as regras", async () => {
    await page.goto(`${BASE}/funil/configuracoes`);
    await page.waitForURL((u) => u.pathname === "/configuracoes/fluxos/regras");
    await page.getByText("Só gerentes e administradores configuram o funil").waitFor();
    assert.equal(await page.getByRole("button", { name: "Salvar regras" }).count(), 0);
    assert.equal(await page.getByLabel("Dias sem mudar de etapa").count(), 0);
    // O menu do vendedor só tem Minha conta.
    await page.goto(`${BASE}/configuracoes`);
    await page.getByRole("heading", { name: "Configurações", level: 2 }).waitFor();
    const menu = page.getByRole("navigation", { name: "Seções de Configurações" });
    assert.equal(await menu.getByRole("link").count(), 1);
    await menu.getByRole("link", { name: "Minha conta" }).waitFor();
    await shot("vendedor-config-bloqueada", page);
  });

  test("celular (390 px): cartões sem botões, sem e-mail e sem rolagem lateral", async () => {
    const m = await login(env.E2E_EMAIL!, env.E2E_PASSWORD!, { width: 390, height: 844 });
    await m.goto(`${BASE}/membros`);
    await m.getByRole("heading", { name: "Equipe comercial" }).waitFor();
    await m.getByRole("list", { name: "Membros" }).waitFor();
    assert.equal(await m.getByRole("button", { name: /^(Editar|Desativar|Reativar|Novo membro|Gerar nova senha)/ }).count(), 0);
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `rolagem lateral de ${overflow}px`);
    assert.ok(!/@/.test(await m.locator("body").innerText()), "e-mail na tela do celular");
    await shot("vendedor-celular", m);
  });
});

describe("2. administrador: novo membro, editar, desativar e reativar", () => {
  let page: Page;
  before(async () => { page = await login(env.E2E_ADMIN_EMAIL!, env.E2E_ADMIN_PASSWORD!); });

  test("lista com e-mails, resumo igual ao banco e atalho para as regras do funil", async () => {
    await openMembers(page);
    const list = await listMembers();
    const s = summary(list);
    assert.equal(await statNumber(page, "Ativos"), s.active);
    assert.equal(await statNumber(page, "Admins"), s.admins);
    assert.equal(await statNumber(page, "Gerentes"), s.managers);
    assert.equal(await statNumber(page, "Supervisores"), s.supervisors);
    assert.equal(await statNumber(page, "Vendedores"), s.sellers);
    assert.equal(await statNumber(page, "Inativos"), s.inactive);
    for (const m of list) if (m.email) await page.getByRole("table", { name: "Membros" }).getByText(m.email, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Novo membro" }).waitFor();
    await page.getByRole("link", { name: "Regras do funil" }).waitFor();
    await shot("admin-lista", page);
  });

  test("novo membro: valida nome, e-mail e cargo longo, inclui e o banco confirma", async () => {
    await openMembers(page);
    await page.getByRole("button", { name: "Novo membro" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Novo membro" }).waitFor();
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await dialog.getByRole("alert").filter({ hasText: "nome precisa ter" }).waitFor();
    await dialog.getByLabel("Nome", { exact: true }).fill(NEW_NAME);
    await dialog.getByLabel("E-mail").fill("sem-arroba");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await dialog.getByRole("alert").filter({ hasText: "e-mail válido" }).waitFor();

    await dialog.getByLabel("E-mail").fill(NEW_EMAIL);
    await dialog.getByLabel("Cargo/função (opcional)").fill("x".repeat(121));
    await dialog.getByText("O cargo pode ter no máximo 120 caracteres.").first().waitFor();
    await dialog.getByLabel("Cargo/função (opcional)").fill(`  ${CARGO}  `);
    await dialog.getByLabel("Cargo comercial").selectOption("seller");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    // Primeira execução: conta nova ("Membro criado"); depois: conta já existe ("Membro incluído").
    await dialog.getByRole("heading", { name: /^Membro (criado|incluído)$/ }).waitFor();
    await dialog.locator("button", { hasText: /^(Já anotei, fechar|Fechar)$/ }).click();
    await dialog.waitFor({ state: "hidden" });

    const m = (await listMembers()).find((x) => x.email === NEW_EMAIL)!;
    assert.ok(m, "o membro não foi gravado");
    assert.equal(m.job_title, CARGO, "cargo deveria ter sido aparado");
    assert.equal(m.commercial_role, "seller");
    assert.equal(m.is_active, true);
    const row = rowOf(page, nameOf(m));
    await row.getByText(CARGO, { exact: true }).waitFor();
    await row.getByText("Ativo", { exact: true }).waitFor();
    // Já é membro: a API recusa incluir de novo.
    const again = await crm().rpc("add_member", { p_company_id: A, p_user_id: m.user_id, p_commercial_role: "seller", p_job_title: null });
    assert.equal(again.error?.hint, "already_member");
  });

  test("editar: Salvar só habilita com mudança; cargo persiste após recarregar e fica no banco", async () => {
    const target = original.find((m) => m.commercial_role === "seller" && m.is_active && m.user_id !== sellerId && m.has_access) ?? original.find((m) => m.user_id === sellerId)!;
    const name = nameOf(target);
    await openMembers(page);
    await action(page, "Editar", name).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Editar membro" }).waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Salvar" }).isDisabled(), true, "Salvar deveria estar desabilitado sem mudanças");
    await dialog.getByLabel("Cargo (opcional)").fill(`${CARGO} editado`);
    assert.equal(await dialog.getByRole("button", { name: "Salvar" }).isDisabled(), false);
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText("Alterações salvas").first().waitFor();
    await rowOf(page, name).getByText(`${CARGO} editado`, { exact: true }).waitFor();
    await page.reload();
    await rowOf(page, name).getByText(`${CARGO} editado`, { exact: true }).waitFor();
    assert.equal((await byId(target.user_id)).job_title, `${CARGO} editado`);
    await setRole(target.user_id, target.commercial_role, target.job_title);
  });

  test("texto com HTML no cargo aparece como texto e não executa", async () => {
    const target = original.find((m) => m.user_id === sellerId)!;
    const name = nameOf(target);
    const evil = `<img src=x onerror="window.__xss=1"><b>negrito</b>`;
    await openMembers(page);
    await action(page, "Editar", name).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Cargo (opcional)").fill(evil);
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await dialog.waitFor({ state: "hidden" });
    await rowOf(page, name).getByText(evil, { exact: true }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), undefined, "o HTML do cargo foi executado");
    assert.equal(await rowOf(page, name).locator("b, img").count(), 0, "o HTML do cargo virou elemento");
    await setRole(target.user_id, target.commercial_role, target.job_title);
  });

  test("desativar: Cancelar não muda nada; confirmar desativa; reativar devolve; banco confere", async () => {
    const victim = original.find((m) => m.commercial_role === "seller" && m.is_active && m.user_id !== sellerId) ?? original.find((m) => m.user_id === sellerId)!;
    const name = nameOf(victim);
    const before = summary(await listMembers());
    await openMembers(page);

    await action(page, "Desativar", name).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("heading", { name: "Desativar membro" }).waitFor();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal((await byId(victim.user_id)).is_active, true, "Cancelar não pode desativar");

    await action(page, "Desativar", name).click();
    await dialog.getByRole("button", { name: "Desativar", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText("Membro desativado").first().waitFor();
    await inativos(page).check();
    await rowOf(page, name).getByText("Inativo", { exact: true }).waitFor();
    assert.equal((await byId(victim.user_id)).is_active, false);
    assert.equal(await statNumber(page, "Inativos"), before.inactive + 1);
    assert.equal(await statNumber(page, "Ativos"), before.active - 1);
    await shot("desativado", page);

    await action(page, "Reativar", name).click();
    await dialog.getByRole("heading", { name: "Reativar membro" }).waitFor();
    await dialog.getByRole("button", { name: "Reativar", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText("Membro reativado").first().waitFor();
    await rowOf(page, name).getByText("Ativo", { exact: true }).waitFor();
    assert.equal((await byId(victim.user_id)).is_active, true);
    assert.deepEqual(summary(await listMembers()), before);
  });

  test("celular (390 px) como administrador: cartões com ações e sem rolagem lateral", async () => {
    const m = await login(env.E2E_ADMIN_EMAIL!, env.E2E_ADMIN_PASSWORD!, { width: 390, height: 844 });
    await m.goto(`${BASE}/membros`);
    await m.getByRole("list", { name: "Membros" }).waitFor();
    await m.getByRole("button", { name: "Novo membro" }).first().waitFor();
    assert.ok((await m.getByRole("button", { name: /^Editar / }).count()) >= 2);
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `rolagem lateral de ${overflow}px`);
    await shot("admin-celular", m);
  });
});

describe("3. último administrador", () => {
  let page: Page;
  let other: Member; // o outro administrador efetivo da Empresa A
  before(async () => {
    page = await login(env.E2E_ADMIN_EMAIL!, env.E2E_ADMIN_PASSWORD!);
    other = original.find((m) => m.commercial_role === "admin" && m.is_active && m.has_access && m.user_id !== adminId)!;
    assert.ok(other, "o cenário precisa de um segundo administrador efetivo na Empresa A para ser reduzido a um só");
  });

  test("com 2 administradores o botão Desativar do outro está liberado", async () => {
    await setRole(other.user_id, "admin", other.job_title);
    await openMembers(page);
    assert.equal(await action(page, "Desativar", nameOf(other)).isDisabled(), false);
  });

  test("com 1 administrador efetivo: Desativar desabilitado com explicação e cargo travado", async () => {
    await setRole(other.user_id, "seller", other.job_title); // sobra só o admin do teste
    await openMembers(page);
    const me = nameOf(original.find((m) => m.user_id === adminId)!);
    const button = action(page, "Desativar", me);
    assert.equal(await button.isDisabled(), true, "Desativar do último admin deveria estar desabilitado");
    await rowOf(page, me).getByText(LAST_ADMIN).waitFor();
    await shot("ultimo-admin", page);

    await action(page, "Editar", me).click();
    const dialog = page.getByRole("dialog");
    assert.equal(await dialog.getByLabel("Cargo comercial").isDisabled(), true, "o cargo comercial do último admin deveria estar travado");
    await dialog.getByText(LAST_ADMIN).waitFor();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await dialog.waitFor({ state: "hidden" });
  });

  test("o banco também recusa (PT409, last_admin), sem passar pela tela", async () => {
    const off = await crm().rpc("set_member_active", { p_company_id: A, p_user_id: adminId, p_is_active: false });
    assert.equal(off.error?.code, "PT409");
    assert.equal(off.error?.hint, "last_admin");
    const down = await crm().rpc("update_member", { p_company_id: A, p_user_id: adminId, p_commercial_role: "seller", p_job_title: null });
    assert.equal(down.error?.code, "PT409");
    const direct = await crm().from("members").update({ is_active: false }).eq("company_id", A).eq("user_id", adminId).select("id");
    assert.ok(direct.error, "UPDATE direto em crm.members desativou o último admin");
    const del = await crm().from("members").delete().eq("company_id", A).eq("user_id", adminId).select("id");
    assert.ok(del.error || (del.data ?? []).length === 0, "DELETE direto removeu o último admin");
    assert.equal((await byId(adminId)).is_active, true);
    assert.equal((await byId(adminId)).commercial_role, "admin");
  });

  test("promover outro membro libera o botão do primeiro (pela tela)", async () => {
    await openMembers(page);
    const me = nameOf(original.find((m) => m.user_id === adminId)!);
    await action(page, "Editar", nameOf(other)).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Cargo comercial").selectOption("admin");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await dialog.waitFor({ state: "hidden" });
    await rowOf(page, nameOf(other)).getByText("Administrador").first().waitFor();
    await page.waitForFunction((label) => {
      const b = Array.from(document.querySelectorAll("button")).find((x) => x.getAttribute("aria-label") === label);
      return b !== undefined && !(b as HTMLButtonElement).disabled;
    }, `Desativar ${me}`);
    assert.equal((await byId(other.user_id)).commercial_role, "admin");
  });

  test("tela desatualizada: o banco recusa e a mensagem aparece dentro da janela", async () => {
    // A tela acha que há 2 administradores...
    await openMembers(page);
    const me = nameOf(original.find((m) => m.user_id === adminId)!);
    assert.equal(await action(page, "Desativar", me).isDisabled(), false);
    // ...mas outra pessoa já rebaixou o outro (acontece em outra aba ou computador).
    await setRole(other.user_id, "seller", other.job_title);
    await action(page, "Desativar", me).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Desativar", exact: true }).click();
    await dialog.getByRole("alert").filter({ hasText: LAST_ADMIN }).waitFor();
    await shot("ultimo-admin-recusado", page);
    assert.equal((await byId(adminId)).is_active, true, "o último admin foi desativado");
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await dialog.waitFor({ state: "hidden" });
    // Depois do erro a lista se atualiza e o botão trava.
    await page.waitForFunction((label) => {
      const b = Array.from(document.querySelectorAll("button")).find((x) => x.getAttribute("aria-label") === label);
      return b !== undefined && (b as HTMLButtonElement).disabled;
    }, `Desativar ${me}`);
    await setRole(other.user_id, "admin", other.job_title); // volta a 2 administradores
  });
});

describe("4. regras do funil e cards parados", () => {
  let admin: Page;
  let seller: Page;
  let oppId = "";
  let aging: { ageDays: number; patched: number };

  before(async () => {
    admin = await login(env.E2E_ADMIN_EMAIL!, env.E2E_ADMIN_PASSWORD!);
    seller = await login(env.E2E_EMAIL!, env.E2E_PASSWORD!);
    await crm().from("company_settings").delete().eq("company_id", A); // começa no padrão
  });

  test("padrão: 7 dias e as etapas de proposta marcadas; Salvar e Voltar ao padrão desabilitados", async () => {
    await admin.goto(`${BASE}/funil/configuracoes`);
    await admin.getByRole("heading", { name: "Regras do funil" }).waitFor();
    assert.equal(await admin.getByLabel("Dias sem mudar de etapa").inputValue(), "7");
    // As caixas nascem desmarcadas e são marcadas logo em seguida, quando as etapas chegam.
    await admin.getByRole("checkbox", { name: "Proposta em elaboração", checked: true }).waitFor();
    assert.equal(await admin.getByRole("checkbox", { name: "Proposta em elaboração" }).isChecked(), true);
    assert.equal(await admin.getByRole("checkbox", { name: "Proposta enviada" }).isChecked(), true);
    assert.equal(await admin.getByRole("checkbox", { name: "Negociação" }).isChecked(), false);
    assert.equal(await admin.getByRole("button", { name: "Salvar regras" }).isDisabled(), true);
    assert.equal(await admin.getByRole("button", { name: "Voltar ao padrão" }).isDisabled(), true);
    await admin.getByText("Esta empresa usa o padrão").waitFor();
    // Só etapas abertas aparecem como opção.
    assert.equal(await admin.getByRole("checkbox", { name: "Venda ganha" }).count(), 0);
    assert.equal(await admin.getByRole("checkbox", { name: "Venda perdida" }).count(), 0);
    await shot("regras-padrao", admin);
  });

  test("dias inválidos (0, 366, 7,5, vazio) não salvam e nada é gravado", async () => {
    await admin.goto(`${BASE}/funil/configuracoes`);
    const input = admin.getByLabel("Dias sem mudar de etapa");
    for (const bad of ["0", "366", "-1", "7.5", ""]) {
      await input.fill(bad);
      assert.equal(await admin.getByRole("button", { name: "Salvar regras" }).isDisabled(), true, `Salvar deveria estar desabilitado com "${bad}"`);
    }
    assert.equal((await settingsRow()).length, 0, "algo foi gravado com dias inválidos");
    // UX: quem digita um valor inválido deve ver o motivo (e não só o botão desabilitado).
    await input.fill("0");
    const explained = await admin.locator("#cfg-days").evaluate((el) => /365|inteiro/i.test(el.closest("form")?.querySelector("[role=alert], [id$=-error]")?.textContent ?? ""));
    // ACHADO conhecido (baixo, UX): o motivo só aparece depois de enviar o formulário, mas o botão Salvar já está desabilitado.
    if (!explained) console.log("ACHADO UX (baixo): dias inválidos não mostram mensagem; só o botão Salvar fica desabilitado.");
  });

  test("cria a oportunidade [E2E] que será usada nos testes de parada", async () => {
    await admin.goto(`${BASE}/funil`);
    await admin.getByRole("button", { name: "Nova oportunidade" }).first().click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByLabel("Nome completo / Razão social").fill(RUN);
    await dialog.getByLabel("Telefone").fill("(85) 99999-0505");
    await dialog.getByLabel("Cidade").fill("Fortaleza");
    await dialog.getByLabel("Tipo de projeto").selectOption({ label: "Usina solar 5 kWp (E2E Fase 05)" });
    await dialog.getByRole("button", { name: "Criar oportunidade" }).click();
    await dialog.waitFor({ state: "hidden" });
    const c = card(admin).first();
    await c.waitFor();
    oppId = (await c.getAttribute("data-opportunity-id"))!;
    assert.ok(oppId);
    aging = await fakeAging(admin);
  });

  test("com 7 dias (padrão) um card de 3 dias NÃO está parado; um de 8 dias está", async () => {
    aging.ageDays = 3;
    await openFunil(admin);
    assert.ok(aging.patched > 0, "a simulação de idade do card não foi aplicada");
    assert.equal(await card(admin).getByText(/Parada/).count(), 0, "card de 3 dias não pode estar parado com regra de 7");
    await admin.getByText("7+ dias sem mover").waitFor();

    aging.ageDays = 8;
    await openFunil(admin);
    await card(admin).getByText(/Parada/).waitFor();
    await admin.getByRole("radio", { name: "Paradas" }).click();
    await card(admin).waitFor();
    await shot("parado-8-dias", admin);
  });

  test("salvar 3 dias: o card de 3 dias passa a aparecer como parado (efeito real)", async () => {
    await admin.goto(`${BASE}/funil/configuracoes`);
    await saveRules(admin, "3");
    await admin.getByText("Esta empresa usa regras próprias").waitFor();
    assert.equal((await settingsRow())[0].stalled_days, 3);
    await admin.reload();
    // O campo nasce com o padrão e só depois recebe o valor salvo: espera antes de conferir.
    await admin.waitForFunction(() => (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value === "3");
    assert.equal(await admin.getByLabel("Dias sem mudar de etapa").inputValue(), "3");

    aging.ageDays = 3;
    // Volta ao funil pela própria tela (sem recarregar a página): a regra nova já vale.
    await admin.getByRole("link", { name: "Voltar ao funil" }).click();
    await abrirResumo(admin);
    await card(admin).first().waitFor();
    await admin.getByText("3+ dias sem mover").waitFor();
    await card(admin).getByText(/Parada/).waitFor();
    await admin.getByRole("radio", { name: "Paradas" }).click();
    await card(admin).waitFor();
    await shot("parado-3-dias", admin);
  });

  test("salvar 4 dias: o mesmo card de 3 dias deixa de ser parado", async () => {
    await admin.goto(`${BASE}/funil/configuracoes`);
    await saveRules(admin, "4");
    aging.ageDays = 3;
    await openFunil(admin);
    assert.equal(await card(admin).getByText(/Parada/).count(), 0);
    await admin.getByText("4+ dias sem mover").waitFor();
    await admin.getByRole("radio", { name: "Paradas" }).click();
    await card(admin).waitFor({ state: "detached" });
  });

  test("o vendedor enxerga a mesma regra da empresa (no negócio dele), sem o atalho de configurar", async () => {
    aging.ageDays = 3;
    await saveRulesViaApi(3);
    // Fase 05.1: o vendedor só vê os próprios negócios; o [E2E] passa a ser dele.
    const moved = await crm().from("opportunities").update({ owner_id: sellerId }).eq("id", oppId).select("id");
    assert.equal(moved.error, null, moved.error?.message);
    assert.equal(moved.data?.length, 1, "o responsável não foi alterado");
    const s = await fakeAging(seller);
    s.ageDays = 3;
    await seller.goto(`${BASE}/funil`);
    await abrirResumo(seller);
    await seller.locator('[data-testid="opportunity-card"]', { hasText: RUN }).first().waitFor();
    await seller.getByText("3+ dias sem mover").waitFor();
    await card(seller).getByText(/Parada/).waitFor();
    assert.equal(await seller.getByRole("link", { name: "Regras do funil" }).count(), 0, "o vendedor não deveria ver o atalho de configuração");
    await shot("vendedor-parado", seller);
  });

  test("marcar e desmarcar etapa na tela de regras não derruba a página e salva", async () => {
    const errors: string[] = [];
    const onErr = (e: Error) => errors.push(e.message);
    admin.on("pageerror", onErr);
    await openRules(admin, "3");
    await admin.getByRole("checkbox", { name: "Proposta enviada" }).click();
    await admin.waitForTimeout(500);
    admin.off("pageerror", onErr);
    assert.deepEqual(errors, [], "clicar no checkbox gerou erro de JavaScript");
    assert.equal(await admin.getByRole("heading", { name: "Regras do funil" }).count(), 1, "a página caiu (tela de erro) ao marcar/desmarcar uma etapa");
    assert.equal(await admin.getByRole("checkbox", { name: "Proposta enviada" }).isChecked(), false);
    await admin.getByRole("button", { name: "Salvar regras" }).click();
    await admin.getByText("Regras do funil salvas").first().waitFor();
    assert.deepEqual((await settingsRow())[0].proposal_stage_keys, ["proposal_drafting"]);
  });

  test("propostas pendentes: o filtro segue as etapas configuradas (regra gravada pela API)", async () => {
    await saveRulesViaApi(3, ["proposal_drafting", "proposal_sent"]);
    // Move o card para "Proposta enviada" pelo menu do card.
    await openFunil(admin);
    await card(admin).getByRole("button", { name: /Ações de/ }).click();
    await admin.getByRole("menuitem", { name: "Proposta enviada" }).click();
    const dialog = admin.getByRole("dialog");
    await dialog.getByRole("button", { name: "Mover", exact: true }).click();
    await dialog.waitFor({ state: "hidden" });
    await admin.locator('[data-testid="kanban-column"]', { has: admin.getByRole("heading", { name: "Proposta enviada", exact: true }) })
      .locator('[data-testid="opportunity-card"]', { hasText: RUN }).waitFor();

    await admin.getByRole("radio", { name: "Propostas pendentes" }).click();
    await card(admin).waitFor();

    // Só "Proposta em elaboração" conta: o card em "Proposta enviada" sai do filtro.
    await saveRulesViaApi(3, ["proposal_drafting"]);
    await openFunil(admin);
    await admin.getByRole("radio", { name: "Propostas pendentes" }).click();
    await card(admin).waitFor({ state: "detached" });
    await openRules(admin, "3");
    assert.equal(await admin.getByRole("checkbox", { name: "Proposta enviada" }).isChecked(), false);
    assert.equal(await admin.getByRole("checkbox", { name: "Proposta em elaboração" }).isChecked(), true);

    // Nenhuma etapa marcada: filtro vazio e aviso na tela.
    await saveRulesViaApi(3, []);
    await openRules(admin, "3");
    await admin.getByText("Nenhuma etapa marcada").waitFor();
    await openFunil(admin);
    await admin.getByRole("radio", { name: "Propostas pendentes" }).click();
    await card(admin).waitFor({ state: "detached" });
  });

  test("Voltar ao padrão apaga as regras e o funil volta a 7 dias e às duas etapas", async () => {
    await admin.goto(`${BASE}/funil/configuracoes`);
    await admin.getByRole("button", { name: "Voltar ao padrão" }).click();
    await admin.getByText("Regras voltaram ao padrão").first().waitFor();
    assert.equal((await settingsRow()).length, 0, "a linha de regras deveria ter sido apagada");
    // O aviso de sucesso aparece antes de a releitura terminar: espera o campo atualizar.
    await admin.waitForFunction(() => (document.querySelector("#cfg-days") as HTMLInputElement | null)?.value === "7");
    assert.equal(await admin.getByLabel("Dias sem mudar de etapa").inputValue(), "7");
    assert.equal(await admin.getByRole("checkbox", { name: "Proposta enviada" }).isChecked(), true);
    assert.equal(await admin.getByRole("checkbox", { name: "Proposta em elaboração" }).isChecked(), true);
    aging.ageDays = 3;
    await openFunil(admin);
    await admin.getByText("7+ dias sem mover").waitFor();
    assert.equal(await card(admin).getByText(/Parada/).count(), 0);
    await admin.getByRole("radio", { name: "Propostas pendentes" }).click();
    await card(admin).waitFor();
  });

  test("arquivar a oportunidade [E2E] pela tela (histórico preservado)", async () => {
    await openFunil(admin);
    await admin.getByLabel("Pesquisar oportunidades").fill(RUN);
    await card(admin).first().click();
    const sheet = admin.getByRole("dialog");
    await sheet.getByRole("button", { name: "Arquivar" }).click();
    await admin.getByRole("dialog", { name: "Arquivar oportunidade?" }).getByRole("button", { name: "Arquivar" }).click();
    await card(admin).waitFor({ state: "detached" });
  });
});

async function saveRulesViaApi(days: number, keys: string[] = ["proposal_drafting", "proposal_sent"]) {
  const r = await crm().from("company_settings").upsert({ company_id: A, stalled_days: days, proposal_stage_keys: keys }, { onConflict: "company_id" });
  assert.equal(r.error, null, r.error?.message);
}
