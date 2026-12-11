import { createBrowserRouter, type RouteObject } from "react-router-dom";
import { AppLayout } from "@/components/layout/app-layout";
import { ForgotPasswordPage } from "@/core/auth/pages/forgot-password-page";
import { LoginPage } from "@/core/auth/pages/login-page";
import { UpdatePasswordPage } from "@/core/auth/pages/update-password-page";
import { PublicOnly, RequireAuth } from "@/core/auth/require-auth";
import { OverviewPage } from "@/modules/overview/overview-page";
import { NAV_MODULES } from "./modules";
import { PlannedModulePage } from "./planned-module-page";
import { NotFoundPage } from "./system-pages";

const moduleRoutes: RouteObject[] = NAV_MODULES.filter((m) => m.status === "planned").map((m) => ({
  path: m.path.replace(/^\//, ""),
  element: <PlannedModulePage module={m} />,
}));

export const routes: RouteObject[] = [
  {
    element: <PublicOnly />,
    children: [
      { path: "/entrar", element: <LoginPage /> },
      { path: "/recuperar-senha", element: <ForgotPasswordPage /> },
    ],
  },
  { path: "/redefinir-senha", element: <UpdatePasswordPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <OverviewPage /> },
          ...moduleRoutes,
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
