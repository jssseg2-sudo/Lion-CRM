-- =====================================================================
-- Lion CRM · Migration 001 · Schema crm, funções de acesso e membros
-- ---------------------------------------------------------------------
-- Regras desta migration (valem para todas as do CRM):
--   * Só cria objetos dentro do schema crm.
--   * Não altera, não referencia por FK e não cria gatilhos em tabelas
--     do Lion-systems (public.*) nem em auth.*. As tabelas do
--     Lion-systems são apenas LIDAS por funções SECURITY DEFINER.
--   * Identidade é a do Supabase Auth (auth.users / public.profiles).
--     O CRM guarda só a associação comercial (crm.members).
-- =====================================================================

CREATE SCHEMA IF NOT EXISTS crm;
COMMENT ON SCHEMA crm IS 'Lion CRM: dados comerciais isolados do Lion-systems.';

-- Ninguém recebe nada por padrão. Os acessos são concedidos explicitamente.
REVOKE ALL ON SCHEMA crm FROM PUBLIC;
GRANT USAGE ON SCHEMA crm TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- Utilitários genéricos de gatilho
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.tg_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Impede que um registro troque de empresa depois de criado.
CREATE OR REPLACE FUNCTION crm.tg_lock_company()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'company_id não pode ser alterado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- Membros comerciais (associação, não identidade)
-- ---------------------------------------------------------------------
CREATE TABLE crm.members (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL,             -- public.companies.id (validado por gatilho, sem FK)
  user_id         uuid NOT NULL,             -- auth.users.id (validado por gatilho, sem FK)
  commercial_role text NOT NULL CHECK (commercial_role IN ('admin', 'seller')),
  job_title       text CHECK (job_title IS NULL OR length(job_title) <= 120),
  is_active       boolean NOT NULL DEFAULT true,
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT members_company_user_key UNIQUE (company_id, user_id)
);
COMMENT ON TABLE crm.members IS
  'Associação comercial de um usuário (auth.users) a uma empresa (public.companies). '
  'Cargos comerciais: admin e seller. Não há mapeamento automático a partir dos cargos do Lion-systems.';

CREATE INDEX members_user_idx ON crm.members (user_id) WHERE is_active;

-- ---------------------------------------------------------------------
-- Funções de acesso (usadas pelas políticas RLS)
-- ---------------------------------------------------------------------
-- Empresas em que o usuário logado pode operar no CRM. Exige ao mesmo tempo:
--   1. associação comercial ativa em crm.members;
--   2. vínculo ativo com a empresa em public.user_companies (Lion-systems);
--   3. perfil não bloqueado e não excluído em public.profiles.
CREATE OR REPLACE FUNCTION crm.active_company_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.company_id
  FROM crm.members m
  JOIN public.user_companies uc
    ON uc.user_id = m.user_id
   AND uc.company_id = m.company_id
   AND uc.is_active IS TRUE
  JOIN public.profiles p
    ON p.id = m.user_id
   AND COALESCE(p.is_blocked, false) = false
   AND p.deleted_at IS NULL
  WHERE m.user_id = auth.uid()
    AND m.is_active
$$;

CREATE OR REPLACE FUNCTION crm.is_company_member(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_company_id IN (SELECT crm.active_company_ids())
$$;

CREATE OR REPLACE FUNCTION crm.is_company_admin(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT crm.is_company_member(p_company_id)
     AND EXISTS (
       SELECT 1 FROM crm.members m
       WHERE m.company_id = p_company_id
         AND m.user_id = auth.uid()
         AND m.is_active
         AND m.commercial_role = 'admin'
     )
$$;

-- Verdadeiro se o usuário informado é membro comercial ativo da empresa
-- (usado para validar responsáveis de oportunidades e atividades).
CREATE OR REPLACE FUNCTION crm.is_active_member(p_company_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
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
-- Validação de crm.members (substitui FKs para não acoplar o Lion-systems)
-- ---------------------------------------------------------------------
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

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(auth.uid(), NEW.created_by);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER members_validate
  BEFORE INSERT OR UPDATE ON crm.members
  FOR EACH ROW EXECUTE FUNCTION crm.tg_validate_member();
CREATE TRIGGER members_lock_company
  BEFORE UPDATE ON crm.members
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER members_updated_at
  BEFORE UPDATE ON crm.members
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Primeiro administrador de uma empresa (somente service_role / SQL Editor)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.bootstrap_admin(p_company_id uuid, p_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO crm.members (company_id, user_id, commercial_role, is_active)
  VALUES (p_company_id, p_user_id, 'admin', true)
  ON CONFLICT (company_id, user_id)
  DO UPDATE SET commercial_role = 'admin', is_active = true
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
COMMENT ON FUNCTION crm.bootstrap_admin(uuid, uuid) IS
  'Cria ou reativa o primeiro administrador comercial de uma empresa. Executável apenas por service_role.';
