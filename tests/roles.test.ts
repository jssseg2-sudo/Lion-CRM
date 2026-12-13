import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMERCIAL_ROLE_LABEL, COMMERCIAL_ROLES, LION_SYSTEMS_ROLES, commercialRoleFromLionSystems, isCommercialRole } from "../src/core/shared/roles.ts";

test("cargos comerciais: administrador, gerente, supervisor e vendedor", () => {
  assert.deepEqual([...COMMERCIAL_ROLES], ["admin", "manager", "supervisor", "seller"]);
  assert.equal(COMMERCIAL_ROLE_LABEL.manager, "Gerente");
  assert.equal(COMMERCIAL_ROLE_LABEL.supervisor, "Supervisor");
  assert.equal(COMMERCIAL_ROLE_LABEL.admin, "Administrador");
  assert.equal(COMMERCIAL_ROLE_LABEL.seller, "Vendedor");
});

test("nenhum cargo do Lion-systems vira cargo comercial automaticamente", () => {
  for (const role of LION_SYSTEMS_ROLES) assert.equal(commercialRoleFromLionSystems(role), null, role);
});

test("isCommercialRole", () => {
  assert.equal(isCommercialRole("seller"), true);
  assert.equal(isCommercialRole("technician"), false);
  assert.equal(isCommercialRole(undefined), false);
});
