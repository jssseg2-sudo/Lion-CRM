/** Atividade na tela: cartão (Agenda, Dia, celular) e etiqueta compacta (Mês e Semana no computador). */
import { useDraggable } from "@dnd-kit/core";
import { AlertTriangle, CalendarClock, Check, RotateCcw } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ACTIVITY_TYPE_LABEL } from "@/core/shared/activities";
import { cn } from "@/lib/utils";
import { isActivityOverdue } from "../domain/calendar";
import type { CalendarActivity } from "../types";
import { ACTIVITY_STYLE } from "@/core/shared/activity-style";
import { contextLine, ownerLabel, taskActions, timeOf, whenLabel } from "./view-logic";

export type ItemContext = {
  now: Date;
  /** Supervisor, gerente e admin: mostra de quem é cada atividade. */
  seesTeam: boolean;
  busyId: string | null;
  onOpen: (a: CalendarActivity) => void;
  onToggle: (a: CalendarActivity) => void;
  onReschedule: (a: CalendarActivity) => void;
};

export function ActivityCard({ activity: a, ctx, day }: {
  activity: CalendarActivity; ctx: ItemContext;
  /** Informado quando a lista mistura dias (bloco de atrasadas). */
  day?: string;
}) {
  const style = ACTIVITY_STYLE[a.activity_type];
  const Icon = style.icon;
  const done = a.completed_at !== null;
  const overdue = isActivityOverdue(a, ctx.now);
  const { reopen } = taskActions(a, ctx.seesTeam);

  return (
    <li
      data-testid="calendar-activity"
      data-state={done ? "done" : overdue ? "overdue" : "open"}
      className={cn(
        "flex flex-col gap-2 rounded-xl border border-l-4 border-border/70 bg-surface p-3 shadow-card sm:flex-row sm:items-center sm:gap-3",
        style.bar,
        overdue && "border-danger/50 border-l-danger bg-danger/5",
        done && "bg-muted/40 shadow-none",
      )}
    >
      <button
        type="button"
        onClick={() => ctx.onOpen(a)}
        className={cn("flex min-w-0 flex-1 flex-col gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", done && "opacity-60")}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="font-mono font-medium text-foreground tabular-nums">{whenLabel(a.due_at, day)}</span>
          <span className="flex items-center gap-1">
            <Icon className={cn("size-3.5", style.text)} aria-hidden /> {ACTIVITY_TYPE_LABEL[a.activity_type]}
          </span>
          {overdue ? <Badge variant="danger"><AlertTriangle className="size-3" aria-hidden /> Atrasada</Badge> : null}
          {done ? <Badge variant="success"><Check className="size-3" aria-hidden /> Concluída</Badge> : null}
        </span>
        <span className={cn("text-sm font-semibold break-words", done && "line-through")}>{a.title}</span>
        <span className="truncate text-xs text-muted-foreground">{contextLine({ ...a, pipeline_name: null })}</span>
        {/* Linha própria: no celular o nome do funil sumia no corte do texto acima. */}
        {a.pipeline_name ? <span className="text-xs break-words text-muted-foreground">Funil {a.pipeline_name}</span> : null}
        {ctx.seesTeam ? (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Avatar name={ownerLabel(a)} className="size-5 text-[10px]" /> <span className="truncate">{ownerLabel(a)}</span>
          </span>
        ) : null}
      </button>
      <div className="flex shrink-0 gap-2">
        {!done ? (
          <>
            <Button variant="secondary" className="max-sm:h-11 max-sm:flex-1" disabled={ctx.busyId === a.id} onClick={() => ctx.onToggle(a)}>
              <Check /> Concluir
            </Button>
            <Button variant="ghost" className="max-sm:h-11 max-sm:flex-1" onClick={() => ctx.onReschedule(a)}>
              <CalendarClock /> Mudar data
            </Button>
          </>
        ) : reopen ? (
          <Button variant="ghost" className="max-sm:h-11 max-sm:flex-1" disabled={ctx.busyId === a.id} onClick={() => ctx.onToggle(a)}>
            <RotateCcw /> Reabrir
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** Etiqueta das grades. Arrastável (mouse) enquanto a atividade está em aberto. */
export function ActivityPill({ activity: a, ctx, tall = false }: { activity: CalendarActivity; ctx: ItemContext; tall?: boolean }) {
  const done = a.completed_at !== null;
  const { reopen, drag } = taskActions(a, ctx.seesTeam);
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: a.id, disabled: !drag });

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      onClick={(e) => e.stopPropagation()}
      className={cn(isDragging && "opacity-40", drag && "cursor-grab")}
    >
      <ActivityPillView activity={a} ctx={ctx} tall={tall}>
        {!done || reopen ? (
          <button
            type="button"
            disabled={ctx.busyId === a.id}
            aria-label={done ? `Reabrir ${a.title}` : `Concluir ${a.title}`}
            title={done ? "Reabrir" : "Concluir"}
            onClick={() => ctx.onToggle(a)}
            className={cn("flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring", tall && "max-lg:self-end")}
          >
            {done ? <RotateCcw className="size-3.5" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
          </button>
        ) : null}
      </ActivityPillView>
    </li>
  );
}

export function ActivityPillView({ activity: a, ctx, tall = false, children }: {
  activity: CalendarActivity; ctx: ItemContext; tall?: boolean; children?: React.ReactNode;
}) {
  const style = ACTIVITY_STYLE[a.activity_type];
  const Icon = style.icon;
  const done = a.completed_at !== null;
  const overdue = isActivityOverdue(a, ctx.now);
  const description = [
    timeOf(a.due_at), ACTIVITY_TYPE_LABEL[a.activity_type], a.title, contextLine(a),
    ctx.seesTeam ? ownerLabel(a) : null, overdue ? "Atrasada" : null, done ? "Concluída" : null,
  ].filter(Boolean).join(" · ");

  return (
    <div
      data-testid="calendar-pill"
      data-state={done ? "done" : overdue ? "overdue" : "open"}
      className={cn(
        "flex items-center gap-1 rounded-lg border border-l-4 border-border/70 bg-surface py-0.5 pr-0.5 pl-1.5 text-xs shadow-card",
        tall && "max-lg:flex-col max-lg:items-stretch max-lg:gap-0 max-lg:pr-1",
        style.bar,
        overdue && "border-danger/50 border-l-danger bg-danger/10 text-danger",
        done && "bg-muted/60 shadow-none",
      )}
    >
      <button
        type="button"
        onClick={() => ctx.onOpen(a)}
        aria-label={description}
        title={description}
        className={cn("flex min-w-0 flex-1 cursor-pointer gap-1 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring", tall ? "flex-col py-1" : "flex-wrap items-center", done && "opacity-60")}
      >
        <span className="flex shrink-0 items-center gap-1">
          {overdue
            ? <AlertTriangle className="size-3 shrink-0 text-danger" aria-hidden />
            : <Icon className={cn("size-3 shrink-0", style.text)} aria-hidden />}
          <span className="font-mono tabular-nums">{timeOf(a.due_at)}</span>
          {ctx.seesTeam && tall ? <Avatar name={ownerLabel(a)} className="size-4 text-[8px]" /> : null}
        </span>
        <span className={cn("min-w-0 font-medium", tall ? "line-clamp-2 break-words" : "min-w-14 flex-1 truncate", done && "line-through")}>{a.title}</span>
        {tall ? <span className="truncate text-muted-foreground">{a.client_name ?? ""}</span> : null}
        {ctx.seesTeam && !tall ? <Avatar name={ownerLabel(a)} className="size-4 text-[8px]" /> : null}
      </button>
      {children}
    </div>
  );
}
