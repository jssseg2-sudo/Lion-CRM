import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { roleLabel, seesAllRecords } from "@/modules/members";
import { memberName } from "../domain/labels";
import { useFunnelMutation } from "../hooks/use-funnels";
import { sendToPipeline } from "../services/pipelines-service";
import type { DirectoryMember, Opportunity, Pipeline } from "../types";

/** Cria um card do mesmo cliente em outro funil. O card original continua onde está. */
export function SendToPipelineDialog({ opp, pipelines, members, onClose }: {
  opp: Opportunity; pipelines: Pipeline[]; members: DirectoryMember[]; onClose: () => void;
}) {
  // Vendedor não troca o responsável (o banco também recusa).
  const canChooseOwner = seesAllRecords(useCompany().current.commercial_role);
  const targets = pipelines.filter((p) => p.is_active && p.id !== opp.pipeline_id);
  const [pipelineId, setPipelineId] = useState(targets.length === 1 ? targets[0].id : "");
  const [ownerId, setOwnerId] = useState("");
  const owner = members.find((m) => m.user_id === opp.owner_id);
  const target = targets.find((p) => p.id === pipelineId);
  const send = useFunnelMutation(
    (id: string) => sendToPipeline(opp.id, id, ownerId || null),
    () => `Card enviado para o funil “${target?.name ?? ""}”`,
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pipelineId) send.mutate(pipelineId, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <DialogTitle>Enviar para outro funil</DialogTitle>
            <DialogDescription>
              Cria um card de <strong>{opp.client.name}</strong> na primeira coluna do funil escolhido. Este card continua aqui, com o histórico.
            </DialogDescription>
          </div>
          <FormField label="Funil de destino" htmlFor="send-pipeline" hint={targets.length === 0 ? "Não há outro funil ativo." : undefined}>
            <Select id="send-pipeline" className="max-sm:h-11" value={pipelineId} onChange={(e) => setPipelineId(e.currentTarget.value)}>
              <option value="">Escolha o funil</option>
              {targets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </FormField>
          {canChooseOwner ? (
            <FormField label="Responsável no novo card" htmlFor="send-owner">
              <Select id="send-owner" className="max-sm:h-11" value={ownerId} onChange={(e) => setOwnerId(e.currentTarget.value)}>
                <option value="">{owner ? `Manter ${memberName(owner)}` : "Manter sem responsável"}</option>
                {members.filter((m) => m.is_active && m.user_id !== opp.owner_id).map((m) => (
                  <option key={m.user_id} value={m.user_id}>{memberName(m)} ({roleLabel(m.commercial_role)})</option>
                ))}
              </Select>
            </FormField>
          ) : (
            <p className="text-sm text-muted-foreground">
              Responsável no novo card: <strong>{owner ? memberName(owner) : "Sem responsável"}</strong>.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={!pipelineId || send.isPending}>{send.isPending ? "Enviando…" : "Enviar card"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
