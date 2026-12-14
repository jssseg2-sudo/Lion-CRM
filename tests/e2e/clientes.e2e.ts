/**
 * Teste de ponta a ponta (Playwright) do módulo Clientes contra o Supabase de
 * DESENVOLVIMENTO, com login real e o app rodando em `npm run dev`.
 *
 * - Recusa rodar se a URL do Supabase não for a do projeto de dev.
 * - Registros com o prefixo "[E2E]". O cliente com oportunidade fica
 *   arquivado no fim; o cliente sem oportunidade é excluído pelo admin.
 *
 * Execução:  npm run dev  (em outro terminal)  e  npm run test:e2e
 * Credenciais em .env.e2e.local: E2E_EMAIL/E2E_PASSWORD (vendedor) e,
 * para o teste de exclusão, E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD (admin comercial).
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { arquivarDaExecucao } from "./limpeza";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
if (!env.E2E_EMAIL || !env.E2E_PASSWORD) throw new Error("Defina E2E_EMAIL e E2E_PASSWORD em .env.e2e.local");
if (!env.CRM_DEV_PROJECT_REF || !(env.VITE_SUPABASE_URL ?? "").includes(env.CRM_DEV_PROJECT_REF) || (env.VITE_SUPABASE_URL ?? "").includes("egwhcudzvuiymgeqxaph")) {
  throw new Error("Recusado: o E2E só roda contra o projeto Supabase de desenvolvimento.");
}

const TAG = `e2e${Math.random().toString(36).slice(2, 8)}`;
const RUN = `[E2E] Cliente ${new Date().toISOString().slice(0, 16).replace("T", " ")} ${TAG}`;

/** CPF válido aleatório (evita colidir com execuções anteriores). */
function randomCpf() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  if (new Set(n).size === 1) n[0] = (n[0] + 1) % 10;
  const dv = (len: number) => {
    const s = n.slice(0, len).reduce((acc, d, i) => acc + d * (len + 1 - i), 0);
    const r = (s * 10) % 11;
    return r === 10 ? 0 : r;
  };
  n.push(dv(9));
  n.push(dv(10));
  return n.join("");
}
const CPF = randomCpf();
const PHONE = `859${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

let browser: Browser;
let context: BrowserContext;
let page: Page;
let clientUrl = "";

async function shot(name: string, p: Page = page) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: false });
}

async function login(p: Page, email: string, password: string) {
  await p.goto(`${BASE}/entrar`);
  await p.getByLabel("E-mail").fill(email);
  await p.getByLabel("Senha").fill(password);
  await p.getByRole("button", { name: "Entrar" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}

before(async () => {
  browser = await chromium.launch();
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "pt-BR", timezoneId: "America/Fortaleza", deviceScaleFactor: 2 });
  page = await context.newPage();
  // Aquecimento: na primeira abertura o `npm run dev` ainda está compilando as
  // telas (cerca de 10 s a mais), o que estourava o limite de 15 s em cascata.
  page.setDefaultTimeout(90_000);
  await login(page, env.E2E_EMAIL!, env.E2E_PASSWORD!);
  await page.goto(`${BASE}/clientes`);
  await page.getByRole("heading", { name: "Cadastro de clientes" }).waitFor();
  await page.goto(`${BASE}/`);
  await page.getByRole("link", { name: "Clientes" }).first().waitFor();
  page.setDefaultTimeout(15_000);
});

after(async () => {
  await browser?.close();
  // Todo nome criado aqui leva a TAG: arquiva o que sobrar, mesmo que um teste tenha falhado.
  await arquivarDaExecucao(TAG);
});

test("lista de clientes abre pela barra lateral", async () => {
  await page.getByRole("link", { name: "Clientes" }).first().click();
  await page.waitForURL(/\/clientes$/);
  await page.getByRole("heading", { name: "Cadastro de clientes" }).waitFor();
  await page.getByRole("searchbox", { name: "Pesquisar clientes" }).waitFor();
  await shot("01-lista");
});

test("cadastro valida CPF, telefone e e-mail antes de salvar", async () => {
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome completo").fill(RUN);
  await dialog.getByLabel("CPF").fill("52998224724");
  await dialog.getByLabel("Telefone principal").fill("1234");
  await dialog.getByLabel("E-mail").fill("sem-arroba");
  await dialog.getByRole("button", { name: "Cadastrar cliente" }).click();
  await dialog.getByText("CPF inválido. Confira os 11 dígitos.").waitFor();
  await dialog.getByText("Use DDD + número (10 a 13 dígitos).").waitFor();
  await dialog.getByText("E-mail inválido.").waitFor();
  await shot("02-validacoes");
});

test("cadastra cliente completo com máscaras e abre a ficha", async () => {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("CPF").fill(CPF);
  assert.match(await dialog.getByLabel("CPF").inputValue(), /^\d{3}\.\d{3}\.\d{3}-\d{2}$/);
  await dialog.getByLabel("Telefone principal").fill(PHONE);
  assert.match(await dialog.getByLabel("Telefone principal").inputValue(), /^\(85\) 9\d{4}-\d{4}$/);
  await dialog.getByLabel("E-mail").fill("e2e.cliente@example.com");
  await dialog.getByLabel("CEP").fill("60000123");
  await dialog.getByLabel("Endereço").fill("Rua do Teste");
  await dialog.getByLabel("Número").fill("100");
  await dialog.getByLabel("Bairro").fill("Centro");
  await dialog.getByLabel("Cidade").fill("Fortaleza");
  await dialog.getByLabel("Estado").selectOption("CE");
  await dialog.getByLabel("Observações").fill("Cadastro criado pelo teste E2E");
  await shot("03-cadastro-preenchido");
  await dialog.getByRole("button", { name: "Cadastrar cliente" }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.waitForURL(/\/clientes\/[0-9a-f-]{36}$/);
  clientUrl = page.url();
  await page.getByRole("heading", { name: RUN }).waitFor();
  await page.getByText("60000-123").waitFor();
  await page.getByText("Rua do Teste, 100 · Centro · Fortaleza/CE").waitFor();
  await shot("04-ficha");
});

test("mesmo CPF bloqueia e mesmo telefone avisa duplicidade", async () => {
  await page.goto(`${BASE}/clientes`);
  await page.getByRole("button", { name: "Novo cliente" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nome completo").fill(`[E2E] Tentativa duplicada ${TAG}`);
  await dialog.getByLabel("Telefone principal").fill(PHONE);
  const warning = dialog.getByRole("region", { name: "Possíveis duplicidades" });
  await warning.getByText(RUN).waitFor();
  await warning.getByText("mesmo telefone/WhatsApp", { exact: false }).waitFor();
  await dialog.getByLabel("CPF").fill(CPF);
  await warning.getByText("Este CPF/CNPJ já pertence a um cliente ativo", { exact: false }).waitFor();
  await shot("05-duplicidade");
  await dialog.getByRole("button", { name: "Cadastrar cliente" }).click();
  await dialog.getByText("Já existe um cliente ativo com este CPF/CNPJ.").waitFor();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await dialog.waitFor({ state: "hidden" });
});

test("pesquisa encontra por nome e por CPF", async () => {
  const search = page.getByRole("searchbox", { name: "Pesquisar clientes" });
  await search.fill(TAG);
  await page.waitForURL((u) => u.searchParams.get("q") === TAG);
  await page.getByRole("table", { name: "Clientes" }).getByRole("link", { name: RUN }).waitFor();
  await search.fill(CPF.slice(0, 6));
  await page.waitForURL((u) => u.searchParams.get("q") === CPF.slice(0, 6));
  await page.getByRole("table", { name: "Clientes" }).getByRole("link", { name: RUN }).waitFor();
  await search.fill("zzzz-inexistente-zzzz");
  await page.getByText("Nenhum cliente encontrado").waitFor();
  await search.fill("");
});

test("editar registra a alteração no histórico", async () => {
  await page.goto(clientUrl);
  await page.getByRole("button", { name: "Editar" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Cidade").fill("Caucaia");
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByText("Rua do Teste, 100 · Centro · Caucaia/CE").waitFor();
  await page.getByRole("tab", { name: "Histórico" }).click();
  const history = page.getByRole("list", { name: "Histórico do cliente" });
  await history.getByText("Alterou cidade").waitFor();
  await history.getByText("Cliente criado").waitFor();
  await shot("06-historico");
});

test("observação do cliente fica registrada", async () => {
  await page.getByRole("tab", { name: "Observações" }).click();
  await page.getByLabel("Nova observação").fill("Prefere contato pelo WhatsApp (E2E)");
  await page.getByRole("button", { name: "Adicionar observação" }).click();
  await page.getByText("Prefere contato pelo WhatsApp (E2E)").waitFor();
});

test("nova oportunidade a partir da ficha já vem com o cliente e abre no funil", async () => {
  await page.getByRole("button", { name: "Nova oportunidade" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(RUN).waitFor();
  await dialog.getByLabel("Título").fill(`${RUN} · Usina`);
  await dialog.getByLabel("Valor estimado (R$)").fill("30.000,00");
  await dialog.getByRole("button", { name: "Criar oportunidade" }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("tab", { name: /Oportunidades \(1\)/ }).click();
  const link = page.getByRole("link", { name: `Abrir ${RUN} · Usina no funil` });
  await link.waitFor();
  await shot("07-oportunidades-do-cliente");
  await link.click();
  await page.waitForURL(/\/funil\?oportunidade=/);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("heading", { name: RUN }).waitFor();
  await shot("08-funil-painel");
  await sheet.getByRole("link", { name: "Ficha do cliente" }).waitFor();
  // Limpeza do funil: a oportunidade de teste sai do Kanban (continua ligada ao cliente).
  await sheet.getByRole("button", { name: "Arquivar" }).click();
  const confirm = page.getByRole("dialog", { name: "Arquivar oportunidade?" });
  await confirm.getByRole("button", { name: "Arquivar" }).click();
  await confirm.waitFor({ state: "hidden" });
  await page.getByText("Oportunidade arquivada").first().waitFor();
  await page.goto(clientUrl);
  await page.getByRole("tab", { name: /Oportunidades \(1\)/ }).click();
  await page.getByText("· arquivada", { exact: false }).waitFor();
});

test("vendedor não vê excluir; arquivar e restaurar funcionam", async () => {
  await page.getByRole("button", { name: "Mais ações" }).click();
  assert.equal(await page.getByRole("menuitem", { name: "Excluir cliente" }).count(), 0);
  await page.getByRole("menuitem", { name: "Arquivar cliente" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Arquivar" }).click();
  await page.getByText("Arquivado", { exact: true }).first().waitFor();
  await page.goto(`${BASE}/clientes?status=arquivados&q=${TAG}`);
  await page.getByRole("table", { name: "Clientes" }).getByRole("link", { name: RUN }).click();
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("menuitem", { name: "Restaurar cliente" }).click();
  await page.getByRole("button", { name: "Nova oportunidade" }).waitFor();
});

test("celular: lista em cartões", async () => {
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(`${BASE}/clientes?q=${TAG}`);
  await mobile.getByRole("list", { name: "Clientes" }).getByText(RUN).waitFor();
  await shot("09-celular", mobile);
  await mobile.close();
});

test("admin: não exclui cliente com oportunidade e exclui cliente sem oportunidade", { skip: !env.E2E_ADMIN_EMAIL || !env.E2E_ADMIN_PASSWORD }, async () => {
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "pt-BR", timezoneId: "America/Fortaleza" });
  const admin = await adminCtx.newPage();
  admin.setDefaultTimeout(15_000);
  await login(admin, env.E2E_ADMIN_EMAIL!, env.E2E_ADMIN_PASSWORD!);

  // Com oportunidade: o diálogo explica e oferece arquivar.
  await admin.goto(clientUrl);
  await admin.getByRole("button", { name: "Mais ações" }).click();
  await admin.getByRole("menuitem", { name: "Excluir cliente" }).click();
  await admin.getByRole("dialog").getByText("não pode ser excluído", { exact: false }).waitFor();
  await shot("10-excluir-bloqueado", admin);
  await admin.getByRole("dialog").getByRole("button", { name: "Arquivar" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Arquivar" }).click();
  await admin.getByText("Arquivado", { exact: true }).first().waitFor();

  // Sem oportunidade: exclui de verdade.
  const temp = `[E2E] Excluir ${TAG}`;
  await admin.goto(`${BASE}/clientes`);
  await admin.getByRole("button", { name: "Novo cliente" }).click();
  await admin.getByRole("dialog").getByLabel("Nome completo").fill(temp);
  await admin.getByRole("dialog").getByRole("button", { name: "Cadastrar cliente" }).click();
  await admin.waitForURL(/\/clientes\/[0-9a-f-]{36}$/);
  const tempUrl = admin.url();
  await admin.getByRole("button", { name: "Mais ações" }).click();
  await admin.getByRole("menuitem", { name: "Excluir cliente" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Excluir" }).click();
  await admin.waitForURL(/\/clientes$/);
  await admin.goto(tempUrl);
  await admin.getByText("Cliente não encontrado").waitFor();
  await adminCtx.close();
});

test("limpeza: cliente de teste fica arquivado", async () => {
  await page.goto(clientUrl);
  await page.getByRole("heading", { name: RUN }).waitFor();
  if (await page.getByText("Arquivado", { exact: true }).count()) return;
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("menuitem", { name: "Arquivar cliente" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Arquivar" }).click();
  await page.getByText("Arquivado", { exact: true }).first().waitFor();
});
