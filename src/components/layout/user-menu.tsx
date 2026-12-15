import { Check, ChevronsUpDown, LogOut, Monitor, Moon, Sun, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useAuth } from "@/core/auth/auth-provider";
import { useCompany } from "@/core/auth/company-context";
import { useProfile } from "@/core/auth/membership";
import { useTheme, type ThemePreference } from "@/core/providers/theme-provider";
import { COMMERCIAL_ROLE_LABEL } from "@/core/shared/roles";
import { useUiStore } from "@/core/shared/ui-store";
import { cn } from "@/lib/utils";

const THEMES: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  { value: "system", label: "Automático", icon: Monitor },
];

/** Menu do usuário no rodapé da barra lateral (e da gaveta, no celular). Abre para cima. */
export function UserMenu({ collapsed = false }: { collapsed?: boolean }) {
  const { user, signOut } = useAuth();
  const profile = useProfile();
  const { current: company } = useCompany();
  const { theme, setTheme } = useTheme();
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);

  // O nome do CRM vem primeiro: quem foi criado aqui não depende do cadastro compartilhado.
  const name = company.full_name || profile.data?.full_name || user?.email || "Usuário";
  const role = COMMERCIAL_ROLE_LABEL[company.commercial_role];

  return (
    <Menu>
      <MenuTrigger
        aria-label="Menu do usuário"
        title={collapsed ? name : undefined}
        className={cn(
          "flex w-full items-center gap-3 rounded-lg p-2 text-left outline-none transition-colors hover:bg-sidebar-hover focus-visible:ring-2 focus-visible:ring-ring data-[popup-open]:bg-sidebar-hover",
          collapsed && "justify-center p-1.5",
        )}
      >
        <Avatar name={name} src={profile.data?.avatar_url} />
        {collapsed ? null : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-sidebar-foreground">{name}</span>
              <span className="block truncate text-xs text-sidebar-muted">{role}</span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-sidebar-muted" aria-hidden />
          </>
        )}
      </MenuTrigger>
      <MenuContent side="top" align="start" className="w-60">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          <p className="mt-1 text-xs text-muted-foreground">{role}</p>
        </div>
        <MenuSeparator />
        <MenuItem className="py-2" render={<Link to="/configuracoes/minha-conta" />} onClick={() => setMobileNavOpen(false)}>
          <UserRound /> Minha conta
        </MenuItem>
        <MenuSeparator />
        <MenuLabel>Tema</MenuLabel>
        {THEMES.map((t) => (
          <MenuItem key={t.value} onClick={() => setTheme(t.value)}>
            <t.icon /> <span className="flex-1">{t.label}</span>
            {theme === t.value ? <Check className="!text-foreground" /> : null}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onClick={() => { setMobileNavOpen(false); void signOut(); }}>
          <LogOut /> Sair
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
