import { useQuery } from "@tanstack/react-query";
import { crmDb, requireSupabase } from "@/core/database/supabase";
import { isCommercialRole } from "@/core/shared/roles";
import type { CommercialMembership, SharedProfile } from "@/types/crm";
import { useAuth } from "./auth-provider";

/**
 * Associações comerciais ativas do usuário logado.
 * O RLS do schema crm já devolve só as empresas onde ele é membro ativo
 * (e com vínculo ativo e perfil liberado no cadastro compartilhado).
 */
export async function fetchMemberships(userId: string): Promise<CommercialMembership[]> {
  const { data: members, error } = await crmDb()
    .from("members")
    .select("id, company_id, user_id, commercial_role, job_title, is_active")
    .eq("user_id", userId)
    .eq("is_active", true);
  if (error) throw error;
  if (!members?.length) return [];

  const ids = members.map((m) => m.company_id as string);
  const { data: companies, error: companiesError } = await requireSupabase()
    .from("companies")
    .select("id, name")
    .in("id", ids);
  if (companiesError) throw companiesError;
  const names = new Map((companies ?? []).map((c) => [c.id as string, c.name as string]));

  return members
    .filter((m) => isCommercialRole(m.commercial_role))
    .map((m) => ({ ...(m as CommercialMembership), company_name: names.get(m.company_id as string) ?? "Empresa" }));
}

export async function fetchProfile(userId: string): Promise<SharedProfile | null> {
  const { data, error } = await requireSupabase()
    .from("profiles")
    .select("id, email, full_name, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data as SharedProfile) ?? null;
}

export function useMemberships() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["crm", "memberships", user?.id],
    queryFn: () => fetchMemberships(user!.id),
    enabled: Boolean(user),
  });
}

export function useProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["shared", "profile", user?.id],
    queryFn: () => fetchProfile(user!.id),
    enabled: Boolean(user),
  });
}
