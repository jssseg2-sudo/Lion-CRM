import { test } from "node:test";
import assert from "node:assert/strict";
import { LAST_ADMIN_MESSAGE } from "../src/modules/members/domain/members.ts";
import { FUNCTION_ERROR_MESSAGES, memberErrorMessage } from "../src/modules/members/hooks/member-messages.ts";

test("cada código da função crm-members tem mensagem própria em português", () => {
  const codes = [
    "forbidden", "reserved_email", "already_member", "reset_not_allowed", "member_inactive",
    "member_not_found", "not_authenticated", "invalid_request", "internal", "email_not_confirmed",
  ];
  for (const code of codes) assert.ok(FUNCTION_ERROR_MESSAGES[code], code);
  assert.equal(
    memberErrorMessage({ code: "reset_not_allowed", hint: "reset_not_allowed", message: "x" }),
    "Essa pessoa também usa o Lion Systems; a senha é trocada por lá.",
  );
  assert.equal(memberErrorMessage({ code: "internal", message: "stack trace" }), FUNCTION_ERROR_MESSAGES.internal);
});

test("erros do banco: último admin e motivo exato do pedido inválido", () => {
  assert.equal(memberErrorMessage({ code: "PT409", hint: "last_admin", message: "x" }), LAST_ADMIN_MESSAGE);
  assert.equal(memberErrorMessage({ code: "invalid_request", message: "Informe um e-mail válido." }), "Informe um e-mail válido.");
  assert.equal(memberErrorMessage({ code: "23514", message: "O cargo pode ter no máximo 120 caracteres" }), "O cargo pode ter no máximo 120 caracteres");
});
