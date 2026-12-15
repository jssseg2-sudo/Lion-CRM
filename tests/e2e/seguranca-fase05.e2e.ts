/**
 * Revisão de segurança da Fase 05 (Membros + Configurações do funil) pela API
 * REAL do Supabase de DESENVOLVIMENTO, com logins reais e a chave publishable.
 *
 * Simula o que um atacante com um login válido (ou sem login) faria chamando
 * a API direto, sem passar pelas telas: vendedor chamando funções de admin,
 * empresa B mexendo na A, anônimo, e-mail vazando para vendedor, validações.
 *
 * - Nunca usa service_role. Recusa rodar fora do projeto de dev.
 * - Fase 05.1: as contas CRM_TEST_NO_MEMBER_* e CRM_TEST_INACTIVE_* viraram
 *   vendedores ativos no dev. "Inativo" agora é uma conta própria de QA
 *   (e2e-f051-qa-inativo), desativada antes dos testes; "sem associação" é o
 *   admin da empresa B, que não é membro da A.
 * - Não deixa rastro: guarda o estado da equipe e das configurações da empresa A
 *   antes e confere se ficou igual no fim (after).
 * - Credenciais: .env.e2e.local (ignorado pelo Git). Nunca vão para docs/relatórios.
 *
 * Execução: npm run test:e2e   (ou só este arquivo, ver package.json)
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { account, adminA as signAdminA, deactivate, excluir } from "./fase051-contas.ts";

const env = process.env;
const URL = env.VITE_SUPABASE_URL ?? "";
const KEY = env.VITE_SUPABASE_ANON_KEY ?? "";
const DEV_REF = env.CRM_DEV_PROJECT_REF ?? "";
if (!URL || !KEY || !DEV_REF) throw new Error("Defina VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY e CRM_DEV_PROJECT_REF em .env.e2e.local");
if (URL.includes("egwhcudzvuiymgeqxaph") || !URL.includes(DEV_REF)) throw new Error("Recusado: a URL não é a do projeto de desenvolvimento.");
if (KEY.startsWith("sb_secret_") || KEY.includes("c2VydmljZV9yb2xl")) throw new Error("Recusado: chave administrativa detectada.");

const A = env.CRM_TEST_COMPANY_A!;
const B = env.CRM_TEST_COMPANY_B!;
const ZERO = "00000000-0000-0000-0000-000000000000";

type U = { email: string; password: string; id?: string; c?: SupabaseClient };
const users: Record<string, U> = {
  adminA: { email: env.E2E_ADMIN_EMAIL!, password: env.E2E_ADMIN_PASSWORD! },
  sellerA: { email: env.E2E_EMAIL!, password: env.E2E_PASSWORD! },
  adminB: { email: env.CRM_TEST_ADMIN_B_EMAIL!, password: env.CRM_TEST_ADMIN_B_PASSWORD! },
  noMember: { email: env.CRM_TEST_NO_MEMBER_EMAIL!, password: env.CRM_TEST_NO_MEMBER_PASSWORD! },
  inactive: { email: env.CRM_TEST_INACTIVE_EMAIL!, password: env.CRM_TEST_INACTIVE_PASSWORD! },
};

const mk = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const crm = (u: U) => u.c!.schema("crm");
const anon = mk();

type Row = Record<string, unknown>;
const list = async (u: U, company: string) => {
  const { data, error } = await crm(u).rpc("list_company_members", { p_company_id: company });
  return { data: (data ?? []) as Row[], error };
};
const settingsOf = async (u: U, company: string) => {
  const { data } = await crm(u).from("company_settings").select("company_id, stalled_days, proposal_stage_keys").eq("company_id", company);
  return (data ?? []) as Row[];
};
const stateOf = async () => {
  const members = (await list(users.adminA, A)).data
    .map((m) => ({ user_id: m.user_id, role: m.commercial_role, job: m.job_title, active: m.is_active }))
    .sort((a, b) => String(a.user_id).localeCompare(String(b.user_id)));
  return { members, settings: await settingsOf(users.adminA, A) };
};

let before_: Awaited<ReturnType<typeof stateOf>>;
/** Membro DESATIVADO da A, com sessão aberta antes da desativação (token ainda válido). */
let disabled: U;

