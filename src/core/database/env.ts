/**
 * Leitura e validação das variáveis de ambiente do navegador.
 * Sem configuração válida o app mostra uma tela de configuração,
 * em vez de criar um cliente Supabase com valores falsos.
 */
export type SupabaseEnv = { url: string; anonKey: string };

export type EnvResult =
  | { ok: true; env: SupabaseEnv }
  | { ok: false; problems: string[] };

export function parseSupabaseEnv(raw: Record<string, string | undefined>): EnvResult {
  const problems: string[] = [];
  const url = (raw.VITE_SUPABASE_URL ?? "").trim();
  const anonKey = (raw.VITE_SUPABASE_ANON_KEY ?? "").trim();

  if (!url) problems.push("VITE_SUPABASE_URL não foi definida.");
  else if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url)) {
    problems.push("VITE_SUPABASE_URL não parece uma URL de projeto Supabase.");
  }

  if (!anonKey) problems.push("VITE_SUPABASE_ANON_KEY não foi definida.");
  else if (looksLikeServiceRole(anonKey)) {
    problems.push("A chave informada é de service_role. Use apenas a chave pública (anon/publishable) no navegador.");
  }

  return problems.length ? { ok: false, problems } : { ok: true, env: { url: url.replace(/\/$/, ""), anonKey } };
}

/** Detecta chave administrativa (JWT legado com role=service_role ou chave secreta nova sb_secret_). */
export function looksLikeServiceRole(key: string) {
  if (key.startsWith("sb_secret_")) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const json = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return json?.role === "service_role";
  } catch {
    return false;
  }
}
