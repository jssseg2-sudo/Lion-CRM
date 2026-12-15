import { test } from "node:test";
import assert from "node:assert/strict";
import { receiverOptions } from "../src/modules/members/domain/members.ts";
import type { CompanyMember } from "../src/modules/members/types.ts";

const member = (user_id: string, is_active: boolean, has_access = is_active) =>
  ({ user_id, is_active, has_access }) as CompanyMember;

test("receber o trabalho de um excluído: só ativo, com acesso e que não seja quem sai", () => {
  const team = [member("sai", true), member("ativo", true), member("inativo", false), member("bloqueado", true, false)];
  assert.deepEqual(receiverOptions(team, "sai").map((m) => m.user_id), ["ativo"]);
  // Excluindo um inativo, todos os ativos com acesso podem receber.
  assert.deepEqual(receiverOptions(team, "inativo").map((m) => m.user_id), ["sai", "ativo"]);
});
