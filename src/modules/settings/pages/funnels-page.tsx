import { Lock } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { EmptyState } from "@/components/feedback/states";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { useCompany } from "@/core/auth/company-context";
import { CardRoleTypes, SequenceRules } from "@/modules/sales-pipeline/components/card-settings";
import { usePipelines } from "@/modules/sales-pipeline/hooks/use-funnels";
import { FunnelsTab } from "@/modules/sales-pipeline/pages/funnels-admin-page";
import { PipelineSettingsPage } from "@/modules/sales-pipeline/pages/pipeline-settings-page";

/**
 * Fluxos do funil: o que antes ficava espalhado (Funis e colunas, Regras,
 * Sequência e Papéis do card) em um endereço só. O gerente vê Funis (só os
 * dias para "parada") e Regras; o administrador vê tudo.
 */
export function FunnelsSettingsPage() {
  const { current } = useCompany();
  const role = current.commercial_role;
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (role !== "admin" && role !== "manager") {
    return (
      <EmptyState icon={Lock} title="Só gerentes e administradores configuram o funil"
        description="Peça a um gerente ou administrador para ajustar os funis, as regras ou os papéis." />
    );
  }

  const isAdmin = role === "admin";
  const tab = pathname.endsWith("/regras") ? "regras"
    : pathname.endsWith("/sequencia") ? "sequencia"
      : pathname.endsWith("/papeis") ? "papeis" : "funis";
  const go = (value: string) => navigate(value === "funis" ? "/configuracoes/fluxos" : `/configuracoes/fluxos/${value}`);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="font-heading text-lg font-semibold">Fluxos do funil</h3>
        <p className="text-sm text-muted-foreground">Os funis, as colunas e as regras que valem para toda a equipe.</p>
      </div>
      <Tabs value={tab} onValueChange={(value) => go(String(value))}>
        <TabsList>
          <TabsTab value="funis">Funis e colunas</TabsTab>
          <TabsTab value="regras">Regras</TabsTab>
          {isAdmin ? <TabsTab value="sequencia">Sequência</TabsTab> : null}
          {isAdmin ? <TabsTab value="papeis">Papéis do card</TabsTab> : null}
        </TabsList>
        <TabsPanel value="funis"><FunnelsTab /></TabsPanel>
        <TabsPanel value="regras"><PipelineSettingsPage /></TabsPanel>
        {isAdmin ? <TabsPanel value="sequencia"><SequenceSection /></TabsPanel> : null}
        {isAdmin ? <TabsPanel value="papeis"><CardRoleTypes companyId={current.company_id} /></TabsPanel> : null}
      </Tabs>
    </div>
  );
}

function SequenceSection() {
  const pipelines = usePipelines();
  return <SequenceRules pipelines={pipelines.data ?? []} />;
}
