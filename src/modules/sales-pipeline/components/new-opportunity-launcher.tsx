import { useDirectory, useLeadSources, useStages } from "../hooks/use-pipeline";
import type { ClientMatch } from "../types";
import { NewOpportunityDialog } from "./new-opportunity-dialog";

/**
 * Diálogo de nova oportunidade autossuficiente (carrega etapas, origens e
 * responsáveis), para ser aberto de fora do funil com um cliente já escolhido.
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
  if (!stages.data || !sources.data || !directory.data) return null;
  return (
    <NewOpportunityDialog open={open} onOpenChange={onOpenChange} stages={stages.data} sources={sources.data}
      members={directory.data} initialClient={client} onCreated={onCreated} />
  );
}
