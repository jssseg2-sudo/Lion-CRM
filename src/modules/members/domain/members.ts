/**
 * Regras puras do módulo Membros (sem banco, sem React): testáveis com
 * `node --test`. O banco é a garantia final de cada regra; estas funções
 * só dão resposta rápida na tela (mensagens e confirmações).
 */
import { COMMERCIAL_ROLE_LABEL, isCommercialRole } from "../../../core/shared/roles.ts";
import type { CommercialRole, CompanyMember } from "../types.ts";

export const JOB_TITLE_MAX = 120;

export const ROLE_LABELS: Record<CommercialRole, string> = COMMERCIAL_ROLE_LABEL;

export const ROLE_OPTIONS: { value: CommercialRole; label: string }[] = (["seller", "supervisor", "manager", "admin"] as const)
  .map((value) => ({ value, label: ROLE_LABELS[value] }));

export function roleLabel(role: string) {
  return isCommercialRole(role) ? ROLE_LABELS[role] : role;
}

// --- Quem pode o quê (o banco é quem garante; aqui é para a tela se ajustar) ---

/** Cargos que quem está logado pode criar, editar e desativar. */
export function assignableRoles(callerRole: CommercialRole): CommercialRole[] {
  if (callerRole === "admin") return ["seller", "supervisor", "manager", "admin"];
  if (callerRole === "manager") return ["seller", "supervisor"];
  return [];
}

export function canManageMembers(role: CommercialRole) {
  return assignableRoles(role).length > 0;
}

/** Supervisor para cima vê os dados de todos e pode passar negócios. */
export function seesAllRecords(role: CommercialRole) {
  return role !== "seller";
}

/** Gerente e administrador mexem nas configurações do funil. */
export function canConfigureFunnel(role: CommercialRole) {
  return role === "admin" || role === "manager";
}

export const FULL_NAME_MAX = 120;
export const PASSWORD_MIN = 8;

/** Primeira mensagem de erro do formulário "Novo membro", ou null. */
export function validateNewMember(input: { email: string; fullName: string; jobTitle?: string | null }) {
  const name = input.fullName.trim();
  if (name.length < 2 || name.length > FULL_NAME_MAX) return `O nome precisa ter de 2 a ${FULL_NAME_MAX} caracteres.`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return "Informe um e-mail válido.";
  return validateJobTitle(input.jobTitle);
}

/** Senha nova escolhida pela própria pessoa, depois da provisória. */
export function validateNewPassword(password: string, confirmation: string) {
  if (password.length < PASSWORD_MIN) return `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
  return password === confirmation ? null : "As senhas não são iguais.";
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

/** Nome para mostrar: nome do membro, depois e-mail (só quem gerencia recebe), depois um texto neutro. */
export function memberDisplayName(m: Pick<CompanyMember, "full_name" | "email">) {
  return m.full_name?.trim() || m.email || "Sem nome";
}

/** Administrador com acesso de fato (é o que o banco conta como "outro administrador"). */
function isEffectiveAdmin(m: CompanyMember) {
  return m.commercial_role === "admin" && m.is_active && m.has_access && m.must_change_password !== true;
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

/** Quem pode receber o trabalho de um membro excluído: ativo, com acesso e que não seja quem sai. */
export function receiverOptions(members: CompanyMember[], leavingUserId: string) {
  return members.filter((m) => m.has_access && m.user_id !== leavingUserId);
}

export type MemberSummary = {
  total: number;
  active: number;
  inactive: number;
  admins: number;
  managers: number;
  supervisors: number;
  sellers: number;
  noAccess: number;
};

/** Contagens para o cabeçalho da tela (membros ativos e inativos, por cargo). */
export function summarizeMembers(members: CompanyMember[]): MemberSummary {
  const s: MemberSummary = {
    total: members.length, active: 0, inactive: 0, admins: 0, managers: 0, supervisors: 0, sellers: 0, noAccess: 0,
  };
  const byRole = { admin: "admins", manager: "managers", supervisor: "supervisors", seller: "sellers" } as const;
  for (const m of members) {
    if (m.is_active) {
      s.active += 1;
      s[byRole[m.commercial_role]] += 1;
      if (!m.has_access) s.noAccess += 1;
    } else {
      s.inactive += 1;
    }
  }
  return s;
}
