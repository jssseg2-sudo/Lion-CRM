/**
 * Fase 05.1 pelas TELAS, com login real dos quatro cargos no Supabase de
 * DESENVOLVIMENTO: admin cria vendedor, primeiro acesso, o que cada um vê,
 * transferência de negócio, limites do gerente, desativar/reativar e nova
 * senha provisória. Confere também vazamento da senha (URL, storage, console)
 * e 360 px sem rolagem horizontal, no claro e no escuro.
 *
 * As senhas ficam só na memória; capturas escondem a senha provisória.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { account, adminA, COMPANY_A as A, crm, excluir, listMembers, strongPassword, type Account, type Row, type Session } from "./fase051-contas.ts";
import { abrirResumo } from "./funil-tela.ts";

const env = process.env;
const BASE = env.E2E_BASE_URL ?? "http://localhost:3100";
const SHOTS = `${env.E2E_SCREENSHOTS ?? "capturas"}/fase-05.1-qa`;
const RUN = Date.now().toString(36);
const NAME = `E2E Vendedor Tela ${RUN}`;
const EMAIL = `e2e-f051-qa-ui-${RUN}@example.com`;
const CLIENT_NEW = `[E2E] F051 Cliente Novo ${RUN}`;
const CLIENT_B = `[E2E] F051 Cliente do B ${RUN}`;
const TASK_OPEN = `[E2E] tarefa aberta ${RUN}`;
const TASK_SUP = `[E2E] tarefa do supervisor ${RUN}`;

let browser: Browser;
let admin: Session;
let manager: Account, supervisor: Account, sellerB: Account;
let newSeller: { id: string; memberId: string; password: string };
const secrets: string[] = [];
const consoleLines: string[] = [];
const urls: string[] = [];
const pageErrors: string[] = [];
const overflows: string[] = [];

async function open(opts: { width?: number; height?: number; theme?: "light" | "dark" } = {}) {
  const context = await browser.newContext({
    viewport: { width: opts.width ?? 1440, height: opts.height ?? 900 },
    colorScheme: opts.theme ?? "light",
    locale: "pt-BR",
  });
  // O app começa no claro; o escuro é uma escolha guardada no navegador.
  if (opts.theme) await context.addInitScript((t) => localStorage.setItem("lion-crm-theme", t), opts.theme);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.on("console", (m) => consoleLines.push(m.text()));
  page.on("pageerror", (e) => pageErrors.push(e.message));
  page.on("request", (r) => urls.push(r.url()));
  return page;
}

/** Com a senha na tela, Esc, clique fora e botão X não podem descartá-la. */
async function assertOnlyConfirmCloses(page: Page, title: string) {
  const d = dialog(page, title);
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  assert.equal(await page.getByTestId("temporary-password").count(), 1, `${title}: Esc ou clique fora descartou a senha`);
  const buttons = (await d.getByRole("button").allInnerTexts()).map((t) => t.trim());
  assert.ok(buttons.includes("Já anotei, fechar"), `${title}: botões ${buttons.join(" | ")}`);
  assert.equal(await d.getByRole("button", { name: "Fechar", exact: true }).count(), 0, `${title}: ainda há o botão X`);
}

async function login(page: Page, email: string, password: string) {
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}

const storageOf = (page: Page) =>
  page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), document.cookie, location.href]));
const card = (page: Page, client: string) => page.locator('[data-testid="opportunity-card"]').filter({ hasText: client });
const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });
const dialog = (page: Page, title: string) => page.getByRole("dialog").filter({ hasText: title });
const heading = (page: Page, name: string) => page.getByRole("heading", { name });

async function funnel(page: Page) {
  await page.goto(`${BASE}/funil`);
  await abrirResumo(page);
  await page.waitForLoadState("networkidle");
}

async function members(page: Page) {
  await page.goto(`${BASE}/membros`);
  await heading(page, "Equipe comercial").waitFor();
  await page.waitForLoadState("networkidle");
}

async function newOpportunity(page: Page, client: string) {
  await page.getByRole("button", { name: /Nova oportunidade|Cadastrar a primeira/ }).first().click();
  await page.getByLabel("Nome completo / Razão social").fill(client);
  await page.getByLabel("Telefone").fill("85988887777");
  await page.getByRole("button", { name: "Criar oportunidade" }).click();
  await card(page, client).waitFor();
}

async function addTask(page: Page, title: string) {
  await page.getByRole("tab", { name: "Atividades" }).click();
  await page.locator("#act-title").fill(title);
  await page.getByRole("button", { name: "Criar atividade" }).click();
  await page.getByRole("region", { name: "Atividades pendentes" }).getByText(title).waitFor();
}

