import {
  Archive, ArrowRightLeft, CalendarPlus, CheckCircle2, Clock3, History, MessageSquarePlus, Pencil, Phone, Send, UserRound, UsersRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { StaleData, StaleNotice, useStaleData } from "@/components/feedback/stale-data";
import { EmptyState, ErrorState, Spinner } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Label, Select, Textarea } from "@/components/ui/field";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import {
  DATE_MAX, DATE_MIN, DATE_TIME_MAX, DATE_TIME_MIN, dateFieldError, formatDateTime, formatDay, fromFortalezaInput, toFortalezaInput,
} from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { roleLabel, seesAllRecords } from "@/modules/members";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABEL, STAGE_TONE, changedFieldsLabel, memberName } from "../domain/labels";
import { daysSince, formatBRL, formatPhone, isOverdue, isStalled, parseBRL, telHref, type PipelineRules } from "../domain/pipeline";
import {
  useAddActivity, useAddNote, useArchiveOpportunity, useCompleteActivity, useOpportunityDetail, useUpdateOpportunity,
} from "../hooks/use-pipeline";
import type { Activity, ActivityType, AuditEntry, DirectoryMember, LeadSource, Note, Opportunity, Pipeline, PipelineStage } from "../types";
import { CardLinks } from "./card-links";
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
  /** Abre outro card (atalhos "veio de" e "enviado para"). */
  onOpenCard: (id: string) => void;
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
  const detail = useOpportunityDetail(opp);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [sending, setSending] = useState(false);
  const canSend = ctx.pipelines.some((p) => p.is_active && p.id !== opp.pipeline_id);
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
          <Button size="sm" onClick={() => onMove(opp)}><ArrowRightLeft /> Mover etapa</Button>
          {canSend ? <Button size="sm" variant="secondary" onClick={() => setSending(true)}><Send /> Enviar para outro funil</Button> : null}
          {(opp.client.whatsapp || opp.client.phone) ? (
            <a href={telHref(opp.client.whatsapp || opp.client.phone)} className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-[0.8rem] font-medium hover:bg-muted">
              <Phone className="size-4" aria-hidden /> Ligar
            </a>
          ) : null}
          <Link to={`/clientes/${opp.client_id}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <UserRound className="size-4" aria-hidden /> Ficha do cliente
          </Link>
          <Button size="sm" variant="ghost" onClick={() => setConfirmArchive(true)}><Archive /> Arquivar</Button>
        </div>
        <CardLinks opp={opp} onOpenCard={ctx.onOpenCard} />
        {sending ? <SendToPipelineDialog opp={opp} pipelines={ctx.pipelines} members={ctx.members} onOpenCard={ctx.onOpenCard} onClose={() => setSending(false)} /> : null}
      </SheetHeader>
      <SheetBody>
        <Tabs defaultValue="summary">
          <TabsList>
            <TabsTab value="summary">Resumo</TabsTab>
            <TabsTab value="activities">Atividades</TabsTab>
            <TabsTab value="notes">Observações</TabsTab>
            <TabsTab value="history">Histórico</TabsTab>
          </TabsList>
          <TabsPanel value="summary"><SummaryTab opp={opp} ctx={ctx} /></TabsPanel>
          <TabsPanel value="activities">
            <DetailState q={detail}>{(data) => <ActivitiesTab opp={opp} ctx={ctx} items={data.activities} />}</DetailState>
          </TabsPanel>
          <TabsPanel value="notes">
            <DetailState q={detail}>{(data) => <NotesTab opp={opp} ctx={ctx} items={data.notes} />}</DetailState>
          </TabsPanel>
          <TabsPanel value="history">
            <DetailState q={detail}>{(data) => <HistoryTab ctx={ctx} entries={data.history} activities={data.activities} />}</DetailState>
          </TabsPanel>
        </Tabs>
      </SheetBody>

      <Dialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <DialogContent>
          <DialogTitle>Arquivar oportunidade?</DialogTitle>
          <DialogDescription>Ela sai do funil, mas o histórico, as atividades e as observações continuam guardados.</DialogDescription>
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

type DetailData = { notes: Note[]; activities: Activity[]; history: AuditEntry[] };
function DetailState({ q, children }: { q: ReturnType<typeof useOpportunityDetail>; children: (d: DetailData) => React.ReactNode }) {
  // Se a tela atrás já avisou, a faixa do painel basta.
  const pageStale = useStaleData();
  if (q.isPending) return <div className="flex justify-center py-10"><Spinner /></div>;
  if (q.data === undefined) return <ErrorState description={q.error?.message}><Button variant="secondary" onClick={() => q.refetch()}>Tentar de novo</Button></ErrorState>;
  return (
    <StaleData error={pageStale ? null : q.error} onRetry={() => q.refetch()}>
      <StaleNotice className="mb-3" />
      {children(q.data)}
    </StaleData>
  );
}

// --- Resumo ------------------------------------------------------------------

function SummaryTab({ opp, ctx }: { opp: Opportunity; ctx: Ctx }) {
  const [editing, setEditing] = useState(false);
  const canTransfer = seesAllRecords(useCompany().current.commercial_role);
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
      <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Responsável comercial</p>
          <p className="truncate text-sm font-medium">{owner ? memberName(owner) : "Sem responsável"}</p>
          {owner && !owner.is_active ? <p className="text-xs text-warning">O responsável atual está inativo.</p> : null}
        </div>
        {canTransfer ? (
          <Button variant="secondary" className="max-sm:h-11" onClick={() => setTransferring(true)}><UsersRound /> Passar para outro vendedor</Button>
        ) : null}
      </div>
      {transferring ? <TransferDialog opp={opp} ctx={ctx} onClose={() => setTransferring(false)} /> : null}
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{k}</dt>
            <dd className="truncate text-sm">{v}</dd>
          </div>
        ))}
      </dl>
      <Button variant="secondary" className="self-start" onClick={() => setEditing(true)}><Pencil /> Editar informações</Button>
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

// --- Atividades ----------------------------------------------------------------

function ActivitiesTab({ opp, ctx, items }: { opp: Opportunity; ctx: Ctx; items: Activity[] }) {
  const { user } = useAuth();
  const add = useAddActivity(opp);
  const complete = useCompleteActivity(opp.id);
  const [mode, setMode] = useState<"next" | "contact">("next");
  const [type, setType] = useState<ActivityType>("call");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(() => toFortalezaInput(new Date(Date.now() + 86_400_000)));
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Cada modo tem a sua data sugerida; o aviso do modo anterior não vale mais.
  useEffect(() => { setDue(toFortalezaInput(mode === "contact" ? new Date() : new Date(Date.now() + 86_400_000))); setError(null); }, [mode]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle = title.trim() || (mode === "contact" ? `${ACTIVITY_TYPE_LABEL[type]} realizada` : ACTIVITY_TYPE_LABEL[type]);
    const invalidDue = due ? dateFieldError(due) : "Informe a data e a hora.";
    if (invalidDue) return setError(invalidDue);
    // A tarefa fica com o responsável pelo negócio: o vendedor só enxerga o que é dele.
    const ownerId = ctx.membersById.get(opp.owner_id ?? "")?.is_active ? opp.owner_id : user?.id ?? null;
    add.mutate(
      { type, title: finalTitle, description: description || null, dueAt: fromFortalezaInput(due), ownerId, completed: mode === "contact" },
      { onSuccess: () => { setTitle(""); setDescription(""); setError(null); } },
    );
  };

  const open = items.filter((a) => !a.completed_at).sort((a, b) => a.due_at.localeCompare(b.due_at));
  const done = items.filter((a) => a.completed_at).sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-border/70 bg-muted/40 p-4" noValidate>
        <div role="radiogroup" aria-label="Tipo de registro" className="flex gap-1 rounded-xl bg-muted p-1">
          {([["next", "Criar próxima atividade", CalendarPlus], ["contact", "Registrar contato realizado", CheckCircle2]] as const).map(([value, label, Icon]) => (
            <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
              className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm",
                mode === value && "bg-surface text-foreground shadow-card")}>
              <Icon className="size-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Tipo" htmlFor="act-type">
            <Select id="act-type" value={type} onChange={(e) => setType(e.currentTarget.value as ActivityType)}>
              {ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{ACTIVITY_TYPE_LABEL[t]}</option>)}
            </Select>
          </FormField>
          <FormField label={mode === "contact" ? "Quando foi" : "Quando"} htmlFor="act-due" error={error}>
            <Input id="act-due" type="datetime-local" min={DATE_TIME_MIN} max={DATE_TIME_MAX} value={due} onChange={(e) => setDue(e.currentTarget.value)} />
          </FormField>
        </div>
        <FormField label="Título" htmlFor="act-title" hint="Opcional">
          <Input id="act-title" value={title} maxLength={200} onChange={(e) => setTitle(e.currentTarget.value)} />
        </FormField>
        <FormField label="Descrição" htmlFor="act-desc" hint="Opcional">
          <Textarea id="act-desc" className="min-h-16" value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
        </FormField>
        <Button type="submit" className="self-start" disabled={add.isPending}>
          {add.isPending ? "Salvando…" : mode === "contact" ? "Registrar contato" : "Criar atividade"}
        </Button>
      </form>

      <section aria-label="Atividades pendentes" className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Pendentes ({open.length})</h3>
        {open.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma atividade pendente. Crie a próxima para não deixar a oportunidade parada.</p> : null}
        {open.map((a) => {
          const late = new Date(a.due_at).getTime() < ctx.now.getTime();
          return (
            <div key={a.id} className={cn("flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-surface p-3 shadow-card", late && "border-l-4 border-l-danger")}>
              <div className="min-w-0">
                <p className="text-sm font-medium">{a.title}</p>
                <p className={cn("flex items-center gap-1 text-xs text-muted-foreground", late && "text-danger")}>
                  <Clock3 className="size-3.5" aria-hidden /> {ACTIVITY_TYPE_LABEL[a.activity_type]} · {dt(a.due_at)}{late ? " · atrasada" : ""}
                </p>
                {a.description ? <p className="mt-1 text-xs text-muted-foreground">{a.description}</p> : null}
              </div>
              <Button size="sm" variant="secondary" disabled={complete.isPending} onClick={() => complete.mutate(a.id)}>
                <CheckCircle2 /> Concluir
              </Button>
            </div>
          );
        })}
      </section>

      <section aria-label="Atividades concluídas" className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Concluídas ({done.length})</h3>
        {done.map((a) => (
          <div key={a.id} className="rounded-xl border border-border/70 bg-surface/60 p-3">
            <p className="text-sm">{a.title}</p>
            <p className="text-xs text-muted-foreground">{ACTIVITY_TYPE_LABEL[a.activity_type]} · concluída em {dt(a.completed_at!)} · {memberName(ctx.membersById.get(a.created_by ?? ""))}</p>
            {a.description ? <p className="mt-1 text-xs text-muted-foreground">{a.description}</p> : null}
          </div>
        ))}
      </section>
    </div>
  );
}

// --- Observações -------------------------------------------------------------

function NotesTab({ opp, ctx, items }: { opp: Opportunity; ctx: Ctx; items: Note[] }) {
  const add = useAddNote(opp);
  const [body, setBody] = useState("");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    add.mutate(body, { onSuccess: () => setBody("") });
  };
  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <Label htmlFor="note-body">Nova observação</Label>
        <Textarea id="note-body" maxLength={10000} value={body} onChange={(e) => setBody(e.currentTarget.value)} placeholder="Ex.: cliente pediu orçamento com e sem baterias" />
        <Button type="submit" className="self-start" disabled={add.isPending || !body.trim()}><MessageSquarePlus /> {add.isPending ? "Salvando…" : "Adicionar observação"}</Button>
      </form>
      {items.length === 0 ? <EmptyState icon={MessageSquarePlus} title="Sem observações" description="Registre combinados, dúvidas e detalhes do cliente." className="py-10" /> : null}
      <ul className="flex flex-col gap-2">
        {items.map((n) => (
          <li key={n.id} className="rounded-xl border border-border/70 bg-surface p-3 shadow-card">
            <p className="text-sm whitespace-pre-wrap">{n.body}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{memberName(ctx.membersById.get(n.created_by ?? ""))} · {dt(n.created_at)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// --- Histórico ---------------------------------------------------------------

function describeEntry(e: AuditEntry, ctx: Ctx, activities: Activity[]) {
  const ch = e.changes ?? {};
  const val = (k: string, side: "old" | "new") => (ch[k] ? (ch[k] as { old: unknown; new: unknown })[side] : undefined);
  if (e.entity_type === "opportunity") {
    switch (e.action) {
      case "created": return "Oportunidade criada";
      case "stage_changed": {
        const from = (val("stage_name", "old") as string) ?? ctx.stagesById.get(val("stage_id", "old") as string)?.name ?? "—";
        const to = (val("stage_name", "new") as string) ?? ctx.stagesById.get(val("stage_id", "new") as string)?.name ?? "—";
        const reason = val("lost_reason", "new") as string | undefined;
        return `Movida de "${from}" para "${to}"${reason ? ` · motivo: ${reason}` : ""}`;
      }
      case "owner_changed": {
        const from = memberName(ctx.membersById.get(val("owner_id", "old") as string));
        const to = memberName(ctx.membersById.get(val("owner_id", "new") as string));
        return `Responsável: ${from} → ${to}`;
      }
      case "archived": return "Oportunidade arquivada";
      case "sent_to_pipeline": return e.description ?? "Enviada para outro funil";
      default: return `Informações alteradas${changedFieldsLabel(ch) ? `: ${changedFieldsLabel(ch)}` : ""}`;
    }
  }
  if (e.entity_type === "activity") {
    const title = (val("title", "new") as string) ?? activities.find((a) => a.id === e.entity_id)?.title ?? "";
    if (e.action === "created") return val("completed_at", "new") ? `Contato registrado: ${title}` : `Atividade criada: ${title}`;
    if (e.action === "updated" && val("completed_at", "new")) return `Atividade concluída: ${activities.find((a) => a.id === e.entity_id)?.title ?? ""}`;
    if (e.action === "deleted") return `Atividade excluída: ${val("title", "old") ?? ""}`;
    return "Atividade alterada";
  }
  if (e.entity_type === "note") return e.action === "created" ? "Observação adicionada" : e.action === "deleted" ? "Observação excluída" : "Observação editada";
  return e.description ?? e.action;
}

function HistoryTab({ ctx, entries, activities }: { ctx: Ctx; entries: AuditEntry[]; activities: Activity[] }) {
  if (entries.length === 0) return <EmptyState icon={History} title="Sem histórico" description="As movimentações aparecem aqui assim que acontecem." className="py-10" />;
  return (
    <ol className="relative flex flex-col gap-4 border-l border-border pl-5" aria-label="Histórico da oportunidade">
      {entries.map((e) => (
        <li key={e.id} className="relative">
          <span aria-hidden className={cn("absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full ring-4 ring-surface",
            e.action === "stage_changed" ? "bg-primary dark:bg-accent" : "bg-muted-foreground/50")} />
          <p className="text-sm">{describeEntry(e, ctx, activities)}</p>
          <p className="text-xs text-muted-foreground">
            {e.actor_id ? memberName(ctx.membersById.get(e.actor_id)) : "Sistema"} · <time dateTime={e.occurred_at}>{dt(e.occurred_at)}</time>
          </p>
        </li>
      ))}
    </ol>
  );
}

