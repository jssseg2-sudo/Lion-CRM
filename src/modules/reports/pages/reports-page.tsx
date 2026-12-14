import { AlarmClock, CheckCircle2, CircleDollarSign, FileText, Hourglass, Percent, Sparkles, ThumbsDown, Trophy, Wallet } from "lucide-react";
import { useState } from "react";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { ErrorState, Skeleton } from "@/components/feedback/states";
import { SectionHeader } from "@/components/layout/section-header";
import { Button } from "@/components/ui/button";
import { useCompany } from "@/core/auth/company-context";
import { formatDay } from "@/lib/datetime";
import { fortalezaDay } from "@/modules/calendar/domain/calendar";
import { seesAllRecords } from "@/modules/members";
import { formatBRL } from "@/modules/sales-pipeline/domain/pipeline";
import { ExportButton } from "../components/export-button";
import { LossReasons } from "../components/loss-reasons";
import { ReportFilters, type PeriodChoice } from "../components/report-filters";
import { SellerPerformance } from "../components/seller-performance";
import { StatCard } from "../components/stat-card";
import { inactiveIds } from "../domain/export";
import { customPeriodError, formatRate, reportPeriod } from "../domain/report";
import { NO_FILTERS, useExport, useFilterOptions, useReport } from "../hooks/use-reports";

export function ReportsPage() {
  const { company_id: companyId, commercial_role: role } = useCompany().current;
  const seesTeam = seesAllRecords(role);
  const today = fortalezaDay(new Date().toISOString());

  const [period, setPeriod] = useState<PeriodChoice>("month");
  const [custom, setCustom] = useState({ from: "", to: "" });
  // Últimas datas escolhidas que fazem sentido: é com elas que a tela busca.
  const [applied, setApplied] = useState({ from: "", to: "" });
  const [filters, setFilters] = useState(NO_FILTERS);

  const range = period === "custom" ? applied : reportPeriod(period, today);
  const customError = period === "custom" ? customPeriodError(custom.from, custom.to) : null;

  const choosePeriod = (next: PeriodChoice) => {
    // "Escolher datas" começa com o período que já está na tela.
    if (next === "custom" && period !== "custom") {
      setCustom(range);
      setApplied(range);
    }
    setPeriod(next);
  };
  const chooseDates = (next: { from: string; to: string }) => {
    setCustom(next);
    if (!customPeriodError(next.from, next.to)) setApplied(next);
  };

  const query = { companyId, ...range, ...filters };
  const report = useReport(query);
  const options = useFilterOptions(seesTeam, filters.pipelineId);
  const exporter = useExport(query, today, seesTeam);

  const data = report.data;
  const retry = () => {
    void report.refetch();
    options.retry();
  };
  const team = options.team.map((m) => ({ id: m.user_id, name: `${m.full_name?.trim() || m.email || "Membro"}${m.is_active ? "" : " (inativo)"}` }));

  // "Vendas" é o padrão e vale como vazio.
  const pipelines = options.pipelines.map((f) => ({ id: f.is_sales ? "" : f.id, name: `${f.name}${f.is_active ? "" : " (desativado)"}` }));

  const exportButton = (kind: Parameters<typeof exporter.run>[0], label: string, hint: string) => (
    <ExportButton label={label} hint={hint} busy={exporter.busy === kind}
      disabled={exporter.busy !== null || customError !== null}
      onClick={() => data && void exporter.run(kind, data)} />
  );

  return (
    <StaleData error={data ? report.error : null} onRetry={retry}>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <StaleNotice />
          <ReportFilters period={period} onPeriod={choosePeriod} custom={custom} onCustom={chooseDates} customError={customError}
            filters={filters} onFilters={setFilters} pipelines={pipelines} team={seesTeam ? team : null} sources={options.sources}
            stages={options.stages} />
        </div>

        {data ? (
          <>
            <section aria-label="Números de agora" className="animate-rise">
              <SectionHeader title="Agora" description={seesTeam ? "Situação neste momento, qualquer que seja o período." : "Seus negócios e atividades neste momento."} />
              <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard icon={CircleDollarSign} label="Em aberto" value={String(data.now.open_count)} detail={formatBRL(data.now.open_value)} />
                <StatCard icon={FileText} label="Em proposta" value={String(data.now.proposal_count)} />
                <StatCard icon={Hourglass} label="Parados" value={String(data.now.stalled_count)} tone="warning" detail={`${data.now.stalled_days} dias ou mais na etapa`} />
                <StatCard icon={AlarmClock} label="Atividades atrasadas" value={String(data.now.overdue_count)} tone="danger" />
              </ul>
            </section>

            <section aria-label="Números do período" className="animate-rise [animation-delay:80ms]">
              <SectionHeader title="No período" description={`De ${formatDay(data.period.from)} a ${formatDay(data.period.to)}`} />
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <StatCard icon={Sparkles} label="Negócios novos" value={String(data.in_period.new_count)} />
                <StatCard icon={Trophy} label="Ganhos" value={String(data.in_period.won_count)} tone="success" />
                <StatCard icon={Wallet} label="Valor vendido" value={formatBRL(data.in_period.won_value)} tone="success" money />
                <StatCard icon={ThumbsDown} label="Perdidos" value={String(data.in_period.lost_count)} tone="danger" />
                <StatCard icon={Percent} label="Conversão" value={formatRate(data.in_period.conversion_rate)}
                  detail={data.in_period.conversion_rate === null ? "nenhum ganho ou perdido" : "ganhos ÷ (ganhos + perdidos)"} />
                <StatCard icon={CheckCircle2} label="Atividades concluídas" value={String(data.in_period.done_count)} />
              </ul>
            </section>

            <section aria-label="Motivos de perda" className="animate-rise [animation-delay:160ms]">
              <SectionHeader title="Motivos de perda" description="Os 5 mais frequentes no período." />
              <LossReasons reasons={data.loss_reasons} />
            </section>

            {seesTeam ? (
              <section aria-label="Vendedores" className="animate-rise [animation-delay:240ms]">
                <SectionHeader title="Desempenho por vendedor" description="Novos, ganhos e conversão no período; atrasadas até hoje." />
                <SellerPerformance sellers={data.sellers} inactive={inactiveIds(options.team)} />
              </section>
            ) : null}

            <section aria-label="Exportar planilha" className="animate-rise [animation-delay:320ms]">
              <SectionHeader title="Exportar planilha" description="Arquivos CSV que abrem no Excel, com o período e os filtros desta tela." />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {exportButton("deals", "Negócios do período", "Entraram, foram ganhos ou perdidos.")}
                {exportButton("clients", "Clientes", "Todos os ativos que você vê. Só o filtro de origem vale.")}
                {exportButton("activities", "Atividades", "Marcadas ou concluídas no período.")}
                {seesTeam
                  ? exportButton("sellers", "Desempenho por vendedor", "A tabela por vendedor acima.")
                  : exportButton("sellers", "Meu desempenho", "Seus números no período.")}
              </div>
            </section>
          </>
        ) : report.isError ? (
          <ErrorState title="Não foi possível carregar o relatório" description={report.error.message}>
            <Button variant="secondary" onClick={retry}>Tentar de novo</Button>
          </ErrorState>
        ) : (
          <div role="status" aria-label="Carregando o relatório" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
          </div>
        )}
      </div>
    </StaleData>
  );
}