const ownerOfTask = async (title: string) => {
  const { data } = await crm(admin).from("activities").select("owner_id").eq("title", title).single();
  return (data as Row | null)?.owner_id;
};

async function fits(page: Page, label: string) {
  await page.waitForTimeout(350); // fim das animações
  const wide = await page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > window.innerWidth) out.push(`página ${root.scrollWidth}px`);
    for (const d of document.querySelectorAll<HTMLElement>('[role="dialog"]')) {
      const r = d.getBoundingClientRect();
      if (r.left < -1 || r.right > window.innerWidth + 1) out.push(`janela fora da tela (${Math.round(r.left)}..${Math.round(r.right)})`);
      if (d.scrollWidth > d.clientWidth + 1) out.push(`janela com rolagem horizontal (${d.scrollWidth}>${d.clientWidth})`);
    }
    return out;
  });
  if (wide.length) overflows.push(`${label}: ${wide.join("; ")}`);
  await page.screenshot({ path: `${SHOTS}/${label}.png`, mask: [page.getByTestId("temporary-password"), page.locator("input[type=email]")] });
}

before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch();
  admin = await adminA();
  manager = await account(admin, "manager", "QA Gerente F051", "manager");
  supervisor = await account(admin, "supervisor", "QA Supervisora F051", "supervisor");
  sellerB = await account(admin, "seller-b", "QA Vendedor B F051", "seller");
  const made = await crm(sellerB).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null, p_client: { name: CLIENT_B, client_type: "pf" }, p_opportunity: { title: CLIENT_B },
  });
  assert.equal(made.error, null, made.error?.message);
});

after(async () => {
  const now = new Date().toISOString();
  for (const name of [CLIENT_NEW, CLIENT_B]) {
    const { data } = await crm(admin).from("clients").select("id").eq("name", name);
    for (const c of (data ?? []) as Row[]) {
      await crm(admin).from("opportunities").update({ archived_at: now }).eq("client_id", c.id as string);
      await crm(admin).from("clients").update({ archived_at: now }).eq("id", c.id as string);
    }
  }
  const uiAccounts = (await listMembers(admin)).data
    .filter((m) => String(m.email).startsWith("e2e-f051-qa-ui-"))
    .map((m) => m.user_id as string);
  await excluir(admin, [manager.id, supervisor.id, sellerB.id, ...uiAccounts]);
  await browser?.close();
});

test("admin cria um vendedor e a senha provisória aparece só uma vez", async () => {
  const page = await open();
  await login(page, admin.email, admin.password);
  await members(page);
  await page.getByRole("button", { name: "Novo membro" }).click();
  const d = dialog(page, "Novo membro");
  await d.locator("#new-name").fill(NAME);
  await d.getByLabel("E-mail").fill(EMAIL);
  await d.locator("#new-role").selectOption("seller");
  await d.getByRole("button", { name: "Salvar" }).click();
  await dialog(page, "Membro criado").waitFor();
  const temp = (await page.getByTestId("temporary-password").innerText()).trim();
  assert.ok(temp.length >= 12, "senha provisória curta");
  secrets.push(temp);
  assert.ok(!(await storageOf(page)).includes(temp), "senha provisória no storage/URL");
  await assertOnlyConfirmCloses(page, "Membro criado");
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page, "360-claro-senha-provisoria");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Já anotei, fechar" }).click();
  await row(page, NAME).waitFor();
  assert.ok(!(await page.content()).includes(temp), "senha continua na página depois de fechar");
  assert.ok(!(await storageOf(page)).includes(temp), "senha no storage depois de fechar");
  await row(page, NAME).getByText("Aguarda 1º acesso").waitFor();
  await page.reload();
  await row(page, NAME).waitFor();
  assert.ok(!(await page.content()).includes(temp), "senha reapareceu após recarregar");
  const m = (await listMembers(admin)).data.find((x) => x.email === EMAIL)!;
  newSeller = { id: m.user_id as string, memberId: m.member_id as string, password: temp };
  await page.context().close();
});

