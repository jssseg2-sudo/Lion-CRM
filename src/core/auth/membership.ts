import { useQuery } from "@tanstack/react-query";
import { crmDb, requireSupabase } from "@/core/database/supabase";
import { isCommercialRole } from "@/core/shared/roles";
import type { CommercialMembership, SharedProfile } from "@/types/crm";
import { useAuth } from "./auth-provider";

type MembershipRow = {
  member_id: string;
  company_id: string;
  company_name: string | null;
  user_id: string;
  full_name: string;
  commercial_role: string;
  job_title: string | null;
  must_change_password: boolean;
};

/**
 * Associações comerciais ativas do usuário logado, pela função
 * crm.my_memberships(). Ela responde mesmo com troca de senha pendente
 * (must_change_password) e para quem não tem vínculo no Lion Systems.
 */
export async function fetchMemberships(userId: string): Promise<CommercialMembership[]> {
  const { data, error } = await crmDb().rpc("my_memberships");
  if (error) throw error;

  return ((data ?? []) as MembershipRow[])
    .filter((m) => m.user_id === userId)
    .flatMap((m) => {
      if (!isCommercialRole(m.commercial_role)) return [];
      return [{
        id: m.member_id,
        company_id: m.company_id,
        user_id: m.user_id,
        full_name: m.full_name,
        commercial_role: m.commercial_role,
        job_title: m.job_title,
        is_active: true,
        must_change_password: m.must_change_password,
        company_name: m.company_name ?? "Empresa",
      }];
    });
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
