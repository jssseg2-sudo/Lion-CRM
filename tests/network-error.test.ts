/** Fase 06e (R1): sem internet, Funil, Clientes e Membros avisam em português. */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { isNetworkError, OFFLINE_MESSAGE } from "../src/core/shared/network-error.ts";
import { ClientError, fail as clientsFail } from "../src/modules/clients/services/clients-service.ts";
import { memberErrorMessage } from "../src/modules/members/hooks/member-messages.ts";
import { fail as membersFail, functionError, MembersError } from "../src/modules/members/services/members-service.ts";
import { fail as pipelineFail, PipelineError } from "../src/modules/sales-pipeline/services/pipeline-service.ts";

// Cliente real do Supabase apontando para um servidor fora do ar: o erro é o mesmo que a tela recebe.
const offline = createClient("http://127.0.0.1:9", "chave-publica-falsa");

async function offlineError() {
  const { error } = await offline.schema("crm").from("clients").select("id");
  assert.ok(error);
  return error;
}

const isOffline = (type: new (...args: never[]) => Error) => (e: unknown) =>
  e instanceof type && e.message === OFFLINE_MESSAGE && (e as { code?: string }).code === "network";

describe("erro de rede", () => {
  test("reconhece os textos de cada navegador e não confunde com recusa do banco", () => {
    for (const text of [
      "TypeError: Failed to fetch", "TypeError: fetch failed", "TypeError: Load failed",
      "TypeError: NetworkError when attempting to fetch resource.", "AbortError: signal is aborted",
    ]) assert.ok(isNetworkError(text), text);
    assert.equal(isNetworkError("permission denied for table clients"), false);
  });

  test("Funil (pipeline-service)", async () => {
    const error = await offlineError();
    assert.throws(() => pipelineFail(error), isOffline(PipelineError));
  });

  test("Clientes (clients-service)", async () => {
    const error = await offlineError();
    assert.throws(() => clientsFail(error), isOffline(ClientError));
  });

  test("Membros (members-service): banco", async () => {
    const error = await offlineError();
    assert.throws(() => membersFail(error), isOffline(MembersError));
  });

  test("Membros (members-service): função crm-members", async () => {
    const { error } = await offline.functions.invoke("crm-members", { body: {} });
    const result = await functionError(error);
    assert.ok(isOffline(MembersError)(result), result.message);
    assert.equal(memberErrorMessage(result), OFFLINE_MESSAGE);
  });
});
