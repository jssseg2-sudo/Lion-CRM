import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField, Input } from "@/components/ui/field";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { useCompany } from "@/core/auth/company-context";
import { cn } from "@/lib/utils";
import { canConfigureFunnel } from "@/modules/members";
import { CardRoleTypes, SectorRole, SequenceRules } from "../components/card-settings";
import { FunnelColumns } from "../components/funnel-columns";
import { ConfirmDialog, NameDialog } from "../components/funnel-dialogs";
import { PipelinePicker } from "../components/pipeline-picker";
import { moveItem } from "../domain/funnels";
import { STALLED_DAYS_MAX, STALLED_DAYS_MIN, rulesFromSettings, validateStalledDays } from "../domain/pipeline";
import { useArchivedStageIds, useFunnelMutation, useSelectedPipeline } from "../hooks/use-funnels";
import { useCompanySettings, useOpportunities } from "../hooks/use-pipeline";
import {
  createPipeline, deletePipeline, renamePipeline, reorderPipelines, setPipelineActive, setPipelineStalledDays,
} from "../services/pipelines-service";
import type { Pipeline } from "../types";

/** "Funis e colunas": o administrador monta os funis; o gerente só ajusta os dias para "parada". */
export function FunnelsAdminPage() {
  const { current } = useCompany();
  const role = current.commercial_role;
  const back = (
    <Link to="/funil" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "self-start")}><ArrowLeft /> Voltar ao funil</Link>
  );
  if (!canConfigureFunnel(role)) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <EmptyState icon={Lock} title="Só o administrador muda funis e colunas"
          description="Peça ao administrador para criar ou ajustar um funil." />
      </div>
    );
  }
  return <Funnels back={back} isAdmin={role === "admin"} companyId={current.company_id} />;
}

type Open = "new" | "rename" | "delete" | null;