before(async () => {
  for (const u of Object.values(users)) {
    u.c = mk();
    const { data, error } = await u.c.auth.signInWithPassword({ email: u.email, password: u.password });
    if (error) throw new Error(`login falhou para ${u.email}: ${error.message}`);
    u.id = data.user!.id;
  }
  const admin = await signAdminA();
  const off = await account(admin, "inativo", "QA Inativo F051", "seller");
  await deactivate(admin, [off.id]);
  disabled = { email: off.email, password: off.password, id: off.id, c: off.c };
  before_ = await stateOf();
});

after(async () => {
  const now = await stateOf();
  for (const u of Object.values(users)) await u.c?.auth.signOut();
  try {
    assert.deepEqual(now, before_, "a segurança de teste deixou rastro na equipe/configurações da empresa A");
  } finally {
    if (disabled) await excluir(await signAdminA(), [disabled.id!]); // a conta de QA não fica acumulada
  }
});

/** Erro de permissão do Postgres/PostgREST (42501) ou violação de política (RLS). */
const denied = (error: { code?: string; message?: string } | null) => {
  assert.ok(error, "deveria ter sido recusado");
  assert.ok(
    error.code === "42501" || /permission denied|row-level security|not allowed|apenas administradores/i.test(error.message ?? ""),
    `esperava recusa de permissão, veio: ${error.code} ${error.message}`,
  );
};

describe("vendedor chamando funções de admin direto pela API", () => {
  test("add_member, update_member, set_member_active e list_addable_users são recusados (42501)", async () => {
    const s = users.sellerA;
    denied((await crm(s).rpc("add_member", { p_company_id: A, p_user_id: users.noMember.id, p_commercial_role: "admin", p_job_title: null })).error);
    denied((await crm(s).rpc("update_member", { p_company_id: A, p_user_id: s.id, p_commercial_role: "admin", p_job_title: null })).error);
    denied((await crm(s).rpc("set_member_active", { p_company_id: A, p_user_id: users.adminA.id, p_is_active: false })).error);
    denied((await crm(s).rpc("list_addable_users", { p_company_id: A })).error);
  });

  test("auto-promoção por PATCH direto em crm.members não altera nada (RLS)", async () => {
    const s = users.sellerA;
    const r = await crm(s).from("members").update({ commercial_role: "admin" }).eq("company_id", A).eq("user_id", s.id).select("id");
    assert.ok(r.error || (r.data ?? []).length === 0, "vendedor não pode alterar o próprio cargo comercial");
    const me = (await list(s, A)).data.find((m) => m.user_id === s.id);
    assert.equal(me?.commercial_role, "seller");
  });

  test("INSERT e DELETE diretos em crm.members são recusados para vendedor", async () => {
    const s = users.sellerA;
    const ins = await crm(s).from("members").insert({ company_id: A, user_id: users.noMember.id, commercial_role: "admin", is_active: true }).select("id");
    assert.ok(ins.error || (ins.data ?? []).length === 0);
    const del = await crm(s).from("members").delete().eq("company_id", A).eq("user_id", users.adminA.id).select("id");
    assert.ok(del.error || (del.data ?? []).length === 0);
  });

  test("vendedor não grava nem apaga company_settings", async () => {
    const s = users.sellerA;
    const ins = await crm(s).from("company_settings").upsert({ company_id: A, stalled_days: 1 }, { onConflict: "company_id" }).select();
    assert.ok(ins.error || (ins.data ?? []).length === 0, "upsert deveria falhar");
    const upd = await crm(s).from("company_settings").update({ stalled_days: 2 }).eq("company_id", A).select();
    assert.ok(upd.error || (upd.data ?? []).length === 0);
    const del = await crm(s).from("company_settings").delete().eq("company_id", A).select();
    assert.ok(del.error || (del.data ?? []).length === 0);
  });

  test("vendedor LÊ a lista de membros, mas o e-mail vem vazio em todas as linhas", async () => {
    const { data, error } = await list(users.sellerA, A);
    assert.equal(error, null);
    assert.ok(data.length >= 2);
    for (const m of data) assert.equal(m.email, null, "e-mail vazou para o vendedor em list_company_members");
    // Só as colunas esperadas (sem telefone, foto, bloqueio).
    const allowed = new Set(["member_id", "user_id", "full_name", "email", "commercial_role", "job_title", "is_active", "has_access", "created_at", "updated_at", "must_change_password", "can_manage", "can_reset_password"]);
    for (const k of Object.keys(data[0])) assert.ok(allowed.has(k), `coluna inesperada: ${k}`);
    // Fase 05.1: as permissões calculadas têm de vir sempre falsas para o vendedor.
    for (const m of data) {
      assert.equal(m.can_manage, false, "vendedor recebeu can_manage");
      assert.equal(m.can_reset_password, false, "vendedor recebeu can_reset_password");
    }
  });
});

