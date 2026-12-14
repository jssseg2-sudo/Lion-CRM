/**
 * Regras de tela do Calendário (sem React): visão inicial, períodos, grade do mês,
 * agrupamento por dia e quem pode o quê na interface. Dias são sempre "YYYY-MM-DD"
 * de Fortaleza.
 */
import { DATE_MAX, DATE_MIN, INVALID_DATE, fromFortalezaInput, toFortalezaInput } from "../../../lib/datetime.ts";
import { fortalezaDay, isActivityOverdue } from "../domain/calendar.ts";
import type { CalendarActivity } from "../types.ts";

export const CALENDAR_VIEWS = ["mes", "semana", "dia", "agenda"] as const;
export type CalendarViewId = (typeof CALENDAR_VIEWS)[number];
export const VIEW_LABEL: Record<CalendarViewId, string> = { mes: "Mês", semana: "Semana", dia: "Dia", agenda: "Agenda" };

/** Até esta largura a tela é tratada como celular. */
export const MOBILE_MAX_WIDTH = 768;
export const MOBILE_QUERY = `(max-width: ${MOBILE_MAX_WIDTH}px)`;
/** Quantos dias a Agenda mostra de cada vez. */
export const AGENDA_STEP = 30;

/** Sem escolha na URL: celular abre a Agenda, computador abre o Mês. */
export function defaultView(isMobile: boolean): CalendarViewId {
  return isMobile ? "agenda" : "mes";
}

export function initialView(width: number): CalendarViewId {
  return defaultView(width <= MOBILE_MAX_WIDTH);
}

export function parseView(value: string | null): CalendarViewId | null {
  return (CALENDAR_VIEWS as readonly string[]).includes(value ?? "") ? (value as CalendarViewId) : null;
}

const toUtc = (day: string) => new Date(`${day}T12:00:00Z`);
const fromUtc = (date: Date) => date.toISOString().slice(0, 10);

/** Mantém o dia dentro da faixa aceita (navegar além do fim não sai dela). */
export function clampDay(day: string) {
  if (day < DATE_MIN) return DATE_MIN;
  return day > DATE_MAX ? DATE_MAX : day;
}

/** Dia válido vindo da URL e dentro da faixa, ou null (a tela volta para hoje). */
export function parseDay(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || clampDay(value) !== value) return null;
  const date = toUtc(value);
  return !Number.isNaN(date.getTime()) && fromUtc(date) === value ? value : null;
}

export function addDays(day: string, amount: number) {
  const date = toUtc(day);
  date.setUTCDate(date.getUTCDate() + amount);
  return fromUtc(date);
}

/** Soma meses sem "pular" mês: 31/01 + 1 = 28/02. */
export function addMonths(day: string, amount: number) {
  const date = toUtc(day);
  const wanted = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + amount);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 12)).getUTCDate();
  date.setUTCDate(Math.min(wanted, last));
  return fromUtc(date);
}

/** Semana brasileira: começa no domingo. */
export function startOfWeek(day: string) {
  return addDays(day, -toUtc(day).getUTCDay());
}

