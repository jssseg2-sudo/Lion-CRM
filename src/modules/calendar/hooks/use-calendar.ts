import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { notify } from "@/components/feedback/toaster";
import { useCompany } from "@/core/auth/company-context";
import { ALL_PIPELINES } from "@/core/shared/pipelines";
import { fetchDirectory, fetchOpportunities, fetchPipelines, searchClients } from "@/modules/sales-pipeline";
import { errorText } from "../components/error-text";
import { MOBILE_QUERY, patchList } from "../components/view-logic";
import * as svc from "../services/calendar-service";
import type { ActivityEdit, CalendarActivity, NewCalendarActivity } from "../types";

/** Outras pessoas também marcam e concluem atividades: a tela se atualiza sozinha. */
const AUTO_REFRESH_MS = 60_000;

export const calendarKeys = {
  all: (companyId: string) => ["crm", "calendar", companyId] as const,
  items: (companyId: string) => ["crm", "calendar", companyId, "items"] as const,
};

function useCompanyId() {
  return useCompany().current.company_id;
}

export function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const update = () => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return mobile;
}

/** "Agora" atualizado a cada minuto (o que está atrasado muda com o tempo). */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function usePeriodActivities(from: string, to: string, ownerId: string | null) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...calendarKeys.items(companyId), "period", from, to, ownerId],
    queryFn: () => svc.fetchCalendarActivities({ companyId, from, to, ownerId }),
    refetchInterval: AUTO_REFRESH_MS,
    refetchOnWindowFocus: true,
  });
}

/** Atrasadas de antes do primeiro dia mostrado (só a Agenda usa). */
export function useOverdueActivities(before: string, ownerId: string | null, enabled: boolean) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...calendarKeys.items(companyId), "overdue", before, ownerId],
    queryFn: () => svc.fetchOverdueActivities({ companyId, before, ownerId }),
    enabled,
    refetchInterval: AUTO_REFRESH_MS,
    refetchOnWindowFocus: true,
  });
}

export function useTeam(enabled: boolean) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...calendarKeys.all(companyId), "team"],
    queryFn: async () => (await fetchDirectory(companyId)).filter((m) => !m.is_deleted),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useOpportunityOptions(enabled: boolean) {
  const companyId = useCompanyId();
  return useQuery({
    queryKey: [...calendarKeys.all(companyId), "opportunities"],
    // Cards de todos os funis, cada um com o nome do seu funil.
    queryFn: async () => {
      const [cards, funnels] = await Promise.all([fetchOpportunities(companyId, ALL_PIPELINES), fetchPipelines(companyId)]);
      const names = new Map(funnels.map((f) => [f.id, f.name]));
      return cards.map((card) => ({ ...card, pipeline_name: names.get(card.pipeline_id) ?? null }));
    },
    enabled,
    staleTime: 60_000,
  });
}

export function useClientOptions(query: string) {
  const companyId = useCompanyId();
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 300);
    return () => clearTimeout(timer);
  }, [query]);
  return useQuery({
    queryKey: [...calendarKeys.all(companyId), "clients", debounced],
    queryFn: () => searchClients(companyId, debounced),
    enabled: debounced.trim().length >= 2,
    staleTime: 10_000,
  });
}

/** Muda a atividade na tela antes da resposta; devolve como desfazer se o banco recusar. */
async function patchCached(qc: QueryClient, companyId: string, id: string, patch: Partial<CalendarActivity>) {
  const queryKey = calendarKeys.items(companyId);
  await qc.cancelQueries({ queryKey });
  const previous = qc.getQueriesData<CalendarActivity[]>({ queryKey });
  qc.setQueriesData<CalendarActivity[]>({ queryKey }, (list) => list && patchList(list, id, patch));
  return () => previous.forEach(([key, data]) => qc.setQueryData(key, data));
}

function useActivityMutation<T extends { id: string }>(
  run: (companyId: string, input: T) => Promise<unknown>,
  patch: (input: T) => Partial<CalendarActivity>,
  success: string,
) {
  const companyId = useCompanyId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => run(companyId, input),
    onMutate: async (input) => ({ undo: await patchCached(qc, companyId, input.id, patch(input)) }),
    onSuccess: () => notify.success(success),
    onError: (error, _input, context) => {
      context?.undo();
      notify.error("Não foi possível salvar", errorText(error));
    },
    // Prefixo ["crm"]: o funil e as fichas mostram as mesmas atividades. Sem devolver a promessa:
    // esperar a recarga (que sem internet tenta de novo) deixava o botão em "Salvando…" depois do aviso.
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["crm"] }); },
  });
}

export function useCompleteCalendarActivity() {
  return useActivityMutation<{ id: string }>(
    (companyId, { id }) => svc.completeCalendarActivity(companyId, id),
    () => ({ completed_at: new Date().toISOString() }),
    "Atividade concluída",
  );
}

export function useReopenCalendarActivity() {
  return useActivityMutation<{ id: string }>(
    (companyId, { id }) => svc.reopenCalendarActivity(companyId, id),
    () => ({ completed_at: null }),
    "Atividade reaberta",
  );
}

export function useRescheduleCalendarActivity() {
  return useActivityMutation<{ id: string; dueAt: string }>(
    (companyId, { id, dueAt }) => svc.rescheduleCalendarActivity(companyId, id, dueAt),
    ({ dueAt }) => ({ due_at: dueAt }),
    "Data alterada",
  );
}

export function useEditCalendarActivity() {
  return useActivityMutation<{ id: string; edit: Required<ActivityEdit> }>(
    (companyId, { id, edit }) => svc.editCalendarActivity(companyId, id, edit),
    ({ edit }) => ({ title: edit.title.trim(), activity_type: edit.type, description: edit.description?.trim() || null }),
    "Alterações salvas",
  );
}

export function useCreateCalendarActivity() {
  const companyId = useCompanyId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<NewCalendarActivity, "companyId">) => svc.createCalendarActivity({ ...input, companyId }),
    onSuccess: () => {
      notify.success("Atividade criada");
      qc.invalidateQueries({ queryKey: ["crm"] });
    },
    onError: (error) => notify.error("Não foi possível criar", errorText(error)),
  });
}
