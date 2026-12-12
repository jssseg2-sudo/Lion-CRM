import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { JOB_TITLE_MAX, LAST_ADMIN_MESSAGE, ROLE_OPTIONS, memberDisplayName, validateJobTitle } from "../domain/members";
import { memberErrorMessage, useUpdateMember } from "../hooks/use-members";
import type { CommercialRole, CompanyMember } from "../types";

/** Edita cargo comercial e cargo. Rebaixar o último administrador fica bloqueado com explicação. */
export function EditMemberDialog({ member, lastAdmin, onClose }: {
  member: CompanyMember | null; lastAdmin: boolean; onClose: () => void;
}) {
  const { current } = useCompany();
  const update = useUpdateMember();
  const [role, setRole] = useState<CommercialRole>("seller");
  const [jobTitle, setJobTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (member) {
      setRole(member.commercial_role);
      setJobTitle(member.job_title ?? "");
      setError(null);
      update.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.user_id]);

  if (!member) return null;
  const titleError = validateJobTitle(jobTitle);
  const unchanged = role === member.commercial_role && jobTitle.trim() === (member.job_title ?? "");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (titleError) return;
    setError(null);
    update.mutate(
      { companyId: current.company_id, userId: member.user_id, role, jobTitle },
      { onSuccess: onClose, onError: (err) => setError(memberErrorMessage(err)) },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1">
            <DialogTitle>Editar membro</DialogTitle>
            <DialogDescription>{memberDisplayName(member)}</DialogDescription>
          </div>

          <FormField label="Cargo comercial" htmlFor="edit-role" hint={lastAdmin ? LAST_ADMIN_MESSAGE : undefined}>
            <Select id="edit-role" value={role} disabled={lastAdmin} onChange={(e) => setRole(e.currentTarget.value as CommercialRole)}>
              {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </FormField>
          <FormField label="Cargo (opcional)" htmlFor="edit-title" error={titleError} hint="Ex.: Consultor de vendas, Gerente comercial.">
            <Input id="edit-title" maxLength={JOB_TITLE_MAX + 20} value={jobTitle} aria-invalid={Boolean(titleError)}
              onChange={(e) => setJobTitle(e.currentTarget.value)} />
          </FormField>
          {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p> : null}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={update.isPending || unchanged || Boolean(titleError)}>{update.isPending ? "Salvando…" : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
