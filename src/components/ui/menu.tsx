import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;

export function MenuContent({ className, align = "end", side = "bottom", ...props }: MenuPrimitive.Popup.Props & {
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
}) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner className="z-50 outline-none" align={align} side={side} sideOffset={6}>
        <MenuPrimitive.Popup
          className={cn(
            "min-w-48 rounded-xl border border-border/70 bg-surface p-1 text-surface-foreground shadow-elevated outline-none transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

export function MenuItem({ className, ...props }: MenuPrimitive.Item.Props) {
  return (
    <MenuPrimitive.Item
      className={cn(
        "flex cursor-default items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none transition-colors select-none data-[highlighted]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export const MenuRadioGroup = MenuPrimitive.RadioGroup;

/** Item de escolha única: o ✓ marca o atual. */
export function MenuRadioItem({ className, children, ...props }: MenuPrimitive.RadioItem.Props) {
  return (
    <MenuPrimitive.RadioItem
      closeOnClick
      className={cn(
        "flex cursor-default items-center gap-2 rounded-lg px-2.5 py-2.5 text-sm outline-none transition-colors select-none data-[checked]:font-semibold data-[highlighted]:bg-muted",
        className,
      )}
      {...props}
    >
      <span className="flex size-4 shrink-0 items-center justify-center" aria-hidden>
        <MenuPrimitive.RadioItemIndicator><Check className="size-4" /></MenuPrimitive.RadioItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

export function MenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
  return <MenuPrimitive.Separator className={cn("my-1 h-px bg-border", className)} {...props} />;
}

export function MenuLabel({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("px-2.5 py-1.5 text-xs text-muted-foreground", className)} {...props} />;
}
