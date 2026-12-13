import { MailCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/field";
import { Spinner } from "@/components/feedback/states";
import { authErrorMessage, requestPasswordReset } from "../auth-service";
import { AuthLayout } from "./auth-layout";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      setSent(true);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthLayout title="Verifique seu e-mail">
        <div className="flex flex-col gap-4">
          <p className="flex items-start gap-3 rounded-lg bg-highlight p-4 text-sm text-highlight-foreground">
            <MailCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
            <span className="min-w-0 [overflow-wrap:anywhere]">Se houver uma conta para {email}, você receberá um link para criar uma nova senha.</span>
          </p>
          <Link to="/entrar" className="text-center text-sm text-primary hover:underline dark:text-accent">Voltar para o login</Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Recuperar senha" description="Enviaremos um link para o seu e-mail.">
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <FormField label="E-mail" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </FormField>
        {error ? <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : null}
        <Button type="submit" size="lg" disabled={submitting || !email}>
          {submitting ? <Spinner className="size-4 text-current" label="Enviando" /> : null}
          Enviar link
        </Button>
        <Link to="/entrar" className="text-center text-sm text-primary hover:underline dark:text-accent">Voltar para o login</Link>
      </form>
    </AuthLayout>
  );
}
