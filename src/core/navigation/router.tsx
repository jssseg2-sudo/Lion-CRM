import type { ReactElement } from "react";
import { createBrowserRouter, Navigate, type RouteObject } from "react-router-dom";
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
import { PipelinePage } from "@/modules/sales-pipeline/pages/pipeline-page";
import { CompanyPage } from "@/modules/settings/pages/company-page";
import { FunnelsSettingsPage } from "@/modules/settings/pages/funnels-page";
import { ListsPage } from "@/modules/settings/pages/lists-page";
import { MyAccountPage } from "@/modules/settings/pages/my-account-page";
import { SettingsLayout } from "@/modules/settings/pages/settings-layout";
import { NAV_MODULES } from "./modules";
import { PlannedModulePage } from "./planned-module-page";
import { NotFoundPage, RouteErrorPage } from "./system-pages";

/**
 * Telas dos módulos já entregues (o registro de navegação é a única ponte
 * core → modules). Chave "" = rota raiz do módulo; as demais são sub-rotas.
 */
const MODULE_PAGES: Record<string, Record<string, ReactElement>> = {
  "sales-pipeline": { "": <PipelinePage /> },
  members: { "": <MembersPage /> },
  clients: { "": <ClientsPage />, ":id": <ClientDetailPage /> },
  calendar: { "": <CalendarPage /> },
  reports: { "": <ReportsPage /> },
};

/** Configurações tem uma casca com o menu das seções; por isso as rotas são declaradas à mão. */
const settingsRoutes: RouteObject = {
  path: "configuracoes",
  element: <SettingsLayout />,
  children: [
    { index: true, element: <Navigate to="minha-conta" replace /> },
    { path: "minha-conta", element: <MyAccountPage /> },
    { path: "empresa", element: <CompanyPage /> },
    { path: "fluxos", element: <FunnelsSettingsPage /> },
    { path: "fluxos/regras", element: <FunnelsSettingsPage /> },
    { path: "fluxos/sequencia", element: <FunnelsSettingsPage /> },
    { path: "fluxos/papeis", element: <FunnelsSettingsPage /> },
    { path: "listas", element: <ListsPage /> },
  ],
};

/** Endereços antigos das configurações do funil continuam valendo. */
const legacySettingsRoutes: RouteObject[] = [
  { path: "funil/configuracoes", element: <Navigate to="/configuracoes/fluxos/regras" replace /> },
  { path: "funil/configuracoes/funis", element: <Navigate to="/configuracoes/fluxos" replace /> },
];

const moduleRoutes: RouteObject[] = NAV_MODULES
  .filter((m) => m.id !== "overview" && m.id !== "settings")
  .flatMap((m) => {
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
              settingsRoutes,
              ...legacySettingsRoutes,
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
