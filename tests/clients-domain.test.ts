import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatCep, formatDocument, isValidCnpj, isValidCpf, isValidUf, maskCep, maskDocument, maskPhone, telHref, whatsappHref,
} from "../src/lib/brazil.ts";
import {
  EMPTY_CLIENT_FORM, auditActionLabel, clientChangesLabel, duplicateQuery, duplicateSummary, formatAddress,
  isBlockingDuplicate, sanitizeSearch, toPayload, validateClient,
} from "../src/modules/clients/domain/client.ts";

test("CPF e CNPJ: dígitos verificadores, máscara e repetidos", () => {
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("529.982.247-24"), false);
  assert.equal(isValidCpf("111.111.111-11"), false);
  assert.equal(isValidCnpj("11.222.333/0001-81"), true);
  assert.equal(isValidCnpj("11.222.333/0001-82"), false);
  assert.equal(isValidCnpj("00000000000000"), false);
  assert.equal(formatDocument("52998224725"), "529.982.247-25");
  assert.equal(formatDocument("11222333000181"), "11.222.333/0001-81");
  assert.equal(maskDocument("5299822", "pf"), "529.982.2");
  assert.equal(maskDocument("112223330001819999", "pj"), "11.222.333/0001-81");
  // CNPJ alfanumérico (exemplo oficial do Serpro)
  assert.equal(isValidCnpj("12.ABC.345/01DE-35"), true);
  assert.equal(isValidCnpj("12.ABC.345/01DE-36"), false);
  assert.equal(maskDocument("12abc34501de35", "pj"), "12.ABC.345/01DE-35");
  assert.equal(maskDocument("12abc", "pf"), "12");
  assert.equal(formatDocument("12ABC34501DE35"), "12.ABC.345/01DE-35");
});

test("telefone, CEP e UF", () => {
  assert.equal(maskPhone("85999990000"), "(85) 99999-0000");
  assert.equal(maskPhone("8532221111"), "(85) 3222-1111");
  assert.equal(maskPhone("5585999990000"), "5585999990000");
  assert.equal(telHref("(85) 99999-0000"), "tel:+5585999990000");
  assert.equal(whatsappHref("5585999990000"), "https://wa.me/5585999990000");
  assert.equal(maskCep("60000123"), "60000-123");
  assert.equal(formatCep("60000123"), "60000-123");
  assert.equal(isValidUf("ce"), true);
  assert.equal(isValidUf("XX"), false);
});

test("toPayload: vazios viram null, só dígitos, e-mail minúsculo, UF maiúscula", () => {
  const p = toPayload({ ...EMPTY_CLIENT_FORM, name: "  Maria   Souza ", document: "529.982.247-25", phone: "(85) 99999-0000",
    email: " Maria@Exemplo.COM ", state: "ce", postal_code: "60000-123", city: "  " });
  assert.equal(p.name, "Maria Souza");
  assert.equal(p.document, "52998224725");
  assert.equal(p.phone, "85999990000");
  assert.equal(p.email, "maria@exemplo.com");
  assert.equal(p.state, "CE");
  assert.equal(p.postal_code, "60000123");
  assert.equal(p.city, null);
  assert.equal(p.lead_source_id, null);
});

test("validateClient: mensagens por campo", () => {
  const ok = validateClient({ ...EMPTY_CLIENT_FORM, name: "Maria", document: "52998224725" });
  assert.equal(ok.valid, true);
  const bad = validateClient({ ...EMPTY_CLIENT_FORM, name: "M", document: "52998224724", phone: "123", email: "x@", postal_code: "123", state: "ZZ" });
  assert.deepEqual(Object.keys(bad.errors).sort(), ["document", "email", "name", "phone", "postal_code", "state"]);
  const pjWithCpf = validateClient({ ...EMPTY_CLIENT_FORM, client_type: "pj", name: "Empresa", document: "52998224725" });
  assert.match(pjWithCpf.errors.document ?? "", /CNPJ inválido/);
  assert.match(validateClient({ ...EMPTY_CLIENT_FORM, client_type: "pj", name: "" }).errors.name ?? "", /razão social/);
});

test("duplicidade: só documento de cliente ativo bloqueia; consulta só com dado mínimo", () => {
  assert.equal(isBlockingDuplicate({ reasons: ["document"], archived_at: null }), true);
  assert.equal(isBlockingDuplicate({ reasons: ["document"], archived_at: "2026-12-01" }), false);
  assert.equal(isBlockingDuplicate({ reasons: ["phone", "name"], archived_at: null }), false);
  assert.equal(duplicateSummary(["phone", "email"]), "mesmo telefone/WhatsApp, mesmo e-mail");
  assert.equal(duplicateQuery(toPayload({ ...EMPTY_CLIENT_FORM, name: "Jo", phone: "8599" })), null);
  assert.deepEqual(duplicateQuery(toPayload({ ...EMPTY_CLIENT_FORM, name: "João", document: "5299822" })),
    { document: null, phone: null, whatsapp: null, email: null, name: "João" });
});

test("pesquisa sanitizada, endereço e textos do histórico", () => {
  assert.equal(sanitizeSearch(" a,b(c)%d_e "), "a b c d e");
  assert.equal(sanitizeSearch("joao@gmail.com"), "joao@gmail.com");
  assert.equal(formatAddress({ street: "Rua A", street_number: "10", district: "Centro", city: "Fortaleza", state: "CE" }), "Rua A, 10 · Centro · Fortaleza/CE");
  assert.equal(clientChangesLabel({ phone: {}, city: {}, updated_at: {} }), "Alterou telefone, cidade");
  assert.equal(auditActionLabel({ entity_type: "client", action: "updated", changes: { archived_at: { old: "2026-12-01", new: null } } }), "Cliente restaurado");
  assert.equal(auditActionLabel({ entity_type: "opportunity", action: "created", changes: {} }), "Oportunidade criada");
  assert.equal(auditActionLabel({ entity_type: "client", action: "archived", changes: {} }), "Cliente arquivado");
});
