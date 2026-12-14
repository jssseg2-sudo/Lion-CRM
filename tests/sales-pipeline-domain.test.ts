import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  STALLED_DAYS, computeStats, daysSince, filterOpportunities, focusOf, formatBRL, formatPhone,
  groupByStage, isOverdue, telHref, isStalled, normalizeSearch, onlyDigits, parseBRL, validateLostReason,
  validateNewOpportunity, type PipelineFilters,
} from "../src/modules/sales-pipeline/domain/pipeline.ts";
import type { Opportunity, PipelineStage } from "../src/modules/sales-pipeline/types.ts";

const NOW = new Date("2026-12-11T15:00:00Z");
const day = 86_400_000;
const ago = (d: number) => new Date(NOW.getTime() - d * day).toISOString();

const stages: PipelineStage[] = [
  { id: "s1", pipeline_id: "p", name: "Lead recebido", position: 1, stage_type: "open", stage_key: "lead_received", color: null, is_active: true },
  { id: "s6", pipeline_id: "p", name: "Proposta enviada", position: 6, stage_type: "open", stage_key: "proposal_sent", color: null, is_active: true },
  { id: "s8", pipeline_id: "p", name: "Venda ganha", position: 8, stage_type: "won", stage_key: "won", color: null, is_active: true },
  { id: "s9", pipeline_id: "p", name: "Venda perdida", position: 9, stage_type: "lost", stage_key: "lost", color: null, is_active: true },
];

let seq = 0;
function opp(over: Partial<Opportunity> = {}): Opportunity {
  seq += 1;
  return {
    id: `o${seq}`, company_id: "c", client_id: `cl${seq}`, pipeline_id: "p", stage_id: "s1", origin_opportunity_id: null, owner_id: "u1",
    title: `Oportunidade ${seq}`, project_type: null, estimated_value: null, lead_source_id: null,
    expected_close_date: null, next_activity_at: null, last_movement_at: ago(1), won_at: null, lost_at: null,
    lost_reason: null, created_at: ago(1), updated_at: ago(1), archived_at: null,
    client: { id: `cl${seq}`, name: `Cliente ${seq}`, phone: null, whatsapp: null, city: null, state: null, client_type: "pf" },
    ...over,
  };
}

const ALL: PipelineFilters = { search: "", owner: "all", sourceId: "all", focus: "all", from: null, to: null };

describe("indicadores de atenção", () => {
  test(`parada = aberta e sem movimentação há ${STALLED_DAYS} dias ou mais`, () => {
    const byId = new Map(stages.map((s) => [s.id, s]));
    assert.equal(isStalled(opp({ last_movement_at: ago(STALLED_DAYS) }), byId, NOW), true);
    assert.equal(isStalled(opp({ last_movement_at: ago(STALLED_DAYS - 1) }), byId, NOW), false);
    assert.equal(isStalled(opp({ stage_id: "s8", last_movement_at: ago(30) }), byId, NOW), false, "ganha não fica parada");
  });

  test("atrasada = aberta com próxima atividade vencida", () => {
    const byId = new Map(stages.map((s) => [s.id, s]));
    assert.equal(isOverdue(opp({ next_activity_at: ago(0.1) }), byId, NOW), true);
    assert.equal(isOverdue(opp({ next_activity_at: new Date(NOW.getTime() + day).toISOString() }), byId, NOW), false);
    assert.equal(isOverdue(opp({ next_activity_at: null }), byId, NOW), false);
    assert.equal(isOverdue(opp({ stage_id: "s9", next_activity_at: ago(2), lost_reason: "x" }), byId, NOW), false);
  });

  test("daysSince conta dias inteiros", () => {
    assert.equal(daysSince(ago(3.5), NOW), 3);
  });
});

