-- =====================================================================
-- Lion CRM · Migration 009 · Membros e configurações do funil (Fase 05)
-- ---------------------------------------------------------------------
-- O que esta migration faz (somente no schema crm):
--   1. crm.is_active_member(): passa a responder só sobre empresas de que
--      o chamador é membro (pendência da Fase 02.1). Chamadas sem usuário
--      logado (service_role / SQL Editor) continuam funcionando.
--   2. Gestão de membros: listar (nome e e-mail), listar usuários que podem
--      ser incluídos, incluir, editar cargo e ativar/desativar.
--   3. Regra no banco: nunca desativar, rebaixar ou excluir o último
--      administrador ativo da empresa (vale também para SQL direto).
--   4. crm.company_settings: dias para "parada" e etapas de "propostas
--      pendentes" por empresa (lê membro, edita admin).
-- Não altera tabelas do Lion Systems (public.*) nem auth.*.
-- Funções novas: SECURITY INVOKER quando o RLS basta (D15); SECURITY DEFINER
-- só onde é preciso ler public.profiles / public.user_companies.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. is_active_member só responde sobre a empresa do próprio chamador
-- ---------------------------------------------------------------------
-- Antes, qualquer usuário logado podia perguntar se alguém era membro de
-- qualquer empresa. Agora: usuário logado precisa ser membro da empresa;
-- sem usuário logado (auth.uid() nulo = service_role ou SQL Editor, que
-- não passam pelo papel authenticated) a função segue valendo, porque o
-- servidor de entrada de leads validará responsáveis por ela.
CREATE OR REPLACE FUNCTION crm.is_active_member(p_company_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (auth.uid() IS NULL OR crm.is_company_member(p_company_id))
     AND EXISTS (
       SELECT 1
       FROM crm.members m
       JOIN public.user_companies uc
         ON uc.user_id = m.user_id AND uc.company_id = m.company_id AND uc.is_active IS TRUE
       WHERE m.company_id = p_company_id
         AND m.user_id = p_user_id
         AND m.is_active
     )
$$;

-- ---------------------------------------------------------------------
-- 2. Validação de membros: cargo normalizado e vínculo só ao incluir/reativar
-- ---------------------------------------------------------------------
-- Mudanças em relação à migration 001:
--   * job_title é aparado (espaços) e vazio vira NULL;
--   * o vínculo em public.user_companies é exigido ao INCLUIR e ao REATIVAR.
--     Antes valia em todo UPDATE, o que impedia desativar um membro cujo
--     vínculo foi removido no Lion Systems.
CREATE OR REPLACE FUNCTION crm.tg_validate_member()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'user_id de um membro não pode ser alterado' USING ERRCODE = '42501';
  END IF;

  NEW.job_title := NULLIF(btrim(NEW.job_title), '');

  IF TG_OP = 'INSERT' OR (NEW.is_active AND NOT OLD.is_active) THEN
    IF NOT EXISTS (SELECT 1 FROM public.companies c WHERE c.id = NEW.company_id) THEN
      RAISE EXCEPTION 'Empresa % não existe', NEW.company_id USING ERRCODE = '23503';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.user_companies uc
      WHERE uc.user_id = NEW.user_id AND uc.company_id = NEW.company_id
    ) THEN
      RAISE EXCEPTION 'O usuário precisa estar vinculado à empresa no cadastro compartilhado (user_companies)'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 3. Último administrador ativo não pode sair
-- ---------------------------------------------------------------------
-- "Administrador efetivo" = admin comercial ativo, com vínculo ativo em
-- user_companies e perfil não bloqueado (os mesmos critérios do acesso).
-- Se o administrador que está saindo é efetivo e não sobra outro efetivo,
-- a operação é recusada (erro PT409, dica last_admin). O bloqueio por
-- empresa evita que dois administradores se removam ao mesmo tempo.
-- Vale para qualquer origem (tela, API, SQL direto, service_role).
CREATE OR REPLACE FUNCTION crm.tg_protect_last_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sai         integer;
  v_outros      integer;
