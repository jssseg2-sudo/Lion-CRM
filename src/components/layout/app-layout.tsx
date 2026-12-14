import { Outlet, useLocation } from "react-router-dom";
import { moduleForPath } from "@/core/navigation/modules";
import { cn } from "@/lib/utils";
import { Header } from "./header";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";

export function AppLayout() {
  const { pathname } = useLocation();
  const wide = moduleForPath(pathname)?.wide ?? false;
  // O quadro do funil ocupa a altura da janela: quem rola são as colunas, não a página.
  const fill = pathname.replace(/\/$/, "") === "/funil";
  return (
    <div className={cn("flex min-h-dvh bg-background", fill && "h-dvh")}>
      <Sidebar />
      <MobileNav />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header />
        <main id="conteudo" className={cn(
          "mx-auto w-full flex-1 px-4 sm:px-6",
          fill ? "relative flex min-h-0 flex-col overflow-y-auto pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:pt-4" : "py-6 lg:py-8",
          wide ? "max-w-[120rem]" : "max-w-7xl",
        )}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
