/**
 * Acesso a dados do módulo Membros. Sempre pelo schema crm (crmDb()) e por
 * funções do banco, que conferem a permissão por cargo e devolvem o mínimo
 * necessário. Criar conta e gerar senha passam pela Edge Function
 * crm-members. Nunca lê public.profiles diretamente.
 *
 * A senha provisória devolvida aqui é mostrada uma vez: não guardar em
 * cache, armazenamento local ou log.
 */
import { crmDb, requireSupabase } from "@/core/database/supabase";
import { isNetworkError, OFFLINE_MESSAGE } from "@/core/shared/network-error";
import { normalizeJobTitle, validateJobTitle, validateNewMember } from "../domain/members";
import type {
  AddableUser, AddMemberInput, CompanyMember, CreateMemberInput, CreateMemberResult, DeleteMemberResult, MemberRow,
  UpdateMemberInput,
} from "../types";

export class MembersError extends Error {
  constructor(message: string, readonly code?: string, readonly hint?: string) {
    super(message);
  }
  /** Tentou desativar/rebaixar o último administrador ativo (HTTP 409). */
  get isLastAdmin() {
    return this.hint === "last_admin";
  }
  /** O usuário já é membro (inclusive inativo): reative em vez de incluir. */
  get isAlreadyMember() {
    return this.hint === "already_member";
  }
  /** A conta não é só do CRM: a pessoa deve usar "Esqueci minha senha". */
  get isResetNotAllowed() {
    return this.hint === "reset_not_allowed";
  }
  /** Tentou excluir a própria conta. */
  get isSelfDelete() {
    return this.hint === "self_delete";
  }
  /** Quem receberia o trabalho não é um membro ativo da empresa. */
  get isInvalidReceiver() {
    return this.hint === "invalid_receiver";
  }
  /** O usuário não tem vínculo ativo com a empresa. */
  get isNotLinked() {
    return this.hint === "not_linked";
  }
}

type PgError = { message: string; code?: string; hint?: string | null };

export function fail(error: PgError): never {
  if (isNetworkError(error.message)) throw new MembersError(OFFLINE_MESSAGE, "network");
  const friendly: Record<string, string> = {
    "42501": "Você não tem permissão para esta ação.",
    P0002: "Membro não encontrado.",
  };
  // As mensagens das regras de negócio já vêm em português do banco.
  const message = error.hint === "role_not_allowed" || error.code === "PT409" || error.code === "23505" || error.code === "23514" || error.code === "23503"
    ? error.message
    : friendly[error.code ?? ""] ?? error.message;
  throw new MembersError(message, error.code, error.hint ?? undefined);
}

function checkJobTitle(jobTitle: string | null | undefined) {
  const problem = validateJobTitle(jobTitle);
  if (problem) throw new MembersError(problem, "23514");
}

/** Membros da empresa (ativos e inativos). O e-mail só vem para administradores. */
export async function fetchMembers(companyId: string): Promise<CompanyMember[]> {
  const { data, error } = await crmDb().rpc("list_company_members", { p_company_id: companyId });
  if (error) fail(error);
  return (data ?? []) as CompanyMember[];
}

/** Usuários com vínculo no Lion Systems que ainda não são membros (somente admin). */
export async function fetchAddableUsers(companyId: string): Promise<AddableUser[]> {
  const { data, error } = await crmDb().rpc("list_addable_users", { p_company_id: companyId });
  if (error) fail(error);
  return (data ?? []) as AddableUser[];
}

/** Inclui quem já tem vínculo no Lion Systems. Para os demais, use createMember. */
export async function addMember(input: AddMemberInput): Promise<MemberRow> {
  checkJobTitle(input.jobTitle);
  const { data, error } = await crmDb().rpc("add_member", {
    p_company_id: input.companyId,
    p_user_id: input.userId,
    p_commercial_role: input.role,
    p_job_title: normalizeJobTitle(input.jobTitle),
  });
  if (error) fail(error);
  return data as MemberRow;
}

