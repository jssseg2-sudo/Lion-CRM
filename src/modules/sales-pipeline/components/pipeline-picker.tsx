import { cn } from "@/lib/utils";
import type { Pipeline } from "../types";

/** Seletor de funil: um toque troca o quadro. Rola de lado quando não cabe. */
export function PipelinePicker({ pipelines, value, onChange, showInactive = false }: {
  pipelines: Pipeline[];
  showInactive?: boolean;
  value: string | undefined;
  onChange: (id: string) => void;
}) {
  // Desativado só aparece quando é o que está aberto (veio de um link).
  const shown = pipelines.filter((p) => showInactive || p.is_active || p.id === value);
  return (
    <div role="radiogroup" aria-label="Funil" className="flex gap-1.5 overflow-x-auto pb-1">
      {shown.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={p.id === value}
          ref={p.id === value ? (el) => el?.scrollIntoView({ block: "nearest", inline: "nearest" }) : undefined}
          onClick={() => onChange(p.id)}
          className={cn(
            "h-11 shrink-0 rounded-full border border-border bg-surface px-4 text-sm font-medium whitespace-nowrap outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:h-9",
            p.id === value && "border-primary bg-primary text-primary-foreground hover:bg-primary dark:border-accent dark:bg-accent dark:text-accent-foreground dark:hover:bg-accent",
          )}
        >
          {p.name}{p.is_active ? "" : " (desativado)"}
        </button>
      ))}
    </div>
  );
}
