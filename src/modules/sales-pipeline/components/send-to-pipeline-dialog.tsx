import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { roleLabel, seesAllRecords } from "@/modules/members";
import { memberName } from "../domain/labels";
import { defaultResponsible } from "../domain/card";
import { useCardPassages, useCardRoleTypes, useCardRoles } from "../hooks/use-card";
import { useFunnelMutation } from "../hooks/use-funnels";
import { PipelineError } from "../services/pipeline-service";
import { sendToPipeline } from "../services/pipelines-service";
import type { DirectoryMember, Opportunity, Pipeline } from "../types";

const UNCONFIRMED = "Sem conexão: não deu para saber se o card chegou. Quando a internet voltar, toque em “Conferir e enviar”: se ele já tiver chegado, nada é enviado de novo.";
const NOT_SENT = "Sem conexão: o card não foi enviado. Tente de novo.";
const ALREADY_THERE = "Este card já está nesse funil.";

/** Abre o mesmo card em outro funil. Ele continua também no funil atual. */
export function SendToPipelineDialog({ opp, pipelines, members, onOpenPipeline, onClose }: {
  opp: Opportunity; pipelines: Pipeline[]; members: DirectoryMember[]; onOpenPipeline: (pipelineId: string) => void; onClose: () => void;
}) {
  // Vendedor não troca o responsável (o banco também recusa).
  const canChooseOwner = seesAllRecords(useCompany().current.commercial_role);
  const targets = pipelines.filter((p) => p.is_active && p.id !== opp.pipeline_id);
  const [pipelineId, setPipelineId] = useState(targets.length === 1 ? targets[0].id : "");
  const [ownerId, setOwnerId] = useState("");
  const target = targets.find((p) => p.id === pipelineId);
  const passages = useCardPassages(opp.id);
  const roles = useCardRoleTypes();
  const holders = useCardRoles(opp.id);
  // Quem fica com o card lá se ninguém for escolhido: o papel do setor ou o vendedor.
  const fallback = defaultResponsible(target ?? {}, opp.owner_id, roles.data ?? [], holders.data ?? []);
  const fallbackMember = members.find((m) => m.user_id === fallback.userId);
  const fallbackName = fallbackMember ? memberName(fallbackMember) : "sem responsável";
  // Ficou sem resposta e ainda não deu para reler os funis do card.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const isThere = (list: { pipeline_id: string }[] | undefined, id: string) => Boolean(list?.some((p) => p.pipeline_id === id));

  /** Relê os funis do card. null = não deu para ler. */
  const reread = async (id: string) => {
    const result = await passages.refetch();
    return result.isError ? null : isThere(result.data, id);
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
  const send = useFunnelMutation(sendOnce, () => `Card enviado para o funil “${target?.name ?? ""}”`, "funnel");

  // O card já está no destino: oferece ir até lá, em vez de outro envio.
  const existing = !send.isPending && !send.isSuccess && isThere(passages.data, pipelineId);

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
              O card de <strong>{opp.client.name}</strong> entra na primeira coluna do funil escolhido e continua também aqui, com o mesmo histórico.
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
            <FormField label="Responsável nesse funil" htmlFor="send-owner">
              <Select id="send-owner" className="max-sm:h-11" value={ownerId} onChange={(e) => setOwnerId(e.currentTarget.value)}>
                <option value="">{fallback.roleName ? `Automático (${fallback.roleName}): ${fallbackName}` : `Manter ${fallbackName}`}</option>
                {members.filter((m) => m.is_active && m.user_id !== fallback.userId).map((m) => (
                  <option key={m.user_id} value={m.user_id}>{memberName(m)} ({roleLabel(m.commercial_role)})</option>
                ))}
              </Select>
            </FormField>
          ) : (
            <p className="text-sm text-muted-foreground">
              Responsável nesse funil: <strong>{fallbackName}</strong>{fallback.roleName ? ` (${fallback.roleName})` : ""}.
            </p>
          )}
          {existing ? (
            <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">
              <p>{ALREADY_THERE}</p>
              <Button type="button" variant="secondary" className="max-sm:h-11" onClick={() => { onClose(); onOpenPipeline(pipelineId); }}>Ir para o funil</Button>
            </div>
          ) : send.error ? (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{send.error.message}</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={!pipelineId || send.isPending || existing}>
              {send.isPending ? "Enviando…" : unconfirmed ? "Conferir e enviar" : "Enviar card"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
