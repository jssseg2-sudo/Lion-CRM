import { Building2, Check, Menu as MenuIcon } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { useCompany } from "@/core/auth/company-context";
import { moduleForPath } from "@/core/navigation/modules";
import { useUiStore } from "@/core/shared/ui-store";

export function Header() {
  const { pathname } = useLocation();
  const current = moduleForPath(pathname);
  const { memberships, current: company, setCurrentCompanyId } = useCompany();
  const openMobileNav = useUiStore((s) => s.setMobileNavOpen);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border/70 bg-background/80 px-4 backdrop-blur-md sm:px-6">
      <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Abrir menu" onClick={() => openMobileNav(true)}>
        <MenuIcon />
      </Button>

      <div className="min-w-0 flex-1">
        <p className="hidden text-[11px] font-medium tracking-wide text-muted-foreground uppercase sm:block">Lion CRM</p>
        <h1 className="truncate font-heading text-lg leading-tight font-semibold">{current?.title ?? "Lion CRM"}</h1>
      </div>

      {memberships.length > 1 ? (
        <Menu>
          <MenuTrigger render={<Button variant="secondary" size="sm" className="max-w-48" />}>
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
        <span className="hidden items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground sm:inline-flex">
          <Building2 className="size-3.5" aria-hidden /> {company.company_name}
        </span>
      )}
    </header>
  );
}
