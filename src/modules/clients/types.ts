/** Tipos do módulo Clientes (espelham crm.clients e as funções da migration 008). */

export type ClientType = "pf" | "pj";

export type Client = {
  id: string;
  company_id: string;
  client_type: ClientType;
  name: string;
  document: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  postal_code: string | null;
  street: string | null;
  street_number: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  lead_source_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

/** Linha da lista: cliente + quantidade de oportunidades. */
export type ClientListItem = Client & { opportunity_count: number };

export type DuplicateReason = "document" | "phone" | "email" | "name";

/** Linha de crm.find_client_duplicates(). */
export type ClientDuplicate = Pick<Client,
  "id" | "name" | "client_type" | "document" | "phone" | "whatsapp" | "email" | "city" | "state" | "archived_at"> & {
  reasons: DuplicateReason[];
};

/** Oportunidade resumida mostrada na ficha do cliente. */
export type ClientOpportunity = {
  id: string;
  title: string;
  stage_id: string;
  owner_id: string | null;
  estimated_value: number | null;
  created_at: string;
  last_movement_at: string;
  won_at: string | null;
  lost_at: string | null;
  lost_reason: string | null;
  archived_at: string | null;
  stage: { id: string; name: string; stage_type: "open" | "won" | "lost"; color: string | null } | null;
  pipeline_id: string;
  pipeline: { name: string } | null;
};

export type ClientNote = {
  id: string;
  opportunity_id: string | null;
  body: string;
  created_by: string | null;
  created_at: string;
};

export type ClientAuditEntry = {
  id: number;
  entity_type: string;
  entity_id: string;
  action: string;
  description: string | null;
  changes: Record<string, { old: unknown; new: unknown }>;
  actor_id: string | null;
  occurred_at: string;
};
