import { useState } from "react";
import { notify } from "@/components/feedback/toaster";
import { ErrorState, Skeleton } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField, Input } from "@/components/ui/field";
import { useAuth } from "@/core/auth/auth-provider";
import { COMMERCIAL_ROLE_LABEL } from "@/core/shared/roles";
import { MIN_PASSWORD_LENGTH, validatePassword } from "@/core/auth/auth-service";
import { useChangeMyPassword, useMyAccount, useUpdateMyName } from "../hooks/use-settings";

/** Minha conta: ver nome, e-mail e cargo; trocar o próprio nome e a senha. */
export function MyAccountPage() {
  const { user } = useAuth();
  const account = useMyAccount();
  const saveName = useUpdateMyName();
  const changePassword = useChangeMyPassword();

  const [name, setName] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const data = account.data;
  const currentName = name ?? data?.full_name ?? "";
  const edited = currentName.trim() !== (data?.full_name ?? "").trim();
  const email = data?.email ?? user?.email ?? "";

  const submitName = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = currentName.trim();
    if (clean.length < 2 || clean.length > 120) {
      return setNameError("O nome precisa ter de 2 a 120 caracteres.");
    }
    setNameError(null);
    saveName.mutate(clean, {
      onSuccess: () => { setName(clean); notify.success("Nome salvo"); },
      onError: (err) => setNameError(err.message),
    });
  };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    const invalid = validatePassword(password, confirm);
    if (invalid) return setPasswordError(invalid);
    setPasswordError(null);
    changePassword.mutate(password, {
      onSuccess: () => { setPassword(""); setConfirm(""); notify.success("Senha alterada"); },
      onError: (err) => setPasswordError(err.message),
    });
  };

  if (account.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Carregando sua conta">
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }
  if (!data) {
    return (
      <ErrorState title="Não foi possível carregar sua conta" description={account.error?.message}>
        <Button variant="secondary" onClick={() => account.refetch()}>Tentar de novo</Button>
      </ErrorState>
    );
  }

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h3 className="font-heading text-lg font-semibold">Seus dados</h3>
          <p className="text-sm text-muted-foreground">O nome aparece no histórico, nos cards e nas tarefas. O e-mail e o cargo só a gestão altera.</p>
        </div>
        <form onSubmit={submitName} noValidate className="flex flex-col gap-3">
          <FormField label="Nome completo" htmlFor="acc-name" error={nameError}>
            <Input id="acc-name" value={currentName} maxLength={120} className="max-sm:h-11" aria-invalid={Boolean(nameError)}
              onChange={(e) => { setName(e.currentTarget.value); setNameError(null); }} />
          </FormField>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <dt className="text-sm font-medium">E-mail de entrada</dt>
              <dd className="truncate text-sm text-muted-foreground" title={email}>{email || "—"}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm font-medium">Cargo no CRM</dt>
              <dd className="text-sm text-muted-foreground">
                {COMMERCIAL_ROLE_LABEL[data.commercial_role]}{data.job_title ? ` · ${data.job_title}` : ""}
              </dd>
            </div>
          </dl>
          <Button type="submit" className="self-start max-sm:h-11" disabled={!edited || saveName.isPending}>
            {saveName.isPending ? "Salvando…" : "Salvar nome"}
          </Button>
        </form>
      </Card>

      <Card className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h3 className="font-heading text-lg font-semibold">Senha</h3>
          {data.can_change_password ? (
            <p className="text-sm text-muted-foreground">Mínimo de {MIN_PASSWORD_LENGTH} caracteres. A troca vale na hora, neste e nos outros aparelhos.</p>
          ) : (
            <p className="text-sm text-muted-foreground">Sua senha é a mesma do Lion Systems: troque por lá e ela passa a valer aqui também.</p>
          )}
        </div>
        {data.can_change_password ? (
          <form onSubmit={submitPassword} noValidate className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Nova senha" htmlFor="acc-pass">
                <Input id="acc-pass" type="password" autoComplete="new-password" className="max-sm:h-11" value={password}
                  onChange={(e) => { setPassword(e.currentTarget.value); setPasswordError(null); }} />
              </FormField>
              <FormField label="Confirmar senha" htmlFor="acc-pass2">
                <Input id="acc-pass2" type="password" autoComplete="new-password" className="max-sm:h-11" value={confirm}
                  onChange={(e) => { setConfirm(e.currentTarget.value); setPasswordError(null); }} />
              </FormField>
            </div>
            {passwordError ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{passwordError}</p> : null}
            <Button type="submit" className="self-start max-sm:h-11" disabled={!password || !confirm || changePassword.isPending}>
              {changePassword.isPending ? "Salvando…" : "Trocar senha"}
            </Button>
          </form>
        ) : null}
      </Card>
    </div>
  );
}
