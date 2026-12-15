/**
 * Homologação REMOTA do schema crm contra o projeto Supabase de DESENVOLVIMENTO.
 *
 * - Usa só a chave pública (publishable/anon) e logins reais (e-mail e senha).
 * - Nunca usa service_role.
 * - Recusa rodar se a URL não for a do projeto de dev configurado em
 *   CRM_DEV_PROJECT_REF (proteção contra apontar para produção).
 *
 * Execução:  npm run test:remote
 * Credenciais em .env.test.local (ignorado pelo Git). Ver docs/DEVELOPMENT-RULES.md.
 *
 * Desde a Fase 05.1 o acesso depende só de crm.members: os usuários "sem
 * associação" e "inativo" são desativados no CRM durante a execução (se
 * estiverem ativos) e voltam ao estado anterior no final.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  CalendarError, completeCalendarActivity, createCalendarActivity, editCalendarActivity, fetchCalendarActivities,
  fetchOverdueActivities, rescheduleCalendarActivity, reopenCalendarActivity,
} from "../../../src/modules/calendar/services/calendar-service.ts";
import { fortalezaDay, isActivityOverdue, periodBounds } from "../../../src/modules/calendar/domain/calendar.ts";
import { reportPeriod } from "../../../src/modules/reports/domain/report.ts";
import { fetchExportActivities, fetchExportDeals } from "../../../src/modules/reports/services/export-service.ts";
import { fetchReport, ReportError } from "../../../src/modules/reports/services/report-service.ts";
import { fetchOpportunities, fetchStages } from "../../../src/modules/sales-pipeline/services/pipeline-service.ts";
import { fetchCardLinks, fetchPipelines, sendToPipeline } from "../../../src/modules/sales-pipeline/services/pipelines-service.ts";
import {
  createSequenceRule, fetchCardPassages, fetchCardRoles, fetchCardRoleTypes, fetchCardTimeline, fetchSequenceRules,
  removePassage, setCardRole, setPassageResponsible,
} from "../../../src/modules/sales-pipeline/services/card-service.ts";

const env = process.env;
const URL = env.VITE_SUPABASE_URL ?? "";
const KEY = env.VITE_SUPABASE_ANON_KEY ?? "";
const DEV_REF = env.CRM_DEV_PROJECT_REF ?? "";
const PROD_REF = "egwhcudzvuiymgeqxaph";

if (!URL || !KEY || !DEV_REF) throw new Error("Defina VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY e CRM_DEV_PROJECT_REF em .env.test.local");
if (URL.includes(PROD_REF) || !URL.includes(DEV_REF)) throw new Error("Recusado: a URL não é a do projeto de desenvolvimento.");
if (KEY.startsWith("sb_secret_") || KEY.includes("c2VydmljZV9yb2xl")) throw new Error("Recusado: chave administrativa detectada.");

const A = env.CRM_TEST_COMPANY_A!;
const B = env.CRM_TEST_COMPANY_B!;
type U = { email: string; password: string; id?: string; c?: SupabaseClient };
const users: Record<string, U> = {
  adminA: { email: env.CRM_TEST_ADMIN_A_EMAIL!, password: env.CRM_TEST_ADMIN_A_PASSWORD! },
  sellerA: { email: env.CRM_TEST_SELLER_A_EMAIL!, password: env.CRM_TEST_SELLER_A_PASSWORD! },
  adminB: { email: env.CRM_TEST_ADMIN_B_EMAIL!, password: env.CRM_TEST_ADMIN_B_PASSWORD! },
  noMember: { email: env.CRM_TEST_NO_MEMBER_EMAIL!, password: env.CRM_TEST_NO_MEMBER_PASSWORD! },
  inactive: { email: env.CRM_TEST_INACTIVE_EMAIL!, password: env.CRM_TEST_INACTIVE_PASSWORD! },
};

const mk = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false, flowType: "pkce" } });
const db = (u: U) => u.c!.schema("crm");
const RUN = `rt-${Date.now()}`; // marca os registros criados nesta execução
const reactivate: string[] = [];
// Id do funil "Vendas" de cada empresa: desde a migration 019 há outros funis, com posições repetidas.
const sales: Record<string, string> = {};

// CPF e CNPJ novos a cada execução: sobra de uma rodada interrompida não atrapalha a próxima.
const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10));
const checkDigit = (d: number[], weights: number[]) => {
  const r = d.reduce((sum, v, i) => sum + v * weights[i], 0) % 11;
  return r < 2 ? 0 : 11 - r;
};
function newCpf() {
  const d = digits(9);
  d.push(checkDigit(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]));
  d.push(checkDigit(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]));
  return d.join("");
}
function newCnpj() {
  const d = [...digits(8), 0, 0, 0, 1];
  d.push(checkDigit(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  d.push(checkDigit(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]));
  return d.join("");
}
const CPF = newCpf();
const CPF_ADMIN = newCpf();
const CNPJ = newCnpj();

/**
 * Apaga o que esta execução criou na empresa, dos filhos para os pais (as chaves
 * estrangeiras são RESTRICT). Devolve os problemas, para a sobra não passar calada.
 */
async function cleanup(u: U, company: string): Promise<string[]> {
  const problems: string[] = [];
  for (const [table, column] of [["notes", "body"], ["activities", "title"], ["opportunities", "title"], ["clients", "name"]] as const) {
    const del = await db(u).from(table).delete().eq("company_id", company).like(column, `%${RUN}%`);
    if (del.error) problems.push(`${table}: ${del.error.message}`);
    const left = await db(u).from(table).select("id").eq("company_id", company).like(column, `%${RUN}%`);
    if (left.error) problems.push(`${table}: ${left.error.message}`);
    else if (left.data.length) problems.push(`${table}: sobraram ${left.data.length}`);
  }
  return problems;
}

before(async () => {
  for (const u of Object.values(users)) {
    u.c = mk();
    const { data, error } = await u.c.auth.signInWithPassword({ email: u.email, password: u.password });
    if (error) throw new Error(`login falhou para ${u.email}: ${error.message}`);
    u.id = data.user!.id;
  }
  for (const [u, company] of [[users.adminA, A], [users.adminB, B]] as const) {
    const found = await db(u).from("pipelines").select("id").eq("company_id", company).eq("is_sales", true).single();
    assert.equal(found.error, null, found.error?.message);
    sales[company] = found.data!.id;
  }
  const list = await db(users.adminA).rpc("list_company_members", { p_company_id: A });
  assert.equal(list.error, null, list.error?.message);
  for (const u of [users.noMember, users.inactive]) {
    if (!(list.data as { user_id: string; is_active: boolean }[]).some((m) => m.user_id === u.id && m.is_active)) continue;
    const off = await db(users.adminA).rpc("set_member_active", { p_company_id: A, p_user_id: u.id, p_is_active: false });
    assert.equal(off.error, null, off.error?.message);
    reactivate.push(u.id!);
  }
});

after(async () => {
  // limpeza feita pelo admin da própria empresa (exclusão física é só de admin)
  const problems = [...(await cleanup(users.adminA, A)), ...(await cleanup(users.adminB, B))];
  for (const id of reactivate) await db(users.adminA).rpc("set_member_active", { p_company_id: A, p_user_id: id, p_is_active: true });
  for (const u of Object.values(users)) await u.c?.auth.signOut();
  assert.deepEqual(problems, [], "a limpeza deixou dados de teste no dev");
});

// ---------------- Autenticação ----------------
test("auth: senha errada é recusada", async () => {
  const { error } = await mk().auth.signInWithPassword({ email: users.adminA.email, password: "senha-errada-123" });
  assert.ok(error, "deveria falhar");
});
test("auth: sessão real com JWT role=authenticated e sub do usuário", async () => {
  const { data } = await users.adminA.c!.auth.getSession();
  const s = data.session!;
  assert.ok(s.access_token);
  const claims = JSON.parse(Buffer.from(s.access_token.split(".")[1], "base64url").toString());
  assert.equal(claims.role, "authenticated");
  assert.equal(claims.sub, users.adminA.id);
});
test("auth: getUser valida o token no servidor", async () => {
  const { data, error } = await users.sellerA.c!.auth.getUser();
  assert.equal(error, null);
  assert.equal(data.user?.email, users.sellerA.email);
});

// ---------------- Acesso anônimo ----------------
test("anon: não acessa o schema crm pela API", async () => {
  const { data, error } = await mk().schema("crm").from("clients").select("id");
  assert.ok(error || (data ?? []).length === 0, "anon não pode ler");
  assert.ok(error, `esperado erro de permissão, veio ${JSON.stringify(data)}`);
});

