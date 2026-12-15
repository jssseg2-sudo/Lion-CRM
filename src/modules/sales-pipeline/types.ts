/** Tipos do módulo Funil de vendas (espelham as tabelas/funções do schema crm). */

export type StageType = "open" | "won" | "lost";

/** Um funil (quadro kanban). "Vendas" tem is_sales e não pode ser apagado nem desativado. */
export type Pipeline = {
  id: string;
  name: string;
  position: number;
  is_active: boolean;
  is_sales: boolean;
  /** Dias para "parada" só deste funil; null = o padrão da empresa. */
  stalled_days: number | null;
  /** Papel do setor: quem o ocupa no card é o responsável neste funil. */
  sector_role_id?: string | null;
};

export type PipelineStage = {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  stage_type: StageType;
  stage_key: string | null;
  color: string | null;
  is_active: boolean;
};

/** Linha de crm.company_settings: regras do funil ajustáveis pelo admin (sem linha = padrão do app). */
export type CompanySettings = {
  company_id: string;
  stalled_days: number;
  proposal_stage_keys: string[];
  updated_at: string;
};

export type LeadSource = { id: string; name: string; is_active: boolean };

/** Linha de crm.company_directory(): membro comercial com nome do perfil compartilhado. */
export type DirectoryMember = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  commercial_role: "admin" | "manager" | "supervisor" | "seller";
  job_title: string | null;
  is_active: boolean;
  /** Membro excluído de vez: vem só para nomear o histórico. Não entra em listas de escolha. */
  is_deleted?: boolean;
};

export type OpportunityClient = {
  id: string;
  name: string;
  phone: string | null;
  whatsapp: string | null;
  city: string | null;
  state: string | null;
  client_type: "pf" | "pj";
};

export type Opportunity = {
  id: string;
  company_id: string;
  client_id: string;
  pipeline_id: string;
  stage_id: string;
  /** Card de onde este foi enviado ("veio de"); null = criado direto. */
  origin_opportunity_id: string | null;
  owner_id: string | null;
  title: string;
  project_type: string | null;
  /** Item da lista de tipos de projeto. */
  project_type_id?: string | null;
  estimated_value: number | null;
  lead_source_id: string | null;
  expected_close_date: string | null;
  next_activity_at: string | null;
  last_movement_at: string;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  /** Item da lista de motivos de perda. */
  lost_reason_id?: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  client: OpportunityClient;
  /** Só nos cards de um funil (crm.card_board): a passagem mostrada. */
  passage_id?: string;
  /** Funil em que o card nasceu. */
  home_pipeline_id?: string;
  /** Responsável neste funil; null = sem responsável. */
  responsible_id?: string | null;
  /** Outros funis em que o card está. */
  other_pipeline_ids?: string[];
};

import type { ActivityType } from "../../core/shared/activities.ts";
export type { ActivityType };

export type Activity = {
  id: string;
  opportunity_id: string | null;
  /** Funil em que foi criada. */
  pipeline_id?: string | null;
  activity_type: ActivityType;
  title: string;
  description: string | null;
  due_at: string;
  completed_at: string | null;
  owner_id: string | null;
  created_by: string | null;
  created_at: string;
};

export type Note = {
  id: string;
  opportunity_id: string | null;
  pipeline_id?: string | null;
  body: string;
  created_by: string | null;
  created_at: string;
};

// --- Card único em vários funis (Fase 08.1) ----------------------------------

/** Papel do card ("Vendedor", "Projetista"...). O de `is_owner` é o dono do negócio. */
export type CardRoleType = { id: string; name: string; position: number; is_active: boolean; is_owner: boolean };

/** Quem ocupa um papel no card (o dono vem de opportunities.owner_id, não daqui). */
export type CardRole = { role_id: string; user_id: string };

/** O card em um funil. */
export type CardPassage = {
  id: string;
  opportunity_id: string;
  pipeline_id: string;
  stage_id: string;
  responsible_id: string | null;
  entered_at: string;
  last_movement_at: string;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  removed_at: string | null;
  pipeline?: { name: string } | null;
  stage?: { name: string; stage_type: StageType } | null;
};

/** "Ao chegar na coluna de A, abrir em B". `from_stage_id` null = qualquer coluna de ganho. */
export type SequenceRule = { id: string; from_pipeline_id: string; from_stage_id: string | null; to_pipeline_id: string };

export type TimelineType = ActivityType | "note" | "movement";

/** Linha de crm.card_timeline(): atividade, observação ou movimentação. */
export type TimelineItem = {
  kind: "activity" | "note" | "movement";
  type: TimelineType;
  id: string;
  pipeline_id: string | null;
  pipeline_name: string | null;
  author_id: string | null;
  occurred_at: string;
  title: string | null;
  body: string | null;
  due_at: string | null;
  completed_at: string | null;
};

/** Cliente encontrado na busca do formulário de nova oportunidade. */
export type ClientMatch = OpportunityClient & { document: string | null };
