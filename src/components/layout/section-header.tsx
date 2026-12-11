import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Cabeçalho de seção dentro de uma página. O título da página fica no
 * cabeçalho fixo (h1); as seções usam h2. `aside` recebe um selo ou uma ação
 * real (nunca botão sem ação).
 */
export function SectionHeader({ title, description, aside, className }: {
  title: string; description?: ReactNode; aside?: ReactNode; className?: string;
}) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-4", className)}>
      <div>
        <h2 className="font-heading text-xl font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {aside}
    </div>
  );
}
