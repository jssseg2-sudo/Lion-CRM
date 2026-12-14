/**
 * Acesso aos números dos Relatórios: uma chamada traz a tela inteira.
 * Quem soma o quê é decidido pelo banco (RLS): vendedor só o que é dele;
 * supervisor, gerente e admin, a empresa toda.
 */
import { crmDb } from "../../../core/database/supabase.ts";
import { isNetworkError, OFFLINE_MESSAGE } from "../../../core/shared/network-error.ts";
import type { Report, ReportQuery } from "../types.ts";

type CrmDb = ReturnType<typeof crmDb>;

export class ReportError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export type DbError = { message: string; code?: string; hint?: string };

/** Nunca repassa texto técnico em inglês: só o que o próprio CRM escreveu em português. */
export function reportFail({ message, code = "", hint = "" }: DbError, unexpected: string): never {
  if (isNetworkError(message)) throw new ReportError(OFFLINE_MESSAGE, "network");
  if (hint === "report_input") throw new ReportError(message, code);
  if (code === "42501") throw new ReportError("Você não tem permissão para ver estes números.", code);
  if (code.startsWith("PGRST30")) throw new ReportError("Sua sessão expirou. Entre de novo.", code);
  throw new ReportError(unexpected, code);
}

export async function fetchReport(query: ReportQuery, db: CrmDb = crmDb()): Promise<Report> {
  const { data, error } = await db.rpc("report_overview", {
    p_company_id: query.companyId,
    p_from: query.from,
    p_to: query.to,
    p_owner_id: query.ownerId || null,
    p_source_id: query.sourceId || null,
    p_stage_id: query.stageId || null,
    p_pipeline_id: query.pipelineId || null,
  });
  if (error) reportFail(error, "Não foi possível carregar o relatório. Tente de novo.");
  return data as Report;
}
