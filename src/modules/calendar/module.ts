import { CalendarDays } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const calendarModule: CrmModule = {
  id: "calendar",
  path: "/calendario",
  label: "Calendário",
  title: "Calendário",
  icon: CalendarDays,
  status: "available",
  wide: true,
  phase: "Fase 06",
  doc: "docs/modules/CALENDAR.md",
  summary: "Atividades comerciais em visão mensal, semanal e diária, com cores por tipo e responsável.",
};
