import { AlertTriangle, Inbox, Loader2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Spinner({ className, label = "Carregando" }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-muted-foreground">
      <Loader2 className={cn("size-5 animate-spin", className)} aria-hidden />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Tela inteira de carregamento (ex.: enquanto a sessão é verificada). */
export function FullPageLoader({ label = "Carregando o Lion CRM" }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background">
      <Spinner className="size-7 text-primary dark:text-accent" label={label} />
      <p className="text-sm text-muted-foreground">{label}…</p>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

export function EmptyState({ icon: Icon = Inbox, title, description, children, className }: {
  icon?: LucideIcon; title: string; description?: ReactNode; children?: ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-surface/70 px-6 py-16 text-center", className)}>
      <span className="flex size-14 items-center justify-center rounded-2xl bg-highlight text-highlight-foreground ring-8 ring-highlight/40">
        <Icon className="size-6" aria-hidden />
      </span>
      <h2 className="mt-2 font-heading text-xl font-semibold">{title}</h2>
      {description ? <div className="max-w-md text-sm leading-relaxed text-muted-foreground">{description}</div> : null}
      {children}
    </div>
  );
}

export function ErrorState({ title = "Algo deu errado", description, children }: {
  title?: string; description?: ReactNode; children?: ReactNode;
}) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 rounded-xl border border-danger/30 bg-danger/5 px-6 py-12 text-center">
      <AlertTriangle className="size-7 text-danger" aria-hidden />
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      {description ? <div className="max-w-md text-sm text-muted-foreground">{description}</div> : null}
      {children}
    </div>
  );
}
