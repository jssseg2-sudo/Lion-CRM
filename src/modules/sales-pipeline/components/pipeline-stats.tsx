import { AlertTriangle, CircleDollarSign, Hourglass, Target, ThumbsDown, Trophy, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatBRL, type PipelineFocus, type PipelineStats } from "../domain/pipeline";

/**
 * Indicadores do funil calculados a partir das oportunidades carregadas do
 * banco (respeitando os filtros ativos). Nenhum número é estimado ou fixo.
 */
export function PipelineStatsBar({ stats, focus, onFocus, stalledDays }: {
  stats: PipelineStats; focus: PipelineFocus; onFocus: (f: PipelineFocus) => void; stalledDays: number;
}) {
  const pct = stats.conversionRate === null ? "—" : `${Math.round(stats.conversionRate * 100)}%`;
  return (
    <ul aria-label="Indicadores do funil" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Stat icon={CircleDollarSign} label="Em aberto" value={String(stats.openCount)} detail={formatBRL(stats.openValue)} />
      <Stat icon={Trophy} label="Ganhas" value={String(stats.wonCount)} detail={formatBRL(stats.wonValue)} tone="success" />
      <Stat icon={ThumbsDown} label="Perdidas" value={String(stats.lostCount)} detail="ver motivos" tone="danger"
        active={focus === "lost"} onClick={() => onFocus(focus === "lost" ? "all" : "lost")} />
      <Stat icon={Target} label="Conversão" value={pct} detail={stats.conversionRate === null ? "sem decisões ainda" : "ganhas ÷ decididas"} />
      <Stat icon={Hourglass} label="Paradas" value={String(stats.stalledCount)} detail={`${stalledDays}+ dias sem mover`} tone="warning"
        active={focus === "stalled"} onClick={() => onFocus(focus === "stalled" ? "all" : "stalled")} />
      <Stat icon={AlertTriangle} label="Atrasadas" value={String(stats.overdueCount)} detail="atividade vencida" tone="danger"
        active={focus === "overdue"} onClick={() => onFocus(focus === "overdue" ? "all" : "overdue")} />
    </ul>
  );
}

const TONE = {
  neutral: "bg-primary/8 text-primary dark:bg-accent/10 dark:text-accent",
  success: "bg-success/12 text-success",
  warning: "bg-warning/12 text-warning",
  danger: "bg-danger/10 text-danger",
} as const;

function Stat({ icon: Icon, label, value, detail, tone = "neutral", active = false, onClick }: {
  icon: LucideIcon; label: string; value: string; detail: string; tone?: keyof typeof TONE; active?: boolean; onClick?: () => void;
}) {
  const body = (
    <Card className={cn("flex h-full items-center gap-3 p-3.5 transition-all", onClick && "group-hover:-translate-y-0.5 group-hover:shadow-elevated", active && "border-primary/40 ring-2 ring-primary/20 dark:border-accent/40 dark:ring-accent/20")}>
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", TONE[tone])}><Icon className="size-4.5" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
        <span className="block font-heading text-xl leading-tight font-semibold tabular-nums">{value}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{detail}</span>
      </span>
    </Card>
  );
  return (
    <li>
      {onClick ? (
        <button type="button" onClick={onClick} aria-pressed={active} className="group block h-full w-full rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {body}
        </button>
      ) : body}
    </li>
  );
}
