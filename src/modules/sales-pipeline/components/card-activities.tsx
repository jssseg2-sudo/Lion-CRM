import { ArrowRightLeft, CalendarPlus, CheckCircle2, Clock3, History, MessageSquarePlus, StickyNote, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { StaleData } from "@/components/feedback/stale-data";
import { EmptyState, ErrorState, Spinner } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { FormField, Input, Label, Select, Textarea } from "@/components/ui/field";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { ACTIVITY_STYLE } from "@/core/shared/activity-style";
import { DATE_TIME_MAX, DATE_TIME_MIN, dateFieldError, formatDateTime, fromFortalezaInput, toFortalezaInput } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { seesAllRecords } from "@/modules/members";
import { filterTimeline, responsibleOf } from "../domain/card";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABEL, memberName } from "../domain/labels";
import { useCardActivities, useCardPassages, useCardTimeline } from "../hooks/use-card";
import { useAddActivity, useAddNote, useCompleteActivity } from "../hooks/use-pipeline";
import type { ActivityType, DirectoryMember, Opportunity, TimelineItem, TimelineType } from "../types";

type Ctx = { membersById: Map<string, DirectoryMember>; now: Date };
type Mode = "next" | "contact" | "note";

const dt = (iso: string) => formatDateTime(iso);

const MODES: [Mode, string, LucideIcon][] = [
  ["next", "Próxima atividade", CalendarPlus],
  ["contact", "Contato feito", CheckCircle2],
  ["note", "Nota", StickyNote],
];

const TYPE_LABEL: Record<TimelineType, string> = { note: "Nota", ...ACTIVITY_TYPE_LABEL, movement: "Movimentação" };
const TYPE_OPTIONS: TimelineType[] = ["note", ...ACTIVITY_TYPES, "movement"];

/** Registrar, ver o que falta fazer e a linha do tempo do card, de todos os funis. */
export function CardActivities({ opp, ctx }: { opp: Opportunity; ctx: Ctx }) {
  return (
    <div className="flex flex-col gap-5">
      <EntryForm opp={opp} ctx={ctx} />
      <Pending opp={opp} ctx={ctx} />
      <Timeline opp={opp} ctx={ctx} />
    </div>
  );
}

function EntryForm({ opp, ctx }: { opp: Opportunity; ctx: Ctx }) {
  const { user } = useAuth();
  const manages = seesAllRecords(useCompany().current.commercial_role);
  const add = useAddActivity(opp);
  const addNote = useAddNote(opp);
  const [mode, setMode] = useState<Mode>("next");
  const [type, setType] = useState<ActivityType>("call");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(() => toFortalezaInput(new Date(Date.now() + 86_400_000)));
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Cada modo tem a sua data sugerida; o aviso do modo anterior não vale mais.
  useEffect(() => { setDue(toFortalezaInput(mode === "contact" ? new Date() : new Date(Date.now() + 86_400_000))); setError(null); }, [mode]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "note") {
      if (body.trim()) addNote.mutate(body, { onSuccess: () => setBody("") });
      return;
    }
    const finalTitle = title.trim() || (mode === "contact" ? `${ACTIVITY_TYPE_LABEL[type]} realizada` : ACTIVITY_TYPE_LABEL[type]);
    const invalidDue = due ? dateFieldError(due) : "Informe a data e a hora.";
    if (invalidDue) return setError(invalidDue);
    // Vendedor só cria tarefa para si; a gestão deixa com quem cuida do card neste funil.
    const responsible = ctx.membersById.get(responsibleOf(opp) ?? "");
    const ownerId = manages && responsible?.is_active ? responsible.user_id : user?.id ?? null;
    add.mutate(
      { type, title: finalTitle, description: description || null, dueAt: fromFortalezaInput(due), ownerId, completed: mode === "contact" },
      { onSuccess: () => { setTitle(""); setDescription(""); setError(null); } },
    );
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-border/70 bg-muted/40 p-4" noValidate>
      <div role="radiogroup" aria-label="Tipo de registro" className="flex gap-1 rounded-xl bg-muted p-1">
        {MODES.map(([value, label, Icon]) => (
          <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
            className={cn("flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9 sm:text-sm",
              mode === value && "bg-surface text-foreground shadow-card")}>
            <Icon className="size-4 shrink-0" aria-hidden /> {label}
          </button>
        ))}
      </div>
      {mode === "note" ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="note-body">Nova observação</Label>
            <Textarea id="note-body" maxLength={10000} value={body} onChange={(e) => setBody(e.currentTarget.value)} placeholder="Ex.: cliente pediu orçamento com e sem baterias" />
          </div>
          <Button type="submit" className="self-start" disabled={addNote.isPending || !body.trim()}>
            <MessageSquarePlus /> {addNote.isPending ? "Salvando…" : "Adicionar observação"}
          </Button>
        </>
      ) : (
        <>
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
        </>
      )}
    </form>
  );
}

function Loading({ query }: { query: { isPending: boolean; error: Error | null; refetch: () => unknown } }) {
  if (query.isPending) return <div className="flex justify-center py-6"><Spinner /></div>;
  return <ErrorState description={query.error?.message}><Button variant="secondary" onClick={() => query.refetch()}>Tentar de novo</Button></ErrorState>;
}

