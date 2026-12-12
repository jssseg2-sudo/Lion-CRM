-- =====================================================================
-- Lion CRM · Migration 010 — e-mail do diretório só para administradores
-- =====================================================================
-- Achado do QA da Fase 05 (médio): crm.company_directory() entregava o e-mail
-- de todos os membros a quem fosse vendedor, chamando a API direto. A regra da
-- fase é "vendedor não vê e-mail" (mesma de crm.list_company_members).
--
-- Recria a função com a MESMA assinatura e as MESMAS colunas (o frontend não
-- muda): o e-mail só vem preenchido para administrador comercial da empresa;
-- para vendedor vem NULL. Nome, foto, cargo e situação continuam iguais.
-- A ordenação passa a usar só o nome para não revelar o e-mail por ordem.
--
-- CREATE OR REPLACE mantém os privilégios já concedidos (authenticated e
-- service_role); eles são reafirmados abaixo por segurança.
-- =====================================================================

CREATE OR REPLACE FUNCTION crm.company_directory(p_company_id uuid)
RETURNS TABLE (
  user_id         uuid,
  full_name       text,
  email           text,
  avatar_url      text,
  commercial_role text,
  job_title       text,
  is_active       boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.user_id,
         p.full_name,
         CASE WHEN crm.is_company_admin(p_company_id) THEN p.email END AS email,
         p.avatar_url,
         m.commercial_role,
         m.job_title,
         crm.is_active_member(m.company_id, m.user_id)
            AND COALESCE(p.is_blocked, false) = false
            AND p.deleted_at IS NULL AS is_active
    FROM crm.members m
    LEFT JOIN public.profiles p ON p.id = m.user_id
   WHERE m.company_id = p_company_id
     AND crm.is_company_member(p_company_id)
   ORDER BY lower(COALESCE(p.full_name, '')), m.user_id
$$;

REVOKE ALL ON FUNCTION crm.company_directory(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crm.company_directory(uuid) TO authenticated, service_role;
