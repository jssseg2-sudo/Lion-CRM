import { LayoutDashboard } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const overviewModule: CrmModule = {
  id: "overview",
  path: "/",
  label: "Visão geral",
  title: "Visão geral",
  icon: LayoutDashboard,
  status: "available",
  phase: "Fase 02",
  doc: "ARCHITECTURE.md",
  summary: "Boas-vindas e atalhos. Os indicadores comerciais chegam na Fase 07, com dados reais.",
};
