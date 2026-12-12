/**
 * Acesso a dados do módulo Membros. Sempre pelo schema crm (crmDb()) e por
 * funções do banco, que conferem a permissão (só admin gerencia) e
 * devolvem o mínimo necessário: nome e, só para admin, e-mail.
 * Nunca lê public.profiles diretamente.
 */
import { crmDb } from "@/core/database/supabase";
import { normalizeJobTitle, validateJobTitle } from "../domain/members";
import type { AddableUser, AddMemberInput, CompanyMember, MemberRow, UpdateMemberInput } from "../types";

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
  /** O usuário não tem vínculo ativo com a empresa. */
  get isNotLinked() {
    return this.hint === "not_linked";
  }
}

type PgError = { message: string; code?: string; hint?: string | null };

function fail(error: PgError): never {
  const friendly: Record<string, string> = {
    "42501": "Você não tem permissão para esta ação.",
    P0002: "Membro não encontrado.",
  };
  // As mensagens das regras de negócio já vêm em português do banco.
  const message = error.code === "PT409" || error.code === "23505" || error.code === "23514" || error.code === "23503"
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

/** Usuários com vínculo ativo na empresa que ainda não são membros (somente admin). */
export async function fetchAddableUsers(companyId: string): Promise<AddableUser[]> {
  const { data, error } = await crmDb().rpc("list_addable_users", { p_company_id: companyId });
  if (error) fail(error);
  return (data ?? []) as AddableUser[];
}

/** Inclui um usuário como administrador ou vendedor (somente admin). */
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

/** Edita cargo comercial e cargo (job_title). Rebaixar o último admin é recusado (MembersError.isLastAdmin). */
export async function updateMember(input: UpdateMemberInput): Promise<MemberRow> {
  checkJobTitle(input.jobTitle);
  const { data, error } = await crmDb().rpc("update_member", {
    p_company_id: input.companyId,
    p_user_id: input.userId,
    p_commercial_role: input.role,
    p_job_title: normalizeJobTitle(input.jobTitle),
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
