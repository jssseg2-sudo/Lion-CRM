import { BarChart3 } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const reportsModule: CrmModule = {
  id: "reports",
  path: "/relatorios",
  label: "Relatórios",
  title: "Relatórios",
  icon: BarChart3,
  status: "available",
  phase: "Fase 07",
  doc: "docs/modules/REPORTS.md",
  summary: "Indicadores com dados reais do banco, por semana e mês, e planilhas CSV para o Excel.",
};
