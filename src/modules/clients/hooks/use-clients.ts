import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/components/feedback/toaster";
import { useCompany } from "@/core/auth/company-context";
import { duplicateQuery, type ClientPayload } from "../domain/client";
import * as svc from "../services/clients-service";

export const clientKeys = {
  all: (companyId: string) => ["crm", "clients", companyId] as const,
  list: (companyId: string, f: svc.ClientListFilters) => ["crm", "clients", companyId, "list", f] as const,
  detail: (companyId: string, id: string) => ["crm", "clients", companyId, "detail", id] as const,
  sources: (companyId: string) => ["crm", "clients", companyId, "sources"] as const,
  duplicates: (companyId: string, q: unknown, exclude: string | null) => ["crm", "clients", companyId, "duplicates", q, exclude] as const,
};

export function useCompanyId() {
  return useCompany().current.company_id;
}

export function useIsCommercialAdmin() {
  return useCompany().current.commercial_role === "admin";
}

export function useDebounced<T>(value: T, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export function useClients(filters: svc.ClientListFilters) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: clientKeys.list(companyId, filters),
    queryFn: () => svc.fetchClients(companyId, filters),
    placeholderData: keepPreviousData,
  });
}

export function useLeadSources() {
  const companyId = useCompanyId();
  return useQuery({ queryKey: clientKeys.sources(companyId), queryFn: () => svc.fetchLeadSources(companyId), staleTime: 5 * 60_000 });
}

/** Ficha: cliente, oportunidades, observações e histórico. */
export function useClientDetail(id: string) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: clientKeys.detail(companyId, id),
    enabled: id !== "",
    queryFn: async () => {
      const client = await svc.fetchClient(companyId, id);
      if (!client) return null;
      const [opportunities, notes] = await Promise.all([
        svc.fetchClientOpportunities(companyId, id),
        svc.fetchClientNotes(companyId, id),
      ]);
      const history = await svc.fetchClientHistory(companyId, id, opportunities.map((o) => o.id));
      return { client, opportunities, notes, history };
    },
  });
}

/** Duplicidades enquanto o usuário digita (debounce de 400 ms). */
export function useDuplicateCheck(payload: ClientPayload, excludeId: string | null, enabled: boolean) {
  const companyId = useCompanyId();
  const q = useDebounced(duplicateQuery(payload), 400);
  return useQuery({
    queryKey: clientKeys.duplicates(companyId, q, excludeId),
    queryFn: () => svc.findDuplicates(companyId, q!, excludeId),
    enabled: enabled && q !== null,
    staleTime: 10_000,
  });
}

/**
 * Clientes aparecem também no funil (nome, telefone, cidade nos cards), então
 * toda mudança invalida o prefixo comum ["crm"]: só as telas abertas recarregam.
 */
function useInvalidateClients() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["crm"] });
}

export function useSaveClient(id: string | null) {
  const companyId = useCompanyId();
  const invalidate = useInvalidateClients();
  return useMutation({
    mutationFn: (payload: ClientPayload) => (id ? svc.updateClient(id, payload) : svc.createClient(companyId, payload)),
    onSuccess: () => {
      notify.success(id ? "Cliente atualizado" : "Cliente cadastrado");
      invalidate();
    },
    onError: (error) => notify.error("Não foi possível salvar", error.message),
  });
}

export function useArchiveClient(id: string) {
  const invalidate = useInvalidateClients();
  return useMutation({
    mutationFn: (archived: boolean) => svc.setClientArchived(id, archived),
    onSuccess: (_, archived) => {
      notify.success(archived ? "Cliente arquivado" : "Cliente restaurado");
      invalidate();
    },
    onError: (error) => notify.error("Não foi possível concluir", error.message),
  });
}

export function useDeleteClient(id: string) {
  const invalidate = useInvalidateClients();
  return useMutation({
    mutationFn: () => svc.deleteClient(id),
    onSuccess: () => {
      notify.success("Cliente excluído");
      invalidate();
    },
    onError: (error) => notify.error("Não foi possível excluir", error.message),
  });
}

export function useAddClientNote(clientId: string) {
  const companyId = useCompanyId();
  const invalidate = useInvalidateClients();
  return useMutation({
    mutationFn: (body: string) => svc.addClientNote(companyId, clientId, body),
    onSuccess: () => {
      notify.success("Observação registrada");
      invalidate();
    },
    onError: (error) => notify.error("Não foi possível salvar", error.message),
  });
}

export function useRefreshClients() {
  return useInvalidateClients();
}

export function useDirectory() {
  const companyId = useCompanyId();
  return useQuery({ queryKey: [...clientKeys.all(companyId), "directory"], queryFn: () => svc.fetchDirectory(companyId), staleTime: 5 * 60_000 });
}