// ---------------- Membros e empresas ----------------
test("associação: cada usuário só enxerga as próprias empresas", async () => {
  const q = async (u: U) => (await db(u).rpc("active_company_ids")).data as string[] | null;
  assert.deepEqual(await q(users.adminA), [A]);
  assert.deepEqual(await q(users.sellerA), [A]);
  assert.deepEqual(await q(users.adminB), [B]);
  assert.deepEqual(await q(users.noMember), []);
  assert.deepEqual(await q(users.inactive), []);
});
test("membros: adminA vê os membros da A e nenhum da B", async () => {
  const { data, error } = await db(users.adminA).from("members").select("company_id,commercial_role");
  assert.equal(error, null);
  assert.ok(data!.length >= 2);
  assert.ok(data!.every((m) => m.company_id === A));
});
test("membros: vendedor não cria membro", async () => {
  const { error } = await db(users.sellerA).from("members").insert({ company_id: A, user_id: users.noMember.id, commercial_role: "admin" });
  assert.ok(error);
});

// ---------------- Catálogos ----------------
test("etapas: adminA vê 9 etapas da A; adminB vê 9 da B", async () => {
  const a = await db(users.adminA).from("pipeline_stages").select("company_id, pipeline_id");
  const b = await db(users.adminB).from("pipeline_stages").select("company_id, pipeline_id");
  assert.equal(a.data!.filter((s) => s.pipeline_id === sales[A]).length, 9); assert.ok(a.data!.every((s) => s.company_id === A));
  assert.equal(b.data!.filter((s) => s.pipeline_id === sales[B]).length, 9); assert.ok(b.data!.every((s) => s.company_id === B));
});
test("etapas: vendedor não altera o funil", async () => {
  const { data } = await db(users.sellerA).from("pipeline_stages").update({ name: "Alterada" }).eq("company_id", A).eq("position", 3).select();
  assert.equal((data ?? []).length, 0);
});
test("etapas: adminB não roda setup_company_defaults na A", async () => {
  const { error } = await db(users.adminB).rpc("setup_company_defaults", { p_company_id: A });
  assert.ok(error);
});
test("bootstrap_admin não é executável por authenticated", async () => {
  const { error } = await db(users.adminB).rpc("bootstrap_admin", { p_company_id: A, p_user_id: users.adminB.id });
  assert.ok(error);
});

// ---------------- Clientes (CRUD + isolamento + CPF/CNPJ) ----------------
let cA = "", cB = "";
test("clientes: vendedorA cria cliente na A (created_by pelo gatilho)", async () => {
  const { data, error } = await db(users.sellerA).from("clients")
    .insert({ company_id: A, name: `Cliente A ${RUN}`, client_type: "pf", document: CPF, created_by: users.adminB.id })
    .select().single();
  assert.equal(error, null, error?.message);
  cA = data!.id;
  assert.equal(data!.created_by, users.sellerA.id, "created_by enviado pelo cliente deve ser ignorado");
});
test("clientes: vendedorA não cria cliente na B", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: B, name: `Invasão ${RUN}` });
  assert.ok(error); assert.equal(error!.code, "42501");
});
test("clientes: mesmo CPF em outra empresa é permitido", async () => {
  const { data, error } = await db(users.adminB).from("clients")
    .insert({ company_id: B, name: `Cliente B ${RUN}`, client_type: "pf", document: CPF }).select().single();
  assert.equal(error, null, error?.message); cB = data!.id;
});
test("clientes: CPF duplicado na mesma empresa é bloqueado", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: A, name: `Dup ${RUN}`, document: CPF });
  assert.equal(error?.code, "23505");
});
test("clientes: documento com máscara/formato inválido é bloqueado", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: A, name: `Doc ${RUN}`, document: "529.982.247-25" });
  assert.equal(error?.code, "23514");
});
test("clientes: CNPJ de 14 dígitos é aceito", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: A, name: `PJ ${RUN}`, client_type: "pj", document: CNPJ });
  assert.equal(error, null, error?.message);
});
test("clientes: adminB não lê, não altera e não exclui clientes da A", async () => {
  const r = await db(users.adminB).from("clients").select("id").eq("id", cA);
  assert.equal(r.data!.length, 0);
  const u = await db(users.adminB).from("clients").update({ name: "Hack" }).eq("id", cA).select();
  assert.equal(u.data!.length, 0);
  const d = await db(users.adminB).from("clients").delete().eq("id", cA).select();
  assert.equal(d.data!.length, 0);
});
test("clientes: vendedorA atualiza cliente da A", async () => {
  const { data, error } = await db(users.sellerA).from("clients").update({ city: "Fortaleza", state: "CE" }).eq("id", cA).select().single();
  assert.equal(error, null); assert.equal(data!.city, "Fortaleza");
});
test("clientes: trocar company_id é bloqueado", async () => {
  const { error } = await db(users.adminA).from("clients").update({ company_id: B }).eq("id", cA);
  assert.ok(error);
});
test("clientes: sem associação e inativo não veem nem inserem", async () => {
  for (const u of [users.noMember, users.inactive]) {
    const r = await db(u).from("clients").select("id");
    assert.equal(r.data!.length, 0);
    const i = await db(u).from("clients").insert({ company_id: A, name: `Tentativa ${RUN}` });
    assert.equal(i.error?.code, "42501");
  }
});

// ---------------- Oportunidades, etapas e histórico ----------------
let oA = "";
test("oportunidades: vendedorA cria oportunidade associada ao cliente", async () => {
  const st = await db(users.sellerA).from("pipeline_stages").select("id,position").eq("pipeline_id", sales[A]).eq("position", 1).single();
  const { data, error } = await db(users.sellerA).from("opportunities")
    .insert({ company_id: A, client_id: cA, stage_id: st.data!.id, owner_id: users.sellerA.id, title: `Usina 10 kWp ${RUN}`, estimated_value: 45000 })
    .select().single();
  assert.equal(error, null, error?.message); oA = data!.id;
});
test("oportunidades: cliente de outra empresa é recusado (FK composta)", async () => {
  const st = await db(users.adminA).from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("position", 1).single();
  const { error } = await db(users.adminA).from("opportunities").insert({ company_id: A, client_id: cB, stage_id: st.data!.id, title: `Cruzada ${RUN}` });
  assert.equal(error?.code, "23503");
});
test("oportunidades: responsável de outra empresa ou inativo é recusado", async () => {
  for (const owner of [users.adminB.id, users.inactive.id]) {
    const { error } = await db(users.adminA).from("opportunities").update({ owner_id: owner }).eq("id", oA);
    assert.equal(error?.code, "23503");
  }
});
test("oportunidades: mover de etapa grava histórico com autor e descrição", async () => {
  const st = await db(users.sellerA).from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("position", 2).single();
  const up = await db(users.sellerA).from("opportunities").update({ stage_id: st.data!.id }).eq("id", oA);
  assert.equal(up.error, null);
  const { data } = await db(users.sellerA).from("audit_log").select("action,description,actor_id")
    .eq("entity_id", oA).eq("action", "stage_changed").order("id", { ascending: false }).limit(1).single();
  assert.equal(data!.description, 'Etapa alterada de "Lead recebido" para "Primeiro contato"');
  assert.equal(data!.actor_id, users.sellerA.id);
});
test("oportunidades: etapa de ganho preenche won_at", async () => {
  const st = await db(users.sellerA).from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("stage_type", "won").single();
  const { data } = await db(users.sellerA).from("opportunities").update({ stage_id: st.data!.id }).eq("id", oA).select().single();
  assert.ok(data!.won_at); assert.equal(data!.lost_at, null);
});
test("oportunidades: etapa de outra empresa é recusada", async () => {
  const stB = await db(users.adminB).from("pipeline_stages").select("id").eq("pipeline_id", sales[B]).eq("position", 1).single();
  const { error } = await db(users.sellerA).from("opportunities").update({ stage_id: stB.data!.id }).eq("id", oA);
  // 23514 = validação do gatilho (etapa de outra empresa); 23503 = FK composta. Ambos recusam.
  assert.ok(error && ["23503", "23514"].includes(error.code), `esperado 23503/23514, veio ${error?.code}`);
});

