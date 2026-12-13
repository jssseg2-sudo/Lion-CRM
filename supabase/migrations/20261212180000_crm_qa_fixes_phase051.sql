-- =====================================================================
-- Lion CRM · Migration 013 · Correções do QA da Fase 05.1
-- ---------------------------------------------------------------------
--   M1. Ao mudar o responsável do negócio (inclusive de ou para "sem
--       responsável"), todas as tarefas em aberto acompanham.
--   B3. Super administrador do Lion Systems nunca recebe senha provisória.
--   B4. Membro só entra pelas funções: sem INSERT direto em crm.members.
--   B5. must_change_password não é lido direto pela API.
--   B6. Conta com e-mail nunca confirmado não é vinculada.
-- Somente o schema crm muda. public.* e auth.* são apenas LIDOS.
-- =====================================================================

-- ---------------------------------------------------------------------
-- M1. Tarefas em aberto seguem o responsável do negócio
-- ---------------------------------------------------------------------
-- Sem responsável no negócio = tarefas sem responsável (só supervisor ou
-- acima enxerga, pela política activities_select).
CREATE OR REPLACE FUNCTION crm.tg_transfer_open_activities()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE crm.activities a
     SET owner_id = NEW.owner_id
   WHERE a.company_id = NEW.company_id
     AND a.opportunity_id = NEW.id
     AND a.completed_at IS NULL
     AND a.owner_id IS DISTINCT FROM NEW.owner_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER opportunities_transfer_activities ON crm.opportunities;
CREATE TRIGGER opportunities_transfer_activities AFTER UPDATE OF owner_id ON crm.opportunities
  FOR EACH ROW WHEN (NEW.owner_id IS DISTINCT FROM OLD.owner_id)
  EXECUTE FUNCTION crm.tg_transfer_open_activities();

-- ---------------------------------------------------------------------
-- B3. Senha provisória nunca para super administrador do Lion Systems
-- ---------------------------------------------------------------------
-- Olha as três marcas que o Lion Systems usa: a marca no login, a marca no
-- perfil e a lista de e-mails. to_jsonb e to_regclass evitam erro em base
-- que não tenha a coluna ou a tabela (caso do ambiente de desenvolvimento).
CREATE FUNCTION crm.account_is_super_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_listed boolean := false;
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users u
              WHERE u.id = p_user_id AND u.raw_app_meta_data ->> 'is_super_admin' = 'true') THEN
    RETURN true;
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles p
              WHERE p.id = p_user_id AND to_jsonb(p) ->> 'is_super_admin' = 'true') THEN
    RETURN true;
  END IF;
  IF to_regclass('public.super_admin_emails') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.super_admin_emails s
                              JOIN auth.users u ON lower(u.email) = lower(s.email)
                             WHERE u.id = $1)'
      INTO v_listed USING p_user_id;
  END IF;
  RETURN v_listed;
END;
$$;
REVOKE ALL ON FUNCTION crm.account_is_super_admin(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crm.account_is_super_admin(uuid) TO service_role;

CREATE OR REPLACE FUNCTION crm.account_allows_reset(p_company_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.member_accounts a WHERE a.user_id = p_user_id AND a.company_id = p_company_id)
     AND NOT EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.user_id = p_user_id)
     AND NOT EXISTS (SELECT 1 FROM crm.members m WHERE m.user_id = p_user_id AND m.company_id <> p_company_id)
     AND NOT crm.account_is_super_admin(p_user_id)
$$;

-- ---------------------------------------------------------------------
-- B4. Sem gravação direta de membro novo
-- ---------------------------------------------------------------------
-- add_member e register_member (usada pela função crm-members) são
-- SECURITY DEFINER e continuam funcionando.
REVOKE INSERT ON crm.members FROM authenticated;
DROP POLICY members_insert ON crm.members;

-- ---------------------------------------------------------------------
-- B5. must_change_password fora da leitura direta
-- ---------------------------------------------------------------------
-- A própria pessoa sabe por crm.my_memberships(); quem gerencia o membro,
-- por crm.list_company_members().
-- Atenção: coluna nova em crm.members precisa entrar nesta lista.
REVOKE SELECT ON crm.members FROM authenticated;
GRANT SELECT (id, company_id, user_id, commercial_role, job_title, is_active, full_name,
              created_by, created_at, updated_at)
  ON crm.members TO authenticated;

-- Estas duas devolvem a linha inteira, então passam a rodar como dono. As
-- conferências de cargo já estão dentro delas (atual e novo).
ALTER FUNCTION crm.update_member(uuid, uuid, text, text, text) SECURITY DEFINER;
ALTER FUNCTION crm.set_member_active(uuid, uuid, boolean) SECURITY DEFINER;

-- O histórico também não guarda a marca (supervisor lê o histórico).
CREATE FUNCTION crm.tg_audit_hide_password_flag()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.changes := NEW.changes - 'must_change_password';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION crm.tg_audit_hide_password_flag() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER audit_log_hide_password_flag BEFORE INSERT ON crm.audit_log
  FOR EACH ROW WHEN (NEW.entity_type = 'member')
  EXECUTE FUNCTION crm.tg_audit_hide_password_flag();

-- ---------------------------------------------------------------------
-- B6. Só vincula conta com e-mail confirmado
-- ---------------------------------------------------------------------
-- Sem isso, alguém poderia cadastrar antes o e-mail de um colega e ganhar o
-- acesso dele. Mesma função da migration 011, com a conferência a mais.
CREATE OR REPLACE FUNCTION crm.prepare_member_account(p_actor_id uuid, p_company_id uuid, p_email text, p_role text)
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
    IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_user_id AND u.email_confirmed_at IS NULL) THEN
      RAISE EXCEPTION 'Já existe um cadastro com este e-mail, mas ele nunca foi confirmado. A pessoa precisa confirmar o e-mail antes de entrar na equipe.'
        USING ERRCODE = 'PT409', HINT = 'email_not_confirmed';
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
