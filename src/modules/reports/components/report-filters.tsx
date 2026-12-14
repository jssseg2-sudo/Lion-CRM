import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { DATE_MAX, DATE_MIN } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { NO_FILTERS, type ReportFilterValues } from "../hooks/use-reports";
import type { ReportPreset } from "../domain/report";

export type PeriodChoice = ReportPreset | "custom";

const PERIODS: { value: PeriodChoice; label: string }[] = [
  { value: "week", label: "Esta semana" },
  { value: "month", label: "Este mês" },
  { value: "last_month", label: "Mês passado" },
  { value: "custom", label: "Escolher datas" },
];

type Option = { id: string; name: string };

export function ReportFilters({ period, onPeriod, custom, onCustom, customError, filters, onFilters, pipelines, team, sources, stages }: {
  period: PeriodChoice;
  onPeriod: (value: PeriodChoice) => void;
  custom: { from: string; to: string };
  onCustom: (value: { from: string; to: string }) => void;
  customError: string | null;
  filters: ReportFilterValues;
  onFilters: (value: ReportFilterValues) => void;
  /** Funis da empresa; "Vendas" tem id vazio. */
  pipelines: Option[];
  /** null = vendedor: não filtra por pessoa. */
  team: Option[] | null;
  sources: Option[];
  stages: Option[];
}) {
  const [open, setOpen] = useState(false);
  const active = [filters.ownerId, filters.sourceId, filters.stageId].filter(Boolean).length;

  const select = (id: keyof ReportFilterValues, label: string, all: string, options: Option[]) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={`r-${id}`}>{label}</Label>
      <Select id={`r-${id}`} value={filters[id]} onChange={(e) => onFilters({ ...filters, [id]: e.currentTarget.value })}>
        <option value="">{all}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </Select>
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      {pipelines.length > 1 ? (
        <div className="flex min-w-0 flex-col gap-1.5 sm:w-72">
          <Label htmlFor="r-pipelineId">Funil</Label>
          <Select id="r-pipelineId" value={filters.pipelineId}
            // Cada funil tem as suas etapas: trocar de funil limpa a etapa escolhida.
            onChange={(e) => onFilters({ ...filters, pipelineId: e.currentTarget.value, stageId: "" })}>
            {pipelines.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
        </div>
      ) : null}
      <div role="radiogroup" aria-label="Período" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:flex sm:self-start">
        {PERIODS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={period === p.value}
            onClick={() => onPeriod(p.value)}
            className={cn(
              "min-h-10 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              period === p.value && "bg-surface text-foreground shadow-card",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      {period === "custom" ? (
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            {(["from", "to"] as const).map((edge) => (
              <div key={edge} className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor={`r-${edge}`}>{edge === "from" ? "De" : "Até"}</Label>
                <Input id={`r-${edge}`} type="date" className="min-w-0" min={DATE_MIN} max={DATE_MAX}
                  aria-invalid={customError ? true : undefined}
                  value={custom[edge]} onChange={(e) => onCustom({ ...custom, [edge]: e.currentTarget.value })} />
              </div>
            ))}
          </div>
          {customError ? <p role="alert" className="text-xs text-danger">{customError}</p> : null}
        </div>
      ) : null}

      <Button variant="secondary" className="self-start sm:hidden" aria-expanded={open} aria-controls="filtros-relatorio" onClick={() => setOpen((v) => !v)}>
        <SlidersHorizontal /> Filtros{active > 0 ? ` (${active})` : ""}
      </Button>
      <div id="filtros-relatorio" className={cn("gap-3 sm:grid", team ? "sm:grid-cols-3" : "sm:max-w-2xl sm:grid-cols-2", open ? "grid" : "hidden")}>
        {team ? select("ownerId", "Vendedor", "Todos", team) : null}
        {select("sourceId", "Origem", "Todas", sources)}
        {select("stageId", "Etapa atual", "Todas", stages)}
      </div>
      {active > 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
          {filters.sourceId || filters.stageId ? (
            <span>Com filtro de origem ou etapa, atividades sem negócio não entram. Atividades em negócios de colegas não entram nos totais filtrados.</span>
          ) : null}
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => onFilters({ ...NO_FILTERS, pipelineId: filters.pipelineId })}>Limpar filtros</Button>
        </div>
      ) : null}
    </div>
  );
}
