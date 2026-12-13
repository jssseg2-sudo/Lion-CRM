import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/feedback/toaster";
import { AuthProvider } from "@/core/auth/auth-provider";
import { ThemeProvider } from "./theme-provider";

export function AppProviders({ children }: { children: ReactNode }) {
  // networkMode "always": sem internet o pedido falha na hora, com o aviso em português. No padrão da
  // biblioteca ele ficaria pausado em modo avião (tela carregando sem fim) e seria enviado sozinho depois.
  const [queryClient] = useState(
    () => new QueryClient({
      defaultOptions: {
        queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false, networkMode: "always", refetchOnReconnect: true },
        mutations: { networkMode: "always" },
      },
    }),
  );
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          {children}
          <Toaster />
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
