import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/components/feedback/toaster";
import { useCompany } from "@/core/auth/company-context";
import * as svc from "../services/members-service";
import type { UpdateMemberInput } from "../types";
import { memberErrorMessage } from "./member-messages";

export { memberErrorMessage };

export const memberKeys = {
  all: (companyId: string) => ["crm", "members", companyId] as const,
  list: (companyId: string) => ["crm", "members", companyId, "list"] as const,
};

export function useMembers() {
  const { current } = useCompany();
  return useQuery({
    queryKey: memberKeys.list(current.company_id),
    queryFn: () => svc.fetchMembers(current.company_id),
    refetchOnWindowFocus: true,
  });
}

/** Depois de qualquer mudança: lista, responsáveis (funil e clientes) e o acesso do próprio usuário. */
function useRefreshAfterChange() {
  const { current } = useCompany();
  const qc = useQueryClient();
  return useCallback(() => {
    qc.invalidateQueries({ queryKey: memberKeys.all(current.company_id) });
    qc.invalidateQueries({ queryKey: ["crm", "pipeline", current.company_id, "directory"] });
    qc.invalidateQueries({ queryKey: ["crm", "clients", current.company_id, "directory"] });
    qc.invalidateQueries({ queryKey: ["crm", "memberships"] });
  }, [current.company_id, qc]);
}

/**
 * Criar membro e gerar senha devolvem uma senha provisória. De propósito NÃO
 * usam useMutation: o React Query guardaria a resposta no cache. O resultado
 * só volta para quem chamou, que o mantém no estado da janela até ela fechar.
 */
function useSecretAction<I, R>(action: (input: I) => Promise<R>) {
  const refresh = useRefreshAfterChange();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  const run = async (input: I): Promise<R | null> => {
    if (running.current) return null; // clique duplo
    running.current = true;
    setPending(true);
    setError(null);
    try {
      return await action(input);
    } catch (e) {
      setError(memberErrorMessage(e));
      return null;
    } finally {
      running.current = false;
      setPending(false);
      refresh();
    }
  };

  return { run, pending, error, setError };
}

export function useCreateMember() {
  return useSecretAction(svc.createMember);
}

export function useResetPassword() {
  return useSecretAction(svc.resetMemberPassword);
}

export function useUpdateMember() {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: (input: UpdateMemberInput) => svc.updateMember(input),
    onSuccess: () => notify.success("Alterações salvas"),
    onSettled: refresh,
  });
}

export function useSetMemberActive() {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: (args: { companyId: string; userId: string; isActive: boolean }) =>
      svc.setMemberActive(args.companyId, args.userId, args.isActive),
    onSuccess: (_row, args) => notify.success(args.isActive ? "Membro reativado" : "Membro desativado"),
    onSettled: refresh,
  });
}

/** Excluir de vez. Mexe em negócios, tarefas e relatórios: atualiza tudo do CRM. */
export function useDeleteMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { memberId: string; transferToUserId: string }) =>
      svc.deleteMember(args.memberId, args.transferToUserId),
    onSuccess: () => notify.success("Membro excluído"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["crm"] }),
  });
}
