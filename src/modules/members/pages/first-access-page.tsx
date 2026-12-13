import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Spinner } from "@/components/feedback/states";
import { notify } from "@/components/feedback/toaster";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/field";
import { useAuth } from "@/core/auth/auth-provider";
import { AuthLayout } from "@/core/auth/pages/auth-layout";
import { PASSWORD_MIN, validateNewPassword } from "../domain/members";
import { MembersError, changeProvisionalPassword, completePasswordChange } from "../services/members-service";

const SAME_PASSWORD = "Escolha uma senha diferente da provisória.";

async function changePassword(password: string) {
  try {
    await changeProvisionalPassword(password);
  } catch (e) {
    if (!(e instanceof MembersError) || e.code !== "same_password") throw e;
    // A senha já pode ter sido trocada e só a liberação ter falhado: o banco confere.
    await completePasswordChange().catch(() => {
      throw new MembersError(SAME_PASSWORD);
    });
  }
}

/**
 * "Troque sua senha": ocupa o app inteiro enquanto a senha for a provisória.
 * O banco também não entrega dados até a troca.
 */
export function FirstAccessPage() {
  const { user, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = validateNewPassword(password, confirmation);
    if (problem) return setError(problem);
    setError(null);
    setPending(true);
    try {
      await changePassword(password);
      notify.success("Senha alterada. Bom trabalho!");
      await queryClient.invalidateQueries({ queryKey: ["crm"] });
    } catch (err) {
      const code = err instanceof MembersError ? err.code : undefined;
      setError(code === "weak_password"
        ? "Essa senha é fraca demais. Misture letras, números e símbolos."
        : (err as Error).message);
    } finally {
      setPending(false);
    }
  }

  const type = visible ? "text" : "password";

  return (
    <AuthLayout title="Troque sua senha" description="Você entrou com uma senha provisória. Crie a sua para continuar.">
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        {user?.email ? <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">Conta: <strong className="text-foreground">{user.email}</strong></p> : null}
        <FormField label="Nova senha" htmlFor="first-password" hint={`Pelo menos ${PASSWORD_MIN} caracteres.`}>
          <Input id="first-password" type={type} autoComplete="new-password" autoFocus value={password}
            onChange={(e) => { setPassword(e.target.value); setError(null); }} />
        </FormField>
        <FormField label="Repita a nova senha" htmlFor="first-confirm">
          <Input id="first-confirm" type={type} autoComplete="new-password" value={confirmation}
            onChange={(e) => { setConfirmation(e.target.value); setError(null); }} />
        </FormField>
        <label className="flex items-center gap-2 py-1 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
          Mostrar senha
        </label>
        {error ? <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
        <Button type="submit" size="lg" disabled={pending || !password || !confirmation}>
          {pending ? <Spinner className="size-4 text-current" label="Salvando" /> : null}
          Salvar e entrar
        </Button>
        <Button type="button" variant="ghost" onClick={() => signOut()} disabled={pending}>Sair</Button>
      </form>
    </AuthLayout>
  );
}
