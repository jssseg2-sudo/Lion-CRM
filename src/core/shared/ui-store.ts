import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Estado de interface que precisa sobreviver à navegação (não guarda dados de negócio). */
type UiState = {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  /** Último funil escolhido em cada empresa. */
  lastPipeline: Record<string, string>;
  setLastPipeline: (companyId: string, pipelineId: string) => void;
  /** Bloco "Oportunidades em andamento" do Funil (fechado por padrão). */
  funnelSummaryOpen: boolean;
  toggleFunnelSummary: () => void;
};

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileNavOpen: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
      lastPipeline: {},
      setLastPipeline: (companyId, pipelineId) => set((s) => ({ lastPipeline: { ...s.lastPipeline, [companyId]: pipelineId } })),
      funnelSummaryOpen: false,
      toggleFunnelSummary: () => set((s) => ({ funnelSummaryOpen: !s.funnelSummaryOpen })),
    }),
    {
      name: "lion-crm-ui",
      partialize: (s) => ({
        sidebarCollapsed: s.sidebarCollapsed, lastPipeline: s.lastPipeline, funnelSummaryOpen: s.funnelSummaryOpen,
      }),
    },
  ),
);
