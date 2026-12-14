import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NAV_MODULES, moduleForPath } from "../src/core/navigation/modules.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

test("barra lateral na ordem aprovada", () => {
  assert.deepEqual(NAV_MODULES.map((m) => m.label),
    ["Visão geral", "Funil de vendas", "Clientes", "Calendário", "Membros", "Relatórios"]);
});

test("rotas únicas e documentação existente para cada módulo", () => {
  assert.equal(new Set(NAV_MODULES.map((m) => m.path)).size, NAV_MODULES.length);
  for (const m of NAV_MODULES) assert.ok(existsSync(root + m.doc), `${m.id}: falta ${m.doc}`);
});

test("funil, clientes, membros, calendário (Fase 06) e relatórios (Fase 07) disponíveis; os demais seguem planejados", () => {
  assert.equal(NAV_MODULES.find((m) => m.id === "sales-pipeline")?.status, "available");
  assert.equal(NAV_MODULES.find((m) => m.id === "clients")?.status, "available");
  assert.equal(NAV_MODULES.find((m) => m.id === "members")?.status, "available");
  assert.equal(NAV_MODULES.find((m) => m.id === "calendar")?.status, "available");
  assert.equal(NAV_MODULES.find((m) => m.id === "reports")?.status, "available");
  for (const m of NAV_MODULES.filter((x) => !["overview", "sales-pipeline", "clients", "members", "calendar", "reports"].includes(x.id))) assert.equal(m.status, "planned", m.id);
});

test("moduleForPath", () => {
  assert.equal(moduleForPath("/")?.id, "overview");
  assert.equal(moduleForPath("/funil")?.id, "sales-pipeline");
  assert.equal(moduleForPath("/clientes/123")?.id, "clients");
  assert.equal(moduleForPath("/membros")?.id, "members");
  assert.equal(moduleForPath("/calendario")?.id, "calendar");
  assert.equal(moduleForPath("/funil/configuracoes")?.id, "sales-pipeline");
  assert.equal(moduleForPath("/inexistente"), undefined);
});
