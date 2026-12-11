import { BarChart3 } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const reportsModule: CrmModule = {
  id: "reports",
  path: "/relatorios",
  label: "Relatórios",
  title: "Relatórios",
  icon: BarChart3,
  status: "planned",
  phase: "Fase 07",
  doc: "docs/modules/REPORTS.md",
  summary: "Exportação CSV, relatórios semanais e mensais e indicadores com dados reais do banco.",
};
