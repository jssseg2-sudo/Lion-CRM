import { ArrowRight, Building2, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { useProfile } from "@/core/auth/membership";
import { NAV_MODULES } from "@/core/navigation/modules";
import { COMMERCIAL_ROLE_LABEL } from "@/core/shared/roles";
import { formatLongDate, greetingFor } from "@/lib/datetime";

/**
 * Tela estrutural de boas-vindas (Fase 02). Sem indicadores: o dashboard
 * comercial com dados reais do banco é entregue na Fase 07.
 */
export function OverviewPage() {
  const { user } = useAuth();
  const profile = useProfile();
  const { current } = useCompany();
  const now = new Date();
  const firstName = (profile.data?.full_name || user?.email || "").split(/[\s@]/)[0];
  const upcoming = NAV_MODULES.filter((m) => m.status === "planned");

  return (
    <div className="flex flex-col gap-6">
      <section className="relative overflow-hidden rounded-2xl bg-lion-primary p-6 text-white sm:p-8">
        <p className="text-sm text-sidebar-muted first-letter:uppercase">{formatLongDate(now)}</p>
        <h2 className="mt-1 font-heading text-2xl font-semibold sm:text-3xl">
          {greetingFor(now)}{firstName ? `, ${firstName}` : ""}.
        </h2>
        <p className="mt-2 max-w-xl text-sm text-white/80">
          Este é o Lion CRM, o centro de gestão comercial da Lion Engenharia. A estrutura está pronta; o funil de vendas é a próxima entrega.
        </p>
        <div aria-hidden className="absolute -top-10 -right-10 size-40 rounded-full bg-lion-accent/90" />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary dark:text-accent" /> Seu acesso</CardTitle>
            <CardDescription>Associação comercial ativa.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <div className="flex items-center gap-2"><Building2 className="size-4 text-muted-foreground" /> {current.company_name}</div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="highlight">{COMMERCIAL_ROLE_LABEL[current.commercial_role]}</Badge>
              {current.job_title ? <span className="text-muted-foreground">{current.job_title}</span> : null}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Próximas entregas</CardTitle>
            <CardDescription>Módulos em preparação, na ordem do roadmap.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {upcoming.map((m) => (
                <li key={m.id}>
                  <Link to={m.path} className="flex items-center gap-3 py-3 text-sm hover:text-primary dark:hover:text-accent">
                    <m.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="flex-1">
                      <span className="font-medium">{m.label}</span>
                      <span className="block text-xs text-muted-foreground">{m.summary}</span>
                    </span>
                    <Badge>{m.phase}</Badge>
                    <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
