/** Visões Mês, Semana, Dia e Agenda. Recebem as atividades prontas; quem consulta é a página. */
import {
  DndContext, DragOverlay, MouseSensor, pointerWithin, useDroppable, useSensor, useSensors, type DragEndEvent,
} from "@dnd-kit/core";
import { CalendarDays, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { EmptyState } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { ACTIVITY_TYPES, ACTIVITY_TYPE_LABEL } from "@/core/shared/activities";
import { cn } from "@/lib/utils";
import { isActivityOverdue } from "../domain/calendar";
import type { CalendarActivity } from "../types";
import { ActivityCard, ActivityPill, ActivityPillView, type ItemContext } from "./activity-item";
import { ACTIVITY_STYLE } from "@/core/shared/activity-style";
import {
  agendaDayLabel, agendaGroups, groupByDay, longDayLabel, monthWeeks, shortDayLabel, weekDays, weekdayShort,
} from "./view-logic";

type GridProps = {
  anchor: string;
  today: string;
  items: CalendarActivity[];
  ctx: ItemContext;
  isMobile: boolean;
  onCreate: (day: string) => void;
  onOpenDay: (day: string) => void;
  onSelectDay: (day: string) => void;
  onMove: (activity: CalendarActivity, day: string) => void;
};

/** Arrastar só com mouse; no celular (e pelo teclado) usa-se o botão "Mudar data". */
function DragArea({ items, ctx, onMove, children }: {
  items: CalendarActivity[]; ctx: ItemContext; onMove: GridProps["onMove"]; children: ReactNode;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const active = items.find((a) => a.id === activeId) ?? null;
  const end = (e: DragEndEvent) => {
    setActiveId(null);
    const activity = items.find((a) => a.id === e.active.id);
    if (activity && e.over) onMove(activity, String(e.over.id));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={(e) => setActiveId(String(e.active.id))}
      onDragEnd={end} onDragCancel={() => setActiveId(null)}>
      {children}
      <DragOverlay dropAnimation={null}>
        {active ? <div className="w-44 rotate-1"><ActivityPillView activity={active} ctx={ctx} /></div> : null}
      </DragOverlay>
    </DndContext>
  );
}

const MONTH_VISIBLE = 3;

export function MonthView(props: GridProps) {
  return props.isMobile ? <MonthMobile {...props} /> : <MonthDesktop {...props} />;
}

function MonthDesktop({ anchor, today, items, ctx, onCreate, onOpenDay, onMove }: GridProps) {
  const weeks = monthWeeks(anchor);
  const byDay = groupByDay(items);
  return (
    <DragArea items={items} ctx={ctx} onMove={onMove}>
      <div className="overflow-hidden rounded-2xl border border-border/70 bg-surface shadow-card">
        <div className="grid grid-cols-7 border-b border-border/70 bg-muted/50">
          {weeks[0].map((day) => (
            <div key={day} className="px-2 py-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{weekdayShort(day)}</div>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} className="grid grid-cols-7 border-b border-border/70 last:border-b-0">
            {week.map((day) => (
              <MonthCell key={day} day={day} outside={day.slice(0, 7) !== anchor.slice(0, 7)} today={day === today}
                items={byDay.get(day) ?? []} ctx={ctx} onCreate={onCreate} onOpenDay={onOpenDay} />
            ))}
          </div>
        ))}
      </div>
    </DragArea>
  );
}

function MonthCell({ day, outside, today, items, ctx, onCreate, onOpenDay }: {
  day: string; outside: boolean; today: boolean; items: CalendarActivity[]; ctx: ItemContext;
  onCreate: GridProps["onCreate"]; onOpenDay: GridProps["onOpenDay"];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  const hidden = items.length - MONTH_VISIBLE;
  return (
    <div
      ref={setNodeRef}
      data-testid="calendar-day"
      data-day={day}
      onClick={() => onCreate(day)}
      className={cn(
        "group flex min-h-32 min-w-0 cursor-pointer flex-col gap-1 border-r border-border/70 p-1.5 transition-colors last:border-r-0 hover:bg-muted/40",
        outside && "bg-muted/30 text-muted-foreground",
        isOver && "bg-highlight/70",
      )}
    >
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpenDay(day); }}
          aria-label={`Abrir o dia ${longDayLabel(day)}`}
          aria-current={today ? "date" : undefined}
          className={cn(
            "flex size-7 cursor-pointer items-center justify-center rounded-full font-mono text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
            today && "bg-primary font-bold text-primary-foreground hover:bg-primary/90",
          )}
        >
          {Number(day.slice(8))}
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onCreate(day); }}
          aria-label={`Nova atividade em ${shortDayLabel(day)}`}
          className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover:opacity-100 hover:bg-muted focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
      <ul className="flex flex-col gap-1">
        {items.slice(0, MONTH_VISIBLE).map((a) => <ActivityPill key={a.id} activity={a} ctx={ctx} />)}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onOpenDay(day); }}
          className={cn(
            "cursor-pointer self-start rounded px-1 text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring dark:text-accent",
            items.slice(MONTH_VISIBLE).some((a) => isActivityOverdue(a, ctx.now)) && "text-danger dark:text-danger",
          )}
        >
          +{hidden} {hidden === 1 ? "atividade" : "atividades"}
        </button>
      ) : null}
    </div>
  );
}

