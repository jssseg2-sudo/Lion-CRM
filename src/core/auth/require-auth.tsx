import { ShieldOff } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, FullPageLoader } from "@/components/feedback/states";
import { useAuth } from "./auth-provider";
import { CompanyProvider } from "./company-context";
import { useMemberships } from "./membership";

/**
 * Protege a área interna: exige sessão e associação comercial ativa.
 * Com senha provisória, só `firstAccess` ("Troque sua senha") é mostrado.
 * A verificação definitiva é o RLS no banco; isto só organiza a navegação.
 */
export function RequireAuth({ firstAccess }: { firstAccess: ReactNode }) {
  const { session, isLoading, signOut } = useAuth();
  const location = useLocation();
  const memberships = useMemberships();

  if (isLoading) return <FullPageLoader label="Verificando sua sessão" />;
  if (!session) return <Navigate to="/entrar" replace state={{ from: location.pathname }} />;
  if (memberships.isPending) return <FullPageLoader label="Carregando seu acesso comercial" />;

  // Uma atualização que falha não derruba a tela já aberta.
  if (memberships.isError && !memberships.data) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg items-center p-6">
        <ErrorState
          title="Não foi possível carregar seu acesso"
          description="Verifique a conexão. Se persistir, o schema crm pode não estar disponível neste ambiente."
        >
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => memberships.refetch()}>Tentar de novo</Button>
            <Button variant="ghost" onClick={() => signOut()}>Sair</Button>
          </div>
        </ErrorState>
      </div>
    );
  }

  if (!memberships.data?.length) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg items-center p-6">
        <EmptyState
          icon={ShieldOff}
          title="Sem acesso comercial"
          description="Sua conta está ativa, mas ainda não foi associada ao Lion CRM. Peça a um administrador comercial para incluir você como membro."
        >
          <Button variant="secondary" onClick={() => signOut()}>Sair</Button>
        </EmptyState>
      </div>
    );
  }

  if (memberships.data.some((m) => m.must_change_password)) return <>{firstAccess}</>;

  return (
    <CompanyProvider memberships={memberships.data}>
      <Outlet />
    </CompanyProvider>
  );
}

/** Rotas públicas (login, recuperação): quem já está logado vai para o app. */
export function PublicOnly() {
  const { session, isLoading, isPasswordRecovery } = useAuth();
  if (isLoading) return <FullPageLoader label="Verificando sua sessão" />;
  if (session && !isPasswordRecovery) return <Navigate to="/" replace />;
  return <Outlet />;
}
