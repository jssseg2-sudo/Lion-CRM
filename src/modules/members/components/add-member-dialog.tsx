import { useEffect, useState } from "react";
import { ErrorState, Spinner } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { JOB_TITLE_MAX, ROLE_OPTIONS, validateJobTitle } from "../domain/members";
import { memberErrorMessage, useAddMember, useAddableUsers } from "../hooks/use-members";
import type { CommercialRole } from "../types";

/** Inclui como membro alguém que já tem vínculo ativo com a empresa no Lion Systems. */
export function AddMemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { current } = useCompany();
  const addable = useAddableUsers(open);
  const add = useAddMember();
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState<CommercialRole>("seller");
  const [jobTitle, setJobTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUserId("");
      setRole("seller");
      setJobTitle("");
      setError(null);
      add.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const users = addable.data ?? [];
  const titleError = validateJobTitle(jobTitle);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return setError("Escolha a pessoa que será incluída.");
    if (titleError) return;
    setError(null);
    add.mutate(
      { companyId: current.company_id, userId, role, jobTitle },
      {
        onSuccess: () => onOpenChange(false),
        onError: (err) => setError(memberErrorMessage(err)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1">
            <DialogTitle>Incluir membro</DialogTitle>
            <DialogDescription>
              Aparecem aqui as pessoas que já têm acesso a {current.company_name} no Lion Systems e ainda não usam o CRM.
            </DialogDescription>
          </div>

          {addable.isPending ? (
            <p className="py-6 text-center"><Spinner label="Buscando pessoas" /></p>
          ) : addable.error ? (
            <ErrorState title="Não foi possível buscar as pessoas" description={addable.error.message}>
              <Button type="button" variant="secondary" onClick={() => addable.refetch()}>Tentar de novo</Button>
            </ErrorState>
          ) : users.length === 0 ? (
            <p role="status" className="rounded-xl border border-dashed border-border bg-muted/50 px-4 py-6 text-center text-sm text-muted-foreground">
              Ninguém disponível para incluir. Todos que têm acesso à empresa já são membros. Para incluir uma pessoa nova, ela precisa
              primeiro ter acesso à empresa no Lion Systems.
            </p>
          ) : (
            <>
              <FormField label="Pessoa" htmlFor="add-user" error={error && !userId ? error : null}>
                <Select id="add-user" value={userId} aria-invalid={Boolean(error && !userId)}
                  onChange={(e) => { setUserId(e.currentTarget.value); setError(null); }}>
                  <option value="">Escolha uma pessoa</option>
                  {users.map((u) => (
                    <option key={u.user_id} value={u.user_id}>
                      {u.full_name?.trim() || u.email || "Sem nome"}{u.full_name && u.email ? ` (${u.email})` : ""}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Cargo comercial" htmlFor="add-role"
                hint="Administrador gerencia membros e regras do funil. Vendedor trabalha nas oportunidades.">
                <Select id="add-role" value={role} onChange={(e) => setRole(e.currentTarget.value as CommercialRole)}>
                  {ROLE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              </FormField>
              <FormField label="Cargo (opcional)" htmlFor="add-title" error={titleError} hint="Ex.: Consultor de vendas, Gerente comercial.">
                <Input id="add-title" maxLength={JOB_TITLE_MAX + 20} value={jobTitle} aria-invalid={Boolean(titleError)}
                  onChange={(e) => setJobTitle(e.currentTarget.value)} />
              </FormField>
              {error && userId ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{error}</p> : null}
            </>
          )}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={add.isPending || users.length === 0}>{add.isPending ? "Incluindo…" : "Incluir membro"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