test("vendedor novo é obrigado a trocar a senha e depois vê só o que é dele", async () => {
  const page = await open();
  await login(page, EMAIL, newSeller.password);
  await page.getByText("Troque sua senha").first().waitFor();
  for (const path of ["/", "/funil", "/membros", "/clientes", "/funil/configuracoes"]) {
    await page.goto(`${BASE}${path}`);
    await page.getByText("Troque sua senha").first().waitFor();
    assert.equal(await page.locator('[data-testid="opportunity-card"]').count(), 0);
  }
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page, "360-claro-primeiro-acesso");
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.locator("#first-password").fill(newSeller.password);
  await page.locator("#first-confirm").fill(newSeller.password);
  await page.getByRole("button", { name: "Salvar e entrar" }).click();
  await page.getByRole("alert").filter({ hasText: "diferente da provisória" }).waitFor();

  const password = strongPassword();
  secrets.push(password);
  await page.locator("#first-password").fill(password);
  await page.locator("#first-confirm").fill(password);
  await page.getByRole("button", { name: "Salvar e entrar" }).click();
  await page.getByText("Troque sua senha").first().waitFor({ state: "detached" });
  newSeller.password = password;

  await funnel(page);
  assert.equal(await card(page, CLIENT_B).count(), 0, "vendedor novo vê negócio de outro");
  assert.equal(await page.locator('[data-testid="opportunity-card"]').count(), 0, "vendedor novo deveria começar sem negócios");
  await newOpportunity(page, CLIENT_NEW);
  assert.equal(await page.locator('[data-testid="opportunity-card"]').count(), 1);
  await card(page, CLIENT_NEW).click();
  await page.getByText("Responsável comercial").first().waitFor();
  assert.equal(await page.getByRole("button", { name: "Passar para outro vendedor" }).count(), 0, "vendedor vê o botão de passar negócio");
  await addTask(page, TASK_OPEN);
  assert.equal(await ownerOfTask(TASK_OPEN), newSeller.id);

  await page.goto(`${BASE}/clientes`);
  await page.getByText(CLIENT_NEW).first().waitFor();
  assert.equal(await page.getByText(CLIENT_B).count(), 0, "vendedor vê cliente de outro");

  await members(page);
  assert.equal(await page.getByRole("button", { name: "Novo membro" }).count(), 0);
  assert.equal(await page.getByRole("button", { name: /^(Editar|Desativar|Reativar|Gerar nova senha)/ }).count(), 0);
  assert.ok(!(await page.locator("main").innerText()).includes("@"), "vendedor vê e-mail de colega");
  await page.context().close();
});

test("supervisor passa o negócio (tarefas vão junto), tarefa nova fica com o responsável e 'sem responsável' esconde do vendedor", async () => {
  const sup = await open();
  await login(sup, supervisor.email, supervisor.password);
  await funnel(sup);
  await card(sup, CLIENT_B).waitFor();
  await card(sup, CLIENT_NEW).click();
  await sup.getByRole("button", { name: "Passar para outro vendedor" }).click();
  await sup.locator("#transfer-owner").selectOption(sellerB.id);
  await sup.getByRole("button", { name: "Passar negócio" }).click();
  await sup.locator("#transfer-owner").waitFor({ state: "detached" });
  await sup.getByText("QA Vendedor B F051").first().waitFor();
  assert.equal(await ownerOfTask(TASK_OPEN), sellerB.id, "tarefa aberta não acompanhou o negócio");

  await addTask(sup, TASK_SUP);
  assert.equal(await ownerOfTask(TASK_SUP), sellerB.id, "tarefa nova não ficou com o responsável pelo negócio");

  const seller = await open();
  await login(seller, EMAIL, newSeller.password);
  await funnel(seller);
  assert.equal(await card(seller, CLIENT_NEW).count(), 0, "vendedor antigo ainda vê o negócio");

  // devolve ao vendedor e depois deixa sem responsável
  await sup.getByRole("tab", { name: "Resumo" }).click();
  await sup.getByRole("button", { name: "Passar para outro vendedor" }).click();
  await sup.locator("#transfer-owner").selectOption(newSeller.id);
  await sup.getByRole("button", { name: "Passar negócio" }).click();
  await sup.locator("#transfer-owner").waitFor({ state: "detached" });
  await funnel(seller);
  await card(seller, CLIENT_NEW).waitFor();
  await sup.getByRole("button", { name: "Passar para outro vendedor" }).click();
  await sup.locator("#transfer-owner").selectOption("none");
  await sup.getByRole("button", { name: "Passar negócio" }).click();
  await sup.locator("#transfer-owner").waitFor({ state: "detached" });
  assert.equal(await ownerOfTask(TASK_OPEN), null, "sem responsável: a tarefa aberta continuou com o vendedor");
  assert.equal(await ownerOfTask(TASK_SUP), null, "sem responsável: a tarefa aberta continuou com o vendedor");
  await funnel(seller);
  assert.equal(await card(seller, CLIENT_NEW).count(), 0, "negócio sem responsável continua visível ao vendedor");
  await funnel(sup);
  await card(sup, CLIENT_NEW).getByText("Sem responsável").waitFor();
  await seller.context().close();
  await sup.context().close();
});

