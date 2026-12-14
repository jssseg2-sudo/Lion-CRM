import { ArrowLeft, Lock, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { StaleData, StaleNotice } from "@/components/feedback/stale-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField, Input } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { canConfigureFunnel } from "@/modules/members";
import { OFFLINE_MESSAGE } from "@/core/shared/network-error";
import { cn } from "@/lib/utils";
import { STAGE_TONE } from "../domain/labels";
import { DEFAULT_PIPELINE_RULES, STALLED_DAYS_MAX, STALLED_DAYS_MIN, rulesFromSettings, validateStalledDays } from "../domain/pipeline";
import { useCompanySettings, useResetSettings, useSaveSettings, useStages } from "../hooks/use-pipeline";

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

/** Regras do funil por empresa (gerente e administrador): dias para "parada" e etapas de "propostas pendentes". */
export function PipelineSettingsPage() {
  const { current } = useCompany();
  const canConfigure = canConfigureFunnel(current.commercial_role);
  const settings = useCompanySettings();
  const stages = useStages();
  const save = useSaveSettings();
  const reset = useResetSettings();

  // Só etapas abertas com chave podem contar como proposta pendente.
  const options = useMemo(() => (stages.data ?? []).filter((s) => s.stage_type === "open" && s.stage_key), [stages.data]);
  const saved = useMemo(() => {
    const rules = rulesFromSettings(settings.data);
    const keys = options.map((s) => s.stage_key!);
    return { days: rules.stalledDays, keys: rules.proposalStageKeys.filter((k) => keys.includes(k)) };
  }, [settings.data, options]);

  const [daysText, setDaysText] = useState(String(saved.days));
  const [keys, setKeys] = useState<string[]>(saved.keys);
  const [formError, setFormError] = useState<string | null>(null);
  // Hora do "voltar ao padrão" que ficou sem resposta; enquanto existir, o salvo é desconhecido.
  const [unconfirmedSince, setUnconfirmedSince] = useState<number | null>(null);
  const showDefaults = () => {
    setDaysText(String(DEFAULT_PIPELINE_RULES.stalledDays));
    setKeys(DEFAULT_PIPELINE_RULES.proposalStageKeys.filter((k) => options.some((s) => s.stage_key === k)));
  };
  const edited = () => { setFormError(null); setUnconfirmedSince(null); };

  // Recarrega o formulário quando o que está salvo muda (salvar, voltar ao padrão, outra pessoa editou).
  useEffect(() => {
    setDaysText(String(saved.days));
    setKeys(saved.keys);
    setFormError(null);
  }, [saved.days, saved.keys.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  // Voltou a ler do banco depois da falha: a tela passa a mostrar o que está salvo de verdade.
  useEffect(() => {
    if (unconfirmedSince === null || settings.dataUpdatedAt <= unconfirmedSince) return;
    setDaysText(String(saved.days));
    setKeys(saved.keys);
    edited();
  }, [unconfirmedSince, settings.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = daysText.trim() === "" ? Number.NaN : Number(daysText);
  const daysError = validateStalledDays(days);
  const dirty = days !== saved.days || !sameSet(keys, saved.keys);
  const isCustom = Boolean(settings.data);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (daysError) return setFormError(daysError);
    setFormError(null);
    save.mutate({ stalledDays: days, proposalStageKeys: keys }, { onError: (err) => setFormError(err.message) });
  };

  const missing = (settings.error && settings.data === undefined) || (stages.error && stages.data === undefined);
  const staleError = missing ? null : settings.error ?? stages.error;
  const retry = () => { settings.refetch(); stages.refetch(); };

  const resetRules = () => {
    const askedAt = Date.now();
    edited();
    reset.mutate(undefined, {
      // Também descarta o que foi digitado e não salvo, mesmo que o salvo já fosse igual ao padrão.
      onSuccess: () => { showDefaults(); edited(); },
      // Sem resposta, o pedido pode ou não ter chegado: mostra o que foi pedido, sem dizer que salvou.
      onError: (err) => {
        if (err.message !== OFFLINE_MESSAGE) return setFormError(err.message);
        showDefaults();
        setUnconfirmedSince(askedAt);
        setFormError(`${OFFLINE_MESSAGE} Os campos mostram o padrão que você pediu, mas não deu para confirmar se foi salvo.`);
      },
    });
  };

  const back = (
    <Link to="/funil" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "self-start")}><ArrowLeft /> Voltar ao funil</Link>
  );

  if (!canConfigure) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <EmptyState icon={Lock} title="Só gerentes e administradores mudam as regras do funil"
          description="Peça a um gerente ou administrador para ajustar os dias para “parada” e as etapas de propostas pendentes." />
      </div>
    );
  }

  return (
    <StaleData error={staleError} onRetry={retry}>
    <div className="flex flex-col gap-6">
      <StaleNotice />
      <section className="animate-rise flex flex-col gap-3">
        {back}
        <div>
          <h2 className="font-heading text-xl font-semibold">Regras do funil</h2>
          <p className="text-sm text-muted-foreground">Valem para toda a equipe de {current.company_name} e mudam na hora os selos, os indicadores e os filtros do funil.</p>
        </div>
      </section>

      <section className="animate-rise [animation-delay:80ms]">
        {settings.isPending || stages.isPending ? (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando regras">
            <Skeleton className="h-40 rounded-xl" />
            <Skeleton className="h-56 rounded-xl" />
          </div>
        ) : missing ? (
          <ErrorState title="Não foi possível carregar as regras" description={(settings.error ?? stages.error)?.message}>
            <Button variant="secondary" onClick={retry}>Tentar de novo</Button>
          </ErrorState>
        ) : (
          <form onSubmit={submit} noValidate className="flex max-w-2xl flex-col gap-4">
            <Card className="flex flex-col gap-3 p-5">
              <h3 className="font-heading font-semibold">Oportunidade parada</h3>
              <FormField label="Dias sem mudar de etapa" htmlFor="cfg-days" error={daysError}
                hint={`Uma oportunidade aberta vira “Parada” depois desse número de dias sem mudar de etapa (de ${STALLED_DAYS_MIN} a ${STALLED_DAYS_MAX}).`}>
                <Input id="cfg-days" type="number" inputMode="numeric" min={STALLED_DAYS_MIN} max={STALLED_DAYS_MAX} step={1}
                  className="w-32" value={daysText} aria-invalid={Boolean(daysError)}
                  onChange={(e) => { setDaysText(e.currentTarget.value); edited(); }} />
              </FormField>
            </Card>

            <Card className="flex flex-col gap-3 p-5">
              <div>
                <h3 className="font-heading font-semibold">Propostas pendentes</h3>
                <p className="text-sm text-muted-foreground">Marque as etapas abertas em que a proposta ainda espera uma ação. Elas formam o filtro “Propostas pendentes” do funil.</p>
              </div>
              {options.length === 0 ? (
                <p role="status" className="rounded-xl border border-dashed border-border bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
                  A empresa ainda não tem etapas abertas configuradas. Configure o funil primeiro.
                </p>
              ) : (
                <ul className="flex flex-col gap-2" aria-label="Etapas abertas">
                  {options.map((s) => {
                    const key = s.stage_key!;
                    const checked = keys.includes(key);
                    return (
                      <li key={s.id}>
                        <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border/70 px-4 py-2.5 transition-colors hover:bg-muted/50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                          checked && "border-primary/40 bg-primary/5 dark:border-accent/40 dark:bg-accent/5")}>
                          <input type="checkbox" className="size-5 shrink-0 accent-primary dark:accent-accent" checked={checked}
                            onChange={(e) => {
                              // Lê o valor antes do updater: o React o executa depois e o currentTarget já é nulo.
                              const on = e.currentTarget.checked;
                              setKeys((cur) => on ? (cur.includes(key) ? cur : [...cur, key]) : cur.filter((k) => k !== key));
                              edited();
                            }} />
                          <span className={cn("size-2 shrink-0 rounded-full", STAGE_TONE[s.stage_type].dot)} aria-hidden />
                          <span className="text-sm font-medium">{s.name}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
              {keys.length === 0 && options.length > 0 ? (
                <p className="text-xs text-muted-foreground">Nenhuma etapa marcada: o filtro “Propostas pendentes” ficará vazio.</p>
              ) : null}
            </Card>

            {formError && !daysError ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{formError}</p> : null}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Button type="button" variant="ghost" disabled={!isCustom || reset.isPending || save.isPending}
                onClick={resetRules}>
                <RotateCcw /> {reset.isPending ? "Voltando…" : "Voltar ao padrão"}
              </Button>
              <Button type="submit" disabled={!dirty || unconfirmedSince !== null || save.isPending || reset.isPending || Boolean(daysError)}>
                {save.isPending ? "Salvando…" : "Salvar regras"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Padrão do Lion CRM: {DEFAULT_PIPELINE_RULES.stalledDays} dias e etapas “Proposta em elaboração” e “Proposta enviada”.
              {unconfirmedSince !== null ? " Ainda sem confirmação de qual regra a empresa está usando."
                : isCustom ? " Esta empresa usa regras próprias." : " Esta empresa usa o padrão."}
            </p>
          </form>
        )}
      </section>
    </div>
    </StaleData>
  );
}
