/** Detalhes de uma atividade (com edição) e o diálogo "Mudar data". */
import { AlertTriangle, CalendarClock, Check, Pencil, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/field";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABEL, type ActivityType } from "@/core/shared/activities";
import { DATE_TIME_MAX, DATE_TIME_MIN, dateFieldError, formatDateTime, fromFortalezaInput, toFortalezaInput } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { opportunityHref } from "@/modules/sales-pipeline";
import { isActivityOverdue } from "../domain/calendar";
import { useEditCalendarActivity } from "../hooks/use-calendar";
import type { CalendarActivity } from "../types";
import type { ItemContext } from "./activity-item";
import { ACTIVITY_STYLE } from "@/core/shared/activity-style";
import { HIDDEN_CLIENT, HIDDEN_OPPORTUNITY, ownerLabel, taskActions } from "./view-logic";

const linkClass = "font-medium text-primary underline-offset-4 hover:underline dark:text-accent";

export function ActivitySheet({ activity: a, ctx, onClose }: { activity: CalendarActivity | null; ctx: ItemContext; onClose: () => void }) {
  return (
    <Sheet open={a !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="max-w-lg">
        {a ? <Details key={a.id} activity={a} ctx={ctx} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function Details({ activity: a, ctx }: { activity: CalendarActivity; ctx: ItemContext }) {
  const [editing, setEditing] = useState(false);
  const style = ACTIVITY_STYLE[a.activity_type];
  const Icon = style.icon;
  const done = a.completed_at !== null;
  const overdue = isActivityOverdue(a, ctx.now);
  const actions = taskActions(a, ctx.seesTeam);

  return (
    <>
      <SheetHeader>
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Icon className={cn("size-4", style.text)} aria-hidden /> {ACTIVITY_TYPE_LABEL[a.activity_type]}
          {overdue ? <Badge variant="danger"><AlertTriangle className="size-3" aria-hidden /> Atrasada</Badge> : null}
          {done ? <Badge variant="success"><Check className="size-3" aria-hidden /> Concluída</Badge> : null}
        </span>
        <SheetTitle className={cn("break-words", done && "line-through")}>{a.title}</SheetTitle>
        <SheetDescription className={cn(overdue && "text-danger")}>{formatDateTime(a.due_at, { dateStyle: "full" })}</SheetDescription>
      </SheetHeader>
      <SheetBody className="flex flex-col gap-5">
        <div className="flex flex-col gap-2 sm:flex-row">
          {!done ? (
            <>
              <Button className="h-11" disabled={ctx.busyId === a.id} onClick={() => ctx.onToggle(a)}><Check /> Concluir</Button>
              <Button variant="secondary" className="h-11" onClick={() => ctx.onReschedule(a)}><CalendarClock /> Mudar data</Button>
            </>
          ) : actions.reopen ? (
            <Button variant="secondary" className="h-11" disabled={ctx.busyId === a.id} onClick={() => ctx.onToggle(a)}><RotateCcw /> Reabrir</Button>
          ) : null}
          {actions.edit && !editing ? <Button variant="ghost" className="h-11" onClick={() => setEditing(true)}><Pencil /> Editar</Button> : null}
        </div>

        {editing && actions.edit ? <EditForm activity={a} onDone={() => setEditing(false)} /> : (
          <dl className="flex flex-col gap-4">
            <Row label="Cliente">
              {a.client_id && a.client_name
                ? <Link to={`/clientes/${a.client_id}`} className={linkClass}>{a.client_name}</Link>
                : <span className="text-muted-foreground">{a.client_id ? HIDDEN_CLIENT : "Sem cliente"}</span>}
            </Row>
            {a.opportunity_id ? (
              <Row label="Oportunidade">
                {a.opportunity_title
                  ? <Link to={opportunityHref(a.opportunity_id)} className={linkClass}>{a.opportunity_title}</Link>
                  : <span className="text-muted-foreground">{HIDDEN_OPPORTUNITY}</span>}
              </Row>
            ) : null}
            {a.pipeline_name ? <Row label="Funil">{a.pipeline_name}</Row> : null}
            <Row label="Responsável">{ownerLabel(a)}</Row>
            <Row label="Descrição">
              <span className="whitespace-pre-wrap break-words">{a.description || <span className="text-muted-foreground">Sem descrição</span>}</span>
            </Row>
            {a.completed_at ? <Row label="Concluída em">{formatDateTime(a.completed_at)}</Row> : null}
          </dl>
        )}
      </SheetBody>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function EditForm({ activity: a, onDone }: { activity: CalendarActivity; onDone: () => void }) {
  const save = useEditCalendarActivity();
  const [title, setTitle] = useState(a.title);
  const [type, setType] = useState<ActivityType>(a.activity_type);
  const [description, setDescription] = useState(a.description ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return setError("Mínimo 2 caracteres.");
    save.mutate({ id: a.id, edit: { title, type, description } }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <FormField label="Título" htmlFor="cal-edit-title" error={error}>
        <Input id="cal-edit-title" value={title} maxLength={200} onChange={(e) => setTitle(e.currentTarget.value)} />
      </FormField>
      <FormField label="Tipo" htmlFor="cal-edit-type">
        <Select id="cal-edit-type" value={type} onChange={(e) => setType(e.currentTarget.value as ActivityType)}>
          {ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{ACTIVITY_TYPE_LABEL[t]}</option>)}
        </Select>
      </FormField>
      <FormField label="Descrição" htmlFor="cal-edit-description">
        <Textarea id="cal-edit-description" value={description} maxLength={10000} onChange={(e) => setDescription(e.currentTarget.value)} />
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" className="max-sm:h-11" disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar"}</Button>
        <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onDone}>Cancelar</Button>
      </div>
    </form>
  );
}

export function RescheduleDialog({ activity: a, pending, onConfirm, onClose }: {
  activity: CalendarActivity; pending: boolean; onConfirm: (dueAt: string) => void; onClose: () => void;
}) {
  const [due, setDue] = useState(() => toFortalezaInput(new Date(a.due_at)));
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const invalid = due ? dateFieldError(due) : "Informe a data e a hora.";
    if (invalid) return setError(invalid);
    onConfirm(fromFortalezaInput(due));
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1">
            <DialogTitle>Mudar data</DialogTitle>
            <DialogDescription className="break-words">{a.title}</DialogDescription>
          </div>
          <FormField label="Nova data e hora (Fortaleza)" htmlFor="cal-new-due" error={error}>
            <Input id="cal-new-due" type="datetime-local" min={DATE_TIME_MIN} max={DATE_TIME_MAX} value={due} onChange={(e) => setDue(e.currentTarget.value)} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>Cancelar</Button>
            <Button type="submit" className="max-sm:h-11" disabled={pending}>{pending ? "Salvando…" : "Salvar data"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
