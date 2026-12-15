/** Tipos de Configurações (espelham as tabelas e funções da migration 023). */

/** Listas que a empresa ajusta. O nome é o da tabela no schema crm. */
export type ListKind = "lead_sources" | "loss_reasons" | "project_types";

export const LOSS_REASON_CATEGORIES = [
  "Preço", "Pagamento", "Concorrência", "Cliente", "Técnico", "Confiança", "Prazo", "Desqualificado", "Outro",
] as const;
export type LossReasonCategory = (typeof LOSS_REASON_CATEGORIES)[number];

export type ListItem = {
  id: string;
  name: string;
  /** Desativado: some dos cadastros novos, continua nos antigos. Nada é apagado. */
  is_active: boolean;
  /** Só em motivos e tipos: o item "Outro", que aceita texto livre e não muda. */
  is_other?: boolean;
  /** Só em motivos de perda; vazio nos que vieram de textos antigos. */
  category?: LossReasonCategory | null;
};

export type CompanyProfileInput = {
  legal_name: string | null;
  cnpj: string | null;
  postal_code: string | null;
  street: string | null;
  street_number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
  facebook: string | null;
  linkedin: string | null;
  youtube: string | null;
};

export type CompanyProfile = CompanyProfileInput & {
  company_id: string;
  logo_path: string | null;
  /** Só leitura nesta fase. */
  timezone: string;
  updated_at: string;
};

export type MyAccount = {
  full_name: string | null;
  email: string | null;
  commercial_role: "admin" | "manager" | "supervisor" | "seller";
  job_title: string | null;
  /** false = conta usada no Lion Systems: a senha é trocada por lá. */
  can_change_password: boolean;
};
