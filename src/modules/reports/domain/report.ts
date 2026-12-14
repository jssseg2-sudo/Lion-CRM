/** Períodos prontos dos Relatórios (sem banco, sem React). */
import { dateFieldError } from "../../../lib/datetime.ts";
import { addDays, addMonths, startOfWeek } from "../../calendar/components/view-logic.ts";

export type ReportPreset = "week" | "month" | "last_month";

/**
 * De qual dia até qual dia vai cada período. `today` é o dia de hoje em Fortaleza
 * ("YYYY-MM-DD"). A semana vai de domingo a sábado, como no Calendário.
 */
export function reportPeriod(preset: ReportPreset, today: string): { from: string; to: string } {
  if (preset === "week") {
    const from = startOfWeek(today);
    return { from, to: addDays(from, 6) };
  }
  const first = `${today.slice(0, 7)}-01`;
  const from = preset === "month" ? first : addMonths(first, -1);
  return { from, to: addDays(addMonths(from, 1), -1) };
}

/** Conversão de 0 a 1 como "67%"; sem nenhum ganho ou perda, traço. */
export function formatRate(rate: number | null) {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

/** Erro das datas escolhidas, ou null quando dá para buscar. */
export function customPeriodError(from: string, to: string) {
  if (!from || !to) return "Informe as duas datas.";
  const invalid = dateFieldError(from) ?? dateFieldError(to);
  if (invalid) return invalid;
  return from > to ? "O fim do período é anterior ao início." : null;
}
