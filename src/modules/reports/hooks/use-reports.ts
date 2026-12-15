import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { notify } from "@/components/feedback/toaster";
import { useCompany } from "@/core/auth/company-context";
import { fetchDirectory, fetchLeadSources, fetchPipelines, fetchStages } from "@/modules/sales-pipeline";
import { toCsv, type CsvTable } from "../domain/csv";
import { activitiesTable, clientsTable, dealsTable, exportFileName, inactiveIds, sellersTable, type ExportKind } from "../domain/export";
import * as rows from "../services/export-service";
import { fetchReport, ReportError } from "../services/report-service";
import type { Report, ReportQuery } from "../types";

/** O time continua vendendo com a tela aberta: os números se atualizam sozinhos. */
const AUTO_REFRESH_MS = 60_000;

/** `pipelineId` vazio = "Vendas". Ele escolhe o funil; os outros três filtram dentro dele. */
export type ReportFilterValues = { pipelineId: string; ownerId: string; sourceId: string; stageId: string };
export const NO_FILTERS: ReportFilterValues = { pipelineId: "", ownerId: "", sourceId: "", stageId: "" };

export function useReport(query: ReportQuery) {
  return useQuery({
    // Prefixo ["crm"]: mover um negócio ou concluir uma atividade atualiza os números.
    queryKey: ["crm", "reports", query.companyId, query.from, query.to, query.pipelineId, query.ownerId, query.sourceId, query.stageId],
    queryFn: () => fetchReport(query),
    refetchInterval: AUTO_REFRESH_MS,
    refetchOnWindowFocus: true,
  });
}

const teamQuery = (companyId: string) =>
  ({
    queryKey: ["crm", "reports", companyId, "team"],
    queryFn: async () => (await fetchDirectory(companyId)).filter((m) => !m.is_deleted),
  });

/** Listas dos filtros. Vendedor não filtra por pessoa, então não busca a equipe. */
export function useFilterOptions(seesTeam: boolean, pipelineId: string) {
  const companyId = useCompany().current.company_id;
  const options = { staleTime: 5 * 60_000, placeholderData: keepPreviousData } as const;
  // A equipe acompanha os números: quem foi desativado aparece como "(inativo)" sem recarregar.
  const team = useQuery({
    ...teamQuery(companyId), enabled: seesTeam, staleTime: 0, placeholderData: keepPreviousData,
    refetchInterval: AUTO_REFRESH_MS, refetchOnWindowFocus: true,
  });
  const sources = useQuery({ ...options, queryKey: ["crm", "reports", companyId, "sources"], queryFn: () => fetchLeadSources(companyId) });
  const pipelines = useQuery({ ...options, staleTime: 0, queryKey: ["crm", "reports", companyId, "pipelines"], queryFn: () => fetchPipelines(companyId) });
  // Sem dado anterior: as etapas de um funil não valem para outro.
  const stages = useQuery({
    staleTime: options.staleTime, queryKey: ["crm", "reports", companyId, "stages", pipelineId],
    queryFn: () => fetchStages(companyId, pipelineId || undefined),
  });
  return {
    team: team.data ?? [],
    sources: sources.data ?? [],
    pipelines: pipelines.data ?? [],
    stages: stages.data ?? [],
    retry: () => {
      for (const q of [team, sources, pipelines, stages]) if (q.isError) void q.refetch();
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
    const { queryKey, queryFn } = teamQuery(query.companyId);
    const team = seesTeam
      ? await queryClient.fetchQuery({ queryKey, queryFn, staleTime: 0 }).catch((e: Error) => {
        // Sem conexão agora: vale a equipe que a tela já tinha.
        const loaded = queryClient.getQueryData<Awaited<ReturnType<typeof queryFn>>>(queryKey);
        if (loaded) return loaded;
        throw new ReportError(e.message);
      })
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