BEGIN
  -- Só interessa quando um administrador ativo deixa de ser administrador ativo.
  IF OLD.commercial_role <> 'admin' OR NOT OLD.is_active THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.commercial_role = 'admin' AND NEW.is_active THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('crm.admins:' || OLD.company_id::text, 0));

  SELECT count(*) FILTER (WHERE m.user_id = OLD.user_id),
         count(*) FILTER (WHERE m.user_id <> OLD.user_id)
    INTO v_sai, v_outros
    FROM crm.members m
    JOIN public.user_companies uc
      ON uc.user_id = m.user_id AND uc.company_id = m.company_id AND uc.is_active IS TRUE
    JOIN public.profiles p
      ON p.id = m.user_id AND COALESCE(p.is_blocked, false) = false AND p.deleted_at IS NULL
   WHERE m.company_id = OLD.company_id
     AND m.commercial_role = 'admin'
     AND m.is_active;

  IF v_sai > 0 AND v_outros = 0 THEN
    RAISE EXCEPTION 'A empresa precisa de pelo menos um administrador ativo. Promova outro membro antes de desativar ou rebaixar este.'
      USING ERRCODE = 'PT409', HINT = 'last_admin';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER members_protect_last_admin
  BEFORE UPDATE OR DELETE ON crm.members
  FOR EACH ROW EXECUTE FUNCTION crm.tg_protect_last_admin();

