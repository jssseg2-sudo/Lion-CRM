import { useEffect, useRef, useState } from "react";
import { ImageUp, Lock, Trash2 } from "lucide-react";
import { notify } from "@/components/feedback/toaster";
import { EmptyState, ErrorState, Skeleton } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField, Input } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { cn } from "@/lib/utils";
import {
  companyForm, EMPTY_COMPANY_FORM, formatCep, formatCnpj, formatPhone, PROFILE_ERROR_FIELD, sameCompanyForm, TIMEZONE_LABEL,
  type CompanyForm,
} from "../domain/company";
import { useCompanyProfile, useRemoveLogo, useSaveCompanyProfile, useUploadLogo } from "../hooks/use-settings";
import { LOGO_MAX_BYTES, logoUrl } from "../services/settings-service";

/** Empresa (só administrador): dados da Lion Engenharia, redes e logo. O fuso só aparece. */
export function CompanyPage() {
  const { current } = useCompany();
  const profile = useCompanyProfile();
  const save = useSaveCompanyProfile();
  const upload = useUploadLogo();
  const removeLogo = useRemoveLogo();
  const fileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<CompanyForm>(EMPTY_COMPANY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof CompanyForm, string>>>({});
  const [general, setGeneral] = useState<string | null>(null);

  const saved = companyForm(profile.data);
  useEffect(() => { setForm(saved); setErrors({}); setGeneral(null); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile.dataUpdatedAt]);

  if (current.commercial_role !== "admin") {
    return (
      <EmptyState icon={Lock} title="Só o administrador muda os dados da empresa"
        description="Peça ao administrador para atualizar os dados da Lion Engenharia e a logo." />
    );
  }
  if (profile.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando os dados da empresa">
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }
  if (profile.error && profile.data === undefined) {
    return (
      <ErrorState title="Não foi possível carregar os dados da empresa" description={profile.error.message}>
        <Button variant="secondary" onClick={() => profile.refetch()}>Tentar de novo</Button>
      </ErrorState>
    );
  }

  const set = <K extends keyof CompanyForm>(key: K, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setGeneral(null);
  };
  const dirty = !sameCompanyForm(form, saved);
  const logo = logoUrl(profile.data?.logo_path ?? null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = (v: string) => v.trim() || null;
    save.mutate({
      legal_name: text(form.legal_name), cnpj: text(form.cnpj), postal_code: text(form.postal_code),
      street: text(form.street), street_number: text(form.street_number), complement: text(form.complement),
      district: text(form.district), city: text(form.city), state: text(form.state), phone: text(form.phone),
      email: text(form.email), website: text(form.website), instagram: text(form.instagram),
      facebook: text(form.facebook), linkedin: text(form.linkedin), youtube: text(form.youtube),
    }, {
      onSuccess: () => notify.success("Dados da empresa salvos"),
      onError: (err) => {
        const field = PROFILE_ERROR_FIELD[(err as Error & { hint?: string }).hint ?? ""];
        if (field) setErrors({ [field]: err.message });
        else setGeneral(err.message);
      },
    });
  };

  const sendLogo = (file: File | undefined) => {
    if (!file) return;
    setGeneral(null);
    upload.mutate(file, {
      onSuccess: () => notify.success("Logo atualizada"),
      onError: (err) => setGeneral(err.message),
    });
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h3 className="font-heading text-lg font-semibold">Logo</h3>
          <p className="text-sm text-muted-foreground">Aparece no menu, no login e nos relatórios. PNG, JPG ou WebP, até 1 MB.</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className={cn("flex h-20 w-40 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface p-2",
            !logo && "border-dashed")}>
            {logo ? (
              <img src={logo} alt={`Logo da ${current.company_name}`} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-muted-foreground">Sem logo</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} id="company-logo" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
              onChange={(e) => sendLogo(e.currentTarget.files?.[0])} />
            <Button type="button" variant="secondary" className="max-sm:h-11" disabled={upload.isPending}
              onClick={() => fileRef.current?.click()}>
              <ImageUp /> {upload.isPending ? "Enviando…" : logo ? "Trocar logo" : "Enviar logo"}
            </Button>
            {logo ? (
              <Button type="button" variant="ghost" className="max-sm:h-11 text-danger hover:bg-danger/10" disabled={removeLogo.isPending}
                onClick={() => removeLogo.mutate(undefined, {
                  onSuccess: () => notify.success("Logo removida"),
                  onError: (err) => setGeneral(err.message),
                })}>
                <Trash2 /> Remover
              </Button>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Tamanho máximo {Math.round(LOGO_MAX_BYTES / 1024)} KB. O arquivo antigo fica guardado no servidor, mas não aparece mais.</p>
      </Card>

      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Card className="flex flex-col gap-4 p-4 sm:p-5">
          <div>
            <h3 className="font-heading text-lg font-semibold">Identificação</h3>
            <p className="text-sm text-muted-foreground">Usada nos relatórios e nos documentos.</p>
          </div>
          <FormField label="Razão social" htmlFor="co-legal">
            <Input id="co-legal" className="max-sm:h-11" value={form.legal_name} maxLength={160}
              onChange={(e) => set("legal_name", e.currentTarget.value)} />
          </FormField>
          <FormField label="CNPJ" htmlFor="co-cnpj" error={errors.cnpj} hint="Com ou sem pontuação">
            <Input id="co-cnpj" inputMode="numeric" className="max-sm:h-11 sm:max-w-56" value={form.cnpj}
              aria-invalid={Boolean(errors.cnpj)} onChange={(e) => set("cnpj", formatCnpj(e.currentTarget.value))} />
          </FormField>
        </Card>

        <Card className="flex flex-col gap-4 p-4 sm:p-5">
          <h3 className="font-heading text-lg font-semibold">Endereço</h3>
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <FormField label="CEP" htmlFor="co-cep" error={errors.postal_code}>
              <Input id="co-cep" inputMode="numeric" className="max-sm:h-11" value={form.postal_code}
                aria-invalid={Boolean(errors.postal_code)} onChange={(e) => set("postal_code", formatCep(e.currentTarget.value))} />
            </FormField>
            <FormField label="Rua" htmlFor="co-street">
              <Input id="co-street" className="max-sm:h-11" value={form.street} maxLength={160}
                onChange={(e) => set("street", e.currentTarget.value)} />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <FormField label="Número" htmlFor="co-number">
              <Input id="co-number" className="max-sm:h-11" value={form.street_number} maxLength={20}
                onChange={(e) => set("street_number", e.currentTarget.value)} />
            </FormField>
            <FormField label="Complemento" htmlFor="co-complement">
              <Input id="co-complement" className="max-sm:h-11" value={form.complement} maxLength={80}
                onChange={(e) => set("complement", e.currentTarget.value)} />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_5rem]">
            <FormField label="Bairro" htmlFor="co-district">
              <Input id="co-district" className="max-sm:h-11" value={form.district} maxLength={80}
                onChange={(e) => set("district", e.currentTarget.value)} />
            </FormField>
            <FormField label="Cidade" htmlFor="co-city">
              <Input id="co-city" className="max-sm:h-11" value={form.city} maxLength={80}
                onChange={(e) => set("city", e.currentTarget.value)} />
            </FormField>
            <FormField label="UF" htmlFor="co-state" error={errors.state}>
              <Input id="co-state" className="max-sm:h-11" value={form.state} maxLength={2} aria-invalid={Boolean(errors.state)}
                onChange={(e) => set("state", e.currentTarget.value.toUpperCase())} />
            </FormField>
          </div>
        </Card>

        <Card className="flex flex-col gap-4 p-4 sm:p-5">
          <h3 className="font-heading text-lg font-semibold">Contato e redes</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Telefone" htmlFor="co-phone" error={errors.phone} hint="Com DDD">
              <Input id="co-phone" inputMode="tel" className="max-sm:h-11" value={form.phone}
                aria-invalid={Boolean(errors.phone)} onChange={(e) => set("phone", formatPhone(e.currentTarget.value))} />
            </FormField>
            <FormField label="E-mail" htmlFor="co-email" error={errors.email}>
              <Input id="co-email" type="email" className="max-sm:h-11" value={form.email}
                aria-invalid={Boolean(errors.email)} onChange={(e) => set("email", e.currentTarget.value)} />
            </FormField>
            <FormField label="Site" htmlFor="co-site" error={errors.website} hint="Ex.: lionengenharia.com.br">
              <Input id="co-site" className="max-sm:h-11" value={form.website}
                aria-invalid={Boolean(errors.website)} onChange={(e) => set("website", e.currentTarget.value)} />
            </FormField>
            <FormField label="Instagram" htmlFor="co-insta" hint="@nome ou endereço completo">
              <Input id="co-insta" className="max-sm:h-11" value={form.instagram}
                onChange={(e) => set("instagram", e.currentTarget.value)} />
            </FormField>
            <FormField label="Facebook" htmlFor="co-face">
              <Input id="co-face" className="max-sm:h-11" value={form.facebook} onChange={(e) => set("facebook", e.currentTarget.value)} />
            </FormField>
            <FormField label="LinkedIn" htmlFor="co-linkedin">
              <Input id="co-linkedin" className="max-sm:h-11" value={form.linkedin} onChange={(e) => set("linkedin", e.currentTarget.value)} />
            </FormField>
            <FormField label="YouTube" htmlFor="co-youtube">
              <Input id="co-youtube" className="max-sm:h-11" value={form.youtube} onChange={(e) => set("youtube", e.currentTarget.value)} />
            </FormField>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">Fuso horário</span>
            <p className="text-sm text-muted-foreground">{TIMEZONE_LABEL}. Só aparece por enquanto: mudar o fuso alteraria os números do passado.</p>
          </div>
        </Card>

        {general ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{general}</p> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="submit" className="max-sm:h-11" disabled={!dirty || save.isPending}>
            {save.isPending ? "Salvando…" : "Salvar dados da empresa"}
          </Button>
        </div>
      </form>
    </div>
  );
}
