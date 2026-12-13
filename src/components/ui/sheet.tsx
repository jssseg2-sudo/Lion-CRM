import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { StaleNotice } from "@/components/feedback/stale-data";
import { cn } from "@/lib/utils";

/**
 * Painel lateral (gaveta) para detalhes de um registro. No celular ocupa a
 * tela inteira; no computador abre à direita com até 40rem. Mesma base do
 * Dialog (Base UI), mesmo fundo e sombra elevada.
 */
export const Sheet = DialogPrimitive.Root;
export const SheetClose = DialogPrimitive.Close;

export function SheetContent({ className, children, ...props }: DialogPrimitive.Popup.Props) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-lion-primary/30 backdrop-blur-[2px] transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
      <DialogPrimitive.Popup
        className={cn(
          "fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col border-l border-border/70 bg-surface text-surface-foreground shadow-elevated outline-none transition-transform duration-200 data-[ending-style]:translate-x-full data-[starting-style]:translate-x-full sm:rounded-l-2xl",
          className,
        )}
        {...props}
      >
        <StaleNotice onlyMessage className="mt-3 mr-14 ml-3 shrink-0" />
        {children}
        <DialogPrimitive.Close aria-label="Fechar" className="absolute top-4 right-4 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          <XIcon className="size-5" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

export function SheetHeader({ className, ...props }: ComponentProps<"header">) {
  return <header className={cn("flex flex-col gap-2 border-b border-border/70 p-5 pr-14", className)} {...props} />;
}

export function SheetTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return <DialogPrimitive.Title className={cn("font-heading text-xl font-semibold", className)} {...props} />;
}

export function SheetDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return <DialogPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

export function SheetBody({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex-1 overflow-y-auto p-5", className)} {...props} />;
}
