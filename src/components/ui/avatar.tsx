import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import { cn } from "@/lib/utils";

/** Iniciais do nome: ignora palavras sem letra nem número (parênteses, hífen, "&") e pega a 1ª letra/número de cada palavra. */
export function initialsOf(name: string) {
  const initials = name.split(/\s+/)
    .map((word) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean);
  if (initials.length === 0) return "?";
  const first = initials[0];
  const last = initials.length > 1 ? initials[initials.length - 1] : "";
  return (first + last).toUpperCase();
}

export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return (
    <AvatarPrimitive.Root className={cn("inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-highlight text-sm font-semibold text-highlight-foreground", className)}>
      {src ? <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" /> : null}
      <AvatarPrimitive.Fallback>{initialsOf(name)}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
