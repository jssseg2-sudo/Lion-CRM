-- =====================================================================
-- Lion CRM · Migration 011 · Membros independentes (Fase 05.1)
-- ---------------------------------------------------------------------
-- O que muda (somente no schema crm):
--   1. Quatro cargos: admin, manager, supervisor, seller.
--   2. O nome do membro passa a ficar em crm.members.full_name.
--   3. O acesso deixa de exigir public.user_companies: vale o membro ativo.
--      Perfil bloqueado ou excluído no Lion Systems continua barrando.
--   4. Senha provisória: enquanto must_change_password estiver ligada, o
--      RLS nega os dados do CRM.
--   5. Gestão de membros por cargo: gerente só cuida de vendedor e
--      supervisor; admin cuida de todos.
-- public.* e auth.* são apenas LIDOS. Nenhuma senha é gravada no crm.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cargos, nome e troca obrigatória de senha
-- ---------------------------------------------------------------------
ALTER TABLE crm.members DROP CONSTRAINT members_commercial_role_check;
ALTER TABLE crm.members ADD CONSTRAINT members_commercial_role_check
  CHECK (commercial_role IN ('admin', 'manager', 'supervisor', 'seller'));
COMMENT ON TABLE crm.members IS
  'Membro do CRM: conta do Supabase Auth (user_id) numa empresa. Cargos: admin, manager, supervisor, seller.';

ALTER TABLE crm.members ADD COLUMN full_name text;
ALTER TABLE crm.members ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;

-- Nome dos membros atuais: copiado do perfil (só leitura em public).
UPDATE crm.members m
   SET full_name = COALESCE(NULLIF(btrim(left(btrim(p.full_name), 120)), ''),
                            NULLIF(left(split_part(p.email, '@', 1), 120), ''))
  FROM public.profiles p
 WHERE p.id = m.user_id;
UPDATE crm.members SET full_name = 'Sem nome' WHERE full_name IS NULL;

ALTER TABLE crm.members ALTER COLUMN full_name SET NOT NULL;
ALTER TABLE crm.members ADD CONSTRAINT members_full_name_check CHECK (length(full_name) BETWEEN 1 AND 120);

