import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const TONE = {
  neutral: "bg-primary/8 text-primary dark:bg-accent/10 dark:text-accent",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
  danger: "bg-danger/10 text-danger",
} as const;

/**
 * Cartão de um número. Ícone e nome em cima, número embaixo: cabe em 2 colunas
 * num celular de 360 px, inclusive valor em reais (que quebra em vez de cortar).
 */
export function StatCard({ icon: Icon, label, value, detail, tone = "neutral", money = false }: {
  icon: LucideIcon; label: string; value: string; detail?: string; tone?: keyof typeof TONE; money?: boolean;
}) {
  return (
    <li className="min-w-0">
      <Card className="flex h-full flex-col gap-1.5 p-3">
        <span className="flex items-center gap-2">
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", TONE[tone])}>
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 text-[11px] leading-tight font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
        </span>
        <span data-stat-value
          className={cn("font-heading leading-tight font-semibold tabular-nums [overflow-wrap:anywhere]", money ? "text-base sm:text-xl" : "text-2xl")}>
          {money ? value.replaceAll(" ", " ") : value}
        </span>
        {detail ? <span className="text-[11px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{detail}</span> : null}
      </Card>
    </li>
  );
}