describe("filtros e busca", () => {
  const list = [
    opp({ owner_id: "u1", client: { id: "a", name: "José Araújo", phone: "85988887777", whatsapp: null, city: "Fortaleza", state: "CE", client_type: "pf" } }),
    opp({ owner_id: "u2", stage_id: "s6", lead_source_id: "src1", client: { id: "b", name: "Construtora Sol", phone: null, whatsapp: null, city: "Caucaia", state: "CE", client_type: "pj" }, project_type: "Subestação" }),
    opp({ owner_id: null, last_movement_at: ago(10), created_at: ago(40) }),
    opp({ stage_id: "s9", lost_reason: "Preço", lost_at: ago(2) }),
  ];

  test("busca ignora acentos e maiúsculas e procura em cliente, cidade, tipo e telefone", () => {
    const ids = (search: string) => filterOpportunities(list, { ...ALL, search }, stages, "u1", NOW).map((o) => o.id);
    assert.deepEqual(ids("jose araujo"), [list[0].id]);
    assert.deepEqual(ids("CAUCAIA"), [list[1].id]);
    assert.deepEqual(ids("subesta"), [list[1].id]);
    assert.deepEqual(ids("(85) 98888"), [list[0].id]);
  });

  test("responsável: meus, sem responsável e um membro específico", () => {
    assert.equal(filterOpportunities(list, { ...ALL, owner: "mine" }, stages, "u2", NOW).length, 1);
    assert.deepEqual(filterOpportunities(list, { ...ALL, owner: "none" }, stages, "u1", NOW).map((o) => o.id), [list[2].id]);
    assert.equal(filterOpportunities(list, { ...ALL, owner: "u1" }, stages, "u2", NOW).length, 2);
  });

  test("origem e período de entrada", () => {
    assert.deepEqual(filterOpportunities(list, { ...ALL, sourceId: "src1" }, stages, "u1", NOW).map((o) => o.id), [list[1].id]);
    const from = ago(20).slice(0, 10);
    assert.equal(filterOpportunities(list, { ...ALL, from }, stages, "u1", NOW).length, 3);
  });

  test("foco rápido: paradas, propostas pendentes e perdidas", () => {
    const f = (focus: PipelineFilters["focus"]) => filterOpportunities(list, { ...ALL, focus }, stages, "u1", NOW).map((o) => o.id);
    assert.deepEqual(f("stalled"), [list[2].id]);
    assert.deepEqual(f("proposals"), [list[1].id]);
    assert.deepEqual(f("lost"), [list[3].id]);
  });

  test("normalizeSearch e onlyDigits", () => {
    assert.equal(normalizeSearch("  Ação  Côrte "), "acao corte");
    assert.equal(onlyDigits("(85) 9 8888-7777"), "85988887777");
  });

  test("focusOf descreve o foco escolhido", () => {
    assert.equal(focusOf("overdue").label, "Atrasadas");
  });
});

describe("agrupamento e indicadores", () => {
  test("agrupa por etapa, mais recentes primeiro, e ignora etapas inexistentes", () => {
    const a = opp({ last_movement_at: ago(5) });
    const b = opp({ last_movement_at: ago(1) });
    const c = opp({ stage_id: "fantasma" });
    const g = groupByStage([a, b, c], stages);
    assert.deepEqual(g.get("s1")!.map((o) => o.id), [b.id, a.id]);
    assert.equal(g.get("s6")!.length, 0);
    assert.equal([...g.values()].flat().length, 2);
  });

  test("indicadores calculados só com os dados recebidos", () => {
    const list = [
      opp({ estimated_value: 10000 }),
      opp({ estimated_value: 5000.5, last_movement_at: ago(9) }),
      opp({ stage_id: "s8", estimated_value: 20000, won_at: ago(1) }),
      opp({ stage_id: "s9", lost_reason: "x", lost_at: ago(1) }),
      opp({ next_activity_at: ago(1) }),
    ];
    const s = computeStats(list, stages, NOW);
    assert.deepEqual(s, {
      openCount: 3, openValue: 15000.5, wonCount: 1, wonValue: 20000, lostCount: 1,
      conversionRate: 0.5, stalledCount: 1, overdueCount: 1,
    });
  });

  test("sem ganhos nem perdas a conversão é nula (não inventa 0%)", () => {
    assert.equal(computeStats([opp()], stages, NOW).conversionRate, null);
  });
});

describe("formatação e validação", () => {
  test("moeda e telefone em pt-BR", () => {
    assert.equal(formatBRL(45000.5).replace(/\s/g, " "), "R$ 45.000,50");
    assert.equal(formatPhone("85988887777"), "(85) 98888-7777");
    assert.equal(formatPhone("8533334444"), "(85) 3333-4444");
    assert.equal(formatPhone(null), "");
    assert.equal(formatPhone("5585988887777"), "+55 (85) 98888-7777");
    assert.equal(telHref("85988887777"), "tel:+5585988887777");
    assert.equal(telHref("5585988887777"), "tel:+5585988887777");
  });

  test("parseBRL aceita formatos digitados", () => {
    assert.equal(parseBRL("45.000,50"), 45000.5);
    assert.equal(parseBRL("R$ 1.200"), 1200);
    assert.equal(parseBRL("1200.75"), 1200.75);
    assert.equal(parseBRL(""), null);
    assert.ok(Number.isNaN(parseBRL("abc")));
  });

  test("nova oportunidade: valida cliente, telefone, UF e valor", () => {
    const ok = validateNewOpportunity({ title: "", clientName: "Maria", phone: "(85) 99999-0000", state: "ce", value: "1.000,00" });
    assert.deepEqual(ok.errors, {});
    assert.equal(ok.values.phone, "85999990000");
    assert.equal(ok.values.state, "CE");
    assert.equal(ok.values.value, 1000);
    assert.equal(ok.values.title, "Maria", "sem título usa o nome do cliente");

    const bad = validateNewOpportunity({ title: "", clientName: "M", phone: "123", state: "Ceará", value: "-5" });
    assert.deepEqual(Object.keys(bad.errors).sort(), ["clientName", "phone", "state", "value"]);
  });

  test("motivo de perda obrigatório (mínimo 3 caracteres)", () => {
    assert.ok(validateLostReason(""));
    assert.ok(validateLostReason(" a "));
    assert.equal(validateLostReason("Preço"), null);
  });
});
