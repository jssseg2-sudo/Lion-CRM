import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/components/feedback/toaster";
import { useCompany } from "@/core/auth/company-context";
import { LAST_ADMIN_MESSAGE } from "../domain/members";
import * as svc from "../services/members-service";
import type { AddMemberInput, UpdateMemberInput } from "../types";

export const memberKeys = {
  all: (companyId: string) => ["crm", "members", companyId] as const,
  list: (companyId: string) => ["crm", "members", companyId, "list"] as const,
  addable: (companyId: string) => ["crm", "members", companyId, "addable"] as const,
};

/** Mensagem em português para o erro do banco (regras de negócio têm texto próprio). */
export function memberErrorMessage(error: Error) {
  if (error instanceof svc.MembersError) {
    if (error.isLastAdmin) return LAST_ADMIN_MESSAGE;
    if (error.isAlreadyMember) return "Esse usuário já é membro. Procure por ele na lista e reative, se estiver inativo.";
    if (error.isNotLinked) return "Esse usuário não tem mais vínculo ativo com a empresa no Lion Systems, então não pode ser incluído.";
  }
  return error.message;
}

export function useMembers() {
  const { current } = useCompany();
  return useQuery({
    queryKey: memberKeys.list(current.company_id),
    queryFn: () => svc.fetchMembers(current.company_id),
    refetchOnWindowFocus: true,
  });
}

/** Só carrega quando a janela de inclusão está aberta (e só admin chama). */
export function useAddableUsers(enabled: boolean) {
  const { current } = useCompany();
  return useQuery({
    queryKey: memberKeys.addable(current.company_id),
    queryFn: () => svc.fetchAddableUsers(current.company_id),
    enabled,
    staleTime: 0,
  });
}

/** Depois de qualquer mudança: lista, candidatos, responsáveis do funil e o acesso do próprio usuário. */
function useRefreshAfterChange() {
  const { current } = useCompany();
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: memberKeys.all(current.company_id) });
    qc.invalidateQueries({ queryKey: ["crm", "pipeline", current.company_id, "directory"] });
    qc.invalidateQueries({ queryKey: ["crm", "memberships"] });
  };
}

export function useAddMember() {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: (input: Omit<AddMemberInput, "companyId"> & { companyId: string }) => svc.addMember(input),
    onSuccess: () => notify.success("Membro incluído"),
    onSettled: refresh,
  });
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