// ---------------- Atividades e notas ----------------
test("atividades: vendedorA agenda atividade; adminB não vê", async () => {
  const { data, error } = await db(users.sellerA).from("activities")
    .insert({ company_id: A, opportunity_id: oA, activity_type: "technical_visit", title: `Visita ${RUN}`, due_at: new Date(Date.now() + 864e5).toISOString(), owner_id: users.sellerA.id })
    .select().single();
  assert.equal(error, null, error?.message);
  const r = await db(users.adminB).from("activities").select("id").eq("id", data!.id);
  assert.equal(r.data!.length, 0);
  const d1 = await db(users.sellerA).from("activities").delete().eq("id", data!.id).select();
  assert.equal(d1.data!.length, 0, "vendedor não exclui");
  const d2 = await db(users.adminA).from("activities").delete().eq("id", data!.id).select();
  assert.equal(d2.data!.length, 1, "admin exclui");
});
test("notas: autor edita a própria nota; outro membro não; admin exclui", async () => {
  const { data } = await db(users.sellerA).from("notes").insert({ company_id: A, opportunity_id: oA, body: `Retornar segunda ${RUN}` }).select().single();
  const e1 = await db(users.sellerA).from("notes").update({ body: `Editada ${RUN}` }).eq("id", data!.id).select();
  assert.equal(e1.data!.length, 1);
  const e2 = await db(users.adminA).from("notes").update({ body: "Admin edita" }).eq("id", data!.id).select();
  assert.equal(e2.data!.length, 0);
  const d = await db(users.adminA).from("notes").delete().eq("id", data!.id).select();
  assert.equal(d.data!.length, 1);
});

// ---------------- Histórico ----------------
test("histórico: somente leitura e isolado por empresa", async () => {
  const ins = await db(users.adminA).from("audit_log").insert({ company_id: A, entity_type: "x", entity_id: cA, action: "forjado" });
  assert.ok(ins.error);
  const del = await db(users.adminA).from("audit_log").delete().eq("company_id", A).select();
  assert.ok(del.error || del.data!.length === 0);
  const b = await db(users.adminB).from("audit_log").select("id").eq("company_id", A);
  assert.equal(b.data!.length, 0);
  const a = await db(users.adminA).from("audit_log").select("action").eq("entity_id", cA);
  assert.ok(a.data!.some((x) => x.action === "created"));
});

// ---------------- Lion-systems intacto ----------------
test("public: usuários do CRM não alteram tabelas do Lion-systems", async () => {
  const { data } = await users.adminA.c!.from("companies").update({ name: "Hack" }).eq("id", A).select();
  assert.equal((data ?? []).length, 0);
});

// ---------------- Fase 05: membros e configurações do funil ----------------
// Só leem ou fazem mudanças que desfazem no próprio teste (try/finally).
type MemberRowRemote = { user_id: string; email: string | null; full_name: string | null; commercial_role: string; is_active: boolean; has_access: boolean };

