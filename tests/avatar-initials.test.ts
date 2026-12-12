import { test } from "node:test";
import assert from "node:assert/strict";
import { initialsOf } from "../src/components/ui/avatar.tsx";

test("iniciais: primeira e última palavra", () => {
  assert.equal(initialsOf("Maria da Silva"), "MS");
  assert.equal(initialsOf("  samuel  "), "S");
  assert.equal(initialsOf(""), "?");
});

test("iniciais ignoram palavras sem letra ou número", () => {
  assert.equal(initialsOf("E2E Admin (DEV)"), "ED");
  assert.equal(initialsOf("João - Lion"), "JL");
  assert.equal(initialsOf("Ana & Cia"), "AC");
  assert.equal(initialsOf("(...) --"), "?");
});

test("iniciais respeitam acentos", () => {
  assert.equal(initialsOf("álvaro Érico"), "ÁÉ");
});
