import type { ReactNode } from "react";
import { LionWordmark } from "@/components/brand/logo";

export function AuthLayout({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-lion-primary p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <LionWordmark inverted />
        <div className="max-w-md">
          <p className="mb-3 inline-block rounded-full bg-lion-accent px-3 py-1 text-xs font-semibold text-lion-primary">Gestão comercial</p>
          <h1 className="font-heading text-4xl leading-tight font-semibold">
            Cada oportunidade acompanhada do primeiro contato à venda.
          </h1>
        </div>
        <p className="text-sm text-sidebar-muted">© Lion Engenharia</p>
        <div aria-hidden className="pointer-events-none absolute -right-24 -bottom-24 size-80 rounded-full border-[40px] border-white/5" />
      </aside>
      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><LionWordmark /></div>
          <h2 className="font-heading text-2xl font-semibold">{title}</h2>
          {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
