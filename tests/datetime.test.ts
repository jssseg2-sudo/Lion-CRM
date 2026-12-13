import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDateTime, greetingFor } from "../src/lib/datetime.ts";

test("saudação usa o fuso de Fortaleza (UTC-3)", () => {
  assert.equal(greetingFor(new Date("2026-12-11T13:00:00Z")), "Bom dia");   // 10h em Fortaleza
  assert.equal(greetingFor(new Date("2026-12-11T16:00:00Z")), "Boa tarde"); // 13h
  assert.equal(greetingFor(new Date("2026-12-11T22:00:00Z")), "Boa noite"); // 19h
});

test("data e hora em pt-BR no fuso de Fortaleza", () => {
  assert.equal(formatDateTime("2026-12-11T02:30:00Z"), "10/12/2026, 23:30");
});

test("conversões de data no horário de Fortaleza, qualquer que seja o fuso do navegador", async () => {
  const { fortalezaDayBoundary, toFortalezaInput, fromFortalezaInput } = await import("../src/lib/datetime.ts");
  assert.equal(fortalezaDayBoundary("2026-12-11", "start").toISOString(), "2026-12-11T03:00:00.000Z");
  assert.equal(fortalezaDayBoundary("2026-12-11", "end").toISOString(), "2026-12-12T02:59:59.999Z");
  assert.equal(toFortalezaInput(new Date("2026-12-11T02:30:00Z")), "2026-12-10T23:30");
  assert.equal(fromFortalezaInput("2026-12-10T23:30"), "2026-12-11T02:30:00.000Z");
});

test("data impossível nunca derruba a formatação: mostra \"Data inválida\" (A1)", async () => {
  const { INVALID_DATE, formatDay, formatLongDate, toFortalezaInput } = await import("../src/lib/datetime.ts");
  const impossible = [
    "-infinity", "infinity", "4000-01-01T00:00:00+00:00 BC", "20000-01-01T00:00:00+00:00",
    "202600-01-01T10:00:00-03:00", "", "abc",
  ];
  for (const value of impossible) {
    assert.equal(formatDateTime(value), INVALID_DATE, value);
    assert.equal(formatDateTime(value, { dateStyle: "full" }), INVALID_DATE, value);
    assert.equal(formatLongDate(value), INVALID_DATE, value);
    assert.equal(toFortalezaInput(new Date(value)), "", value);
  }
  assert.equal(formatDay("202600-01-01"), INVALID_DATE);
  assert.equal(formatDay("2026-12-31"), "31/12/2026");
});

test("campos de data: faixa 2000-2100 e ano com 6 dígitos barrados antes de converter", async () => {
  const { DATE_RANGE_MESSAGE, DATE_TIME_MAX, DATE_TIME_MIN, dateFieldError } = await import("../src/lib/datetime.ts");
  assert.equal(DATE_TIME_MIN, "2000-01-01T00:00");
  assert.equal(DATE_TIME_MAX, "2100-12-31T23:59");
  for (const ok of [DATE_TIME_MIN, DATE_TIME_MAX, "2026-12-13T09:00", "2026-12-13"]) assert.equal(dateFieldError(ok), null, ok);
  for (const bad of ["202600-01-01T10:00", "1999-12-31T23:59", "2101-01-01T00:00", "0002-01-01", "202600-01-01"]) {
    assert.equal(dateFieldError(bad), DATE_RANGE_MESSAGE, bad);
  }
});
