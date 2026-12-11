/**
 * Regras puras do módulo Membros (sem banco, sem React): testáveis com
 * `node --test`. O banco é a garantia final de cada regra; estas funções
 * só dão resposta rápida na tela (mensagens e confirmações).
 */
import type { CommercialRole, CompanyMember } from "../types.ts";

export const JOB_TITLE_MAX = 120;

export const ROLE_LABELS: Record<CommercialRole, string> = {
  admin: "Administrador",
  seller: "Vendedor",
};

export const ROLE_OPTIONS: { value: CommercialRole; label: string }[] = [
  { value: "seller", label: ROLE_LABELS.seller },
  { value: "admin", label: ROLE_LABELS.admin },
];

export function roleLabel(role: string) {
  return role === "admin" || role === "seller" ? ROLE_LABELS[role] : role;
}

/** Aparar espaços; vazio vira null (o banco faz o mesmo). */
export function normalizeJobTitle(value: string | null | undefined) {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
}

/** Mensagem de erro do campo "cargo", ou null se estiver bom. */
export function validateJobTitle(value: string | null | undefined) {
  const text = normalizeJobTitle(value);
  return text !== null && text.length > JOB_TITLE_MAX ? `O cargo pode ter no máximo ${JOB_TITLE_MAX} caracteres.` : null;
}

/** Nome para mostrar: nome do perfil, depois e-mail (só admins recebem), depois um texto neutro. */
export function memberDisplayName(m: Pick<CompanyMember, "full_name" | "email">) {
  return m.full_name?.trim() || m.email || "Sem nome";
}

/** Administrador com acesso de fato (é o que o banco conta como "outro administrador"). */
function isEffectiveAdmin(m: CompanyMember) {
  return m.commercial_role === "admin" && m.is_active && m.has_access;
}

/**
 * Antecipa a regra do último administrador: devolve true se desativar ou
 * rebaixar `userId` deixaria a empresa sem administrador efetivo. Serve só
 * para desabilitar o botão com uma explicação; o banco recusa de qualquer jeito.
 */
export function wouldRemoveLastAdmin(members: CompanyMember[], userId: string) {
  const target = members.find((m) => m.user_id === userId);
  if (!target || !isEffectiveAdmin(target)) return false;
  return !members.some((m) => m.user_id !== userId && isEffectiveAdmin(m));
}

export const LAST_ADMIN_MESSAGE =
  "A empresa precisa de pelo menos um administrador ativo. Promova outro membro antes de desativar ou rebaixar este.";

export type MemberSummary = { total: number; active: number; inactive: number; admins: number; sellers: number; noAccess: number };

/** Contagens para o cabeçalho da tela (membros ativos e inativos, por cargo). */
export function summarizeMembers(members: CompanyMember[]): MemberSummary {
  const s: MemberSummary = { total: members.length, active: 0, inactive: 0, admins: 0, sellers: 0, noAccess: 0 };
  for (const m of members) {
    if (m.is_active) {
      s.active += 1;
      if (m.commercial_role === "admin") s.admins += 1;
      else s.sellers += 1;
      if (!m.has_access) s.noAccess += 1;
    } else {
      s.inactive += 1;
    }
  }
  return s;
}
