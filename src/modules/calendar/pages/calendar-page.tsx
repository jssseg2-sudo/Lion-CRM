import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ErrorState, Skeleton } from "@/components/feedback/states";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { cn } from "@/lib/utils";
import { seesAllRecords } from "@/modules/members";
import { ActivityForm } from "../components/activity-form";
import type { ItemContext } from "../components/activity-item";
import { ActivitySheet, RescheduleDialog } from "../components/activity-sheet";
import { AgendaView, DayView, MonthView, TypeLegend, WeekView } from "../components/calendar-views";
import { errorText } from "../components/error-text";
import {
  AGENDA_STEP, CALENDAR_VIEWS, VIEW_LABEL, clampDay, defaultView, invalidDateItems, moveToDay, overdueBlock, ownerFilterFor,
  parseDay, parseView, periodFor, periodTitle, shiftAnchor, suggestedDueInput, type CalendarViewId,
} from "../components/view-logic";
import { fortalezaDay } from "../domain/calendar";
import {
  useCompleteCalendarActivity, useIsMobile, useNow, useOverdueActivities, usePeriodActivities, useReopenCalendarActivity,
  useRescheduleCalendarActivity, useTeam,
} from "../hooks/use-calendar";
import type { CalendarActivity } from "../types";

export function CalendarPage() {
  const { current } = useCompany();
  const seesTeam = seesAllRecords(current.commercial_role);
  const isMobile = useIsMobile();
  const now = useNow();
  const today = fortalezaDay(now.toISOString());

  // Visão e dia ficam na URL: voltar da ficha do cliente cai no mesmo lugar.
  const [params, setParams] = useSearchParams();
  const view = parseView(params.get("visao")) ?? defaultView(isMobile);
  const anchor = parseDay(params.get("dia")) ?? today;
  const go = (next: { view?: CalendarViewId; day?: string }) => {
    const search = new URLSearchParams(params);
    search.set("visao", next.view ?? view);
    search.set("dia", clampDay(next.day ?? anchor));
    setParams(search, { replace: true });
  };

  const [selectedOwner, setSelectedOwner] = useState<string | null>(null);
  const ownerId = ownerFilterFor(seesTeam, selectedOwner);
  const [agendaDays, setAgendaDays] = useState(AGENDA_STEP);
  const [creatingDue, setCreatingDue] = useState<string | null>(null);
  const [opened, setOpened] = useState<CalendarActivity | null>(null);
  const [rescheduling, setRescheduling] = useState<CalendarActivity | null>(null);

  const { from, to } = periodFor(view, anchor, today, agendaDays);
  const period = usePeriodActivities(from, to, ownerId);
  const overdue = useOverdueActivities(from, ownerId, view === "agenda");
  const team = useTeam(seesTeam);
  const complete = useCompleteCalendarActivity();
  const reopen = useReopenCalendarActivity();
  const reschedule = useRescheduleCalendarActivity();

  const items = period.data ?? [];
  const overdueItems = view === "agenda" ? overdueBlock(overdue.data ?? [], from, now) : [];
  const invalidItems = view === "agenda" ? invalidDateItems([...(overdue.data ?? []), ...items]) : [];
  // O painel aberto acompanha os dados novos; se a atividade sair do período, fica a última versão.
  const openedNow = opened ? [...items, ...overdueItems, ...invalidItems].find((a) => a.id === opened.id) ?? opened : null;

  const ctx: ItemContext = {
    now,
    seesTeam,
    busyId: complete.isPending ? complete.variables.id : reopen.isPending ? reopen.variables.id : null,
    onOpen: setOpened,
    onToggle: (a) => {
      const completedAt = a.completed_at ? null : new Date().toISOString();
      const mutation = a.completed_at ? reopen : complete;
      mutation.mutate({ id: a.id }, {
        onSuccess: () => setOpened((o) => (o?.id === a.id ? { ...o, completed_at: completedAt } : o)),
      });
    },
    onReschedule: setRescheduling,
  };

  const changeDate = (a: CalendarActivity, dueAt: string, done?: () => void) => {
    reschedule.mutate({ id: a.id, dueAt }, {
      onSuccess: () => {
        setOpened((o) => (o?.id === a.id ? { ...o, due_at: dueAt } : o));
        done?.();
      },
    });
  };

  const create = (day: string) => setCreatingDue(suggestedDueInput(day, new Date()));
  const grid = {
    anchor, today, items, ctx, isMobile,
    onCreate: create,
    onOpenDay: (day: string) => go({ view: "dia", day }),
    onSelectDay: (day: string) => go({ day }),
    onMove: (a: CalendarActivity, day: string) => {
      if (fortalezaDay(a.due_at) !== day) changeDate(a, moveToDay(a.due_at, day));
    },
  };

  const loading = period.isPending || (view === "agenda" && overdue.isPending);
  const queries = view === "agenda" ? [period, overdue] : [period];
  const error = queries.find((q) => q.error && q.data === undefined)?.error ?? null;
  const staleError = error ? null : queries.find((q) => q.error)?.error;
  const retry = () => queries.forEach((q) => q.refetch());
  const members = (team.data ?? []).filter((m) => m.is_active);
  const periodEmpty = !loading && !error && items.length === 0;

  return (
    <StaleData error={staleError} onRetry={retry}>
    <div className="flex flex-col gap-4">
      <StaleNotice />
      <section className="animate-rise flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-heading text-xl font-semibold">{periodTitle(view, anchor)}</h2>
            <p className="text-sm text-muted-foreground">{seesTeam ? "Atividades de toda a equipe." : "As suas atividades."}</p>
          </div>
          <Button variant="accent" className="max-sm:h-11" onClick={() => create(view === "agenda" ? today : anchor)}>
            <Plus /> Nova atividade
          </Button>
        </div>

        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center">
          <div role="group" aria-label="Visão do calendário" className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1 md:w-80">
            {CALENDAR_VIEWS.map((id) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => go({ view: id })}
                className={cn("rounded-lg px-2 py-1.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:py-2.5",
                  view === id && "bg-surface text-foreground shadow-card")}>
                {VIEW_LABEL[id]}
              </button>
            ))}
          </div>
          {view !== "agenda" ? (
            <div className="flex items-center gap-1">
              <Button variant="secondary" size="icon" className="max-md:size-11" aria-label="Anterior" onClick={() => go({ day: shiftAnchor(view, anchor, -1) })}><ChevronLeft /></Button>
              <Button variant="secondary" className="max-md:h-11 max-md:flex-1" onClick={() => go({ day: today })}>Hoje</Button>
              <Button variant="secondary" size="icon" className="max-md:size-11" aria-label="Próximo" onClick={() => go({ day: shiftAnchor(view, anchor, 1) })}><ChevronRight /></Button>
            </div>
          ) : null}
          {seesTeam ? (
            <Select aria-label="Filtrar por vendedor" className="md:ml-auto md:w-60" value={selectedOwner ?? ""} onChange={(e) => setSelectedOwner(e.currentTarget.value || null)}>
              <option value="">Toda a equipe</option>
              {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name?.trim() || m.email || "Sem nome"}</option>)}
            </Select>
          ) : null}
        </div>
      </section>

      <section className="animate-rise flex flex-col gap-3 [animation-delay:80ms]">
        {loading ? (
          <CalendarSkeleton grid={view === "mes" || view === "semana"} />
        ) : error ? (
          <ErrorState title="Não foi possível carregar o calendário" description={errorText(error)}>
            <Button variant="secondary" onClick={retry}>Tentar de novo</Button>
          </ErrorState>
        ) : (
          <>
            {periodEmpty && !isMobile && (view === "mes" || view === "semana") ? (
              <p role="status" className="text-sm text-muted-foreground">Nenhuma atividade neste período. Clique num dia para criar a primeira.</p>
            ) : null}
            {view === "mes" ? <MonthView {...grid} /> : null}
            {view === "semana" ? <WeekView {...grid} /> : null}
            {view === "dia" ? <DayView anchor={anchor} items={items} ctx={ctx} onCreate={create} /> : null}
            {view === "agenda" ? (
              <AgendaView from={from} to={to} today={today} items={items} overdue={overdueItems} invalid={invalidItems}
                overdueCapped={overdue.data?.hasMore === true} ctx={ctx} onCreate={create}
                onMore={() => setAgendaDays((d) => d + AGENDA_STEP)} />
            ) : null}
            {(view === "mes" || view === "semana") && !isMobile ? <TypeLegend /> : null}
          </>
        )}
      </section>

      <ActivitySheet activity={openedNow} ctx={ctx} onClose={() => setOpened(null)} />
      {rescheduling ? (
        <RescheduleDialog activity={rescheduling} pending={reschedule.isPending} onClose={() => setRescheduling(null)}
          onConfirm={(dueAt) => changeDate(rescheduling, dueAt, () => setRescheduling(null))} />
      ) : null}
      {creatingDue ? <ActivityForm due={creatingDue} seesTeam={seesTeam} onClose={() => setCreatingDue(null)} /> : null}
    </div>
    </StaleData>
  );
}

function CalendarSkeleton({ grid }: { grid: boolean }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando o calendário">
      {grid ? <Skeleton className="h-[28rem] rounded-2xl" /> : Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
    </div>
  );
}
