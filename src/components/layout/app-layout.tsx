import { Outlet, useLocation } from "react-router-dom";
import { moduleForPath } from "@/core/navigation/modules";
import { cn } from "@/lib/utils";
import { Header } from "./header";
import { HeaderSlotProvider } from "./header-slot";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";

export function AppLayout() {
  const { pathname } = useLocation();
  const wide = moduleForPath(pathname)?.wide ?? false;
  // O quadro do funil ocupa a altura da janela: quem rola são as colunas, não a página.
  // O cabeçalho dele recebe o seletor, os botões e os filtros da tela.
  const fill = pathname.replace(/\/$/, "") === "/funil";
  return (
    <HeaderSlotProvider>
    <div className={cn("flex min-h-dvh bg-background", fill && "h-dvh flat:h-auto")}>
      <Sidebar />
      <MobileNav />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header compact={fill} />
        <main id="conteudo" className={cn(
          "mx-auto w-full flex-1 px-4 sm:px-6",
          fill ? "relative flex min-h-0 flex-col overflow-y-auto pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]" : "py-6 lg:py-8",
          wide ? "max-w-[120rem]" : "max-w-7xl",
        )}>
          <Outlet />
        </main>
      </div>
    </div>
    </HeaderSlotProvider>
  );
}
