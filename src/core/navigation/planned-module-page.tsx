import { Construction } from "lucide-react";
import { EmptyState } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import type { CrmModule } from "./module-types";

/**
 * Página de um módulo ainda não implementado. Não simula dados nem exibe
 * botões sem ação: apenas informa o que vem e em qual fase.
 */
export function PlannedModulePage({ module }: { module: CrmModule }) {
  return (
    <EmptyState
      icon={Construction}
      title={`${module.label} em preparação`}
      description={
        <>
          <p>{module.summary}</p>
          <p className="mt-3"><Badge variant="highlight">Entrega prevista: {module.phase}</Badge></p>
        </>
      }
    />
  );
}
