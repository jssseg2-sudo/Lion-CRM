import { Outlet, useLocation } from "react-router-dom";
import { moduleForPath } from "@/core/navigation/modules";
import { cn } from "@/lib/utils";
import { Header } from "./header";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";

export function AppLayout() {
  const wide = moduleForPath(useLocation().pathname)?.wide ?? false;
  return (
    <div className="flex min-h-dvh bg-background">
      <Sidebar />
      <MobileNav />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main id="conteudo" className={cn("mx-auto w-full flex-1 px-4 py-6 sm:px-6 lg:py-8", wide ? "max-w-[120rem]" : "max-w-7xl")}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
