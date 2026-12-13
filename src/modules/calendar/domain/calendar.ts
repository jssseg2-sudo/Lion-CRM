/** Regras puras do Calendário: período e dia em Fortaleza, atraso e validação das edições. */
import { ACTIVITY_TYPES, type ActivityType } from "../../../core/shared/activities.ts";
import { DATE_RANGE_MESSAGE, INVALID_DATE, fortalezaDayBoundary, isDateInRange, toFortalezaInput } from "../../../lib/datetime.ts";
import type { ActivityEdit } from "../types.ts";

export const TITLE_MIN = 2; // mesmos limites da coluna title no banco
export const TITLE_MAX = 200;
export const DESCRIPTION_MAX = 10000;

/** Dado inválido digitado ou montado pela tela (mensagem pronta para mostrar). */
export class CalendarInputError extends Error {}

/** Confere "YYYY-MM-DD" e recusa datas que não existem (ex.: 30 de fevereiro). */
function assertDay(day: string) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(`${day}T00:00:00Z`))
    && new Date(`${day}T00:00:00Z`).toISOString().startsWith(day);
  if (!ok) throw new CalendarInputError("Data inválida.");
}

/**
 * Dias de Fortaleza → intervalo em UTC para a consulta: due_at >= start e due_at < end.
 * O fim é o começo do dia seguinte, assim nada escapa no último milissegundo do dia.
 */
export function periodBounds(from: string, to: string) {
  assertDay(from);
  assertDay(to);
  if (from > to) throw new CalendarInputError("O fim do período é anterior ao início.");
  const end = fortalezaDayBoundary(to, "start");
  end.setUTCDate(end.getUTCDate() + 1);
  return { start: fortalezaDayBoundary(from, "start").toISOString(), end: end.toISOString() };
}

/** Teto da consulta de atrasadas antigas: o começo do dia `before`, nunca depois de agora. */
export function overdueLimit(before: string, now: Date = new Date()) {
  assertDay(before);
  const start = fortalezaDayBoundary(before, "start");
  return (start < now ? start : now).toISOString();
}

/** Dia ("YYYY-MM-DD") em que a atividade cai em Fortaleza. */
export function fortalezaDay(dueAt: string) {
  return toFortalezaInput(new Date(dueAt)).slice(0, 10) || INVALID_DATE;
}

/** Atrasada = data já passou e não foi concluída. */
export function isActivityOverdue(a: { due_at: string; completed_at: string | null }, now: Date = new Date()) {
  return a.completed_at === null && new Date(a.due_at).getTime() < now.getTime();
}

/** Exige data com fuso (Z ou -03:00): sem ele, o banco leria o horário como UTC. */
export function parseDueAt(value: string) {
  const withZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value);
  if (!withZone || Number.isNaN(Date.parse(value))) throw new CalendarInputError("Data e hora inválidas.");
  assertDay(value.slice(0, 10));
  if (!isDateInRange(value)) throw new CalendarInputError(DATE_RANGE_MESSAGE);
  return new Date(value).toISOString();
}

/** Valida a edição e devolve só as colunas que podem mudar (nunca responsável, empresa ou vínculo). */
export function toActivityPatch(edit: ActivityEdit) {
  const patch: { title?: string; activity_type?: ActivityType; description?: string | null } = {};
  if (edit.title !== undefined) {
    const title = edit.title.trim();
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
      throw new CalendarInputError(`O título precisa ter de ${TITLE_MIN} a ${TITLE_MAX} caracteres.`);
    }
    patch.title = title;
  }
  if (edit.type !== undefined) {
    if (!ACTIVITY_TYPES.includes(edit.type)) throw new CalendarInputError("Tipo de atividade inválido.");
    patch.activity_type = edit.type;
  }
  if (edit.description !== undefined) {
    const description = edit.description?.trim() || null;
    if (description && description.length > DESCRIPTION_MAX) {
      throw new CalendarInputError(`A descrição pode ter até ${DESCRIPTION_MAX} caracteres.`);
    }
    patch.description = description;
  }
  if (Object.keys(patch).length === 0) throw new CalendarInputError("Nada para alterar.");
  return patch;
}
