import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { COMMERCIAL_ROLE_LABEL } from "@/core/shared/roles";
import { cn } from "@/lib/utils";
import { SETTINGS_SECTIONS, sectionsFor } from "./settings-sections";

/**
 * Casca de Configurações: menu das 15 seções (no computador, coluna à esquerda;
 * no celular, um seletor) e a seção aberta ao lado. Cada seção confere sozinha
 * se o cargo pode ver o conteúdo.
 */
export function SettingsLayout() {
  const { current } = useCompany();
  const role = current.commercial_role;
  const allowed = sectionsFor(role);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const active = allowed.find((s) => s.path && pathname.startsWith(`/configuracoes/${s.path}`));
  const withScreen = allowed.filter((s) => s.path);
  const upcoming = allowed.filter((s) => !s.path);

  const item = (s: (typeof SETTINGS_SECTIONS)[number]) => (
    s.path ? (
      <NavLink key={s.key} to={`/configuracoes/${s.path}`}
        className={({ isActive }) => cn(
          "flex items-start gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
          isActive ? "bg-highlight font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        )}>
        <s.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="min-w-0">
          <span className="block truncate">{s.label}</span>
          {s.hint ? <span className="block truncate text-xs font-normal text-muted-foreground">{s.hint}</span> : null}
        </span>
      </NavLink>
    ) : (
      <span key={s.key} aria-disabled="true" title="Chega nas próximas entregas"
        className="flex items-start gap-2.5 rounded-lg px-3 py-2 text-sm text-muted-foreground/70">
        <s.icon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="min-w-0">
          <span className="block truncate">{s.label}
            {s.soon ? (
              <span className="ml-1.5 rounded border border-border px-1 py-0.5 text-[10px] font-medium">Em breve</span>
            ) : null}
          </span>
          {s.hint ? <span className="block truncate text-xs text-muted-foreground/70">{s.hint}</span> : null}
        </span>
      </span>
    )
  );

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-xl font-semibold">Configurações</h2>
        <p className="text-sm text-muted-foreground">
          Os ajustes do CRM em um lugar só. Você está como {COMMERCIAL_ROLE_LABEL[role]} em {current.company_name}.
        </p>
      </div>

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-[15rem_1fr]">
        <nav aria-label="Seções de Configurações" className="hidden lg:block">
          <ul className="flex flex-col gap-0.5">
            {withScreen.map(item)}
          </ul>
          {upcoming.length > 0 ? (
            <>
              <p className="px-3 pt-4 pb-1 text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">Mais adiante</p>
              <ul className="flex flex-col gap-0.5">{upcoming.map(item)}</ul>
            </>
          ) : null}
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5 lg:hidden">
            <label htmlFor="settings-section" className="text-sm font-medium">Seção de Configurações</label>
            <Select id="settings-section" className="h-11" value={active?.key ?? "minha-conta"}
              onChange={(e) => {
                const next = SETTINGS_SECTIONS.find((s) => s.key === e.currentTarget.value);
                if (next?.path) navigate(`/configuracoes/${next.path}`);
              }}>
              {withScreen.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              {upcoming.length > 0 ? (
                <optgroup label="Em breve">
                  {upcoming.map((s) => <option key={s.key} value={s.key} disabled>{s.label}</option>)}
                </optgroup>
              ) : null}
            </Select>
          </div>
          <Outlet />
        </div>
      </div>
    </div>
  );
}
