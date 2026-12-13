import { Briefcase, ShieldCheck, UserCheck, UserCog, Users, UserX, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { MemberSummary } from "../domain/members";

const TONE = {
  neutral: "bg-primary/8 text-primary dark:bg-accent/10 dark:text-accent",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
} as const;

/** Contagens reais da equipe (vêm de summarizeMembers): ativos, cada cargo e inativos. */
export function MembersSummary({ summary }: { summary: MemberSummary }) {
  return (
    <ul aria-label="Resumo da equipe" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      <Stat icon={UserCheck} label="Ativos" value={summary.active} tone="success" />
      <Stat icon={ShieldCheck} label="Admins" value={summary.admins} />
      <Stat icon={Briefcase} label="Gerentes" value={summary.managers} />
      <Stat icon={UserCog} label="Supervisores" value={summary.supervisors} />
      <Stat icon={Users} label="Vendedores" value={summary.sellers} />
      <Stat icon={UserX} label="Inativos" value={summary.inactive} tone="warning" />
    </ul>
  );
}

function Stat({ icon: Icon, label, value, tone = "neutral" }: {
  icon: LucideIcon; label: string; value: number; tone?: keyof typeof TONE;
}) {
  return (
    <li>
      <Card className="flex flex-col gap-1.5 p-3.5">
        <span className="flex items-center justify-between gap-2">
          <span className="font-heading text-2xl leading-none font-semibold tabular-nums">{value}</span>
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-xl", TONE[tone])}><Icon className="size-4" aria-hidden /></span>
        </span>
        <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      </Card>
    </li>
  );
}
