/**
 * Cargos comerciais do Lion CRM.
 *
 * Mapeamento explícito com o Lion-systems: NÃO existe conversão automática.
 * Um usuário pode ser "technician" ou até "admin" no Lion-systems e não ter
 * nenhum acesso ao CRM. O acesso comercial nasce de uma linha ativa em
 * crm.members, criada por um administrador ou gerente.
 */
export const COMMERCIAL_ROLES = ["admin", "manager", "supervisor", "seller"] as const;
export type CommercialRole = (typeof COMMERCIAL_ROLES)[number];

export const COMMERCIAL_ROLE_LABEL: Record<CommercialRole, string> = {
  admin: "Administrador",
  manager: "Gerente",
  supervisor: "Supervisor",
  seller: "Vendedor",
};

/** Cargos existentes no Lion-systems (public.user_companies.role), apenas para referência. */
export const LION_SYSTEMS_ROLES = ["admin", "supervisor", "marketing", "technician", "viewer"] as const;

/** Sempre null: cargo do Lion-systems nunca concede cargo comercial. */
export function commercialRoleFromLionSystems(_role: string): CommercialRole | null {
  return null;
}

export function isCommercialRole(value: unknown): value is CommercialRole {
  return typeof value === "string" && (COMMERCIAL_ROLES as readonly string[]).includes(value);
}
