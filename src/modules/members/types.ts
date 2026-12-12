/** Tipos do módulo Membros (espelham crm.members e as funções da migration 009). */

/** Cargo comercial: não vem do Lion Systems, é definido aqui por um admin. */
export type CommercialRole = "admin" | "seller";

/** Linha de crm.list_company_members(). O e-mail só vem preenchido para administradores. */
export type CompanyMember = {
  member_id: string;
  user_id: string;
  full_name: string | null;
  /** NULL para vendedores (o banco só entrega o e-mail a administradores). */
  email: string | null;
  commercial_role: CommercialRole;
  job_title: string | null;
  /** Situação gravada no CRM (é o que o admin liga e desliga). */
  is_active: boolean;
  /** Acesso de fato: ativo no CRM + vínculo ativo no Lion Systems + perfil liberado. */
  has_access: boolean;
  created_at: string;
  updated_at: string;
};

/** Linha de crm.list_addable_users(): tem vínculo ativo com a empresa e ainda não é membro. */
export type AddableUser = {
  user_id: string;
  full_name: string | null;
  email: string | null;
};

/** Linha de crm.members devolvida por add_member / update_member / set_member_active. */
export type MemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  commercial_role: CommercialRole;
  job_title: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type AddMemberInput = {
  companyId: string;
  userId: string;
  role: CommercialRole;
  jobTitle?: string | null;
};

export type UpdateMemberInput = {
  companyId: string;
  userId: string;
  role: CommercialRole;
  /** Vazio ou null limpa o cargo. */
  jobTitle?: string | null;
};
