import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { memberDisplayName } from "../domain/members";
import { useResetPassword } from "../hooks/use-members";
import type { CompanyMember } from "../types";
import { TemporaryPassword } from "./temporary-password";

/**
 * "Gerar nova senha provisória": confirma, gera e mostra uma vez. Desmontada ao
 * fechar; com a senha na tela, só o botão "Já anotei, fechar" fecha.
 */
export function ResetPasswordDialog({ member, onClose }: { member: CompanyMember; onClose: () => void }) {
  const reset = useResetPassword();
  const [password, setPassword] = useState<string | null>(null);
  const name = memberDisplayName(member);

  const confirm = async () => {
    const result = await reset.run(member.member_id);
    if (result) setPassword(result.temporaryPassword);
  };

  return (
    <Dialog open disablePointerDismissal={reset.pending || password !== null}
      onOpenChange={(open) => { if (!open && !reset.pending && password === null) onClose(); }}>
      <DialogContent hideClose={password !== null}>
        <div className="flex flex-col gap-1">
          <DialogTitle>{password ? "Nova senha gerada" : "Gerar nova senha provisória"}</DialogTitle>
          <DialogDescription>
            {password
              ? <>A senha anterior de <strong>{name}</strong> deixou de funcionar.</>
              : <>A senha atual de <strong>{name}</strong> deixa de funcionar e a pessoa precisa trocar a nova no próximo acesso.</>}
          </DialogDescription>
        </div>
        {password ? (
          <TemporaryPassword password={password} onDone={onClose} />
        ) : (
          <>
            {reset.error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{reset.error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={onClose} disabled={reset.pending}>Cancelar</Button>
              <Button type="button" onClick={confirm} disabled={reset.pending}>{reset.pending ? "Gerando…" : "Gerar senha"}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
