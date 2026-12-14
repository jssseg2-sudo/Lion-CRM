import { Card } from "@/components/ui/card";
import { formatBRL } from "@/modules/sales-pipeline/domain/pipeline";
import type { ReportLossReason } from "../types";

/** Motivos de perda com barras em CSS (D41): a maior barra é o motivo mais frequente. */
export function LossReasons({ reasons }: { reasons: ReportLossReason[] }) {
  if (reasons.length === 0) {
    return <Card className="p-4 text-sm text-muted-foreground">Nenhum negócio perdido no período.</Card>;
  }
  const max = Math.max(...reasons.map((r) => r.lost_count));
  return (
    <Card className="p-4">
      <ul aria-label="Motivos de perda" className="flex flex-col gap-4">
        {reasons.map((r) => (
          <li key={r.reason} className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{r.reason}</span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {r.lost_count} · {formatBRL(r.lost_value)}
              </span>
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="block h-full rounded-full bg-danger" style={{ width: `${(r.lost_count / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
