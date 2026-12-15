import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Label, Select } from "@/components/ui/field";
import { memberDisplayName, receiverOptions, roleLabel } from "../domain/members";
import { memberErrorMessage, useDeleteMember } from "../hooks/use-members";
import type { CompanyMember } from "../types";

/**
 * Exclusão definitiva (só administrador): escolhe quem recebe os negócios e
 * confirma. Recusas do banco (ex.: quem recebe foi desativado) aparecem aqui.
 */
export function DeleteMemberDialog({ member, members, onClose }: {
  member: CompanyMember; members: CompanyMember[]; onClose: () => void;
}) {
  const remove = useDeleteMember();
  const [receiverId, setReceiverId] = useState("");
  const options = receiverOptions(members, member.user_id);
  const receiver = options.find((m) => m.user_id === receiverId);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiver || remove.isPending) return;
    remove.mutate({ memberId: member.member_id, transferToUserId: receiver.user_id }, { onSuccess: onClose });
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <DialogTitle>Excluir membro de vez</DialogTitle>
            <DialogDescription>
              <strong className="break-words">{memberDisplayName(member)}</strong> sai da equipe para sempre.{" "}
              <strong className="text-danger">Não dá para desfazer.</strong>
            </DialogDescription>
          </div>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
            <li>Os negócios, as tarefas em aberto e os papéis nos cards passam para quem você escolher.</li>
            <li>O histórico continua salvo, com o autor “Membro excluído”.</li>
            <li>O login criado só para o CRM também é apagado.</li>
          </ul>
          {member.is_active ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">Só quer bloquear o acesso? Use <strong>Desativar</strong>: dá para reativar depois.</p>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="delete-receiver">Quem recebe os negócios</Label>
            <Select id="delete-receiver" className="max-sm:h-11" value={receiver ? receiverId : ""} disabled={remove.isPending}
              onChange={(e) => { setReceiverId(e.currentTarget.value); remove.reset(); }}>
              <option value="">Escolha a pessoa</option>
              {options.map((m) => <option key={m.user_id} value={m.user_id}>{memberDisplayName(m)} ({roleLabel(m.commercial_role)})</option>)}
            </Select>
          </div>
          {remove.error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger">{memberErrorMessage(remove.error)}</p> : null}
          <DialogFooter>
            {/* Depois de enviado não há o que cancelar: o botão só fecha a janela. */}
            <Button type="button" variant="secondary" className="max-sm:h-11" onClick={onClose}>{remove.isPending ? "Fechar" : "Cancelar"}</Button>
            <Button type="submit" variant="danger" className="max-sm:h-11" disabled={!receiver || remove.isPending}>
              {remove.isPending ? "Excluindo…" : "Excluir de vez"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
