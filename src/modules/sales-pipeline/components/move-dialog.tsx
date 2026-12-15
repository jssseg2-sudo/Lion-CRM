import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Select, Textarea } from "@/components/ui/field";
import { useListItems } from "@/modules/settings/hooks/use-settings";
import { validateLostReason } from "../domain/pipeline";
import type { Opportunity, PipelineStage } from "../types";

export type MoveRequest = { opp: Opportunity; toStageId: string } | null;

/**
 * Confirma uma movimentação. Para "Venda perdida" o motivo é obrigatório
 * (também exigido pelo banco) e vem da lista da empresa; o item "Outro" pede
 * a descrição. Observação opcional fica no histórico.
 */
export function MoveDialog({ request, stages, pending, sales = true, onCancel, onConfirm }: {
  request: MoveRequest;
  /** Funil "Vendas": a coluna de perda se chama "venda perdida". */
  sales?: boolean;
  stages: PipelineStage[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: (args: {
    opp: Opportunity; toStageId: string; lostReason: string | null; lostReasonId: string | null; note: string | null;
  }) => void;
}) {
  const [toStageId, setToStageId] = useState("");
  const [reasonId, setReasonId] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const reasons = useListItems("loss_reasons");
  const active = (reasons.data ?? []).filter((r) => r.is_active);

  useEffect(() => {
    if (request) {
      setToStageId(request.toStageId);
      setReasonId("");
      setLostReason("");
      setNote("");
      setError(null);
    }
  }, [request]);

  if (!request) return null;
  const from = stages.find((s) => s.id === request.opp.stage_id);
  const to = stages.find((s) => s.id === toStageId);
  const isLost = to?.stage_type === "lost";
  const chosen = active.find((r) => r.id === reasonId);
  // Lista ainda vazia (empresa sem itens): volta ao texto livre de antes.
  const freeText = active.length === 0 || chosen?.is_other;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLost) {
      if (active.length > 0 && !chosen) return setError("Informe o motivo da perda.");
      if (freeText) {
        const err = validateLostReason(lostReason);
        if (err) return setError(err);
      }
    }
    const reason = chosen && !chosen.is_other ? chosen.name : lostReason.trim() || null;
    onConfirm({
      opp: request.opp,
      toStageId,
      lostReason: isLost ? reason : null,
      lostReasonId: isLost ? chosen?.id ?? null : null,
      note: note.trim() || null,
    });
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

          {isLost && active.length > 0 ? (
            <FormField label="Motivo da perda (obrigatório)" htmlFor="move-reason" hint="Escolha “Outro” para escrever o motivo.">
              <Select id="move-reason" value={reasonId} onChange={(e) => { setReasonId(e.currentTarget.value); setError(null); }}>
                <option value="">Escolha o motivo</option>
                {active.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </FormField>
          ) : null}

          {isLost && freeText ? (
            <FormField label={chosen?.is_other ? "Descreva o motivo (obrigatório)" : "Motivo da perda (obrigatório)"} htmlFor="move-lost" error={error}>
              <Textarea id="move-lost" required minLength={3} maxLength={1000} autoFocus aria-invalid={Boolean(error)}
                placeholder="Ex.: preço acima do orçamento, fechou com concorrente, desistiu da obra…"
                value={lostReason} onChange={(e) => { setLostReason(e.currentTarget.value); setError(null); }} />
            </FormField>
          ) : null}

          {isLost && !freeText && error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}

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
