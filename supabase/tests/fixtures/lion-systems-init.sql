-- ================================================================================================
-- LION SYSTEMS — SCRIPT DE INICIALIZAÇÃO UNIFICADO & IDEMPOTENTE
-- ================================================================================================
-- Cole esse conteúdo inteiro no SQL Editor do Supabase e clique em Run.

-- Habilitar extensão necessária para UUIDs e Criptografia de Senhas
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. TABELA DE COMPANHIAS (TENANTS)
CREATE TABLE IF NOT EXISTS public.companies (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  slug text,
  logo_url text,
  theme_color text DEFAULT '#000000',
  last_os_number integer DEFAULT 0,
  email_settings jsonb DEFAULT '{"welcome": true, "passwordChanged": true, "emailConfirmation": true, "taskAssigned": true, "newUserInCompany": true, "taskFinished": true, "taskApproved": true, "taskRejected": true, "newComment": true, "dailyDigest": true}'::jsonb,
  custom_fields_config jsonb DEFAULT '[
    { "key": "os_num",            "label": "Nº da OS",          "type": "text",          "enabled": true },
    { "key": "cliente",           "label": "Cliente",            "type": "text",          "enabled": true },
    { "key": "endereco",          "label": "Endereço",           "type": "text",          "enabled": true },
    { "key": "maps_link",         "label": "Link do Maps",       "type": "text",          "enabled": true },
    { "key": "quantidade_modulos","label": "Qtd. de Módulos",    "type": "number",        "unit": "unidades", "enabled": true },
    { "key": "duracao_obra",      "label": "Duração da Obra",    "type": "number",        "unit": "dias",     "enabled": true },
    { "key": "equipe",            "label": "Equipe no Local",    "type": "team_selector", "enabled": true },
    { "key": "equipe_extra",      "label": "Equipe Extra",       "type": "team_extra",    "enabled": true }
  ]'::jsonb,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  created_by uuid REFERENCES auth.users(id)
);

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS logo_url text;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS theme_color text DEFAULT '#000000';
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS last_os_number integer DEFAULT 0;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS email_settings jsonb DEFAULT '{"welcome": true, "passwordChanged": true, "emailConfirmation": true, "taskAssigned": true, "newUserInCompany": true, "taskFinished": true, "taskApproved": true, "taskRejected": true, "newComment": true, "dailyDigest": true}'::jsonb;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS custom_fields_config jsonb;

-- Atualizar empresas já criadas para possuir estrutura padrão de campos extras
UPDATE public.companies
SET custom_fields_config = '[
  { "key": "os_num",            "label": "Nº da OS",          "type": "text",          "enabled": true },
  { "key": "cliente",           "label": "Cliente",            "type": "text",          "enabled": true },
  { "key": "endereco",          "label": "Endereço",           "type": "text",          "enabled": true },
  { "key": "maps_link",         "label": "Link do Maps",       "type": "text",          "enabled": true },
  { "key": "quantidade_modulos","label": "Qtd. de Módulos",    "type": "number",        "unit": "unidades", "enabled": true },
  { "key": "duracao_obra",      "label": "Duração da Obra",    "type": "number",        "unit": "dias",     "enabled": true },
  { "key": "equipe",            "label": "Equipe no Local",    "type": "team_selector", "enabled": true },
  { "key": "equipe_extra",      "label": "Equipe Extra",       "type": "team_extra",    "enabled": true }
]'::jsonb
WHERE custom_fields_config IS NULL;

-- 2. TABELA DE PROFILES (Sincronizado automaticamente com auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text,
  phone text,
  avatar_url text,
  is_super_admin boolean DEFAULT false,
  is_blocked boolean DEFAULT false,
  welcome_email_sent boolean DEFAULT false,
  deleted_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_super_admin boolean DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_blocked boolean DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS welcome_email_sent boolean DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS must_change_password boolean DEFAULT false;

-- 3. TABELA DE GESTÃO DINÂMICA DE SUPER ADMINS
CREATE TABLE IF NOT EXISTS public.super_admin_emails (
    email       text        PRIMARY KEY,
    created_at  timestamptz DEFAULT timezone('utc', now())
);

INSERT INTO public.super_admin_emails (email)
VALUES ('jssseg2@gmail.com')
ON CONFLICT DO NOTHING;

-- 4. TABELA DE ASSOCIAÇÃO USUÁRIO E EMPRESA
CREATE TABLE IF NOT EXISTS public.user_companies (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) NOT NULL,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  role text NOT NULL DEFAULT 'viewer', -- Cargos disponíveis: 'admin', 'supervisor', 'marketing', 'technician', 'viewer'
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(user_id, company_id)
);

