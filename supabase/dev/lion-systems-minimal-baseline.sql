-- =====================================================================
-- Lion CRM · Base mínima do Lion-systems para o projeto de DEV
-- ---------------------------------------------------------------------
-- USO EXCLUSIVO no projeto Supabase de desenvolvimento (lion-crm-dev).
-- NUNCA aplicar em produção: lá estas tabelas já existem e pertencem ao
-- Lion-systems.
--
-- Reproduz só o que as migrations do CRM leem do Lion-systems:
--   public.companies, public.user_companies e public.profiles, com as
--   mesmas colunas e tipos do init.sql do Lion-systems 1.9.0 (subconjunto),
--   e um gatilho mínimo que cria o profile ao cadastrar um usuário.
-- Decisão do José (11/12/2026): não aplicar o init.sql completo no dev.
-- A política "profiles USING(true)" do Lion-systems NÃO foi reproduzida.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.companies (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  slug text,
  logo_url text,
  theme_color text DEFAULT '#000000',
  last_os_number integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  created_by uuid REFERENCES auth.users(id)
);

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
  must_change_password boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.user_companies (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) NOT NULL,
  company_id uuid REFERENCES public.companies(id) NOT NULL,
  role text NOT NULL DEFAULT 'viewer',
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(user_id, company_id)
);

CREATE OR REPLACE FUNCTION public.get_user_companies() RETURNS SETOF uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN RETURN QUERY SELECT company_id FROM public.user_companies WHERE user_id = auth.uid() AND is_active = true; END; $$;

-- Gatilho mínimo: cria o profile (sem super admin, convites ou notificações).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (new.id, new.email, new.raw_user_meta_data->>'full_name')
  ON CONFLICT (id) DO NOTHING;
  RETURN new;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuários veem empresas que pertencem" ON public.companies
  FOR SELECT USING (id IN (SELECT public.get_user_companies()));
CREATE POLICY "Usuários veem membros da empresa" ON public.user_companies
  FOR SELECT USING (user_id = auth.uid() OR company_id IN (SELECT public.get_user_companies()));
CREATE POLICY "Usuário lê o próprio perfil" ON public.profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Usuário atualiza o próprio perfil" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
