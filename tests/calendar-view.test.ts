import { test } from "node:test";
import assert from "node:assert/strict";
import { seesAllRecords } from "../src/modules/members/domain/members.ts";
import {
  MOBILE_MAX_WIDTH, addDays, addMonths, agendaDayLabel, agendaGroups, contextLine, groupByDay, initialView,
  monthWeeks, moveToDay, overdueBlock, ownerFilterFor, parseDay, parseView, periodFor, shiftAnchor, suggestedDueInput, taskActions,
  weekDays,
} from "../src/modules/calendar/components/view-logic.ts";

/** "Reabrir" numa tarefa concluída. */
const reopen = (a: { opportunity_id: string | null; opportunity_title: string | null }, seesTeam: boolean) =>
  taskActions({ ...a, completed_at: "2026-12-01T12:00:00Z" }, seesTeam).reopen;
const act = (id: string, due_at: string, completed_at: string | null = null) => ({ id, due_at, completed_at });

test("visão inicial: celular (até 768 px) abre a Agenda, computador abre o Mês", () => {
  assert.equal(MOBILE_MAX_WIDTH, 768);
  assert.equal(initialView(360), "agenda");
  assert.equal(initialView(768), "agenda");
  assert.equal(initialView(769), "mes");
  assert.equal(initialView(1440), "mes");
});

test("URL: só aceita visão e dia válidos", () => {
  assert.equal(parseView("semana"), "semana");
  assert.equal(parseView("ano"), null);
  assert.equal(parseView(null), null);
  assert.equal(parseDay("2026-12-13"), "2026-12-13");
  assert.equal(parseDay("2026-02-30"), null);
  assert.equal(parseDay("13/12/2026"), null);
});

test("datas: soma de dias e meses sem pular mês", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2026-01-15", -1), "2025-12-15");
});

test("períodos consultados por visão (semana começa no domingo; grade cobre semanas inteiras)", () => {
  const today = "2026-12-13"; // domingo
  assert.deepEqual(periodFor("dia", "2026-12-20", today), { from: "2026-12-20", to: "2026-12-20" });
  assert.deepEqual(periodFor("semana", "2026-12-16", today), { from: "2026-12-13", to: "2026-12-19" });
  assert.equal(weekDays("2026-12-19")[0], "2026-12-13");
  assert.deepEqual(periodFor("mes", "2026-12-13", today), { from: "2026-11-29", to: "2027-01-02" });
  assert.equal(monthWeeks("2026-02-10").length, 4);
  assert.deepEqual(periodFor("agenda", "2026-05-01", today), { from: "2026-12-13", to: "2027-01-11" });
  assert.equal(periodFor("agenda", today, today, 60).to, "2027-02-10");
});

test("anterior e próximo andam na unidade da visão", () => {
  assert.equal(shiftAnchor("mes", "2026-12-13", 1), "2027-01-13");
  assert.equal(shiftAnchor("semana", "2026-12-13", -1), "2026-12-06");
  assert.equal(shiftAnchor("dia", "2026-12-13", 1), "2026-12-14");
});

test("agrupa por dia de Fortaleza, em ordem de horário", () => {
  // 02:30 UTC do dia 14 ainda é 23:30 do dia 13 em Fortaleza.
  const items = [act("c", "2026-12-14T12:00:00Z"), act("b", "2026-12-14T02:30:00Z"), act("a", "2026-12-13T12:00:00Z")];
  const map = groupByDay(items);
  assert.deepEqual([...map.keys()], ["2026-12-13", "2026-12-14"]);
  assert.deepEqual(map.get("2026-12-13")!.map((x) => x.id), ["a", "b"]);
  assert.deepEqual(agendaGroups(items, "2026-12-14", "2026-12-20").map((g) => g.day), ["2026-12-14"]);
});

test("bloco Atrasadas: só em aberto e de antes do primeiro dia da lista, sem repetir", () => {
  const now = new Date("2026-12-13T15:00:00Z");
  const items = [
    act("antiga", "2026-12-01T12:00:00Z"),
    act("feita", "2026-12-01T12:00:00Z", "2026-12-02T12:00:00Z"),
    act("hoje", "2026-12-13T12:00:00Z"),
  ];
  assert.deepEqual(overdueBlock(items, "2026-12-13", now).map((x) => x.id), ["antiga"]);
});

test("rótulos da Agenda: hoje e amanhã", () => {
  assert.match(agendaDayLabel("2026-12-13", "2026-12-13"), /^Hoje · Domingo, 13 de dezembro$/);
  assert.match(agendaDayLabel("2026-12-14", "2026-12-13"), /^Amanhã · /);
  assert.equal(agendaDayLabel("2026-12-20", "2026-12-13"), "Domingo, 20 de dezembro");
});

test("arrastar para outro dia mantém o horário de Fortaleza", () => {
  assert.equal(moveToDay("2026-12-14T02:30:00.000Z", "2026-12-20"), "2026-12-21T02:30:00.000Z");
});

test("data sugerida ao criar: 09:00, ou a próxima hora cheia se hoje já passou", () => {
  const now = new Date("2026-12-13T17:20:00Z"); // 14:20 em Fortaleza
  assert.equal(suggestedDueInput("2026-12-20", now), "2026-12-20T09:00");
  assert.equal(suggestedDueInput("2026-12-13", now), "2026-12-13T15:00");
  assert.equal(suggestedDueInput("2026-12-13", new Date("2026-12-13T09:00:00Z")), "2026-12-13T09:00");
});

test("filtro por vendedor só para supervisor, gerente e admin", () => {
  for (const role of ["admin", "manager", "supervisor"] as const) assert.equal(ownerFilterFor(seesAllRecords(role), "u1"), "u1", role);
  assert.equal(ownerFilterFor(seesAllRecords("seller"), "u1"), null);
  assert.equal(ownerFilterFor(true, null), null);
});

test("vendedor não recebe 'Reabrir' de negócio que já não é dele", () => {
  assert.equal(reopen({ opportunity_id: "o1", opportunity_title: null }, false), false);
  assert.equal(reopen({ opportunity_id: "o1", opportunity_title: null }, true), true);
  assert.equal(reopen({ opportunity_id: "o1", opportunity_title: "Usina" }, false), true);
  assert.equal(reopen({ opportunity_id: null, opportunity_title: null }, false), true);
});

test("nomes escondidos pelo acesso viram texto reserva", () => {
  assert.equal(contextLine({ client_id: "c", client_name: null, opportunity_id: "o", opportunity_title: null }),
    "Cliente não disponível para você · Oportunidade não disponível para você");
  assert.equal(contextLine({ client_id: null, client_name: null, opportunity_id: null, opportunity_title: null }), "Sem cliente");
});
