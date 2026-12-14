import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBRL } from "@/modules/sales-pipeline/domain/pipeline";
import { sellerName } from "../domain/export";
import { formatRate } from "../domain/report";
import type { ReportSeller } from "../types";

const COLUMNS: { label: string; value: (s: ReportSeller) => string }[] = [
  { label: "Novos", value: (s) => String(s.new_count) },
  { label: "Ganhos", value: (s) => String(s.won_count) },
  { label: "Valor vendido", value: (s) => formatBRL(s.won_value) },
  { label: "Conversão", value: (s) => formatRate(s.conversion_rate) },
  { label: "Atrasadas", value: (s) => String(s.overdue_count) },
];

/** Uma linha por pessoa: lista no celular, tabela no computador. */
export function SellerPerformance({ sellers, inactive }: { sellers: ReportSeller[]; inactive: ReadonlySet<string> }) {
  if (sellers.length === 0) {
    return <Card className="p-4 text-sm text-muted-foreground">Ninguém com números para estes filtros.</Card>;
  }
  return (
    <>
      <ul aria-label="Desempenho por vendedor" className="grid gap-3 sm:grid-cols-2 lg:hidden">
        {sellers.map((s) => (
          <li key={s.user_id ?? "none"} className="min-w-0">
            <Card className="h-full p-4">
              <h3 className="font-heading text-base font-semibold [overflow-wrap:anywhere]">{sellerName(s, inactive)}</h3>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
                {COLUMNS.map((c) => (
                  <div key={c.label} className="min-w-0">
                    <dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{c.label}</dt>
                    <dd className="text-sm font-semibold tabular-nums [overflow-wrap:anywhere]">{c.value(s)}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </li>
        ))}
      </ul>
      <div className="hidden lg:block">
        <Table aria-label="Desempenho por vendedor">
          <TableHeader>
            <TableRow>
              <TableHead>Vendedor</TableHead>
              {COLUMNS.map((c) => <TableHead key={c.label} className="text-right">{c.label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sellers.map((s) => (
              <TableRow key={s.user_id ?? "none"}>
                <TableCell className="font-medium">{sellerName(s, inactive)}</TableCell>
                {COLUMNS.map((c) => <TableCell key={c.label} className="text-right tabular-nums">{c.value(s)}</TableCell>)}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
