import { test } from "node:test";
import assert from "node:assert/strict";
import { authErrorMessage, validatePassword } from "../src/core/auth/auth-service.ts";

test("validação de senha", () => {
  assert.match(validatePassword("123", "123") ?? "", /pelo menos 8/);
  assert.match(validatePassword("12345678", "87654321") ?? "", /não conferem/);
  assert.equal(validatePassword("senhaForte1", "senhaForte1"), null);
});

test("mensagens de erro em português, sem detalhes internos", () => {
  assert.equal(authErrorMessage({ message: "Invalid login credentials" }), "E-mail ou senha incorretos.");
  assert.equal(authErrorMessage({ message: "Email not confirmed" }), "Confirme seu e-mail antes de entrar.");
  assert.equal(authErrorMessage({ message: "TypeError: Failed to fetch" }), "Sem conexão com o servidor. Verifique a internet.");
  assert.equal(authErrorMessage({ message: "pg error 42501 at relation x" }), "Não foi possível concluir. Tente novamente.");
});
