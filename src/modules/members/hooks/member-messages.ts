/**
 * Mensagens em português para os erros de Membros (banco e função
 * crm-members). Puro, para poder ser testado com `node --test`.
 */
import { LAST_ADMIN_MESSAGE } from "../domain/members.ts";

/** Códigos devolvidos pela função crm-members em {error:{code}}. */
export const FUNCTION_ERROR_MESSAGES: Record<string, string> = {
  forbidden: "Seu cargo não permite fazer isso com este membro.",
  reserved_email: "Esse e-mail é reservado e não pode ser usado no CRM. Use outro.",
  already_member: "Essa pessoa já é membro. Procure por ela na lista e reative, se estiver inativa.",
  reset_not_allowed: "Essa pessoa também usa o Lion Systems; a senha é trocada por lá.",
  email_not_confirmed: "Essa pessoa tem um cadastro com e-mail não confirmado. Peça para ela confirmar o e-mail ou use outro.",
  member_inactive: "Esse membro está inativo. Reative antes de gerar uma senha.",
  member_not_found: "Membro não encontrado. Atualize a página e tente de novo.",
  not_authenticated: "Sua sessão expirou. Saia e entre de novo.",
  invalid_request: "Confira os dados e tente de novo.",
  internal: "Não foi possível concluir. Tente novamente em instantes.",
};

export function memberErrorMessage(error: unknown): string {
  const { message, code, hint } = (error ?? {}) as { message?: string; code?: string; hint?: string };
  if (hint === "last_admin") return LAST_ADMIN_MESSAGE;
  if (hint === "not_linked") return "Esse usuário não tem mais vínculo ativo com a empresa no Lion Systems, então não pode ser incluído.";
  // invalid_request traz o motivo exato (nome curto, e-mail inválido...).
  if (code === "invalid_request" && message) return message;
  return FUNCTION_ERROR_MESSAGES[code ?? ""] ?? FUNCTION_ERROR_MESSAGES[hint ?? ""] ?? (message || FUNCTION_ERROR_MESSAGES.internal);
}
