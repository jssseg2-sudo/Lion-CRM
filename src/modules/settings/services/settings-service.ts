/**
 * Acesso a dados de Configurações: listas da empresa, dados da empresa, logo e
 * "Minha conta". Quem pode o quê é conferido pelo banco (RLS e funções).
 */
import { updatePassword, MIN_PASSWORD_LENGTH } from "@/core/auth/auth-service";
import { crmDb, requireSupabase } from "@/core/database/supabase";
import { fail, PipelineError } from "@/modules/sales-pipeline/services/pipeline-service";
import type { CompanyProfile, CompanyProfileInput, ListItem, ListKind, LossReasonCategory, MyAccount } from "../types";

const LOGO_BUCKET = "crm-company-logos";
export const LOGO_MAX_BYTES = 1024 * 1024;
const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

const LIST_COLUMNS: Record<ListKind, string> = {
  lead_sources: "id, name, is_active",
  loss_reasons: "id, name, is_active, is_other, category",
  project_types: "id, name, is_active, is_other",
};

const NO_PERMISSION = "Você não tem permissão para esta ação.";

// --- Listas ------------------------------------------------------------------

export async function fetchListItems(kind: ListKind, companyId: string): Promise<ListItem[]> {
  const { data, error } = await crmDb().from(kind).select(LIST_COLUMNS[kind]).eq("company_id", companyId).order("name");
  if (error) fail(error);
  return (data ?? []) as unknown as ListItem[];
}

export async function createListItem(
  kind: ListKind, companyId: string, item: { name: string; category?: LossReasonCategory | null },
) {
  const { error } = await crmDb().from(kind).insert({ company_id: companyId, ...item });
  if (error) fail(error);
}

/** Renomear (muda o nome também nos negócios antigos), ativar, desativar ou trocar a categoria. */
export async function updateListItem(
  kind: ListKind, id: string, patch: { name?: string; is_active?: boolean; category?: LossReasonCategory | null },
) {
  const { data, error } = await crmDb().from(kind).update(patch).eq("id", id).select("id");
  if (error) fail(error);
  // Sem permissão o RLS não dá erro: só não altera nada.
  if (!data?.length) throw new PipelineError(NO_PERMISSION, "42501");
}

// --- Dados da empresa ----------------------------------------------------------

/** null = a empresa ainda não preencheu os dados. */
export async function fetchCompanyProfile(companyId: string): Promise<CompanyProfile | null> {
  const { data, error } = await crmDb().from("company_profiles").select("*").eq("company_id", companyId).maybeSingle();
  if (error) fail(error);
  return data as CompanyProfile | null;
}

async function upsertProfile(companyId: string, patch: Partial<CompanyProfileInput> & { logo_path?: string | null }) {
  const { data, error } = await crmDb()
    .from("company_profiles")
    .upsert({ ...patch, company_id: companyId }, { onConflict: "company_id" })
    .select("*")
    .single();
  if (error) fail(error);
  return data as CompanyProfile;
}

export function saveCompanyProfile(companyId: string, input: CompanyProfileInput) {
  return upsertProfile(companyId, input);
}

/** Link público e permanente da logo (o bucket é só para a marca). */
export function logoUrl(path: string | null): string | null {
  return path ? requireSupabase().storage.from(LOGO_BUCKET).getPublicUrl(path).data.publicUrl : null;
}

/** Envia com nome novo a cada troca (o navegador não mostra a logo antiga) e grava o caminho. */
export async function uploadLogo(companyId: string, file: File) {
  const extension = LOGO_TYPES[file.type];
  if (!extension) throw new PipelineError("Use uma imagem PNG, JPG ou WebP.", "23514", "invalid_logo");
  if (file.size > LOGO_MAX_BYTES) throw new PipelineError("A logo pode ter no máximo 1 MB.", "23514", "invalid_logo");
  const path = `${companyId}/logo-${Date.now()}.${extension}`;
  const { error } = await requireSupabase().storage.from(LOGO_BUCKET).upload(path, file, { contentType: file.type });
  if (error) {
    throw new PipelineError(/row-level security|unauthorized/i.test(error.message)
      ? NO_PERMISSION : "Não foi possível enviar a logo. Tente de novo.");
  }
  return upsertProfile(companyId, { logo_path: path });
}

/** Tira a logo da empresa. O arquivo continua no Storage (ninguém consegue listar a pasta). */
export function removeLogo(companyId: string) {
  return upsertProfile(companyId, { logo_path: null });
}

// --- Minha conta -----------------------------------------------------------------

export async function fetchMyAccount(companyId: string): Promise<MyAccount | null> {
  const { data, error } = await crmDb().rpc("my_account", { p_company_id: companyId });
  if (error) fail(error);
  return ((data ?? []) as MyAccount[])[0] ?? null;
}

export async function updateMyName(companyId: string, fullName: string) {
  const { error } = await crmDb().rpc("update_my_name", { p_company_id: companyId, p_full_name: fullName });
  if (error) fail(error);
}

/** Só para contas criadas pelo CRM; quem usa o Lion Systems troca a senha por lá. */
export async function changeMyPassword(companyId: string, password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new PipelineError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`, "23514", "weak_password");
  }
  const account = await fetchMyAccount(companyId);
  if (!account?.can_change_password) {
    throw new PipelineError("Sua senha é a mesma do Lion Systems: troque por lá.", "42501", "password_managed_elsewhere");
  }
  await updatePassword(password);
}
