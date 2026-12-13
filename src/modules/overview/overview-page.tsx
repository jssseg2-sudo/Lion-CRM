import { ArrowRight, Building2, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { SectionHeader } from "@/components/layout/section-header";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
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
  const firstName = (current.full_name || profile.data?.full_name || user?.email || "").split(/[\s@]/)[0];
  const upcoming = NAV_MODULES.filter((m) => m.status === "planned");

  return (
    <div className="flex flex-col gap-8">
      <section className="animate-rise relative isolate overflow-hidden rounded-3xl bg-brand p-7 text-white shadow-elevated sm:p-10">
        <div aria-hidden className="absolute inset-0 -z-10 bg-grid [mask-image:radial-gradient(70%_80%_at_80%_10%,black,transparent)]" />
        <div aria-hidden className="absolute -top-14 -right-14 -z-10 size-32 rounded-full bg-lion-accent sm:-top-16 sm:-right-16 sm:size-56" />
        <div aria-hidden className="absolute top-20 right-32 -z-10 hidden size-16 rounded-full border-[10px] border-white/10 sm:block" />
        <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur first-letter:uppercase">
          <span className="size-1.5 rounded-full bg-lion-accent" aria-hidden /> {formatLongDate(now)}
        </p>
        <h2 className="mt-4 max-w-2xl font-heading text-3xl leading-tight font-semibold sm:text-4xl">
          {greetingFor(now)}{firstName ? `, ${firstName}` : ""}.
        </h2>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/75">
          Este é o Lion CRM, o centro de gestão comercial da Lion Engenharia. O funil de vendas já está disponível; os próximos módulos chegam em seguida.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5"><Building2 className="size-4" aria-hidden /> {current.company_name}</span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-lion-accent px-3 py-1.5 font-semibold text-lion-primary"><ShieldCheck className="size-4" aria-hidden /> {COMMERCIAL_ROLE_LABEL[current.commercial_role]}</span>
          {current.job_title ? <span className="text-white/70">{current.job_title}</span> : null}
        </div>
      </section>

      <section className="animate-rise [animation-delay:80ms]">
        <SectionHeader
          title="Próximas entregas"
          description="Módulos em preparação, na ordem do roadmap."
          aside={<Badge variant="highlight">{upcoming.length} módulos</Badge>}
        />
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {upcoming.map((m, i) => (
            <li key={m.id}>
              <Link to={m.path} className="group block h-full outline-none">
                <Card className="flex h-full flex-col gap-4 p-5 transition-all group-hover:-translate-y-0.5 group-hover:border-primary/30 group-hover:shadow-elevated group-focus-visible:ring-2 group-focus-visible:ring-ring">
                  <div className="flex items-center justify-between">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/8 text-primary dark:bg-accent/10 dark:text-accent">
                      <m.icon className="size-5" aria-hidden />
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                  </div>
                  <div className="flex-1">
                    <p className="font-heading font-semibold">{m.label}</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{m.summary}</p>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/70 pt-3">
                    <Badge>{m.phase}</Badge>
                    <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary dark:group-hover:text-accent" aria-hidden />
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