export function weekDays(day: string) {
  const start = startOfWeek(day);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Semanas completas que cobrem o mês do dia (inclui sobras do mês anterior e do seguinte). */
export function monthWeeks(day: string) {
  const first = `${day.slice(0, 7)}-01`;
  const next = addMonths(first, 1);
  const weeks: string[][] = [];
  for (let start = startOfWeek(first); start < next; start = addDays(start, 7)) weeks.push(weekDays(start));
  return weeks;
}

/** Dias consultados no banco para a visão aberta. */
export function periodFor(view: CalendarViewId, anchor: string, today: string, agendaDays = AGENDA_STEP) {
  if (view === "agenda") return { from: today, to: addDays(today, agendaDays - 1) };
  if (view === "dia") return { from: anchor, to: anchor };
  if (view === "semana") {
    const days = weekDays(anchor);
    return { from: days[0], to: days[6] };
  }
  const weeks = monthWeeks(anchor);
  return { from: weeks[0][0], to: weeks[weeks.length - 1][6] };
}

/** Botões "anterior" e "próximo". */
export function shiftAnchor(view: CalendarViewId, anchor: string, direction: -1 | 1) {
  if (view === "mes") return addMonths(anchor, direction);
  return addDays(anchor, view === "semana" ? 7 * direction : direction);
}

const format = (day: string, options: Intl.DateTimeFormatOptions) => {
  const date = toUtc(day);
  return Number.isNaN(date.getTime()) ? INVALID_DATE : new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(date);
};
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "segunda-feira, 14 de dezembro" */
export const longDayLabel = (day: string) => capitalize(format(day, { weekday: "long", day: "numeric", month: "long" }));
/** "14/12" */
export const shortDayLabel = (day: string) => format(day, { day: "2-digit", month: "2-digit" });
export const weekdayShort = (day: string) => capitalize(format(day, { weekday: "short" }).replace(".", ""));

/** "Hoje", "Amanhã" ou o dia por extenso. */
export function agendaDayLabel(day: string, today: string) {
  if (day === today) return `Hoje · ${longDayLabel(day)}`;
  if (day === addDays(today, 1)) return `Amanhã · ${longDayLabel(day)}`;
  return longDayLabel(day);
}

export function periodTitle(view: CalendarViewId, anchor: string) {
  if (view === "mes") return capitalize(format(anchor, { month: "long", year: "numeric" }));
  if (view === "dia") return longDayLabel(anchor);
  if (view === "agenda") return "Próximos dias";
  const days = weekDays(anchor);
  return `${shortDayLabel(days[0])} a ${format(days[6], { day: "2-digit", month: "2-digit", year: "numeric" })}`;
}

/** Atividades por dia de Fortaleza, cada dia em ordem de horário. */
export function groupByDay<T extends Pick<CalendarActivity, "id" | "due_at">>(items: T[]) {
  const map = new Map<string, T[]>();
  const time = (a: T) => Date.parse(a.due_at) || 0; // data impossível não bagunça a ordem das outras
  const sorted = [...items].sort((a, b) => time(a) - time(b) || a.id.localeCompare(b.id));
  for (const item of sorted) {
    const day = fortalezaDay(item.due_at);
    const list = map.get(day);
    if (list) list.push(item);
    else map.set(day, [item]);
  }
  return map;
}

/** Lista da Agenda: só os dias do período que têm atividade, em ordem. */
export function agendaGroups<T extends Pick<CalendarActivity, "id" | "due_at">>(items: T[], from: string, to: string) {
  return [...groupByDay(items)]
    .filter(([day]) => day >= from && day <= to)
    .map(([day, list]) => ({ day, items: list }));
}

/** Bloco "Atrasadas": em aberto e de antes do primeiro dia da lista (nada se repete). */
export function overdueBlock<T extends Pick<CalendarActivity, "due_at" | "completed_at">>(items: T[], firstDay: string, now: Date) {
  return items.filter((a) => fortalezaDay(a.due_at) < firstDay && isActivityOverdue(a, now));
}

/**
 * Atividades com data impossível não caem em dia nenhum: a Agenda as lista à parte,
 * para alguém corrigir.
 */
export function invalidDateItems<T extends Pick<CalendarActivity, "id" | "due_at">>(items: T[]) {
  const found = items.filter((a) => fortalezaDay(a.due_at) === INVALID_DATE);
  return [...new Map(found.map((a) => [a.id, a])).values()];
}

export const timeOf = (dueAt: string) => toFortalezaInput(new Date(dueAt)).slice(11, 16) || "--:--";

/** Hora do card; com `day`, também o dia (bloco de atrasadas). */
export function whenLabel(dueAt: string, day?: string) {
  if (fortalezaDay(dueAt) === INVALID_DATE) return INVALID_DATE;
  return day ? `${shortDayLabel(day)} ${timeOf(dueAt)}` : timeOf(dueAt);
}

/** Arrastar para outro dia mantém o horário (de Fortaleza). */
export function moveToDay(dueAt: string, day: string) {
  const time = timeOf(dueAt);
  return fromFortalezaInput(`${day}T${time === "--:--" ? "09:00" : time}`);
}

/** Data sugerida ao criar num dia: 09:00; se for hoje e já passou, a próxima hora cheia. */
export function suggestedDueInput(day: string, now: Date) {
  const current = toFortalezaInput(now);
  const nine = `${day}T09:00`;
  if (day !== current.slice(0, 10) || nine > current) return nine;
  const hour = Math.min(Number(current.slice(11, 13)) + 1, 23);
  return `${day}T${String(hour).padStart(2, "0")}:00`;
}

/** Filtro por vendedor existe só para quem vê o time; para o vendedor é sempre ignorado. */
export function ownerFilterFor(seesTeam: boolean, selected: string | null) {
  return seesTeam && selected ? selected : null;
}

/**
 * O que a tela oferece numa tarefa. Concluída de um negócio que passou para outra pessoa
 * (D38): o antigo vendedor só olha, o banco recusa o resto. O sinal na tela é a
 * oportunidade sem título, porque ele deixou de enxergá-la.
 */
export function taskActions(
  a: Pick<CalendarActivity, "completed_at" | "opportunity_id" | "opportunity_title">,
  seesTeam: boolean,
) {
  const done = a.completed_at !== null;
  const locked = done && !seesTeam && a.opportunity_id !== null && a.opportunity_title === null;
  return { complete: !done, reschedule: !done, drag: !done, reopen: done && !locked, edit: !locked };
}

/** Troca uma atividade na lista guardada sem perder o `hasMore` das atrasadas. */
export function patchList<T extends { id: string }>(list: T[] & { hasMore?: true }, id: string, patch: Partial<T>) {
  const next: T[] & { hasMore?: true } = list.map((a) => (a.id === id ? { ...a, ...patch } : a));
  if (list.hasMore) next.hasMore = true;
  return next;
}

export function ownerLabel(a: Pick<CalendarActivity, "owner_id" | "owner_name">) {
  if (!a.owner_id) return "Sem responsável";
  return a.owner_name ?? "Vendedor sem nome";
}

export const HIDDEN_CLIENT = "Cliente não disponível para você";
export const HIDDEN_OPPORTUNITY = "Oportunidade não disponível para você";

/** Linha curta do card: cliente e, se houver, a oportunidade e o funil dela. */
export function contextLine(a: Pick<CalendarActivity, "client_id" | "client_name" | "opportunity_id" | "opportunity_title"> & { pipeline_name?: string | null }) {
  const parts = [a.client_name ?? (a.client_id ? HIDDEN_CLIENT : "Sem cliente")];
  if (a.opportunity_id) parts.push(a.opportunity_title ?? HIDDEN_OPPORTUNITY);
  if (a.pipeline_name) parts.push(`Funil ${a.pipeline_name}`);
  return parts.join(" · ");
}