describe("e-mail e dados pessoais para o vendedor por OUTROS caminhos", () => {
  test("crm.company_directory não entrega e-mail ao vendedor", async () => {
    const { data, error } = await crm(users.sellerA).rpc("company_directory", { p_company_id: A });
    assert.equal(error, null);
    const rows = (data ?? []) as Row[];
    assert.ok(rows.length >= 2);
    const leaked = rows.filter((r) => r.email);
    assert.equal(leaked.length, 0, `company_directory entrega e-mail de ${leaked.length} colega(s) ao vendedor (a Fase 05 promete e-mail só para administrador)`);
  });

  test("vendedor não lê public.profiles de colegas pela API (informativo, schema do Lion Systems)", async () => {
    const s = users.sellerA;
    const { data } = await s.c!.from("profiles").select("id, email").neq("id", s.id).limit(5);
    const rows = (data ?? []) as Row[];
    // Não reprova a Fase 05 (RLS do Lion Systems), só registra no relatório quando houver exposição.
    if (rows.length) console.log(`INFO: vendedor lê ${rows.length}+ perfis de outras pessoas em public.profiles (pré-existente, fora da Fase 05).`);
  });
});

describe("empresa B tentando mexer na empresa A", () => {
  test("admin da B não lista, não inclui, não edita, não desativa nem vê candidatos da A", async () => {
    const b = users.adminB;
    const l = await list(b, A);
    assert.equal(l.data.length, 0, "admin da B enxergou membros da A");
    denied((await crm(b).rpc("list_addable_users", { p_company_id: A })).error);
    denied((await crm(b).rpc("add_member", { p_company_id: A, p_user_id: users.noMember.id, p_commercial_role: "seller", p_job_title: null })).error);
    denied((await crm(b).rpc("update_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: "admin", p_job_title: "x" })).error);
    denied((await crm(b).rpc("set_member_active", { p_company_id: A, p_user_id: users.sellerA.id, p_is_active: false })).error);
  });

  test("admin da B não lê, grava nem apaga as configurações da A", async () => {
    const b = users.adminB;
    assert.equal((await settingsOf(b, A)).length, 0);
    const ins = await crm(b).from("company_settings").upsert({ company_id: A, stalled_days: 3 }, { onConflict: "company_id" }).select();
    assert.ok(ins.error || (ins.data ?? []).length === 0);
    const upd = await crm(b).from("company_settings").update({ stalled_days: 3 }).eq("company_id", A).select();
    assert.ok(upd.error || (upd.data ?? []).length === 0);
    const del = await crm(b).from("company_settings").delete().eq("company_id", A).select();
    assert.ok(del.error || (del.data ?? []).length === 0);
  });

  test("admin da A não consegue plantar membro nem configuração na empresa B", async () => {
    const a = users.adminA;
    const m = await crm(a).from("members").insert({ company_id: B, user_id: users.noMember.id, commercial_role: "admin", is_active: true }).select("id");
    assert.ok(m.error || (m.data ?? []).length === 0, "admin da A inseriu membro na B");
    const s = await crm(a).from("company_settings").insert({ company_id: B, stalled_days: 1 }).select();
    assert.ok(s.error || (s.data ?? []).length === 0, "admin da A gravou configuração na B");
  });

  test("mudar company_id de um membro (levar a linha para a B) é recusado", async () => {
    const a = users.adminA;
    const r = await crm(a).from("members").update({ company_id: B }).eq("company_id", A).eq("user_id", users.sellerA.id).select("id");
    assert.ok(r.error || (r.data ?? []).length === 0, "company_id de membro foi alterado");
  });

  test("is_active_member só responde sobre a própria empresa", async () => {
    const own = await crm(users.sellerA).rpc("is_active_member", { p_company_id: A, p_user_id: users.adminA.id });
    assert.equal(own.data, true);
    const other = await crm(users.adminB).rpc("is_active_member", { p_company_id: A, p_user_id: users.adminA.id });
    assert.equal(other.data, false, "admin da B conseguiu descobrir membros da A");
  });
});

describe("anônimo, sem associação e membro inativo", () => {
  test("anon não executa nenhuma função nova nem lê company_settings/members", async () => {
    const calls: [string, Row][] = [
      ["list_company_members", { p_company_id: A }],
      ["list_addable_users", { p_company_id: A }],
      ["add_member", { p_company_id: A, p_user_id: ZERO, p_commercial_role: "admin", p_job_title: null }],
      ["update_member", { p_company_id: A, p_user_id: ZERO, p_commercial_role: "admin", p_job_title: null }],
      ["set_member_active", { p_company_id: A, p_user_id: ZERO, p_is_active: false }],
      ["is_active_member", { p_company_id: A, p_user_id: users.adminA.id }],
    ];
    for (const [fn, args] of calls) {
      const r = await anon.schema("crm").rpc(fn, args);
      assert.ok(r.error, `anon executou ${fn}`);
    }
    for (const t of ["company_settings", "members"]) {
      const r = await anon.schema("crm").from(t).select("*").limit(1);
      assert.ok(r.error || (r.data ?? []).length === 0, `anon leu ${t}`);
    }
  });

  test("quem não é membro e membro desativado (token ainda válido) não veem equipe nem regras da A", async () => {
    for (const u of [users.adminB, disabled]) {
      assert.equal((await list(u, A)).data.length, 0, `${u.email} listou membros da A`);
      assert.equal((await settingsOf(u, A)).length, 0, `${u.email} leu regras da A`);
      denied((await crm(u).rpc("list_addable_users", { p_company_id: A })).error);
      denied((await crm(u).rpc("add_member", { p_company_id: A, p_user_id: ZERO, p_commercial_role: "seller", p_job_title: null })).error);
    }
  });
});

describe("entradas sem validação (admin da A tenta passar dado ruim)", () => {
  test("dias para parada: 0, 366, negativo, decimal, texto e nulo são recusados", async () => {
    const a = users.adminA;
    for (const v of [0, 366, -3, 7.5, "abc", null, 999999999999]) {
      const r = await crm(a).from("company_settings").upsert({ company_id: A, stalled_days: v as never }, { onConflict: "company_id" }).select();
      assert.ok(r.error, `aceitou stalled_days=${JSON.stringify(v)}`);
    }
  });

  test("etapas de proposta: inexistente, etapa que não é aberta, nula, com nulo e lista enorme são recusadas", async () => {
    const a = users.adminA;
    const stages = (await crm(a).from("pipeline_stages").select("stage_key, stage_type").eq("company_id", A)).data as Row[];
    const nonOpen = stages.find((s) => s.stage_type !== "open" && s.stage_key)?.stage_key as string | undefined;
    const bad: unknown[] = [["nao_existe"], ["'; DROP TABLE crm.members; --"], [null], null, Array.from({ length: 25 }, (_, i) => `k${i}`)];
    if (nonOpen) bad.push([nonOpen]);
    for (const v of bad) {
      const r = await crm(a).from("company_settings").upsert({ company_id: A, stalled_days: 7, proposal_stage_keys: v as never }, { onConflict: "company_id" }).select();
      assert.ok(r.error, `aceitou proposal_stage_keys=${JSON.stringify(v)}`);
    }
  });

  test("cargo: 121 caracteres e cargo comercial inválido são recusados; usuário inexistente também", async () => {
    const a = users.adminA;
    const seller = (await list(a, A)).data.find((m) => m.user_id === users.sellerA.id)!;
    const keep = { role: seller.commercial_role as string, job: (seller.job_title as string | null) ?? null };
    const call = (role: string, job: string | null, uid = users.sellerA.id) =>
      crm(a).rpc("update_member", { p_company_id: A, p_user_id: uid, p_commercial_role: role, p_job_title: job });
    assert.ok((await call(keep.role, "x".repeat(121))).error, "cargo de 121 caracteres aceito");
    assert.ok((await call("superadmin", null)).error, "cargo comercial inválido aceito");
    assert.ok((await call("", null)).error, "cargo comercial vazio aceito");
    assert.ok((await call(keep.role, null, ZERO)).error, "membro inexistente aceito");
    const add = await crm(a).rpc("add_member", { p_company_id: A, p_user_id: ZERO, p_commercial_role: "seller", p_job_title: null });
    assert.ok(add.error, "add_member aceitou usuário inexistente");
  });

  test("texto com HTML/SQL no cargo é guardado como texto puro (e restaurado)", async () => {
    const a = users.adminA;
    const seller = (await list(a, A)).data.find((m) => m.user_id === users.sellerA.id)!;
    const original = (seller.job_title as string | null) ?? null;
    const evil = `<img src=x onerror=alert(1)> ' OR 1=1; --`;
    const set = await crm(a).rpc("update_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: seller.commercial_role, p_job_title: evil });
    try {
      assert.equal(set.error, null);
      const back = (await list(a, A)).data.find((m) => m.user_id === users.sellerA.id)!;
      assert.equal(back.job_title, evil, "o texto foi alterado/sanitizado de forma inesperada");
    } finally {
      await crm(a).rpc("update_member", { p_company_id: A, p_user_id: users.sellerA.id, p_commercial_role: seller.commercial_role, p_job_title: original });
    }
  });
});

describe("último administrador pela API", () => {
  test("admin não consegue se auto-desativar nem se rebaixar quando é o único efetivo (ou, havendo outro, a regra protege quem sobra)", async () => {
    const a = users.adminA;
    const members = (await list(a, A)).data;
    // Os outros administradores primeiro e o próprio adminA por último: ele precisa continuar ativo para restaurar.
    const effAdmins = members
      .filter((m) => m.commercial_role === "admin" && m.is_active && m.has_access)
      .sort((x, y) => Number(x.user_id === a.id) - Number(y.user_id === a.id));
    // Tenta remover todos os admins efetivos, um a um, até o gatilho barrar. Restaura o que mudou.
    const touched: Row[] = [];
    let blocked = false;
    try {
      for (const m of effAdmins) {
        const r = await crm(a).rpc("set_member_active", { p_company_id: A, p_user_id: m.user_id, p_is_active: false });
        if (r.error) {
          blocked = true;
          assert.equal(r.error.code, "PT409", `esperava PT409, veio ${r.error.code}`);
          assert.equal(r.error.hint, "last_admin");
          break;
        }
        touched.push(m);
      }
    } finally {
      for (const m of touched) {
        // Reativa pelo adminA, que continua ativo (o último a sair é sempre barrado).
        await crm(a).rpc("set_member_active", { p_company_id: A, p_user_id: m.user_id, p_is_active: true });
      }
    }
    assert.ok(blocked || effAdmins.length === 0, "nenhum bloqueio ocorreu ao tentar remover todos os administradores");
  });
});
