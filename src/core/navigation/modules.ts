import { calendarModule } from "@/modules/calendar/module";
import { clientsModule } from "@/modules/clients/module";
import { membersModule } from "@/modules/members/module";
import { overviewModule } from "@/modules/overview/module";
import { reportsModule } from "@/modules/reports/module";
import { salesPipelineModule } from "@/modules/sales-pipeline/module";
import { settingsModule } from "@/modules/settings/module";
import type { CrmModule } from "./module-types";

/**
 * Ordem da barra lateral. Para incluir um módulo: criar src/modules/<id>/module.ts,
 * a documentação em docs/modules/ e registrar aqui. WhatsApp, Propostas e
 * Contratos ainda não aparecem no menu (só documentação de planejamento).
 */
export const NAV_MODULES: CrmModule[] = [
  overviewModule,
  salesPipelineModule,
  clientsModule,
  calendarModule,
  membersModule,
  reportsModule,
  settingsModule,
];

export function moduleForPath(pathname: string): CrmModule | undefined {
  if (pathname === "/") return overviewModule;
  return NAV_MODULES.find((m) => m.path !== "/" && (pathname === m.path || pathname.startsWith(`${m.path}/`)));
}
