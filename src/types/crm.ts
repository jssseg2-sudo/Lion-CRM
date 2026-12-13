import type { CommercialRole } from "@/core/shared/roles";

/** Linha de crm.members (associação comercial). */
export type CrmMember = {
  id: string;
  company_id: string;
  user_id: string;
  commercial_role: CommercialRole;
  job_title: string | null;
  is_active: boolean;
  full_name: string;
  /** Senha provisória ainda não trocada: o banco nega os dados até trocar. */
  must_change_password: boolean;
};

/** Contexto comercial do usuário logado em uma empresa. */
export type CommercialMembership = CrmMember & { company_name: string };

/** Perfil compartilhado (public.profiles do Lion-systems, somente leitura). */
export type SharedProfile = {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
};
