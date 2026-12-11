import { requireSupabase } from "@/core/database/supabase";

/** Traduz mensagens do Supabase Auth para pt-BR sem expor detalhes internos. */
export function authErrorMessage(error: unknown): string {
  const msg = (error as { message?: string })?.message?.toLowerCase() ?? "";
  if (msg.includes("invalid login credentials")) return "E-mail ou senha incorretos.";
  if (msg.includes("email not confirmed")) return "Confirme seu e-mail antes de entrar.";
  if (msg.includes("rate limit") || msg.includes("too many")) return "Muitas tentativas. Aguarde alguns minutos.";
  if (msg.includes("password should be") || msg.includes("weak password")) return "A senha não atende aos requisitos mínimos.";
  if (msg.includes("same password") || msg.includes("different from the old")) return "A nova senha precisa ser diferente da atual.";
  if (msg.includes("failed to fetch") || msg.includes("network")) return "Sem conexão com o servidor. Verifique a internet.";
  return "Não foi possível concluir. Tente novamente.";
}

export const MIN_PASSWORD_LENGTH = 8;

export function validatePassword(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (password !== confirm) return "As senhas não conferem.";
  return null;
}

export async function signInWithPassword(email: string, password: string) {
  const { error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export async function signOut() {
  await requireSupabase().auth.signOut();
}

export async function requestPasswordReset(email: string) {
  const redirectTo = `${window.location.origin}/redefinir-senha`;
  const { error } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) throw error;
}

export async function updatePassword(password: string) {
  const { error } = await requireSupabase().auth.updateUser({ password });
  if (error) throw error;
}
