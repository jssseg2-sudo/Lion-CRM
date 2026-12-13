/**
 * Atualização que falhou com os dados já na tela (ex.: o sinal caiu no campo):
 * a tela e os formulários continuam como estão e aparece só uma faixa. A tela de
 * erro fica para quando não há nada para mostrar.
 */
import { WifiOff } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { isNetworkError, OFFLINE_MESSAGE } from "@/core/shared/network-error";
import { cn } from "@/lib/utils";

type Stale = { message: string; retry: () => void };

const StaleContext = createContext<Stale | null>(null);

function staleMessage(error: unknown) {
  const { code, message = "" } = (error ?? {}) as { code?: string; message?: string };
  if (code === "network" || message === OFFLINE_MESSAGE || isNetworkError(message)) return OFFLINE_MESSAGE;
  return "Não foi possível atualizar. A tela mostra os últimos dados carregados.";
}

/** Envolve a tela: as faixas de dentro dela (inclusive em diálogos e painéis) leem o erro daqui. */
export function StaleData({ error, onRetry, children }: { error: unknown; onRetry: () => void; children: ReactNode }) {
  return (
    <StaleContext value={error ? { message: staleMessage(error), retry: onRetry } : null}>
      {children}
    </StaleContext>
  );
}

export function useStaleData() {
  return useContext(StaleContext);
}

/**
 * Faixa de aviso. Sem `onlyMessage` traz "Tentar de novo"; diálogos e painéis
 * usam `onlyMessage`, porque a faixa da página fica escondida atrás deles.
 */
export function StaleNotice({ onlyMessage = false, className }: { onlyMessage?: boolean; className?: string }) {
  const stale = useStaleData();
  if (!stale) return null;
  return (
    <div className={cn("rounded-xl bg-surface", className)}>
      <div role="status" data-stale-notice
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning/8 px-4 py-2.5 text-sm text-warning">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <WifiOff className="size-4 shrink-0" aria-hidden />
          {stale.message}
        </span>
        {onlyMessage ? null : <Button variant="secondary" size="sm" onClick={stale.retry}>Tentar de novo</Button>}
      </div>
    </div>
  );
}
