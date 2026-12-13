/** Períodos prontos dos Relatórios (sem banco, sem React). */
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
