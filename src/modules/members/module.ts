import { UserCog } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const membersModule: CrmModule = {
  id: "members",
  path: "/membros",
  label: "Membros",
  title: "Membros",
  icon: UserCog,
  status: "available",
  phase: "Fase 05",
  doc: "docs/modules/MEMBERS.md",
  summary: "Quem usa o CRM: administradores, gerentes, supervisores e vendedores, cargo, ativação e a regra do último administrador.",
};
