/**
 * Revisão de segurança da Fase 05.1 (membros independentes) pela API REAL do
 * Supabase de DESENVOLVIMENTO: chave publishable + token de cada um dos 4
 * cargos, como faria alguém com login válido chamando a API direto.
 *
 * - Nunca usa service_role. Recusa rodar fora do projeto de dev.
 * - Contas "e2e-f051-qa-*" são desativadas no fim; negócios e clientes "[E2E]"
 *   são arquivados.
 * - Senhas provisórias ficam só na memória, para conferir que não aparecem na
 *   auditoria. Nada de segredo é impresso.
 */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  account, adminA, callMembers, COMPANY_A as A, COMPANY_B as B, crm, excluir, firstAccess, listMembers,
  mk, provisionTemp, signIn, strongPassword, type Account, type Row, type Session,
} from "./fase051-contas.ts";

const env = process.env;
const RUN = Date.now().toString(36);
const ZERO = "00000000-0000-0000-0000-000000000000";

let admin: Session;
let manager: Account, supervisor: Account, sellerA: Account, sellerB: Account, otherAdmin: Account, otherManager: Account;
let temp: { email: string; temp: string; memberId: string; userId: string };
const temps: string[] = [];
const clients: string[] = [];
const opps: string[] = [];

/** CPF válido e aleatório (dados fictícios). */
function cpf() {
  const d = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  for (const n of [10, 11]) {
    const r = (d.reduce((s, x, i) => s + x * (n - i), 0) * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  return d.join("");
}

const rows = (r: { data: unknown }) => (r.data ?? []) as Row[];
/** Recusa (erro) ou nenhuma linha afetada (RLS). */
const nothing = (r: { data: unknown; error: unknown }, msg: string) => assert.ok(r.error || rows(r).length === 0, msg);
const refused = (r: { error: { code?: string } | null }, msg: string) => assert.ok(r.error, msg);
const memberOf = async (userId: string) => (await listMembers(admin)).data.find((m) => m.user_id === userId)!;

async function deal(s: Session, label: string, extra: Row = {}) {
  const r = await crm(s).rpc("create_opportunity", {
    p_company_id: A, p_client_id: null,
    p_client: { name: `[E2E] F051 ${label} ${RUN}`, client_type: "pf" },
    p_opportunity: { title: `[E2E] F051 ${label} ${RUN}`, ...extra },
  });
  assert.equal(r.error, null, r.error?.message);
  const o = r.data as Row;
  opps.push(o.id as string);
  clients.push(o.client_id as string);
  return o;
}

async function task(s: Session, opp: Row, title: string, extra: Row = {}) {
  const r = await crm(s).from("activities")
    .insert({ company_id: A, opportunity_id: opp.id, client_id: opp.client_id, activity_type: "call", title, due_at: new Date(Date.now() + 864e5).toISOString(), ...extra })
    .select("id, owner_id").single();
  assert.equal(r.error, null, r.error?.message);
  return r.data as { id: string; owner_id: string };
}

before(async () => {
  admin = await adminA();
  manager = await account(admin, "manager", "QA Gerente F051", "manager");
  supervisor = await account(admin, "supervisor", "QA Supervisora F051", "supervisor");
  sellerA = await account(admin, "seller-a", "QA Vendedor A F051", "seller");
  sellerB = await account(admin, "seller-b", "QA Vendedor B F051", "seller");
  otherAdmin = await account(admin, "admin2", "QA Admin Alvo F051", "admin");
  otherManager = await account(admin, "manager2", "QA Gerente Alvo F051", "manager");
  const email = "e2e-f051-qa-temp@example.com";
  temp = { email, ...(await provisionTemp(admin, email, "QA Provisória F051", "seller")) };
  temps.push(temp.temp);
});

after(async () => {
  const now = new Date().toISOString();
  for (const id of opps) await crm(admin).from("opportunities").update({ archived_at: now }).eq("id", id);
  for (const id of clients) await crm(admin).from("clients").update({ archived_at: now }).eq("id", id);
  await excluir(admin, [manager, supervisor, sellerA, sellerB, otherAdmin, otherManager].map((a) => a.id).concat(temp.userId));
});

describe("senha provisória: antes da troca não se lê nem se grava nada", () => {
  test("leituras voltam vazias, gravações e a função crm-members são recusadas", async () => {
    const s = await signIn(temp.email, temp.temp);
    const me = await crm(s).rpc("my_memberships");
    assert.equal(me.error, null);
    assert.equal(rows(me)[0]?.must_change_password, true);
    for (const t of ["clients", "opportunities", "activities", "notes", "audit_log", "members", "company_settings", "pipeline_stages", "lead_sources"]) {
      const r = await crm(s).from(t).select("*").limit(5);
      assert.equal(rows(r).length, 0, `conta com senha provisória leu ${t}`);
    }
    for (const fn of ["list_company_members", "company_directory"]) {
      assert.equal(rows(await crm(s).rpc(fn, { p_company_id: A })).length, 0, `conta com senha provisória leu ${fn}`);
    }
    nothing(await crm(s).from("clients").insert({ company_id: A, name: `[E2E] provisoria ${RUN}` }).select(), "inseriu cliente");
    refused(await crm(s).rpc("create_opportunity", { p_company_id: A, p_client_id: null, p_client: { name: "[E2E] x y" }, p_opportunity: { title: "[E2E] x y" } }), "criou negócio");
    nothing(await crm(s).from("members").update({ must_change_password: false }).eq("user_id", s.id).select("id"), "desligou a marca de troca por PATCH");
    const fn = await callMembers(s.c, { action: "create", companyId: A, email: `e2e-f051-nao-${RUN}@example.com`, fullName: "Nao Pode", role: "seller" });
    assert.equal(fn.status, 403);
  });

  test("não dá para concluir sem trocar, nem 'trocando' pela mesma senha; depois de trocar, libera", async () => {
    const s = await signIn(temp.email, temp.temp);
    const skip = await crm(s).rpc("complete_password_change");
    assert.equal(skip.error?.hint, "password_unchanged");
    const same = await s.c.auth.updateUser({ password: temp.temp });
    assert.ok(same.error, "o Auth aceitou a própria senha provisória como nova");
    assert.equal((await crm(s).rpc("complete_password_change")).error?.hint, "password_unchanged");
    assert.equal(rows(await crm(s).from("pipeline_stages").select("id")).length, 0);
    assert.equal((await s.c.auth.updateUser({ password: strongPassword() })).error, null);
    assert.equal((await crm(s).rpc("complete_password_change")).data, true);
    assert.ok(rows(await crm(s).from("pipeline_stages").select("id")).length > 0, "após a troca deveria ler o funil");
  });
});

describe("cargos: ninguém passa do próprio limite", () => {
  test("vendedor e supervisor não criam, não resetam, não editam nem desativam", async () => {
    for (const s of [sellerA, supervisor]) {
      const c = await callMembers(s.c, { action: "create", companyId: A, email: `e2e-f051-nao-${RUN}@example.com`, fullName: "Nao Pode", role: "seller" });
      assert.deepEqual([c.status, c.code], [403, "forbidden"], `${s.role} criou membro`);
      const r = await callMembers(s.c, { action: "reset_password", memberId: sellerB.memberId });
      assert.deepEqual([r.status, r.code], [403, "forbidden"], `${s.role} gerou senha`);
      refused(await crm(s).rpc("update_member", { p_company_id: A, p_user_id: sellerB.id, p_commercial_role: "seller", p_job_title: "x" }), `${s.role} editou`);
      refused(await crm(s).rpc("set_member_active", { p_company_id: A, p_user_id: sellerB.id, p_is_active: false }), `${s.role} desativou`);
    }
  });

  test("ninguém se promove (PATCH, função do banco ou crm-members)", async () => {
    for (const s of [sellerA, supervisor, manager]) {
      nothing(await crm(s).from("members").update({ commercial_role: "admin" }).eq("user_id", s.id).select("id"), `${s.role} virou admin por PATCH`);
      refused(await crm(s).rpc("update_member", { p_company_id: A, p_user_id: s.id, p_commercial_role: "admin", p_job_title: null }), `${s.role} virou admin por RPC`);
      assert.equal((await memberOf(s.id)).commercial_role, s.role);
    }
  });

  test("gerente não cria admin nem gerente (crm-members, add_member, INSERT)", async () => {
    for (const role of ["admin", "manager"]) {
      const c = await callMembers(manager.c, { action: "create", companyId: A, email: `e2e-f051-nao-${role}-${RUN}@example.com`, fullName: "Nao Pode", role });
      assert.deepEqual([c.status, c.code], [403, "forbidden"], `gerente criou ${role}`);
      refused(await crm(manager).rpc("add_member", { p_company_id: A, p_user_id: ZERO, p_commercial_role: role, p_job_title: null }), `add_member ${role}`);
      nothing(await crm(manager).from("members").insert({ company_id: A, user_id: env.CRM_TEST_COMPANY_B, commercial_role: role }).select("id"), `INSERT ${role}`);
    }
  });

  test("gerente não edita, rebaixa, desativa, apaga nem gera senha de admin ou gerente", async () => {
    for (const target of [otherAdmin, otherManager]) {
      const before_ = await memberOf(target.id);
      for (const role of [target.role, "seller"]) {
        refused(await crm(manager).rpc("update_member", { p_company_id: A, p_user_id: target.id, p_commercial_role: role, p_job_title: "hack", p_full_name: "Hack" }), `gerente editou ${target.role}`);
      }
      refused(await crm(manager).rpc("set_member_active", { p_company_id: A, p_user_id: target.id, p_is_active: false }), `gerente desativou ${target.role}`);
      for (const patch of [{ commercial_role: "seller" }, { is_active: false }, { full_name: "Hack" }, { job_title: "hack" }]) {
        nothing(await crm(manager).from("members").update(patch).eq("user_id", target.id).select("id"), `PATCH ${Object.keys(patch)[0]} em ${target.role}`);
      }
      nothing(await crm(manager).from("members").delete().eq("user_id", target.id).select("id"), `DELETE de ${target.role}`);
      const r = await callMembers(manager.c, { action: "reset_password", memberId: target.memberId });
      assert.deepEqual([r.status, r.code], [403, "forbidden"], `gerente gerou senha de ${target.role}`);
      assert.deepEqual(await memberOf(target.id), before_, `${target.role} mudou`);
    }
  });

  test("gerente não promove vendedor a gerente/admin", async () => {
    for (const role of ["admin", "manager"]) {
      refused(await crm(manager).rpc("update_member", { p_company_id: A, p_user_id: sellerB.id, p_commercial_role: role, p_job_title: null }), `RPC ${role}`);
      nothing(await crm(manager).from("members").update({ commercial_role: role }).eq("user_id", sellerB.id).select("id"), `PATCH ${role}`);
    }
    assert.equal((await memberOf(sellerB.id)).commercial_role, "seller");
  });

  test("gerente administra vendedor e supervisor: edita, desativa (perde o acesso na hora), reativa e gera senha", async () => {
    const t = await signIn(temp.email, temp.temp).catch(() => null);
    assert.equal(t, null, "a senha provisória antiga continuou valendo depois da troca");
    const up = await crm(manager).rpc("update_member", { p_company_id: A, p_user_id: sellerB.id, p_commercial_role: "seller", p_job_title: "[E2E] cargo" });
    assert.equal(up.error, null, up.error?.message);
    assert.equal((await crm(manager).rpc("set_member_active", { p_company_id: A, p_user_id: sellerB.id, p_is_active: false })).error, null);
    // token emitido antes da desativação
    for (const table of ["clients", "opportunities", "activities", "pipeline_stages", "members"]) {
      assert.equal(rows(await crm(sellerB).from(table).select("*").limit(1)).length, 0, `inativo leu ${table} com o token antigo`);
    }
    refused(await crm(sellerB).rpc("create_opportunity", { p_company_id: A, p_client_id: null, p_client: { name: "[E2E] x y" }, p_opportunity: { title: "[E2E] x y" } }), "inativo criou negócio");
    const off = await callMembers(manager.c, { action: "reset_password", memberId: sellerB.memberId });
    assert.deepEqual([off.status, off.code], [409, "member_inactive"]);
    assert.equal((await crm(manager).rpc("set_member_active", { p_company_id: A, p_user_id: sellerB.id, p_is_active: true })).error, null);
    assert.ok(rows(await crm(sellerB).from("pipeline_stages").select("id").limit(1)).length, "reativado deveria voltar a ler");
    const reset = await callMembers(manager.c, { action: "reset_password", memberId: temp.memberId });
    assert.equal(reset.status, 200, `gerente não conseguiu gerar senha de vendedor: ${reset.code}`);
    temps.push(reset.data!.temporaryPassword as string);
    temp.temp = reset.data!.temporaryPassword as string;
  });

  test("configurações do funil: supervisor não grava; gerente grava", async () => {
    const original = rows(await crm(admin).from("company_settings").select("stalled_days,proposal_stage_keys").eq("company_id", A))[0];
    try {
      nothing(await crm(supervisor).from("company_settings").upsert({ company_id: A, stalled_days: 2 }, { onConflict: "company_id" }).select(), "supervisor gravou");
      nothing(await crm(sellerA).from("company_settings").upsert({ company_id: A, stalled_days: 2 }, { onConflict: "company_id" }).select(), "vendedor gravou");
      const ok = await crm(manager).from("company_settings").upsert({ company_id: A, stalled_days: 11 }, { onConflict: "company_id" }).select();
      assert.equal(ok.error, null, ok.error?.message);
    } finally {
      if (original) await crm(admin).from("company_settings").upsert({ company_id: A, ...original }, { onConflict: "company_id" });
      else await crm(admin).from("company_settings").delete().eq("company_id", A);
    }
  });
});

describe("gerar senha provisória: só para conta criada pelo CRM (D33) e nunca de fora", () => {
  test("conta com vínculo no Lion Systems → reset_not_allowed e a senha dela continua a mesma", async () => {
    const lion = await signIn(env.E2E_EMAIL!, env.E2E_PASSWORD!);
    const m = await memberOf(lion.id);
    assert.equal(m.can_reset_password, false);
    const r = await callMembers(admin.c, { action: "reset_password", memberId: m.member_id as string });
    assert.deepEqual([r.status, r.code], [409, "reset_not_allowed"]);
    await signIn(env.E2E_EMAIL!, env.E2E_PASSWORD!);
  });

  test("contas que já existiam antes (sem origem no CRM), a própria conta, membro inexistente, anônimo e outra empresa", async () => {
    for (const [email, password] of [[env.CRM_TEST_NO_MEMBER_EMAIL!, env.CRM_TEST_NO_MEMBER_PASSWORD!], [env.CRM_TEST_INACTIVE_EMAIL!, env.CRM_TEST_INACTIVE_PASSWORD!]]) {
      const u = await signIn(email, password);
      const m = await memberOf(u.id);
      if (!m) continue;
      const r = await callMembers(admin.c, { action: "reset_password", memberId: m.member_id as string });
      assert.equal(r.code, "reset_not_allowed");
    }
    const self = await callMembers(admin.c, { action: "reset_password", memberId: (await memberOf(admin.id)).member_id as string });
    assert.deepEqual([self.status, self.code], [409, "reset_not_allowed"]);
    assert.equal((await callMembers(admin.c, { action: "reset_password", memberId: ZERO })).status, 404);
    assert.equal((await callMembers(mk(), { action: "reset_password", memberId: sellerA.memberId })).status, 401);
    const b = await signIn(env.CRM_TEST_ADMIN_B_EMAIL!, env.CRM_TEST_ADMIN_B_PASSWORD!);
    const r = await callMembers(b.c, { action: "reset_password", memberId: sellerA.memberId });
    assert.deepEqual([r.status, r.code], [404, "member_not_found"], "admin da empresa B gerou senha na A");
    const c = await callMembers(b.c, { action: "create", companyId: A, email: `e2e-f051-nao-b-${RUN}@example.com`, fullName: "Nao Pode", role: "seller" });
    assert.equal(c.status, 403);
  });

  test("e-mail que já tem conta só é vinculado: sem senha nova e sem poder de reset", async () => {
    const made = await callMembers(admin.c, { action: "create", companyId: A, email: env.CRM_TEST_ADMIN_B_EMAIL!.toUpperCase(), fullName: "[E2E] vinculado", role: "seller" });
    try {
      assert.equal(made.data?.status, "linked", `esperava vincular: ${made.status} ${made.code}`);
      assert.equal(made.data!.temporaryPassword, undefined);
      const r = await callMembers(admin.c, { action: "reset_password", memberId: made.data!.memberId as string });
      assert.equal(r.code, "reset_not_allowed");
      await signIn(env.CRM_TEST_ADMIN_B_EMAIL!, env.CRM_TEST_ADMIN_B_PASSWORD!);
      const again = await callMembers(admin.c, { action: "create", companyId: A, email: env.CRM_TEST_ADMIN_B_EMAIL!, fullName: "[E2E] vinculado", role: "admin" });
      assert.deepEqual([again.status, again.code], [409, "already_member"]);
    } finally {
      if (made.data?.memberId) {
        const out = await crm(admin).rpc("delete_member", { p_member_id: made.data.memberId as string, p_transfer_to_user_id: admin.id });
        assert.equal(out.error, null, out.error?.message);
      }
    }
  });

  test("entradas inválidas na função são recusadas sem detalhe interno", async () => {
    const base = { action: "create", companyId: A, email: `e2e-f051-nao-${RUN}@example.com`, fullName: "Nao Pode", role: "seller" };
    for (const bad of [{ role: "superadmin" }, { role: "" }, { email: "sem-arroba" }, { fullName: "x" }, { fullName: "x".repeat(121) }, { jobTitle: "x".repeat(121) }, { companyId: "1 or 1=1" }, { action: "delete" }]) {
      const r = await callMembers(admin.c, { ...base, ...bad });
      assert.deepEqual([r.status, r.code], [400, "invalid_request"], JSON.stringify(Object.keys(bad)));
    }
    const other = await callMembers(admin.c, { ...base, companyId: B });
    assert.equal(other.status, 403, "admin da A criou na B");
  });
});

describe("vendedor A x vendedor B", () => {
  let opp: Row, activity: { id: string }, noteId: string;
  const doc = cpf();

  before(async () => {
    opp = await deal(sellerB, "do B");
    const set = await crm(sellerB).from("clients").update({ document: doc, phone: "11987654321" }).eq("id", opp.client_id).select();
    assert.equal(set.error, null, set.error?.message);
    activity = await task(sellerB, opp, "[E2E] tarefa do B");
    const n = await crm(sellerB).from("notes").insert({ company_id: A, opportunity_id: opp.id, client_id: opp.client_id, body: "[E2E] segredo do B" }).select("id").single();
    assert.equal(n.error, null, n.error?.message);
    noteId = n.data!.id;
  });

  test("A não lê nada do B", async () => {
    for (const [table, id] of [["clients", opp.client_id], ["opportunities", opp.id], ["activities", activity.id], ["notes", noteId]] as const) {
      assert.equal(rows(await crm(sellerA).from(table).select("*").eq("id", id as string)).length, 0, `A leu ${table} do B`);
    }
    const log = await crm(sellerA).from("audit_log").select("*").in("entity_id", [opp.client_id, opp.id, activity.id, noteId] as string[]);
    assert.equal(rows(log).length, 0, "A leu o histórico do B");
  });

  test("A não edita, não apaga, não anota, não move nem toma o negócio do B", async () => {
    const a = crm(sellerA);
    nothing(await a.from("clients").update({ name: "hack" }).eq("id", opp.client_id).select(), "editou cliente");
    nothing(await a.from("clients").delete().eq("id", opp.client_id).select(), "apagou cliente");
    refused(await a.rpc("delete_client", { p_client_id: opp.client_id }), "delete_client");
    nothing(await a.from("opportunities").update({ title: "hack" }).eq("id", opp.id).select(), "editou negócio");
    nothing(await a.from("opportunities").update({ owner_id: sellerA.id }).eq("id", opp.id).select(), "tomou o negócio");
    nothing(await a.from("opportunities").delete().eq("id", opp.id).select(), "apagou negócio");
    nothing(await a.from("activities").update({ title: "hack", owner_id: sellerA.id }).eq("id", activity.id).select(), "editou tarefa");
    nothing(await a.from("activities").delete().eq("id", activity.id).select(), "apagou tarefa");
    nothing(await a.from("notes").update({ body: "hack" }).eq("id", noteId).select(), "editou observação");
    nothing(await a.from("notes").delete().eq("id", noteId).select(), "apagou observação");
    const base = { company_id: A, opportunity_id: opp.id, client_id: opp.client_id };
    nothing(await a.from("activities").insert({ ...base, activity_type: "call", title: "[E2E] intrusa", due_at: new Date().toISOString() }).select(), "criou tarefa no negócio do B");
    nothing(await a.from("notes").insert({ ...base, body: "[E2E] intrusa" }).select(), "anotou no negócio do B");
    nothing(await a.from("opportunities").insert({ company_id: A, client_id: opp.client_id, stage_id: opp.stage_id, title: "[E2E] intrusa" }).select(), "abriu negócio no cliente do B");
    const via = await a.rpc("create_opportunity", { p_company_id: A, p_client_id: opp.client_id, p_client: null, p_opportunity: { title: "[E2E] intrusa" } });
    assert.ok(via.error, "create_opportunity no cliente do B");
    const stages = rows(await a.from("pipeline_stages").select("id,position,pipelines!inner(is_sales)")
      .eq("company_id", A).eq("pipelines.is_sales", true).order("position"));
    refused(await a.rpc("move_opportunity", { p_opportunity_id: opp.id, p_to_stage_id: stages[1].id, p_expected_stage_id: opp.stage_id }), "moveu negócio do B");
  });

  test("A não cria negócio/tarefa em nome do B nem passa o próprio para o B", async () => {
    const mine = await deal(sellerA, "do A");
    assert.equal(mine.owner_id, sellerA.id);
    const t = await task(sellerA, mine, "[E2E] tarefa do A");
    assert.equal(t.owner_id, sellerA.id);
    const give = await crm(sellerA).from("opportunities").update({ owner_id: sellerB.id }).eq("id", mine.id).select();
    assert.equal(give.error?.hint, "transfer_not_allowed");
    const none = await crm(sellerA).from("opportunities").update({ owner_id: null }).eq("id", mine.id).select();
    assert.ok(none.error, "vendedor deixou o negócio sem responsável");
    refused(await crm(sellerA).from("activities").update({ owner_id: sellerB.id }).eq("id", t.id).select(), "passou tarefa");
    refused(await crm(sellerA).rpc("create_opportunity", { p_company_id: A, p_client_id: null, p_client: { name: "[E2E] em nome" }, p_opportunity: { title: "[E2E] em nome", owner_id: sellerB.id } }), "criou em nome do B");
  });

  test("CPF/CNPJ repetido: mensagem genérica, sem nome, telefone ou id do outro cadastro", async () => {
    const tries = [
      await crm(sellerA).from("clients").insert({ company_id: A, name: `[E2E] dup ${RUN}`, document: doc }).select(),
      await crm(sellerA).from("clients").update({ document: doc }).eq("created_by", sellerA.id).select(),
    ];
    for (const r of tries) {
      assert.equal(r.error?.code, "23505");
      const raw = JSON.stringify(r.error);
      assert.ok(!raw.includes("do B") && !raw.includes("987654321") && !raw.includes(opp.client_id as string), "erro vazou dados do outro cliente");
    }
    const d = await crm(sellerA).rpc("find_client_duplicates", { p_company_id: A, p_document: doc, p_phone: "11987654321", p_name: `[E2E] F051 do B ${RUN}` });
    assert.equal(rows(d).length, 0, "find_client_duplicates entregou o cliente do B ao vendedor A");
  });

  test("supervisor e gerente veem os dois; observação de outra pessoa não é editável", async () => {
    for (const s of [supervisor, manager]) {
      assert.equal(rows(await crm(s).from("opportunities").select("id").eq("id", opp.id)).length, 1, `${s.role} não vê o negócio`);
      assert.equal(rows(await crm(s).from("clients").select("id").eq("id", opp.client_id)).length, 1, `${s.role} não vê o cliente`);
      nothing(await crm(s).from("notes").update({ body: "hack" }).eq("id", noteId).select(), `${s.role} editou observação alheia`);
    }
  });
});

describe("transferência de negócio", () => {
  test("supervisor passa o negócio: tarefas abertas vão junto, concluídas ficam", async () => {
    const opp = await deal(sellerA, "transferir");
    const open = await task(sellerA, opp, "[E2E] aberta");
    const done = await task(sellerA, opp, "[E2E] concluida", { completed_at: new Date().toISOString() });
    const r = await crm(supervisor).from("opportunities").update({ owner_id: sellerB.id }).eq("id", opp.id).select();
    assert.equal(r.error, null, r.error?.message);
    const acts = rows(await crm(admin).from("activities").select("id,owner_id").in("id", [open.id, done.id]));
    assert.equal(acts.find((x) => x.id === open.id)!.owner_id, sellerB.id, "tarefa aberta não foi junto");
    assert.equal(acts.find((x) => x.id === done.id)!.owner_id, sellerA.id, "tarefa concluída mudou de dono");
    assert.equal(rows(await crm(sellerA).from("opportunities").select("id").eq("id", opp.id)).length, 0);
    assert.equal(rows(await crm(sellerB).from("opportunities").select("id").eq("id", opp.id)).length, 1);
    assert.equal(rows(await crm(sellerB).from("activities").select("id").eq("id", open.id)).length, 1);
  });

  test("sem responsável: o vendedor deixa de ver o negócio e o supervisor continua vendo", async () => {
    const opp = await deal(sellerA, "sem dono");
    const r = await crm(supervisor).from("opportunities").update({ owner_id: null }).eq("id", opp.id).select();
    assert.equal(r.error, null, r.error?.message);
    assert.equal(rows(await crm(sellerA).from("opportunities").select("id").eq("id", opp.id)).length, 0);
    assert.equal(rows(await crm(supervisor).from("opportunities").select("id").eq("id", opp.id)).length, 1);
  });

  test("passar em duas etapas (sem responsável e depois outra pessoa) leva as tarefas abertas", async () => {
    const opp = await deal(sellerA, "duas etapas");
    const open = await task(sellerA, opp, "[E2E] aberta");
    assert.equal((await crm(supervisor).from("opportunities").update({ owner_id: null }).eq("id", opp.id)).error, null);
    assert.equal((await crm(supervisor).from("opportunities").update({ owner_id: sellerB.id }).eq("id", opp.id)).error, null);
    assert.equal(rows(await crm(sellerB).from("activities").select("id").eq("id", open.id)).length, 1, "novo responsável não vê a tarefa aberta");
    assert.equal(rows(await crm(sellerA).from("activities").select("id").eq("id", open.id)).length, 0, "antigo responsável continua com a tarefa");
  });
});

describe("sessões antigas depois de gerar nova senha", () => {
  test("token antigo não lê nada depois do reset", async () => {
    const reset = await callMembers(admin.c, { action: "reset_password", memberId: sellerA.memberId });
    assert.equal(reset.status, 200);
    temps.push(reset.data!.temporaryPassword as string);
    for (const table of ["clients", "opportunities", "activities", "pipeline_stages"]) {
      assert.equal(rows(await crm(sellerA).from(table).select("*").limit(1)).length, 0, `token antigo leu ${table}`);
    }
    await assert.rejects(signIn(sellerA.email, sellerA.password), "a senha antiga continuou valendo");
  });

  test("sessão aberta antes do reset não consegue trocar a senha e voltar a entrar", async (t) => {
    const reset = await callMembers(admin.c, { action: "reset_password", memberId: sellerB.memberId });
    assert.equal(reset.status, 200);
    temps.push(reset.data!.temporaryPassword as string);
    const refreshed = await sellerB.c.auth.refreshSession();
    const change = await sellerB.c.auth.updateUser({ password: strongPassword() });
    const done = change.error ? null : await crm(sellerB).rpc("complete_password_change");
    t.diagnostic(`refresh antigo: ${refreshed.error ? "recusado" : "aceito"}; troca de senha pela sessão antiga: ${change.error ? "recusada" : "aceita"}; liberou o acesso: ${done?.data === true ? "sim" : "não"}`);
    assert.notEqual(done?.data, true, "a sessão antiga definiu outra senha e recuperou o acesso");
  });
});

describe("auditoria, anônimo e Lion Systems", () => {
  test("nenhuma senha provisória aparece no histórico", async () => {
    const all: Row[] = [];
    for (let from = 0; ; from += 1000) {
      const page = await crm(admin).from("audit_log").select("*").order("occurred_at", { ascending: false }).range(from, from + 999);
      assert.equal(page.error, null, page.error?.message);
      all.push(...rows(page));
      if (rows(page).length < 1000 || all.length >= 5000) break;
    }
    const raw = JSON.stringify(all);
    assert.ok(all.some((r) => r.action === "password_reset"), "o reset não ficou registrado");
    assert.ok(temps.length >= 4);
    for (const s of temps) assert.ok(!raw.includes(s), "senha provisória no audit_log");
    assert.ok(!/encrypted_password|password_fingerprint|temporaryPassword/i.test(raw), "campo sensível no audit_log");
  });

  test("anônimo não executa as funções novas", async () => {
    const c = mk().schema("crm");
    for (const [fn, args] of [
      ["my_memberships", {}], ["complete_password_change", {}], ["list_company_members", { p_company_id: A }],
      ["update_member", { p_company_id: A, p_user_id: ZERO, p_commercial_role: "admin" }],
      ["prepare_member_account", { p_actor_id: admin.id, p_company_id: A, p_email: "x@example.com", p_role: "seller" }],
      ["register_password_reset", { p_actor_id: admin.id, p_member_id: ZERO }],
    ] as const) {
      assert.ok((await c.rpc(fn, args)).error, `anon executou ${fn}`);
    }
    assert.ok((await c.from("member_accounts").select("*")).error);
    assert.equal((await callMembers(mk(), { action: "create" })).status, 401);
  });

  test("conta criada pelo CRM não enxerga nada do Lion Systems (dev)", async () => {
    const s = manager;
    assert.equal(rows(await s.c.from("companies").select("*")).length, 0, "leu empresas");
    assert.equal(rows(await s.c.from("user_companies").select("*")).length, 0, "leu vínculos");
    assert.equal(rows(await s.c.rpc("get_user_companies")).length, 0, "get_user_companies");
    assert.equal(rows(await s.c.from("profiles").select("*").neq("id", s.id)).length, 0, "leu perfis de outras pessoas");
    nothing(await s.c.from("user_companies").insert({ user_id: s.id, company_id: A, role: "admin" }).select(), "criou o próprio vínculo");
  });

  test("conta bloqueada no cadastro não consegue se desbloquear", { todo: "ACHADO: o próprio usuário grava profiles.is_blocked (política do Lion Systems)" }, async (t) => {
    const s = await firstAccess(temp.email, temp.temp);
    temp.temp = "";
    const block = await s.c.from("profiles").update({ is_blocked: true }).eq("id", s.id).select();
    if (block.error || rows(block).length === 0) return t.diagnostic("não foi possível gravar is_blocked neste dev");
    try {
      assert.equal(rows(await crm(s).from("pipeline_stages").select("id")).length, 0, "bloqueado ainda lê");
    } finally {
      const un = await s.c.from("profiles").update({ is_blocked: false }).eq("id", s.id).select();
      assert.ok(un.error || rows(un).length === 0, "a própria pessoa bloqueada tirou o bloqueio");
    }
  });
});

describe("reteste: correções do QA (migration 013)", () => {
  const roles = () => [["admin", admin], ["gerente", manager], ["supervisor", supervisor], ["vendedor", sellerA]] as const;
  const since = new Date().toISOString();

  before(async () => {
    // Testes anteriores geram senha nova para os vendedores: volta a ter sessões liberadas.
    sellerA = await account(admin, "seller-a", "QA Vendedor A F051", "seller");
    sellerB = await account(admin, "seller-b", "QA Vendedor B F051", "seller");
  });

  test("B4: nenhum cargo grava membro direto em crm.members", async () => {
    for (const [who, s] of roles()) {
      const r = await crm(s).from("members").insert({ company_id: A, user_id: env.CRM_TEST_COMPANY_B ?? ZERO, commercial_role: "seller" }).select("id");
      assert.equal(r.error?.code, "42501", `${who}: ${r.error?.code ?? "gravou"}`);
    }
  });

  test("B5: a marca de senha provisória não é lida, filtrada nem ordenada pela API", async () => {
    for (const [who, s] of roles()) {
      const m = () => crm(s).from("members");
      const tries = {
        coluna: await m().select("must_change_password"),
        tudo: await m().select("*"),
        filtro: await m().select("id").eq("must_change_password", true),
        ordem: await m().select("id").order("must_change_password"),
        retorno: await m().update({ job_title: "[E2E] x" }).eq("user_id", ZERO).select("must_change_password"),
      };
      for (const [name, r] of Object.entries(tries)) assert.equal(r.error?.code, "42501", `${who} ${name}: ${r.error?.code ?? "aceito"}`);
      assert.equal((await m().select("id, user_id, commercial_role, is_active").limit(1)).error, null, `${who} perdeu a leitura normal`);
    }
  });

  test("B5: o histórico novo não guarda a marca", async (t) => {
    const reset = await callMembers(admin.c, { action: "reset_password", memberId: sellerA.memberId });
    assert.equal(reset.status, 200);
    temps.push(reset.data!.temporaryPassword as string);
    sellerA = await account(admin, "seller-a", "QA Vendedor A F051", "seller");
    for (const [who, s] of roles().slice(0, 3)) {
      const fresh = await crm(s).from("audit_log").select("changes").eq("entity_type", "member").gte("occurred_at", since);
      assert.equal(fresh.error, null, fresh.error?.message);
      assert.ok(!JSON.stringify(rows(fresh)).includes("must_change_password"), `${who} viu a marca no histórico novo`);
    }
    const old = await crm(admin).from("audit_log").select("id", { count: "exact", head: true }).eq("entity_type", "member").not("changes->must_change_password", "is", null);
    t.diagnostic(`registros antigos (anteriores à correção) com a marca no histórico do dev: ${old.count ?? "?"}`);
  });

  test("funções que agora rodam como dono: outra empresa, anônimo e membro de outra empresa são recusados", async () => {
    const b = await signIn(env.CRM_TEST_ADMIN_B_EMAIL!, env.CRM_TEST_ADMIN_B_PASSWORD!);
    const before_ = await memberOf(sellerB.id);
    for (const s of [b, { c: mk() } as Session]) {
      refused(await crm(s).rpc("update_member", { p_company_id: A, p_user_id: sellerB.id, p_commercial_role: "admin", p_job_title: "hack", p_full_name: "Hack" }), "editou de fora");
      refused(await crm(s).rpc("set_member_active", { p_company_id: A, p_user_id: sellerB.id, p_is_active: false }), "desativou de fora");
    }
    // empresa própria + pessoa da outra: não acha o membro
    for (const [fn, args] of [
      ["update_member", { p_commercial_role: "seller", p_job_title: "hack" }],
      ["set_member_active", { p_is_active: false }],
    ] as const) {
      const r = await crm(b).rpc(fn, { p_company_id: B, p_user_id: sellerB.id, ...args });
      assert.equal(r.error?.code, "P0002", `${fn}: ${r.error?.code ?? "aceito"}`);
    }
    assert.deepEqual(await memberOf(sellerB.id), before_);
  });

  test("B3: conta marcada como super administrador não recebe senha nova", async (t) => {
    const s = await account(admin, "seller-b", "QA Vendedor B F051", "seller");
    sellerB = s;
    const mark = await s.c.from("profiles").update({ is_super_admin: true }).eq("id", s.id).select("id");
    if (mark.error || rows(mark).length === 0) return t.diagnostic("este dev não deixa marcar o perfil; coberto só no banco local");
    try {
      assert.equal((await memberOf(s.id)).can_reset_password, false);
      const r = await callMembers(admin.c, { action: "reset_password", memberId: s.memberId });
      assert.deepEqual([r.status, r.code], [409, "reset_not_allowed"]);
      await signIn(s.email, s.password);
    } finally {
      const un = await s.c.from("profiles").update({ is_super_admin: false }).eq("id", s.id).select("id");
      assert.ok(!un.error && rows(un).length === 1, "não consegui desfazer a marca na conta de teste");
    }
    assert.equal((await memberOf(s.id)).can_reset_password, true);
  });

  test("M1 aceito: tarefa do supervisor em negócio sem responsável fica com ele até haver responsável", async (t) => {
    const opp = await deal(sellerA, "aceito");
    const mine = await task(sellerA, opp, "[E2E] do vendedor");
    const done = await task(sellerA, opp, "[E2E] feita", { completed_at: new Date().toISOString() });
    const owner = async (id: string) => (rows(await crm(admin).from("activities").select("owner_id").eq("id", id))[0]?.owner_id ?? null) as string | null;
    const sees = async (s: Session, id: string) => rows(await crm(s).from("activities").select("id").eq("id", id)).length;
    const give = async (to: string | null) => assert.equal((await crm(supervisor).from("opportunities").update({ owner_id: to }).eq("id", opp.id)).error, null);

    await give(null);
    assert.equal(await owner(mine.id), null, "tarefa aberta ficou com o antigo responsável");
    assert.equal(await sees(sellerA, mine.id), 0);
    assert.equal(await sees(supervisor, mine.id), 1);

    // A tela manda o próprio supervisor como responsável; direto na API, sem owner_id, fica vazio.
    const sup = await task(supervisor, opp, "[E2E] do supervisor", { owner_id: supervisor.id });
    assert.equal(sup.owner_id, supervisor.id);
    const loose = await task(supervisor, opp, "[E2E] sem dono pela API");
    assert.equal(loose.owner_id, null);
    for (const id of [sup.id, loose.id]) {
      assert.equal(await sees(sellerA, id), 0);
      assert.equal(await sees(sellerB, id), 0);
    }

    await give(sellerB.id);
    for (const id of [mine.id, sup.id, loose.id]) assert.equal(await owner(id), sellerB.id);
    assert.equal(await sees(sellerB, sup.id), 1);
    assert.equal(await sees(sellerA, sup.id), 0);
    assert.equal(await owner(done.id), sellerA.id, "concluída mudou de dono");

    // o antigo responsável não recupera nada do negócio pela tarefa concluída
    assert.equal(rows(await crm(sellerA).from("opportunities").select("id").eq("id", opp.id)).length, 0);
    // (o cadastro do cliente continua visível a quem o cadastrou: é a regra da Fase 05.1)
    const reopen = await crm(sellerA).from("activities").update({ completed_at: null }).eq("id", done.id).select("id");
    t.diagnostic(`antigo responsável reabre a própria tarefa concluída depois da passagem: ${reopen.error ? `recusado (${reopen.error.code})` : rows(reopen).length ? "aceito" : "sem efeito"}`);
  });
});
