import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { NavLink } from "react-router-dom";
import { LionWordmark } from "@/components/brand/logo";
import { NAV_MODULES } from "@/core/navigation/modules";
import { useUiStore } from "@/core/shared/ui-store";
import { cn } from "@/lib/utils";

export function SidebarNav({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Principal" className="flex flex-col gap-1">
      {NAV_MODULES.map((m) => (
        <NavLink
          key={m.id}
          to={m.path}
          end={m.path === "/"}
          onClick={onNavigate}
          title={collapsed ? m.label : undefined}
          className={({ isActive }) =>
            cn(
              "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-sidebar-active text-sidebar-active-foreground"
                : "text-sidebar-foreground/85 hover:bg-sidebar-hover hover:text-sidebar-foreground",
              collapsed && "justify-center px-0",
            )
          }
        >
          <m.icon className="size-[18px] shrink-0" aria-hidden />
          {!collapsed && <span className="flex-1 truncate">{m.label}</span>}
          {!collapsed && m.status === "planned" && (
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-sidebar-muted group-[.active]:bg-lion-primary/10 group-[.active]:text-lion-primary">
              {m.phase.replace("Fase ", "F")}
            </span>
          )}
        </NavLink>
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
        "sticky top-0 hidden h-dvh shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex",
        collapsed ? "w-[72px]" : "w-64",
      )}
    >
      <div className={cn("flex h-16 items-center px-4", collapsed && "justify-center px-0")}>
        <LionWordmark inverted compact={collapsed} />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <SidebarNav collapsed={collapsed} />
      </div>
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
        className="m-3 flex items-center justify-center gap-2 rounded-lg py-2 text-xs text-sidebar-muted hover:bg-sidebar-hover hover:text-sidebar-foreground"
      >
        {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Recolher</>}
      </button>
    </aside>
  );
}
