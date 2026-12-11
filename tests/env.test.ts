import { test } from "node:test";
import assert from "node:assert/strict";
import { looksLikeServiceRole, parseSupabaseEnv } from "../src/core/database/env.ts";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role: string) => `${b64({ alg: "HS256" })}.${b64({ role })}.assinatura`;

test("aceita URL e chave pública válidas", () => {
  const r = parseSupabaseEnv({ VITE_SUPABASE_URL: "https://abcdefgh.supabase.co/", VITE_SUPABASE_ANON_KEY: jwt("anon") });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.env.url, "https://abcdefgh.supabase.co");
});

test("aceita Supabase local", () => {
  assert.equal(parseSupabaseEnv({ VITE_SUPABASE_URL: "http://127.0.0.1:54321", VITE_SUPABASE_ANON_KEY: "sb_publishable_x" }).ok, true);
});

test("recusa variáveis ausentes", () => {
  const r = parseSupabaseEnv({});
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.problems.length, 2);
});

test("recusa chave service_role no navegador", () => {
  for (const key of [jwt("service_role"), "sb_secret_abc"]) {
    assert.equal(looksLikeServiceRole(key), true);
    const r = parseSupabaseEnv({ VITE_SUPABASE_URL: "https://abcdefgh.supabase.co", VITE_SUPABASE_ANON_KEY: key });
    assert.equal(r.ok, false);
  }
});

test("recusa URL que não é do Supabase", () => {
  assert.equal(parseSupabaseEnv({ VITE_SUPABASE_URL: "https://exemplo.com", VITE_SUPABASE_ANON_KEY: jwt("anon") }).ok, false);
});
