import { KanbanSquare } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const salesPipelineModule: CrmModule = {
  id: "sales-pipeline",
  path: "/funil",
  label: "Funil",
  title: "Funil",
  icon: KanbanSquare,
  status: "available",
  wide: true,
  phase: "Fase 03",
  doc: "docs/modules/SALES-PIPELINE.md",
  summary: "Kanban das oportunidades em um ou mais funis, arrastar e soltar, filtros, indicadores e histórico de movimentações.",
};
