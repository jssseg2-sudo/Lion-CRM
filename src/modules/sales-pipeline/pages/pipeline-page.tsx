import { ChevronDown, Columns3, KanbanSquare, Plus, Settings2, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { notify } from "@/components/feedback/toaster";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { useUiStore } from "@/core/shared/ui-store";
import { cn } from "@/lib/utils";
import { canConfigureFunnel, seesAllRecords } from "@/modules/members";
import { FunnelMenu } from "../components/funnel-menu";
import { KanbanBoard } from "../components/kanban-board";
import { MoveDialog, type MoveRequest } from "../components/move-dialog";
import { NewOpportunityDialog } from "../components/new-opportunity-dialog";
import type { CardContext } from "../components/opportunity-card";
import { OpportunitySheet } from "../components/opportunity-sheet";
import { PipelineFiltersBar } from "../components/pipeline-filters";
import { PipelineStatsBar } from "../components/pipeline-stats";
import { EMPTY_FILTERS, computeStats, filterOpportunities, focusOf, groupByStage, stageIndex, type PipelineFilters } from "../domain/pipeline";
import { useSelectedPipeline } from "../hooks/use-funnels";
import {
  pipelineKeys, useDirectory, useFindOpportunity, useLeadSources, useMoveOpportunity, useOpportunities, usePipelineRules, useStages,
} from "../hooks/use-pipeline";
import { OPPORTUNITY_LIMIT, PipelineError, setupCompanyDefaults } from "../services/pipeline-service";
import type { Opportunity } from "../types";

/** "Agora" atualizado a cada minuto (atrasos e paradas mudam com o tempo). */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function PipelinePage() {
  const { user } = useAuth();
  const { current } = useCompany();
  const funnels = useSelectedPipeline();
  const funnel = funnels.current;
  // Sem id = "Vendas": mesma memória usada pela ficha do cliente e pelo calendário.
  const funnelId = funnel && !funnel.is_sales ? funnel.id : undefined;
  const stages = useStages(funnelId, Boolean(funnel));
  const sources = useLeadSources();
  const directory = useDirectory();
  const opportunities = useOpportunities(funnelId, Boolean(funnel));
  const move = useMoveOpportunity(funnelId);
  const { rules, failed: rulesFailed } = usePipelineRules(funnelId);
  const now = useNow();
  const summaryOpen = useUiStore((s) => s.funnelSummaryOpen);
  const toggleSummary = useUiStore((s) => s.toggleFunnelSummary);

  const [filters, setFilters] = useState<PipelineFilters>(EMPTY_FILTERS);
  // ?oportunidade=<id> abre o painel direto (links da ficha do cliente).
  const [params, setParams] = useSearchParams();
  const [openId, setOpenIdState] = useState<string | null>(() => params.get("oportunidade"));
  const setOpenId = (id: string | null) => {
    setOpenIdState(id);
    if (!id && params.has("oportunidade")) {
      const next = new URLSearchParams(params);
      next.delete("oportunidade");
      setParams(next, { replace: true });
    }
  };
  const [moveRequest, setMoveRequest] = useState<MoveRequest>(null);
  const [creating, setCreating] = useState(false);

  const stageList = stages.data ?? [];
  const stagesById = useMemo(() => stageIndex(stageList), [stageList]);
  const members = directory.data ?? [];
  const membersById = useMemo(() => new Map(members.map((m) => [m.user_id, m])), [members]);
  const sourceList = sources.data ?? [];
  const sourcesById = useMemo(() => new Map(sourceList.map((s) => [s.id, s])), [sourceList]);

  const all = opportunities.data ?? [];
  const visible = useMemo(() => filterOpportunities(all, filters, stageList, user?.id ?? "", now, rules), [all, filters, stageList, user?.id, now, rules]);
  const groups = useMemo(() => groupByStage(visible, stageList), [visible, stageList]);
  const stats = useMemo(() => computeStats(visible, stageList, now, rules), [visible, stageList, now, rules]);
  const openOpp = openId ? all.find((o) => o.id === openId) ?? null : null;

  // Link para um card que não está neste quadro: procura nos outros funis e troca de funil.
  const searching = Boolean(openId && opportunities.data && !opportunities.isFetching && !openOpp);
  const finder = useFindOpportunity(searching ? openId : null);
  useEffect(() => {
    if (!searching || finder.isFetching || (!finder.data && !finder.error)) return;
    const found = finder.data?.find((o) => o.id === openId);
    if (found && found.pipeline_id !== funnel?.id) return funnels.show(found.pipeline_id);
    if (finder.error) notify.error("Não foi possível abrir a oportunidade", finder.error.message);
    else notify.error("Oportunidade não encontrada no funil", "Ela pode ter sido arquivada.");
    setOpenId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching, openId, finder.data, finder.error, finder.isFetching]);

  // Arrastar direto: só "Venda perdida" pede confirmação (motivo obrigatório).
  const handleDrop = (o: Opportunity, toStageId: string) => {
    if (stagesById.get(toStageId)?.stage_type === "lost") setMoveRequest({ opp: o, toStageId });
    else move.mutate({ opportunityId: o.id, toStageId, expectedStageId: o.stage_id });
  };

  const ctx: CardContext = {
    stages: stageList, stagesById, membersById, sourcesById, now, rules,
    onOpen: (o) => setOpenId(o.id),
    onMoveRequest: (o, toStageId) => setMoveRequest({ opp: o, toStageId }),
  };

  if (funnels.query.isPending) return <PipelineSkeleton />;
  if (!funnel) {
    if (funnels.query.error) {
      return (
        <ErrorState title="Não foi possível carregar o funil" description={funnels.query.error.message}>
          <Button variant="secondary" onClick={() => funnels.query.refetch()}>Tentar de novo</Button>
        </ErrorState>
      );
    }
    return <NoStages canConfigure={canConfigureFunnel(current.commercial_role)} companyId={current.company_id} />;
  }

  const picker = <FunnelMenu pipelines={funnels.pipelines} current={funnel} onChange={funnels.select} />;
  const loading = stages.isPending || opportunities.isPending || directory.isPending || sources.isPending;
  const queries = [stages, opportunities, directory, sources];
  // Tela de erro só sem dados; com dados, uma falha na atualização vira faixa e nada se perde.
  const missing = queries.find((q) => q.error && q.data === undefined);
  const staleError = queries.find((q) => q.error)?.error ?? funnels.query.error;
  const retry = () => { queries.forEach((q) => q.refetch()); void funnels.query.refetch(); };

  if (loading) return <div className="flex flex-1 flex-col gap-3"><div className="flex">{picker}</div><PipelineSkeleton /></div>;
  if (missing) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex">{picker}</div>
        <ErrorState title="Não foi possível carregar o funil" description={missing.error?.message}>
          <Button variant="secondary" onClick={retry}>Tentar de novo</Button>
        </ErrorState>
      </div>
    );
  }
  if (stageList.length === 0 && funnel.is_sales) return <NoStages canConfigure={canConfigureFunnel(current.commercial_role)} companyId={current.company_id} />;
  const firstOpenName = stageList.find((s) => s.stage_type === "open")?.name;

  return (
    <StaleData error={staleError} onRetry={retry}>
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <StaleNotice />
      <div className="flex flex-wrap items-center gap-2">
        {picker}
        {!summaryOpen && filters.focus !== "all" ? (
          // No celular o selo desce para uma linha própria, sem apertar o botão do funil.
          <div className="max-sm:order-last max-sm:basis-full">
            <button
              type="button"
              aria-label={`Tirar o foco: ${focusOf(filters.focus, rules).label}`}
              onClick={() => setFilters((f) => ({ ...f, focus: "all" }))}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-highlight px-3 text-xs font-semibold text-highlight-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {focusOf(filters.focus, rules).label} <X className="size-3.5" aria-hidden />
            </button>
          </div>
        ) : null}
        <Button variant="secondary" className="max-sm:h-11 max-sm:gap-1 max-sm:px-3 sm:ml-auto"
          aria-expanded={summaryOpen} aria-controls={summaryOpen ? "resumo-funil" : undefined} onClick={toggleSummary}>
          Resumo <ChevronDown className={cn("transition-transform", summaryOpen && "rotate-180")} aria-hidden />
        </Button>
        {funnel.is_active ? (
          <Button variant="accent" className="max-sm:h-11 max-sm:gap-1 max-sm:px-3" aria-label="Nova oportunidade" onClick={() => setCreating(true)}>
            <Plus /> <span className="sm:hidden">Nova</span><span className="max-sm:hidden">Nova oportunidade</span>
          </Button>
        ) : null}
      </div>
      {!funnel.is_active ? (
        <p role="status" className="rounded-xl border border-warning/40 bg-warning/8 px-4 py-2 text-sm text-warning">
          Este funil está desativado: dá para consultar, mas não criar nem mover cards.
        </p>
      ) : null}
      {rulesFailed ? (
        <p role="status" className="rounded-xl border border-warning/40 bg-warning/8 px-4 py-2 text-sm text-warning">
          Não foi possível ler as regras da empresa. Enquanto isso, o funil usa o padrão ({rules.stalledDays} dias para “parada”).
        </p>
      ) : null}

      {summaryOpen ? (
        <section id="resumo-funil" aria-labelledby="resumo-funil-titulo" className="animate-rise flex flex-col gap-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 id="resumo-funil-titulo" className="font-heading text-lg font-semibold">Oportunidades em andamento</h2>
              <p className="text-sm text-muted-foreground">
                {seesAllRecords(current.commercial_role) ? "Negócios de toda a equipe." : "Os seus negócios."} Arraste os cards entre as etapas; tudo fica no histórico.
              </p>
            </div>
            {canConfigureFunnel(current.commercial_role) ? (
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <Link to="/funil/configuracoes/funis" className={buttonVariants({ variant: "secondary", size: "sm" })}><Columns3 /> Funis e colunas</Link>
                <Link to="/funil/configuracoes" className={buttonVariants({ variant: "secondary", size: "sm" })}><SlidersHorizontal /> Regras do funil</Link>
              </div>
            ) : null}
          </div>
          <PipelineStatsBar stats={stats} focus={filters.focus} stalledDays={rules.stalledDays}
            onFocus={(focus) => setFilters((f) => ({ ...f, focus }))} />
        </section>
      ) : null}

      <PipelineFiltersBar value={filters} onChange={setFilters} members={members} sources={sourceList} resultCount={visible.length} rules={rules} />
      {all.length === 0 && funnel.is_active ? (
        <EmptyState icon={KanbanSquare} title="Nenhuma oportunidade ainda" className="py-5"
          description={`Cadastre a primeira oportunidade para começar a acompanhar o funil.${firstOpenName ? ` Ela entra em “${firstOpenName}”.` : ""}`}>
          <Button onClick={() => setCreating(true)}><Plus /> Cadastrar a primeira</Button>
        </EmptyState>
      ) : null}
      {all.length >= OPPORTUNITY_LIMIT ? (
        <p role="status" className="rounded-xl border border-warning/40 bg-warning/8 px-4 py-2 text-sm text-warning">
          Mostrando as {OPPORTUNITY_LIMIT} oportunidades movimentadas mais recentemente. Use os filtros para refinar; os indicadores consideram só estas.
        </p>
      ) : null}
      <KanbanBoard stages={stageList} groups={groups} ctx={ctx} onDrop={handleDrop} />

      <NewOpportunityDialog open={creating} onOpenChange={setCreating} stages={stageList} sources={sourceList} members={members} funnelName={funnel.name} />
      <MoveDialog
        request={moveRequest}
        stages={stageList}
        pending={move.isPending}
        sales={funnel.is_sales}
        onCancel={() => setMoveRequest(null)}
        onConfirm={({ opp, toStageId, lostReason, note }) =>
          move.mutate(
            { opportunityId: opp.id, toStageId, expectedStageId: opp.stage_id, lostReason, note },
            {
              onSuccess: () => setMoveRequest(null),
              // Conflito: o card já está em outra etapa; o diálogo ficaria com a etapa antiga.
              onError: (e) => { if (e instanceof PipelineError && e.isStageConflict) setMoveRequest(null); },
            },
          )}
      />
      <OpportunitySheet
        opp={openOpp}
        ctx={{ stages: stageList, stagesById, membersById, members, sources: sourceList, now, rules, pipelines: funnels.pipelines, onOpenCard: setOpenId }}
        onClose={() => setOpenId(null)}
        onMove={(o) => {
          const next = stageList.find((s) => s.position > (stagesById.get(o.stage_id)?.position ?? 0)) ?? stageList.find((s) => s.id !== o.stage_id);
          if (next) setMoveRequest({ opp: o, toStageId: next.id });
        }}
      />
    </div>
    </StaleData>
  );
}

function PipelineSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" aria-busy="true" aria-label="Carregando o funil">
      <Skeleton className="h-10 rounded-lg" />
      <div className="flex min-h-[18rem] flex-1 gap-3 overflow-hidden">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-full w-[18.5rem] shrink-0 rounded-2xl" />)}
      </div>
    </div>
  );
}

/** Empresa sem etapas: gerente ou administrador cria as 9 etapas padrão (configuração, não dado fictício). */
function NoStages({ canConfigure, companyId }: { canConfigure: boolean; companyId: string }) {
  const qc = useQueryClient();
  const [pending, setPending] = useState(false);
  const setup = async () => {
    setPending(true);
    try {
      await setupCompanyDefaults(companyId);
    } catch (e) {
      setPending(false);
      return notify.error("Não foi possível configurar", (e as Error).message);
    }
    setPending(false);
    notify.success("Funil configurado com as 9 etapas padrão");
    qc.invalidateQueries({ queryKey: pipelineKeys.all(companyId) });
  };
  return (
    <EmptyState icon={Settings2} title="Funil ainda não configurado"
      description={canConfigure
        ? "Crie as 9 etapas padrão (Lead recebido → Venda ganha/perdida) e as origens de lead. Você poderá ajustá-las no futuro."
        : "Peça a um gerente ou administrador para configurar as etapas do funil desta empresa."}>
      {canConfigure ? <Button onClick={setup} disabled={pending}>{pending ? "Configurando…" : "Configurar etapas padrão"}</Button> : null}
    </EmptyState>
  );
}
