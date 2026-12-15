/** Tipos do módulo Membros (espelham crm.members, as funções do banco e a Edge Function crm-members). */
import type { CommercialRole } from "@/core/shared/roles";

/** Cargo comercial: não vem do Lion Systems, é definido aqui por um admin ou gerente. */
export type { CommercialRole };

/** Linha de crm.list_company_members(). */
export type CompanyMember = {
  member_id: string;
  user_id: string;
  full_name: string | null;
  /** Só vem preenchido quando quem pede pode gerenciar o cargo deste membro. */
  email: string | null;
  commercial_role: CommercialRole;
  job_title: string | null;
  /** Situação gravada no CRM (é o que o admin liga e desliga). */
  is_active: boolean;
  /** Ativo no CRM e conta não bloqueada no cadastro compartilhado. */
  has_access: boolean;
  created_at: string;
  updated_at: string;
  /** Ainda não trocou a senha provisória. NULL para quem não gerencia este membro. */
  must_change_password: boolean | null;
  /** Quem está logado pode editar, desativar e reativar este membro. */
  can_manage: boolean;
  /** Quem está logado pode gerar nova senha provisória para este membro. */
  can_reset_password: boolean;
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
  full_name: string;
  must_change_password: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Resultado de excluir um membro: quanto passou para quem recebeu. */
export type DeleteMemberResult = {
  deals: number;
  passages: number;
  cardRoles: number;
  activities: number;
  /** false: a conta também é usada no Lion Systems (ou não foi criada pelo CRM) e continua existindo. */
  loginDeleted: boolean;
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
  /** Só é alterado quando informado. */
  fullName?: string | null;
};

/** "Novo membro": e-mail, nome e cargo. A senha provisória é gerada pelo sistema. */
export type CreateMemberInput = {
  companyId: string;
  email: string;
  fullName: string;
  role: CommercialRole;
  jobTitle?: string | null;
};

/**
 * "created": conta nova; mostre temporaryPassword UMA vez e não guarde.
 * "linked": o e-mail já tinha conta; ela só foi vinculada e a senha não mudou.
 */
export type CreateMemberResult =
  | { status: "created"; userId: string; memberId: string; temporaryPassword: string }
  | { status: "linked"; userId: string; memberId: string };
