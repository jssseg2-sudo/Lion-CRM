/**
 * Regras puras do funil de vendas (sem banco, sem React): testáveis com
 * `node --test`. Datas sempre comparadas em UTC; exibição em Fortaleza.
 */
import { onlyDigits } from "../../../lib/brazil.ts";
import { fortalezaDayBoundary } from "../../../lib/datetime.ts";

export { formatPhone, onlyDigits, telHref } from "../../../lib/brazil.ts";
import type { CompanySettings, Opportunity, PipelineStage } from "../types.ts";
import { responsibleOf } from "./card.ts";

/** Dias sem movimentação para considerar a oportunidade parada (padrão confirmado em 11/12; ficará ajustável por empresa, ver FUTURE). */
export const STALLED_DAYS = 7;

/** Etapas em que a proposta está pendente (em elaboração ou aguardando resposta). */
export const PROPOSAL_STAGE_KEYS = ["proposal_drafting", "proposal_sent"] as const;

/**
 * Regras do funil que o admin ajusta por empresa (crm.company_settings).
 * Sem linha no banco valem as constantes acima (decisão D16).
 */
export type PipelineRules = {
  /** Dias sem mudar de etapa para a oportunidade aberta contar como parada. */
  stalledDays: number;
  /** stage_key das etapas que contam como "proposta pendente". */
  proposalStageKeys: readonly string[];
};

export const DEFAULT_PIPELINE_RULES: PipelineRules = {
  stalledDays: STALLED_DAYS,
  proposalStageKeys: PROPOSAL_STAGE_KEYS,
};

/**
 * Regras usadas por um funil: as da empresa (company_settings ou o padrão do app) e,
 * se o funil tiver os próprios "dias para parada", esses dias.
 */
export function rulesFromSettings(
  settings: CompanySettings | null | undefined, pipeline?: { stalled_days: number | null } | null,
): PipelineRules {
  const company = companyRules(settings);
  const own = Number(pipeline?.stalled_days);
  return Number.isInteger(own) && own >= 1 ? { ...company, stalledDays: own } : company;
}

function companyRules(settings: CompanySettings | null | undefined): PipelineRules {
  if (!settings) return DEFAULT_PIPELINE_RULES;
  const days = Number(settings.stalled_days);
  return {
    stalledDays: Number.isInteger(days) && days >= 1 ? days : STALLED_DAYS,
    proposalStageKeys: Array.isArray(settings.proposal_stage_keys) ? settings.proposal_stage_keys : PROPOSAL_STAGE_KEYS,
  };
}

/** Limites aceitos pelo banco para "dias para parada". */
export const STALLED_DAYS_MIN = 1;
export const STALLED_DAYS_MAX = 365;

/** Valida o que o admin digitou na tela de configurações. Devolve a mensagem ou null. */
export function validateStalledDays(value: number) {
  return Number.isInteger(value) && value >= STALLED_DAYS_MIN && value <= STALLED_DAYS_MAX
    ? null
    : `Informe um número inteiro de ${STALLED_DAYS_MIN} a ${STALLED_DAYS_MAX} dias.`;
}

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

export function isStalled(o: Opportunity, byId: StageIndex, now: Date, rules: PipelineRules = DEFAULT_PIPELINE_RULES) {
  return isOpenIn(o, byId) && daysSince(o.last_movement_at, now) >= rules.stalledDays;
}

export function isOverdue(o: Opportunity, byId: StageIndex, now: Date) {
  return isOpenIn(o, byId) && o.next_activity_at !== null && new Date(o.next_activity_at).getTime() < now.getTime();
}

export function isProposalPending(o: Opportunity, byId: StageIndex, rules: PipelineRules = DEFAULT_PIPELINE_RULES) {
  const key = byId.get(o.stage_id)?.stage_key;
  return key !== null && key !== undefined && rules.proposalStageKeys.includes(key);
}

// ---------------------------------------------------------------------------
// Filtros
// ---------------------------------------------------------------------------
export type PipelineFocus = "all" | "stalled" | "overdue" | "proposals" | "lost";

export type FocusOption = { value: PipelineFocus; label: string; hint: string };

/** Opções do foco rápido; o texto de "Paradas" acompanha os dias configurados. */
export function focusOptions(rules: PipelineRules = DEFAULT_PIPELINE_RULES): FocusOption[] {
  return [
    { value: "all", label: "Todas", hint: "Todas as oportunidades" },
    { value: "stalled", label: "Paradas", hint: `Sem movimentação há ${rules.stalledDays} dias ou mais` },
    { value: "overdue", label: "Atrasadas", hint: "Próxima atividade vencida" },
    { value: "proposals", label: "Propostas pendentes", hint: "Em elaboração ou aguardando resposta" },
    { value: "lost", label: "Perdidas", hint: "Vendas perdidas e seus motivos" },
  ];
}

/** Opções com as regras padrão (use focusOptions(rules) para as da empresa). */
export const FOCUS_OPTIONS: FocusOption[] = focusOptions();

export function focusOf(value: PipelineFocus, rules: PipelineRules = DEFAULT_PIPELINE_RULES) {
  const options = focusOptions(rules);
  return options.find((f) => f.value === value) ?? options[0];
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

export function filterOpportunities(
  list: Opportunity[], f: PipelineFilters, stages: PipelineStage[], currentUserId: string, now: Date,
  rules: PipelineRules = DEFAULT_PIPELINE_RULES,
) {
  const byId = stageIndex(stages);
  return list.filter((o) => {
    // "Responsável" é o do funil que está na tela.
    const responsible = responsibleOf(o);
    if (f.owner === "mine" && responsible !== currentUserId) return false;
    if (f.owner === "none" && responsible !== null) return false;
    if (!["all", "mine", "none"].includes(f.owner) && responsible !== f.owner) return false;
    if (f.sourceId !== "all" && o.lead_source_id !== f.sourceId) return false;
    if (!inPeriod(o, f.from, f.to)) return false;
    if (f.focus === "stalled" && !isStalled(o, byId, now, rules)) return false;
    if (f.focus === "overdue" && !isOverdue(o, byId, now)) return false;
    if (f.focus === "proposals" && !isProposalPending(o, byId, rules)) return false;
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

export function computeStats(
  list: Opportunity[], stages: PipelineStage[], now: Date, rules: PipelineRules = DEFAULT_PIPELINE_RULES,
): PipelineStats {
  const byId = stageIndex(stages);
  const s: PipelineStats = { openCount: 0, openValue: 0, wonCount: 0, wonValue: 0, lostCount: 0, conversionRate: null, stalledCount: 0, overdueCount: 0 };
  for (const o of list) {
    const type = byId.get(o.stage_id)?.stage_type;
    if (type === "open") {
      s.openCount += 1;
      s.openValue += money(o.estimated_value);
      if (isStalled(o, byId, now, rules)) s.stalledCount += 1;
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
