/**
 * Acesso a dados do módulo Clientes. Sempre pelo schema crm (crmDb()) e
 * filtrando pela empresa ativa; a RLS do banco é a garantia final.
 */
import { crmDb } from "@/core/database/supabase";
import { isNetworkError, OFFLINE_MESSAGE } from "@/core/shared/network-error";
import { onlyDigits } from "@/lib/brazil";
import { sanitizeSearch, type ClientPayload } from "../domain/client";
import type {
  Client, ClientAuditEntry, ClientDuplicate, ClientListItem, ClientNote, ClientOpportunity, ClientType,
} from "../types";

const CLIENT_COLUMNS =
  "id, company_id, client_type, name, document, phone, whatsapp, email, postal_code, street, street_number, " +
  "district, city, state, lead_source_id, notes, created_by, created_at, updated_at, archived_at";

export class ClientError extends Error {
  constructor(message: string, readonly code?: string, readonly hint?: string) {
    super(message);
  }
  get hasOpportunities() {
    return this.hint === "client_has_opportunities";
  }
  get isDuplicateDocument() {
    return this.code === "23505";
  }
}

type PgError = { message: string; code?: string; hint?: string | null };

export function fail(error: PgError): never {
  if (isNetworkError(error.message)) throw new ClientError(OFFLINE_MESSAGE, "network");
  const friendly: Record<string, string> = {
    "42501": "Você não tem permissão para esta ação.",
    "23505": "Já existe um cliente ativo com este CPF/CNPJ.",
    "P0002": "Cliente não encontrado.",
  };
  const message = error.code === "PT409" || error.hint === "duplicate_document" || error.hint === "invalid_document" || error.hint === "document_type_mismatch"
    ? error.message
    : friendly[error.code ?? ""] ?? error.message;
  throw new ClientError(message, error.code, error.hint ?? undefined);
}

// --- Lista ---------------------------------------------------------------------
export const CLIENTS_PAGE_SIZE = 25;

export type ClientListFilters = {
  search: string;
  type: ClientType | "all";
  sourceId: string | "all";
  status: "active" | "archived";
  page: number;
};

export const EMPTY_CLIENT_FILTERS: ClientListFilters = { search: "", type: "all", sourceId: "all", status: "active", page: 0 };

export async function fetchClients(companyId: string, f: ClientListFilters): Promise<{ rows: ClientListItem[]; total: number }> {
  let q = crmDb()
    .from("clients")
    .select(`${CLIENT_COLUMNS}, opportunities!opportunities_client_fk(count)`, { count: "exact" })
    .is("opportunities.merged_into_id", null) // cópia unida (migration 021) não é outro negócio
    .eq("company_id", companyId);

  q = f.status === "archived" ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  if (f.type !== "all") q = q.eq("client_type", f.type);
  if (f.sourceId !== "all") q = q.eq("lead_source_id", f.sourceId);

  const text = sanitizeSearch(f.search);
  if (text.length >= 2) {
    const digits = onlyDigits(text);
    const filters = [`name.ilike.%${text}%`, `city.ilike.%${text}%`, `email.ilike.%${text}%`];
    if (digits.length >= 3) filters.push(`phone.ilike.%${digits}%`, `whatsapp.ilike.%${digits}%`, `document.ilike.%${digits}%`);
    q = q.or(filters.join(","));
  }

  const from = f.page * CLIENTS_PAGE_SIZE;
  const { data, error, count } = await q.order("name").order("id").range(from, from + CLIENTS_PAGE_SIZE - 1);
  if (error) fail(error);
  const rows = (data ?? []).map((r) => {
    const { opportunities, ...rest } = r as unknown as Client & { opportunities: { count: number }[] };
    return { ...rest, opportunity_count: opportunities?.[0]?.count ?? 0 };
  });
  return { rows, total: count ?? rows.length };
}

// --- Ficha ---------------------------------------------------------------------
export async function fetchClient(companyId: string, id: string): Promise<Client | null> {
  const { data, error } = await crmDb().from("clients").select(CLIENT_COLUMNS)
    .eq("company_id", companyId).eq("id", id).maybeSingle();
  if (error) fail(error);
  return data as unknown as Client | null;
}

