import { ArrowRight } from "lucide-react";
import { ErrorState, Spinner } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { formatDateTime } from "@/lib/datetime";
import { ALL_PIPELINES } from "@/core/shared/pipelines";
import { roleLabel } from "@/modules/members";
import { STAGE_TONE, memberName } from "../domain/labels";
import { useCardPassages, useCardRoleTypes, useCardRoles } from "../hooks/use-card";
import { useFunnelMutation } from "../hooks/use-funnels";
import { useStages } from "../hooks/use-pipeline";
import * as svc from "../services/card-service";
import type { CardPassage, DirectoryMember, Opportunity, Pipeline } from "../types";
import { StageDot } from "./stage-dot";

type Ctx = {
  membersById: Map<string, DirectoryMember>;
  members: DirectoryMember[];
  pipelines: Pipeline[];
  onOpenPipeline: (pipelineId: string) => void;
};

const day = (iso: string) => formatDateTime(iso, { dateStyle: "short", timeStyle: undefined });

/** Escolha de pessoa que grava na hora; enquanto grava, mostra o que foi escolhido. */
function PersonSelect({ id, label, value, members, disabled, onChange }: {
  id: string; label: string; value: string | null; members: DirectoryMember[]; disabled: boolean;
  onChange: (userId: string | null) => void;
}) {
  const options = members.filter((m) => m.is_active || m.user_id === value);
  return (
    <Select id={id} aria-label={label} className="max-sm:h-11" value={value ?? ""} disabled={disabled}
      onChange={(e) => onChange(e.currentTarget.value || null)}>
      <option value="">Sem responsável</option>
      {options.map((m) => <option key={m.user_id} value={m.user_id}>{memberName(m)} ({roleLabel(m.commercial_role)})</option>)}
    </Select>
  );
}

