import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const names = shown.map((p) => `${p.name}${p.is_active}`).join("|");
  const list = useRef<HTMLDivElement>(null);
  // Há funil escondido para algum dos lados?
  const [more, setMore] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const el = list.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  }, []);

  useEffect(() => {
    list.current?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    measure();
  }, [value, names, measure]);
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    if (list.current) observer.observe(list.current);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div className="relative min-w-0">
      <div ref={list} onScroll={measure} role="radiogroup" aria-label="Funil" className="flex scroll-px-12 gap-1.5 overflow-x-auto pb-1">
        {shown.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={p.id === value}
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
      {more.left ? <Edge side="left" /> : null}
      {more.right ? <Edge side="right" /> : null}
    </div>
  );
}

/** Degradê com seta: avisa que há mais funis para aquele lado. Não atrapalha o toque. */
function Edge({ side }: { side: "left" | "right" }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <span aria-hidden data-testid={`funnel-more-${side}`}
      className={cn("pointer-events-none absolute top-0 bottom-1 flex w-12 items-center from-background from-35% to-transparent text-muted-foreground",
        side === "left" ? "left-0 justify-start bg-linear-to-r" : "right-0 justify-end bg-linear-to-l")}>
      <Icon className="size-4" />
    </span>
  );
}
