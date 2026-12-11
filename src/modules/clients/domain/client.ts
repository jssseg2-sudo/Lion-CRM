/**
 * Regras puras do cadastro de clientes (sem banco, sem React).
 * O banco repete as regras críticas (formato, CPF/CNPJ, unicidade do
 * documento); aqui elas viram mensagens amigáveis antes de salvar.
 */
import { isValidCnpj, isValidCpf, isValidUf, normalizeDocument, onlyDigits } from "../../../lib/brazil.ts";
import type { Client, ClientType, DuplicateReason } from "../types.ts";

export type ClientFormValues = {
  client_type: ClientType;
  name: string;
  document: string;
  phone: string;
  whatsapp: string;
  email: string;
  postal_code: string;
  street: string;
  street_number: string;
  district: string;
  city: string;
  state: string;
  lead_source_id: string;
  notes: string;
};

export type ClientField = keyof ClientFormValues;

/** Dados prontos para gravar em crm.clients (vazios viram NULL; só dígitos nos campos numéricos). */
export type ClientPayload = Omit<Client,
  "id" | "company_id" | "created_by" | "created_at" | "updated_at" | "archived_at">;

export const EMPTY_CLIENT_FORM: ClientFormValues = {
  client_type: "pf", name: "", document: "", phone: "", whatsapp: "", email: "", postal_code: "",
  street: "", street_number: "", district: "", city: "", state: "", lead_source_id: "", notes: "",
};

export const CLIENT_TYPE_LABEL: Record<ClientType, string> = { pf: "Pessoa física", pj: "Pessoa jurídica" };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LIMITS: Partial<Record<ClientField, number>> = {
  street: 200, street_number: 20, district: 120, city: 120, notes: 5000,
};

const text = (v: string) => {
  const t = v.trim().replace(/\s+/g, " ");
  return t === "" ? null : t;
};
const digits = (v: string) => {
  const d = onlyDigits(v);
  return d === "" ? null : d;
};

export function toPayload(v: ClientFormValues): ClientPayload {
  const notes = v.notes.trim();
  return {
    client_type: v.client_type,
    name: v.name.trim().replace(/\s+/g, " "),
    document: normalizeDocument(v.document, v.client_type) || null,
    phone: digits(v.phone),
    whatsapp: digits(v.whatsapp),
    email: text(v.email)?.toLowerCase() ?? null,
    postal_code: digits(v.postal_code),
    street: text(v.street),
    street_number: text(v.street_number),
    district: text(v.district),
    city: text(v.city),
    state: text(v.state)?.toUpperCase() ?? null,
    lead_source_id: v.lead_source_id || null,
    notes: notes === "" ? null : notes,
  };
}

export function fromClient(c: Client): ClientFormValues {
  return {
    client_type: c.client_type,
    name: c.name,
    document: c.document ?? "",
    phone: c.phone ?? "",
    whatsapp: c.whatsapp ?? "",
    email: c.email ?? "",
    postal_code: c.postal_code ?? "",
    street: c.street ?? "",
    street_number: c.street_number ?? "",
    district: c.district ?? "",
    city: c.city ?? "",
    state: c.state ?? "",
    lead_source_id: c.lead_source_id ?? "",
    notes: c.notes ?? "",
  };
}

export function validateClient(v: ClientFormValues) {
  const p = toPayload(v);
  const errors: Partial<Record<ClientField, string>> = {};

  if (p.name.length < 2) errors.name = v.client_type === "pj" ? "Informe a razão social (mínimo 2 letras)." : "Informe o nome completo (mínimo 2 letras).";
  else if (p.name.length > 200) errors.name = "Máximo de 200 caracteres.";

  if (p.document) {
    if (v.client_type === "pf" && !isValidCpf(p.document)) errors.document = "CPF inválido. Confira os 11 dígitos.";
    if (v.client_type === "pj" && !isValidCnpj(p.document)) errors.document = "CNPJ inválido. Confira as 14 posições (números ou letras).";
  }
  for (const f of ["phone", "whatsapp"] as const) {
    const d = p[f];
    if (d && (d.length < 10 || d.length > 13)) errors[f] = "Use DDD + número (10 a 13 dígitos).";
  }
  if (p.email && !EMAIL_RE.test(p.email)) errors.email = "E-mail inválido.";
  if (p.postal_code && p.postal_code.length !== 8) errors.postal_code = "O CEP tem 8 dígitos.";
  if (p.state && !isValidUf(p.state)) errors.state = "Escolha uma UF válida.";

  for (const [field, max] of Object.entries(LIMITS) as [ClientField, number][]) {
    const value = p[field as keyof ClientPayload];
    if (typeof value === "string" && value.length > max) errors[field] = `Máximo de ${max} caracteres.`;
  }

  return { errors, payload: p, valid: Object.keys(errors).length === 0 };
}

