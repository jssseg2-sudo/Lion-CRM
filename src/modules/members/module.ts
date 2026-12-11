import { UserCog } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const membersModule: CrmModule = {
  id: "members",
  path: "/membros",
  label: "Membros",
  title: "Membros",
  icon: UserCog,
  status: "planned",
  phase: "Fase 05",
  doc: "docs/modules/MEMBERS.md",
  summary: "Administradores e vendedores, ativação, responsáveis por oportunidades.",
};
