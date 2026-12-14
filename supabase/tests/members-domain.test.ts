/**
 * Regras puras da Fase 05 (sem banco): domínio de membros e regras do funil
 * por empresa. Ficam em supabase/tests porque são o par das funções SQL.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  JOB_TITLE_MAX, memberDisplayName, normalizeJobTitle, roleLabel, summarizeMembers, validateJobTitle, wouldRemoveLastAdmin,
  ROLE_OPTIONS, assignableRoles, canConfigureFunnel, canManageMembers, seesAllRecords, validateNewMember, validateNewPassword,
} from "../../src/modules/members/domain/members.ts";
import {
  DEFAULT_PIPELINE_RULES, STALLED_DAYS, computeStats, filterOpportunities, focusOf, focusOptions, isProposalPending, isStalled,
  rulesFromSettings, validateStalledDays, type PipelineFilters,
} from "../../src/modules/sales-pipeline/domain/pipeline.ts";
import type { CompanyMember } from "../../src/modules/members/types.ts";
import type { CompanySettings, Opportunity, PipelineStage } from "../../src/modules/sales-pipeline/types.ts";

function member(over: Partial<CompanyMember> = {}): CompanyMember {
  return {
    member_id: "m", user_id: "u", full_name: "Fulano", email: "f@example.com", commercial_role: "seller", job_title: null,
    is_active: true, has_access: true, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
    must_change_password: false, can_manage: true, can_reset_password: false, ...over,
  };
}

describe("membros: cargo (job_title)", () => {
  test("apara espaços e transforma vazio em null", () => {
    assert.equal(normalizeJobTitle("  Gerente  "), "Gerente");
    assert.equal(normalizeJobTitle("   "), null);
    assert.equal(normalizeJobTitle(null), null);
    assert.equal(normalizeJobTitle(undefined), null);
  });
  test("aceita até o limite e recusa acima", () => {
    assert.equal(validateJobTitle("x".repeat(JOB_TITLE_MAX)), null);
    assert.match(validateJobTitle("x".repeat(JOB_TITLE_MAX + 1)) ?? "", /no máximo 120/);
    assert.equal(validateJobTitle(null), null);
  });
  test("rótulos e nome para exibir", () => {
    assert.equal(roleLabel("admin"), "Administrador");
    assert.equal(roleLabel("seller"), "Vendedor");
    assert.equal(roleLabel("outro"), "outro");
    assert.equal(memberDisplayName(member({ full_name: " Ana " })), "Ana");
    assert.equal(memberDisplayName(member({ full_name: null, email: "a@x.com" })), "a@x.com");
    assert.equal(memberDisplayName(member({ full_name: null, email: null })), "Sem nome");
  });
});

describe("membros: último administrador (prévia da tela)", () => {
  const admin1 = member({ user_id: "a1", commercial_role: "admin" });
  const admin2 = member({ user_id: "a2", commercial_role: "admin" });
  const seller = member({ user_id: "s1" });

  test("único admin efetivo não pode sair", () => {
    assert.equal(wouldRemoveLastAdmin([admin1, seller], "a1"), true);
  });
  test("com outro admin efetivo pode", () => {
    assert.equal(wouldRemoveLastAdmin([admin1, admin2, seller], "a1"), false);
  });
  test("outro admin inativo ou sem acesso não conta", () => {
    assert.equal(wouldRemoveLastAdmin([admin1, { ...admin2, is_active: false }], "a1"), true);
    assert.equal(wouldRemoveLastAdmin([admin1, { ...admin2, has_access: false }], "a1"), true);
  });
  test("vendedor, inexistente ou admin já inativo não disparam a regra", () => {
    assert.equal(wouldRemoveLastAdmin([admin1, seller], "s1"), false);
    assert.equal(wouldRemoveLastAdmin([admin1], "zzz"), false);
    assert.equal(wouldRemoveLastAdmin([{ ...admin1, is_active: false }], "a1"), false);
  });
  test("resumo conta ativos, inativos, cargos e sem acesso", () => {
    const s = summarizeMembers([admin1, seller, { ...admin2, is_active: false }, member({ user_id: "s2", has_access: false })]);
    assert.deepEqual(s, { total: 4, active: 3, inactive: 1, admins: 1, managers: 0, supervisors: 0, sellers: 2, noAccess: 1 });
  });
});

describe("membros: quatro cargos (Fase 05.1)", () => {
  test("quem gerencia quem", () => {
    assert.deepEqual(assignableRoles("admin"), ["seller", "supervisor", "manager", "admin"]);
    assert.deepEqual(assignableRoles("manager"), ["seller", "supervisor"]);
    assert.deepEqual(assignableRoles("supervisor"), []);
    assert.deepEqual(assignableRoles("seller"), []);
    assert.equal(canManageMembers("supervisor"), false);
  });
  test("o que cada cargo alcança", () => {
    assert.deepEqual(ROLE_OPTIONS.map((o) => o.label), ["Vendedor", "Supervisor", "Gerente", "Administrador"]);
    assert.equal(seesAllRecords("seller"), false);
    assert.equal(seesAllRecords("supervisor"), true);
    assert.equal(canConfigureFunnel("supervisor"), false);
    assert.equal(canConfigureFunnel("manager"), true);
  });
  test("resumo separa gerentes e supervisores", () => {
    const s = summarizeMembers([member({ commercial_role: "manager" }), member({ commercial_role: "supervisor" })]);
    assert.deepEqual([s.managers, s.supervisors, s.sellers], [1, 1, 0]);
  });
  test("validação do novo membro e da senha nova", () => {
    assert.equal(validateNewMember({ email: "ana@example.com", fullName: "Ana Lima" }), null);
    assert.match(validateNewMember({ email: "ana@example.com", fullName: "A" }) ?? "", /nome/);
    assert.match(validateNewMember({ email: "ana", fullName: "Ana" }) ?? "", /e-mail/);
    assert.match(validateNewPassword("curta", "curta") ?? "", /pelo menos 8/);
    assert.match(validateNewPassword("senha-longa", "outra-longa") ?? "", /não são iguais/);
    assert.equal(validateNewPassword("senha-longa", "senha-longa"), null);
  });
});

describe("funil: regras por empresa", () => {
  const NOW = new Date("2026-12-11T15:00:00Z");
  const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
  const stages: PipelineStage[] = [
    { id: "s1", pipeline_id: "p", name: "Lead", position: 1, stage_type: "open", stage_key: "lead_received", color: null, is_active: true },
    { id: "s5", pipeline_id: "p", name: "Elaboração", position: 5, stage_type: "open", stage_key: "proposal_drafting", color: null, is_active: true },
    { id: "s6", pipeline_id: "p", name: "Enviada", position: 6, stage_type: "open", stage_key: "proposal_sent", color: null, is_active: true },
    { id: "s7", pipeline_id: "p", name: "Negociação", position: 7, stage_type: "open", stage_key: "negotiation", color: null, is_active: true },
  ];
  const byId = new Map(stages.map((s) => [s.id, s]));
  let seq = 0;
  function opp(over: Partial<Opportunity> = {}): Opportunity {
    seq += 1;
    return {
      id: `o${seq}`, company_id: "c", client_id: `cl${seq}`, pipeline_id: "p", stage_id: "s1", origin_opportunity_id: null, owner_id: "u1", title: `Op ${seq}`, project_type: null,
      estimated_value: null, lead_source_id: null, expected_close_date: null, next_activity_at: null, last_movement_at: ago(1),
      won_at: null, lost_at: null, lost_reason: null, created_at: ago(1), updated_at: ago(1), archived_at: null,
      client: { id: `cl${seq}`, name: `Cliente ${seq}`, phone: null, whatsapp: null, city: null, state: null, client_type: "pf" },
      ...over,
    };
  }
  const settings = (over: Partial<CompanySettings> = {}): CompanySettings => ({
    company_id: "c", stalled_days: 7, proposal_stage_keys: ["proposal_drafting", "proposal_sent"], updated_at: ago(0), ...over,
  });
  const ALL: PipelineFilters = { search: "", owner: "all", sourceId: "all", focus: "all", from: null, to: null };

  test("sem linha de configuração valem os padrões", () => {
    assert.equal(rulesFromSettings(null), DEFAULT_PIPELINE_RULES);
    assert.equal(rulesFromSettings(undefined), DEFAULT_PIPELINE_RULES);
    assert.equal(DEFAULT_PIPELINE_RULES.stalledDays, STALLED_DAYS);
    assert.deepEqual([...DEFAULT_PIPELINE_RULES.proposalStageKeys], ["proposal_drafting", "proposal_sent"]);
  });
  test("converte a linha da empresa e protege contra valor inválido", () => {
    const r = rulesFromSettings(settings({ stalled_days: 14, proposal_stage_keys: ["negotiation"] }));
    assert.equal(r.stalledDays, 14);
    assert.deepEqual([...r.proposalStageKeys], ["negotiation"]);
    assert.equal(rulesFromSettings(settings({ stalled_days: 0 })).stalledDays, STALLED_DAYS);
    assert.equal(rulesFromSettings(settings({ proposal_stage_keys: [] })).proposalStageKeys.length, 0);
  });
  test("dias configurados mudam o que é parada", () => {
    const o = opp({ last_movement_at: ago(10) });
    assert.equal(isStalled(o, byId, NOW), true);
    assert.equal(isStalled(o, byId, NOW, rulesFromSettings(settings({ stalled_days: 14 }))), false);
    assert.equal(isStalled(opp({ last_movement_at: ago(3) }), byId, NOW, rulesFromSettings(settings({ stalled_days: 3 }))), true);
  });
  test("etapas configuradas mudam o que é proposta pendente", () => {
    const negotiation = opp({ stage_id: "s7" });
    const sent = opp({ stage_id: "s6" });
    assert.equal(isProposalPending(negotiation, byId), false);
    assert.equal(isProposalPending(sent, byId), true);
    const custom = rulesFromSettings(settings({ proposal_stage_keys: ["negotiation"] }));
    assert.equal(isProposalPending(negotiation, byId, custom), true);
    assert.equal(isProposalPending(sent, byId, custom), false);
  });
  test("filtro e indicadores usam as regras recebidas", () => {
    const list = [opp({ last_movement_at: ago(10), stage_id: "s7" }), opp({ last_movement_at: ago(1), stage_id: "s6" })];
    const rules = rulesFromSettings(settings({ stalled_days: 14, proposal_stage_keys: ["negotiation"] }));
    assert.equal(filterOpportunities(list, { ...ALL, focus: "stalled" }, stages, "u1", NOW).length, 1);
    assert.equal(filterOpportunities(list, { ...ALL, focus: "stalled" }, stages, "u1", NOW, rules).length, 0);
    assert.equal(filterOpportunities(list, { ...ALL, focus: "proposals" }, stages, "u1", NOW, rules).length, 1);
    assert.equal(computeStats(list, stages, NOW).stalledCount, 1);
    assert.equal(computeStats(list, stages, NOW, rules).stalledCount, 0);
  });
  test("texto do foco acompanha os dias configurados", () => {
    assert.match(focusOf("stalled").hint, /7 dias/);
    assert.match(focusOf("stalled", rulesFromSettings(settings({ stalled_days: 21 }))).hint, /21 dias/);
    assert.equal(focusOptions().length, 5);
  });
  test("validação dos dias digitados", () => {
    assert.equal(validateStalledDays(1), null);
    assert.equal(validateStalledDays(365), null);
    assert.notEqual(validateStalledDays(0), null);
    assert.notEqual(validateStalledDays(366), null);
    assert.notEqual(validateStalledDays(2.5), null);
    assert.notEqual(validateStalledDays(Number.NaN), null);
  });
});