function Pending({ opp, ctx }: { opp: Opportunity; ctx: Ctx }) {
  const { user } = useAuth();
  const manages = seesAllRecords(useCompany().current.commercial_role);
  const activities = useCardActivities(opp.id);
  const complete = useCompleteActivity(opp.id);
  if (!activities.data) return <Loading query={activities} />;
  const open = activities.data.filter((a) => !a.completed_at).sort((a, b) => a.due_at.localeCompare(b.due_at));

  return (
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
                <Clock3 className="size-3.5 shrink-0" aria-hidden /> {ACTIVITY_TYPE_LABEL[a.activity_type]} · {dt(a.due_at)}{late ? " · atrasada" : ""}
              </p>
              {a.description ? <p className="mt-1 text-xs text-muted-foreground">{a.description}</p> : null}
            </div>
            {/* O banco só deixa concluir a própria tarefa (ou a gestão). */}
            {manages || a.owner_id === user?.id ? (
              <Button size="sm" variant="secondary" className="max-sm:h-11" disabled={complete.isPending} onClick={() => complete.mutate(a.id)}>
                <CheckCircle2 /> Concluir
              </Button>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

function Timeline({ opp, ctx }: { opp: Opportunity; ctx: Ctx }) {
  const timeline = useCardTimeline(opp.id);
  const passages = useCardPassages(opp.id);
  const [type, setType] = useState<TimelineType | "">("");
  const [funnel, setFunnel] = useState("");

  // Funis do card e os que só aparecem no passado (o card já saiu).
  const funnels = new Map<string, string>();
  for (const p of passages.data ?? []) funnels.set(p.pipeline_id, p.pipeline?.name ?? "Funil");
  for (const i of timeline.data ?? []) if (i.pipeline_id && i.pipeline_name) funnels.set(i.pipeline_id, i.pipeline_name);

  const items = filterTimeline(timeline.data ?? [], type, funnel);

  return (
    <section aria-labelledby="card-timeline-title" className="flex flex-col gap-3">
      <h3 id="card-timeline-title" className="text-sm font-semibold">Linha do tempo</h3>
      {!timeline.data ? <Loading query={timeline} /> : (
        <StaleData error={timeline.error} onRetry={() => timeline.refetch()}>
          <div className="grid grid-cols-2 gap-2">
            <Select aria-label="Filtrar por tipo" className="max-sm:h-11" value={type} onChange={(e) => setType(e.currentTarget.value as TimelineType | "")}>
              <option value="">Todos os tipos</option>
              {TYPE_OPTIONS.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </Select>
            <Select aria-label="Filtrar por funil" className="max-sm:h-11" value={funnel} onChange={(e) => setFunnel(e.currentTarget.value)}>
              <option value="">Todos os funis</option>
              {[...funnels].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </Select>
          </div>
          {items.length === 0 ? (
            <EmptyState icon={History} title={type || funnel ? "Nada com esses filtros" : "Sem registros"} className="py-8"
              description={type || funnel ? "Troque o tipo ou o funil para ver o resto." : "Atividades, notas e movimentações aparecem aqui."} />
          ) : (
            <ol aria-label="Linha do tempo do card" className="flex flex-col gap-2">
              {items.map((i) => <Entry key={`${i.kind}-${i.id}`} item={i} ctx={ctx} />)}
            </ol>
          )}
        </StaleData>
      )}
    </section>
  );
}

function Entry({ item, ctx }: { item: TimelineItem; ctx: Ctx }) {
  const style = item.kind === "activity" ? ACTIVITY_STYLE[item.type as ActivityType] : null;
  const Icon = style?.icon ?? (item.kind === "note" ? StickyNote : ArrowRightLeft);
  const author = item.author_id ? memberName(ctx.membersById.get(item.author_id)) : "Sistema";
  const late = item.kind === "activity" && !item.completed_at && item.due_at && new Date(item.due_at).getTime() < ctx.now.getTime();

  return (
    <li className="flex gap-3 rounded-xl border border-border/70 bg-surface p-3">
      <Icon className={cn("mt-0.5 size-4 shrink-0", style?.text ?? "text-muted-foreground")} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          {TYPE_LABEL[item.type]}{item.pipeline_name ? ` · ${item.pipeline_name}` : ""}
        </p>
        {item.kind === "note"
          ? <p className="text-sm break-words whitespace-pre-wrap">{item.body}</p>
          : <p className="text-sm break-words">{item.title}</p>}
        {item.kind === "activity" && item.body ? <p className="text-xs break-words whitespace-pre-wrap text-muted-foreground">{item.body}</p> : null}
        {item.kind === "movement" && item.body ? <p className="text-xs break-words text-muted-foreground">Motivo: {item.body}</p> : null}
        {item.kind === "activity" && item.due_at ? (
          <p className={cn("text-xs text-muted-foreground", late && "text-danger")}>
            {item.completed_at ? `Concluída em ${dt(item.completed_at)}` : `Marcada para ${dt(item.due_at)}${late ? " · atrasada" : ""}`}
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">{author} · <time dateTime={item.occurred_at}>{dt(item.occurred_at)}</time></p>
      </div>
    </li>
  );
}
