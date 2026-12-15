import {
  Archive, ArrowRightLeft, Pencil, Phone, Send, UserRound, UsersRound,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { DATE_MAX, DATE_MIN, dateFieldError, formatDateTime, formatDay } from "@/lib/datetime";
import { roleLabel, seesAllRecords } from "@/modules/members";
import { responsibleOf } from "../domain/card";
import { STAGE_TONE, memberName } from "../domain/labels";
import { daysSince, formatBRL, formatPhone, isOverdue, isStalled, parseBRL, telHref, type PipelineRules } from "../domain/pipeline";
import { useCardPassages } from "../hooks/use-card";
import { useArchiveOpportunity, useUpdateOpportunity } from "../hooks/use-pipeline";
import type { DirectoryMember, LeadSource, Opportunity, Pipeline, PipelineStage } from "../types";
import { CardActivities } from "./card-activities";
import { CardRoles, CardWhere } from "./card-overview";
import { SendToPipelineDialog } from "./send-to-pipeline-dialog";
import { StageDot } from "./stage-dot";

type Ctx = {
  stages: PipelineStage[];
  stagesById: Map<string, PipelineStage>;
  membersById: Map<string, DirectoryMember>;
  members: DirectoryMember[];
  sources: LeadSource[];
  now: Date;
  rules: PipelineRules;
  pipelines: Pipeline[];
  /** Mostra este mesmo card no quadro de outro funil. */
  onOpenPipeline: (pipelineId: string) => void;
};

const dt = (iso: string) => formatDateTime(iso);

export function OpportunitySheet({ opp, ctx, onClose, onMove }: {
  opp: Opportunity | null; ctx: Ctx; onClose: () => void; onMove: (o: Opportunity) => void;
}) {
  return (
    <Sheet open={Boolean(opp)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent aria-describedby={undefined}>
        {opp ? <SheetInner key={opp.id} opp={opp} ctx={ctx} onMove={onMove} onClose={onClose} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function SheetInner({ opp, ctx, onMove, onClose }: { opp: Opportunity; ctx: Ctx; onMove: (o: Opportunity) => void; onClose: () => void }) {
  const stage = ctx.stagesById.get(opp.stage_id);
  const { user } = useAuth();
  const manages = seesAllRecords(useCompany().current.commercial_role);
  const passages = useCardPassages(opp.id);
  // O banco decide; aqui só se esconde o botão que ele recusaria.
  const ownsCard = manages || opp.owner_id === user?.id;
  const canMove = manages || responsibleOf(opp) === user?.id;
  const canSendCard = ownsCard || Boolean(passages.data?.some((p) => p.responsible_id === user?.id));
  const inFunnels = passages.data?.length ?? 1;
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [sending, setSending] = useState(false);
  const canSend = canSendCard && ctx.pipelines.some((p) => p.is_active && p.id !== opp.pipeline_id);
  const archive = useArchiveOpportunity(opp.id);
  const overdue = isOverdue(opp, ctx.stagesById, ctx.now);
  const stalled = isStalled(opp, ctx.stagesById, ctx.now, ctx.rules);

  return (
    <>
      <SheetHeader>
        <div className="flex flex-wrap items-center gap-2">
          {stage ? <Badge variant={STAGE_TONE[stage.stage_type].badge}><StageDot stage={stage} className="size-1.5" />{stage.name}</Badge> : null}
          {overdue ? <Badge variant="danger">Atividade atrasada</Badge> : null}
          {stalled ? <Badge variant="warning">Parada há {daysSince(opp.last_movement_at, ctx.now)} dias</Badge> : null}
        </div>
        <SheetTitle>{opp.client.name}</SheetTitle>
        <SheetDescription>{[opp.title !== opp.client.name ? opp.title : null, opp.project_type !== opp.title ? opp.project_type : null].filter(Boolean).join(" · ") || "Oportunidade"}</SheetDescription>
        <div className="mt-1 flex flex-wrap gap-2">
          {canMove ? <Button size="sm" onClick={() => onMove(opp)}><ArrowRightLeft /> Mover etapa</Button> : null}
          {canSend ? <Button size="sm" variant="secondary" onClick={() => setSending(true)}><Send /> Enviar para outro funil</Button> : null}
          {(opp.client.whatsapp || opp.client.phone) ? (
            <a href={telHref(opp.client.whatsapp || opp.client.phone)} className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-[0.8rem] font-medium hover:bg-muted">
              <Phone className="size-4" aria-hidden /> Ligar
            </a>
          ) : null}
          <Link to={`/clientes/${opp.client_id}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <UserRound className="size-4" aria-hidden /> Ficha do cliente
          </Link>
          {ownsCard ? <Button size="sm" variant="ghost" onClick={() => setConfirmArchive(true)}><Archive /> Arquivar</Button> : null}
        </div>
        {sending ? <SendToPipelineDialog opp={opp} pipelines={ctx.pipelines} members={ctx.members} onOpenPipeline={ctx.onOpenPipeline} onClose={() => setSending(false)} /> : null}
      </SheetHeader>
      <SheetBody>
        <Tabs defaultValue="summary">
          <TabsList>
            <TabsTab value="summary">Resumo</TabsTab>
            <TabsTab value="activities">Atividades</TabsTab>
          </TabsList>
          <TabsPanel value="summary"><SummaryTab opp={opp} ctx={ctx} manages={manages} ownsCard={ownsCard} /></TabsPanel>
          <TabsPanel value="activities"><CardActivities opp={opp} ctx={ctx} /></TabsPanel>
        </Tabs>
      </SheetBody>

      <Dialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <DialogContent>
          <DialogTitle>Arquivar oportunidade?</DialogTitle>
          <DialogDescription>
            {inFunnels > 1 ? `O card sai dos ${inFunnels} funis em que está` : "Ela sai do funil"}, mas o histórico, as atividades e as observações continuam guardados.
          </DialogDescription>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfirmArchive(false)}>Cancelar</Button>
            <Button variant="danger" disabled={archive.isPending}
              onClick={() => archive.mutate(undefined, { onSuccess: () => { setConfirmArchive(false); onClose(); } })}>
              {archive.isPending ? "Arquivando…" : "Arquivar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// --- Resumo ------------------------------------------------------------------

function SummaryTab({ opp, ctx, manages, ownsCard }: { opp: Opportunity; ctx: Ctx; manages: boolean; ownsCard: boolean }) {
  const [editing, setEditing] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const owner = opp.owner_id ? ctx.membersById.get(opp.owner_id) : undefined;
  const source = ctx.sources.find((s) => s.id === opp.lead_source_id);

  if (editing) return <EditForm opp={opp} ctx={ctx} onDone={() => setEditing(false)} />;

  const rows: [string, React.ReactNode][] = [
    ["Telefone", opp.client.phone ? formatPhone(opp.client.phone) : "—"],
    ["WhatsApp", opp.client.whatsapp ? formatPhone(opp.client.whatsapp) : "—"],
    ["Cidade", [opp.client.city, opp.client.state].filter(Boolean).join(" / ") || "—"],
    ["Tipo de projeto", opp.project_type || "—"],
    ["Valor estimado", opp.estimated_value !== null ? formatBRL(opp.estimated_value) : "—"],
    ["Origem do lead", source?.name ?? "—"],
    ["Previsão de fechamento", opp.expected_close_date ? formatDay(opp.expected_close_date) : "—"],
    ["Data de entrada", dt(opp.created_at)],
    ["Última movimentação", dt(opp.last_movement_at)],
    ["Próxima atividade", opp.next_activity_at ? dt(opp.next_activity_at) : "—"],
  ];
  if (opp.won_at) rows.push(["Venda ganha em", dt(opp.won_at)]);
  if (opp.lost_at) rows.push(["Venda perdida em", dt(opp.lost_at)], ["Motivo da perda", opp.lost_reason ?? "—"]);

  return (
    <div className="flex flex-col gap-5">
      <CardWhere opp={opp} ctx={ctx} canAssign={manages} />
      <section aria-labelledby="card-roles-title" className="flex flex-col gap-2">
        <h3 id="card-roles-title" className="text-sm font-semibold">Responsáveis</h3>
        <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Responsável comercial</p>
            <p className="truncate text-sm font-medium">{owner ? memberName(owner) : "Sem responsável"}</p>
            {owner && !owner.is_active ? <p className="text-xs text-warning">O responsável atual está inativo.</p> : null}
          </div>
          {manages ? (
            <Button variant="secondary" className="max-sm:h-11" onClick={() => setTransferring(true)}><UsersRound /> Passar para outro vendedor</Button>
          ) : null}
        </div>
        {transferring ? <TransferDialog opp={opp} ctx={ctx} onClose={() => setTransferring(false)} /> : null}
        <CardRoles opp={opp} ctx={ctx} canAssign={manages} />
      </section>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{k}</dt>
            <dd className="truncate text-sm">{v}</dd>
          </div>
        ))}
      </dl>
      {ownsCard ? <Button variant="secondary" className="self-start" onClick={() => setEditing(true)}><Pencil /> Editar informações</Button> : null}
    </div>
  );
}

const NO_OWNER = "none";

/** Passa o negócio para outra pessoa; o banco leva junto as tarefas em aberto. */
function TransferDialog({ opp, ctx, onClose }: { opp: Opportunity; ctx: Ctx; onClose: () => void }) {
  const update = useUpdateOpportunity(opp.id);
  const [ownerId, setOwnerId] = useState("");
  const options = ctx.members.filter((m) => m.is_active && m.user_id !== opp.owner_id);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (ownerId) update.mutate({ owner_id: ownerId === NO_OWNER ? null : ownerId }, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <DialogTitle>Passar para outro vendedor</DialogTitle>
            <DialogDescription><strong>{opp.client.name}</strong>: as tarefas em aberto deste negócio vão junto.</DialogDescription>
          </div>
          <FormField label="Novo responsável" htmlFor="transfer-owner" hint={options.length === 0 ? "Não há outro membro ativo." : undefined}>
            <Select id="transfer-owner" value={ownerId} onChange={(e) => setOwnerId(e.currentTarget.value)}>
              <option value="">Escolha a pessoa</option>
              {opp.owner_id ? <option value={NO_OWNER}>Deixar sem responsável</option> : null}
              {options.map((m) => <option key={m.user_id} value={m.user_id}>{memberName(m)} ({roleLabel(m.commercial_role)})</option>)}
            </Select>
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={!ownerId || update.isPending}>{update.isPending ? "Passando…" : "Passar negócio"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditForm({ opp, ctx, onDone }: { opp: Opportunity; ctx: Ctx; onDone: () => void }) {
  const update = useUpdateOpportunity(opp.id);
  const [title, setTitle] = useState(opp.title);
  const [projectType, setProjectType] = useState(opp.project_type ?? "");
  const [value, setValue] = useState(opp.estimated_value !== null ? String(opp.estimated_value).replace(".", ",") : "");
  const [sourceId, setSourceId] = useState(opp.lead_source_id ?? "");
  const [close, setClose] = useState(opp.expected_close_date ?? "");
  const [error, setError] = useState<{ title?: string; value?: string; close?: string }>({});

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseBRL(value);
    const errs: typeof error = {};
    if (title.trim().length < 2) errs.title = "Mínimo 2 caracteres.";
    if (parsed !== null && (Number.isNaN(parsed) || parsed < 0)) errs.value = "Valor inválido.";
    const invalidClose = close ? dateFieldError(close) : null;
    if (invalidClose) errs.close = invalidClose;
    if (Object.keys(errs).length) return setError(errs);
    update.mutate(
      { title: title.trim(), project_type: projectType.trim() || null, estimated_value: parsed, lead_source_id: sourceId || null, expected_close_date: close || null },
      { onSuccess: onDone },
    );
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <FormField label="Título" htmlFor="ed-title" error={error.title}><Input id="ed-title" value={title} onChange={(e) => setTitle(e.currentTarget.value)} /></FormField>
      <FormField label="Tipo de projeto" htmlFor="ed-project"><Input id="ed-project" value={projectType} onChange={(e) => setProjectType(e.currentTarget.value)} /></FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Valor estimado (R$)" htmlFor="ed-value" error={error.value}><Input id="ed-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.currentTarget.value)} /></FormField>
        <FormField label="Previsão de fechamento" htmlFor="ed-close" error={error.close}><Input id="ed-close" type="date" min={DATE_MIN} max={DATE_MAX} value={close} onChange={(e) => setClose(e.currentTarget.value)} /></FormField>
      </div>
      <FormField label="Origem do lead" htmlFor="ed-source">
        <Select id="ed-source" value={sourceId} onChange={(e) => setSourceId(e.currentTarget.value)}>
          <option value="">Não informada</option>
          {ctx.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </FormField>
      <p className="text-xs text-muted-foreground">
        Telefone, endereço e documento ficam na <Link to={`/clientes/${opp.client_id}`} className="font-medium text-primary underline-offset-4 hover:underline dark:text-accent">ficha do cliente</Link>.
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={update.isPending}>{update.isPending ? "Salvando…" : "Salvar"}</Button>
        <Button type="button" variant="secondary" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}
