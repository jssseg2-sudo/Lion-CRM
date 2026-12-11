import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { parseSupabaseEnv } from "./env";

/**
 * Cliente Supabase único do app (identidade compartilhada com o Lion-systems).
 * - Auth: mesmo projeto, mesmos usuários.
 * - Dados comerciais: sempre pelo schema `crm` via `crmDb()`.
 * - Tabelas do Lion-systems (public.*): somente leitura de identidade
 *   (profiles, companies). Nunca gravar nelas a partir do CRM.
 */
export const envResult = parseSupabaseEnv((import.meta.env ?? {}) as Record<string, string | undefined>);

export const supabase: SupabaseClient | null = envResult.ok
  ? createClient(envResult.env.url, envResult.env.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
        storageKey: "lion-crm-auth",
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error("Supabase não configurado. Veja o README (variáveis VITE_SUPABASE_*).");
  return supabase;
}

/** Acesso às tabelas do schema crm (exige o schema exposto na API do Supabase). */
export function crmDb() {
  return requireSupabase().schema("crm");
}
