/**
 * Regras puras do funil de vendas (sem banco, sem React): testáveis com
 * `node --test`. Datas sempre comparadas em UTC; exibição em Fortaleza.
 */
import { fortalezaDayBoundary } from "../../../lib/datetime.ts";
import type { Opportunity, PipelineStage } from "../types.ts";

/** Dias sem movimentação para considerar a oportunidade parada (a confirmar com o responsável). */
export const STALLED_DAYS = 7;

/** Etapas em que a proposta está pendente (em elaboração ou aguardando resposta). */
export const PROPOSAL_STAGE_KEYS = ["proposal_drafting", "proposal_sent"] as const;

const DAY_MS = 86_400_000;

type StageIndex = Map<string, PipelineStage>;

export function stageIndex(stages: PipelineStage[]): StageIndex {
  return new Map(stages.map((s) => [s.id, s]));
}

export function daysSince(iso: string, now: Date) {
  return Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS);
}

function isOpenIn(o: Opportunity, byId: StageIndex) {
  return byId.get(o.stage_id)?.stage_type === "open";
}

export function isStalled(o: Opportunity, byId: StageIndex, now: Date) {
  return isOpenIn(o, byId) && daysSince(o.last_movement_at, now) >= STALLED_DAYS;
}

export function isOverdue(o: Opportunity, byId: StageIndex, now: Date) {
  return isOpenIn(o, byId) && o.next_activity_at !== null && new Date(o.next_activity_at).getTime() < now.getTime();
}

export function isProposalPending(o: Opportunity, byId: StageIndex) {
  const key = byId.get(o.stage_id)?.stage_key;
  return key !== null && key !== undefined && (PROPOSAL_STAGE_KEYS as readonly string[]).includes(key);
}

// ---------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------
export type PipelineFocus = "all" | "stalled" | "overdue" | "proposals" | "lost";

export const FOCUS_OPTIONS: { value: PipelineFocus; label: string; hint: string }[] = [
  { value: "all", label: "Todas", hint: "Todas as oportunidades" },
  { value: "stalled", label: "Paradas", hint: `Sem movimentação há ${STALLED_DAYS} dias ou mais` },
  { value: "overdue", label: "Atrasadas", hint: "Próxima atividade vencida" },
  { value: "proposals", label: "Propostas pendentes", hint: "Em elaboração ou aguardando resposta" },
  { value: "lost", label: "Perdidas", hint: "Vendas perdidas e seus motivos" },
];

export function focusOf(value: PipelineFocus) {
  return FOCUS_OPTIONS.find((f) => f.value === value) ?? FOCUS_OPTIONS[0];
}

export type PipelineFilters = {
  search: string;
  /** "all" | "mine" | "none" (sem responsável) | user_id */
  owner: string;
  sourceId: string;
  focus: PipelineFocus;
  /** Data de entrada (YYYY-MM-DD, inclusive), dia civil em Fortaleza. */
  from: string | null;
  to: string | null;
};

export const EMPTY_FILTERS: PipelineFilters = { search: "", owner: "all", sourceId: "all", focus: "all", from: null, to: null };

export function hasActiveFilters(f: PipelineFilters) {
  return f.search.trim() !== "" || f.owner !== "all" || f.sourceId !== "all" || f.focus !== "all" || Boolean(f.from) || Boolean(f.to);
}

