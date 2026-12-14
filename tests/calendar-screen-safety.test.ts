/** Fase 06d: a tela aguenta data impossível, endereço torto, lista cortada e tarefa travada (D38). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient } from "@tanstack/react-query";
import { INVALID_DATE } from "../src/lib/datetime.ts";
import { ActivityCard, type ItemContext } from "../src/modules/calendar/components/activity-item.tsx";
import { errorText } from "../src/modules/calendar/components/error-text.ts";
import {
  agendaGroups, clampDay, groupByDay, invalidDateItems, monthWeeks, moveToDay, overdueBlock, parseDay, patchList,
  periodTitle, shiftAnchor, taskActions, timeOf, whenLabel,
} from "../src/modules/calendar/components/view-logic.ts";
import { fortalezaDay } from "../src/modules/calendar/domain/calendar.ts";
import { CalendarError, OFFLINE_MESSAGE } from "../src/modules/calendar/services/calendar-service.ts";
import type { CalendarActivity } from "../src/modules/calendar/types.ts";

const activity = (over: Partial<CalendarActivity> = {}): CalendarActivity => ({
  id: "a1", activity_type: "call", title: "Ligar", description: null, due_at: "2026-12-10T12:00:00Z", completed_at: null,
  owner_id: "u1", owner_name: "Vendedor", opportunity_id: "o1", opportunity_title: "Usina", client_id: "c1", client_name: "Cliente",
  pipeline_name: "Vendas", ...over,
});

test("A1: data impossível não derruba agrupamento, hora nem arrastar, e aparece como \"Data inválida\"", () => {
  for (const due_at of ["-infinity", "infinity", "4000-01-01T00:00:00+00:00 BC", "20000-01-01T00:00:00+00:00"]) {
    const bad = activity({ id: "ruim", due_at });
    const good = activity({ id: "boa" });
    assert.equal(fortalezaDay(due_at), INVALID_DATE, due_at);
    assert.equal(timeOf(due_at), "--:--");
    assert.equal(whenLabel(due_at, "2026-12-10"), INVALID_DATE);
    assert.doesNotThrow(() => moveToDay(due_at, "2026-12-20"));
    assert.ok(groupByDay([bad, good]).has(INVALID_DATE));
    assert.deepEqual(agendaGroups([bad, good], "2026-12-01", "2026-12-31").map((g) => g.day), ["2026-12-10"]);
    assert.deepEqual(overdueBlock([bad], "2026-12-13", new Date()), []);
    // Não some: a Agenda lista à parte, sem repetir.
    assert.deepEqual(invalidDateItems([bad, good, bad]).map((a) => a.id), ["ruim"]);
  }
});

test("B3: endereço com data extrema volta para hoje e não trava", () => {
  for (const value of ["0000-01-01", "0001-01-01", "1999-12-31", "2101-01-01", "9999-12-31"]) assert.equal(parseDay(value), null, value);
  assert.equal(parseDay("2000-01-01"), "2000-01-01");
  assert.equal(parseDay("2100-12-31"), "2100-12-31");
  // Nas pontas da faixa o mês e o título ainda são montados.
  for (const day of ["2000-01-01", "2100-12-31"]) {
    assert.ok(monthWeeks(day).length <= 6);
    for (const view of ["mes", "semana", "dia"] as const) assert.ok(periodTitle(view, day));
  }
  // Navegar além da ponta fica na ponta, em vez de pular para hoje.
  assert.equal(clampDay(shiftAnchor("mes", "2100-12-15", 1)), "2100-12-31");
  assert.equal(clampDay(shiftAnchor("dia", "2000-01-01", -1)), "2000-01-01");
});

test("B2: mudar um item na tela não perde o \"há mais atrasadas\" guardado pelo react-query", () => {
  const list: CalendarActivity[] & { hasMore?: true } = [activity(), activity({ id: "a2" })];
  list.hasMore = true;
  const client = new QueryClient();
  client.setQueryData(["overdue"], list);
  client.setQueriesData<typeof list>({ queryKey: ["overdue"] }, (old) => old && patchList(old, "a1", { completed_at: "2026-12-13T12:00:00Z" }));
  const after = client.getQueryData<typeof list>(["overdue"])!;
  assert.equal(after.hasMore, true);
  assert.equal(after[0].completed_at, "2026-12-13T12:00:00Z");
  assert.equal(patchList([activity()], "a1", { title: "x" }).hasMore, undefined);
});

const card = (a: CalendarActivity, seesTeam: boolean) => {
  const ctx: ItemContext = { now: new Date(), seesTeam, busyId: null, onOpen() {}, onToggle() {}, onReschedule() {} };
  return renderToStaticMarkup(createElement(ActivityCard, { activity: a, ctx }));
};

test("D38: concluída de negócio que passou para outra pessoa esconde Reabrir, Editar, Mudar data e arrastar do antigo dono", () => {
  const locked = activity({ completed_at: "2026-12-11T12:00:00Z", opportunity_title: null });
  assert.deepEqual(taskActions(locked, false), { complete: false, reschedule: false, drag: false, reopen: false, edit: false });
  const html = card(locked, false);
  assert.doesNotMatch(html, /Reabrir|Mudar data|Editar|Concluir</);
  // Gestor continua podendo; o dono atual também.
  assert.match(card(locked, true), /Reabrir/);
  assert.match(card(activity({ completed_at: "2026-12-11T12:00:00Z" }), false), /Reabrir/);
  assert.equal(taskActions(locked, true).edit, true);
  assert.equal(taskActions(activity(), false).drag, true);
  // Sem oportunidade, ou ainda em aberto, nada é travado.
  assert.equal(taskActions(activity({ completed_at: "x", opportunity_id: null, opportunity_title: null }), false).edit, true);
  assert.equal(taskActions(activity({ opportunity_title: null }), false).edit, true);
});

test("A1: o cartão de uma data impossível é desenhado com o aviso", () => {
  assert.match(card(activity({ due_at: "-infinity" }), false), /Data inválida/);
});

test("B1: o erro do calendário é sempre em português", () => {
  assert.equal(errorText(new CalendarError(OFFLINE_MESSAGE, "network")), OFFLINE_MESSAGE);
  assert.equal(errorText(new Error("TypeError: Failed to fetch")), OFFLINE_MESSAGE);
  assert.equal(errorText(new TypeError("Cannot read properties of undefined")), "Não foi possível concluir a ação. Tente de novo.");
  assert.equal(errorText({ message: "permission denied", code: "42501" }), "Você não tem permissão para esta ação.");
});
