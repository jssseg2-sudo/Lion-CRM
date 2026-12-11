import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/field";
import { Spinner } from "@/components/feedback/states";
import { authErrorMessage, signInWithPassword } from "../auth-service";
import { AuthLayout } from "./auth-layout";

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await signInWithPassword(email, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== "/entrar" ? from : "/", { replace: true });
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Entrar" description="Use a mesma conta do Lion Systems.">
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <FormField label="E-mail" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        <FormField label="Senha" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormField>
        {error ? <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
        <Button type="submit" size="lg" disabled={submitting || !email || !password}>
          {submitting ? <Spinner className="size-4 text-current" label="Entrando" /> : null}
          Entrar
        </Button>
        <Link to="/recuperar-senha" className="text-center text-sm text-primary hover:underline dark:text-accent">
          Esqueci minha senha
        </Link>
      </form>
    </AuthLayout>
  );
}
