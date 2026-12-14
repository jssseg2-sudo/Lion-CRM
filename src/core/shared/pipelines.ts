/**
 * O que os módulos (Funil, Relatórios) precisam saber sobre os funis.
 * Sem funil informado, telas e relatórios mostram "Vendas".
 */
import type { crmDb } from "../database/supabase.ts";

/** Passe no lugar do id para não filtrar por funil. */
export const ALL_PIPELINES = "all";

/** Consulta do id do funil "Vendas". Quem chama trata o erro; data null = empresa sem funis. */
export const salesPipelineQuery = (db: ReturnType<typeof crmDb>, companyId: string) =>
  db.from("pipelines").select("id").eq("company_id", companyId).eq("is_sales", true).maybeSingle();
