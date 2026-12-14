import { CalendarDays, LineChart, Users } from "lucide-react";
import type { ReactNode } from "react";
import { LionLogo } from "@/components/brand/logo";

const HIGHLIGHTS = [
  { icon: LineChart, text: "Funil do primeiro contato ao fechamento" },
  { icon: Users, text: "Carteira de clientes com histórico de contatos" },
  { icon: CalendarDays, text: "Agenda e follow-ups da equipe comercial" },
];

export function AuthLayout({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative isolate hidden overflow-hidden bg-brand p-12 text-white short:p-8 lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute inset-0 -z-10 bg-grid [mask-image:radial-gradient(80%_70%_at_30%_40%,black,transparent)]" />
        <div aria-hidden className="absolute -right-28 -bottom-28 -z-10 size-96 rounded-full border-[48px] border-white/5" />
        <div aria-hidden className="absolute top-24 right-20 -z-10 size-24 rounded-full bg-lion-accent" />
        <LionLogo inverted className="w-[clamp(7.5rem,26dvh,13rem)] self-start" />
        <div className="my-6 max-w-md">
          <p className="mb-4 inline-block rounded-full bg-lion-accent px-3 py-1 text-xs font-semibold text-lion-primary">Gestão comercial</p>
          <h1 className="font-heading text-[2.6rem] leading-[1.1] font-semibold short:text-[2.1rem]">
            Cada oportunidade acompanhada do primeiro contato à venda.
          </h1>
          <ul className="mt-8 flex flex-col gap-3 short:mt-5">
            {HIGHLIGHTS.map((h) => (
              <li key={h.text} className="flex items-center gap-3 text-sm text-white/80">
                <span className="flex size-8 items-center justify-center rounded-lg bg-white/10"><h.icon className="size-4" aria-hidden /></span>
                {h.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-sidebar-muted">© Lion Engenharia</p>
      </aside>
      <main className="flex min-w-0 items-center justify-center p-6">
        <div className="animate-rise w-full min-w-0 max-w-sm">
          <div className="mb-8 flex justify-center lg:hidden"><LionLogo /></div>
          <h2 className="font-heading text-3xl font-semibold">{title}</h2>
          {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