-- ---------------------------------------------------------------------
-- 2. Contas criadas pelo CRM (tabela interna, ninguém logado acessa)
-- ---------------------------------------------------------------------
-- Guarda a origem da conta e uma "impressão" (SHA-256) do hash que o Auth
-- tinha quando a senha provisória foi definida. A senha em si nunca passa
-- por aqui. A impressão só serve para saber se a pessoa trocou a senha.
-- De propósito: sem políticas, sem grants e sem histórico.
CREATE TABLE crm.member_accounts (
  user_id              uuid PRIMARY KEY,
  company_id           uuid NOT NULL,   -- empresa que criou a conta
  password_fingerprint text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE crm.member_accounts IS
  'Contas criadas pelo CRM. Só nelas é permitido gerar nova senha provisória. Acesso apenas por funções.';
CREATE INDEX member_accounts_company_idx ON crm.member_accounts (company_id);
CREATE TRIGGER member_accounts_updated_at BEFORE UPDATE ON crm.member_accounts
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
ALTER TABLE crm.member_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON crm.member_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON crm.member_accounts TO service_role;

-- ---------------------------------------------------------------------
-- 3. Funções de acesso
-- ---------------------------------------------------------------------
-- Conta bloqueada ou excluída no cadastro compartilhado (sem perfil = liberada).
CREATE FUNCTION crm.account_is_blocked(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
     WHERE p.id = p_user_id AND (COALESCE(p.is_blocked, false) OR p.deleted_at IS NOT NULL)
  )
$$;

-- Impressão do hash atual da senha no Auth (nunca a senha).
CREATE FUNCTION crm.password_fingerprint(p_user_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT encode(sha256(convert_to(COALESCE(u.encrypted_password, ''), 'UTF8')), 'hex')
    FROM auth.users u WHERE u.id = p_user_id
$$;

-- Nova senha provisória só em conta criada por esta empresa e que continue
-- sendo apenas dela. Conta do Lion Systems nunca: quem gerasse a senha
-- entraria no outro sistema no lugar da pessoa.
CREATE FUNCTION crm.account_allows_reset(p_company_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.member_accounts a WHERE a.user_id = p_user_id AND a.company_id = p_company_id)
     AND NOT EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.user_id = p_user_id)
     AND NOT EXISTS (SELECT 1 FROM crm.members m WHERE m.user_id = p_user_id AND m.company_id <> p_company_id)
$$;

-- Empresas em que o usuário logado pode operar: membro ativo, sem troca de
-- senha pendente e com a conta liberada.
CREATE OR REPLACE FUNCTION crm.active_company_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.company_id
    FROM crm.members m
   WHERE m.user_id = auth.uid()
     AND m.is_active
     AND NOT m.must_change_password
     AND NOT crm.account_is_blocked(m.user_id)
$$;

-- O usuário logado tem um dos cargos informados nesta empresa?
CREATE FUNCTION crm.has_role(p_company_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT crm.is_company_member(p_company_id)
     AND EXISTS (
       SELECT 1 FROM crm.members m
        WHERE m.company_id = p_company_id
          AND m.user_id = auth.uid()
          AND m.commercial_role = ANY (p_roles)
     )
$$;

-- Gerente ou administrador (configurações do funil e gestão de membros).
CREATE FUNCTION crm.is_company_manager(p_company_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT crm.has_role(p_company_id, ARRAY['admin', 'manager']) $$;

-- Quem manda em quem: admin em todos; gerente só em vendedor e supervisor.
CREATE FUNCTION crm.can_manage_role(p_company_id uuid, p_role text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT crm.has_role(p_company_id, ARRAY['admin'])
      OR (p_role IN ('supervisor', 'seller') AND crm.has_role(p_company_id, ARRAY['manager']))
$$;

-- Responsável válido: membro ativo da empresa (não depende mais de user_companies).
CREATE OR REPLACE FUNCTION crm.is_active_member(p_company_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT (auth.uid() IS NULL OR crm.is_company_member(p_company_id))
     AND EXISTS (
       SELECT 1 FROM crm.members m
        WHERE m.company_id = p_company_id AND m.user_id = p_user_id AND m.is_active
     )
$$;

-- ---------------------------------------------------------------------
-- 4. Validação de membros
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.tg_validate_member()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'user_id de um membro não pode ser alterado' USING ERRCODE = '42501';
  END IF;

  NEW.job_title := NULLIF(btrim(NEW.job_title), '');
  NEW.full_name := NULLIF(btrim(NEW.full_name), '');

  IF TG_OP = 'INSERT' OR (NEW.is_active AND NOT OLD.is_active) THEN
    IF NOT EXISTS (SELECT 1 FROM public.companies c WHERE c.id = NEW.company_id) THEN
      RAISE EXCEPTION 'Empresa % não existe', NEW.company_id USING ERRCODE = '23503';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = NEW.user_id) THEN
      RAISE EXCEPTION 'Usuário não existe' USING ERRCODE = '23503';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
    -- Sem nome informado: usa o do perfil, depois o começo do e-mail.
    IF NEW.full_name IS NULL THEN
      SELECT COALESCE(
               (SELECT NULLIF(btrim(left(btrim(p.full_name), 120)), '') FROM public.profiles p WHERE p.id = NEW.user_id),
               (SELECT NULLIF(left(split_part(u.email, '@', 1), 120), '') FROM auth.users u WHERE u.id = NEW.user_id),
               'Sem nome')
        INTO NEW.full_name;
    END IF;
  ELSIF NEW.full_name IS NULL THEN
    NEW.full_name := OLD.full_name;
  END IF;
  RETURN NEW;
END;
$$;

-- Último administrador: só conta quem consegue de fato entrar e administrar.
CREATE OR REPLACE FUNCTION crm.tg_protect_last_admin()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_sai    integer;
  v_outros integer;
BEGIN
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
   WHERE m.company_id = OLD.company_id
     AND m.commercial_role = 'admin'
     AND m.is_active
     AND NOT m.must_change_password
     AND NOT crm.account_is_blocked(m.user_id);

  IF v_sai > 0 AND v_outros = 0 THEN
    RAISE EXCEPTION 'A empresa precisa de pelo menos um administrador ativo. Promova outro membro antes de desativar ou rebaixar este.'
      USING ERRCODE = 'PT409', HINT = 'last_admin';
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

-- ---------------------------------------------------------------------
-- 5. RLS e privilégios de crm.members e das configurações do funil
-- ---------------------------------------------------------------------
-- A flag de senha e a autoria não podem ser escritas direto pela API.
REVOKE INSERT, UPDATE ON crm.members FROM authenticated;
GRANT INSERT (id, company_id, user_id, commercial_role, job_title, is_active, full_name)
  ON crm.members TO authenticated;
GRANT UPDATE (company_id, user_id, commercial_role, job_title, is_active, full_name)
  ON crm.members TO authenticated;

DROP POLICY members_insert ON crm.members;
DROP POLICY members_update ON crm.members;
CREATE POLICY members_insert ON crm.members FOR INSERT TO authenticated
  WITH CHECK (crm.can_manage_role(company_id, commercial_role));
CREATE POLICY members_update ON crm.members FOR UPDATE TO authenticated
  USING (crm.can_manage_role(company_id, commercial_role))
  WITH CHECK (crm.can_manage_role(company_id, commercial_role));
-- members_delete continua só para admin (o normal é desativar).

DROP POLICY pipeline_stages_write ON crm.pipeline_stages;
CREATE POLICY pipeline_stages_write ON crm.pipeline_stages FOR ALL TO authenticated
  USING (crm.is_company_manager(company_id)) WITH CHECK (crm.is_company_manager(company_id));

DROP POLICY lead_sources_write ON crm.lead_sources;
CREATE POLICY lead_sources_write ON crm.lead_sources FOR ALL TO authenticated
  USING (crm.is_company_manager(company_id)) WITH CHECK (crm.is_company_manager(company_id));

DROP POLICY company_settings_insert ON crm.company_settings;
DROP POLICY company_settings_update ON crm.company_settings;
DROP POLICY company_settings_delete ON crm.company_settings;
CREATE POLICY company_settings_insert ON crm.company_settings FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_manager(company_id));
CREATE POLICY company_settings_update ON crm.company_settings FOR UPDATE TO authenticated
  USING (crm.is_company_manager(company_id)) WITH CHECK (crm.is_company_manager(company_id));
CREATE POLICY company_settings_delete ON crm.company_settings FOR DELETE TO authenticated
  USING (crm.is_company_manager(company_id));

CREATE OR REPLACE FUNCTION crm.setup_company_defaults(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT crm.is_company_manager(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores e gerentes da empresa podem configurar o funil'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM crm.pipeline_stages WHERE company_id = p_company_id) THEN
    INSERT INTO crm.pipeline_stages (company_id, name, position, stage_type, stage_key) VALUES
      (p_company_id, 'Lead recebido',                 1, 'open', 'lead_received'),
      (p_company_id, 'Primeiro contato',              2, 'open', 'first_contact'),
      (p_company_id, 'Qualificação',                  3, 'open', 'qualification'),
      (p_company_id, 'Visita técnica / Levantamento', 4, 'open', 'technical_visit'),
      (p_company_id, 'Proposta em elaboração',        5, 'open', 'proposal_drafting'),
      (p_company_id, 'Proposta enviada',              6, 'open', 'proposal_sent'),
      (p_company_id, 'Negociação',                    7, 'open', 'negotiation'),
      (p_company_id, 'Venda ganha',                   8, 'won',  'won'),
      (p_company_id, 'Venda perdida',                 9, 'lost', 'lost');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM crm.lead_sources WHERE company_id = p_company_id) THEN
    INSERT INTO crm.lead_sources (company_id, name) VALUES
      (p_company_id, 'Indicação'),
      (p_company_id, 'WhatsApp'),
      (p_company_id, 'Instagram'),
      (p_company_id, 'Site'),
      (p_company_id, 'Google'),
      (p_company_id, 'Prospecção ativa'),
      (p_company_id, 'Outro');
  END IF;
END;
$$;

-- ---------------------------------------------------------------------
-- 6. Listas de membros (nome vem de crm.members)
-- ---------------------------------------------------------------------
DROP FUNCTION crm.list_company_members(uuid);
--   has_access         = ativo e conta liberada
--   email              = só para quem pode gerenciar aquele cargo
--   can_manage         = quem chama pode editar/desativar este membro
--   can_reset_password = quem chama pode gerar nova senha provisória
CREATE FUNCTION crm.list_company_members(p_company_id uuid)
RETURNS TABLE (
  member_id            uuid,
  user_id              uuid,
  full_name            text,
  email                text,
  commercial_role      text,
  job_title            text,
  is_active            boolean,
  has_access           boolean,
  created_at           timestamptz,
  updated_at           timestamptz,
  must_change_password boolean,
  can_manage           boolean,
  can_reset_password   boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id,
         m.user_id,
         m.full_name,
         CASE WHEN g.ok THEN u.email::text END,
         m.commercial_role,
         m.job_title,
         m.is_active,
         m.is_active AND NOT crm.account_is_blocked(m.user_id),
         m.created_at,
         m.updated_at,
         CASE WHEN g.ok THEN m.must_change_password END,
         g.ok,
         g.ok AND m.is_active AND m.user_id <> auth.uid() AND crm.account_allows_reset(m.company_id, m.user_id)
    FROM crm.members m
    CROSS JOIN LATERAL (SELECT crm.can_manage_role(m.company_id, m.commercial_role) AS ok) g
    LEFT JOIN auth.users u ON u.id = m.user_id
   WHERE m.company_id = p_company_id
     AND crm.is_company_member(p_company_id)
   ORDER BY m.is_active DESC, lower(m.full_name), m.id
$$;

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
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.user_id,
         m.full_name,
         CASE WHEN crm.is_company_admin(p_company_id) THEN u.email::text END,
         p.avatar_url,
         m.commercial_role,
         m.job_title,
         m.is_active AND NOT crm.account_is_blocked(m.user_id)
    FROM crm.members m
    LEFT JOIN public.profiles p ON p.id = m.user_id
    LEFT JOIN auth.users u ON u.id = m.user_id
   WHERE m.company_id = p_company_id
     AND crm.is_company_member(p_company_id)
   ORDER BY lower(m.full_name), m.user_id
$$;

-- Vínculos do usuário logado. Funciona mesmo com troca de senha pendente e
-- sem vínculo em user_companies (public.companies não seria legível).
CREATE FUNCTION crm.my_memberships()
RETURNS TABLE (
  member_id            uuid,
  company_id           uuid,
  company_name         text,
  user_id              uuid,
  full_name            text,
  commercial_role      text,
  job_title            text,
  must_change_password boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.company_id, c.name, m.user_id, m.full_name, m.commercial_role, m.job_title, m.must_change_password
    FROM crm.members m
    LEFT JOIN public.companies c ON c.id = m.company_id
   WHERE m.user_id = auth.uid()
     AND m.is_active
     AND NOT crm.account_is_blocked(m.user_id)
   ORDER BY c.name, m.company_id
$$;

-- ---------------------------------------------------------------------
-- 7. Incluir, editar e ativar/desativar (assinaturas compatíveis)
-- ---------------------------------------------------------------------
-- add_member continua só para quem já tem vínculo no Lion Systems.
-- Conta nova ou só com e-mail entra pela Edge Function crm-members.
CREATE OR REPLACE FUNCTION crm.add_member(
  p_company_id      uuid,
  p_user_id         uuid,
  p_commercial_role text,
  p_job_title       text DEFAULT NULL
)
RETURNS crm.members
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_member crm.members;
BEGIN
  IF NOT crm.is_company_manager(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores e gerentes da empresa podem incluir membros'
      USING ERRCODE = '42501';
  END IF;
  IF p_commercial_role IS NULL OR p_commercial_role NOT IN ('admin', 'manager', 'supervisor', 'seller') THEN
    RAISE EXCEPTION 'Cargo comercial inválido (use admin, manager, supervisor ou seller)' USING ERRCODE = '23514';
  END IF;
  IF NOT crm.can_manage_role(p_company_id, p_commercial_role) THEN
    RAISE EXCEPTION 'Gerentes só podem cadastrar e alterar vendedores e supervisores'
      USING ERRCODE = '42501', HINT = 'role_not_allowed';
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

DROP FUNCTION crm.update_member(uuid, uuid, text, text);
-- p_full_name é opcional (NULL mantém o nome atual).
CREATE FUNCTION crm.update_member(
  p_company_id      uuid,
  p_user_id         uuid,
  p_commercial_role text,
  p_job_title       text DEFAULT NULL,
  p_full_name       text DEFAULT NULL
)
RETURNS crm.members
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_member  crm.members;
  v_current text;
BEGIN
  IF NOT crm.is_company_manager(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores e gerentes da empresa podem editar membros'
      USING ERRCODE = '42501';
  END IF;
  IF p_commercial_role IS NULL OR p_commercial_role NOT IN ('admin', 'manager', 'supervisor', 'seller') THEN
    RAISE EXCEPTION 'Cargo comercial inválido (use admin, manager, supervisor ou seller)' USING ERRCODE = '23514';
  END IF;
  IF p_job_title IS NOT NULL AND length(btrim(p_job_title)) > 120 THEN
    RAISE EXCEPTION 'O cargo pode ter no máximo 120 caracteres' USING ERRCODE = '23514';
  END IF;
  IF p_full_name IS NOT NULL AND length(btrim(p_full_name)) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'O nome precisa ter de 2 a 120 caracteres' USING ERRCODE = '23514';
  END IF;

  SELECT m.commercial_role INTO v_current FROM crm.members m
   WHERE m.company_id = p_company_id AND m.user_id = p_user_id;
  IF v_current IS NULL THEN
    RAISE EXCEPTION 'Membro não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF NOT crm.can_manage_role(p_company_id, v_current) OR NOT crm.can_manage_role(p_company_id, p_commercial_role) THEN
    RAISE EXCEPTION 'Gerentes só podem cadastrar e alterar vendedores e supervisores'
      USING ERRCODE = '42501', HINT = 'role_not_allowed';
  END IF;

  UPDATE crm.members
     SET commercial_role = p_commercial_role,
         job_title = p_job_title,
         full_name = COALESCE(btrim(p_full_name), full_name)
   WHERE company_id = p_company_id AND user_id = p_user_id
  RETURNING * INTO v_member;
  RETURN v_member;
END;
$$;

CREATE OR REPLACE FUNCTION crm.set_member_active(
  p_company_id uuid,
  p_user_id    uuid,
  p_is_active  boolean
)
RETURNS crm.members
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_member  crm.members;
  v_current text;
BEGIN
  IF NOT crm.is_company_manager(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores e gerentes da empresa podem ativar ou desativar membros'
      USING ERRCODE = '42501';
  END IF;
  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Informe se o membro fica ativo ou inativo' USING ERRCODE = '23514';
  END IF;

  SELECT m.commercial_role INTO v_current FROM crm.members m
   WHERE m.company_id = p_company_id AND m.user_id = p_user_id;
  IF v_current IS NULL THEN
    RAISE EXCEPTION 'Membro não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF NOT crm.can_manage_role(p_company_id, v_current) THEN
    RAISE EXCEPTION 'Gerentes só podem cadastrar e alterar vendedores e supervisores'
      USING ERRCODE = '42501', HINT = 'role_not_allowed';
  END IF;

  UPDATE crm.members SET is_active = p_is_active
   WHERE company_id = p_company_id AND user_id = p_user_id
  RETURNING * INTO v_member;
  RETURN v_member;
END;
$$;

-- ---------------------------------------------------------------------
-- 8. Senha provisória
-- ---------------------------------------------------------------------
-- A própria pessoa chama depois de trocar a senha no Auth.
-- Devolve false quando não havia troca pendente.
CREATE FUNCTION crm.complete_password_change()
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid         uuid := auth.uid();
  v_fingerprint text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre no sistema para continuar' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM crm.members m WHERE m.user_id = v_uid AND m.must_change_password) THEN
    RETURN false;
  END IF;

  SELECT a.password_fingerprint INTO v_fingerprint
    FROM crm.member_accounts a WHERE a.user_id = v_uid FOR UPDATE;
  IF v_fingerprint IS NULL OR v_fingerprint = crm.password_fingerprint(v_uid) THEN
    RAISE EXCEPTION 'Troque a senha provisória antes de continuar'
      USING ERRCODE = 'PT409', HINT = 'password_unchanged';
  END IF;

  UPDATE crm.member_accounts SET password_fingerprint = NULL WHERE user_id = v_uid;
  UPDATE crm.members SET must_change_password = false WHERE user_id = v_uid AND must_change_password;
  RETURN true;
END;
$$;

-- ---------------------------------------------------------------------
-- 9. Funções da Edge Function crm-members (somente service_role)
-- ---------------------------------------------------------------------
-- p_actor_id é o usuário que a função já autenticou pelo token. Ele é posto
-- como "usuário logado" da transação para valerem as mesmas regras de cargo
-- e para o histórico registrar o autor.
CREATE FUNCTION crm.act_as(p_actor_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não identificado' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', p_actor_id::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', p_actor_id, 'role', 'authenticated')::text, true);
END;
$$;

-- Antes de criar ou vincular: confere cargo e e-mail. Devolve o id da conta
-- que já existe com esse e-mail, ou NULL quando é preciso criar.
CREATE FUNCTION crm.prepare_member_account(p_actor_id uuid, p_company_id uuid, p_email text, p_role text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_email    text := lower(btrim(p_email));
  v_user_id  uuid;
  v_reserved boolean := false;
BEGIN
  PERFORM crm.act_as(p_actor_id);
  IF p_role IS NULL OR p_role NOT IN ('admin', 'manager', 'supervisor', 'seller') THEN
    RAISE EXCEPTION 'Cargo comercial inválido (use admin, manager, supervisor ou seller)' USING ERRCODE = '23514';
  END IF;
  IF NOT crm.can_manage_role(p_company_id, p_role) THEN
    RAISE EXCEPTION 'Seu cargo não permite cadastrar este cargo' USING ERRCODE = '42501', HINT = 'role_not_allowed';
  END IF;

  SELECT u.id INTO v_user_id FROM auth.users u WHERE lower(u.email) = v_email LIMIT 1;

  IF v_user_id IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM crm.members m WHERE m.company_id = p_company_id AND m.user_id = v_user_id) THEN
      RAISE EXCEPTION 'Este e-mail já é de um membro da empresa. Se estiver inativo, reative-o.'
        USING ERRCODE = '23505', HINT = 'already_member';
    END IF;
    RETURN v_user_id;
  END IF;

  -- No Lion Systems, e-mail desta lista vira super administrador ao cadastrar.
  IF to_regclass('public.super_admin_emails') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.super_admin_emails WHERE lower(email) = $1)'
      INTO v_reserved USING v_email;
  END IF;
  IF v_reserved THEN
    RAISE EXCEPTION 'Este e-mail é reservado. O cadastro precisa ser feito no Lion Systems.'
      USING ERRCODE = '42501', HINT = 'reserved_email';
  END IF;
  RETURN NULL;
END;
$$;

-- Cria o membro. p_new_account = a função acabou de criar o login com senha
-- provisória (liga a troca obrigatória).
CREATE FUNCTION crm.register_member(
  p_actor_id    uuid,
  p_company_id  uuid,
  p_user_id     uuid,
  p_role        text,
  p_full_name   text,
  p_job_title   text,
  p_new_account boolean
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM crm.act_as(p_actor_id);
  IF NOT crm.can_manage_role(p_company_id, p_role) THEN
    RAISE EXCEPTION 'Seu cargo não permite cadastrar este cargo' USING ERRCODE = '42501', HINT = 'role_not_allowed';
  END IF;
  IF p_full_name IS NULL OR length(btrim(p_full_name)) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'O nome precisa ter de 2 a 120 caracteres' USING ERRCODE = '23514';
  END IF;
  IF p_job_title IS NOT NULL AND length(btrim(p_job_title)) > 120 THEN
    RAISE EXCEPTION 'O cargo pode ter no máximo 120 caracteres' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM crm.members m WHERE m.company_id = p_company_id AND m.user_id = p_user_id) THEN
    RAISE EXCEPTION 'Este e-mail já é de um membro da empresa. Se estiver inativo, reative-o.'
      USING ERRCODE = '23505', HINT = 'already_member';
  END IF;

  INSERT INTO crm.members (company_id, user_id, commercial_role, full_name, job_title, is_active, must_change_password)
  VALUES (p_company_id, p_user_id, p_role, p_full_name, p_job_title, true, COALESCE(p_new_account, false))
  RETURNING id INTO v_id;

  IF p_new_account THEN
    INSERT INTO crm.member_accounts (user_id, company_id, password_fingerprint)
    VALUES (p_user_id, p_company_id, crm.password_fingerprint(p_user_id));
  END IF;
  RETURN v_id;
END;
$$;

-- Antes de trocar a senha de um membro. Devolve o id da conta.
CREATE FUNCTION crm.prepare_password_reset(p_actor_id uuid, p_member_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_member crm.members;
BEGIN
  PERFORM crm.act_as(p_actor_id);
  SELECT * INTO v_member FROM crm.members m WHERE m.id = p_member_id;
  IF v_member.id IS NULL OR NOT crm.is_company_member(v_member.company_id) THEN
    RAISE EXCEPTION 'Membro não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF NOT crm.can_manage_role(v_member.company_id, v_member.commercial_role) THEN
    RAISE EXCEPTION 'Seu cargo não permite gerar senha para este membro'
      USING ERRCODE = '42501', HINT = 'role_not_allowed';
  END IF;
  IF v_member.user_id = p_actor_id THEN
    RAISE EXCEPTION 'Para a sua própria senha, use a troca de senha'
      USING ERRCODE = 'PT409', HINT = 'reset_not_allowed';
  END IF;
  IF NOT v_member.is_active THEN
    RAISE EXCEPTION 'Reative o membro antes de gerar uma senha' USING ERRCODE = 'PT409', HINT = 'member_inactive';
  END IF;
  IF NOT crm.account_allows_reset(v_member.company_id, v_member.user_id) THEN
    RAISE EXCEPTION 'Esta conta não foi criada pelo CRM (ou também é usada em outro lugar). A pessoa deve usar "Esqueci minha senha".'
      USING ERRCODE = 'PT409', HINT = 'reset_not_allowed';
  END IF;
  RETURN v_member.user_id;
END;
$$;

-- Depois de trocar a senha no Auth: liga a troca obrigatória.
CREATE FUNCTION crm.register_password_reset(p_actor_id uuid, p_member_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := crm.prepare_password_reset(p_actor_id, p_member_id);
  v_company uuid;
BEGIN
  SELECT m.company_id INTO v_company FROM crm.members m WHERE m.id = p_member_id;
  UPDATE crm.member_accounts
     SET password_fingerprint = crm.password_fingerprint(v_user_id)
   WHERE user_id = v_user_id;
  UPDATE crm.members SET must_change_password = true WHERE user_id = v_user_id;
  INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, actor_id)
  VALUES (v_company, 'member', p_member_id, 'password_reset', 'Nova senha provisória gerada', p_actor_id);
END;
$$;

-- ---------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  crm.account_is_blocked(uuid),
  crm.has_role(uuid, text[]),
  crm.is_company_manager(uuid),
  crm.can_manage_role(uuid, text),
  crm.list_company_members(uuid),
  crm.my_memberships(),
  crm.update_member(uuid, uuid, text, text, text),
  crm.password_fingerprint(uuid),
  crm.account_allows_reset(uuid, uuid),
  crm.complete_password_change(),
  crm.act_as(uuid),
  crm.prepare_member_account(uuid, uuid, text, text),
  crm.register_member(uuid, uuid, uuid, text, text, text, boolean),
  crm.prepare_password_reset(uuid, uuid),
  crm.register_password_reset(uuid, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  crm.has_role(uuid, text[]),
  crm.is_company_manager(uuid),
  crm.can_manage_role(uuid, text),
  crm.list_company_members(uuid),
  crm.my_memberships(),
  crm.update_member(uuid, uuid, text, text, text),
  crm.complete_password_change()
TO authenticated;

GRANT EXECUTE ON FUNCTION
  crm.account_is_blocked(uuid),
  crm.has_role(uuid, text[]),
  crm.is_company_manager(uuid),
  crm.can_manage_role(uuid, text),
  crm.list_company_members(uuid),
  crm.my_memberships(),
  crm.update_member(uuid, uuid, text, text, text),
  crm.complete_password_change(),
  crm.prepare_member_account(uuid, uuid, text, text),
  crm.register_member(uuid, uuid, uuid, text, text, text, boolean),
  crm.prepare_password_reset(uuid, uuid),
  crm.register_password_reset(uuid, uuid)
TO service_role;