/** No celular a grade é só um mapa do mês; o dia tocado aparece em lista logo abaixo. */
function MonthMobile({ anchor, today, items, ctx, onCreate, onSelectDay }: GridProps) {
  const weeks = monthWeeks(anchor);
  const byDay = groupByDay(items);
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-border/70 bg-surface p-1.5 shadow-card">
        <div className="grid grid-cols-7">
          {weeks[0].map((day) => (
            <span key={day} className="py-1 text-center text-[10px] font-medium text-muted-foreground uppercase">{weekdayShort(day)}</span>
          ))}
        </div>
        {weeks.map((week) => (
          <div key={week[0]} className="grid grid-cols-7">
            {week.map((day) => {
              const list = byDay.get(day) ?? [];
              const late = list.filter((a) => isActivityOverdue(a, ctx.now)).length;
              const selected = day === anchor;
              return (
                <button
                  key={day}
                  type="button"
                  data-testid="calendar-day"
                  data-day={day}
                  onClick={() => onSelectDay(day)}
                  aria-pressed={selected}
                  aria-label={`${longDayLabel(day)}: ${list.length} ${list.length === 1 ? "atividade" : "atividades"}${late ? `, ${late} em atraso` : ""}`}
                  className={cn(
                    "flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    day.slice(0, 7) !== anchor.slice(0, 7) && "text-muted-foreground opacity-50",
                    day === today && "font-bold ring-1 ring-primary ring-inset dark:ring-accent",
                    selected && "bg-primary text-primary-foreground",
                  )}
                >
                  <span className="font-mono text-sm">{Number(day.slice(8))}</span>
                  <span className="flex h-3 items-center gap-0.5" aria-hidden>
                    {late ? (
                      <span className="rounded-sm bg-danger px-1 text-[9px] leading-3 font-bold text-danger-foreground">!{late}</span>
                    ) : (
                      list.slice(0, 3).map((a) => (
                        <span key={a.id} className={cn("size-1.5 rounded-full bg-current", !selected && ACTIVITY_STYLE[a.activity_type].text, a.completed_at && "opacity-40")} />
                      ))
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <DayView anchor={anchor} items={items} ctx={ctx} onCreate={onCreate} />
    </div>
  );
}

export function WeekView({ anchor, today, items, ctx, isMobile, onCreate, onOpenDay, onMove }: GridProps) {
  const days = weekDays(anchor);
  const byDay = groupByDay(items);

  if (isMobile) {
    return (
      <div className="flex flex-col gap-4">
        {days.map((day) => (
          <section key={day} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className={cn("text-sm font-semibold", day === today && "text-primary dark:text-accent")}>{agendaDayLabel(day, today)}</h3>
              <Button variant="ghost" size="icon" aria-label={`Nova atividade em ${shortDayLabel(day)}`} onClick={() => onCreate(day)}><Plus /></Button>
            </div>
            {byDay.has(day) ? (
              <ul className="flex flex-col gap-2">{byDay.get(day)!.map((a) => <ActivityCard key={a.id} activity={a} ctx={ctx} />)}</ul>
            ) : (
              <p className="text-xs text-muted-foreground">Nada marcado.</p>
            )}
          </section>
        ))}
      </div>
    );
  }

  return (
    <DragArea items={items} ctx={ctx} onMove={onMove}>
      <div className="grid grid-cols-7 overflow-hidden rounded-2xl border border-border/70 bg-surface shadow-card">
        {days.map((day) => (
          <WeekColumn key={day} day={day} today={day === today} items={byDay.get(day) ?? []} ctx={ctx} onCreate={onCreate} onOpenDay={onOpenDay} />
        ))}
      </div>
    </DragArea>
  );
}

function WeekColumn({ day, today, items, ctx, onCreate, onOpenDay }: {
  day: string; today: boolean; items: CalendarActivity[]; ctx: ItemContext;
  onCreate: GridProps["onCreate"]; onOpenDay: GridProps["onOpenDay"];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: day });
  return (
    <div
      ref={setNodeRef}
      data-testid="calendar-day"
      data-day={day}
      onClick={() => onCreate(day)}
      className={cn("flex min-h-[28rem] min-w-0 cursor-pointer flex-col gap-1.5 border-r border-border/70 p-1.5 last:border-r-0 hover:bg-muted/40", isOver && "bg-highlight/70")}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onOpenDay(day); }}
        aria-label={`Abrir o dia ${longDayLabel(day)}`}
        aria-current={today ? "date" : undefined}
        className={cn(
          "cursor-pointer rounded-lg px-2 py-1 text-left text-xs font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
          today && "bg-primary text-primary-foreground hover:bg-primary/90",
        )}
      >
        {weekdayShort(day)} <span className="font-mono">{shortDayLabel(day)}</span>
      </button>
      <ul className="flex flex-col gap-1.5">
        {items.map((a) => <ActivityPill key={a.id} activity={a} ctx={ctx} tall />)}
      </ul>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onCreate(day); }}
        aria-label={`Nova atividade em ${shortDayLabel(day)}`}
        className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-border py-1.5 text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus className="size-3.5" aria-hidden /> Nova
      </button>
    </div>
  );
}

export function DayView({ anchor, items, ctx, onCreate }: Pick<GridProps, "anchor" | "items" | "ctx" | "onCreate">) {
  const list = groupByDay(items).get(anchor) ?? [];
  if (list.length === 0) {
    return (
      <EmptyState icon={CalendarDays} title="Nada marcado neste dia" className="py-8" description={longDayLabel(anchor)}>
        <Button variant="secondary" className="max-sm:h-11" onClick={() => onCreate(anchor)}><Plus /> Nova atividade neste dia</Button>
      </EmptyState>
    );
  }
  return (
    <section className="flex flex-col gap-2" aria-label={longDayLabel(anchor)}>
      <h3 className="text-sm font-semibold">{longDayLabel(anchor)}</h3>
      <ul className="flex flex-col gap-2">{list.map((a) => <ActivityCard key={a.id} activity={a} ctx={ctx} />)}</ul>
      <Button variant="secondary" className="self-start max-sm:h-11 max-sm:self-stretch" onClick={() => onCreate(anchor)}>
        <Plus /> Nova atividade neste dia
      </Button>
    </section>
  );
}

export function AgendaView({ from, to, today, items, overdue, invalid, overdueCapped, ctx, onMore, onCreate }: {
  from: string; to: string; today: string; items: CalendarActivity[]; overdue: CalendarActivity[];
  /** Data impossível: não cabem em dia nenhum. */
  invalid: CalendarActivity[];
  /** Bateu no teto da consulta: há mais atrasadas além das mostradas. */
  overdueCapped: boolean;
  ctx: ItemContext; onMore: () => void; onCreate: (day: string) => void;
}) {
  const groups = agendaGroups(items, from, to);
  const byDueDay = [...groupByDay(overdue)];

  return (
    <div className="flex flex-col gap-6">
      {invalid.length > 0 ? (
        <section aria-labelledby="data-invalida" className="flex flex-col gap-2 rounded-2xl border border-warning/40 bg-warning/5 p-3">
          <h3 id="data-invalida" className="text-sm font-semibold">Data inválida ({invalid.length})</h3>
          <p className="text-xs text-muted-foreground">Toque em "Mudar data" para corrigir.</p>
          <ul className="flex flex-col gap-2">{invalid.map((a) => <ActivityCard key={a.id} activity={a} ctx={ctx} />)}</ul>
        </section>
      ) : null}

      {overdue.length > 0 ? (
        <section aria-labelledby="atrasadas" className="flex flex-col gap-2 rounded-2xl border border-danger/30 bg-danger/5 p-3">
          <h3 id="atrasadas" className="text-sm font-semibold text-danger">Atrasadas ({overdue.length}{overdueCapped ? "+" : ""})</h3>
          {overdueCapped ? <p className="text-xs text-muted-foreground">Mostrando as mais antigas. Conclua ou mude a data para ver as demais.</p> : null}
          <ul className="flex flex-col gap-2">
            {byDueDay.flatMap(([day, list]) => list.map((a) => <ActivityCard key={a.id} activity={a} ctx={ctx} day={day} />))}
          </ul>
        </section>
      ) : null}

      {groups.length === 0 ? (
        <EmptyState icon={CalendarDays} title="Nada marcado nos próximos dias" className="py-8"
          description={`Entre hoje e ${shortDayLabel(to)} não há atividades. Marque o próximo contato para não perder o cliente de vista.`}>
          <Button variant="secondary" className="max-sm:h-11" onClick={() => onCreate(today)}><Plus /> Nova atividade</Button>
        </EmptyState>
      ) : (
        groups.map(({ day, items: list }) => (
          <section key={day} className="flex flex-col gap-2">
            <h3 className={cn("text-sm font-semibold", day === today && "text-primary dark:text-accent")}>{agendaDayLabel(day, today)}</h3>
            <ul className="flex flex-col gap-2">{list.map((a) => <ActivityCard key={a.id} activity={a} ctx={ctx} />)}</ul>
          </section>
        ))
      )}
      <Button variant="ghost" className="self-center max-sm:h-11" onClick={onMore}>Ver mais dias (até {shortDayLabel(to)} agora)</Button>
    </div>
  );
}

export function TypeLegend() {
  return (
    <ul aria-label="Cores por tipo" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {ACTIVITY_TYPES.map((type) => {
        const { icon: Icon, text } = ACTIVITY_STYLE[type];
        return (
          <li key={type} className="flex items-center gap-1.5">
            <Icon className={cn("size-3.5", text)} aria-hidden /> {ACTIVITY_TYPE_LABEL[type]}
          </li>
        );
      })}
    </ul>
  );
}
