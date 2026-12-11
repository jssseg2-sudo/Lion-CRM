import type { LucideIcon } from "lucide-react";

export type ModuleStatus = "available" | "planned";

/** Contrato que todo módulo do Lion CRM exporta em `src/modules/<id>/module.ts`. */
export type CrmModule = {
  id: string;
  /** Rota da tela principal do módulo. */
  path: string;
  label: string;
  /** Título exibido no cabeçalho da página. */
  title: string;
  icon: LucideIcon;
  status: ModuleStatus;
  /** Fase do ROADMAP em que o módulo é entregue. */
  phase: string;
  /** Documento do módulo (relativo à raiz do repositório). */
  doc: string;
  summary: string;
  /** Página larga (ocupa toda a largura útil, ex.: Kanban). Padrão: conteúdo até max-w-7xl. */
  wide?: boolean;
};
