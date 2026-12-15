/**
 * Fase 08d (Frontend): Configurações, parte 1 — Minha conta, Empresa, Listas do
 * funil, o menu das 15 seções e o cadastro do negócio usando as listas, no
 * Supabase de DESENVOLVIMENTO.
 *
 * Com o `npm run dev` aberto:
 *   node --env-file=../Lion-CRM/.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/configuracoes.e2e.ts
 * (E2E_SCREENSHOTS=<pasta> salva capturas.)
 *
 * Nada é apagado pelas listas (regra do produto): os itens de teste nascem com
 * "[E2E]" no nome e terminam desativados. O perfil da empresa volta em branco.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { adminA, COMPANY_A as A, crm, signIn, type Row, type Session } from "./fase051-contas.ts";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = env.E2E_SCREENSHOTS ?? "";
const RUN = `f08d-${Date.now().toString(36)}`;

let browser: Browser;
let admin: Session;
let seller: Session;

const ok = <T = Row>(r: { data: unknown; error: { message: string } | null }) => {
  assert.equal(r.error, null, r.error?.message);
  return r.data as T;
};

const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

const fitsWidth = async (page: Page) =>
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "a página rola de lado");

/** Abre a tela já com a sessão pedida (o login é feito uma vez por contexto). */
async function withPage(who: Session, path: string, width: number, run: (page: Page) => Promise<void>) {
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

const nav = (page: Page) => page.getByRole("navigation", { name: "Seções de Configurações" });

const items = async (kind: "lead_sources" | "loss_reasons" | "project_types") => {
  const columns = kind === "lead_sources" ? "id,name,is_active" : "id,name,is_active,is_other";
  return ok<Row[]>(await crm(admin).from(kind).select(columns).eq("company_id", A).like("name", "[E2E]%"));
};

/** Perfil em branco: o formulário da Empresa começa como numa empresa nova. */
const clearProfile = async () => ok(await crm(admin).from("company_profiles").upsert({
  company_id: A, legal_name: null, cnpj: null, postal_code: null, street: null, street_number: null,
  complement: null, district: null, city: null, phone: null, email: null, website: null,
  instagram: null, facebook: null, linkedin: null, youtube: null, logo_path: null,
}, { onConflict: "company_id" }));

before(async () => {
  admin = await adminA();
  seller = await signIn(env.E2E_EMAIL!, env.E2E_PASSWORD!);
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  if (!admin) return;
  // As listas não têm DELETE (regra do produto): deixa tudo desativado.
  for (const kind of ["lead_sources", "loss_reasons", "project_types"] as const) {
    for (const item of await items(kind)) {
      ok(await crm(admin).from(kind).update({ is_active: false }).eq("id", item.id as string));
    }
  }
  // O perfil da empresa fica em branco, como estava antes da fase.
  await clearProfile();
  const logo = ok<Row[]>(await crm(admin).from("company_profiles").select("logo_path").eq("company_id", A))[0];
  assert.equal(logo.logo_path, null, "a logo de teste ficou gravada");
});

test("administrador: menu com as 15 seções, 4 delas \"Em breve\", abre em Minha conta", async () => {
  await withPage(admin, "/configuracoes", 1366, async (page) => {
    await page.waitForURL((u) => u.pathname === "/configuracoes/minha-conta");
    await page.getByRole("heading", { name: "Configurações", level: 2 }).waitFor();
    assert.equal(await nav(page).locator("a, [aria-disabled=true]").count(), 15);
    assert.equal(await nav(page).getByText("Em breve", { exact: true }).count(), 4);
    for (const name of ["Propostas", "Contratos", "Lojas", "Integrações"]) await nav(page).getByText(new RegExp(`^${name}`)).waitFor();
    assert.equal(await nav(page).getByRole("link", { name: "Minha conta" }).count(), 1);
    assert.equal(await page.getByRole("heading", { name: "Seus dados" }).count(), 1);
    await shot(page, "08d-menu-15-secoes");
    await page.goto(`${BASE}/configuracoes/fluxos`);
    await page.getByRole("heading", { name: "Fluxos do funil" }).waitFor();
    await shot(page, "08d-fluxos-desktop");
  });
});

test("vendedor: só Minha conta no menu e nenhum formulário da gestão", async () => {
  await withPage(seller, "/configuracoes/empresa", 1366, async (page) => {
    await page.getByText("Só o administrador muda os dados da empresa").waitFor();
    assert.equal(await nav(page).getByRole("link").count(), 1);
    await nav(page).getByRole("link", { name: "Minha conta" }).waitFor();
    await page.goto(`${BASE}/configuracoes/fluxos`);
    await page.getByText("Só gerentes e administradores configuram o funil").waitFor();
    await page.goto(`${BASE}/configuracoes/listas`);
    await page.getByText("Só gerentes e administradores mexem nas listas").waitFor();
    await shot(page, "08d-vendedor-empresa-bloqueada");
  });
});

test("celular 360 px: a seção se troca pelo seletor, sem rolagem lateral", async () => {
  await withPage(admin, "/configuracoes", 360, async (page) => {
    await page.getByRole("heading", { name: "Configurações", level: 2 }).waitFor();
    const select = page.getByLabel("Seção de Configurações");
    await select.selectOption({ label: "Listas do funil" });
    await page.waitForURL((u) => u.pathname === "/configuracoes/listas");
    await page.getByRole("tab", { name: "Motivos de perda" }).waitFor();
    await fitsWidth(page);
    await shot(page, "08d-celular-listas");
    await select.selectOption({ label: "Empresa" });
    await page.getByRole("heading", { name: "Logo" }).waitFor();
    await fitsWidth(page);
    await shot(page, "08d-celular-empresa");
    await select.selectOption({ label: "Fluxos do funil" });
    await page.getByRole("heading", { name: "Fluxos do funil" }).waitFor();
    await fitsWidth(page);
    await shot(page, "08d-celular-fluxos");
  });
});

test("Minha conta: nome salvo no banco e o e-mail não muda", async () => {
  const original = ok<Row[]>(await crm(admin).rpc("my_account", { p_company_id: A }))[0];
  const novo = `${original.full_name as string} (E2E)`;
  await withPage(admin, "/configuracoes/minha-conta", 360, async (page) => {
    const name = page.getByLabel("Nome completo");
    await name.waitFor();
    await name.fill(novo);
    await page.getByRole("button", { name: "Salvar nome" }).click();
    await page.getByText("Nome salvo").first().waitFor();
    await page.reload();
    await name.waitFor();
    assert.equal(await name.inputValue(), novo);
    assert.equal(await page.getByLabel("E-mail de entrada").count(), 0, "o e-mail virou campo de edição");
    await page.getByText(original.email as string, { exact: false }).first().waitFor();
    await fitsWidth(page);
    await shot(page, "08d-minha-conta-360");
  });
  const after = ok<Row[]>(await crm(admin).rpc("my_account", { p_company_id: A }))[0];
  assert.equal(after.full_name, novo);
  assert.equal(after.email, original.email);
  // Devolve o nome como estava.
  await withPage(admin, "/configuracoes/minha-conta", 1366, async (page) => {
    const name = page.getByLabel("Nome completo");
    await name.waitFor();
    await name.fill(original.full_name as string);
    await page.getByRole("button", { name: "Salvar nome" }).click();
    await page.getByText("Nome salvo").first().waitFor();
  });
  assert.equal(ok<Row[]>(await crm(admin).rpc("my_account", { p_company_id: A }))[0].full_name, original.full_name);
});

test("Empresa: erro de CNPJ no campo, dados salvos, logo entra e sai, fuso só aparece", async () => {
  await clearProfile();
  await withPage(admin, "/configuracoes/empresa", 1366, async (page) => {
    await page.getByRole("heading", { name: "Logo" }).waitFor();
    // Fuso: só leitura, sem campo.
    await page.getByText(/America\/Fortaleza/).waitFor();
    assert.equal(await page.getByLabel("Fuso horário").count(), 0);

    // CNPJ inválido: o banco recusa e o aviso fica no campo.
    await page.getByLabel("CNPJ").fill("11.111.111/1111-11");
    await page.getByRole("button", { name: "Salvar dados da empresa" }).click();
    await page.getByText("CNPJ inválido").waitFor();
    assert.equal(await page.getByLabel("CNPJ").getAttribute("aria-invalid"), "true");

    await page.getByLabel("Razão social").fill("Lion Engenharia (E2E)");
    await page.getByLabel("CNPJ").fill("12.345.678/0001-95");
    await page.getByLabel("Telefone").fill("8532221234");
    await page.getByLabel("E-mail").fill("contato@lionengenharia.com.br");
    await page.getByLabel("Cidade").fill("Fortaleza");
    await page.getByRole("button", { name: "Salvar dados da empresa" }).click();
    await page.getByText("Dados da empresa salvos").first().waitFor();

    // Logo: PNG de 1 px direto no input escondido.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    await page.setInputFiles("#company-logo", { name: "logo.png", mimeType: "image/png", buffer: png });
    await page.getByText("Logo atualizada").first().waitFor();
    await page.locator('img[alt="Logo da Empresa Teste A (DEV)"]').waitFor();
    const saved = ok<Row[]>(await crm(admin).from("company_profiles").select("logo_path,legal_name,cnpj,phone").eq("company_id", A))[0];
    assert.match(saved.logo_path as string, new RegExp(`^${A}/logo-\\d+\\.png$`));
    assert.equal(saved.cnpj, "12345678000195");
    assert.equal(saved.phone, "8532221234");
    await shot(page, "08d-empresa-com-logo");

    await page.getByRole("button", { name: "Remover" }).click();
    await page.getByText("Logo removida").first().waitFor();
    await page.getByText("Sem logo").waitFor();
    const cleaned = ok<Row[]>(await crm(admin).from("company_profiles").select("logo_path").eq("company_id", A))[0];
    assert.equal(cleaned.logo_path, null);
  });
});

test("Listas: inclui, renomeia, desativa e reativa; \"Outro\" fica do sistema", async () => {
  await withPage(admin, "/configuracoes/listas", 360, async (page) => {
    await page.getByRole("heading", { name: "Listas do funil" }).waitFor();
    const list = page.getByRole("list", { name: "Origens do lead" });
    const nome = `[E2E] ${RUN}`;

    await page.getByLabel("Novo item").fill(nome);
    await page.getByRole("button", { name: "Incluir" }).click();
    await page.getByText("Item incluído").first().waitFor();
    await list.getByText(nome, { exact: true }).waitFor();
    await fitsWidth(page);
    await shot(page, "08d-listas-origens-360");

    await page.getByRole("button", { name: `Editar ${nome}` }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nome").fill(`${nome} renomeado`);
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await page.getByText("Item atualizado").first().waitFor();
    await list.getByText(`${nome} renomeado`, { exact: true }).waitFor();

    await page.getByRole("button", { name: `Desativar ${nome} renomeado` }).click();
    await page.getByText("Item desativado").first().waitFor();
    const linha = list.locator("li").filter({ hasText: `${nome} renomeado` });
    await linha.getByText("Desativado", { exact: true }).waitFor();
    await page.getByRole("button", { name: `Reativar ${nome} renomeado` }).click();
    await page.getByText("Item reativado").first().waitFor();
    await linha.getByText("Desativado", { exact: true }).waitFor({ state: "detached" });

    // Motivos de perda: o "Outro" não se edita nem se desativa e aceita categoria.
    await page.getByRole("tab", { name: "Motivos de perda" }).click();
    const motivos = page.getByRole("list", { name: "Motivos de perda" });
    const outro = motivos.locator("li").filter({ hasText: "Aceita texto livre" });
    await outro.getByText("Outro", { exact: true }).first().waitFor();
    await outro.getByText("Do sistema").waitFor();
    assert.equal(await outro.getByRole("button").count(), 0, "o \"Outro\" ganhou botão");
    await page.getByLabel("Novo item").fill(`[E2E] ${RUN} motivo`);
    await page.getByLabel("Categoria").selectOption({ label: "Preço" });
    await page.getByRole("button", { name: "Incluir" }).click();
    await page.getByText("Item incluído").first().waitFor();
    const motivo = motivos.locator("li").filter({ hasText: `[E2E] ${RUN} motivo` });
    await motivo.waitFor();
    await motivo.getByText("Preço", { exact: true }).waitFor();
    await shot(page, "08d-listas-motivos-360");

    // Tipos de projeto: o "Outro" também fica protegido.
    await page.getByRole("tab", { name: "Tipos de projeto" }).click();
    const tipos = page.getByRole("list", { name: "Tipos de projeto" });
    const outroTipo = tipos.locator("li").filter({ hasText: "Aceita texto livre" });
    await outroTipo.getByText("Outro", { exact: true }).first().waitFor();
    assert.equal(await outroTipo.getByRole("button").count(), 0, "o \"Outro\" do tipo ganhou botão");
    await page.getByLabel("Novo item").fill(`[E2E] ${RUN} tipo`);
    await page.getByRole("button", { name: "Incluir" }).click();
    await page.getByText("Item incluído").first().waitFor();
    await tipos.getByText(`[E2E] ${RUN} tipo`, { exact: true }).waitFor();
    await fitWidthSafe(page);

    // O banco guarda tudo.
    const origens = await items("lead_sources");
    assert.ok(origens.some((o) => o.name === `${nome} renomeado` && o.is_active === true));
    assert.ok((await items("loss_reasons")).some((m) => m.name === `[E2E] ${RUN} motivo`));
    assert.ok((await items("project_types")).some((t) => t.name === `[E2E] ${RUN} tipo`));
  });
});

const fitWidthSafe = async (page: Page) => {
  // A aba "Tipos de projeto" tem nomes longos; a lista pode rolar dentro dela, a página não.
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "a página rola de lado");
};

test("cadastro do negócio: o tipo de projeto é uma lista, com o \"Outro\" pedindo o texto", async () => {
  await withPage(admin, "/funil", 360, async (page) => {
    await page.getByRole("button", { name: /Nova oportunidade/ }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    const type = dialog.getByLabel("Tipo de projeto");
    await type.waitFor();
    const tag = await type.evaluate((el) => el.tagName.toLowerCase());
    assert.equal(tag, "select", "o tipo de projeto virou texto livre");
    await type.selectOption({ label: "Outro" });
    await dialog.getByLabel("Descreva o tipo").waitFor();
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await dialog.waitFor({ state: "detached" });
    await shot(page, "08d-nova-oportunidade-tipo-lista");
  });
});