-- ---------------------------------------------------------------------
-- 4. Listar membros da empresa (nome e e-mail, sem abrir public.profiles)
-- ---------------------------------------------------------------------
-- Qualquer membro ativo da empresa lê a lista (vendedor em modo leitura),
-- mas o e-mail só vai para administradores (vendedor recebe NULL).
--   is_active  = situação gravada em crm.members (é o que o admin altera)
--   has_access = acesso de fato (is_active + vínculo ativo + perfil liberado)
CREATE OR REPLACE FUNCTION crm.list_company_members(p_company_id uuid)
RETURNS TABLE (
  member_id       uuid,
  user_id         uuid,
  full_name       text,
  email           text,
  commercial_role text,
  job_title       text,
  is_active       boolean,
  has_access      boolean,
  created_at      timestamptz,
  updated_at      timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.id,
         m.user_id,
         p.full_name,
         CASE WHEN crm.is_company_admin(p_company_id) THEN p.email END,
         m.commercial_role,
         m.job_title,
         m.is_active,
         m.is_active
           AND EXISTS (SELECT 1 FROM public.user_companies uc
                        WHERE uc.user_id = m.user_id AND uc.company_id = m.company_id AND uc.is_active IS TRUE)
           AND COALESCE(p.is_blocked, false) = false
           AND p.deleted_at IS NULL,
         m.created_at,
         m.updated_at
    FROM crm.members m
    LEFT JOIN public.profiles p ON p.id = m.user_id
   WHERE m.company_id = p_company_id
     AND crm.is_company_member(p_company_id)
   ORDER BY m.is_active DESC, lower(COALESCE(p.full_name, p.email, ''))
$$;

-- ---------------------------------------------------------------------
-- 5. Usuários que podem ser incluídos (vínculo ativo e ainda não são membros)
-- ---------------------------------------------------------------------
-- Só administrador. Devolve o mínimo para escolher a pessoa: id, nome e e-mail.
CREATE OR REPLACE FUNCTION crm.list_addable_users(p_company_id uuid)
RETURNS TABLE (
  user_id   uuid,
  full_name text,
  email     text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT crm.is_company_admin(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores comerciais da empresa podem ver quem pode ser incluído'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT uc.user_id, p.full_name, p.email
    FROM public.user_companies uc
    JOIN public.profiles p ON p.id = uc.user_id
   WHERE uc.company_id = p_company_id
     AND uc.is_active IS TRUE
     AND COALESCE(p.is_blocked, false) = false
     AND p.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM crm.members m WHERE m.company_id = uc.company_id AND m.user_id = uc.user_id)
   ORDER BY lower(COALESCE(p.full_name, p.email, ''))
   LIMIT 500;
END;
$$;

-- ---------------------------------------------------------------------
-- 6. Incluir, editar e ativar/desativar
-- ---------------------------------------------------------------------
-- Incluir: o usuário precisa ter vínculo ativo na empresa e perfil liberado.
-- Quem já é membro (mesmo inativo) não é incluído de novo: reative-o.
CREATE OR REPLACE FUNCTION crm.add_member(
  p_company_id      uuid,
  p_user_id         uuid,
  p_commercial_role text,
  p_job_title       text DEFAULT NULL
)
RETURNS crm.members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_member crm.members;
BEGIN
  IF NOT crm.is_company_admin(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores comerciais da empresa podem incluir membros'
      USING ERRCODE = '42501';
  END IF;
  IF p_commercial_role IS NULL OR p_commercial_role NOT IN ('admin', 'seller') THEN
    RAISE EXCEPTION 'Cargo comercial inválido (use admin ou seller)' USING ERRCODE = '23514';
  END IF;
  IF p_job_title IS NOT NULL AND length(btrim(p_job_title)) > 120 THEN
    RAISE EXCEPTION 'O cargo pode ter no máximo 120 caracteres' USING ERRCODE = '23514';
  END IF;
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Informe o usuário' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM crm.members m WHERE m.company_id = p_company_id AND m.user_id = p_user_id) THEN
    RAISE EXCEPTION 'Este usuário já é membro da empresa. Se estiver inativo, reative-o.'
      USING ERRCODE = '23505', HINT = 'already_member';
  END IF;
  IF NOT EXISTS (
    SELECT 1
      FROM public.user_companies uc
      JOIN public.profiles p ON p.id = uc.user_id
     WHERE uc.company_id = p_company_id AND uc.user_id = p_user_id
       AND uc.is_active IS TRUE
       AND COALESCE(p.is_blocked, false) = false
       AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Este usuário não tem vínculo ativo com a empresa'
      USING ERRCODE = '23514', HINT = 'not_linked';
  END IF;

  INSERT INTO crm.members (company_id, user_id, commercial_role, job_title, is_active)
  VALUES (p_company_id, p_user_id, p_commercial_role, p_job_title, true)
  RETURNING * INTO v_member;
  RETURN v_member;
END;
$$;

-- Editar cargo comercial e cargo (job_title; NULL ou vazio limpa o cargo).
-- INVOKER: o RLS (só admin altera crm.members) e o gatilho do último admin valem.
CREATE OR REPLACE FUNCTION crm.update_member(
  p_company_id      uuid,
  p_user_id         uuid,
  p_commercial_role text,
  p_job_title       text DEFAULT NULL
)
RETURNS crm.members
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_member crm.members;
BEGIN
  IF NOT crm.is_company_admin(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores comerciais da empresa podem editar membros'
      USING ERRCODE = '42501';
  END IF;
  IF p_commercial_role IS NULL OR p_commercial_role NOT IN ('admin', 'seller') THEN
    RAISE EXCEPTION 'Cargo comercial inválido (use admin ou seller)' USING ERRCODE = '23514';
  END IF;
  IF p_job_title IS NOT NULL AND length(btrim(p_job_title)) > 120 THEN
    RAISE EXCEPTION 'O cargo pode ter no máximo 120 caracteres' USING ERRCODE = '23514';
  END IF;

  UPDATE crm.members
     SET commercial_role = p_commercial_role,
         job_title = p_job_title
   WHERE company_id = p_company_id AND user_id = p_user_id
  RETURNING * INTO v_member;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membro não encontrado' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_member;
END;
$$;

-- Ativar / desativar. Desativar o último administrador é recusado pelo gatilho.
CREATE OR REPLACE FUNCTION crm.set_member_active(
  p_company_id uuid,
  p_user_id    uuid,
  p_is_active  boolean
)
RETURNS crm.members
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_member crm.members;
BEGIN
  IF NOT crm.is_company_admin(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores comerciais da empresa podem ativar ou desativar membros'
      USING ERRCODE = '42501';
  END IF;
  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Informe se o membro fica ativo ou inativo' USING ERRCODE = '23514';
  END IF;

  UPDATE crm.members
     SET is_active = p_is_active
   WHERE company_id = p_company_id AND user_id = p_user_id
  RETURNING * INTO v_member;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membro não encontrado' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_member;
END;
$$;

-- ---------------------------------------------------------------------
-- 7. Configurações do funil por empresa
-- ---------------------------------------------------------------------
-- Uma linha por empresa. Sem linha = padrões do app (7 dias e as etapas
-- proposal_drafting + proposal_sent, decisão D16). O funil lê daqui.
CREATE TABLE crm.company_settings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id          uuid NOT NULL,
  stalled_days        integer NOT NULL DEFAULT 7 CHECK (stalled_days BETWEEN 1 AND 365),
  proposal_stage_keys text[] NOT NULL DEFAULT ARRAY['proposal_drafting', 'proposal_sent']
                      CHECK (cardinality(proposal_stage_keys) <= 20),
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  -- A restrição única também é o índice por company_id.
  CONSTRAINT company_settings_company_key UNIQUE (company_id)
);
COMMENT ON TABLE crm.company_settings IS
  'Regras do funil por empresa: dias para "parada" e stage_keys das etapas de "propostas pendentes". Sem linha, vale o padrão do app.';
COMMENT ON COLUMN crm.company_settings.proposal_stage_keys IS
  'stage_key das etapas abertas que contam como proposta pendente (ex.: proposal_drafting, proposal_sent).';

-- Valida as chaves de etapa, remove repetidas e registra quem alterou.
CREATE OR REPLACE FUNCTION crm.tg_validate_company_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_key text;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.proposal_stage_keys IS DISTINCT FROM OLD.proposal_stage_keys THEN
    IF NEW.proposal_stage_keys IS NULL OR array_position(NEW.proposal_stage_keys, NULL) IS NOT NULL THEN
      RAISE EXCEPTION 'Etapa inválida na lista de propostas pendentes' USING ERRCODE = '23514';
    END IF;
    NEW.proposal_stage_keys := ARRAY(SELECT DISTINCT k FROM unnest(NEW.proposal_stage_keys) AS k ORDER BY k);
    FOREACH v_key IN ARRAY NEW.proposal_stage_keys LOOP
      IF NOT EXISTS (
        SELECT 1 FROM crm.pipeline_stages s
         WHERE s.company_id = NEW.company_id AND s.stage_key = v_key AND s.stage_type = 'open'
      ) THEN
        RAISE EXCEPTION 'A etapa "%" não existe ou não é uma etapa aberta do funil desta empresa', v_key
          USING ERRCODE = '23514', HINT = 'invalid_stage_key';
      END IF;
    END LOOP;
  END IF;
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

CREATE TRIGGER company_settings_validate BEFORE INSERT OR UPDATE ON crm.company_settings
  FOR EACH ROW EXECUTE FUNCTION crm.tg_validate_company_settings();
CREATE TRIGGER company_settings_lock_company BEFORE UPDATE ON crm.company_settings
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER company_settings_updated_at BEFORE UPDATE ON crm.company_settings
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
CREATE TRIGGER company_settings_audit AFTER INSERT OR UPDATE OR DELETE ON crm.company_settings
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('company_settings');

ALTER TABLE crm.company_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY company_settings_select ON crm.company_settings FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY company_settings_insert ON crm.company_settings FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_admin(company_id));
CREATE POLICY company_settings_update ON crm.company_settings FOR UPDATE TO authenticated
  USING (crm.is_company_admin(company_id)) WITH CHECK (crm.is_company_admin(company_id));
CREATE POLICY company_settings_delete ON crm.company_settings FOR DELETE TO authenticated
  USING (crm.is_company_admin(company_id));

-- ---------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------
REVOKE ALL ON crm.company_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON crm.company_settings TO authenticated;
GRANT ALL ON crm.company_settings TO service_role;

REVOKE ALL ON FUNCTION
  crm.list_company_members(uuid),
  crm.list_addable_users(uuid),
  crm.add_member(uuid, uuid, text, text),
  crm.update_member(uuid, uuid, text, text),
  crm.set_member_active(uuid, uuid, boolean),
  crm.tg_protect_last_admin(),
  crm.tg_validate_company_settings()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  crm.list_company_members(uuid),
  crm.list_addable_users(uuid),
  crm.add_member(uuid, uuid, text, text),
  crm.update_member(uuid, uuid, text, text),
  crm.set_member_active(uuid, uuid, boolean)
TO authenticated;

GRANT EXECUTE ON FUNCTION
  crm.list_company_members(uuid),
  crm.list_addable_users(uuid),
  crm.add_member(uuid, uuid, text, text),
  crm.update_member(uuid, uuid, text, text),
  crm.set_member_active(uuid, uuid, boolean),
  crm.tg_protect_last_admin(),
  crm.tg_validate_company_settings()
TO service_role;

-- is_active_member e tg_validate_member mantêm os privilégios que já tinham
-- (CREATE OR REPLACE não altera as permissões da função).
