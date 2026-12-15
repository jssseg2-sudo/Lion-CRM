/**
 * API pública do módulo Membros. Outros módulos só usam o que está aqui;
 * o resto do módulo é interno.
 */
export { MembersPage } from "./pages/members-page";
export { FirstAccessPage } from "./pages/first-access-page";
export { assignableRoles, canConfigureFunnel, canManageMembers, roleLabel, seesAllRecords, validateNewPassword } from "./domain/members";
export { changeProvisionalPassword, completePasswordChange } from "./services/members-service";
export type { CommercialRole, CompanyMember, DeleteMemberResult } from "./types";