test("fase05 membros: admin lista nome e e-mail; vendedor lista sem e-mail", async () => {
  const adm = await db(users.adminA).rpc("list_company_members", { p_company_id: A });
  assert.equal(adm.error, null);
  const rows = adm.data as MemberRowRemote[];
  assert.ok(rows.some((m) => m.user_id === users.adminA.id && m.email === users.adminA.email));
  assert.ok(rows.some((m) => m.user_id === users.sellerA.id));
  const sel = await db(users.sellerA).rpc("list_company_members", { p_company_id: A });
  assert.equal(sel.error, null);
  assert.ok((sel.data as MemberRowRemote[]).length >= 2);
  assert.ok((sel.data as MemberRowRemote[]).every((m) => m.email === null));
});
test("fase05 membros: outra empresa, sem associação e anônimo não listam", async () => {
  for (const u of [users.adminB, users.noMember, users.inactive]) {
    const r = await db(u).rpc("list_company_members", { p_company_id: A });
    assert.ok(r.error || (r.data as unknown[]).length === 0, "não pode listar membros de outra empresa");
  }
  const anon = await mk().schema("crm").rpc("list_company_members", { p_company_id: A });
  assert.ok(anon.error);
});
test("fase05 membros: só admin lista candidatos e gerencia", async () => {
  const ok = await db(users.adminA).rpc("list_addable_users", { p_company_id: A });
  assert.equal(ok.error, null);
  assert.ok(Array.isArray(ok.data));
  assert.ok(!(ok.data as { user_id: string }[]).some((u) => u.user_id === users.sellerA.id), "quem já é membro não é candidato");
  assert.ok((await db(users.sellerA).rpc("list_addable_users", { p_company_id: A })).error);
  assert.ok((await db(users.adminB).rpc("list_addable_users", { p_company_id: A })).error);
  assert.ok((await db(users.sellerA).rpc("add_member", { p_company_id: A, p_user_id: users.noMember.id, p_commercial_role: "seller" })).error);
  assert.ok((await db(users.sellerA).rpc("update_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: "admin" })).error);
  assert.ok((await db(users.sellerA).rpc("set_member_active", { p_company_id: A, p_user_id: users.sellerA.id, p_is_active: false })).error);
  assert.ok((await db(users.adminB).rpc("set_member_active", { p_company_id: A, p_user_id: users.sellerA.id, p_is_active: false })).error);
});
test("fase05 membros: editar cargo do vendedor e voltar ao estado original", async () => {
  const a = db(users.adminA);
  const before = ((await a.rpc("list_company_members", { p_company_id: A })).data as (MemberRowRemote & { job_title: string | null })[])
    .find((m) => m.user_id === users.sellerA.id)!;
  try {
    const up = await a.rpc("update_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: "seller", p_job_title: `  Cargo ${RUN}  ` });
    assert.equal(up.error, null);
    assert.equal(up.data.job_title, `Cargo ${RUN}`);
    const off = await a.rpc("set_member_active", { p_company_id: A, p_user_id: users.sellerA.id, p_is_active: false });
    assert.equal(off.error, null);
    assert.equal(off.data.is_active, false);
  } finally {
    await a.rpc("set_member_active", { p_company_id: A, p_user_id: users.sellerA.id, p_is_active: true });
    await a.rpc("update_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: before.commercial_role, p_job_title: before.job_title });
  }
  const after = ((await a.rpc("list_company_members", { p_company_id: A })).data as MemberRowRemote[]).find((m) => m.user_id === users.sellerA.id)!;
  assert.equal(after.is_active, true);
});
test("fase05 membros: add_member recusa quem não tem vínculo e quem já é membro", async () => {
  const a = db(users.adminA);
  const unknown = await a.rpc("add_member", { p_company_id: A, p_user_id: "00000000-0000-4000-8000-000000000000", p_commercial_role: "seller" });
  assert.equal(unknown.error?.hint, "not_linked");
  const dup = await a.rpc("add_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: "seller" });
  assert.equal(dup.error?.hint, "already_member");
});
test("fase05 membros: último administrador não é desativado nem rebaixado (PT409)", async () => {
  for (const [admin, company] of [[users.adminA, A], [users.adminB, B]] as const) {
    const c = db(admin);
    const list = (await c.rpc("list_company_members", { p_company_id: company })).data as MemberRowRemote[];
    const effective = list.filter((m) => m.commercial_role === "admin" && m.is_active && m.has_access);
    // só tenta quando a empresa de teste tem exatamente um admin efetivo (senão a ação seria válida)
    if (effective.length !== 1) continue;
    const off = await c.rpc("set_member_active", { p_company_id: company, p_user_id: admin.id, p_is_active: false });
    assert.equal(off.error?.code, "PT409");
    assert.equal(off.error?.hint, "last_admin");
    const down = await c.rpc("update_member", { p_company_id: company, p_user_id: admin.id, p_commercial_role: "seller" });
    assert.equal(down.error?.code, "PT409");
    assert.equal(down.error?.hint, "last_admin");
  }
});

test("fase05 is_active_member: só responde sobre a própria empresa", async () => {
  const own = await db(users.adminA).rpc("is_active_member", { p_company_id: A, p_user_id: users.sellerA.id });
  assert.equal(own.error, null);
  assert.equal(own.data, true);
  const other = await db(users.adminB).rpc("is_active_member", { p_company_id: A, p_user_id: users.sellerA.id });
  assert.notEqual(other.data, true, "admin da B não pode sondar a empresa A");
  const none = await db(users.noMember).rpc("is_active_member", { p_company_id: A, p_user_id: users.sellerA.id });
  assert.notEqual(none.data, true);
});

test("fase05 configurações: membro lê, vendedor não grava, valida e isola por empresa", async () => {
  const a = db(users.adminA);
  const original = (await a.from("company_settings").select("stalled_days,proposal_stage_keys").eq("company_id", A).maybeSingle()).data;
  try {
    const seller = await db(users.sellerA).from("company_settings").select("company_id").eq("company_id", A);
    assert.equal(seller.error, null);
    assert.ok((await db(users.sellerA).from("company_settings").upsert({ company_id: A, stalled_days: 3 }, { onConflict: "company_id" })).error);

    assert.equal((await db(users.adminB).from("company_settings").select("company_id").eq("company_id", A)).data!.length, 0);
    assert.ok((await db(users.adminB).from("company_settings").upsert({ company_id: A, stalled_days: 3 }, { onConflict: "company_id" })).error);
    assert.ok((await mk().schema("crm").from("company_settings").select("company_id")).error);

    const bad = await a.from("company_settings").upsert({ company_id: A, stalled_days: 0 }, { onConflict: "company_id" });
    assert.ok(bad.error);
    const badKey = await a.from("company_settings").upsert({ company_id: A, stalled_days: 9, proposal_stage_keys: ["nao_existe"] }, { onConflict: "company_id" });
    assert.ok(badKey.error);

    const ok = await a.from("company_settings")
      .upsert({ company_id: A, stalled_days: 10, proposal_stage_keys: ["proposal_sent"] }, { onConflict: "company_id" })
      .select("stalled_days,proposal_stage_keys").single();
    assert.equal(ok.error, null);
    assert.equal(ok.data!.stalled_days, 10);
    assert.deepEqual(ok.data!.proposal_stage_keys, ["proposal_sent"]);
    const seen = await db(users.sellerA).from("company_settings").select("stalled_days").eq("company_id", A).single();
    assert.equal(seen.data!.stalled_days, 10);
  } finally {
    if (original) await a.from("company_settings").upsert({ company_id: A, ...original }, { onConflict: "company_id" });
    else await a.from("company_settings").delete().eq("company_id", A);
  }
});

// ---------------- Diretório de membros: e-mail só para admin (migration 010) ----------------
test("fase05 diretório: vendedor recebe e-mail nulo, admin recebe, outra empresa e anônimo nada", async () => {
  type Dir = { user_id: string; full_name: string | null; email: string | null };
  const seller = await db(users.sellerA).rpc("company_directory", { p_company_id: A });
  assert.equal(seller.error, null);
  const sRows = seller.data as Dir[];
  assert.ok(sRows.length >= 2);
  assert.ok(sRows.every((r) => r.email === null), "vendedor não pode receber e-mail");
  const admin = await db(users.adminA).rpc("company_directory", { p_company_id: A });
  assert.equal(admin.error, null);
  assert.equal((admin.data as Dir[]).find((r) => r.user_id === users.sellerA.id)?.email, users.sellerA.email);
  const other = await db(users.adminB).rpc("company_directory", { p_company_id: A });
  assert.ok(other.error || (other.data as Dir[]).length === 0);
  assert.ok((await mk().schema("crm").rpc("company_directory", { p_company_id: A })).error);
});

// ---------------- Fase 05.1: cargos, senha provisória e função crm-members ----------------
// Nada aqui cria conta: as chamadas à função são todas recusadas antes de gravar.
test("fase051: vendedor não vê cliente de outra pessoa e o CPF repetido não expõe o cadastro", async () => {
  const mine = await db(users.adminA).from("clients")
    .insert({ company_id: A, name: `Do admin ${RUN}`, client_type: "pf", document: CPF_ADMIN }).select("id").single();
  assert.equal(mine.error, null, mine.error?.message);
  assert.equal((await db(users.sellerA).from("clients").select("id").eq("id", mine.data!.id)).data!.length, 0);
  const dup = await db(users.sellerA).from("clients").insert({ company_id: A, name: `Dup2 ${RUN}`, client_type: "pf", document: CPF_ADMIN });
  assert.equal(dup.error?.code, "23505");
  assert.equal(dup.error?.hint, "duplicate_document");
  assert.equal(dup.error?.message, "Já existe um cliente com esse documento, fale com seu supervisor");
  assert.ok(!dup.error?.details, "sem detalhes do outro cadastro");
});
test("fase051: vendedor não passa negócio; admin passa e o vendedor deixa de ver", async () => {
  const st = await db(users.sellerA).from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("position", 1).single();
  const opp = await db(users.sellerA).from("opportunities")
    .insert({ company_id: A, client_id: cA, stage_id: st.data!.id, title: `Transferência ${RUN}` }).select("id,owner_id").single();
  assert.equal(opp.error, null, opp.error?.message);
  assert.equal(opp.data!.owner_id, users.sellerA.id, "negócio do vendedor nasce dele");
  const denied = await db(users.sellerA).from("opportunities").update({ owner_id: users.adminA.id }).eq("id", opp.data!.id);
  assert.equal(denied.error?.hint, "transfer_not_allowed");
  const moved = await db(users.adminA).from("opportunities").update({ owner_id: users.adminA.id }).eq("id", opp.data!.id);
  assert.equal(moved.error, null, moved.error?.message);
  assert.equal((await db(users.sellerA).from("opportunities").select("id").eq("id", opp.data!.id)).data!.length, 0);
});
test("fase051: my_memberships, marca de senha e funções reservadas", async () => {
  const me = await db(users.sellerA).rpc("my_memberships");
  assert.equal(me.error, null, me.error?.message);
  assert.deepEqual((me.data as { company_id: string; must_change_password: boolean }[]).map((m) => [m.company_id, m.must_change_password]), [[A, false]]);
  assert.equal((await db(users.sellerA).rpc("complete_password_change")).data, false);
  assert.ok((await db(users.adminA).from("members").update({ must_change_password: true }).eq("user_id", users.sellerA.id!)).error);
  assert.ok((await db(users.adminA).from("member_accounts").select("user_id")).error);
  for (const [fn, args] of [
    ["prepare_member_account", { p_actor_id: users.adminA.id, p_company_id: A, p_email: "x@example.com", p_role: "seller" }],
    ["prepare_password_reset", { p_actor_id: users.adminA.id, p_member_id: users.adminA.id }],
  ] as const) {
    assert.equal((await db(users.adminA).rpc(fn, args)).error?.code, "42501", fn);
  }
});
test("fase051 função crm-members: recusa sem sessão, vendedor, dados inválidos e e-mail que já é membro", async () => {
  const call = async (client: SupabaseClient, body: Record<string, unknown>) => {
    const { error } = await client.functions.invoke("crm-members", { body });
    assert.ok(error, "deveria recusar");
    const res = (error as { context?: Response }).context!;
    const payload = (await res.json()) as { error?: { code?: string } };
    return [res.status, payload.error?.code];
  };
  const create = { action: "create", companyId: A, email: users.sellerA.email, fullName: "Teste Remoto", role: "seller" };
  assert.equal((await call(mk(), create))[0], 401);
  assert.deepEqual(await call(users.sellerA.c!, create), [403, "forbidden"]);
  assert.deepEqual(await call(users.adminB.c!, create), [403, "forbidden"]);
  assert.deepEqual(await call(users.adminA.c!, { ...create, role: "owner" }), [400, "invalid_request"]);
  assert.deepEqual(await call(users.adminA.c!, create), [409, "already_member"]);
  const member = await db(users.adminA).from("members").select("id").eq("company_id", A).eq("user_id", users.sellerA.id!).single();
  assert.deepEqual(await call(users.adminA.c!, { action: "reset_password", memberId: member.data!.id }), [409, "reset_not_allowed"]);
});
test("fase051 QA: tarefas acompanham o negócio, sem INSERT direto e marca de senha escondida", async () => {
  const st = await db(users.sellerA).from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("position", 1).single();
  const opp = await db(users.sellerA).from("opportunities")
    .insert({ company_id: A, client_id: cA, stage_id: st.data!.id, title: `Duas etapas ${RUN}` }).select("id").single();
  assert.equal(opp.error, null, opp.error?.message);
  const task = await db(users.sellerA).from("activities")
    .insert({ company_id: A, client_id: cA, opportunity_id: opp.data!.id, activity_type: "call", title: `Ligar ${RUN}`, due_at: new Date().toISOString() })
    .select("id").single();
  assert.equal(task.error, null, task.error?.message);

  const assign = async (owner: string | null) =>
    assert.equal((await db(users.adminA).from("opportunities").update({ owner_id: owner }).eq("id", opp.data!.id)).error, null);
  const ownerNow = async () => (await db(users.adminA).from("activities").select("owner_id").eq("id", task.data!.id).single()).data!.owner_id;
  await assign(null);
  assert.equal(await ownerNow(), null);
  assert.equal((await db(users.sellerA).from("activities").select("id").eq("id", task.data!.id)).data!.length, 0);
  await assign(users.adminA.id!);
  assert.equal(await ownerNow(), users.adminA.id);

  const insert = await db(users.adminA).from("members").insert({ company_id: A, user_id: users.noMember.id, commercial_role: "seller" });
  assert.equal(insert.error?.code, "42501");
  for (const u of [users.adminA, users.sellerA]) {
    assert.equal((await db(u).from("members").select("must_change_password")).error?.code, "42501");
  }
  assert.equal((await db(users.sellerA).from("members").select("id,full_name")).error, null);
  // Editar e ativar continuam funcionando pelas funções.
  const edit = await db(users.adminA).rpc("update_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: "seller" });
  assert.equal(edit.error, null, edit.error?.message);
  const active = await db(users.adminA).rpc("set_member_active", { p_company_id: A, p_user_id: users.sellerA.id, p_is_active: true });
  assert.equal(active.error, null, active.error?.message);
});

// ---------------- Fase 06a: dados do calendário (usa o mesmo serviço da tela) ----------------
test("fase06a calendário: período em Fortaleza, visão por papel e ações", async () => {
  const cal = (u: U) => db(u) as NonNullable<Parameters<typeof fetchCalendarActivities>[1]>;
  const st = await db(users.adminA).from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("position", 1).single();
  const make = async (u: U, who: string, dueAt: string) => {
    const client = await db(u).from("clients").insert({ company_id: A, name: `Agenda ${who} ${RUN}`, client_type: "pf" }).select("id").single();
    assert.equal(client.error, null, client.error?.message);
    const opp = await db(u).from("opportunities")
      .insert({ company_id: A, client_id: client.data!.id, stage_id: st.data!.id, owner_id: u.id, title: `Obra ${who} ${RUN}` }).select("id").single();
    assert.equal(opp.error, null, opp.error?.message);
    const task = await db(u).from("activities")
      .insert({ company_id: A, client_id: client.data!.id, opportunity_id: opp.data!.id, activity_type: "call", title: `Ligar ${who} ${RUN}`, due_at: dueAt, owner_id: u.id })
      .select("id").single();
    assert.equal(task.error, null, task.error?.message);
    return task.data!.id as string;
  };
  // Dia longe no passado, para já nascer atrasada. 22h de Fortaleza = 01h UTC do dia seguinte.
  const mine = await make(users.sellerA, "vendedor", "2020-03-10T22:00:00-03:00");
  const theirs = await make(users.adminA, "admin", "2020-03-11T00:00:00-03:00");

  const list = async (u: U, from: string, to = from, ownerId?: string) =>
    (await fetchCalendarActivities({ companyId: A, from, to, ownerId }, cal(u))).filter((a) => a.title.includes(RUN));
  const ids = async (...args: Parameters<typeof list>) => (await list(...args)).map((a) => a.id);

  const [item] = await list(users.sellerA, "2020-03-10");
  assert.equal(item.id, mine);
  assert.equal(fortalezaDay(item.due_at), "2020-03-10");
  assert.equal(isActivityOverdue(item), true);
  assert.equal(item.client_name, `Agenda vendedor ${RUN}`);
  assert.equal(item.opportunity_title, `Obra vendedor ${RUN}`);
  assert.ok(item.owner_name, "nome do responsável");

  assert.deepEqual(await ids(users.sellerA, "2020-03-10", "2020-03-11"), [mine]);
  assert.deepEqual(await ids(users.sellerA, "2020-03-10", "2020-03-11", users.adminA.id), []);
  assert.deepEqual(await ids(users.adminA, "2020-03-10", "2020-03-11"), [mine, theirs]);
  assert.deepEqual(await ids(users.adminA, "2020-03-11"), [theirs]);
  assert.deepEqual(await ids(users.adminA, "2020-03-10", "2020-03-11", users.sellerA.id), [mine]);
  assert.deepEqual(await ids(users.adminB, "2020-03-10", "2020-03-11"), []);

  // O CSV de atividades lê a mesma função: confere junções, ordem e período na API de verdade.
  const csv = async (u: U) => (await fetchExportActivities({ companyId: A, from: "2020-03-10", to: "2020-03-11" }, cal(u)))
    .map((a) => a.title).filter((t) => t.includes(RUN));
  assert.deepEqual(await csv(users.sellerA), [`Ligar vendedor ${RUN}`]);
  assert.deepEqual(await csv(users.adminA), [`Ligar vendedor ${RUN}`, `Ligar admin ${RUN}`]);
  assert.deepEqual(await csv(users.adminB), []);

  const notFound = (e: unknown) => e instanceof CalendarError && e.code === "not_found";
  for (const u of [users.sellerA, users.adminB]) {
    await assert.rejects(completeCalendarActivity(A, theirs, cal(u)), notFound);
    await assert.rejects(reopenCalendarActivity(A, theirs, cal(u)), notFound);
    await assert.rejects(rescheduleCalendarActivity(A, theirs, "2020-04-01T10:00:00-03:00", cal(u)), notFound);
    await assert.rejects(editCalendarActivity(A, theirs, { title: `Invadida ${RUN}` }, cal(u)), notFound);
  }
  const [untouched] = await list(users.adminA, "2020-03-11");
  assert.deepEqual([untouched.title, untouched.completed_at], [`Ligar admin ${RUN}`, null]);

  await completeCalendarActivity(A, mine, cal(users.sellerA));
  const [done] = await list(users.sellerA, "2020-03-10");
  assert.ok(done.completed_at);
  assert.equal(isActivityOverdue(done), false);
  await completeCalendarActivity(A, mine, cal(users.sellerA)); // repetir não troca a data
  assert.equal((await list(users.sellerA, "2020-03-10"))[0].completed_at, done.completed_at);
  await reopenCalendarActivity(A, mine, cal(users.sellerA));
  await rescheduleCalendarActivity(A, mine, "2020-03-12T23:30:00-03:00", cal(users.sellerA));
  await editCalendarActivity(A, mine, { title: `Reunião ${RUN}`, type: "meeting", description: "Levar proposta" }, cal(users.sellerA));
  assert.deepEqual(await ids(users.sellerA, "2020-03-10"), []);
  const [moved] = await list(users.sellerA, "2020-03-12");
  assert.deepEqual([moved.title, moved.activity_type, moved.description, moved.completed_at],
    [`Reunião ${RUN}`, "meeting", "Levar proposta", null]);
  // Gestão altera a atividade do time.
  await completeCalendarActivity(A, mine, cal(users.adminA));
});

test("fase06a.1: atividade só com cliente, atrasadas antigas e reabrir depois da passagem", async () => {
  const cal = (u: U) => db(u) as NonNullable<Parameters<typeof fetchCalendarActivities>[1]>;
  const client = await db(users.sellerA).from("clients")
    .insert({ company_id: A, name: `Só cliente ${RUN}`, client_type: "pf" }).select("id").single();
  assert.equal(client.error, null, client.error?.message);
  const clientId = client.data!.id as string;
  const base = { companyId: A, type: "call" as const, dueAt: "2019-05-02T10:00:00-03:00" };

  const alone = await createCalendarActivity({ ...base, clientId, title: `Retorno ${RUN}` }, cal(users.sellerA));
  const overdue = async (u: U, before: string, ownerId?: string) =>
    (await fetchOverdueActivities({ companyId: A, before, ownerId }, cal(u))).filter((a) => a.title.includes(RUN));
  const [item] = await overdue(users.sellerA, "2019-05-03");
  assert.deepEqual([item.id, item.owner_id, item.client_name, item.opportunity_id],
    [alone, users.sellerA.id, `Só cliente ${RUN}`, null]);
  assert.deepEqual(await overdue(users.sellerA, "2019-05-02"), []);
  assert.deepEqual((await overdue(users.adminA, "2019-05-03", users.sellerA.id)).map((a) => a.id), [alone]);
  assert.deepEqual(await overdue(users.adminA, "2019-05-03", users.adminA.id), []);
  assert.deepEqual(await overdue(users.adminB, "2019-05-03"), []);
  await assert.rejects(createCalendarActivity({ ...base, clientId, title: `Invasão ${RUN}` }, cal(users.adminB)));

  const st = await db(users.sellerA).from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("position", 1).single();
  const opp = await db(users.sellerA).from("opportunities")
    .insert({ company_id: A, client_id: clientId, stage_id: st.data!.id, title: `Passagem ${RUN}` }).select("id").single();
  assert.equal(opp.error, null, opp.error?.message);
  const task = await createCalendarActivity({ ...base, opportunityId: opp.data!.id, title: `Visita N1 ${RUN}` }, cal(users.sellerA));
  await completeCalendarActivity(A, task, cal(users.sellerA));
  assert.equal((await overdue(users.sellerA, "2019-05-03")).length, 1, "concluída não é atrasada");
  const give = async (owner: U) => assert.equal(
    (await db(users.adminA).from("opportunities").update({ owner_id: owner.id }).eq("id", opp.data!.id)).error, null);

  await give(users.adminA);
  await assert.rejects(reopenCalendarActivity(A, task, cal(users.sellerA)),
    (e) => e instanceof CalendarError && /passou para outra pessoa/.test(e.message));
  const detach = await db(users.sellerA).from("activities").update({ opportunity_id: null }).eq("id", task);
  assert.equal(detach.error?.hint, "reopen_not_allowed");
  await reopenCalendarActivity(A, task, cal(users.adminA));
  await completeCalendarActivity(A, task, cal(users.adminA));
  await give(users.sellerA);
  await reopenCalendarActivity(A, task, cal(users.sellerA));
});

test("fase06d: datas fora da faixa são recusadas e a tarefa concluída de negócio passado fica travada", async () => {
  const seller = db(users.sellerA);
  const cal = (u: U) => db(u) as NonNullable<Parameters<typeof fetchCalendarActivities>[1]>;
  const client = await seller.from("clients").insert({ company_id: A, name: `Datas ${RUN}`, client_type: "pf" }).select("id").single();
  assert.equal(client.error, null, client.error?.message);
  const clientId = client.data!.id as string;
  const st = await seller.from("pipeline_stages").select("id").eq("pipeline_id", sales[A]).eq("position", 1).single();
  const opp = await seller.from("opportunities")
    .insert({ company_id: A, client_id: clientId, stage_id: st.data!.id, title: `Datas ${RUN}` }).select("id").single();
  assert.equal(opp.error, null, opp.error?.message);

  // A1: direto pela API, como no relatório do QA.
  const task = { company_id: A, opportunity_id: opp.data!.id, client_id: clientId, activity_type: "call", title: `Datas ${RUN}` };
  for (const due_at of ["-infinity", "infinity", "4000-01-01 00:00:00+00 BC", "20000-01-01T00:00:00Z"]) {
    for (const row of [{ ...task, due_at }, { ...task, due_at: "2019-06-01T10:00:00-03:00", completed_at: due_at }]) {
      const r = await seller.from("activities").insert(row).select("id");
      assert.match(r.error?.message ?? "", /_date_range/, `aceitou ${due_at}`);
    }
    for (const patch of [{ next_activity_at: due_at }, { created_at: due_at }]) {
      const r = await seller.from("opportunities").update(patch).eq("id", opp.data!.id).select("id");
      assert.match(r.error?.message ?? "", /_date_range/, `aceitou ${Object.keys(patch)} ${due_at}`);
    }
  }
  const close = await seller.from("opportunities").update({ expected_close_date: "20000-01-01" }).eq("id", opp.data!.id).select("id");
  assert.match(close.error?.message ?? "", /_date_range/);

  // D38: concluída num negócio que passou para outra pessoa.
  const done = await createCalendarActivity(
    { companyId: A, opportunityId: opp.data!.id, type: "call", title: `Feita ${RUN}`, dueAt: "2019-06-01T10:00:00-03:00" }, cal(users.sellerA));
  await completeCalendarActivity(A, done, cal(users.sellerA));
  const give = async (owner: U) => assert.equal(
    (await db(users.adminA).from("opportunities").update({ owner_id: owner.id }).eq("id", opp.data!.id)).error, null);
  await give(users.adminA);
  const locked = (e: unknown) => e instanceof CalendarError && /passou para outra pessoa/.test(e.message);
  await assert.rejects(rescheduleCalendarActivity(A, done, "2019-06-02T10:00:00-03:00", cal(users.sellerA)), locked);
  for (const patch of [{ title: `Mudada ${RUN}` }, { description: "mudada" }]) {
    const r = await seller.from("activities").update(patch).eq("id", done).select("id");
    assert.equal(r.error?.hint, "done_task_locked", Object.keys(patch)[0]);
  }
  await rescheduleCalendarActivity(A, done, "2019-06-02T10:00:00-03:00", cal(users.adminA));
  await give(users.sellerA);
  await rescheduleCalendarActivity(A, done, "2019-06-03T10:00:00-03:00", cal(users.sellerA));
});

type Deal = {
  client_id: string; stage_id: string; estimated_value: number | null; created_at: string;
  won_at: string | null; lost_at: string | null; last_movement_at: string;
};

/**
 * Conferência da Fase 07a: os mesmos números somados aqui, a partir das linhas
 * que o RLS entrega a quem está logado, sem usar as funções de relatório.
 */
async function handCount(u: U, company: string, from: string, to: string) {
  const { start, end } = periodBounds(from, to);
  const inPeriod = (at: string | null) => at !== null && Date.parse(at) >= Date.parse(start) && Date.parse(at) < Date.parse(end);
  // A API entrega no máximo 1000 linhas por vez, e o dev acumula cards arquivados de teste.
  const all = async <T,>(table: string, columns: string) => {
    const rows: T[] = [];
    for (let from = 0; ; from += 1000) {
      const r = await db(u).from(table).select(columns).eq("company_id", company).order("id").range(from, from + 999);
      assert.equal(r.error, null, r.error?.message);
      rows.push(...(r.data as unknown as T[]));
      if (r.data!.length < 1000) return rows;
    }
  };
  type Card = {
    id: string; client_id: string; estimated_value: number | null; archived_at: string | null;
  };
  type Passage = {
    opportunity_id: string; pipeline_id: string; stage_id: string; responsible_id: string | null; entered_at: string;
    won_at: string | null; lost_at: string | null; last_movement_at: string; removed_at: string | null;
  };
  const cards = new Map((await all<Card>("opportunities", "id, client_id, estimated_value, archived_at")).map((x) => [x.id, x]));
  const inSales = (await all<Passage>("card_passages",
    "opportunity_id, pipeline_id, stage_id, responsible_id, entered_at, won_at, lost_at, last_movement_at, removed_at"))
    .filter((p) => p.pipeline_id === sales[company] && !p.removed_at);
  const stages = new Map((await all<{ id: string; stage_type: string; stage_key: string | null }>(
    "pipeline_stages", "id, stage_type, stage_key")).map((x) => [x.id, x]));
  const tasks = await all<{
    opportunity_id: string | null; pipeline_id: string | null; client_id: string | null; owner_id: string | null;
    due_at: string; completed_at: string | null;
  }>("activities", "opportunity_id, pipeline_id, client_id, owner_id, due_at, completed_at");
  const gone = new Set((await all<{ id: string; archived_at: string | null }>("clients", "id, archived_at"))
    .filter((x) => x.archived_at).map((x) => x.id));
  const settings = await db(u).from("company_settings").select("stalled_days, proposal_stage_keys").eq("company_id", company).maybeSingle();
  assert.equal(settings.error, null, settings.error?.message);
  const days = settings.data?.stalled_days ?? 7;
  const keys: string[] = settings.data?.proposal_stage_keys ?? ["proposal_drafting", "proposal_sent"];

  // Vendedor vê cards em que só participa, mas soma apenas as passagens e tarefas dele.
  const seesAll = u !== users.sellerA;
  const live: Deal[] = inSales.flatMap((p) => {
    const card = cards.get(p.opportunity_id);
    if (!card || card.archived_at || (!seesAll && p.responsible_id !== u.id)) return [];
    return [{ ...p, client_id: card.client_id, estimated_value: card.estimated_value, created_at: p.entered_at }];
  });
  const type = (d: Deal) => stages.get(d.stage_id)!.stage_type;
  const open = live.filter((d) => type(d) === "open");
  const won = live.filter((d) => type(d) === "won" && inPeriod(d.won_at));
  const lost = live.filter((d) => type(d) === "lost" && inPeriod(d.lost_at));
  const sum = (list: Deal[]) => Math.round(list.reduce((t, d) => t + Number(d.estimated_value ?? 0), 0) * 100) / 100;
  // Tarefa de card só entra se for de "Vendas", com o card ainda no funil e não arquivado.
  const salesCards = new Set(inSales.map((p) => p.opportunity_id).filter((id) => !cards.get(id)?.archived_at
    && !gone.has(cards.get(id)?.client_id ?? "")));
  const visible = tasks.filter((t) => (seesAll || t.owner_id === u.id) && !gone.has(t.client_id!)
    && (t.opportunity_id === null || (t.pipeline_id === sales[company] && salesCards.has(t.opportunity_id))));
  return {
    now: {
      open_count: open.length,
      open_value: sum(open),
      proposal_count: open.filter((d) => keys.includes(stages.get(d.stage_id)!.stage_key ?? "")).length,
      stalled_count: open.filter((d) => Date.now() - Date.parse(d.last_movement_at) >= days * 86_400_000).length,
      stalled_days: days,
      overdue_count: visible.filter((t) => isActivityOverdue(t)).length,
    },
    in_period: {
      new_count: live.filter((d) => inPeriod(d.created_at)).length,
      won_count: won.length,
      won_value: sum(won),
      lost_count: lost.length,
      conversion_rate: won.length + lost.length ? Number((won.length / (won.length + lost.length)).toFixed(4)) : null,
      done_count: visible.filter((t) => inPeriod(t.completed_at)).length,
    },
  };
}

test("fase07a: relatório bate com a conferência e o vendedor só soma o que é dele", async () => {
  const api = (u: U) => db(u) as NonNullable<Parameters<typeof fetchReport>[1]>;
  const today = fortalezaDay(new Date().toISOString());
  const month = reportPeriod("month", today);
  const report = (u: U, ownerId?: string) => fetchReport({ companyId: A, ...month, ownerId }, api(u));
  const before = await report(users.sellerA);
  const beforeAdmin = await report(users.adminA);

  // O vendedor ganha um negócio, perde outro e deixa uma tarefa atrasada; o admin ganha um que não é dele.
  const stages = await db(users.sellerA).from("pipeline_stages").select("id, stage_type, position").eq("pipeline_id", sales[A]).order("position");
  assert.equal(stages.error, null, stages.error?.message);
  const stageOf = (type: string) => stages.data!.find((x) => x.stage_type === type)!.id as string;
  const newDeal = async (u: U, title: string, value: number, to: "won" | "lost") => {
    const made = await db(u).rpc("create_opportunity", {
      p_company_id: A, p_client_id: null, p_client: { name: `${title} ${RUN}`, client_type: "pf" },
      p_opportunity: { title: `${title} ${RUN}`, estimated_value: String(value) },
    });
    assert.equal(made.error, null, made.error?.message);
    const row = made.data as { id: string; client_id: string };
    const moved = await db(u).rpc("move_opportunity", {
      p_opportunity_id: row.id, p_to_stage_id: stageOf(to), p_expected_stage_id: stageOf("open"),
      p_lost_reason: to === "lost" ? `Motivo ${RUN}` : null, p_note: null,
    });
    assert.equal(moved.error, null, moved.error?.message);
    return row;
  };
  const sold = await newDeal(users.sellerA, "Ganho", 1234.56, "won");
  await newDeal(users.sellerA, "Perdido", 500, "lost");
  await newDeal(users.adminA, "Do admin", 9000, "won");
  const late = await db(users.sellerA).from("activities").insert({
    company_id: A, opportunity_id: sold.id, client_id: sold.client_id, activity_type: "call",
    title: `Atrasada ${RUN}`, due_at: "2019-07-01T10:00:00-03:00",
  }).select("id");
  assert.equal(late.error, null, late.error?.message);

  for (const u of [users.sellerA, users.adminA]) {
    const { now, in_period } = await report(u);
    assert.deepEqual({ now, in_period }, await handCount(u, A, month.from, month.to), u.email);
  }

  const mine = await report(users.sellerA);
  const delta = (key: "new_count" | "won_count" | "won_value" | "lost_count", a = mine, b = before) =>
    Math.round((a.in_period[key] - b.in_period[key]) * 100) / 100;
  assert.deepEqual([delta("new_count"), delta("won_count"), delta("won_value"), delta("lost_count")], [2, 1, 1234.56, 1]);
  assert.equal(mine.now.overdue_count - before.now.overdue_count, 1);
  assert.deepEqual(mine.sellers.map((x) => x.user_id), [users.sellerA.id]);
  assert.deepEqual(mine.loss_reasons.filter((x) => x.reason.includes(RUN)).map((x) => [x.lost_count, x.lost_value]), [[1, 500]]);

  const team = await report(users.adminA);
  assert.deepEqual([delta("won_count", team, beforeAdmin), delta("won_value", team, beforeAdmin)], [2, 10234.56]);
  assert.equal(team.sellers.find((x) => x.user_id === users.sellerA.id)!.won_value, mine.in_period.won_value);
  assert.equal(Math.round(team.sellers.reduce((t, x) => t + x.won_value, 0) * 100) / 100, team.in_period.won_value);
  assert.deepEqual((await report(users.adminA, users.sellerA.id)).in_period, mine.in_period);

  const other = await report(users.sellerA, users.adminA.id);
  assert.deepEqual([other.in_period.won_value, other.now.open_count, other.sellers, other.loss_reasons], [0, 0, [], []]);
  for (const u of [users.adminB, users.noMember, users.inactive]) {
    await assert.rejects(report(u), (e) => e instanceof ReportError && /não tem permissão/.test(e.message), u.email);
  }
  const anon = await mk().schema("crm").rpc("report_overview", { p_company_id: A, p_from: month.from, p_to: month.to });
  assert.ok(anon.error, "anon não pode consultar");
  await assert.rejects(fetchReport({ companyId: A, from: month.to, to: month.from }, api(users.adminA)),
    (e) => e instanceof ReportError && /anterior ao início/.test(e.message));
});

// ---------------- Fases 08 e 08.1: vários funis e card único, contra a API de verdade ----------------
type ServiceDb = NonNullable<Parameters<typeof fetchReport>[1]>;
const api = (u: U) => db(u) as ServiceDb;
/** Cria um card (e o cliente dele) em "Vendas" pela função que a tela usa. */
async function newCard(u: U, name: string) {
  const made = await db(u).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null, p_client: { name: `${name} ${RUN}`, client_type: "pf" },
    p_opportunity: { title: `${name} ${RUN}` },
  });
  assert.equal(made.error, null, made.error?.message);
  return made.data as { id: string; company_id: string; client_id: string; stage_id: string; origin_opportunity_id: string | null };
}
async function funnels() {
  const list = await fetchPipelines(A, api(users.adminA));
  const get = (name: string) => {
    const found = list.find((p) => p.name === name);
    assert.ok(found, `o funil ${name} deveria existir (se foi renomeado no dev, ajuste o teste)`);
    return found;
  };
  return { vendas: get("Vendas"), sdr: get("SDR"), projetos: get("Projetos"), financeiro: get("Financeiro"),
    compras: get("Compras"), instalacao: get("Instalação"), posVenda: get("Pós-venda") };
}
const stagesOf = async (pipelineId: string) => {
  const all = await fetchStages(A, pipelineId, {}, api(users.adminA));
  return { open: all.filter((x) => x.stage_type === "open"), won: all.find((x) => x.stage_type === "won")! };
};
const move = (u: U, card: string, to: string, expected: string, note: string | null = null) => db(u).rpc("move_opportunity", {
  p_opportunity_id: card, p_to_stage_id: to, p_expected_stage_id: expected, p_lost_reason: null, p_note: note,
});
const roleId = async (name: string) => {
  const found = (await fetchCardRoleTypes(A, api(users.adminA))).find((r) => r.name === name);
  assert.ok(found, `o papel ${name} deveria existir`);
  return found.id;
};
const sees = async (u: U, card: string) =>
  (await db(u).from("opportunities").select("id").eq("id", card)).data!.length === 1;

test("fase081: enviar abre passagem no mesmo card; serviços, filtros e nome do funil", async () => {
  const seller = api(users.sellerA);
  const { vendas, sdr, compras } = await funnels();
  assert.equal(vendas.id, sales[A]);
  assert.equal((await fetchStages(A, undefined, {}, seller)).length, 9);
  assert.ok((await fetchStages(A, sdr.id, {}, seller)).every((s) => s.pipeline_id === sdr.id));

  const card = await newCard(users.sellerA, "Funis");
  const sent = await sendToPipeline(card.id, sdr.id, null, seller);
  assert.equal((await sendToPipeline(card.id, sdr.id, null, seller)).id, sent.id, "repetir devolve a mesma passagem");
  await assert.rejects(sendToPipeline(card.id, compras.id, users.adminA.id, seller), /responsável de outro setor/);

  const passages = await fetchCardPassages(card.id, seller);
  assert.deepEqual(passages.map((p) => [p.pipeline?.name, p.responsible_id]),
    [["Vendas", users.sellerA.id], ["SDR", null]], "papel SDR vazio: passagem sem responsável");
  assert.equal(passages[1].id, sent.id);
  const links = await fetchCardLinks(card, seller);
  assert.deepEqual([links.origin, links.sent], [null, []], "não existe mais cópia");

  const inSales = (await fetchOpportunities(A, undefined, seller)).find((o) => o.id === card.id)!;
  const inSdr = (await fetchOpportunities(A, sdr.id, seller)).find((o) => o.id === card.id)!;
  assert.deepEqual([inSales.pipeline_id, inSdr.pipeline_id, inSdr.passage_id], [vendas.id, sdr.id, sent.id]);
  assert.equal(inSdr.client?.name, `Funis ${RUN}`);
  assert.deepEqual(inSdr.other_pipeline_ids, [vendas.id]);

  const today = fortalezaDay(new Date().toISOString());
  const query = { companyId: A, from: today, to: today };
  const inExport = async (u: ServiceDb) => (await fetchExportDeals({ ...query, pipelineId: sdr.id }, u))
    .find((d) => d.title === `Funis ${RUN}`);
  assert.equal((await inExport(api(users.adminA)))?.pipeline?.name, "SDR");
  assert.equal(await inExport(seller), undefined, "passagem sem responsável não é número do vendedor");
  assert.ok((await fetchReport({ ...query, pipelineId: sdr.id }, api(users.adminA))).now.open_count >= 1);

  const added = await db(users.sellerA).from("activities").insert({
    company_id: A, opportunity_id: card.id, client_id: card.client_id, pipeline_id: sdr.id,
    activity_type: "call", title: `No SDR ${RUN}`, due_at: new Date().toISOString(),
  });
  assert.equal(added.error, null, added.error?.message);
  const calendar = await fetchCalendarActivities(query, seller);
  assert.equal(calendar.find((a) => a.title === `No SDR ${RUN}`)?.pipeline_name, "SDR");
  assert.ok((await fetchExportActivities({ ...query, pipelineId: sdr.id }, seller)).some((a) => a.title === `No SDR ${RUN}`));
  assert.ok(!(await fetchExportActivities(query, seller)).some((a) => a.title === `No SDR ${RUN}`));

  // Só a gestão troca o responsável e tira o card de um funil; o de origem não sai.
  await assert.rejects(setPassageResponsible(sent.id, users.adminA.id!, seller), /gerente|permissão/);
  await assert.rejects(removePassage(sent.id, seller), /gerente|permissão/);
  await assert.rejects(removePassage(passages[0].id, api(users.adminA)), /funil de origem|Arquive/i);
  await removePassage(sent.id, api(users.adminA));
  assert.equal((await fetchCardPassages(card.id, seller)).length, 1);
});

test("fase081: ganhar em Vendas abre os próximos funis e o banco bloqueia o laço", async () => {
  const admin = api(users.adminA);
  const { vendas, financeiro, projetos, compras, instalacao } = await funnels();
  const card = await newCard(users.sellerA, "Sequência");
  const won = (await fetchStages(A, undefined, {}, admin)).find((x) => x.stage_type === "won")!;
  const moved = await move(users.sellerA, card.id, won.id, card.stage_id);
  assert.equal(moved.error, null, moved.error?.message);

  const passages = await fetchCardPassages(card.id, admin);
  assert.deepEqual(passages.map((p) => p.pipeline!.name).sort(),
    ["Compras", "Financeiro", "Instalação", "Projetos", "Vendas"]);
  assert.equal(passages.find((p) => p.pipeline_id === projetos.id)!.responsible_id, null, "papel Projetista vazio");

  const rules = await fetchSequenceRules(A, admin);
  for (const to of [financeiro, projetos, compras, instalacao]) {
    assert.ok(rules.some((r) => r.from_pipeline_id === vendas.id && r.to_pipeline_id === to.id), to.name);
  }
  await assert.rejects(createSequenceRule(instalacao.id, vendas.id, null, admin), /volta|laço|círculo/i);
  await assert.rejects(createSequenceRule(compras.id, financeiro.id, null, api(users.sellerA)), /administrador|permissão/);
  assert.equal((await fetchSequenceRules(A, admin)).length, rules.length, "nada foi gravado");
});

test("fase081: quem tem papel vê o card inteiro e a linha do tempo; sem o papel deixa de ver", async () => {
  const admin = api(users.adminA);
  const seller = api(users.sellerA);
  const { sdr, projetos } = await funnels();
  const card = await newCard(users.adminA, "Papéis");
  await sendToPipeline(card.id, sdr.id, null, admin);
  await sendToPipeline(card.id, projetos.id, null, admin);
  const note = await db(users.adminA).from("notes").insert({
    company_id: A, opportunity_id: card.id, client_id: card.client_id, pipeline_id: sdr.id, body: `Obs SDR ${RUN}`,
  });
  assert.equal(note.error, null, note.error?.message);
  const { open: [first, second], won } = await stagesOf(sdr.id);
  const moved = await move(users.adminA, card.id, second.id, first.id);
  assert.equal(moved.error, null, moved.error?.message);

  assert.equal(await sees(users.sellerA, card.id), false);
  assert.deepEqual(await fetchCardPassages(card.id, seller), []);
  assert.deepEqual(await fetchCardTimeline(card.id, {}, seller), []);
  const tecnico = await roleId("Técnico");
  await assert.rejects(setCardRole(card.id, tecnico, users.sellerA.id!, seller), /não encontrad|gerente|permissão/i);

  await setCardRole(card.id, tecnico, users.sellerA.id!, admin);
  assert.equal(await sees(users.sellerA, card.id), true);
  assert.equal((await fetchCardPassages(card.id, seller)).length, 3);
  assert.deepEqual(await fetchCardRoles(card.id, seller), [{ role_id: tecnico, user_id: users.sellerA.id }]);
  assert.equal((await db(users.sellerA).from("clients").select("id").eq("id", card.client_id)).data!.length, 1);
  const timeline = await fetchCardTimeline(card.id, {}, seller);
  assert.ok(timeline.some((i) => i.body === `Obs SDR ${RUN}` && i.pipeline_name === "SDR" && i.author_id === users.adminA.id));
  assert.ok(timeline.some((i) => i.kind === "movement" && i.pipeline_id === sdr.id));
  assert.deepEqual((await fetchCardTimeline(card.id, { types: ["note"], pipelineId: sdr.id }, seller)).map((i) => i.body),
    [`Obs SDR ${RUN}`]);
  // Ver não é mover: a passagem do SDR não é dele.
  assert.equal((await move(users.sellerA, card.id, won.id, second.id)).error?.hint, "not_responsible");

  // Papel do setor: quem vira Projetista passa a ser o responsável da passagem de Projetos.
  const projetista = await roleId("Projetista");
  await setCardRole(card.id, projetista, users.sellerA.id!, admin);
  const project = (await fetchCardPassages(card.id, seller)).find((p) => p.pipeline_id === projetos.id)!;
  assert.equal(project.responsible_id, users.sellerA.id);
  const { open: [p1, p2] } = await stagesOf(projetos.id);
  const own = await move(users.sellerA, card.id, p2.id, p1.id);
  assert.equal(own.error, null, own.error?.message);

  await setCardRole(card.id, projetista, null, admin);
  await setCardRole(card.id, tecnico, null, admin);
  assert.equal(await sees(users.sellerA, card.id), false);
  assert.equal(await sees(users.adminB, card.id), false);
});

test("fase081 disputa: chamadas ao mesmo tempo não duplicam nem se atropelam", async () => {
  const admin = api(users.adminA);
  const seller = api(users.sellerA);
  const { vendas, sdr, projetos } = await funnels();

  // Enviar 6 vezes juntas: uma passagem só.
  const card = await newCard(users.sellerA, "Disputa envio");
  const sent = await Promise.all(Array.from({ length: 6 }, () => sendToPipeline(card.id, sdr.id, null, seller)));
  assert.equal(new Set(sent.map((x) => x.id)).size, 1);
  assert.equal((await fetchCardPassages(card.id, seller)).filter((p) => p.pipeline_id === sdr.id).length, 1);

  // Duas pessoas movendo a mesma passagem (origem e outro funil): uma ganha, a outra é avisada.
  await setPassageResponsible(sent[0].id, users.sellerA.id!, admin);
  const inSales = await stagesOf(vendas.id);
  const inSdr = await stagesOf(sdr.id);
  for (const [funnel, from, one, two] of [
    [vendas, inSales.open[0], inSales.open[1], inSales.open[2]],
    [sdr, inSdr.open[0], inSdr.open[1], inSdr.won],
  ] as const) {
    const results = await Promise.all([
      move(users.sellerA, card.id, one.id, from.id, `Disputa ${RUN}`),
      move(users.adminA, card.id, two.id, from.id, `Disputa ${RUN}`),
    ]);
    assert.deepEqual(results.map((r) => r.error?.hint ?? "ok").sort(), ["ok", "stage_conflict"], funnel.name);
    const now = (await fetchCardPassages(card.id, admin)).find((p) => p.pipeline_id === funnel.id)!;
    assert.equal(now.stage_id, results[0].error ? two.id : one.id, funnel.name);
  }
  const notes = await db(users.adminA).from("notes").select("id").eq("opportunity_id", card.id);
  assert.equal(notes.data!.length, 2, "só quem moveu gravou a observação");

  // O mesmo ganho disparado duas vezes: a sequência abre cada funil uma vez.
  const second = await newCard(users.sellerA, "Disputa ganho");
  const won = (await fetchStages(A, undefined, {}, admin)).find((x) => x.stage_type === "won")!;
  await Promise.all([1, 2, 3].map(() => move(users.sellerA, second.id, won.id, second.stage_id)));
  const names = (await fetchCardPassages(second.id, admin)).map((p) => p.pipeline_id);
  assert.equal(names.length, 5);
  assert.equal(new Set(names).size, 5);

  // Dois gestos no mesmo papel: fica uma pessoa só.
  const projetista = await roleId("Projetista");
  await Promise.all([users.sellerA.id!, users.adminA.id!].map((id) => setCardRole(second.id, projetista, id, admin)));
  const held = (await fetchCardRoles(second.id, admin)).filter((r) => r.role_id === projetista);
  assert.equal(held.length, 1);
  const project = (await fetchCardPassages(second.id, admin)).find((p) => p.pipeline_id === projetos.id)!;
  assert.equal(project.responsible_id, held[0].user_id, "a passagem acompanha quem ficou no papel");
});
