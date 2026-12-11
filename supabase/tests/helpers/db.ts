/**
 * Banco de desenvolvimento descartável para os testes do schema crm.
 *
 * Usa PGlite (PostgreSQL em WebAssembly, roda dentro do Node) para não
 * depender de Docker nem tocar em nenhum banco real. Monta, nesta ordem:
 *   1. a simulação mínima da plataforma Supabase (papéis + schema auth);
 *   2. o SQL versionado do Lion-systems (cópia fiel, conferida por SHA-256);
 *   3. as migrations do Lion CRM em supabase/migrations/.
 */
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const FIXTURES = join(ROOT, "supabase", "tests", "fixtures");
export const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");

/** SHA-256 das cópias do SQL do Lion-systems (commit 31284b9, v1.9.0). */
export const LION_SYSTEMS_FIXTURES: Record<string, string> = {
  "lion-systems-init.sql": "1406ff279fc48e69a2bce38ecc083612dc66b15a94ddc04ba9b3fd3ced559e5e",
  "lion-systems-20261120191322_add_push_subscription_updated_at.sql":
    "476ae1d874a9c775074f7cad504f63c80f643a392af8f306d444dac8fec1fa84",
};

export function sha256(path: string) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function fixturePath(name: string) {
  return join(FIXTURES, name);
}

export function crmMigrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => join(MIGRATIONS_DIR, f));
}

export async function createBaseDb() {
  const db = new PGlite({ extensions: { pgcrypto, uuid_ossp } });
  await db.exec(readFileSync(fixturePath("supabase-stub.sql"), "utf8"));
  for (const name of Object.keys(LION_SYSTEMS_FIXTURES)) {
    await db.exec(readFileSync(fixturePath(name), "utf8"));
  }
  return db;
}

export async function applyCrmMigrations(db: PGlite) {
  for (const file of crmMigrationFiles()) {
    await db.exec(readFileSync(file, "utf8"));
  }
}

/**
 * Retrato do catálogo de um schema: tabelas, colunas, restrições, índices,
 * gatilhos (inclusive internos de FK), políticas RLS, funções, views e
 * privilégios. Serve para provar que as migrations do CRM não mexem no
 * schema public (Lion-systems) nem no auth.
 */
export async function catalogSnapshot(db: PGlite, schema: string) {
  const q = async (sql: string) => (await db.query(sql, [schema])).rows;
  return {
    tables: await q(`select c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.relacl::text
                     from pg_class c join pg_namespace n on n.oid=c.relnamespace
                     where n.nspname=$1 order by 1,2`),
    columns: await q(`select table_name, column_name, data_type, is_nullable, column_default
                      from information_schema.columns where table_schema=$1 order by 1,2`),
    constraints: await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(c.oid) def
                          from pg_constraint c join pg_namespace n on n.oid=c.connamespace
                          where n.nspname=$1 order by 1,2`),
    indexes: await q(`select tablename, indexname, indexdef from pg_indexes where schemaname=$1 order by 1,2`),
    triggers: await q(`select tgrelid::regclass::text t, tgname, tgisinternal, tgenabled
                       from pg_trigger tg join pg_class c on c.oid=tg.tgrelid join pg_namespace n on n.oid=c.relnamespace
                       where n.nspname=$1 order by 1,2`),
    policies: await q(`select tablename, policyname, cmd, roles::text, qual, with_check
                       from pg_policies where schemaname=$1 order by 1,2`),
    functions: await q(`select p.proname, pg_get_function_identity_arguments(p.oid) args, md5(p.prosrc) src, p.prosecdef, p.proacl::text
                        from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                        where n.nspname=$1 order by 1,2`),
    views: await q(`select viewname, md5(definition) from pg_views where schemaname=$1 order by 1`),
    schemaAcl: await q(`select nspacl::text from pg_namespace where nspname=$1`),
  };
}

export type Claims = { sub?: string; role?: string; email?: string };

/**
 * Executa `fn` como um usuário autenticado (papel `authenticated` com o JWT
 * simulado), como o PostgREST faz no Supabase. Sempre volta ao superusuário.
 */
export async function asUser<T>(db: PGlite, claims: Claims | null, fn: () => Promise<T>, role = "authenticated") {
  const json = claims ? JSON.stringify({ role, ...claims }) : "";
  await db.query("select set_config('request.jwt.claims', $1, false)", [json]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims', '', false)");
  }
}

/** Executa e devolve a mensagem do erro (ou null se não houve erro). */
export async function errorOf(p: Promise<unknown>) {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}
