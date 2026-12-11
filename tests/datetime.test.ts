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
