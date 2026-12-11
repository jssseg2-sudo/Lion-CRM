import { RouterProvider } from "react-router-dom";
import { envResult } from "@/core/database/supabase";
import { MissingConfigPage } from "@/core/navigation/system-pages";
import { AppProviders } from "@/core/providers/app-providers";
import { router } from "@/core/navigation/router";
import { ThemeProvider } from "@/core/providers/theme-provider";

export function App() {
  if (!envResult.ok) {
    return (
      <ThemeProvider>
        <MissingConfigPage problems={envResult.problems} />
      </ThemeProvider>
    );
  }
  return (
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
