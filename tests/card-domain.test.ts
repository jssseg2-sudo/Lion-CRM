import { test } from "node:test";
import assert from "node:assert/strict";
import { canMoveCard, defaultResponsible, filterTimeline, otherFunnelsLabel, responsibleOf } from "../src/modules/sales-pipeline/domain/card.ts";
import { funnelErrorMessage } from "../src/modules/sales-pipeline/domain/funnels.ts";
import type { TimelineItem } from "../src/modules/sales-pipeline/types.ts";

const pipelines = [{ id: "v", name: "Vendas" }, { id: "i", name: "Instalação" }, { id: "c", name: "Compras" }, { id: "f", name: "Financeiro" }];

test("responsável é o do funil na tela, mesmo que vazio", () => {
  assert.equal(responsibleOf({ owner_id: "ana", responsible_id: "beto" }), "beto");
  assert.equal(responsibleOf({ owner_id: "ana", responsible_id: null }), null);
  assert.equal(responsibleOf({ owner_id: "ana" }), "ana");
});

test("mover: só o responsável pelo card neste funil ou a gestão, mesma regra do banco", () => {
  const card = { owner_id: "ana", responsible_id: "beto" };
  assert.equal(canMoveCard(card, "beto", false), true);
  assert.equal(canMoveCard(card, "ana", false), false, "dono sem ser o responsável não move");
  assert.equal(canMoveCard(card, "ana", true), true);
  assert.equal(canMoveCard({ owner_id: "ana", responsible_id: null }, "ana", false), false);
  assert.equal(canMoveCard({ owner_id: "ana", responsible_id: null }, undefined, false), false);
});

test("selo dos outros funis: nomes até dois, depois a contagem", () => {
  assert.equal(otherFunnelsLabel([], pipelines), null);
  assert.equal(otherFunnelsLabel(undefined, pipelines), null);
  assert.equal(otherFunnelsLabel(["i"], pipelines), "Também em Instalação");
  assert.equal(otherFunnelsLabel(["c", "i"], pipelines), "Também em Instalação e Compras");
  assert.equal(otherFunnelsLabel(["i", "c", "f"], pipelines), "Também em 3 funis");
});

test("responsável no destino: papel do setor ou, sem papel, o vendedor", () => {
  const roles = [{ id: "dono", name: "Vendedor", is_owner: true }, { id: "inst", name: "Instalador", is_owner: false }];
  const holders = [{ role_id: "inst", user_id: "beto" }];
  assert.deepEqual(defaultResponsible({ sector_role_id: null }, "ana", roles, holders), { userId: "ana", roleName: null });
  assert.deepEqual(defaultResponsible({ sector_role_id: "dono" }, "ana", roles, holders), { userId: "ana", roleName: null });
  assert.deepEqual(defaultResponsible({ sector_role_id: "inst" }, "ana", roles, holders), { userId: "beto", roleName: "Instalador" });
  assert.deepEqual(defaultResponsible({ sector_role_id: "inst" }, "ana", roles, []), { userId: null, roleName: "Instalador" });
});

test("linha do tempo filtra por tipo e por funil", () => {
  const item = (id: string, type: TimelineItem["type"], pipeline_id: string) => ({ id, type, pipeline_id }) as TimelineItem;
  const items = [item("1", "note", "v"), item("2", "call", "i"), item("3", "movement", "i")];
  const ids = (list: TimelineItem[]) => list.map((i) => i.id);
  assert.deepEqual(ids(filterTimeline(items, "", "")), ["1", "2", "3"]);
  assert.deepEqual(ids(filterTimeline(items, "note", "")), ["1"]);
  assert.deepEqual(ids(filterTimeline(items, "", "i")), ["2", "3"]);
  assert.deepEqual(ids(filterTimeline(items, "call", "v")), []);
});

test("cada recusa do card único tem frase própria em português", () => {
  const hints = ["not_responsible", "stage_conflict", "not_in_pipeline", "sequence_loop", "home_passage", "merged_card",
    "role_inactive", "role_in_use", "owner_role", "transfer_not_allowed", "cross_pipeline", "pipeline_inactive"];
  const messages = hints.map((hint) => funnelErrorMessage({ hint, message: "crua do banco" }));
  assert.ok(messages.every((m) => m.length > 20 && m !== "crua do banco"));
  assert.equal(new Set(messages).size, hints.length);
  assert.equal(funnelErrorMessage({ hint: "duplicate_name" }, "role"), "Já existe um papel com esse nome. Use outro nome.");
  assert.equal(funnelErrorMessage({ hint: "duplicate_name" }, "rule"), "Essa regra já existe.");
});
