import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Botão de uma planilha: nome e, embaixo, o que vai dentro dela. */
export function ExportButton({ label, hint, busy, disabled, onClick }: {
  label: string; hint: string; busy: boolean; disabled: boolean; onClick: () => void;
}) {
  return (
    <Button variant="secondary" className="h-full w-full min-w-0 justify-start gap-3 py-3 text-left whitespace-normal" disabled={disabled} onClick={onClick}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
      <span className="min-w-0">
        <span className="block">{busy ? "Gerando…" : label}</span>
        <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
      </span>
    </Button>
  );
}
