import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { useCompany } from "@/core/auth/company-context";
import { memberDisplayName } from "../domain/members";
import { memberErrorMessage, useSetMemberActive } from "../hooks/use-members";
import type { CompanyMember } from "../types";

/** Confirma ativar ou desativar. Se o banco recusar (ex.: último administrador), a mensagem aparece aqui. */
export function MemberStatusDialog({ member, onClose }: { member: CompanyMember | null; onClose: () => void }) {
  const { current } = useCompany();
  const setActive = useSetMemberActive();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (member) {
      setError(null);
      setActive.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.user_id]);

  if (!member) return null;
  const activating = !member.is_active;

  const confirm = () => {
    setError(null);
    setActive.mutate(
      { companyId: current.company_id, userId: member.user_id, isActive: activating },
      { onSuccess: onClose, onError: (err) => setError(memberErrorMessage(err)) },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <div className="flex flex-col gap-1">
          <DialogTitle>{activating ? "Reativar membro" : "Desativar membro"}</DialogTitle>
          <DialogDescription>
            {activating
              ? <><strong>{memberDisplayName(member)}</strong> volta a acessar o CRM e a aparecer como responsável nas oportunidades.</>
              : <><strong>{memberDisplayName(member)}</strong> perde o acesso ao CRM. As oportunidades e o histórico dessa pessoa continuam salvos, e você pode reativá-la quando quiser em “Mostrar inativos”.</>}
          </DialogDescription>
        </div>
        {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="button" variant={activating ? "primary" : "danger"} onClick={confirm} disabled={setActive.isPending}>
            {setActive.isPending ? "Salvando…" : activating ? "Reativar" : "Desativar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