function Funnels({ back, isAdmin, companyId }: { back: React.ReactNode; isAdmin: boolean; companyId: string }) {
  // `show`: escolher aqui não troca o funil lembrado no quadro.
  const { query, pipelines, current: funnel, show } = useSelectedPipeline();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const cards = useOpportunities(funnel && !funnel.is_sales ? funnel.id : undefined, Boolean(funnel));

  const archived = useArchivedStageIds(funnel && !funnel.is_sales ? funnel.id : undefined);

  const create = useFunnelMutation((name: string) => createPipeline(companyId, name), "Funil criado", "funnel");
  const rename = useFunnelMutation((i: { id: string; name: string }) => renamePipeline(i.id, i.name), "Funil renomeado", "funnel");
  const reorder = useFunnelMutation((ids: string[]) => reorderPipelines(companyId, ids), "Ordem salva", "funnel");
  const activate = useFunnelMutation((i: { id: string; active: boolean }) => setPipelineActive(i.id, i.active),
    (i) => (i.active ? "Funil reativado" : "Funil desativado. Os cards ficam guardados."), "funnel");
  const remove = useFunnelMutation((id: string) => deletePipeline(id), "Funil apagado", "funnel");

  const header = (
    <section className="animate-rise flex flex-col gap-3">
      {back}
      <div>
        <h2 className="font-heading text-xl font-semibold">Funis e colunas</h2>
        <p className="text-sm text-muted-foreground">
          {isAdmin ? "Cada funil tem o seu próprio quadro. As mudanças valem para toda a equipe." : "Só o administrador muda funis e colunas. Aqui você ajusta os dias para “parada” de cada funil."}
        </p>
      </div>
    </section>
  );

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando os funis">
        {header}
        <Skeleton className="h-10 rounded-full" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }
  if (!funnel) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        {query.error ? (
          <ErrorState title="Não foi possível carregar os funis" description={query.error.message}>
            <Button variant="secondary" onClick={() => query.refetch()}>Tentar de novo</Button>
          </ErrorState>
        ) : (
          <EmptyState icon={Lock} title="Funil ainda não configurado" description="Abra a tela do funil para criar as etapas padrão." />
        )}
      </div>
    );
  }

  const index = pipelines.findIndex((p) => p.id === funnel.id);
  const move = (to: number) => reorder.mutate(moveItem(pipelines, index, to).map((p) => p.id));
  const total = cards.data?.length ?? 0;
  const onlyArchived = total === 0 && Boolean(archived.data?.length);

  const funnelSettings = (
    <div className="flex min-w-0 flex-col gap-4">
          <PipelinePicker pipelines={pipelines} value={funnel.id} onChange={show} showInactive />

          {isAdmin ? (
            <Card className="flex flex-col gap-3 p-3 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h3 className="truncate font-heading font-semibold">Funil {funnel.name}</h3>
                  {funnel.is_sales ? <Badge>Fixo</Badge> : null}
                  {!funnel.is_active ? <Badge variant="warning">Desativado</Badge> : null}
                </div>
                <Button variant="accent" className="max-sm:h-11" onClick={() => setOpen("new")}><Plus /> Novo funil</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" className="max-sm:h-11" onClick={() => setOpen("rename")}><Pencil /> Renomear</Button>
                <Button variant="secondary" size="icon" className="max-sm:size-11" aria-label="Mover funil para a esquerda"
                  disabled={index <= 0 || reorder.isPending} onClick={() => move(index - 1)}><ArrowLeft /></Button>
                <Button variant="secondary" size="icon" className="max-sm:size-11" aria-label="Mover funil para a direita"
                  disabled={index >= pipelines.length - 1 || reorder.isPending} onClick={() => move(index + 1)}><ArrowRight /></Button>
                {!funnel.is_sales ? (
                  <>
                    <Button variant="secondary" className="max-sm:h-11" disabled={activate.isPending}
                      onClick={() => activate.mutate({ id: funnel.id, active: !funnel.is_active })}>
                      {funnel.is_active ? <><EyeOff /> Desativar funil</> : <><Eye /> Reativar funil</>}
                    </Button>
                    <Button variant="ghost" className="max-sm:h-11" onClick={() => setOpen("delete")}><Trash2 /> Apagar funil</Button>
                  </>
                ) : null}
              </div>
              {funnel.is_sales ? (
                <p className="text-xs text-muted-foreground">O funil Vendas não pode ser apagado nem desativado: os Relatórios dependem dele.</p>
              ) : null}
            </Card>
          ) : null}

          {isAdmin ? <FunnelColumns key={funnel.id} funnel={funnel} /> : null}

          {isAdmin ? <SectorRole key={`setor:${funnel.id}`} funnel={funnel} /> : null}

          <StalledDays key={`${funnel.id}:${funnel.stalled_days}`} funnel={funnel} />

          {open === "new" ? (
            <NameDialog title="Novo funil" label="Nome do funil" submitLabel="Criar funil" pending={create.isPending} onClose={close}
              description="Ele começa com as colunas A fazer, Em andamento, Concluído e Perdido/Cancelado."
              onSubmit={(name) => create.mutate(name, { onSuccess: (created) => { close(); show((created as Pipeline).id); } })} />
          ) : null}
          {open === "rename" ? (
            <NameDialog title="Renomear funil" label="Nome do funil" initial={funnel.name} submitLabel="Salvar nome" pending={rename.isPending}
              onClose={close} onSubmit={(name) => rename.mutate({ id: funnel.id, name }, { onSuccess: close })} />
          ) : null}
          {open === "delete" && total > 0 ? (
            <ConfirmDialog title={`O funil ${funnel.name} tem cards`} onClose={close}>
              Funil com cards não pode ser apagado. Use “Desativar funil”: ele sai do quadro e os cards ficam guardados.
            </ConfirmDialog>
          ) : null}
          {open === "delete" && onlyArchived ? (
            <ConfirmDialog title={`O funil ${funnel.name} tem card arquivado`} onClose={close}
              confirmLabel="Desativar funil" pending={activate.isPending} pendingLabel="Desativando…" danger={false}
              onConfirm={funnel.is_active ? () => activate.mutate({ id: funnel.id, active: false }, { onSettled: close }) : undefined}>
              O card arquivado continua guardado nele, por isso não dá para apagar. {funnel.is_active
                ? "Desative o funil: ele sai do quadro e o card fica guardado."
                : "Ele já está desativado e pode ficar assim."}
            </ConfirmDialog>
          ) : null}
          {open === "delete" && total === 0 && !onlyArchived ? (
            <ConfirmDialog title={`Apagar o funil ${funnel.name}?`} confirmLabel="Apagar funil" onClose={close}
              pending={remove.isPending || archived.isLoading} pendingLabel={archived.isLoading ? "Conferindo…" : undefined}
              onConfirm={() => remove.mutate(funnel.id, { onSettled: close })}>
              O funil e as colunas dele são apagados. Não dá para desfazer.
            </ConfirmDialog>
          ) : null}
    </div>
  );

  return (
    <StaleData error={query.error} onRetry={() => query.refetch()}>
      <div className="flex max-w-2xl flex-col gap-4">
        <StaleNotice />
        {header}
        {isAdmin ? (
          <Tabs defaultValue="funnels">
            <TabsList>
              <TabsTab value="funnels">Funis</TabsTab>
              <TabsTab value="sequence">Sequência</TabsTab>
              <TabsTab value="roles">Papéis do card</TabsTab>
            </TabsList>
            <TabsPanel value="funnels">{funnelSettings}</TabsPanel>
            <TabsPanel value="sequence"><SequenceRules pipelines={pipelines} /></TabsPanel>
            <TabsPanel value="roles"><CardRoleTypes companyId={companyId} /></TabsPanel>
          </Tabs>
        ) : funnelSettings}
      </div>
    </StaleData>
  );
}

/** Dias para "parada" só deste funil (gerente e administrador). Vazio = o padrão da empresa. */
function StalledDays({ funnel }: { funnel: Pipeline }) {
  const settings = useCompanySettings();
  const companyDays = rulesFromSettings(settings.data).stalledDays;
  const [text, setText] = useState(funnel.stalled_days === null ? "" : String(funnel.stalled_days));
  const days = text.trim() === "" ? null : Number(text);
  const error = days === null ? null : validateStalledDays(days);
  const save = useFunnelMutation((value: number | null) => setPipelineStalledDays(funnel.id, value), "Prazo do funil salvo", "funnel");
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!error) save.mutate(days);
  };
  return (
    <Card className="p-3 sm:p-5">
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <h3 className="font-heading font-semibold">Dias para parado</h3>
        <FormField label={`Prazo do funil ${funnel.name}, em dias`} htmlFor="funnel-days" error={error}
          hint={`De ${STALLED_DAYS_MIN} a ${STALLED_DAYS_MAX}. Deixe vazio para usar o padrão da empresa${settings.data === undefined ? "" : ` (${companyDays} dias)`}.`}>
          <Input id="funnel-days" type="number" inputMode="numeric" min={STALLED_DAYS_MIN} max={STALLED_DAYS_MAX} step={1}
            className="w-32 max-sm:h-11" value={text} aria-invalid={Boolean(error)} onChange={(e) => setText(e.currentTarget.value)} />
        </FormField>
        <Button type="submit" className="self-start max-sm:h-11"
          disabled={Boolean(error) || days === funnel.stalled_days || save.isPending}>
          {save.isPending ? "Salvando…" : "Salvar prazo"}
        </Button>
      </form>
    </Card>
  );
}
