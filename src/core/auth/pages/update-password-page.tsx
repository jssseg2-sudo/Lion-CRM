import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/field";
import { FullPageLoader, Spinner } from "@/components/feedback/states";
import { notify } from "@/components/feedback/toaster";
import { useAuth } from "../auth-provider";
import { authErrorMessage, MIN_PASSWORD_LENGTH, updatePassword, validatePassword } from "../auth-service";
import { AuthLayout } from "./auth-layout";

/** Destino do link de recuperação enviado por e-mail (o Supabase cria a sessão de recuperação). */
export function UpdatePasswordPage() {
  const { session, isLoading } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isLoading) return <FullPageLoader label="Validando o link" />;

  if (!session) {
    return (
      <AuthLayout title="Link inválido ou expirado" description="Peça um novo link de recuperação.">
        <Link to="/recuperar-senha" className="text-sm text-primary hover:underline dark:text-accent">Solicitar novo link</Link>
      </AuthLayout>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const invalid = validatePassword(password, confirm);
    if (invalid) return setError(invalid);
    setError(null);
    setSubmitting(true);
    try {
      await updatePassword(password);
      notify.success("Senha alterada");
      navigate("/", { replace: true });
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Criar nova senha" description={`Mínimo de ${MIN_PASSWORD_LENGTH} caracteres.`}>
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <FormField label="Nova senha" htmlFor="password">
          <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormField>
        <FormField label="Confirmar senha" htmlFor="confirm">
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </FormField>
        {error ? <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
        <Button type="submit" size="lg" disabled={submitting || !password || !confirm}>
          {submitting ? <Spinner className="size-4 text-current" label="Salvando" /> : null}
          Salvar nova senha
        </Button>
      </form>
    </AuthLayout>
  );
}
