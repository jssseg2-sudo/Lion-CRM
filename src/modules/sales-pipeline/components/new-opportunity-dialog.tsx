import { Check, UserRound, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { DATE_MAX, DATE_MIN, dateFieldError } from "@/lib/datetime";
import { seesAllRecords } from "@/modules/members";
import { useListItems } from "@/modules/settings/hooks/use-settings";
import { formatPhone, validateNewOpportunity } from "../domain/pipeline";
import { memberName } from "../domain/labels";
import { useClientSearch, useCreateOpportunity } from "../hooks/use-pipeline";
import type { ClientMatch, DirectoryMember, LeadSource, PipelineStage } from "../types";

type Form = {
  clientName: string; clientType: "pf" | "pj"; phone: string; whatsapp: string; email: string; city: string; state: string;
  title: string; projectTypeId: string; projectTypeText: string; value: string; sourceId: string; ownerId: string; stageId: string; expectedClose: string;
};

const emptyForm = (ownerId: string, stageId: string): Form => ({
  clientName: "", clientType: "pf", phone: "", whatsapp: "", email: "", city: "", state: "CE",
  title: "", projectTypeId: "", projectTypeText: "", value: "", sourceId: "", ownerId, stageId, expectedClose: "",
});

/**
 * Nova oportunidade. O cliente pode ser um já cadastrado (busca por nome ou
 * telefone, para não duplicar) ou um cadastro rápido com os dados mínimos;
 * o cadastro completo fica no módulo Clientes. `initialClient` abre o
 * diálogo com o cliente já escolhido (atalho da ficha do cliente).
 */
export function NewOpportunityDialog({ open, onOpenChange, stages, sources, members, funnelName = "Vendas", initialClient = null, onCreated }: {
  open: boolean; onOpenChange: (v: boolean) => void;
  stages: PipelineStage[]; sources: LeadSource[]; members: DirectoryMember[];
  funnelName?: string;
  initialClient?: ClientMatch | null;
  onCreated?: (opportunityId: string) => void;
}) {
  const { user } = useAuth();
  // Vendedor cria sempre para si; escolher responsável é de supervisor para cima.
  const seesAll = seesAllRecords(useCompany().current.commercial_role);
  const myId = members.some((m) => m.user_id === user?.id && m.is_active) ? user!.id : "";
  const firstOpen = stages.find((s) => s.stage_type === "open")?.id ?? "";
  const [form, setForm] = useState<Form>(() => emptyForm(myId, firstOpen));
  const [picked, setPicked] = useState<ClientMatch | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const create = useCreateOpportunity();
  const search = useClientSearch(picked ? "" : form.phone.replace(/\D/g, "").length >= 8 ? form.phone : form.clientName);
  const projectTypes = useListItems("project_types");
  const types = (projectTypes.data ?? []).filter((t) => t.is_active);
  const chosenType = types.find((t) => t.id === form.projectTypeId);

  useEffect(() => {
    if (open) { setForm(emptyForm(myId, firstOpen)); setPicked(initialClient); setErrors({}); }
  }, [open, myId, firstOpen, initialClient]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const matches = (search.data ?? []).filter((c) => c.id !== picked?.id);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { errors: errs, values } = validateNewOpportunity({
      title: form.title, clientName: picked ? picked.name : form.clientName, phone: form.phone, state: form.state, value: form.value, existingClient: Boolean(picked),
    });
    const whatsappDigits = form.whatsapp.replace(/\D/g, "");
    if (!picked && whatsappDigits && (whatsappDigits.length < 10 || whatsappDigits.length > 13)) errs.phone = errs.phone ?? "WhatsApp com DDD: 10 ou 11 dígitos.";
    const projectError = chosenType?.is_other && form.projectTypeText.trim().length < 2 ? "Descreva o tipo de projeto." : undefined;
    const invalidClose = form.expectedClose ? dateFieldError(form.expectedClose) : null;
    if (Object.keys(errs).length || invalidClose || projectError) {
      return setErrors({ ...errs, projectTypeText: projectError, expectedClose: invalidClose ?? undefined });
    }

    // Item da lista normal: o banco grava o nome no texto espelho. "Outro": vai o texto digitado.
    const projectType = chosenType
      ? (chosenType.is_other ? form.projectTypeText.trim() || null : chosenType.name)
      : (types.length === 0 ? form.projectTypeText.trim() || null : null);

    await create.mutateAsync({
      clientId: picked?.id ?? null,
      client: picked ? null : {
        client_type: form.clientType, name: values.clientName, phone: values.phone || null, whatsapp: whatsappDigits || null,
        email: form.email.trim() || null, city: form.city.trim() || null, state: values.state || null, lead_source_id: form.sourceId || null,
      },
      opportunity: {
        title: values.title, project_type: projectType, project_type_id: chosenType?.id ?? null, estimated_value: values.value,
        lead_source_id: form.sourceId || null, owner_id: (seesAll ? form.ownerId : user?.id) || null, stage_id: form.stageId || null,
        pipeline_id: stages.find((s) => s.id === form.stageId)?.pipeline_id,
        expected_close_date: form.expectedClose || null,
      },
    }).then((created) => { onOpenChange(false); onCreated?.(created.id); }).catch(() => undefined);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto">
        <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
          <div className="flex flex-col gap-1">
            <DialogTitle>Nova oportunidade</DialogTitle>
            <DialogDescription>Entra no funil {funnelName} e fica registrada no histórico com data, hora e seu usuário.</DialogDescription>
          </div>

          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Cliente</legend>
            {picked ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-highlight/50 p-3 dark:border-accent/30">
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <UserRound className="size-4 shrink-0" aria-hidden />
                  <span className="truncate"><strong>{picked.name}</strong>{picked.phone ? ` · ${formatPhone(picked.phone)}` : ""}{picked.city ? ` · ${picked.city}` : ""}</span>
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(null)}><X /> Trocar</Button>
              </div>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                  <FormField label="Nome completo / Razão social" htmlFor="no-client" error={errors.clientName}>
                    <Input id="no-client" autoFocus autoComplete="off" value={form.clientName} aria-invalid={Boolean(errors.clientName)}
                      onChange={(e) => set("clientName", e.currentTarget.value)} />
                  </FormField>
                  <FormField label="Tipo" htmlFor="no-type">
                    <Select id="no-type" value={form.clientType} onChange={(e) => set("clientType", e.currentTarget.value as "pf" | "pj")}>
                      <option value="pf">Pessoa física</option>
                      <option value="pj">Pessoa jurídica</option>
                    </Select>
                  </FormField>
                </div>
                {matches.length > 0 ? (
                  <div role="region" aria-label="Clientes já cadastrados" className="rounded-xl border border-warning/40 bg-warning/8 p-3">
                    <p className="mb-2 text-xs font-medium text-warning">Já existe cadastro parecido. Use o existente para não duplicar:</p>
                    <ul className="flex flex-col gap-1">
                      {matches.map((c) => (
                        <li key={c.id}>
                          <button type="button" onClick={() => setPicked(c)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring">
                            <span className="truncate">{c.name}{c.phone ? ` · ${formatPhone(c.phone)}` : ""}{c.city ? ` · ${c.city}` : ""}</span>
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary dark:text-accent"><Check className="size-3.5" aria-hidden /> Usar</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Telefone" htmlFor="no-phone" error={errors.phone} hint="Com DDD">
                    <Input id="no-phone" inputMode="tel" autoComplete="off" value={form.phone} aria-invalid={Boolean(errors.phone)} onChange={(e) => set("phone", e.currentTarget.value)} />
                  </FormField>
                  <FormField label="WhatsApp" htmlFor="no-whats" hint="Se for diferente do telefone">
                    <Input id="no-whats" inputMode="tel" autoComplete="off" value={form.whatsapp} onChange={(e) => set("whatsapp", e.currentTarget.value)} />
                  </FormField>
                  <FormField label="Cidade" htmlFor="no-city">
                    <Input id="no-city" value={form.city} onChange={(e) => set("city", e.currentTarget.value)} />
                  </FormField>
                  <div className="grid grid-cols-[5rem_1fr] gap-3">
                    <FormField label="UF" htmlFor="no-state" error={errors.state}>
                      <Input id="no-state" maxLength={2} value={form.state} aria-invalid={Boolean(errors.state)} onChange={(e) => set("state", e.currentTarget.value.toUpperCase())} />
                    </FormField>
                    <FormField label="E-mail" htmlFor="no-email">
                      <Input id="no-email" type="email" value={form.email} onChange={(e) => set("email", e.currentTarget.value)} />
                    </FormField>
                  </div>
                </div>
              </>
            )}
          </fieldset>

          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Oportunidade</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Tipo de projeto" htmlFor="no-project" error={errors.projectTypeText}>
                {types.length > 0 ? (
                  <Select id="no-project" value={form.projectTypeId} aria-invalid={Boolean(errors.projectTypeText)}
                    onChange={(e) => set("projectTypeId", e.currentTarget.value)}>
                    <option value="">Não informado</option>
                    {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                ) : (
                  <Input id="no-project" placeholder="Ex.: usina solar, subestação, projeto elétrico"
                    value={form.projectTypeText} onChange={(e) => set("projectTypeText", e.currentTarget.value)} />
                )}
              </FormField>
              {chosenType?.is_other ? (
                <FormField label="Descreva o tipo" htmlFor="no-project-text" error={errors.projectTypeText}>
                  <Input id="no-project-text" className="max-sm:h-11" value={form.projectTypeText}
                    aria-invalid={Boolean(errors.projectTypeText)}
                    onChange={(e) => set("projectTypeText", e.currentTarget.value)} />
                </FormField>
              ) : null}
              <FormField label="Título" htmlFor="no-title" error={errors.title} hint={picked ? undefined : "Opcional: sem título, usa o nome do cliente"}>
                <Input id="no-title" value={form.title} aria-invalid={Boolean(errors.title)} onChange={(e) => set("title", e.currentTarget.value)} />
              </FormField>
              <FormField label="Valor estimado (R$)" htmlFor="no-value" error={errors.value}>
                <Input id="no-value" inputMode="decimal" placeholder="0,00" value={form.value} aria-invalid={Boolean(errors.value)} onChange={(e) => set("value", e.currentTarget.value)} />
              </FormField>
              <FormField label="Origem do lead" htmlFor="no-source">
                <Select id="no-source" value={form.sourceId} onChange={(e) => set("sourceId", e.currentTarget.value)}>
                  <option value="">Não informada</option>
                  {sources.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </FormField>
              {seesAll ? (
                <FormField label="Responsável comercial" htmlFor="no-owner">
                  <Select id="no-owner" value={form.ownerId} onChange={(e) => set("ownerId", e.currentTarget.value)}>
                    <option value="">Sem responsável</option>
                    {members.filter((m) => m.is_active).map((m) => <option key={m.user_id} value={m.user_id}>{memberName(m)}</option>)}
                  </Select>
                </FormField>
              ) : null}
              <FormField label="Etapa inicial" htmlFor="no-stage">
                <Select id="no-stage" value={form.stageId} onChange={(e) => set("stageId", e.currentTarget.value)}>
                  {stages.filter((s) => s.stage_type === "open").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Previsão de fechamento" htmlFor="no-close" error={errors.expectedClose}>
                <Input id="no-close" type="date" min={DATE_MIN} max={DATE_MAX} value={form.expectedClose} onChange={(e) => set("expectedClose", e.currentTarget.value)} />
              </FormField>
            </div>
          </fieldset>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={create.isPending}>{create.isPending ? "Salvando…" : "Criar oportunidade"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