test("gerente: não mexe em admin/gerente pela tela; edita, desativa e reativa vendedor", async () => {
  const page = await open();
  await login(page, manager.email, manager.password);
  await members(page);
  const lines = await page.getByRole("row").allInnerTexts();
  const protectedRows = lines.filter((t) => /Administrador|Gerente/.test(t));
  assert.ok(protectedRows.length >= 2);
  for (const t of protectedRows) assert.match(t, /Só o administrador altera/, "gerente tem ação sobre admin/gerente");

  await page.getByRole("button", { name: "Novo membro" }).click();
  const offered = await page.locator("#new-role option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value).sort());
  assert.deepEqual(offered, ["seller", "supervisor"], "gerente consegue escolher cargo acima do permitido");
  await dialog(page, "Novo membro").getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: `Editar ${NAME}` }).click();
  const edit = page.getByRole("dialog");
  assert.deepEqual(
    await edit.locator("#edit-role option").evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value).sort()),
    ["seller", "supervisor"],
  );
  await edit.getByLabel("Cargo (opcional)").fill("[E2E] Consultor");
  await edit.getByRole("button", { name: "Salvar" }).click();
  await row(page, NAME).getByText("[E2E] Consultor").waitFor();

  const seller = await open();
  await login(seller, EMAIL, newSeller.password);
  await funnel(seller);

  await page.getByRole("button", { name: `Desativar ${NAME}` }).click();
  await dialog(page, "Desativar membro").getByRole("button", { name: "Desativar", exact: true }).click();
  // Inativo some da lista até marcar "Mostrar inativos".
  await page.getByRole("checkbox", { name: /^Mostrar inativos/ }).check();
  await row(page, NAME).getByText("Inativo").waitFor();
  await seller.reload();
  await seller.getByText("Sem acesso comercial").first().waitFor();

  await page.getByRole("button", { name: `Reativar ${NAME}` }).click();
  await dialog(page, "Reativar membro").getByRole("button", { name: "Reativar", exact: true }).click();
  await row(page, NAME).getByText("Ativo", { exact: true }).waitFor();
  await funnel(seller);
  await seller.context().close();
  await page.context().close();
});

