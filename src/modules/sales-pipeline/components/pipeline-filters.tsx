import { Search, SlidersHorizontal, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { DATE_MAX, DATE_MIN } from "@/lib/datetime";
import { seesAllRecords } from "@/modules/members";
import { cn } from "@/lib/utils";
import { EMPTY_FILTERS, focusOptions, hasActiveFilters, type PipelineFilters, type PipelineRules } from "../domain/pipeline";
import { memberName } from "../domain/labels";
import type { DirectoryMember, LeadSource } from "../types";

/** Linha de cima: busca, foco rápido e o botão "Filtros" (vai no cabeçalho do Funil). */
export function PipelineFiltersRow({ value, onChange, rules, showMore, onToggleMore, leading, className }: {
  value: PipelineFilters;
  onChange: (f: PipelineFilters) => void;
  rules: PipelineRules;
  showMore: boolean;
  onToggleMore: () => void;
  /** Vem antes da busca (ex.: o selo do foco). */
  leading?: ReactNode;
  className?: string;
}) {
  const set = <K extends keyof PipelineFilters>(k: K, v: PipelineFilters[K]) => onChange({ ...value, [k]: v });
  const extraActive = value.owner !== "all" || value.sourceId !== "all" || Boolean(value.from) || Boolean(value.to);

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {leading}
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="Pesquisar oportunidades"
          placeholder="Pesquisar cliente, telefone, cidade ou tipo de projeto"
          className="pl-9"
          value={value.search}
          onChange={(e) => set("search", e.currentTarget.value)}
        />
      </div>
      <div role="radiogroup" aria-label="Foco rápido" className="flex gap-1 overflow-x-auto rounded-xl bg-muted p-1 max-xl:order-last max-xl:basis-full">
        {focusOptions(rules).map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={value.focus === f.value}
            title={f.hint}
            onClick={() => set("focus", f.value)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
              value.focus === f.value && "bg-surface text-foreground shadow-card",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <Button variant="secondary" onClick={onToggleMore} aria-expanded={showMore} aria-controls={showMore ? "filtros-avancados" : undefined}>
        <SlidersHorizontal /> Filtros{extraActive ? <span className="size-1.5 rounded-full bg-primary dark:bg-accent" aria-label="(ativos)" /> : null}
      </Button>
    </div>
  );
}

/** Parte que fica na tela, acima do quadro: filtros avançados e a contagem com "Limpar filtros". */
export function PipelineFiltersPanel({ value, onChange, members, sources, resultCount, showMore }: {
  value: PipelineFilters;
  onChange: (f: PipelineFilters) => void;
  members: DirectoryMember[];
  sources: LeadSource[];
  resultCount: number;
  showMore: boolean;
}) {
  // Vendedor só tem os próprios negócios: filtrar por responsável não faz sentido.
  const seesAll = seesAllRecords(useCompany().current.commercial_role);
  const set = <K extends keyof PipelineFilters>(k: K, v: PipelineFilters[K]) => onChange({ ...value, [k]: v });
  if (!showMore && !hasActiveFilters(value)) return null;

  return (
    <div className="flex flex-col gap-2">
      {showMore ? (
        <div id="filtros-avancados" className={cn("grid gap-3 rounded-xl border border-border/70 bg-surface p-4 shadow-card sm:grid-cols-2", seesAll ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          {seesAll ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="f-owner">Responsável</Label>
              <Select id="f-owner" value={value.owner} onChange={(e) => set("owner", e.currentTarget.value)}>
                <option value="all">Todos</option>
                <option value="mine">Somente meus</option>
                <option value="none">Sem responsável</option>
                {members.filter((m) => !m.is_deleted).map((m) => (
                  <option key={m.user_id} value={m.user_id}>{memberName(m)}{m.is_active ? "" : " (inativo)"}</option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-source">Origem do lead</Label>
            <Select id="f-source" value={value.sourceId} onChange={(e) => set("sourceId", e.currentTarget.value)}>
              <option value="all">Todas</option>
              {sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-from">Entrada a partir de</Label>
            <Input id="f-from" type="date" min={DATE_MIN} max={DATE_MAX} value={value.from ?? ""} onChange={(e) => set("from", e.currentTarget.value || null)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-to">Entrada até</Label>
            <Input id="f-to" type="date" min={DATE_MIN} max={DATE_MAX} value={value.to ?? ""} onChange={(e) => set("to", e.currentTarget.value || null)} />
          </div>
        </div>
      ) : null}

      {hasActiveFilters(value) ? (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <span role="status">{resultCount} {resultCount === 1 ? "oportunidade encontrada" : "oportunidades encontradas"}</span>
          <Button variant="link" size="sm" className="h-auto px-0" onClick={() => onChange(EMPTY_FILTERS)}>
            <X /> Limpar filtros
          </Button>
        </div>
      ) : null}
    </div>
  );
}
