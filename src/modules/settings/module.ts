import { Settings } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const settingsModule: CrmModule = {
  id: "settings",
  path: "/configuracoes",
  label: "Configurações",
  title: "Configurações",
  icon: Settings,
  status: "available",
  phase: "Fase 08d",
  doc: "docs/modules/SETTINGS.md",
  summary: "Minha conta, dados da empresa com a logo e as listas do funil (origens, motivos de perda e tipos de projeto), com os fluxos do funil reunidos no mesmo lugar.",
};