/** Edita cargo comercial, cargo (job_title) e nome. Rebaixar o último admin é recusado (MembersError.isLastAdmin). */
export async function updateMember(input: UpdateMemberInput): Promise<MemberRow> {
  checkJobTitle(input.jobTitle);
  const { data, error } = await crmDb().rpc("update_member", {
    p_company_id: input.companyId,
    p_user_id: input.userId,
    p_commercial_role: input.role,
    p_job_title: normalizeJobTitle(input.jobTitle),
    p_full_name: input.fullName?.trim() || null,
  });
  if (error) fail(error);
  return data as MemberRow;
}

/** Ativa ou desativa um membro. Desativar o último admin é recusado (MembersError.isLastAdmin). */
export async function setMemberActive(companyId: string, userId: string, isActive: boolean): Promise<MemberRow> {
  const { data, error } = await crmDb().rpc("set_member_active", {
    p_company_id: companyId,
    p_user_id: userId,
    p_is_active: isActive,
  });
  if (error) fail(error);
  return data as MemberRow;
}

// --- Edge Function crm-members -----------------------------------------------

async function invokeMembers<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().functions.invoke("crm-members", { body });
  if (!error) return data as T;
  throw await functionError(error);
}

/** Traduz o erro de uma chamada à função. */
export async function functionError(error: unknown): Promise<MembersError> {
  // A biblioteca usa este nome quando o pedido nem chega à função (sem internet).
  if ((error as Error).name === "FunctionsFetchError") return new MembersError(OFFLINE_MESSAGE, "network");
  // Em respostas de erro o corpo { error: { code, message } } vem em error.context.
  const context = (error as { context?: unknown }).context;
  const payload = context instanceof Response ? await context.json().catch(() => null) : null;
  const detail = (payload as { error?: { code?: string; message?: string } } | null)?.error;
  return new MembersError(detail?.message ?? "Não foi possível concluir. Tente novamente.", detail?.code, detail?.code);
}

/** "Novo membro": cria a conta (senha provisória) ou só vincula um e-mail que já existe. */
export async function createMember(input: CreateMemberInput): Promise<CreateMemberResult> {
  const problem = validateNewMember(input);
  if (problem) throw new MembersError(problem, "invalid_request");
  return invokeMembers<CreateMemberResult>({
    action: "create",
    companyId: input.companyId,
    email: input.email.trim().toLowerCase(),
    fullName: input.fullName.trim(),
    role: input.role,
    jobTitle: normalizeJobTitle(input.jobTitle),
  });
}

/** "Gerar nova senha provisória". */
export async function resetMemberPassword(memberId: string): Promise<{ temporaryPassword: string }> {
  return invokeMembers<{ status: "reset"; temporaryPassword: string }>({ action: "reset_password", memberId });
}

/**
 * "Troque sua senha": grava a senha nova no Auth e libera o acesso aos dados.
 * Se a troca já foi feita e só a liberação falhou, chame completePasswordChange().
 */
export async function changeProvisionalPassword(newPassword: string): Promise<void> {
  const { error } = await requireSupabase().auth.updateUser({ password: newPassword });
  if (error) {
    if (isNetworkError(error.message)) throw new MembersError(OFFLINE_MESSAGE, "network");
    throw new MembersError(
      error.code === "same_password" ? "Escolha uma senha diferente da provisória." : "Não foi possível trocar a senha.",
      error.code,
    );
  }
  await completePasswordChange();
}

/** Desliga a troca obrigatória. O banco só aceita se a senha realmente mudou. */
export async function completePasswordChange(): Promise<void> {
  const { error } = await crmDb().rpc("complete_password_change");
  if (error) fail(error);
}

/**
 * Exclui o membro de vez (só administrador). Negócios, passagens, papéis do
 * card e atividades abertas passam para `transferToUserId`, que precisa ser um
 * membro ativo. O histórico fica, com o autor "Membro excluído".
 */
export async function deleteMember(memberId: string, transferToUserId: string): Promise<DeleteMemberResult> {
  const { data, error } = await crmDb().rpc("delete_member", {
    p_member_id: memberId,
    p_transfer_to_user_id: transferToUserId,
  });
  if (error) fail(error);
  const r = data as { deals: number; passages: number; card_roles: number; activities: number; login: "deleted" | "kept" };
  return {
    deals: r.deals, passages: r.passages, cardRoles: r.card_roles, activities: r.activities,
    loginDeleted: r.login === "deleted",
  };
}
