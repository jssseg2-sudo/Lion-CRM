import { cn } from "@/lib/utils";

/**
 * Marca textual do Lion CRM. O logo oficial (PNG/vetor) fica no kit de marca
 * em C:\Projetos\Editor de Video\0-marcas\lion-engenharia e pode substituir
 * este símbolo quando a versão para fundo escuro estiver aprovada.
 */
export function LionMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("size-8", className)}>
      <rect width="64" height="64" rx="14" fill="#070486" />
      <path d="M20 16h8v26h16v6H20z" fill="#FCF8EC" />
      <circle cx="46" cy="20" r="5" fill="#FFD400" />
    </svg>
  );
}

export function LionWordmark({ inverted = false, compact = false }: { inverted?: boolean; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LionMark className={inverted ? "ring-1 ring-white/20 rounded-[10px]" : undefined} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={cn("font-heading text-[15px] font-bold tracking-tight", inverted ? "text-white" : "text-lion-primary dark:text-white")}>
            Lion CRM
          </span>
          <span className={cn("text-[11px]", inverted ? "text-sidebar-muted" : "text-muted-foreground")}>Lion Engenharia</span>
        </span>
      )}
    </span>
  );
}
