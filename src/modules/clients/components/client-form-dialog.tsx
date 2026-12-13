import { AlertTriangle, ArchiveRestore, ExternalLink } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/field";
import { formatDocument, formatPhone, maskCep, maskDocument, maskPhone, UFS } from "@/lib/brazil";
import { cn } from "@/lib/utils";
import {
  CLIENT_TYPE_LABEL, EMPTY_CLIENT_FORM, duplicateSummary, fromClient, isBlockingDuplicate, toPayload, validateClient,
  type ClientField, type ClientFormValues,
} from "../domain/client";
import { useDuplicateCheck, useLeadSources, useSaveClient } from "../hooks/use-clients";
import { ClientError } from "../services/clients-service";
import type { Client, ClientDuplicate } from "../types";

/**
 * Cadastro e edição de cliente. Valida no app (CPF/CNPJ, telefone, e-mail,
 * CEP, UF) e avisa sobre duplicidades enquanto o usuário digita; CPF/CNPJ
 * igual ao de um cliente ativo bloqueia o salvamento.
 */
export function ClientFormDialog({ open, onOpenChange, client, onSaved }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  client?: Client | null;
  onSaved?: (client: Client) => void;
}) {
  const editing = Boolean(client);
  const [form, setForm] = useState<ClientFormValues>(EMPTY_CLIENT_FORM);
  const [errors, setErrors] = useState<Partial<Record<ClientField, string>>>({});
  const sources = useLeadSources();
  const save = useSaveClient(client?.id ?? null);

  useEffect(() => {
    if (open) {
      const v = client ? fromClient(client) : EMPTY_CLIENT_FORM;
      setForm({
        ...v,
        document: maskDocument(v.document, v.client_type),
        phone: maskPhone(v.phone),
        whatsapp: maskPhone(v.whatsapp),
        postal_code: maskCep(v.postal_code),
      });
      setErrors({});
    }
  }, [open, client]);

  const payload = useMemo(() => toPayload(form), [form]);
  const dups = useDuplicateCheck(payload, client?.id ?? null, open);
  const duplicates = dups.data ?? [];
  // Documento igual a cliente ativo só bloqueia se este cadastro estiver ativo
  // (ou for novo) ou se o documento foi alterado: o índice único é parcial.
  const documentChanged = (client?.document ?? null) !== payload.document;
  const canBlock = !client || client.archived_at === null || documentChanged;
  const blocking = canBlock ? duplicates.find(isBlockingDuplicate) : undefined;

  const set = <K extends ClientField>(k: K, v: ClientFormValues[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateClient(form);
    if (blocking) result.errors.document = "Já existe um cliente ativo com este CPF/CNPJ.";
    if (Object.keys(result.errors).length) {
      setErrors(result.errors);
      const first = Object.keys(result.errors)[0];
      document.getElementById(`cf-${first}`)?.focus();
      return;
    }
    await save.mutateAsync(result.payload).then((saved) => {
      onOpenChange(false);
      onSaved?.(saved);
    }).catch((err) => {
      // Documento de um cliente que este usuário não enxerga: o banco avisa sem mostrar o cadastro.
      if (err instanceof ClientError && err.isDuplicateDocument) {
        setErrors({ document: err.message });
        document.getElementById("cf-document")?.focus();
      }
    });
  };

  const field = (k: ClientField) => ({ id: `cf-${k}`, "aria-invalid": Boolean(errors[k]) || undefined });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto">
        <form onSubmit={submit} className="flex flex-col gap-5" noValidate aria-label={editing ? "Editar cliente" : "Novo cliente"}>
          <div className="flex flex-col gap-1">
            <DialogTitle>{editing ? "Editar cliente" : "Novo cliente"}</DialogTitle>
            <DialogDescription>Toda alteração fica no histórico do cliente, com data, hora e seu usuário.</DialogDescription>
          </div>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Identificação</legend>
            <div role="radiogroup" aria-label="Tipo de cliente" className="flex gap-1 self-start rounded-xl bg-muted p-1">
              {(["pf", "pj"] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={form.client_type === t}
                  onClick={() => {
                    set("client_type", t);
                    // Não corta o que foi digitado: se não couber no novo tipo, deixa para a validação apontar.
                    const raw = form.document.toUpperCase().replace(/[^0-9A-Z]/g, "");
                    const fits = t === "pf" ? /^\d{0,11}$/.test(raw) : raw.length <= 14;
                    set("document", fits ? maskDocument(raw, t) : raw);
                  }}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                    form.client_type === t && "bg-surface text-foreground shadow-card",
                  )}>
                  {CLIENT_TYPE_LABEL[t]}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
              <FormField label={form.client_type === "pj" ? "Razão social" : "Nome completo"} htmlFor="cf-name" error={errors.name}>
                <Input {...field("name")} autoFocus autoComplete="off" maxLength={200} value={form.name}
                  onChange={(e) => set("name", e.currentTarget.value)} />
              </FormField>
              <FormField label={form.client_type === "pj" ? "CNPJ" : "CPF"} htmlFor="cf-document" error={errors.document} hint="Opcional">
                <Input {...field("document")} inputMode={form.client_type === "pf" ? "numeric" : "text"} autoComplete="off" value={form.document}
                  placeholder={form.client_type === "pj" ? "00.000.000/0000-00" : "000.000.000-00"}
                  onChange={(e) => set("document", maskDocument(e.currentTarget.value, form.client_type))} />
              </FormField>
            </div>
          </fieldset>

          {duplicates.length > 0 ? <DuplicateWarning duplicates={duplicates} blocking={Boolean(blocking)} onNavigate={() => onOpenChange(false)} /> : null}

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Contato</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Telefone principal" htmlFor="cf-phone" error={errors.phone} hint="Com DDD">
                <Input {...field("phone")} inputMode="tel" autoComplete="off" value={form.phone}
                  onChange={(e) => set("phone", maskPhone(e.currentTarget.value))} />
              </FormField>
              <FormField label="WhatsApp" htmlFor="cf-whatsapp" error={errors.whatsapp} hint="Se for diferente do telefone">
                <Input {...field("whatsapp")} inputMode="tel" autoComplete="off" value={form.whatsapp}
                  onChange={(e) => set("whatsapp", maskPhone(e.currentTarget.value))} />
              </FormField>
              <FormField label="E-mail" htmlFor="cf-email" error={errors.email}>
                <Input {...field("email")} type="email" autoComplete="off" value={form.email}
                  onChange={(e) => set("email", e.currentTarget.value)} />
              </FormField>
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Endereço</legend>
            <div className="grid gap-3 sm:grid-cols-[9rem_1fr_7rem]">
              <FormField label="CEP" htmlFor="cf-postal_code" error={errors.postal_code}>
                <Input {...field("postal_code")} inputMode="numeric" autoComplete="off" placeholder="00000-000" value={form.postal_code}
                  onChange={(e) => set("postal_code", maskCep(e.currentTarget.value))} />
              </FormField>
              <FormField label="Endereço" htmlFor="cf-street" error={errors.street}>
                <Input {...field("street")} maxLength={200} value={form.street} onChange={(e) => set("street", e.currentTarget.value)} />
              </FormField>
              <FormField label="Número" htmlFor="cf-street_number" error={errors.street_number}>
                <Input {...field("street_number")} maxLength={20} value={form.street_number} onChange={(e) => set("street_number", e.currentTarget.value)} />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_7rem]">
              <FormField label="Bairro" htmlFor="cf-district" error={errors.district}>
                <Input {...field("district")} maxLength={120} value={form.district} onChange={(e) => set("district", e.currentTarget.value)} />
              </FormField>
              <FormField label="Cidade" htmlFor="cf-city" error={errors.city}>
                <Input {...field("city")} maxLength={120} value={form.city} onChange={(e) => set("city", e.currentTarget.value)} />
              </FormField>
              <FormField label="Estado" htmlFor="cf-state" error={errors.state}>
                <Select {...field("state")} value={form.state} onChange={(e) => set("state", e.currentTarget.value)}>
                  <option value="">UF</option>
                  {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                </Select>
              </FormField>
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Comercial</legend>
            <div className="grid gap-3 sm:grid-cols-[16rem_1fr]">
              <FormField label="Origem do lead" htmlFor="cf-lead_source_id">
                <Select {...field("lead_source_id")} value={form.lead_source_id} onChange={(e) => set("lead_source_id", e.currentTarget.value)}>
                  <option value="">Não informada</option>
                  {(sources.data ?? []).filter((s) => s.is_active || s.id === form.lead_source_id)
                    .map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </FormField>
              <FormField label="Observações" htmlFor="cf-notes" error={errors.notes}>
                <Textarea {...field("notes")} rows={3} maxLength={5000} value={form.notes} onChange={(e) => set("notes", e.currentTarget.value)} />
              </FormField>
            </div>
          </fieldset>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Salvando…" : editing ? "Salvar alterações" : "Cadastrar cliente"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Lista de cadastros parecidos com link para a ficha de cada um. */
export function DuplicateWarning({ duplicates, blocking, onNavigate }: {
  duplicates: ClientDuplicate[]; blocking: boolean; onNavigate?: () => void;
}) {
  return (
    <div role="region" aria-label="Possíveis duplicidades" aria-live="polite"
      className={cn("rounded-xl border p-3", blocking ? "border-danger/40 bg-danger/8" : "border-warning/40 bg-warning/8")}>
      <p className={cn("mb-2 flex items-center gap-2 text-xs font-medium", blocking ? "text-danger" : "text-warning")}>
        <AlertTriangle className="size-4 shrink-0" aria-hidden />
        {blocking
          ? "Este CPF/CNPJ já pertence a um cliente ativo. Abra o cadastro existente em vez de duplicar."
          : "Encontramos cadastros parecidos. Confira antes de salvar para não duplicar."}
      </p>
      <ul className="flex flex-col gap-1">
        {duplicates.map((d) => (
          <li key={d.id}>
            <Link to={`/clientes/${d.id}`} onClick={onNavigate}
              className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0 truncate">
                <strong>{d.name}</strong>
                {d.document ? ` · ${formatDocument(d.document)}` : ""}
                {d.phone ? ` · ${formatPhone(d.phone)}` : ""}
                {d.city ? ` · ${d.city}` : ""}
                <span className="text-muted-foreground"> ({duplicateSummary(d.reasons)})</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary dark:text-accent">
                {d.archived_at ? <><ArchiveRestore className="size-3.5" aria-hidden /> Arquivado</> : <><ExternalLink className="size-3.5" aria-hidden /> Abrir</>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
