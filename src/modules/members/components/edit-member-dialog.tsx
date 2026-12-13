import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import {
  FULL_NAME_MAX, JOB_TITLE_MAX, LAST_ADMIN_MESSAGE, assignableRoles, memberDisplayName, roleLabel, validateJobTitle,
} from "../domain/members";
import { memberErrorMessage, useUpdateMember } from "../hooks/use-members";
import type { CommercialRole, CompanyMember } from "../types";
import { ROLE_HINT } from "./role-hints";

/** Edita nome, cargo comercial e cargo/função. Rebaixar o último administrador fica bloqueado com explicação. */
export function EditMemberDialog({ member, lastAdmin, onClose }: {
  member: CompanyMember | null; lastAdmin: boolean; onClose: () => void;
}) {
  const { current } = useCompany();
  const update = useUpdateMember();
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<CommercialRole>("seller");
  const [jobTitle, setJobTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (member) {
      setFullName(member.full_name ?? "");
      setRole(member.commercial_role);
      setJobTitle(member.job_title ?? "");
      setError(null);
      update.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.user_id]);

  if (!member) return null;
  const titleError = validateJobTitle(jobTitle);
  const name = fullName.trim();
  const nameError = name.length < 2 || name.length > FULL_NAME_MAX ? `O nome precisa ter de 2 a ${FULL_NAME_MAX} caracteres.` : null;
  const unchanged = name === (member.full_name ?? "") && role === member.commercial_role && jobTitle.trim() === (member.job_title ?? "");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (nameError || titleError) return;
    setError(null);
    update.mutate(
      { companyId: current.company_id, userId: member.user_id, role, jobTitle, fullName: name },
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

          <FormField label="Nome" htmlFor="edit-name" error={nameError}>
            <Input id="edit-name" autoComplete="off" maxLength={FULL_NAME_MAX} value={fullName} aria-invalid={Boolean(nameError)}
              onChange={(e) => setFullName(e.currentTarget.value)} />
          </FormField>
          <FormField label="Cargo comercial" htmlFor="edit-role" hint={lastAdmin ? LAST_ADMIN_MESSAGE : ROLE_HINT[role]}>
            <Select id="edit-role" value={role} disabled={lastAdmin} onChange={(e) => setRole(e.currentTarget.value as CommercialRole)}>
              {assignableRoles(current.commercial_role).map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            </Select>
          </FormField>
          <FormField label="Cargo (opcional)" htmlFor="edit-title" error={titleError} hint="Ex.: Consultor de vendas, Gerente comercial.">
            <Input id="edit-title" maxLength={JOB_TITLE_MAX + 20} value={jobTitle} aria-invalid={Boolean(titleError)}
              onChange={(e) => setJobTitle(e.currentTarget.value)} />
          </FormField>
          {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p> : null}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={update.isPending || unchanged || Boolean(nameError || titleError)}>{update.isPending ? "Salvando…" : "Salvar"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
