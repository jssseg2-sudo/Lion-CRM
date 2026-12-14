import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { NavLink } from "react-router-dom";
import { LionWordmark } from "@/components/brand/logo";
import { NAV_MODULES } from "@/core/navigation/modules";
import { useUiStore } from "@/core/shared/ui-store";
import { cn } from "@/lib/utils";
import { UserMenu } from "./user-menu";

export function SidebarNav({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const active = NAV_MODULES.filter((m) => m.status !== "planned");
  const planned = NAV_MODULES.filter((m) => m.status === "planned");
  const groups = [
    { label: "Geral", items: active },
    { label: "Em breve", items: planned },
  ].filter((g) => g.items.length > 0);

  return (
    <nav aria-label="Principal" className="flex flex-col gap-6">
      {groups.map((g) => (
        <div key={g.label} className="flex flex-col gap-1">
          {!collapsed && (
            <p className="px-3 pb-1 text-[10px] font-semibold tracking-[0.14em] text-sidebar-muted/80 uppercase">{g.label}</p>
          )}
          {g.items.map((m) => (
            <NavLink
              key={m.id}
              to={m.path}
              end={m.path === "/"}
              onClick={onNavigate}
              title={collapsed ? m.label : undefined}
              className={({ isActive }) =>
                cn(
                  "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-sidebar-active text-sidebar-active-foreground shadow-[0_6px_18px_-8px_rgba(255,212,0,0.6)]"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-hover hover:text-sidebar-foreground",
                  collapsed && "justify-center px-0",
                )
              }
            >
              <m.icon className="size-[18px] shrink-0" aria-hidden />
              {!collapsed && <span className="flex-1 truncate">{m.label}</span>}
              {!collapsed && m.status === "planned" && (
                <span className="rounded-md border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-sidebar-muted group-aria-[current=page]:border-lion-primary/25 group-aria-[current=page]:text-lion-primary">
                  {m.phase.replace("Fase ", "F")}
                </span>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggle = useUiStore((s) => s.toggleSidebar);
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-white/5 bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex",
        collapsed ? "w-[76px]" : "w-64",
      )}
    >
      <div className={cn("flex h-16 items-center border-b border-white/5 px-5", collapsed && "justify-center px-0")}>
        <LionWordmark compact={collapsed} />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-5">
        <SidebarNav collapsed={collapsed} />
      </div>
      <div className="flex flex-col gap-1 border-t border-white/5 p-3">
        <UserMenu collapsed={collapsed} />
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
          className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs text-sidebar-muted transition-colors hover:bg-sidebar-hover hover:text-sidebar-foreground"
        >
          {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Recolher</>}
        </button>
      </div>
    </aside>
  );
}
