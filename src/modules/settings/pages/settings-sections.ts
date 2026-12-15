import {
  Bell, Building2, CalendarDays, ClipboardList, Download, FileSignature, FileText, History, ListChecks,
  Plug, Store, Target, UserRound, Users, Workflow,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CommercialRole } from "@/core/shared/roles";

export type SettingsSection = {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Rota relativa a /configuracoes. Sem rota = ainda não tem tela. */
  path?: string;
  /** Quem vê a seção no menu. */
  roles: CommercialRole[];
  hint?: string;
  /** As 4 seções marcadas como "em andamento" no PLANO.md (Fase 09 em diante). */
  soon?: boolean;
};

const ALL: CommercialRole[] = ["admin", "manager", "supervisor", "seller"];
const MANAGEMENT: CommercialRole[] = ["admin", "manager"];
const ADMIN_ONLY: CommercialRole[] = ["admin"];

/** As 15 seções do menu de Configurações (PLANO.md, seção "Menu de Configurações completo"). */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { key: "minha-conta", label: "Minha conta", icon: UserRound, path: "minha-conta", roles: ALL, hint: "Seu nome e sua senha" },
  { key: "empresa", label: "Empresa", icon: Building2, path: "empresa", roles: ADMIN_ONLY, hint: "Dados da Lion e logo" },
  { key: "fluxos", label: "Fluxos do funil", icon: Workflow, path: "fluxos", roles: MANAGEMENT, hint: "Funis, regras, sequência e papéis" },
  { key: "listas", label: "Listas do funil", icon: ListChecks, path: "listas", roles: MANAGEMENT, hint: "Origens, motivos e tipos" },
  { key: "atividades", label: "Atividades e calendário", icon: CalendarDays, roles: MANAGEMENT, hint: "Tipos de atividade" },
  { key: "membros", label: "Membros e permissões", icon: Users, roles: ADMIN_ONLY, hint: "Quem usa o CRM" },
  { key: "clientes", label: "Clientes", icon: ClipboardList, roles: ADMIN_ONLY, hint: "Cadastro de clientes" },
  { key: "metas", label: "Metas", icon: Target, roles: MANAGEMENT, hint: "Meta de vendas por mês" },
  { key: "avisos", label: "Avisos", icon: Bell, roles: ADMIN_ONLY, hint: "Lembretes de atraso" },
  { key: "registro", label: "Registro de alterações", icon: History, roles: ADMIN_ONLY, hint: "Quem mudou o quê" },
  { key: "importar", label: "Importar e exportar", icon: Download, roles: ADMIN_ONLY, hint: "Planilhas" },
  { key: "propostas", label: "Propostas", icon: FileText, roles: ADMIN_ONLY, hint: "Kits, tarifas e textos", soon: true },
  { key: "contratos", label: "Contratos", icon: FileSignature, roles: ADMIN_ONLY, hint: "Modelos e cláusulas", soon: true },
  { key: "lojas", label: "Lojas", icon: Store, roles: ADMIN_ONLY, hint: "Filiais da Lion", soon: true },
  { key: "integracoes", label: "Integrações", icon: Plug, roles: ADMIN_ONLY, hint: "WhatsApp e planilhas", soon: true },
];

export function sectionsFor(role: CommercialRole) {
  return SETTINGS_SECTIONS.filter((s) => s.roles.includes(role));
}

export function sectionByKey(key: string) {
  return SETTINGS_SECTIONS.find((s) => s.key === key);
}
