import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { LionWordmark } from "@/components/brand/logo";
import { useUiStore } from "@/core/shared/ui-store";
import { SidebarNav } from "./sidebar";

/** Menu lateral em gaveta para celular e tablet. */
export function MobileNav() {
  const open = useUiStore((s) => s.mobileNavOpen);
  const setOpen = useUiStore((s) => s.setMobileNavOpen);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-40 bg-black/40 transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 lg:hidden" />
        <DialogPrimitive.Popup className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-sidebar p-4 text-sidebar-foreground shadow-xl transition-transform data-[ending-style]:-translate-x-full data-[starting-style]:-translate-x-full lg:hidden">
          <div className="mb-6 flex items-center justify-between">
            <LionWordmark inverted />
            <DialogPrimitive.Close aria-label="Fechar menu" className="rounded-md p-1.5 text-sidebar-muted hover:bg-sidebar-hover">
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
          <SidebarNav onNavigate={() => setOpen(false)} />
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
