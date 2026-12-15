import { test } from "node:test";
import assert from "node:assert/strict";
import {
  companyForm, EMPTY_COMPANY_FORM, formatCep, formatCnpj, formatPhone, PROFILE_ERROR_FIELD, sameCompanyForm,
} from "../src/modules/settings/domain/company.ts";
import type { CompanyProfile } from "../src/modules/settings/types.ts";

test("CNPJ ganha a pontuação e ignora o que passa de 14 dígitos", () => {
  assert.equal(formatCnpj("12345678000199"), "12.345.678/0001-99");
  assert.equal(formatCnpj("12.345.678/0001-99"), "12.345.678/0001-99");
  assert.equal(formatCnpj("123456780001999999"), "12.345.678/0001-99");
  assert.equal(formatCnpj(""), "");
});

test("CNPJ alfanumérico (IN RFB 2.229/2024) é preservado", () => {
  assert.equal(formatCnpj("12ABC34501DE35"), "12.ABC.345/01DE-35");
  assert.equal(formatCnpj("12.abc.345/01de-35"), "12.ABC.345/01DE-35");
});

test("CEP e telefone: fixo, celular e com o país", () => {
  assert.equal(formatCep("60123456"), "60123-456");
  assert.equal(formatCep("60123-456"), "60123-456");
  assert.equal(formatPhone("8532221234"), "(85) 3222-1234");
  assert.equal(formatPhone("85999998888"), "(85) 99999-8888");
  assert.equal(formatPhone("5585999998888"), "+55 (85) 99999-8888");
  assert.equal(formatPhone("55859999988889999"), "+55 (85) 99999-8888");
});

test("sem perfil, o formulário começa vazio e com UF do Ceará", () => {
  assert.deepEqual(companyForm(null), EMPTY_COMPANY_FORM);
  assert.equal(EMPTY_COMPANY_FORM.state, "CE");
});

test("o formulário mostra o que está salvo, com máscara", () => {
  const profile = {
    company_id: "c1", legal_name: "Lion Engenharia", cnpj: "12345678000199", postal_code: "60123456",
    street: "Rua A", street_number: "10", complement: null, district: "Centro", city: "Fortaleza", state: "CE",
    phone: "85999998888", email: "contato@lion.com", website: "lion.com.br", instagram: "@lion", facebook: null,
    linkedin: null, youtube: null, logo_path: null, timezone: "America/Fortaleza", updated_at: "2026-12-15T00:00:00Z",
  } satisfies CompanyProfile;
  const form = companyForm(profile);
  assert.equal(form.cnpj, "12.345.678/0001-99");
  assert.equal(form.postal_code, "60123-456");
  assert.equal(form.phone, "(85) 99999-8888");
  assert.equal(form.complement, "");
  assert.equal(form.instagram, "@lion");
});

test("nada mudou quando só muda o espaço em volta", () => {
  const a = { ...EMPTY_COMPANY_FORM, legal_name: "Lion" };
  assert.equal(sameCompanyForm(a, { ...a, legal_name: "  Lion  " }), true);
  assert.equal(sameCompanyForm(a, { ...a, legal_name: "Lion Engenharia" }), false);
});

test("cada hint do contrato aponta para o campo certo", () => {
  assert.equal(PROFILE_ERROR_FIELD.invalid_cnpj, "cnpj");
  assert.equal(PROFILE_ERROR_FIELD.invalid_postal_code, "postal_code");
  // Rede social não diz qual dos quatro campos falhou: o aviso fica geral.
  assert.equal(PROFILE_ERROR_FIELD.invalid_social, undefined);
});
