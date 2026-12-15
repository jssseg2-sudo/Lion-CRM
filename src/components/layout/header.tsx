import { Building2, Check, Menu as MenuIcon } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { useCompany } from "@/core/auth/company-context";
import { moduleForPath } from "@/core/navigation/modules";
import { useUiStore } from "@/core/shared/ui-store";
import { cn } from "@/lib/utils";
import { HeaderSlot } from "./header-slot";

/** `compact`: a tela põe os próprios controles no cabeçalho (hoje, o Funil). */
export function Header({ compact = false }: { compact?: boolean }) {
  const { pathname } = useLocation();
  const current = moduleForPath(pathname);
  const { memberships, current: company, setCurrentCompanyId } = useCompany();
  const openMobileNav = useUiStore((s) => s.setMobileNavOpen);

  // Quando a tela põe botões no cabeçalho, eles é que empurram a empresa para a direita.
  const companyPlace = compact && "order-5 ml-auto sm:group-has-[[data-header-actions]]/header:ml-0";

  return (
    <header className={cn(
      "sticky top-0 z-30 flex items-center border-b border-border/70 bg-background/80 px-4 backdrop-blur-md sm:px-6",
      compact ? "group/header flex-wrap gap-2 py-2 max-sm:gap-x-1.5 max-sm:px-3 flat:static min-[112.5rem]:min-h-16" : "h-16 gap-3",
    )}>
      <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Abrir menu" onClick={() => openMobileNav(true)}>
        <MenuIcon />
      </Button>

      {/* No celular o botão "Funil: …" já faz o papel do título. */}
      <div className={cn("min-w-0", compact ? "max-sm:group-has-[[data-header-picker]]/header:sr-only sm:mr-1" : "flex-1")}>
        {compact ? null : <p className="hidden text-[11px] font-medium tracking-wide text-muted-foreground uppercase sm:block">Lion CRM</p>}
        <h1 className="truncate font-heading text-lg leading-tight font-semibold">{current?.title ?? "Lion CRM"}</h1>
      </div>
      {compact ? <HeaderSlot /> : null}

      {memberships.length > 1 ? (
        <Menu>
          <MenuTrigger render={<Button variant="secondary" size="sm" className={cn("max-w-48", companyPlace)} />}>
            <Building2 aria-hidden />
            <span className="truncate">{company.company_name}</span>
          </MenuTrigger>
          <MenuContent>
            <MenuLabel>Empresa</MenuLabel>
            {memberships.map((m) => (
              <MenuItem key={m.company_id} onClick={() => setCurrentCompanyId(m.company_id)}>
                {m.company_id === company.company_id ? <Check /> : <span className="size-4" />}
                {m.company_name}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      ) : (
        <span className={cn("hidden items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground sm:inline-flex", companyPlace)}>
          <Building2 className="size-3.5" aria-hidden /> {company.company_name}
        </span>
      )}
    </header>
  );
}
