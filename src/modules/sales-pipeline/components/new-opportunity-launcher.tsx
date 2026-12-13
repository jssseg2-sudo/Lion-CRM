import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/feedback/states";
import { useDirectory, useLeadSources, useStages } from "../hooks/use-pipeline";
import type { ClientMatch } from "../types";
import { NewOpportunityDialog } from "./new-opportunity-dialog";

/**
 * Diálogo de nova oportunidade autossuficiente (carrega etapas, origens e
 * responsáveis), para ser aberto de fora do funil com um cliente já escolhido.
 * Enquanto carrega, em caso de erro ou sem etapas, o diálogo explica o motivo.
 */
export function NewOpportunityLauncher({ open, onOpenChange, client, onCreated }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  client: ClientMatch;
  onCreated?: (opportunityId: string) => void;
}) {
  const stages = useStages();
  const sources = useLeadSources();
  const directory = useDirectory();
  const error = stages.error ?? sources.error ?? directory.error;

  if (stages.data && sources.data && directory.data && stages.data.length > 0) {
    return (
      <NewOpportunityDialog open={open} onOpenChange={onOpenChange} stages={stages.data} sources={sources.data}
        members={directory.data} initialClient={client} onCreated={onCreated} />
    );
  }

  const noStages = stages.data !== undefined && stages.data.length === 0;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Nova oportunidade</DialogTitle>
        {error || noStages ? (
          <DialogDescription>
            {noStages
              ? "O funil desta empresa ainda não tem etapas. Peça a um gerente ou administrador para configurá-lo na tela do funil."
              : `Não foi possível carregar o funil: ${error?.message}`}
          </DialogDescription>
        ) : (
          <div className="flex justify-center py-8"><Spinner label="Carregando o funil" /></div>
        )}
        <DialogFooter>
          {error ? (
            <Button variant="secondary" onClick={() => { stages.refetch(); sources.refetch(); directory.refetch(); }}>Tentar de novo</Button>
          ) : null}
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Fechar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
