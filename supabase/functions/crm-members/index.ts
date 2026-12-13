/**
 * Ponto de entrada (Deno) da Edge Function crm-members. As regras estão em
 * handler.ts. A chave service_role vem do ambiente da própria função, que o
 * Supabase preenche sozinho: ela nunca vai para o app nem para o Git.
 */
import { createClient } from "npm:@supabase/supabase-js@2.105.4";
import { createHandler } from "./handler.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(
  createHandler({
    async getCallerId(token) {
      const { data, error } = await admin.auth.getUser(token);
      return error ? null : (data.user?.id ?? null);
    },
    async rpc(name, args) {
      const { data, error } = await admin.schema("crm").rpc(name, args);
      return { data, error };
    },
    async createUser({ email, password, fullName }) {
      // Sem company_id nos metadados: o Lion Systems não deve criar pedido de entrada.
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });
      return { userId: data.user?.id ?? null, error: error?.code };
    },
    async deleteUser(userId) {
      await admin.auth.admin.deleteUser(userId);
    },
    async setPassword(userId, password) {
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      return { error: error ? (error.code ?? "erro") : undefined };
    },
  }),
);