ALTER TABLE public.user_companies ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;

-- 5. MODELOS E CAMPOS DE CHECKLIST
CREATE TABLE IF NOT EXISTS public.checklist_templates (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  created_by uuid REFERENCES auth.users(id)
);

CREATE TABLE IF NOT EXISTS public.checklist_fields (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  template_id uuid REFERENCES public.checklist_templates(id) ON DELETE CASCADE NOT NULL,
  type text NOT NULL,
  label text NOT NULL,
  required boolean DEFAULT false,
  placeholder text,
  position integer NOT NULL,
  options_json jsonb,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6. EXECUÇÕES DE CHECKLIST (Com suporte completo de Retorno/Rework)
CREATE TABLE IF NOT EXISTS public.checklist_executions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  template_id uuid REFERENCES public.checklist_templates(id) ON DELETE RESTRICT NOT NULL,
  executed_by uuid REFERENCES auth.users(id) NOT NULL,
  assigned_to uuid REFERENCES auth.users(id),
  status text NOT NULL DEFAULT 'in_progress',
  priority text DEFAULT 'medium',
  due_date timestamp with time zone,
  location text,
  tags text[],
  os_num text,
  cliente text,
  endereco text,
  maps_link text,
  quantidade_modulos integer,
  duracao_obra integer,
  equipe text,
  equipe_extra jsonb,
  observacoes text,
  orientacoes_fotos text[],
  is_rework boolean DEFAULT false,
  rework_reason text,
  rework_parent_id uuid REFERENCES public.checklist_executions(id) ON DELETE SET NULL,
  started_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  finished_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS assigned_to uuid REFERENCES auth.users(id);
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS priority text DEFAULT 'medium';
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS due_date timestamp with time zone;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS location text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS tags text[];
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS os_num text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS cliente text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS endereco text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS maps_link text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS quantidade_modulos integer;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS duracao_obra integer;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS equipe text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS equipe_extra jsonb;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS observacoes text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS orientacoes_fotos text[];
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS is_rework boolean DEFAULT false;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS rework_reason text;
ALTER TABLE public.checklist_executions ADD COLUMN IF NOT EXISTS rework_parent_id uuid REFERENCES public.checklist_executions(id) ON DELETE SET NULL;

-- 7. TABELAS ADICIONAIS: RESPOSTAS, NOTIFICAÇÕES, CONVITES E COMENTÁRIOS
CREATE TABLE IF NOT EXISTS public.checklist_answers (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  execution_id uuid REFERENCES public.checklist_executions(id) ON DELETE CASCADE NOT NULL,
  field_id uuid REFERENCES public.checklist_fields(id) ON DELETE RESTRICT NOT NULL,
  answer text,
  photo_url text,
  signature_url text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(execution_id, field_id)
);

CREATE TABLE IF NOT EXISTS public.checklist_execution_logs (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  execution_id uuid REFERENCES public.checklist_executions(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id),
  action text NOT NULL,
  old_value text,
  new_value text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  user_id uuid REFERENCES auth.users(id) NOT NULL,
  title text NOT NULL,
  description text,
  type text NOT NULL,
  read boolean DEFAULT false,
  related_execution_id uuid REFERENCES public.checklist_executions(id) ON DELETE CASCADE,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.company_join_requests (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  requested_role text NOT NULL DEFAULT 'tecnico',
  expires_at timestamp with time zone NOT NULL DEFAULT (now() + interval '72 hours'),
  resolved_at timestamp with time zone,
  resolved_by uuid REFERENCES public.profiles(id),
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  UNIQUE(user_id, company_id)
);

CREATE TABLE IF NOT EXISTS public.execution_comments (
    id           uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
    execution_id uuid        REFERENCES public.checklist_executions(id) ON DELETE CASCADE NOT NULL,
    company_id   uuid        REFERENCES public.companies(id) NOT NULL,
    user_id      uuid        REFERENCES auth.users(id) NOT NULL,
    content      text        NOT NULL,
    created_at   timestamptz DEFAULT timezone('utc', now())
);

-- MÓDULO DE FINANCIAMENTOS (MVP)
CREATE TABLE IF NOT EXISTS public.financings (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  os_number text NOT NULL,
  client_name text,
  address text,
  bank text,
  bank_login text,
  installation_deadline text,
  status text DEFAULT 'Pendente' NOT NULL,
  notes text,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  created_by uuid REFERENCES auth.users(id)
);

-- 8. ASSINATURAS WEB PUSH (Para Celular e Notificações Push)
CREATE TABLE IF NOT EXISTS public.user_push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    device_info JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT unique_user_endpoint UNIQUE (user_id, endpoint)
);

ALTER TABLE public.user_push_subscriptions DROP CONSTRAINT IF EXISTS user_push_subscriptions_endpoint_key;
CREATE INDEX IF NOT EXISTS idx_user_push_subscriptions_user_id ON public.user_push_subscriptions(user_id);

-- 9. GESTÃO DE RATE LIMIT DE E-MAILS
CREATE TABLE IF NOT EXISTS public.email_rate_limit (
    id         uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
    identifier text        NOT NULL,
    action     text        NOT NULL,
    sent_at    timestamptz DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_email_rate_limit_check ON public.email_rate_limit (identifier, action, sent_at);

-- ================================================================================================
-- 10. FUNÇÕES E TRIGGERS INTERNOS (SECURITY DEFINER)
-- ================================================================================================

-- Função que verifica privilégio de super admin
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $func$
DECLARE
  v_is_super_admin boolean;
BEGIN
  IF (auth.jwt() -> 'app_metadata' ->> 'is_super_admin')::boolean = true THEN
    RETURN true;
  END IF;
  SELECT EXISTS (
      SELECT 1 FROM public.super_admin_emails WHERE email = (SELECT email FROM auth.users WHERE id = auth.uid())
  ) INTO v_is_super_admin;
  RETURN COALESCE(v_is_super_admin, false);
END;
$func$;

-- Gerenciamento de status de usuário pelo Super Admin
CREATE OR REPLACE FUNCTION public.admin_manage_user(
  target_user_id uuid,
  action text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Acesso negado.';
  END IF;
  IF action = 'block' THEN
    UPDATE public.profiles SET is_blocked = true WHERE id = target_user_id;
  ELSIF action = 'unblock' OR action = 'restore' THEN
    UPDATE public.profiles SET is_blocked = false, deleted_at = NULL WHERE id = target_user_id;
  ELSIF action = 'delete' THEN
    UPDATE public.profiles SET deleted_at = now(), is_blocked = true WHERE id = target_user_id;
    DELETE FROM public.user_companies WHERE user_id = target_user_id;
  END IF;
END;
$$;

-- Trigger responsável por criar o Profile ao cadastrar usuário novo na auth do Supabase
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, auth
AS $$
DECLARE
  v_company_id    uuid;
  v_is_super_admin boolean;
BEGIN
  SELECT EXISTS (
      SELECT 1 FROM public.super_admin_emails WHERE email = new.email
  ) INTO v_is_super_admin;

  INSERT INTO public.profiles (id, email, full_name, phone, is_super_admin)
  VALUES (
      new.id,
      new.email,
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'phone',
      v_is_super_admin
  )
  ON CONFLICT (id) DO UPDATE SET
      email        = EXCLUDED.email,
      full_name    = COALESCE(EXCLUDED.full_name, profiles.full_name),
      phone        = COALESCE(EXCLUDED.phone, profiles.phone),
      is_super_admin = v_is_super_admin;

  IF v_is_super_admin THEN
    BEGIN
      UPDATE auth.users
      SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('is_super_admin', true)
      WHERE id = new.id;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;

  v_company_id := (new.raw_user_meta_data->>'company_id')::uuid;
  IF v_company_id IS NOT NULL THEN
    INSERT INTO public.company_join_requests (user_id, company_id, status)
    VALUES (new.id, v_company_id, 'pending')
    ON CONFLICT (user_id, company_id) DO UPDATE
    SET status = 'pending', created_at = now();

    INSERT INTO public.notifications (company_id, user_id, title, description, type)
    SELECT DISTINCT
        v_company_id,
        p.id,
        'Nova solicitação de acesso',
        COALESCE(new.raw_user_meta_data->>'full_name', 'Novo usuário') || ' (' || new.email || ') solicitou acesso à empresa.',
        'system'
    FROM public.profiles p
    LEFT JOIN public.user_companies uc ON uc.user_id = p.id AND uc.company_id = v_company_id
    WHERE p.is_super_admin = true
       OR (uc.company_id = v_company_id AND uc.role IN ('admin', 'supervisor'));
  END IF;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Trigger para sequenciamento automático inteligente de OS
CREATE OR REPLACE FUNCTION public.set_next_os_num()
RETURNS trigger AS $$
DECLARE
  next_num integer;
BEGIN
  IF NEW.os_num IS NOT NULL AND NEW.os_num <> '' THEN
    RETURN NEW;
  END IF;
  UPDATE public.companies 
  SET last_os_number = COALESCE(last_os_number, 0) + 1 
  WHERE id = NEW.company_id 
  RETURNING last_os_number INTO next_num;
  NEW.os_num := LPAD(next_num::text, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS tr_checklist_executions_os_num ON public.checklist_executions;
CREATE TRIGGER tr_checklist_executions_os_num
BEFORE INSERT ON public.checklist_executions
FOR EACH ROW EXECUTE PROCEDURE public.set_next_os_num();

-- Outras funções de apoio
CREATE OR REPLACE FUNCTION public.get_user_companies() RETURNS SETOF uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN RETURN QUERY SELECT company_id FROM public.user_companies WHERE user_id = auth.uid() AND is_active = true; END; $$;

CREATE OR REPLACE FUNCTION public.get_admin_companies() RETURNS SETOF uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN RETURN QUERY SELECT company_id FROM public.user_companies WHERE user_id = auth.uid() AND role = 'admin' AND is_active = true; END; $$;

CREATE OR REPLACE FUNCTION public.promote_to_super_admin(p_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
    IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
    INSERT INTO public.super_admin_emails (email) VALUES (p_email) ON CONFLICT DO NOTHING;
    UPDATE public.profiles SET is_super_admin = true WHERE email = p_email;
    UPDATE auth.users SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('is_super_admin', true) WHERE email = p_email;
END; $$;

CREATE OR REPLACE FUNCTION public.demote_from_super_admin(p_email text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
    IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Acesso negado.'; END IF;
    IF p_email = (SELECT email FROM auth.users WHERE id = auth.uid()) THEN RAISE EXCEPTION 'Impossível remover a si mesmo.'; END IF;
    DELETE FROM public.super_admin_emails WHERE email = p_email;
    UPDATE public.profiles SET is_super_admin = false WHERE email = p_email;
    UPDATE auth.users SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) - 'is_super_admin' WHERE email = p_email;
END; $$;

CREATE OR REPLACE FUNCTION public.get_admin_emails_for_company(p_company_id uuid) RETURNS TABLE(email text, full_name text) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN RETURN QUERY SELECT p.email, p.full_name FROM public.profiles p JOIN public.user_companies uc ON uc.user_id = p.id WHERE uc.company_id = p_company_id AND uc.role = 'admin' AND p.email IS NOT NULL; END; $$;

GRANT EXECUTE ON FUNCTION public.get_admin_emails_for_company(uuid) TO anon, authenticated;

-- ================================================================================================
-- 11. RECUPERAÇÃO / CRIAÇÃO DE VIEWS CENTRALIZADAS
-- ================================================================================================

DROP VIEW IF EXISTS public.company_users_view CASCADE;
CREATE OR REPLACE VIEW public.company_users_view AS
SELECT uc.id, uc.company_id, uc.user_id, uc.role, uc.is_active, uc.created_at, p.email, p.full_name, p.avatar_url, p.is_blocked, p.deleted_at, COALESCE(p.must_change_password, false) AS must_change_password FROM public.user_companies uc JOIN public.profiles p ON p.id = uc.user_id;

DROP VIEW IF EXISTS public.checklist_executions_view CASCADE;
CREATE OR REPLACE VIEW public.checklist_executions_view AS
SELECT ce.id, ce.company_id, ce.template_id, ce.executed_by, ce.assigned_to, ce.status, ce.priority, ce.due_date, ce.location, ce.tags, ce.os_num, ce.cliente, ce.endereco, ce.maps_link, ce.quantidade_modulos, ce.duracao_obra, ce.equipe, ce.equipe_extra, ce.started_at, ce.finished_at, ce.created_at, ce.updated_at, ce.is_rework, ce.rework_reason, ce.rework_parent_id, ce.observacoes, ce.orientacoes_fotos, ct.name AS template_name, p.full_name AS executor_name, p.email AS executor_email, p.deleted_at AS executor_deleted_at, a.full_name AS assigned_name, a.email AS assigned_email, a.deleted_at AS assigned_deleted_at, c.custom_fields_config AS company_custom_fields FROM public.checklist_executions ce LEFT JOIN public.companies c ON c.id = ce.company_id LEFT JOIN public.checklist_templates ct ON ct.id = ce.template_id LEFT JOIN public.profiles p ON p.id = ce.executed_by LEFT JOIN public.profiles a ON a.id = ce.assigned_to;

DROP VIEW IF EXISTS public.checklist_execution_logs_view CASCADE;
CREATE OR REPLACE VIEW public.checklist_execution_logs_view AS
SELECT cl.id, cl.company_id, cl.execution_id, cl.user_id, cl.action, cl.old_value, cl.new_value, cl.created_at, p.full_name AS user_name, p.email AS user_email, p.avatar_url AS user_avatar FROM public.checklist_execution_logs cl LEFT JOIN public.profiles p ON p.id = cl.user_id;

DROP VIEW IF EXISTS public.execution_comments_view CASCADE;
CREATE OR REPLACE VIEW public.execution_comments_view AS
SELECT ec.id, ec.execution_id, ec.company_id, ec.user_id, ec.content, ec.created_at, p.full_name AS user_name, p.email AS user_email, p.avatar_url AS user_avatar FROM public.execution_comments ec LEFT JOIN public.profiles p ON p.id = ec.user_id;

-- ================================================================================================
-- 12. POLÍTICAS RLS (ROW LEVEL SECURITY) COMPACTADAS
-- ================================================================================================

-- Ativação de RLS para todas as tabelas
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_execution_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.execution_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_rate_limit ENABLE ROW LEVEL SECURITY;

-- Exemplo simplificado de diretrizes para Tenant Isolation
-- (Outros comandos adicionais de políticas específicas podem ser configurados via interface do Supabase)
DO $$ BEGIN
  DROP POLICY IF EXISTS "Usuários veem empresas que pertencem" ON public.companies;
  CREATE POLICY "Usuários veem empresas que pertencem" ON public.companies FOR SELECT USING (id IN (SELECT public.get_user_companies()));

  DROP POLICY IF EXISTS "Usuários veem membros da empresa" ON public.user_companies;
  CREATE POLICY "Usuários veem membros da empresa" ON public.user_companies FOR SELECT USING (user_id = auth.uid() OR company_id IN (SELECT public.get_user_companies()));

  DROP POLICY IF EXISTS "Isolamento de Tenant para modelos de checklist" ON public.checklist_templates;
  CREATE POLICY "Isolamento de Tenant para modelos de checklist" ON public.checklist_templates FOR ALL USING (company_id IN (SELECT public.get_user_companies())) WITH CHECK (company_id IN (SELECT public.get_user_companies()));

  DROP POLICY IF EXISTS "Isolamento de Tenant para campos de checklist" ON public.checklist_fields;
  CREATE POLICY "Isolamento de Tenant para campos de checklist" ON public.checklist_fields FOR ALL USING (template_id IN (SELECT id FROM public.checklist_templates WHERE company_id IN (SELECT public.get_user_companies()))) WITH CHECK (template_id IN (SELECT id FROM public.checklist_templates WHERE company_id IN (SELECT public.get_user_companies())));

  DROP POLICY IF EXISTS "Isolamento de Tenant para execuções de checklist" ON public.checklist_executions;
  CREATE POLICY "Isolamento de Tenant para execuções de checklist" ON public.checklist_executions FOR ALL USING (company_id IN (SELECT public.get_user_companies())) WITH CHECK (company_id IN (SELECT public.get_user_companies()));

  DROP POLICY IF EXISTS "Isolamento de Tenant para respostas de checklist" ON public.checklist_answers;
  CREATE POLICY "Isolamento de Tenant para respostas de checklist" ON public.checklist_answers FOR ALL USING (execution_id IN (SELECT id FROM public.checklist_executions WHERE company_id IN (SELECT public.get_user_companies()))) WITH CHECK (execution_id IN (SELECT id FROM public.checklist_executions WHERE company_id IN (SELECT public.get_user_companies())));

  DROP POLICY IF EXISTS "Isolamento de Tenant para logs de execucao" ON public.checklist_execution_logs;
  CREATE POLICY "Isolamento de Tenant para logs de execucao" ON public.checklist_execution_logs FOR ALL USING (company_id IN (SELECT public.get_user_companies())) WITH CHECK (company_id IN (SELECT public.get_user_companies()));

  DROP POLICY IF EXISTS "Isolamento de Tenant para notificacoes" ON public.notifications;
  CREATE POLICY "Isolamento de Tenant para notificacoes" ON public.notifications FOR ALL USING (company_id IN (SELECT public.get_user_companies())) WITH CHECK (company_id IN (SELECT public.get_user_companies()));

  DROP POLICY IF EXISTS "Permitir acesso autenticado ao rate limit de email" ON public.email_rate_limit;
  CREATE POLICY "Permitir acesso autenticado ao rate limit de email" ON public.email_rate_limit FOR ALL TO authenticated USING (true) WITH CHECK (true);

  DROP POLICY IF EXISTS "Isolamento de Tenant para financiamentos" ON public.financings;
  CREATE POLICY "Isolamento de Tenant para financiamentos" ON public.financings FOR ALL USING (company_id IN (SELECT public.get_user_companies())) WITH CHECK (company_id IN (SELECT public.get_user_companies()));

  DROP POLICY IF EXISTS "Permitir leitura das próprias inscrições push" ON public.user_push_subscriptions;
  CREATE POLICY "Permitir leitura das próprias inscrições push" ON public.user_push_subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);

  DROP POLICY IF EXISTS "Permitir inserção e atualização das próprias inscrições push" ON public.user_push_subscriptions;
  CREATE POLICY "Permitir inserção e atualização das próprias inscrições push" ON public.user_push_subscriptions FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS "Permitir alteração das próprias inscrições push" ON public.user_push_subscriptions;
  CREATE POLICY "Permitir alteração das próprias inscrições push" ON public.user_push_subscriptions FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS "Permitir remoção das próprias inscrições push" ON public.user_push_subscriptions;
  CREATE POLICY "Permitir remoção das próprias inscrições push" ON public.user_push_subscriptions FOR DELETE TO authenticated USING (auth.uid() = user_id);

  -- Políticas para profiles
  DROP POLICY IF EXISTS "Leitura de perfis de membros da empresa" ON public.profiles;
  CREATE POLICY "Leitura de perfis de membros da empresa" ON public.profiles FOR SELECT USING (true);

  DROP POLICY IF EXISTS "Usuário atualiza o próprio perfil" ON public.profiles;
  CREATE POLICY "Usuário atualiza o próprio perfil" ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- ================================================================================================
-- 13. CERTIFICAÇÃO DE ASSINATURA AUTOMÁTICA DE REALTIME
-- ================================================================================================
BEGIN;
  DROP PUBLICATION IF EXISTS supabase_realtime;
  CREATE PUBLICATION supabase_realtime;
COMMIT;
ALTER PUBLICATION supabase_realtime ADD TABLE public.checklist_executions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.checklist_execution_logs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.company_join_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.execution_comments;

-- ================================================================================================
-- 14. FUNÇÃO RPC PARA RESET DE SENHA POR ADMINISTRADOR
-- ================================================================================================
CREATE OR REPLACE FUNCTION public.admin_reset_user_password(
  target_user_id uuid,
  new_password text DEFAULT '123456'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, auth, extensions
AS $$
DECLARE
  v_is_authorized boolean := false;
BEGIN
  -- Verificar se quem está chamando é super admin ou admin de empresa do usuário alvo
  IF public.is_super_admin() THEN
    v_is_authorized := true;
  ELSE
    SELECT EXISTS (
      SELECT 1 
      FROM public.user_companies uc_caller
      JOIN public.user_companies uc_target ON uc_caller.company_id = uc_target.company_id
      WHERE uc_caller.user_id = auth.uid()
        AND uc_caller.role = 'admin'
        AND uc_caller.is_active = true
        AND uc_target.user_id = target_user_id
    ) INTO v_is_authorized;
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Acesso negado. Apenas administradores podem resetar a senha de membros.';
  END IF;

  -- 1. Atualizar a senha em auth.users utilizando bcrypt (extensão pgcrypto)
  UPDATE auth.users
  SET encrypted_password = crypt(new_password, gen_salt('bf')),
      updated_at = now(),
      raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"must_change_password": true}'::jsonb,
      raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || '{"must_change_password": true}'::jsonb
  WHERE id = target_user_id;

  -- 2. Atualizar perfil com a flag must_change_password = true
  UPDATE public.profiles
  SET must_change_password = true,
      updated_at = now()
  WHERE id = target_user_id;

  RETURN jsonb_build_object(
    'success', true, 
    'message', 'Senha redefinida com sucesso para ' || new_password,
    'temp_password', new_password
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_reset_user_password(uuid, text) TO authenticated;

