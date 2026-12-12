/**
 * Homologação REMOTA do schema crm contra o projeto Supabase de DESENVOLVIMENTO.
 *
 * - Usa só a chave pública (publishable/anon) e logins reais (e-mail e senha).
 * - Nunca usa service_role.
 * - Recusa rodar se a URL não for a do projeto de dev configurado em
 *   CRM_DEV_PROJECT_REF (proteção contra apontar para produção).
 *
 * Execução (no PC):  npm.cmd run test:remote
 * Credenciais em .env.test.local (ignorado pelo Git). Ver docs/DEVELOPMENT-RULES.md.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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
const created = { clients: [] as string[], opps: [] as string[] };

before(async () => {
  for (const u of Object.values(users)) {
    u.c = mk();
    const { data, error } = await u.c.auth.signInWithPassword({ email: u.email, password: u.password });
    if (error) throw new Error(`login falhou para ${u.email}: ${error.message}`);
    u.id = data.user!.id;
  }
});

after(async () => {
  // limpeza feita pelo admin da própria empresa (exclusão física é só de admin)
  const a = db(users.adminA), b = db(users.adminB);
  if (created.opps.length) await a.from("opportunities").delete().in("id", created.opps);
  await a.from("clients").delete().like("name", `%${RUN}%`);
  await b.from("clients").delete().like("name", `%${RUN}%`);
  for (const u of Object.values(users)) await u.c?.auth.signOut();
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
  const a = await db(users.adminA).from("pipeline_stages").select("company_id");
  const b = await db(users.adminB).from("pipeline_stages").select("company_id");
  assert.equal(a.data!.length, 9); assert.ok(a.data!.every((s) => s.company_id === A));
  assert.equal(b.data!.length, 9); assert.ok(b.data!.every((s) => s.company_id === B));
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
    .insert({ company_id: A, name: `Cliente A ${RUN}`, client_type: "pf", document: "52998224725", created_by: users.adminB.id })
    .select().single();
  assert.equal(error, null, error?.message);
  cA = data!.id; created.clients.push(cA);
  assert.equal(data!.created_by, users.sellerA.id, "created_by enviado pelo cliente deve ser ignorado");
});
test("clientes: vendedorA não cria cliente na B", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: B, name: `Invasão ${RUN}` });
  assert.ok(error); assert.equal(error!.code, "42501");
});
test("clientes: mesmo CPF em outra empresa é permitido", async () => {
  const { data, error } = await db(users.adminB).from("clients")
    .insert({ company_id: B, name: `Cliente B ${RUN}`, client_type: "pf", document: "52998224725" }).select().single();
  assert.equal(error, null, error?.message); cB = data!.id;
});
test("clientes: CPF duplicado na mesma empresa é bloqueado", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: A, name: `Dup ${RUN}`, document: "52998224725" });
  assert.equal(error?.code, "23505");
});
test("clientes: documento com máscara/formato inválido é bloqueado", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: A, name: `Doc ${RUN}`, document: "529.982.247-25" });
  assert.equal(error?.code, "23514");
});
test("clientes: CNPJ de 14 dígitos é aceito", async () => {
  const { error } = await db(users.sellerA).from("clients").insert({ company_id: A, name: `PJ ${RUN}`, client_type: "pj", document: "11222333000181" });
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
  const st = await db(users.sellerA).from("pipeline_stages").select("id,position").eq("position", 1).single();
  const { data, error } = await db(users.sellerA).from("opportunities")
    .insert({ company_id: A, client_id: cA, stage_id: st.data!.id, owner_id: users.sellerA.id, title: `Usina 10 kWp ${RUN}`, estimated_value: 45000 })
    .select().single();
  assert.equal(error, null, error?.message); oA = data!.id; created.opps.push(oA);
});
test("oportunidades: cliente de outra empresa é recusado (FK composta)", async () => {
  const st = await db(users.adminA).from("pipeline_stages").select("id").eq("position", 1).single();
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
  const st = await db(users.sellerA).from("pipeline_stages").select("id").eq("position", 2).single();
  const up = await db(users.sellerA).from("opportunities").update({ stage_id: st.data!.id }).eq("id", oA);
  assert.equal(up.error, null);
  const { data } = await db(users.sellerA).from("audit_log").select("action,description,actor_id")
    .eq("entity_id", oA).eq("action", "stage_changed").order("id", { ascending: false }).limit(1).single();
  assert.equal(data!.description, 'Etapa alterada de "Lead recebido" para "Primeiro contato"');
  assert.equal(data!.actor_id, users.sellerA.id);
});
test("oportunidades: etapa de ganho preenche won_at", async () => {
  const st = await db(users.sellerA).from("pipeline_stages").select("id").eq("stage_type", "won").single();
  const { data } = await db(users.sellerA).from("opportunities").update({ stage_id: st.data!.id }).eq("id", oA).select().single();
  assert.ok(data!.won_at); assert.equal(data!.lost_at, null);
});
test("oportunidades: etapa de outra empresa é recusada", async () => {
  const stB = await db(users.adminB).from("pipeline_stages").select("id").eq("position", 1).single();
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
test("fase05 membros: incluir quem não é membro, ou ser recusado sem vínculo, e limpar", async () => {
  const a = db(users.adminA);
  const r = await a.rpc("add_member", { p_company_id: A, p_user_id: users.noMember.id, p_commercial_role: "seller", p_job_title: RUN });
  try {
    if (r.error) {
      // sem vínculo ativo com a empresa: recusado com a dica estável
      assert.equal(r.error.hint, "not_linked");
    } else {
      assert.equal(r.data.commercial_role, "seller");
      const dup = await a.rpc("add_member", { p_company_id: A, p_user_id: users.noMember.id, p_commercial_role: "seller" });
      assert.equal(dup.error?.hint, "already_member");
    }
  } finally {
    if (!r.error) await a.from("members").delete().eq("company_id", A).eq("user_id", users.noMember.id);
  }
  const still = await a.rpc("list_company_members", { p_company_id: A });
  assert.ok(!(still.data as MemberRowRemote[]).some((m) => m.user_id === users.noMember.id), "limpeza deve remover o membro de teste");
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

test("fase05 configurações: membro lê, só admin grava, valida e isola por empresa", async () => {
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