export async function fetchClientOpportunities(companyId: string, clientId: string): Promise<ClientOpportunity[]> {
  const { data, error } = await crmDb()
    .from("opportunities")
    .select("id, title, stage_id, owner_id, estimated_value, created_at, last_movement_at, won_at, lost_at, lost_reason, archived_at, " +
      "stage:pipeline_stages!opportunities_stage_fk(id, name, stage_type, color), " +
      "pipeline_id, pipeline:pipelines!opportunities_pipeline_fk(name)")
    .eq("company_id", companyId)
    .eq("client_id", clientId)
    .is("merged_into_id", null)
    .order("created_at", { ascending: false });
  if (error) fail(error);
  return ((data ?? []) as unknown as ClientOpportunity[]).map((o) => ({
    ...o, estimated_value: o.estimated_value === null ? null : Number(o.estimated_value),
  }));
}

export async function fetchClientNotes(companyId: string, clientId: string): Promise<ClientNote[]> {
  const { data, error } = await crmDb().from("notes")
    .select("id, opportunity_id, body, created_by, created_at")
    .eq("company_id", companyId).eq("client_id", clientId).is("opportunity_id", null)
    .order("created_at", { ascending: false }).limit(200);
  if (error) fail(error);
  return (data ?? []) as ClientNote[];
}

export async function addClientNote(companyId: string, clientId: string, body: string) {
  const { error } = await crmDb().from("notes").insert({ company_id: companyId, client_id: clientId, body: body.trim() });
  if (error) fail(error);
}

/** Histórico do cliente e das oportunidades dele (cadastro, etapas, arquivamentos). */
export async function fetchClientHistory(companyId: string, clientId: string, opportunityIds: string[]): Promise<ClientAuditEntry[]> {
  const { data, error } = await crmDb()
    .from("audit_log")
    .select("id, entity_type, entity_id, action, description, changes, actor_id, occurred_at")
    .eq("company_id", companyId)
    .in("entity_id", [clientId, ...opportunityIds])
    .in("entity_type", ["client", "opportunity"])
    .order("occurred_at", { ascending: false })
    .limit(300);
  if (error) fail(error);
  return (data ?? []) as ClientAuditEntry[];
}

// --- Escrita -------------------------------------------------------------------
export async function createClient(companyId: string, payload: ClientPayload): Promise<Client> {
  const { data, error } = await crmDb().from("clients").insert({ ...payload, company_id: companyId })
    .select(CLIENT_COLUMNS).single();
  if (error) fail(error);
  return data as unknown as Client;
}

export async function updateClient(id: string, payload: ClientPayload): Promise<Client> {
  const { data, error } = await crmDb().from("clients").update(payload).eq("id", id).select(CLIENT_COLUMNS).single();
  if (error) fail(error);
  return data as unknown as Client;
}

export async function setClientArchived(id: string, archived: boolean) {
  const { error } = await crmDb().from("clients")
    .update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
  if (error) fail(error);
}

export async function deleteClient(id: string) {
  const { error } = await crmDb().rpc("delete_client", { p_client_id: id });
  if (error) fail(error);
}

export type DuplicateQuery = { document: string | null; phone: string | null; whatsapp: string | null; email: string | null; name: string | null };

export async function findDuplicates(companyId: string, q: DuplicateQuery, excludeId: string | null): Promise<ClientDuplicate[]> {
  const { data, error } = await crmDb().rpc("find_client_duplicates", {
    p_company_id: companyId,
    p_document: q.document, p_phone: q.phone, p_whatsapp: q.whatsapp, p_email: q.email, p_name: q.name,
    p_exclude_id: excludeId,
  });
  if (error) fail(error);
  return (data ?? []) as ClientDuplicate[];
}

/** Origens de lead (catálogo compartilhado crm.lead_sources). */
export async function fetchLeadSources(companyId: string): Promise<{ id: string; name: string; is_active: boolean }[]> {
  const { data, error } = await crmDb().from("lead_sources").select("id, name, is_active")
    .eq("company_id", companyId).order("name");
  if (error) fail(error);
  return (data ?? []) as { id: string; name: string; is_active: boolean }[];
}

/** Membros comerciais da empresa (nomes para histórico e responsáveis). */
export async function fetchDirectory(companyId: string): Promise<{ user_id: string; full_name: string | null; email: string | null }[]> {
  const { data, error } = await crmDb().rpc("company_directory", { p_company_id: companyId });
  if (error) fail(error);
  return (data ?? []) as { user_id: string; full_name: string | null; email: string | null }[];
}
