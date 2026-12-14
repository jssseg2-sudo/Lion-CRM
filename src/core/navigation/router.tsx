import type { ReactElement } from "react";
import { createBrowserRouter, type RouteObject } from "react-router-dom";
import { AppLayout } from "@/components/layout/app-layout";
import { ForgotPasswordPage } from "@/core/auth/pages/forgot-password-page";
import { LoginPage } from "@/core/auth/pages/login-page";
import { UpdatePasswordPage } from "@/core/auth/pages/update-password-page";
import { PublicOnly, RequireAuth } from "@/core/auth/require-auth";
import { CalendarPage } from "@/modules/calendar/pages/calendar-page";
import { OverviewPage } from "@/modules/overview/overview-page";
import { ClientDetailPage } from "@/modules/clients/pages/client-detail-page";
import { ClientsPage } from "@/modules/clients/pages/clients-page";
import { FirstAccessPage, MembersPage } from "@/modules/members";
import { ReportsPage } from "@/modules/reports/pages/reports-page";
import { FunnelsAdminPage } from "@/modules/sales-pipeline/pages/funnels-admin-page";
import { PipelinePage } from "@/modules/sales-pipeline/pages/pipeline-page";
import { PipelineSettingsPage } from "@/modules/sales-pipeline/pages/pipeline-settings-page";
import { NAV_MODULES } from "./modules";
import { PlannedModulePage } from "./planned-module-page";
import { NotFoundPage, RouteErrorPage } from "./system-pages";

/**
 * Telas dos módulos já entregues (o registro de navegação é a única ponte
 * core → modules). Chave "" = rota raiz do módulo; as demais são sub-rotas.
 */
const MODULE_PAGES: Record<string, Record<string, ReactElement>> = {
  "sales-pipeline": { "": <PipelinePage />, configuracoes: <PipelineSettingsPage />, "configuracoes/funis": <FunnelsAdminPage /> },
  members: { "": <MembersPage /> },
  clients: { "": <ClientsPage />, ":id": <ClientDetailPage /> },
  calendar: { "": <CalendarPage /> },
  reports: { "": <ReportsPage /> },
};

const moduleRoutes: RouteObject[] = NAV_MODULES.filter((m) => m.id !== "overview").flatMap((m) => {
  const base = m.path.replace(/^\//, "");
  const pages = m.status === "available" ? MODULE_PAGES[m.id] : undefined;
  if (!pages) return [{ path: base, element: <PlannedModulePage module={m} /> }];
  return Object.entries(pages).map(([sub, element]) => ({ path: sub ? `${base}/${sub}` : base, element }));
});

const screens: RouteObject[] = [
  {
    element: <PublicOnly />,
    children: [
      { path: "/entrar", element: <LoginPage /> },
      { path: "/recuperar-senha", element: <ForgotPasswordPage /> },
    ],
  },
  { path: "/redefinir-senha", element: <UpdatePasswordPage /> },
  {
    element: <RequireAuth firstAccess={<FirstAccessPage />} />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            // Erro numa tela do app: o menu continua no lugar.
            errorElement: <RouteErrorPage />,
            children: [
              { index: true, element: <OverviewPage /> },
              ...moduleRoutes,
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
];

export const routes: RouteObject[] = [{ errorElement: <RouteErrorPage fullScreen />, children: screens }];

export const router = createBrowserRouter(routes);
