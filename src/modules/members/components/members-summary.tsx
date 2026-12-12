import { ShieldCheck, UserCheck, UserX, Users, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { MemberSummary } from "../domain/members";

const TONE = {
  neutral: "bg-primary/8 text-primary dark:bg-accent/10 dark:text-accent",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
} as const;

/** Contagens reais da equipe (vêm de summarizeMembers). */
export function MembersSummary({ summary }: { summary: MemberSummary }) {
  return (
    <ul aria-label="Resumo da equipe" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat icon={UserCheck} label="Ativos" value={summary.active} tone="success" />
      <Stat icon={ShieldCheck} label="Administradores" shortLabel="Admins" value={summary.admins} />
      <Stat icon={Users} label="Vendedores" value={summary.sellers} />
      <Stat icon={UserX} label="Inativos" value={summary.inactive} tone="warning" />
    </ul>
  );
}

function Stat({ icon: Icon, label, shortLabel, value, tone = "neutral" }: {
  icon: LucideIcon; label: string; shortLabel?: string; value: number; tone?: keyof typeof TONE;
}) {
  return (
    <li>
      <Card className="flex items-center gap-3 p-3.5">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", TONE[tone])}><Icon className="size-4.5" aria-hidden /></span>
        <span className="min-w-0">
          <span className="block text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            {shortLabel ? <><span className="sm:hidden">{shortLabel}</span><span className="hidden sm:inline">{label}</span></> : label}
          </span>
          <span className="block font-heading text-xl leading-tight font-semibold tabular-nums">{value}</span>
        </span>
      </Card>
    </li>
  );
}
