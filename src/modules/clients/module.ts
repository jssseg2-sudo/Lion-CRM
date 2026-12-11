import { Users } from "lucide-react";
import type { CrmModule } from "@/core/navigation/module-types";

export const clientsModule: CrmModule = {
  id: "clients",
  path: "/clientes",
  label: "Clientes",
  title: "Clientes",
  icon: Users,
  status: "available",
  phase: "Fase 04",
  doc: "docs/modules/CLIENTS.md",
  summary: "Cadastro completo com CPF/CNPJ, endereço, detecção de duplicidade e oportunidades relacionadas.",
};
