/**
 * API pública do módulo Membros. Outros módulos só usam o que está aqui;
 * o resto do módulo é interno.
 */
export { MembersPage } from "./pages/members-page";
export { roleLabel } from "./domain/members";
export type { CommercialRole, CompanyMember } from "./types";
