import { Building2, Check, LogOut, Menu as MenuIcon, Monitor, Moon, Sun } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { useProfile } from "@/core/auth/membership";
import { moduleForPath } from "@/core/navigation/modules";
import { useTheme, type ThemePreference } from "@/core/providers/theme-provider";
import { COMMERCIAL_ROLE_LABEL } from "@/core/shared/roles";
import { useUiStore } from "@/core/shared/ui-store";

const THEMES: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  { value: "system", label: "Automático", icon: Monitor },
];

export function Header() {
  const { pathname } = useLocation();
  const current = moduleForPath(pathname);
  const { user, signOut } = useAuth();
  const profile = useProfile();
  const { memberships, current: company, setCurrentCompanyId } = useCompany();
  const { theme, setTheme } = useTheme();
  const openMobileNav = useUiStore((s) => s.setMobileNavOpen);

  // O nome do CRM vem primeiro: quem foi criado aqui não depende do cadastro compartilhado.
  const name = company.full_name || profile.data?.full_name || user?.email || "Usuário";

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

      <Menu>
        <MenuTrigger aria-label="Menu do usuário" className="rounded-full ring-2 ring-transparent ring-offset-2 ring-offset-background outline-none transition hover:ring-border focus-visible:ring-ring">
          <Avatar name={name} src={profile.data?.avatar_url} />
        </MenuTrigger>
        <MenuContent className="w-60">
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
            <p className="mt-1 text-xs text-muted-foreground">{COMMERCIAL_ROLE_LABEL[company.commercial_role]}</p>
          </div>
          <MenuSeparator />
          <MenuLabel>Tema</MenuLabel>
          {THEMES.map((t) => (
            <MenuItem key={t.value} onClick={() => setTheme(t.value)}>
              <t.icon /> <span className="flex-1">{t.label}</span>
              {theme === t.value ? <Check className="!text-foreground" /> : null}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem onClick={() => signOut()}>
            <LogOut /> Sair
          </MenuItem>
        </MenuContent>
      </Menu>
    </header>
  );
}
