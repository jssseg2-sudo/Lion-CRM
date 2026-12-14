import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Select, Textarea } from "@/components/ui/field";
import { validateLostReason } from "../domain/pipeline";
import type { Opportunity, PipelineStage } from "../types";

export type MoveRequest = { opp: Opportunity; toStageId: string } | null;

/**
 * Confirma uma movimentação. Para "Venda perdida" o motivo é obrigatório
 * (também exigido pelo banco). Observação opcional fica no histórico.
 */
export function MoveDialog({ request, stages, pending, sales = true, onCancel, onConfirm }: {
  request: MoveRequest;
  /** Funil "Vendas": a coluna de perda se chama "venda perdida". */
  sales?: boolean;
  stages: PipelineStage[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: (args: { opp: Opportunity; toStageId: string; lostReason: string | null; note: string | null }) => void;
}) {
  const [toStageId, setToStageId] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (request) {
      setToStageId(request.toStageId);
      setLostReason("");
      setNote("");
      setError(null);
    }
  }, [request]);

  if (!request) return null;
  const from = stages.find((s) => s.id === request.opp.stage_id);
  const to = stages.find((s) => s.id === toStageId);
  const isLost = to?.stage_type === "lost";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLost) {
      const err = validateLostReason(lostReason);
      if (err) return setError(err);
    }
    onConfirm({ opp: request.opp, toStageId, lostReason: isLost ? lostReason.trim() : null, note: note.trim() || null });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1">
            <DialogTitle>{isLost ? (sales ? "Registrar venda perdida" : "Registrar perda") : "Mover oportunidade"}</DialogTitle>
            <DialogDescription>
              {request.opp.client.name} · de <strong>{from?.name ?? "—"}</strong> para <strong>{to?.name ?? "—"}</strong>. A movimentação fica no histórico com data, hora e seu usuário.
            </DialogDescription>
          </div>

          <FormField label="Nova etapa" htmlFor="move-stage">
            <Select id="move-stage" value={toStageId} onChange={(e) => { setToStageId(e.currentTarget.value); setError(null); }}>
              {stages.filter((s) => s.id !== request.opp.stage_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </FormField>

          {isLost ? (
            <FormField label="Motivo da perda (obrigatório)" htmlFor="move-lost" error={error}>
              <Textarea id="move-lost" required minLength={3} maxLength={1000} autoFocus aria-invalid={Boolean(error)}
                placeholder="Ex.: preço acima do orçamento, fechou com concorrente, desistiu da obra…"
                value={lostReason} onChange={(e) => { setLostReason(e.currentTarget.value); setError(null); }} />
            </FormField>
          ) : null}

          <FormField label="Observação (opcional)" htmlFor="move-note" hint="Fica registrada nas observações da oportunidade.">
            <Textarea id="move-note" maxLength={10000} value={note} onChange={(e) => setNote(e.currentTarget.value)} className="min-h-20" />
          </FormField>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onCancel}>Cancelar</Button>
            <Button type="submit" variant={isLost ? "danger" : "primary"} disabled={pending || !toStageId}>
              {pending ? "Salvando…" : isLost ? "Confirmar perda" : "Mover"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
