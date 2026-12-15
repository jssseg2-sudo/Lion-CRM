import { ArrowRight, Eye, EyeOff, Pencil, Plus, Trash2, Workflow } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorState, Spinner } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Select } from "@/components/ui/field";
import { ALL_PIPELINES } from "@/core/shared/pipelines";
import { funnelErrorMessage } from "../domain/funnels";
import { useCardRoleTypes, useSequenceRules } from "../hooks/use-card";
import { useFunnelMutation } from "../hooks/use-funnels";
import { useStages } from "../hooks/use-pipeline";
import * as svc from "../services/card-service";
import type { CardRoleType, Pipeline, PipelineStage, SequenceRule } from "../types";
import { ConfirmDialog, NameDialog } from "./funnel-dialogs";

const ANY_END = "Ganho ou concluído";

function Loading({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  if (!error) return <div className="flex justify-center py-8"><Spinner /></div>;
  return <ErrorState description={error.message}><Button variant="secondary" onClick={onRetry}>Tentar de novo</Button></ErrorState>;
}

// --- Papel do setor ------------------------------------------------------------

/** Quem recebe o card quando ele chega neste funil. */
export function SectorRole({ funnel }: { funnel: Pipeline }) {
  const types = useCardRoleTypes();
  const save = useFunnelMutation((roleId: string | null) => svc.setPipelineSectorRole(funnel.id, roleId), "Papel do setor salvo", "role");
  // O papel do vendedor é o mesmo que "nenhum".
  const options = (types.data ?? []).filter((t) => !t.is_owner && (t.is_active || t.id === funnel.sector_role_id));
  const saved = options.some((t) => t.id === funnel.sector_role_id) ? funnel.sector_role_id! : "";
  return (
    <Card className="flex flex-col gap-3 p-3 sm:p-5">
      <h3 className="font-heading font-semibold">Papel do setor</h3>
      <FormField label={`Quem cuida do card no funil ${funnel.name}`} htmlFor="sector-role"
        hint="O card chega com quem ocupa esse papel. Papel vago: o card fica sem responsável até a gestão escolher.">
        <Select id="sector-role" className="max-sm:h-11" value={save.isPending ? save.variables ?? "" : saved}
          disabled={!types.data || save.isPending} onChange={(e) => save.mutate(e.currentTarget.value || null)}>
          <option value="">O vendedor do card</option>
          {options.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
      </FormField>
    </Card>
  );
}

// --- Sequência entre funis -----------------------------------------------------

export function SequenceRules({ pipelines }: { pipelines: Pipeline[] }) {
  const rules = useSequenceRules();
  const stages = useStages(ALL_PIPELINES);
  const [editing, setEditing] = useState<SequenceRule | "new" | null>(null);
  const [deleting, setDeleting] = useState<SequenceRule | null>(null);
  const remove = useFunnelMutation((id: string) => svc.deleteSequenceRule(id), "Regra apagada", "rule");

  if (!rules.data || !stages.data) {
    return <Loading error={rules.error ?? stages.error} onRetry={() => { void rules.refetch(); void stages.refetch(); }} />;
  }
  const name = (id: string) => pipelines.find((p) => p.id === id)?.name ?? "Funil";
  const when = (r: SequenceRule) =>
    r.from_stage_id ? `Ao chegar em “${stages.data.find((s) => s.id === r.from_stage_id)?.name ?? "coluna"}”` : `Ao chegar em ${ANY_END.toLowerCase()}`;
  // Uma caixa por funil de origem, na ordem dos funis.
  const groups = pipelines.map((p) => ({ from: p, list: rules.data.filter((r) => r.from_pipeline_id === p.id) })).filter((g) => g.list.length > 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading font-semibold">Sequência entre funis</h3>
        <Button variant="accent" className="max-sm:h-11" onClick={() => setEditing("new")}><Plus /> Nova regra</Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Quando o card chega ao ponto escolhido, ele entra sozinho na primeira coluna do funil de destino. Continua sendo o mesmo card.
      </p>
      {groups.length === 0 ? <EmptyState icon={Workflow} title="Nenhuma regra" description="Os cards só mudam de funil quando alguém envia." className="py-8" /> : null}
      {groups.map(({ from, list }) => (
        <Card key={from.id} className="flex flex-col gap-2 p-3 sm:p-5">
          <h4 className="text-sm font-semibold">Do funil {from.name}</h4>
          <ul className="flex flex-col divide-y divide-border/70" aria-label={`Regras do funil ${from.name}`}>
            {list.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-medium"><ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden /> {name(r.to_pipeline_id)}</p>
                  <p className="text-xs text-muted-foreground">{when(r)}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="icon" className="max-sm:size-11" aria-label={`Editar regra de ${from.name} para ${name(r.to_pipeline_id)}`}
                    onClick={() => setEditing(r)}><Pencil /></Button>
                  <Button variant="ghost" size="icon" className="max-sm:size-11" aria-label={`Apagar regra de ${from.name} para ${name(r.to_pipeline_id)}`}
                    onClick={() => setDeleting(r)}><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {editing ? <RuleDialog rule={editing === "new" ? null : editing} pipelines={pipelines} stages={stages.data} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <ConfirmDialog title="Apagar regra?" confirmLabel="Apagar regra" pending={remove.isPending} onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}>
          O card deixa de entrar sozinho em {name(deleting.to_pipeline_id)}. Os cards que já entraram continuam lá.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

function RuleDialog({ rule, pipelines, stages, onClose }: {
  rule: SequenceRule | null; pipelines: Pipeline[]; stages: PipelineStage[]; onClose: () => void;
}) {
  const [from, setFrom] = useState(rule?.from_pipeline_id ?? "");
  const [stage, setStage] = useState(rule?.from_stage_id ?? "");
  const [to, setTo] = useState(rule?.to_pipeline_id ?? "");
  const save = useFunnelMutation(
    () => (rule ? svc.updateSequenceRule(rule.id, from, to, stage || null) : svc.createSequenceRule(from, to, stage || null)),
    "Regra salva", "rule",
  );
  // Desativado só aparece se a regra já aponta para ele.
  const choices = (current: string) => pipelines.filter((p) => p.is_active || p.id === current);
  const columns = stages.filter((s) => s.pipeline_id === from && (s.is_active !== false || s.id === stage))
    .sort((a, b) => a.position - b.position);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (from && to) save.mutate(undefined, { onSuccess: onClose });
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <DialogTitle>{rule ? "Editar regra" : "Nova regra"}</DialogTitle>
            <DialogDescription>O card entra sozinho no funil de destino e continua no funil de origem.</DialogDescription>
          </div>
          <FormField label="Do funil" htmlFor="rule-from">
            <Select id="rule-from" className="max-sm:h-11" value={from}
              onChange={(e) => { setFrom(e.currentTarget.value); setStage(""); if (e.currentTarget.value === to) setTo(""); save.reset(); }}>
              <option value="">Escolha o funil</option>
              {choices(from).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Quando o card chegar em" htmlFor="rule-stage">
            <Select id="rule-stage" className="max-sm:h-11" value={stage} disabled={!from} onChange={(e) => { setStage(e.currentTarget.value); save.reset(); }}>
              <option value="">{ANY_END}</option>
              {columns.map((s) => <option key={s.id} value={s.id}>Coluna {s.name}</option>)}
            </Select>
          </FormField>
          <FormField label="Abrir no funil" htmlFor="rule-to">
            <Select id="rule-to" className="max-sm:h-11" value={to} onChange={(e) => { setTo(e.currentTarget.value); save.reset(); }}>
              <option value="">Escolha o funil</option>
              {choices(to).filter((p) => p.id !== from).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </FormField>
          {save.error ? (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{funnelErrorMessage(save.error, "rule")}</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={!from || !to || save.isPending}>{save.isPending ? "Salvando…" : "Salvar regra"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// --- Papéis do card ------------------------------------------------------------

export function CardRoleTypes({ companyId }: { companyId: string }) {
  const types = useCardRoleTypes();
  const [editing, setEditing] = useState<CardRoleType | "new" | null>(null);
  const create = useFunnelMutation((name: string) => svc.createCardRole(companyId, name), "Papel criado", "role");
  const rename = useFunnelMutation((i: { id: string; name: string }) => svc.renameCardRole(i.id, i.name), "Papel renomeado", "role");
  const activate = useFunnelMutation((i: { id: string; active: boolean }) => svc.setCardRoleActive(i.id, i.active),
    (i) => (i.active ? "Papel reativado" : "Papel desativado"), "role");

  if (!types.data) return <Loading error={types.error} onRetry={() => void types.refetch()} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading font-semibold">Papéis do card</h3>
        <Button variant="accent" className="max-sm:h-11" onClick={() => setEditing("new")}><Plus /> Novo papel</Button>
      </div>
      <p className="text-sm text-muted-foreground">Cada card pode ter uma pessoa em cada papel. Quem escolhe é a gestão, na ficha do card.</p>
      <Card className="p-3 sm:p-5">
        <ul className="flex flex-col divide-y divide-border/70" aria-label="Papéis">
          {types.data.map((t) => (
            <li key={t.id} className="flex min-h-12 items-center justify-between gap-2 py-1.5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium">{t.name}</span>
                {t.is_owner ? <Badge>Fixo</Badge> : null}
                {!t.is_active ? <Badge variant="warning">Desativado</Badge> : null}
              </div>
              {!t.is_owner ? (
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="icon" className="max-sm:size-11" aria-label={`Renomear o papel ${t.name}`} onClick={() => setEditing(t)}><Pencil /></Button>
                  <Button variant="ghost" size="icon" className="max-sm:size-11" aria-label={`${t.is_active ? "Desativar" : "Reativar"} o papel ${t.name}`}
                    title={t.is_active ? "Desativar" : "Reativar"} disabled={activate.isPending}
                    onClick={() => activate.mutate({ id: t.id, active: !t.is_active })}>{t.is_active ? <EyeOff /> : <Eye />}</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      {editing === "new" ? (
        <NameDialog title="Novo papel" label="Nome do papel" submitLabel="Criar papel" pending={create.isPending} onClose={() => setEditing(null)}
          onSubmit={(name) => create.mutate(name, { onSuccess: () => setEditing(null) })} />
      ) : editing ? (
        <NameDialog title="Renomear papel" label="Nome do papel" initial={editing.name} submitLabel="Salvar nome" pending={rename.isPending}
          onClose={() => setEditing(null)} onSubmit={(name) => rename.mutate({ id: editing.id, name }, { onSuccess: () => setEditing(null) })} />
      ) : null}
    </div>
  );
}
