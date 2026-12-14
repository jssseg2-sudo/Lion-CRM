import logoClaro from "@/assets/brand/lion-logo-claro.webp";
import logoAzul from "@/assets/brand/lion-logo.webp";
import simboloClaro from "@/assets/brand/lion-simbolo-claro.webp";
import { cn } from "@/lib/utils";

/**
 * Logo oficial da Lion Engenharia. Os arquivos de `src/assets/brand` foram
 * gerados da arte oficial com fundo transparente (ver docs/DESIGN-SYSTEM.md).
 * As versões "claro" (leão creme, raio amarelo) são para fundos escuros.
 */

/** Símbolo + nome do sistema, para a barra lateral e o menu do celular (fundo escuro). */
export function LionWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      {/* Sozinho (barra recolhida) o símbolo precisa de nome; ao lado do texto é decorativo. */}
      <img src={simboloClaro} alt={compact ? "Lion Engenharia" : ""} width={40} height={40} className="size-10 shrink-0" />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-heading text-[15px] font-bold tracking-tight text-white">Lion CRM</span>
          <span className="text-[11px] text-sidebar-muted">Lion Engenharia</span>
        </span>
      )}
    </span>
  );
}

/**
 * Logo completa (leão + "Lion Engenharia") com o nome do sistema, para o login e
 * as telas de senha. `inverted` é para fundo escuro; sem ele, segue o tema.
 */
export function LionLogo({ inverted = false, className }: { inverted?: boolean; className?: string }) {
  const image = (src: string, visibility?: string) => (
    <img src={src} alt="Lion Engenharia" width={640} height={491} className={cn("h-auto w-full", visibility)} />
  );
  return (
    <span className={cn("flex w-44 flex-col items-center gap-2", className)}>
      {inverted ? (
        image(logoClaro)
      ) : (
        <>
          {image(logoAzul, "dark:hidden")}
          {image(logoClaro, "hidden dark:block")}
        </>
      )}
      <span className={cn("font-heading text-sm font-bold tracking-[0.12em]", inverted ? "text-white" : "text-lion-primary dark:text-white")}>
        Lion CRM
      </span>
    </span>
  );
}
