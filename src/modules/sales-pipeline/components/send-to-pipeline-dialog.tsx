import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { roleLabel, seesAllRecords } from "@/modules/members";
import { memberName } from "../domain/labels";
import { useCardLinks, useFunnelMutation } from "../hooks/use-funnels";
import { PipelineError } from "../services/pipeline-service";
import { sendToPipeline } from "../services/pipelines-service";
import type { DirectoryMember, Opportunity, Pipeline } from "../types";

const UNCONFIRMED = "Sem conexão: não deu para saber se o card chegou. Quando a internet voltar, toque em “Conferir e enviar”: se ele já tiver chegado, nada é enviado de novo.";
const NOT_SENT = "Sem conexão: o card não foi enviado. Tente de novo.";
const ALREADY_SENT = "Este card já foi enviado para esse funil. Para enviar de novo, arquive o card que está lá.";

/** Cria um card do mesmo cliente em outro funil. O card original continua onde está. */
export function SendToPipelineDialog({ opp, pipelines, members, onOpenCard, onClose }: {
  opp: Opportunity; pipelines: Pipeline[]; members: DirectoryMember[]; onOpenCard: (id: string) => void; onClose: () => void;
}) {
  // Vendedor não troca o responsável (o banco também recusa).
  const canChooseOwner = seesAllRecords(useCompany().current.commercial_role);
  const targets = pipelines.filter((p) => p.is_active && p.id !== opp.pipeline_id);
  const [pipelineId, setPipelineId] = useState(targets.length === 1 ? targets[0].id : "");
  const [ownerId, setOwnerId] = useState("");
  const owner = members.find((m) => m.user_id === opp.owner_id);
  const target = targets.find((p) => p.id === pipelineId);
  const links = useCardLinks(opp);
  // Ficou sem resposta e ainda não deu para reler as ligações do card.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const activeCopy = (sent: { id: string; pipeline_id: string; archived_at: string | null }[] | undefined, id: string) =>
    sent?.find((l) => l.pipeline_id === id && !l.archived_at);

  /** Relê "enviado para". null = não deu para ler. */
  const reread = async (id: string) => {
    const result = await links.refetch();
    return result.isError ? null : Boolean(activeCopy(result.data?.sent, id));
  };

  // Sem resposta, o card pode ter sido criado: confere antes de dizer que falhou ou de enviar de novo.
  const sendOnce = async (id: string) => {
    if (unconfirmed) {
      const arrived = await reread(id);
      if (arrived === null) throw new PipelineError(UNCONFIRMED, "network");
      setUnconfirmed(false);
      if (arrived) return;
    }
    try {
      await sendToPipeline(opp.id, id, ownerId || null);
    } catch (error) {
      if (!(error instanceof PipelineError) || error.code !== "network") throw error;
      const arrived = await reread(id);
      if (arrived) return;
      setUnconfirmed(arrived === null);
      throw new PipelineError(arrived === null ? UNCONFIRMED : NOT_SENT, "network");
    }
  };
  const send = useFunnelMutation(sendOnce, () => `Card enviado para o funil “${target?.name ?? ""}”`);

  // Já existe um card ativo no destino: mostra o que há, em vez de oferecer outro envio.
  const existing = send.isPending || send.isSuccess ? undefined : activeCopy(links.data?.sent, pipelineId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pipelineId && !existing) send.mutate(pipelineId, { onSuccess: onClose });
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
            <Select id="send-pipeline" className="max-sm:h-11" value={pipelineId}
              onChange={(e) => { setPipelineId(e.currentTarget.value); setUnconfirmed(false); send.reset(); }}>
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
          {existing ? (
            <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">
              <p>{ALREADY_SENT}</p>
              <Button type="button" variant="secondary" className="max-sm:h-11" onClick={() => { onClose(); onOpenCard(existing.id); }}>Abrir o card</Button>
            </div>
          ) : send.error ? (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{send.error.message}</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={!pipelineId || send.isPending || Boolean(existing)}>
              {send.isPending ? "Enviando…" : unconfirmed ? "Conferir e enviar" : "Enviar card"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
