import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/core/auth/company-context";
import * as svc from "../services/settings-service";
import type { CompanyProfileInput, ListKind, LossReasonCategory } from "../types";

export const settingsKeys = {
  list: (companyId: string, kind: ListKind) => ["crm", "settings", companyId, kind] as const,
  profile: (companyId: string) => ["crm", "settings", companyId, "profile"] as const,
  account: (companyId: string) => ["crm", "settings", companyId, "account"] as const,
};

/** Grava e recarrega tudo do CRM: nomes de lista e de pessoa aparecem em várias telas. */
function useSave<I>(action: (input: I) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: action, onSuccess: () => qc.invalidateQueries({ queryKey: ["crm"] }) });
}

export function useListItems(kind: ListKind) {
  const { current } = useCompany();
  return useQuery({
    queryKey: settingsKeys.list(current.company_id, kind),
    queryFn: () => svc.fetchListItems(kind, current.company_id),
  });
}

export function useCreateListItem(kind: ListKind) {
  const { current } = useCompany();
  return useSave((item: { name: string; category?: LossReasonCategory | null }) =>
    svc.createListItem(kind, current.company_id, item));
}

export function useUpdateListItem(kind: ListKind) {
  return useSave((input: { id: string; name?: string; is_active?: boolean; category?: LossReasonCategory | null }) => {
    const { id, ...patch } = input;
    return svc.updateListItem(kind, id, patch);
  });
}

export function useCompanyProfile() {
  const { current } = useCompany();
  return useQuery({
    queryKey: settingsKeys.profile(current.company_id),
    queryFn: () => svc.fetchCompanyProfile(current.company_id),
  });
}

export function useSaveCompanyProfile() {
  const { current } = useCompany();
  return useSave((input: CompanyProfileInput) => svc.saveCompanyProfile(current.company_id, input));
}

export function useUploadLogo() {
  const { current } = useCompany();
  return useSave((file: File) => svc.uploadLogo(current.company_id, file));
}

export function useRemoveLogo() {
  const { current } = useCompany();
  return useSave<void>(() => svc.removeLogo(current.company_id));
}

export function useMyAccount() {
  const { current } = useCompany();
  return useQuery({
    queryKey: settingsKeys.account(current.company_id),
    queryFn: () => svc.fetchMyAccount(current.company_id),
  });
}

export function useUpdateMyName() {
  const { current } = useCompany();
  return useSave((fullName: string) => svc.updateMyName(current.company_id, fullName));
}

export function useChangeMyPassword() {
  const { current } = useCompany();
  return useMutation({ mutationFn: (password: string) => svc.changeMyPassword(current.company_id, password) });
}
