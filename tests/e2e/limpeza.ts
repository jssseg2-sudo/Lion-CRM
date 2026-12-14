/**
 * Limpeza comum das suítes E2E antigas, no mesmo jeito da fase08c-qa: pela API,
 * como administrador, arquiva os clientes cujo nome contém a marca da execução
 * e os cards deles. Chame no `after`, que roda mesmo quando um teste falha.
 * Só arquiva (o histórico fica) e só o que tem a marca. Exige o projeto de dev
 * (a trava está em fase051-contas).
 */
import assert from "node:assert/strict";
import { adminA, COMPANY_A, crm, type Row } from "./fase051-contas";

export async function arquivarDaExecucao(marca: string) {
  // Marca curta ou genérica demais poderia pegar cliente que não é deste teste.
  assert.ok(marca.length >= 9, "marca da execução curta demais para arquivar com segurança");
  const admin = await adminA();
  const now = new Date().toISOString();
  const found = await crm(admin).from("clients").select("id").eq("company_id", COMPANY_A).like("name", `%${marca}%`);
  assert.equal(found.error, null, found.error?.message);
  for (const { id } of (found.data ?? []) as Row[]) {
    const cards = await crm(admin).from("opportunities").update({ archived_at: now }).eq("client_id", id as string).is("archived_at", null);
    assert.equal(cards.error, null, cards.error?.message);
    const client = await crm(admin).from("clients").update({ archived_at: now }).eq("id", id as string).is("archived_at", null);
    assert.equal(client.error, null, client.error?.message);
  }
}