/** Em que funis o card está: coluna atual, responsável e datas. */
export function CardWhere({ opp, ctx, canAssign }: { opp: Opportunity; ctx: Ctx; canAssign: boolean }) {
  const passages = useCardPassages(opp.id);
  // Todas as colunas: a cor da bolinha vale também para os outros funis.
  const stages = useStages(ALL_PIPELINES);
  const assign = useFunnelMutation(
    ({ passageId, userId }: { passageId: string; userId: string | null }) => svc.setPassageResponsible(passageId, userId),
    "Responsável atualizado", "role",
  );
  const home = opp.home_pipeline_id ?? opp.pipeline_id;

  const responsibleOfPassage = (p: CardPassage) => {
    const pipeline = ctx.pipelines.find((x) => x.id === p.pipeline_id);
    // No funil de origem sem papel do setor, quem cuida é o vendedor do card (troca logo abaixo).
    const editable = canAssign && (p.pipeline_id !== home || Boolean(pipeline?.sector_role_id));
    const member = p.responsible_id ? ctx.membersById.get(p.responsible_id) : undefined;
    if (!editable) return <p className="text-sm">Responsável: <span className="font-medium">{member ? memberName(member) : "Sem responsável"}</span></p>;
    return (
      <PersonSelect id={`resp-${p.id}`} label={`Responsável em ${p.pipeline?.name ?? "funil"}`} members={ctx.members}
        value={assign.isPending && assign.variables?.passageId === p.id ? assign.variables.userId : p.responsible_id}
        disabled={assign.isPending} onChange={(userId) => assign.mutate({ passageId: p.id, userId })} />
    );
  };

  return (
    <section aria-labelledby="card-where-title" className="flex flex-col gap-2">
      <h3 id="card-where-title" className="text-sm font-semibold">Onde está</h3>
      {passages.isPending ? <div className="flex justify-center py-4"><Spinner /></div> : null}
      {passages.isError && !passages.data ? (
        <ErrorState description={passages.error.message}>
          <Button variant="secondary" onClick={() => passages.refetch()}>Tentar de novo</Button>
        </ErrorState>
      ) : null}
      <ul className="flex flex-col gap-2" aria-label="Funis do card">
        {passages.data?.map((p) => {
          const stage = p.stage ? { stage_type: p.stage.stage_type, color: stages.data?.find((s) => s.id === p.stage_id)?.color ?? null } : null;
          const here = p.pipeline_id === opp.pipeline_id;
          return (
            <li key={p.id} className="flex flex-col gap-2 rounded-xl border border-border/70 bg-surface p-3 shadow-card">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <p className="max-w-full truncate text-sm font-semibold">{p.pipeline?.name ?? "Funil"}</p>
                  {stage ? (
                    <Badge variant={STAGE_TONE[stage.stage_type].badge}><StageDot stage={stage} className="size-1.5" />{p.stage!.name}</Badge>
                  ) : null}
                </div>
                {here ? <Badge variant="highlight">Você está aqui</Badge> : (
                  <Button variant="secondary" size="sm" className="shrink-0 max-sm:h-11" aria-label={`Ir para o funil ${p.pipeline?.name ?? ""}`}
                    onClick={() => ctx.onOpenPipeline(p.pipeline_id)}>
                    Ir para o funil <ArrowRight />
                  </Button>
                )}
              </div>
              {responsibleOfPassage(p)}
              <p className="text-xs text-muted-foreground">
                {p.pipeline_id === home ? "Funil de origem · " : ""}Entrou em {day(p.entered_at)}
                {p.won_at ? ` · Concluído em ${day(p.won_at)}` : p.lost_at ? ` · Perdido em ${day(p.lost_at)}` : ` · Última movimentação em ${day(p.last_movement_at)}`}
                {p.lost_at && p.lost_reason ? ` · Motivo: ${p.lost_reason}` : ""}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Demais papéis do card (o do vendedor fica no quadro "Responsável comercial"). */
export function CardRoles({ opp, ctx, canAssign }: { opp: Opportunity; ctx: Ctx; canAssign: boolean }) {
  const types = useCardRoleTypes();
  const roles = useCardRoles(opp.id);
  const set = useFunnelMutation(
    ({ roleId, userId }: { roleId: string; userId: string | null }) => svc.setCardRole(opp.id, roleId, userId),
    "Responsável atualizado", "role",
  );
  const holder = (roleId: string) => roles.data?.find((r) => r.role_id === roleId)?.user_id ?? null;

  if (types.isPending || roles.isPending) return <div className="flex justify-center py-4"><Spinner /></div>;
  const error = (!types.data && types.error) || (!roles.data && roles.error);
  if (error) {
    return (
      <ErrorState description={error.message}>
        <Button variant="secondary" onClick={() => { void types.refetch(); void roles.refetch(); }}>Tentar de novo</Button>
      </ErrorState>
    );
  }
  // Quem só consulta vê os papéis preenchidos; a gestão vê todos os ativos.
  const shown = (types.data ?? []).filter((t) => !t.is_owner && (holder(t.id) || (canAssign && t.is_active)));
  if (shown.length === 0) return <p className="text-sm text-muted-foreground">Nenhum outro papel definido neste card.</p>;

  return (
    <ul className="grid gap-3 sm:grid-cols-2" aria-label="Papéis do card">
      {shown.map((t) => {
        const userId = set.isPending && set.variables?.roleId === t.id ? set.variables.userId : holder(t.id);
        const member = userId ? ctx.membersById.get(userId) : undefined;
        return (
          <li key={t.id} className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{t.name}{t.is_active ? "" : " (desativado)"}</span>
            {canAssign && t.is_active ? (
              <PersonSelect id={`role-${t.id}`} label={t.name} value={userId} members={ctx.members} disabled={set.isPending}
                onChange={(next) => set.mutate({ roleId: t.id, userId: next })} />
            ) : <p className="truncate text-sm">{member ? memberName(member) : "Sem responsável"}</p>}
          </li>
        );
      })}
    </ul>
  );
}
