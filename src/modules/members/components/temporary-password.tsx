import { Check, Copy, KeyRound } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";

/**
 * Senha provisória, mostrada uma única vez. Ela chega por propriedade e não é
 * gravada em lugar nenhum: ao fechar a janela, deixa de existir na tela.
 */
export function TemporaryPassword({ password, onDone }: { password: string; onDone: () => void }) {
  const [copied, setCopied] = useState<"ok" | "failed" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <>
      <div className="flex flex-col gap-3 rounded-xl border border-primary/30 bg-highlight/50 p-4 dark:border-accent/30">
        <p className="flex items-center gap-2 text-sm font-medium">
          <KeyRound className="size-4 shrink-0" aria-hidden /> Senha provisória
        </p>
        <p data-testid="temporary-password"
          className="rounded-lg border border-border bg-surface px-3 py-2.5 text-center font-mono text-lg break-all select-all">
          {password}
        </p>
        <Button type="button" variant="secondary" className="h-10" onClick={copy}>
          {copied === "ok" ? <><Check /> Copiada</> : <><Copy /> Copiar senha</>}
        </Button>
        {copied === "failed" ? (
          <p role="alert" className="text-xs text-danger">Não foi possível copiar. Toque na senha para selecionar e copie.</p>
        ) : null}
      </div>
      <p role="note" className="rounded-xl border border-warning/40 bg-warning/8 px-4 py-2.5 text-sm text-warning">
        Entregue à pessoa; ela troca no 1º acesso. A senha aparece só agora: depois de fechar, não dá para ver de novo.
      </p>
      <DialogFooter>
        <Button type="button" onClick={onDone}>Já anotei, fechar</Button>
      </DialogFooter>
    </>
  );
}
