import { UserCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/field";
import { useCompany } from "@/core/auth/company-context";
import { FULL_NAME_MAX, JOB_TITLE_MAX, assignableRoles, roleLabel, validateJobTitle, validateNewMember } from "../domain/members";
import { useCreateMember } from "../hooks/use-members";
import type { CommercialRole, CreateMemberResult } from "../types";
import { ROLE_HINT } from "./role-hints";
import { TemporaryPassword } from "./temporary-password";

/**
 * "Novo membro". Quem abre desmonta a janela ao fechar, então a senha
 * provisória some junto com ela.
 */
export function NewMemberDialog({ onClose }: { onClose: () => void }) {
  const { current } = useCompany();
  const roles = assignableRoles(current.commercial_role);
  const create = useCreateMember();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<CommercialRole>("seller");
  const [jobTitle, setJobTitle] = useState("");
  const [result, setResult] = useState<(CreateMemberResult & { name: string }) | null>(null);
  const titleError = validateJobTitle(jobTitle);
  const showingPassword = result?.status === "created";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const input = { companyId: current.company_id, email, fullName, role, jobTitle };
    const problem = validateNewMember(input);
    if (problem) return create.setError(problem);
    const created = await create.run(input);
    if (created) setResult({ ...created, name: fullName.trim() });
  };

  // Fechar no meio da criação perderia a senha. Com a senha na tela, Esc e toque
  // fora não fecham: só o botão "Já anotei, fechar".
  return (
    <Dialog open disablePointerDismissal={create.pending || result !== null}
      onOpenChange={(open) => { if (!open && !create.pending && !showingPassword) onClose(); }}>
      <DialogContent hideClose={showingPassword}>
        {result?.status === "created" ? (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>Membro criado</DialogTitle>
              <DialogDescription><strong>{result.name}</strong> já pode entrar no CRM com o e-mail cadastrado e a senha abaixo.</DialogDescription>
            </div>
            <TemporaryPassword password={result.temporaryPassword} onDone={onClose} />
          </>
        ) : result ? (
          <>
            <div className="flex flex-col gap-1">
              <DialogTitle>Membro incluído</DialogTitle>
              <DialogDescription><strong>{result.name}</strong> agora faz parte da equipe.</DialogDescription>
            </div>
            <p role="status" className="flex items-start gap-2 rounded-xl border border-primary/30 bg-highlight/50 px-4 py-3 text-sm dark:border-accent/30">
              <UserCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
              Esse e-mail já tinha conta. A pessoa entra com a senha que já usa; nenhuma senha nova foi criada.
            </p>
            <DialogFooter><Button type="button" onClick={onClose}>Fechar</Button></DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1">
              <DialogTitle>Novo membro</DialogTitle>
              <DialogDescription>O sistema cria uma senha provisória para você entregar à pessoa.</DialogDescription>
            </div>
            <FormField label="Nome" htmlFor="new-name">
              <Input id="new-name" autoFocus autoComplete="off" maxLength={FULL_NAME_MAX} value={fullName}
                onChange={(e) => { setFullName(e.currentTarget.value); create.setError(null); }} />
            </FormField>
            <FormField label="E-mail" htmlFor="new-email">
              <Input id="new-email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email}
                onChange={(e) => { setEmail(e.currentTarget.value); create.setError(null); }} />
            </FormField>
            <FormField label="Cargo comercial" htmlFor="new-role" hint={ROLE_HINT[role]}>
              <Select id="new-role" value={role} onChange={(e) => setRole(e.currentTarget.value as CommercialRole)}>
                {roles.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
              </Select>
            </FormField>
            <FormField label="Cargo/função (opcional)" htmlFor="new-title" error={titleError} hint="Ex.: Consultor de vendas.">
              <Input id="new-title" maxLength={JOB_TITLE_MAX + 20} value={jobTitle} aria-invalid={Boolean(titleError)}
                onChange={(e) => setJobTitle(e.currentTarget.value)} />
            </FormField>
            {create.error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{create.error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={onClose} disabled={create.pending}>Cancelar</Button>
              <Button type="submit" disabled={create.pending}>{create.pending ? "Salvando…" : "Salvar"}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
