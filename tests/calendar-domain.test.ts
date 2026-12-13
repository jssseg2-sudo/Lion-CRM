/** Fase 06a: período e dia em Fortaleza, atraso e validação das edições. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  CalendarInputError, fortalezaDay, isActivityOverdue, parseDueAt, periodBounds, toActivityPatch,
} from "../src/modules/calendar/domain/calendar.ts";
import type { ActivityType } from "../src/core/shared/activities.ts";

describe("período em Fortaleza", () => {
  test("o dia começa às 03:00 UTC e o fim é o começo do dia seguinte", () => {
    assert.deepEqual(periodBounds("2026-12-15", "2026-12-15"),
      { start: "2026-12-15T03:00:00.000Z", end: "2026-12-16T03:00:00.000Z" });
    assert.deepEqual(periodBounds("2026-12-28", "2026-12-31"),
      { start: "2026-12-28T03:00:00.000Z", end: "2027-01-01T03:00:00.000Z" });
  });

  test("22h de Fortaleza fica no próprio dia, mesmo já sendo o dia seguinte em UTC", () => {
    const due = "2026-12-16T01:00:00+00:00"; // 15/12 às 22h em Fortaleza
    assert.equal(fortalezaDay(due), "2026-12-15");
    const { start, end } = periodBounds("2026-12-15", "2026-12-15");
    assert.ok(new Date(due) >= new Date(start) && new Date(due) < new Date(end));
    assert.equal(fortalezaDay("2026-12-16T02:59:59.999Z"), "2026-12-15");
    assert.equal(fortalezaDay("2026-12-16T03:00:00Z"), "2026-12-16");
  });

  test("recusa data que não existe, formato errado e período invertido", () => {
    for (const [from, to] of [["2026-02-30", "2026-03-01"], ["15/12/2026", "2026-12-16"], ["2026-12-16", "2026-12-15"], ["", ""]]) {
      assert.throws(() => periodBounds(from, to), CalendarInputError, `${from} a ${to}`);
    }
  });
});

describe("atrasada", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  test("data passada sem conclusão", () => {
    assert.equal(isActivityOverdue({ due_at: "2026-12-15T11:59:59Z", completed_at: null }, now), true);
  });
  test("concluída ou ainda no futuro não é atrasada", () => {
    assert.equal(isActivityOverdue({ due_at: "2026-12-14T00:00:00Z", completed_at: "2026-12-14T10:00:00Z" }, now), false);
    assert.equal(isActivityOverdue({ due_at: "2026-12-15T12:00:00Z", completed_at: null }, now), false);
  });
});

describe("validações", () => {
  test("nova data precisa de fuso", () => {
    assert.equal(parseDueAt("2026-12-15T22:00:00-03:00"), "2026-12-16T01:00:00.000Z");
    assert.equal(parseDueAt("2026-12-16T01:00:00.000Z"), "2026-12-16T01:00:00.000Z");
    for (const bad of ["2026-12-15T22:00", "2026-12-15", "2026-02-30T10:00:00Z", "2026-12-15T25:00:00Z", "amanhã"]) {
      assert.throws(() => parseDueAt(bad), CalendarInputError, bad);
    }
  });

  test("edição limpa os textos e só leva as colunas permitidas", () => {
    const edit = { title: "  Ligar  ", type: "meeting" as const, description: "  ", owner_id: "outro" };
    assert.deepEqual(toActivityPatch(edit), { title: "Ligar", activity_type: "meeting", description: null });
    assert.deepEqual(toActivityPatch({ description: null }), { description: null });
  });

  test("edição inválida é recusada", () => {
    assert.throws(() => toActivityPatch({}), /Nada para alterar/);
    assert.throws(() => toActivityPatch({ title: " a " }), /título/);
    assert.throws(() => toActivityPatch({ title: "a".repeat(201) }), /título/);
    assert.throws(() => toActivityPatch({ type: "visita" as ActivityType }), /Tipo/);
    assert.throws(() => toActivityPatch({ description: "a".repeat(10001) }), /descrição/);
  });
});
