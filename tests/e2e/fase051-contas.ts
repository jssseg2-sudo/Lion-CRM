/**
 * Contas de QA da Fase 05.1 no Supabase de DESENVOLVIMENTO.
 *
 * Cria (ou reaproveita) contas "e2e-f051-qa-*" pela própria função crm-members,
 * como o administrador faria, e faz o primeiro acesso (troca da senha
 * provisória). As senhas só existem na memória do processo: nada é gravado nem
 * impresso. Ao final, quem usou deve chamar excluir(), para as contas não se
 * acumularem no banco de dev.
 *
 * Nunca usa service_role e recusa rodar fora do projeto de dev.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const env = process.env;
export const URL_ = env.VITE_SUPABASE_URL ?? "";
export const KEY = env.VITE_SUPABASE_ANON_KEY ?? "";
const DEV_REF = env.CRM_DEV_PROJECT_REF ?? "";
if (!URL_ || !KEY || !DEV_REF) throw new Error("Defina VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY e CRM_DEV_PROJECT_REF em .env.e2e.local");
if (URL_.includes("egwhcudzvuiymgeqxaph") || !URL_.includes(DEV_REF)) throw new Error("Recusado: a URL não é a do projeto de desenvolvimento.");
if (KEY.startsWith("sb_secret_") || KEY.includes("c2VydmljZV9yb2xl")) throw new Error("Recusado: chave administrativa detectada.");

export const COMPANY_A = env.CRM_TEST_COMPANY_A!;
export const COMPANY_B = env.CRM_TEST_COMPANY_B!;

export type Role = "admin" | "manager" | "supervisor" | "seller";
export type Row = Record<string, unknown>;
export type Session = { email: string; password: string; id: string; c: SupabaseClient; token: string };
export type Account = Session & { memberId: string; role: Role; name: string };

export const mk = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
export const crm = (s: { c: SupabaseClient }) => s.c.schema("crm");
export const strongPassword = () => `Qa!7${randomBytes(12).toString("base64url")}`;

export async function signIn(email: string, password: string): Promise<Session> {
  const c = mk();
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`login falhou (${error.code ?? error.status})`);
  return { email, password, id: data.user!.id, c, token: data.session!.access_token };
}

/** Chama crm-members e devolve status HTTP, código de erro e corpo. */
export async function callMembers(client: SupabaseClient, body: Record<string, unknown>) {
  const { data, error } = await client.functions.invoke("crm-members", { body });
  if (!error) return { status: 200, code: undefined as string | undefined, data: data as Row };
  const res = (error as { context?: Response }).context;
  const payload = res ? ((await res.json().catch(() => ({}))) as { error?: { code?: string } }) : {};
  return { status: res?.status ?? 0, code: payload.error?.code, data: null as Row | null };
}

export async function listMembers(s: { c: SupabaseClient }, company = COMPANY_A) {
  const { data, error } = await crm(s).rpc("list_company_members", { p_company_id: company });
  return { data: (data ?? []) as Row[], error };
}

export const adminA = () => signIn(env.E2E_ADMIN_EMAIL!, env.E2E_ADMIN_PASSWORD!);

/**
 * Garante a conta no cargo pedido, ativa e com uma senha provisória nova.
 * Devolve a senha provisória (memória) sem fazer o primeiro acesso.
 */
export async function provisionTemp(admin: Session, email: string, name: string, role: Role) {
  const made = await callMembers(admin.c, { action: "create", companyId: COMPANY_A, email, fullName: name, role });
  if (made.status === 200) {
    assert.equal(made.data!.status, "created", "a conta de QA já existia fora da empresa");
    return { memberId: made.data!.memberId as string, userId: made.data!.userId as string, temp: made.data!.temporaryPassword as string };
  }
  assert.equal(made.code, "already_member", `criar conta de QA falhou: ${made.status} ${made.code}`);
  const row = (await listMembers(admin)).data.find((m) => m.email === email);
  assert.ok(row, "membro de QA não encontrado");
  const on = await crm(admin).rpc("set_member_active", { p_company_id: COMPANY_A, p_user_id: row.user_id, p_is_active: true });
  assert.equal(on.error, null, on.error?.message);
  const up = await crm(admin).rpc("update_member", { p_company_id: COMPANY_A, p_user_id: row.user_id, p_commercial_role: role, p_job_title: null, p_full_name: name });
  assert.equal(up.error, null, up.error?.message);
  const reset = await callMembers(admin.c, { action: "reset_password", memberId: row.member_id });
  assert.equal(reset.status, 200, `reset da conta de QA falhou: ${reset.status} ${reset.code}`);
  return { memberId: row.member_id as string, userId: row.user_id as string, temp: reset.data!.temporaryPassword as string };
}

/** Faz o primeiro acesso: entra com a provisória, troca e conclui. */
export async function firstAccess(email: string, temp: string): Promise<Session> {
  const s = await signIn(email, temp);
  const password = strongPassword();
  const changed = await s.c.auth.updateUser({ password });
  assert.equal(changed.error, null, changed.error?.message);
  const done = await crm(s).rpc("complete_password_change");
  assert.equal(done.error, null, done.error?.message);
  assert.equal(done.data, true);
  return { ...s, password };
}

export async function account(admin: Session, key: string, name: string, role: Role): Promise<Account> {
  const email = `e2e-f051-qa-${key}@example.com`;
  const p = await provisionTemp(admin, email, name, role);
  const s = await firstAccess(email, p.temp);
  return { ...s, memberId: p.memberId, role, name };
}

export async function deactivate(admin: Session, userIds: string[]) {
  for (const id of userIds) {
    const r = await crm(admin).rpc("set_member_active", { p_company_id: COMPANY_A, p_user_id: id, p_is_active: false });
    assert.equal(r.error, null, r.error?.message);
  }
}

/**
 * Exclui de vez as contas de QA criadas pelo teste (o que era delas passa para
 * o admin). Use no fim; para testar a desativação em si, use deactivate().
 */
export async function excluir(admin: Session, userIds: string[]) {
  const members = (await listMembers(admin)).data;
  for (const id of userIds) {
    const m = members.find((x) => x.user_id === id);
    if (!m) continue; // já foi excluída
    assert.ok(String(m.email).endsWith("@example.com"), "excluir() é só para contas de teste");
    const r = await crm(admin).rpc("delete_member", { p_member_id: m.member_id, p_transfer_to_user_id: admin.id });
    assert.equal(r.error, null, r.error?.message);
  }
}