// --- Duplicidade ---------------------------------------------------------------
export const DUPLICATE_REASON_LABEL: Record<DuplicateReason, string> = {
  document: "mesmo CPF/CNPJ",
  phone: "mesmo telefone/WhatsApp",
  email: "mesmo e-mail",
  name: "mesmo nome",
};

/** Documento igual a um cliente ativo bloqueia; os demais motivos só avisam. */
export function isBlockingDuplicate(d: { reasons: DuplicateReason[]; archived_at: string | null }) {
  return d.reasons.includes("document") && d.archived_at === null;
}

export function duplicateSummary(reasons: DuplicateReason[]) {
  return reasons.map((r) => DUPLICATE_REASON_LABEL[r]).join(", ");
}

/** Só vale consultar duplicidade quando algum dado identificador está minimamente preenchido. */
export function duplicateQuery(p: ClientPayload) {
  const q = {
    document: p.document && (p.document.length === 11 || p.document.length === 14) ? p.document : null,
    phone: p.phone && p.phone.length >= 10 ? p.phone : null,
    whatsapp: p.whatsapp && p.whatsapp.length >= 10 ? p.whatsapp : null,
    email: p.email && EMAIL_RE.test(p.email) ? p.email : null,
    name: p.name.length >= 3 ? p.name : null,
  };
  return Object.values(q).some(Boolean) ? q : null;
}

// --- Pesquisa e endereço ----------------------------------------------------------
/**
 * Remove caracteres que quebram o filtro or() do PostgREST (vírgula,
 * parênteses, aspas, curingas). O ponto é seguro no valor e fica, para
 * pesquisar e-mails e nomes como "J.S. Engenharia".
 */
export function sanitizeSearch(query: string) {
  return query.replace(/[%,()*"\\:_]/g, " ").replace(/\s+/g, " ").trim();
}

export function formatAddress(c: Pick<Client, "street" | "street_number" | "district" | "city" | "state">) {
  const line1 = [c.street, c.street_number].filter(Boolean).join(", ");
  const place = [c.city, c.state].filter(Boolean).join("/");
  return [line1, c.district, place].filter(Boolean).join(" · ");
}

// --- Histórico ---------------------------------------------------------------------
export const CLIENT_FIELD_LABEL: Record<string, string> = {
  client_type: "tipo", name: "nome", document: "CPF/CNPJ", phone: "telefone", whatsapp: "WhatsApp",
  email: "e-mail", postal_code: "CEP", street: "endereço", street_number: "número", district: "bairro",
  city: "cidade", state: "UF", lead_source_id: "origem", notes: "observações", archived_at: "arquivamento",
};

export function clientChangesLabel(changes: Record<string, unknown>) {
  const labels = Object.keys(changes)
    .filter((k) => k in CLIENT_FIELD_LABEL && k !== "archived_at")
    .map((k) => CLIENT_FIELD_LABEL[k]);
  return labels.length ? `Alterou ${labels.join(", ")}` : null;
}

const SUBJECT: Record<string, { name: string; fem: boolean }> = {
  client: { name: "Cliente", fem: false },
  opportunity: { name: "Oportunidade", fem: true },
  note: { name: "Observação", fem: true },
};

/** Ação do histórico em texto, incluindo restauração (archived_at volta a NULL). */
export function auditActionLabel(e: { entity_type: string; action: string; changes: Record<string, { old: unknown; new: unknown }> }) {
  const { name, fem } = SUBJECT[e.entity_type] ?? { name: "Registro", fem: false };
  const g = (word: string) => `${name} ${word}${fem ? "a" : "o"}`;
  if (e.action === "stage_changed") return "Mudança de etapa";
  if (e.action === "owner_changed") return "Responsável alterado";
  if (e.action === "created") return g("criad");
  if (e.action === "deleted") return g("excluíd");
  if (e.action === "archived") return g("arquivad");
  const arch = e.changes?.archived_at;
  if (arch && arch.old && !arch.new) return g("restaurad");
  return g("atualizad");
}
