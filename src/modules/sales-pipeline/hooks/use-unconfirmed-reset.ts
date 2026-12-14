import { create } from "zustand";

/**
 * "Voltar ao padrão" que ficou sem resposta (sem internet), por empresa. Fica fora da tela
 * para o aviso continuar quando a pessoa sai e volta.
 */
type State = { since: Record<string, number | null>; set: (companyId: string, since: number | null) => void };

export const useUnconfirmedReset = create<State>()((set) => ({
  since: {},
  set: (companyId, since) => set((s) => ({ since: { ...s.since, [companyId]: since } })),
}));
