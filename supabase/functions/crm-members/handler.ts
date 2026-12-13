/**
 * Edge Function crm-members: regras de criação de membro e senha provisória.
 *
 * Este arquivo não depende do Deno nem de bibliotecas: recebe o "backend"
 * pronto (ver index.ts), por isso é testado com uma conta falsa em
 * supabase/tests/crm-members-function.test.ts.
 *
 * A senha provisória só existe na memória desta função e na resposta. Nunca
 * é registrada em log, nem gravada no banco do CRM. Quem confere os cargos é
 * o banco (funções crm.prepare_* e crm.register_*, só para service_role).
 */

export interface DbError {
  code?: string;
  hint?: string;
  message?: string;
}

export interface MembersBackend {
  /** Confere o token no Supabase Auth e devolve o id de quem chama. */
  getCallerId(token: string): Promise<string | null>;
  /** Chama uma função do schema crm como service_role. */
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: DbError | null }>;
  createUser(input: { email: string; password: string; fullName: string }): Promise<{ userId: string | null; error?: string }>;
  deleteUser(userId: string): Promise<void>;
  setPassword(userId: string, password: string): Promise<{ error?: string }>;
}

export const ROLES = ["admin", "manager", "supervisor", "seller"] as const;
type Role = (typeof ROLES)[number];

export type CrmMembersRequest =
  | { action: "create"; companyId: string; email: string; fullName: string; role: Role; jobTitle: string | null }
  | { action: "reset_password"; memberId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

class Failure extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const invalid = (message: string) => new Failure(400, "invalid_request", message);
const internal = () => new Failure(500, "internal", "Não foi possível concluir. Tente novamente.");

/** Senha provisória de 16 caracteres, sem letras e números que se confundem. */
export function generatePassword(length = 16): string {
  const groups = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!@#$%*?-_"];
  const all = groups.join("");
  // Sorteio sem viés: descarta valores que sobrariam na divisão.
  const pick = (chars: string) => {
    const limit = 256 - (256 % chars.length);
    const byte = new Uint8Array(1);
    do crypto.getRandomValues(byte);
    while (byte[0] >= limit);
    return chars[byte[0] % chars.length];
  };
  for (;;) {
    const password = Array.from({ length }, () => pick(all)).join("");
    if (groups.every((g) => [...password].some((c) => g.includes(c)))) return password;
  }
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseRequest(body: unknown): CrmMembersRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw invalid("Pedido inválido.");
  const b = body as Record<string, unknown>;

  if (b.action === "reset_password") {
    const memberId = text(b.memberId);
    if (!UUID.test(memberId)) throw invalid("Informe o membro.");
    return { action: "reset_password", memberId };
  }
  if (b.action !== "create") throw invalid("Ação desconhecida.");

  const companyId = text(b.companyId);
  const email = text(b.email).toLowerCase();
  const fullName = text(b.fullName).replace(/\s+/g, " ");
  const role = text(b.role) as Role;
  const jobTitle = text(b.jobTitle);
  if (!UUID.test(companyId)) throw invalid("Informe a empresa.");
  if (email.length > 254 || !EMAIL.test(email)) throw invalid("Informe um e-mail válido.");
  if (fullName.length < 2 || fullName.length > 120) throw invalid("O nome precisa ter de 2 a 120 caracteres.");
  if (!ROLES.includes(role)) throw invalid("Cargo comercial inválido.");
  if (jobTitle.length > 120) throw invalid("O cargo pode ter no máximo 120 caracteres.");
  return { action: "create", companyId, email, fullName, role, jobTitle: jobTitle || null };
}

/** Traduz o erro do banco. Mensagens desconhecidas nunca saem da função. */
function fromDb(error: DbError): Failure {
  const message = error.message ?? "";
  if (error.hint === "already_member") return new Failure(409, "already_member", message);
  if (error.hint === "reset_not_allowed") return new Failure(409, "reset_not_allowed", message);
  if (error.hint === "member_inactive") return new Failure(409, "member_inactive", message);
  if (error.hint === "email_not_confirmed") return new Failure(409, "email_not_confirmed", message);
  if (error.hint === "reserved_email") return new Failure(403, "reserved_email", message);
  if (error.code === "42501") return new Failure(403, "forbidden", message);
  if (error.code === "P0002") return new Failure(404, "member_not_found", message);
  if (error.code === "23514") return invalid(message);
  console.error(`crm-members: erro do banco ${error.code ?? "sem código"}`);
  return internal();
}

async function callDb(backend: MembersBackend, name: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await backend.rpc(name, args);
  if (error) throw fromDb(error);
  return data;
}

async function createMember(
  backend: MembersBackend,
  actorId: string,
  input: Extract<CrmMembersRequest, { action: "create" }>,
) {
  const existing = (await callDb(backend, "prepare_member_account", {
    p_actor_id: actorId,
    p_company_id: input.companyId,
    p_email: input.email,
    p_role: input.role,
  })) as string | null;

  const register = (userId: string, newAccount: boolean) =>
    callDb(backend, "register_member", {
      p_actor_id: actorId,
      p_company_id: input.companyId,
      p_user_id: userId,
      p_role: input.role,
      p_full_name: input.fullName,
      p_job_title: input.jobTitle,
      p_new_account: newAccount,
    }) as Promise<string>;

  // Conta já existe: só vincula. A senha da pessoa não é tocada.
  if (existing) {
    const memberId = await register(existing, false);
    return { status: "linked" as const, userId: existing, memberId };
  }

  const temporaryPassword = generatePassword();
  const created = await backend.createUser({ email: input.email, password: temporaryPassword, fullName: input.fullName });
  if (!created.userId) {
    console.error(`crm-members: o Auth recusou a criação (${created.error ?? "sem código"})`);
    throw internal();
  }
  try {
    const memberId = await register(created.userId, true);
    return { status: "created" as const, userId: created.userId, memberId, temporaryPassword };
  } catch (e) {
    // Não deixa um login solto, sem empresa.
    await backend.deleteUser(created.userId);
    throw e;
  }
}

async function resetPassword(backend: MembersBackend, actorId: string, memberId: string) {
  const args = { p_actor_id: actorId, p_member_id: memberId };
  const userId = (await callDb(backend, "prepare_password_reset", args)) as string;
  const temporaryPassword = generatePassword();
  const { error } = await backend.setPassword(userId, temporaryPassword);
  if (error) {
    console.error(`crm-members: o Auth recusou a nova senha (${error})`);
    throw internal();
  }
  await callDb(backend, "register_password_reset", args);
  return { status: "reset" as const, temporaryPassword };
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export function createHandler(backend: MembersBackend) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    try {
      if (request.method !== "POST") throw new Failure(405, "invalid_request", "Use POST.");

      const token = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      const actorId = token ? await backend.getCallerId(token) : null;
      if (!actorId) throw new Failure(401, "not_authenticated", "Entre no sistema para continuar.");

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        throw invalid("Pedido inválido.");
      }
      const input = parseRequest(body);

      if (input.action === "create") return reply(200, await createMember(backend, actorId, input));
      return reply(200, await resetPassword(backend, actorId, input.memberId));
    } catch (e) {
      if (!(e instanceof Failure)) console.error("crm-members: falha inesperada");
      const failure = e instanceof Failure ? e : internal();
      return reply(failure.status, { error: { code: failure.code, message: failure.message } });
    }
  };
}
