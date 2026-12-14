import assert from "node:assert/strict";
import { test } from "node:test";
import { funnelErrorMessage, mergeProposalKeys, moveItem, pickPipeline } from "../src/modules/sales-pipeline/domain/funnels.ts";
import { PipelineError, UNKNOWN_ERROR_MESSAGE, fail } from "../src/modules/sales-pipeline/services/pipeline-service.ts";
import type { Pipeline } from "../src/modules/sales-pipeline/types.ts";

const funnel = (id: string, extra: Partial<Pipeline> = {}): Pipeline =>
  ({ id, name: id, position: 0, is_active: true, is_sales: false, stalled_days: null, ...extra });

test("funil aberto: o do link, senão o lembrado (se ativo), senão Vendas", () => {
  const list = [funnel("a"), funnel("v", { is_sales: true }), funnel("off", { is_active: false })];
  assert.equal(pickPipeline(list, "off", "a")?.id, "off");
  assert.equal(pickPipeline(list, null, "a")?.id, "a");
  assert.equal(pickPipeline(list, null, "off")?.id, "v");
  assert.equal(pickPipeline(list, null, "apagado")?.id, "v");
  assert.equal(pickPipeline([], null, null), undefined);
});

test("mover item troca de posição e ignora limites", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 1), ["a", "c", "b"]);
  const list = ["a"];
  assert.equal(moveItem(list, 0, -1), list);
  assert.equal(moveItem(list, 0, 1), list);
});

test("salvar propostas pendentes não apaga chaves de colunas que a tela não mostra", () => {
  assert.deepEqual(mergeProposalKeys(["negociacao"], ["proposta", "etapa_oculta"], ["proposta", "negociacao"]), ["negociacao", "etapa_oculta"]);
});

test("cada recusa conhecida do banco tem uma frase própria", () => {
  const hints = ["has_cards", "sales_pipeline", "pipeline_columns", "cross_pipeline", "pipeline_inactive", "duplicate_name", "transfer_not_allowed"];
  const messages = hints.map((hint) => funnelErrorMessage({ hint, message: "texto do banco" }));
  assert.equal(new Set(messages).size, hints.length);
  assert.ok(messages.every((m) => m !== "texto do banco"));
  assert.match(funnelErrorMessage({ hint: "has_cards" }, "column"), /depois desative a coluna/);
  assert.match(funnelErrorMessage({ hint: "has_cards" }, "funnel"), /Desative o funil/);
  assert.equal(funnelErrorMessage({ message: "Outra regra" }), "Outra regra");
});

test("erro desconhecido do banco não vai cru para a tela", () => {
  const thrown = (error: { code?: string; message: string; hint?: string }) => {
    try { fail(error); } catch (e) { return e as PipelineError; }
    throw new Error("fail() deveria lançar");
  };
  assert.equal(thrown({ code: "XX000", message: "cache lookup failed for type 1234" }).message, UNKNOWN_ERROR_MESSAGE);
  assert.equal(thrown({ code: "23514", message: 'new row violates check constraint "x"' }).message, UNKNOWN_ERROR_MESSAGE);
  assert.equal(thrown({ code: "22023", message: "Informe o nome do funil" }).message, "Informe o nome do funil");
  assert.equal(thrown({ code: "PGRST301", message: "JWT expired" }).message, "Sua sessão expirou. Entre de novo.");
  assert.equal(thrown({ code: "23514", message: "Só coluna sem cards", hint: "has_cards" }).hint, "has_cards");
});

test("desarquivar com outro card ativo no destino diz o que fazer", () => {
  assert.throws(() => fail({ code: "23505", message: 'duplicate key value violates unique constraint "opportunities_sent_once_key"' }),
    { message: "Já existe um card ativo deste negócio nesse funil. Arquive aquele antes de desarquivar este." });
});