export function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function onlyDigits(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

function matchesSearch(o: Opportunity, query: string) {
  const text = normalizeSearch(query);
  if (!text) return true;
  const haystack = normalizeSearch([o.client.name, o.title, o.client.city, o.project_type].filter(Boolean).join(" "));
  if (haystack.includes(text)) return true;
  const digits = onlyDigits(query);
  return digits.length >= 4 && [o.client.phone, o.client.whatsapp].some((p) => onlyDigits(p).includes(digits));
}

function inPeriod(o: Opportunity, from: string | null, to: string | null) {
  const created = new Date(o.created_at).getTime();
  if (from && created < fortalezaDayBoundary(from, "start").getTime()) return false;
  if (to && created > fortalezaDayBoundary(to, "end").getTime()) return false;
  return true;
}

export function filterOpportunities(list: Opportunity[], f: PipelineFilters, stages: PipelineStage[], currentUserId: string, now: Date) {
  const byId = stageIndex(stages);
  return list.filter((o) => {
    if (f.owner === "mine" && o.owner_id !== currentUserId) return false;
    if (f.owner === "none" && o.owner_id !== null) return false;
    if (!["all", "mine", "none"].includes(f.owner) && o.owner_id !== f.owner) return false;
    if (f.sourceId !== "all" && o.lead_source_id !== f.sourceId) return false;
    if (!inPeriod(o, f.from, f.to)) return false;
    if (f.focus === "stalled" && !isStalled(o, byId, now)) return false;
    if (f.focus === "overdue" && !isOverdue(o, byId, now)) return false;
    if (f.focus === "proposals" && !isProposalPending(o, byId)) return false;
    if (f.focus === "lost" && byId.get(o.stage_id)?.stage_type !== "lost") return false;
    return matchesSearch(o, f.search);
  });
}

// ---------------------------------------------------------------------------
// Agrupamento e indicadores
// ---------------------------------------------------------------------------
export function groupByStage(list: Opportunity[], stages: PipelineStage[]) {
  const groups = new Map<string, Opportunity[]>(stages.map((s) => [s.id, []]));
  for (const o of list) groups.get(o.stage_id)?.push(o);
  for (const items of groups.values()) {
    items.sort((a, b) => new Date(b.last_movement_at).getTime() - new Date(a.last_movement_at).getTime());
  }
  return groups;
}

export type PipelineStats = {
  openCount: number;
  openValue: number;
  wonCount: number;
  wonValue: number;
  lostCount: number;
  /** ganhas / (ganhas + perdidas); null quando ainda não há nenhuma decidida. */
  conversionRate: number | null;
  stalledCount: number;
  overdueCount: number;
};

const money = (v: number | null) => (v === null || Number.isNaN(Number(v)) ? 0 : Number(v));
const round2 = (v: number) => Math.round(v * 100) / 100;

export function computeStats(list: Opportunity[], stages: PipelineStage[], now: Date): PipelineStats {
  const byId = stageIndex(stages);
  const s: PipelineStats = { openCount: 0, openValue: 0, wonCount: 0, wonValue: 0, lostCount: 0, conversionRate: null, stalledCount: 0, overdueCount: 0 };
  for (const o of list) {
    const type = byId.get(o.stage_id)?.stage_type;
    if (type === "open") {
      s.openCount += 1;
      s.openValue += money(o.estimated_value);
      if (isStalled(o, byId, now)) s.stalledCount += 1;
      if (isOverdue(o, byId, now)) s.overdueCount += 1;
    } else if (type === "won") {
      s.wonCount += 1;
      s.wonValue += money(o.estimated_value);
    } else if (type === "lost") {
      s.lostCount += 1;
    }
  }
  s.openValue = round2(s.openValue);
  s.wonValue = round2(s.wonValue);
  const decided = s.wonCount + s.lostCount;
  s.conversionRate = decided > 0 ? s.wonCount / decided : null;
  return s;
}

// ---------------------------------------------------------------------------
// Formatação e validação
// ---------------------------------------------------------------------------
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlCompact = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });

export function formatBRL(value: number | null | undefined) {
  return brl.format(money(value ?? null));
}

export function formatBRLCompact(value: number) {
  return brlCompact.format(value);
}

/** Link tel: com DDI 55, sem duplicar quando o número já vem com 55. */
export function telHref(value: string | null | undefined) {
  const d = onlyDigits(value);
  return `tel:+${d.length >= 12 && d.startsWith("55") ? d : `55${d}`}`;
}

export function formatPhone(value: string | null | undefined): string {
  const d = onlyDigits(value);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length >= 12 && d.startsWith("55")) return `+55 ${formatPhone(d.slice(2))}`;
  return d;
}

/** Converte valor digitado (pt-BR ou com ponto decimal) em número. "" → null; inválido → NaN. */
export function parseBRL(input: string): number | null {
  const raw = input.replace(/R\$|\s/g, "");
  if (!raw) return null;
  let normalized = raw;
  if (raw.includes(",")) normalized = raw.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) normalized = raw.replace(/\./g, "");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

export type NewOpportunityInput = {
  title: string;
  clientName: string;
  phone: string;
  state: string;
  value: string;
  /** true quando um cliente já cadastrado foi escolhido (nome não é exigido). */
  existingClient?: boolean;
};

export function validateNewOpportunity(input: NewOpportunityInput) {
  const errors: Partial<Record<"title" | "clientName" | "phone" | "state" | "value", string>> = {};
  const clientName = input.clientName.trim();
  const phone = onlyDigits(input.phone);
  const state = input.state.trim().toUpperCase();
  const value = parseBRL(input.value);
  const title = input.title.trim() || clientName;

  if (!input.existingClient && clientName.length < 2) errors.clientName = "Informe o nome do cliente (mínimo 2 letras).";
  if (!input.existingClient && phone && (phone.length < 10 || phone.length > 13)) errors.phone = "Telefone com DDD (10 a 13 dígitos).";
  if (!input.existingClient && state && !/^[A-Z]{2}$/.test(state)) errors.state = "Use a sigla do estado (ex.: CE).";
  if (value !== null && (Number.isNaN(value) || value < 0)) errors.value = "Valor inválido.";
  if (input.existingClient && title.length < 2) errors.title = "Informe um título para a oportunidade.";

  return { errors, values: { title, clientName, phone, state, value: value === null || Number.isNaN(value) ? null : value } };
}

export function validateLostReason(reason: string) {
  return reason.trim().length >= 3 ? null : "Informe o motivo da perda (mínimo 3 caracteres).";
}