test("Esc não descarta a senha provisória antes de a pessoa confirmar", async () => {
  const page = await open();
  await login(page, admin.email, admin.password);
  await members(page);
  await page.getByRole("button", { name: `Gerar nova senha provisória para ${NAME}` }).click();
  await page.getByRole("button", { name: "Gerar senha", exact: true }).click();
  await page.getByTestId("temporary-password").waitFor();
  secrets.push((await page.getByTestId("temporary-password").innerText()).trim());
  await assertOnlyConfirmCloses(page, "Nova senha gerada");
  await page.getByRole("button", { name: "Já anotei, fechar" }).click();
  await page.getByTestId("temporary-password").waitFor({ state: "detached" });
  // Antes de gerar, a confirmação continua podendo ser cancelada com Esc.
  await page.getByRole("button", { name: `Gerar nova senha provisória para ${NAME}` }).click();
  await page.getByRole("button", { name: "Gerar senha", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Gerar senha", exact: true }).waitFor({ state: "detached" });
  await page.context().close();
});

test("nova senha provisória: só em conta do CRM; conta do Lion não tem o botão", async () => {
  const lionEmail = env.E2E_EMAIL!;
  const page = await open();
  await login(page, admin.email, admin.password);
  await members(page);
  const lion = row(page, lionEmail);
  await lion.getByText("Senha trocada pelo Lion Systems").waitFor();
  assert.equal(await lion.getByRole("button", { name: /Gerar nova senha/ }).count(), 0);
  await page.getByRole("button", { name: `Gerar nova senha provisória para ${NAME}` }).click();
  await page.getByRole("button", { name: "Gerar senha", exact: true }).click();
  await dialog(page, "Nova senha gerada").waitFor();
  const temp = (await page.getByTestId("temporary-password").innerText()).trim();
  secrets.push(temp);
  assert.ok(!(await storageOf(page)).includes(temp));
  await page.getByRole("button", { name: "Já anotei, fechar" }).click();
  await page.getByTestId("temporary-password").waitFor({ state: "detached" });
  assert.ok(!(await page.content()).includes(temp), "senha nova continua na página");
  newSeller.password = temp;
  await page.context().close();
});

for (const theme of ["light", "dark"] as const) {
  test(`360 px, tema ${theme === "light" ? "claro" : "escuro"}: telas novas sem rolagem horizontal`, async () => {
    const tag = theme === "light" ? "claro" : "escuro";
    const size = { width: 360, height: 740, theme };

    const first = await open(size);
    await login(first, EMAIL, newSeller.password);
    await first.getByText("Troque sua senha").first().waitFor();
    assert.equal(await first.evaluate(() => document.documentElement.classList.contains("dark")), theme === "dark", "tema não aplicado");
    await fits(first, `360-${tag}-primeiro-acesso-2`);
    await first.context().close();

    const m = await open(size);
    await login(m, manager.email, manager.password);
    await members(m);
    await fits(m, `360-${tag}-membros`);
    await m.getByRole("button", { name: "Novo membro" }).click();
    await dialog(m, "Novo membro").waitFor();
    await fits(m, `360-${tag}-novo-membro`);
    await m.getByRole("button", { name: "Cancelar" }).click();
    await m.getByRole("button", { name: `Editar ${NAME}` }).click();
    await fits(m, `360-${tag}-editar`);
    await m.getByRole("button", { name: "Cancelar" }).click();
    await m.getByRole("button", { name: `Gerar nova senha provisória para ${NAME}` }).click();
    await fits(m, `360-${tag}-nova-senha`);
    await m.getByRole("button", { name: "Cancelar" }).click();
    await m.getByRole("button", { name: `Desativar ${NAME}` }).click();
    await fits(m, `360-${tag}-desativar`);
    await m.getByRole("button", { name: "Cancelar" }).click();
    await m.context().close();

    const s = await open(size);
    await login(s, supervisor.email, supervisor.password);
    await funnel(s);
    await fits(s, `360-${tag}-funil`);
    await card(s, CLIENT_B).click();
    await s.getByRole("button", { name: "Passar para outro vendedor" }).waitFor();
    await fits(s, `360-${tag}-negocio`);
    await s.getByRole("button", { name: "Passar para outro vendedor" }).click();
    await s.locator("#transfer-owner").waitFor();
    await fits(s, `360-${tag}-passar-negocio`);
    await s.context().close();
  });
}

test("primeiro acesso a 360 px com e-mail longo não tem rolagem horizontal", () => {
  assert.deepEqual(overflows.filter((o) => o.includes("primeiro-acesso")), []);
});

test("entrar, recuperar e redefinir senha a 360 px, com e-mail longo, sem rolagem horizontal", async () => {
  // Endereço que não existe: o Supabase não envia nada.
  const long = `e2e-f051-qa-endereco-muito-comprido-sem-conta-${RUN}@example.com`;
  for (const theme of ["light", "dark"] as const) {
    const page = await open({ width: 360, height: 740, theme });
    const tag = `360-${theme === "light" ? "claro" : "escuro"}-publica`;
    await page.goto(`${BASE}/entrar`);
    await page.getByLabel("E-mail").fill(long);
    await fits(page, `${tag}-entrar`);
    await page.goto(`${BASE}/recuperar-senha`);
    await page.getByLabel("E-mail").fill(long);
    await fits(page, `${tag}-recuperar`);
    if (theme === "light") {
      await page.getByRole("button", { name: "Enviar link" }).click();
      await page.getByText("Verifique seu e-mail").or(page.getByRole("alert")).first().waitFor();
      await fits(page, `${tag}-recuperar-enviado`);
    }
    await page.goto(`${BASE}/redefinir-senha`);
    await page.waitForLoadState("networkidle");
    await fits(page, `${tag}-redefinir`);
    await page.context().close();
  }
  assert.deepEqual(overflows.filter((o) => o.includes("publica")), []);
});

test("resultado geral: demais telas sem estouro a 360 px, sem segredo no console/URL e sem erro de página", () => {
  assert.deepEqual(overflows.filter((o) => !o.includes("primeiro-acesso")), []);
  const log = consoleLines.join("\n");
  const net = urls.join("\n");
  assert.ok(secrets.length >= 3);
  for (const s of secrets) {
    assert.ok(!log.includes(s), "senha no console");
    assert.ok(!net.includes(s) && !net.includes(encodeURIComponent(s)), "senha em URL");
  }
  assert.ok(!/service_role|sb_secret_/.test(log + net), "chave administrativa no console/URL");
  assert.deepEqual(pageErrors, []);
});
