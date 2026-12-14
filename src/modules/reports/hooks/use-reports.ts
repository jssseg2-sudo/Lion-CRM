import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { notify } from "@/components/feedback/toaster";
import { useCompany } from "@/core/auth/company-context";
import { fetchDirectory, fetchLeadSources, fetchStages } from "@/modules/sales-pipeline";
import { toCsv, type CsvTable } from "../domain/csv";
import { activitiesTable, clientsTable, dealsTable, exportFileName, inactiveIds, sellersTable, type ExportKind } from "../domain/export";
import * as rows from "../services/export-service";
import { fetchReport, ReportError } from "../services/report-service";
import type { Report, ReportQuery } from "../types";

/** O time continua vendendo com a tela aberta: os números se atualizam sozinhos. */
const AUTO_REFRESH_MS = 60_000;

export type ReportFilterValues = { ownerId: string; sourceId: string; stageId: string };
export const NO_FILTERS: ReportFilterValues = { ownerId: "", sourceId: "", stageId: "" };

export function useReport(query: ReportQuery) {
  return useQuery({
    // Prefixo ["crm"]: mover um negócio ou concluir uma atividade atualiza os números.
    queryKey: ["crm", "reports", query.companyId, query.from, query.to, query.ownerId, query.sourceId, query.stageId],
    queryFn: () => fetchReport(query),
    refetchInterval: AUTO_REFRESH_MS,
    refetchOnWindowFocus: true,
  });
}

const teamQuery = (companyId: string) =>
  ({ queryKey: ["crm", "reports", companyId, "team"], queryFn: () => fetchDirectory(companyId) });

/** Listas dos filtros. Vendedor não filtra por pessoa, então não busca a equipe. */
export function useFilterOptions(seesTeam: boolean) {
  const companyId = useCompany().current.company_id;
  const options = { staleTime: 5 * 60_000, placeholderData: keepPreviousData } as const;
  const team = useQuery({ ...options, ...teamQuery(companyId), enabled: seesTeam });
  const sources = useQuery({ ...options, queryKey: ["crm", "reports", companyId, "sources"], queryFn: () => fetchLeadSources(companyId) });
  const stages = useQuery({ ...options, queryKey: ["crm", "reports", companyId, "stages"], queryFn: () => fetchStages(companyId) });
  return {
    team: team.data ?? [],
    sources: sources.data ?? [],
    stages: stages.data ?? [],
    retry: () => {
      for (const q of [team, sources, stages]) if (q.isError) void q.refetch();
    },
  };
}

function download(fileName: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Linhas de cada planilha, buscadas na hora do clique. */
async function buildTable(kind: Exclude<ExportKind, "sellers">, query: ReportQuery): Promise<CsvTable> {
  const { companyId, from, to } = query;
  if (kind === "clients") {
    const [clients, sources] = await Promise.all([rows.fetchExportClients(query), rows.fetchSourceNames(companyId)]);
    return clientsTable(clients, sources);
  }
  if (kind === "activities") {
    const [activities, team] = await Promise.all([rows.fetchExportActivities(query), rows.fetchTeamNames(companyId)]);
    return activitiesTable(activities, query, team, new Date());
  }
  const [deals, team, sources] = await Promise.all([
    rows.fetchExportDeals(query), rows.fetchTeamNames(companyId), rows.fetchSourceNames(companyId),
  ]);
  return dealsTable(deals, from, to, team, sources);
}

export function useExport(query: ReportQuery, today: string, seesTeam: boolean) {
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const queryClient = useQueryClient();

  /** A planilha de desempenho sai dos números da tela; a equipe (já carregada) diz quem está inativo. */
  async function sellersSheet(report: Report) {
    const team = seesTeam
      ? await queryClient.ensureQueryData(teamQuery(query.companyId)).catch((e: Error) => { throw new ReportError(e.message); })
      : [];
    return sellersTable(report.sellers, query.from, query.to, inactiveIds(team));
  }

  async function run(kind: ExportKind, report: Report) {
    setBusy(kind);
    try {
      const table = kind === "sellers" ? await sellersSheet(report) : await buildTable(kind, query);
      if (table.rows.length === 0) {
        notify.info("Nada para exportar", "Não há registros com este período e estes filtros.");
      } else {
        const fileName = exportFileName(kind, query.from, query.to, today);
        download(fileName, toCsv(table));
        notify.success("Planilha gerada", fileName);
      }
    } catch (error) {
      notify.error("Não foi possível exportar", error instanceof ReportError ? error.message : "Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  return { busy, run };
}
