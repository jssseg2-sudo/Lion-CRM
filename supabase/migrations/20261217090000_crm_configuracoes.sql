-- =====================================================================
-- Lion CRM · Migration 023 · Configurações, parte 1 (Fase 08d)
-- ---------------------------------------------------------------------
-- 1. Dados da empresa (crm.company_profiles) e logo num bucket próprio.
-- 2. Listas da empresa: motivos de perda (com categoria) e tipos de projeto
--    (novas) e proteção das origens de lead. O negócio guarda o id do item; o
--    texto continua na mesma coluna, então Relatórios e exportações não mudam.
--    Item de lista não é apagado: é desativado.
-- 3. Minha conta: a própria pessoa troca o nome e sabe se pode trocar a
--    senha por aqui.
-- Nada do Lion Systems (public/auth) é alterado. No storage entram só o
-- bucket do CRM e três políticas de escrita limitadas a ele.
-- =====================================================================

-- A mesma limpeza de texto que os Relatórios usam nos motivos de perda.
CREATE FUNCTION crm.clean_text(p_text text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT btrim(regexp_replace(p_text, '\s+', ' ', 'g')) $$;

-- ---------------------------------------------------------------------
-- 1. Dados da empresa: uma linha por empresa
-- ---------------------------------------------------------------------
CREATE TABLE crm.company_profiles (
  id            uuid NOT NULL DEFAULT gen_random_uuid(),  -- usado pelo histórico
  company_id    uuid PRIMARY KEY,
  legal_name    text CHECK (length(legal_name) <= 200),   -- razão social
  cnpj          text,                                     -- 14 posições, sem pontuação
  postal_code   text CHECK (postal_code ~ '^[0-9]{8}$'),
  street        text CHECK (length(street) <= 200),
  street_number text CHECK (length(street_number) <= 20),
  complement    text CHECK (length(complement) <= 100),
  district      text CHECK (length(district) <= 100),
  city          text CHECK (length(city) <= 100),
  state         text CHECK (state ~ '^[A-Z]{2}$'),
  phone         text CHECK (phone ~ '^[0-9]{10,13}$'),
  email         text CHECK (length(email) <= 200),
  website       text CHECK (length(website) <= 200),
  instagram     text CHECK (length(instagram) <= 200),
  facebook      text CHECK (length(facebook) <= 200),
  linkedin      text CHECK (length(linkedin) <= 200),
  youtube       text CHECK (length(youtube) <= 200),
  logo_path     text,                                     -- {company_id}/arquivo no bucket
  timezone      text NOT NULL DEFAULT 'America/Fortaleza',  -- só leitura nesta fase
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE crm.company_profiles IS 'Dados cadastrais de cada empresa no CRM. Todos os membros leem; só o administrador grava.';

-- Limpa o que veio da tela e recusa o que não vale, com um "hint" por campo.
CREATE FUNCTION crm.tg_company_profile()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_link constant text := '^(https?://[^\s]+|@?[A-Za-z0-9._-]+)$';
BEGIN
  NEW.legal_name    := NULLIF(btrim(NEW.legal_name), '');
  NEW.street        := NULLIF(btrim(NEW.street), '');
  NEW.street_number := NULLIF(btrim(NEW.street_number), '');
  NEW.complement    := NULLIF(btrim(NEW.complement), '');
  NEW.district      := NULLIF(btrim(NEW.district), '');
  NEW.city          := NULLIF(btrim(NEW.city), '');
  NEW.state         := NULLIF(upper(btrim(NEW.state)), '');
  NEW.email         := NULLIF(lower(btrim(NEW.email)), '');
  NEW.website       := NULLIF(btrim(NEW.website), '');
  NEW.instagram     := NULLIF(btrim(NEW.instagram), '');
  NEW.facebook      := NULLIF(btrim(NEW.facebook), '');
  NEW.linkedin      := NULLIF(btrim(NEW.linkedin), '');
  NEW.youtube       := NULLIF(btrim(NEW.youtube), '');
  NEW.logo_path     := NULLIF(btrim(NEW.logo_path), '');
  NEW.timezone      := COALESCE(NULLIF(btrim(NEW.timezone), ''), 'America/Fortaleza');
  -- Só a pontuação sai; letra em CEP ou telefone continua e é recusada.
  NEW.postal_code   := NULLIF(regexp_replace(NEW.postal_code, '[\s.()+-]', '', 'g'), '');
  NEW.phone         := NULLIF(regexp_replace(NEW.phone, '[\s.()+-]', '', 'g'), '');
  NEW.cnpj          := NULLIF(upper(regexp_replace(NEW.cnpj, '[\s./-]', '', 'g')), '');

  -- CNPJ numérico ou alfanumérico (IN RFB 2.229/2024), com dígitos verificadores.
  IF NEW.cnpj IS NOT NULL AND (length(NEW.cnpj) <> 14 OR NOT crm.is_valid_cpf_cnpj(NEW.cnpj)) THEN
    RAISE EXCEPTION 'CNPJ inválido' USING ERRCODE = '23514', HINT = 'invalid_cnpj';
  END IF;
  IF NEW.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'E-mail inválido' USING ERRCODE = '23514', HINT = 'invalid_email';
  END IF;
  IF NEW.phone !~ '^[0-9]{10,13}$' THEN
    RAISE EXCEPTION 'Telefone inválido: informe DDD e número' USING ERRCODE = '23514', HINT = 'invalid_phone';
  END IF;
  IF NEW.postal_code !~ '^[0-9]{8}$' THEN
    RAISE EXCEPTION 'CEP inválido' USING ERRCODE = '23514', HINT = 'invalid_postal_code';
  END IF;
  IF NEW.state !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'UF inválida' USING ERRCODE = '23514', HINT = 'invalid_state';
  END IF;
  -- Site e redes viram link na tela: nada além de http(s), domínio ou @nome.
  IF NEW.website !~ '^(https?://)?[^\s/:]+\.[^\s/:]{2,}(/[^\s]*)?$' THEN
    RAISE EXCEPTION 'Endereço de site inválido' USING ERRCODE = '23514', HINT = 'invalid_website';
  END IF;
  IF NEW.instagram !~ v_link OR NEW.facebook !~ v_link OR NEW.linkedin !~ v_link OR NEW.youtube !~ v_link THEN
    RAISE EXCEPTION 'Rede social inválida: use o @nome ou o endereço começando com https://'
      USING ERRCODE = '23514', HINT = 'invalid_social';
  END IF;
  -- O fuso ainda está fixo nas telas e nos Relatórios: mudar aqui mudaria os números do passado.
  IF NEW.timezone <> 'America/Fortaleza' THEN
    RAISE EXCEPTION 'O fuso horário ainda não pode ser alterado' USING ERRCODE = '23514', HINT = 'invalid_timezone';
  END IF;
  IF NEW.logo_path IS NOT NULL
     AND NEW.logo_path !~ ('^' || NEW.company_id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$') THEN
    RAISE EXCEPTION 'Caminho de logo inválido' USING ERRCODE = '23514', HINT = 'invalid_logo_path';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER company_profiles_validate BEFORE INSERT OR UPDATE ON crm.company_profiles
  FOR EACH ROW EXECUTE FUNCTION crm.tg_company_profile();
CREATE TRIGGER company_profiles_lock_company BEFORE UPDATE ON crm.company_profiles
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER company_profiles_updated_at BEFORE UPDATE ON crm.company_profiles
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
CREATE TRIGGER company_profiles_audit AFTER INSERT OR UPDATE OR DELETE ON crm.company_profiles
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('company_profile');

ALTER TABLE crm.company_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_profiles_select ON crm.company_profiles FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY company_profiles_insert ON crm.company_profiles FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_admin(company_id));
CREATE POLICY company_profiles_update ON crm.company_profiles FOR UPDATE TO authenticated
  USING (crm.is_company_admin(company_id)) WITH CHECK (crm.is_company_admin(company_id));
REVOKE ALL ON crm.company_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON crm.company_profiles TO authenticated;
GRANT ALL ON crm.company_profiles TO service_role;

-- ---------------------------------------------------------------------
-- 2. Logo: bucket público (é só a marca), uma pasta por empresa
-- ---------------------------------------------------------------------
-- Público para o link não vencer em proposta e e-mail. Sem SVG (pode levar script).
-- Documento sensível NUNCA vai aqui: precisa de outro bucket, privado.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('crm-company-logos', 'crm-company-logos', true, 1048576, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- Empresa dona do arquivo, pelo primeiro trecho do caminho (nulo = caminho fora do padrão).
CREATE FUNCTION crm.logo_company_id(p_name text)
RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE WHEN p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
              THEN split_part(p_name, '/', 1)::uuid END
$$;

-- Sem política de leitura de propósito: quem tem o link vê, ninguém lista a pasta.
CREATE POLICY crm_logo_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'crm-company-logos' AND crm.is_company_admin(crm.logo_company_id(name)));
CREATE POLICY crm_logo_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'crm-company-logos' AND crm.is_company_admin(crm.logo_company_id(name)))
  WITH CHECK (bucket_id = 'crm-company-logos' AND crm.is_company_admin(crm.logo_company_id(name)));
CREATE POLICY crm_logo_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'crm-company-logos' AND crm.is_company_admin(crm.logo_company_id(name)));

-- ---------------------------------------------------------------------
-- 3. Listas novas: motivos de perda e tipos de projeto
-- ---------------------------------------------------------------------
-- is_other marca o item "Outro", que aceita texto livre no negócio.
CREATE TABLE crm.loss_reasons (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 1000),  -- textos antigos podem ser longos
  category   text CHECK (category IN ('Preço', 'Pagamento', 'Concorrência', 'Cliente', 'Técnico',
                                      'Confiança', 'Prazo', 'Desqualificado', 'Outro')),  -- vazio nos textos antigos
  is_active  boolean NOT NULL DEFAULT true,
  is_other   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT loss_reasons_company_id_key UNIQUE (company_id, id)
);
CREATE UNIQUE INDEX loss_reasons_company_name_key ON crm.loss_reasons (company_id, md5(name));
CREATE UNIQUE INDEX loss_reasons_company_other_key ON crm.loss_reasons (company_id) WHERE is_other;

CREATE TABLE crm.project_types (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  is_active  boolean NOT NULL DEFAULT true,
  is_other   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_types_company_id_key UNIQUE (company_id, id)
);
CREATE UNIQUE INDEX project_types_company_name_key ON crm.project_types (company_id, md5(name));
CREATE UNIQUE INDEX project_types_company_other_key ON crm.project_types (company_id) WHERE is_other;

-- Regras de nome das três listas (vale também para as origens de lead).
CREATE FUNCTION crm.tg_list_item()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_new     jsonb := to_jsonb(NEW);
  v_old     jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END;
  v_other   boolean := COALESCE((v_new ->> 'is_other')::boolean, false);
  v_renamed boolean;
  v_dup     boolean;
  v_min     int := CASE TG_TABLE_NAME WHEN 'loss_reasons' THEN 3 ELSE 1 END;  -- motivo exige 3 letras
  v_max     int := CASE TG_TABLE_NAME WHEN 'lead_sources' THEN 80 ELSE 120 END;
BEGIN
  v_renamed := TG_OP = 'INSERT' OR (v_new ->> 'name') IS DISTINCT FROM (v_old ->> 'name');
  IF v_renamed THEN
    NEW.name := crm.clean_text(COALESCE(NEW.name, ''));
  END IF;

  -- current_user só é authenticated/anon em escrita vinda da API.
  IF current_user IN ('authenticated', 'anon') THEN
    IF v_other IS DISTINCT FROM COALESCE((v_old ->> 'is_other')::boolean, false) THEN
      RAISE EXCEPTION 'O item "Outro" é criado pelo sistema' USING ERRCODE = '42501', HINT = 'protected_item';
    END IF;
    IF v_other AND (v_renamed OR NOT NEW.is_active) THEN
      RAISE EXCEPTION 'O item "Outro" não pode ser renomeado nem desativado'
        USING ERRCODE = '23514', HINT = 'protected_item';
    END IF;
    IF v_renamed AND length(NEW.name) < v_min THEN
      RAISE EXCEPTION 'O nome precisa ter pelo menos % caractere(s)', v_min
        USING ERRCODE = '23514', HINT = 'invalid_name';
    END IF;
    IF v_renamed AND length(NEW.name) > v_max THEN
      RAISE EXCEPTION 'O nome pode ter no máximo % caracteres', v_max
        USING ERRCODE = '23514', HINT = 'invalid_name';
    END IF;

    -- Pela tela não entra nome repetido, nem trocando só maiúsculas.
    IF v_renamed THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM crm.%I WHERE company_id = $1 AND id <> $2 AND lower(name) = lower($3))',
                     TG_TABLE_NAME)
        INTO v_dup USING NEW.company_id, NEW.id, NEW.name;
      IF v_dup THEN
        RAISE EXCEPTION 'Já existe um item com o nome "%"', NEW.name USING ERRCODE = '23505', HINT = 'duplicate_name';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['loss_reasons', 'project_types', 'lead_sources'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON crm.%I FOR EACH ROW EXECUTE FUNCTION crm.tg_list_item()',
                   t || '_validate', t);
  END LOOP;
  -- lead_sources já tem trava de empresa, updated_at, histórico, RLS e privilégios.
  FOREACH t IN ARRAY ARRAY['loss_reasons', 'project_types'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON crm.%I FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company()',
                   t || '_lock_company', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON crm.%I FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at()',
                   t || '_updated_at', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON crm.%I FOR EACH ROW EXECUTE FUNCTION crm.tg_audit(%L)',
                   t || '_audit', t, rtrim(t, 's'));
    EXECUTE format('ALTER TABLE crm.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON crm.%I FOR SELECT TO authenticated USING (crm.is_company_member(company_id))',
                   t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON crm.%I FOR INSERT TO authenticated WITH CHECK (crm.is_company_manager(company_id))',
                   t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON crm.%I FOR UPDATE TO authenticated USING (crm.is_company_manager(company_id)) WITH CHECK (crm.is_company_manager(company_id))',
                   t || '_update', t);
    EXECUTE format('REVOKE ALL ON crm.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON crm.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON crm.%I TO service_role', t);
  END LOOP;
END $$;

-- Origens de lead: desativar, nunca apagar.
DROP POLICY lead_sources_write ON crm.lead_sources;
CREATE POLICY lead_sources_insert ON crm.lead_sources FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_manager(company_id));
CREATE POLICY lead_sources_update ON crm.lead_sources FOR UPDATE TO authenticated
  USING (crm.is_company_manager(company_id)) WITH CHECK (crm.is_company_manager(company_id));
REVOKE DELETE ON crm.lead_sources FROM authenticated;

-- Garante o "Outro" das duas listas. Se alguém já criou um item com esse nome, ele é marcado.
CREATE FUNCTION crm.ensure_other_items(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO crm.loss_reasons (company_id, name, category, is_other) VALUES (p_company_id, 'Outro', 'Outro', true)
  ON CONFLICT DO NOTHING;
  UPDATE crm.loss_reasons SET is_other = true, is_active = true
   WHERE company_id = p_company_id AND lower(name) = 'outro'
     AND NOT EXISTS (SELECT 1 FROM crm.loss_reasons x WHERE x.company_id = p_company_id AND x.is_other);
  INSERT INTO crm.project_types (company_id, name, is_other) VALUES (p_company_id, 'Outro', true)
  ON CONFLICT DO NOTHING;
  UPDATE crm.project_types SET is_other = true, is_active = true
   WHERE company_id = p_company_id AND lower(name) = 'outro'
     AND NOT EXISTS (SELECT 1 FROM crm.project_types x WHERE x.company_id = p_company_id AND x.is_other);
END;
$$;

-- Itens iniciais (sugestões do Analista de Negócios). Só entram em lista ainda
-- vazia, para não voltar o que a empresa já renomeou.
CREATE FUNCTION crm.add_default_lists(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM crm.loss_reasons WHERE company_id = p_company_id AND NOT is_other) THEN
    INSERT INTO crm.loss_reasons (company_id, category, name)
    SELECT p_company_id, d.category, d.name FROM (VALUES
      ('Preço',          'Preço acima do concorrente'),
      ('Preço',          'Achou caro / sem orçamento agora'),
      ('Pagamento',      'Financiamento negado'),
      ('Pagamento',      'Sem condição de pagamento que caiba'),
      ('Concorrência',   'Fechou com outra empresa'),
      ('Cliente',        'Adiou o projeto'),
      ('Cliente',        'Parou de responder'),
      ('Cliente',        'Não era quem decide'),
      ('Técnico',        'Inviável no local'),
      ('Técnico',        'Consumo baixo, não compensa'),
      ('Confiança',      'Dúvida sobre retorno do investimento / Lei 14.300'),
      ('Prazo',          'Prazo de instalação ou homologação longo'),
      ('Desqualificado', 'Lead inválido')
    ) AS d(category, name)
    ON CONFLICT DO NOTHING;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM crm.project_types WHERE company_id = p_company_id AND NOT is_other) THEN
    INSERT INTO crm.project_types (company_id, name)
    SELECT p_company_id, d.name FROM unnest(ARRAY[
      'Residencial', 'Comercial', 'Industrial', 'Rural / agronegócio', 'Usina / investimento',
      'Off-grid ou híbrido', 'Ampliação de sistema', 'Serviço / manutenção'
    ]) AS d(name)
    ON CONFLICT DO NOTHING;
  END IF;
  PERFORM crm.ensure_other_items(p_company_id);
END;
$$;

-- ---------------------------------------------------------------------
-- 4. O negócio guarda o id; os textos de hoje viram itens das listas
-- ---------------------------------------------------------------------
ALTER TABLE crm.opportunities
  ADD COLUMN lost_reason_id  uuid,
  ADD COLUMN project_type_id uuid,
  ADD CONSTRAINT opportunities_lost_reason_fk FOREIGN KEY (company_id, lost_reason_id)
    REFERENCES crm.loss_reasons (company_id, id),
  ADD CONSTRAINT opportunities_project_type_fk FOREIGN KEY (company_id, project_type_id)
    REFERENCES crm.project_types (company_id, id);
ALTER TABLE crm.card_passages
  ADD COLUMN lost_reason_id uuid,
  ADD CONSTRAINT card_passages_lost_reason_fk FOREIGN KEY (company_id, lost_reason_id)
    REFERENCES crm.loss_reasons (company_id, id);
CREATE INDEX opportunities_lost_reason_idx ON crm.opportunities (company_id, lost_reason_id) WHERE lost_reason_id IS NOT NULL;
CREATE INDEX opportunities_project_type_idx ON crm.opportunities (company_id, project_type_id) WHERE project_type_id IS NOT NULL;
CREATE INDEX card_passages_lost_reason_idx ON crm.card_passages (company_id, lost_reason_id) WHERE lost_reason_id IS NOT NULL;

-- Empresas que já usam o CRM: itens iniciais e origens novas.
SELECT crm.add_default_lists(c.company_id)
  FROM (SELECT company_id FROM crm.members UNION SELECT company_id FROM crm.pipelines) c;
INSERT INTO crm.lead_sources (company_id, name)
SELECT c.company_id, d.name
  FROM (SELECT company_id FROM crm.members UNION SELECT company_id FROM crm.pipelines) c
 CROSS JOIN unnest(ARRAY['Parceiro', 'Cliente antigo', 'Anúncio pago', 'Loja / visita espontânea',
                         'Evento / feira']) AS d(name)
ON CONFLICT DO NOTHING;

-- Cada texto antigo vira um item (limpeza do relatório, sem juntar maiúsculas:
-- juntar "Preço" com "preço" é decisão do administrador, desativando um deles).
INSERT INTO crm.loss_reasons (company_id, name)
SELECT DISTINCT x.company_id, crm.clean_text(x.lost_reason)
  FROM (
    SELECT company_id, lost_reason FROM crm.opportunities WHERE lost_reason IS NOT NULL
    UNION ALL
    SELECT company_id, lost_reason FROM crm.card_passages WHERE lost_reason IS NOT NULL
  ) x
 WHERE crm.clean_text(x.lost_reason) <> ''
ON CONFLICT DO NOTHING;

INSERT INTO crm.project_types (company_id, name)
SELECT DISTINCT company_id, crm.clean_text(project_type)
  FROM crm.opportunities
 WHERE crm.clean_text(project_type) <> ''
ON CONFLICT DO NOTHING;

-- Só o id é preenchido: textos, datas e histórico ficam como estão.
ALTER TABLE crm.opportunities DISABLE TRIGGER USER;
ALTER TABLE crm.card_passages DISABLE TRIGGER USER;
UPDATE crm.opportunities o SET lost_reason_id = r.id
  FROM crm.loss_reasons r
 WHERE r.company_id = o.company_id AND r.name = crm.clean_text(o.lost_reason);
UPDATE crm.card_passages t SET lost_reason_id = r.id
  FROM crm.loss_reasons r
 WHERE r.company_id = t.company_id AND r.name = crm.clean_text(t.lost_reason);
UPDATE crm.opportunities o SET project_type_id = p.id
  FROM crm.project_types p
 WHERE p.company_id = o.company_id AND p.name = crm.clean_text(o.project_type);
ALTER TABLE crm.opportunities ENABLE TRIGGER USER;
ALTER TABLE crm.card_passages ENABLE TRIGGER USER;

-- ---------------------------------------------------------------------
-- 5. Id e texto andam juntos em toda gravação
-- ---------------------------------------------------------------------
-- Quem manda o id recebe o nome do item no texto ("Outro": o texto digitado).
-- Quem manda só o texto (telas de antes desta entrega) recebe o id do item com o
-- mesmo nome, ou "Outro". A cópia do card para a passagem já vem pronta.
CREATE FUNCTION crm.tg_deal_lost_reason()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_item         crm.loss_reasons;
  v_text         text := NULLIF(btrim(COALESCE(NEW.lost_reason, '')), '');
  v_old_id       uuid;
  v_id_changed   boolean;
  v_text_changed boolean;
BEGIN
  -- Espelho feito por crm.tg_home_passage ou pela troca de nome do item.
  IF TG_TABLE_NAME = 'card_passages' AND pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    v_id_changed := NEW.lost_reason_id IS NOT NULL;
    v_text_changed := true;
  ELSE
    v_old_id := OLD.lost_reason_id;
    v_id_changed := NEW.lost_reason_id IS DISTINCT FROM OLD.lost_reason_id;
    v_text_changed := NEW.lost_reason IS DISTINCT FROM OLD.lost_reason;
    IF NOT v_id_changed AND NOT v_text_changed AND NEW.stage_id = OLD.stage_id THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM crm.pipeline_stages s
                  WHERE s.company_id = NEW.company_id AND s.id = NEW.stage_id AND s.stage_type = 'lost') THEN
    NEW.lost_reason_id := NULL;
    RETURN NEW;
  END IF;
  -- Empresa de outra pessoa: o RLS recusa a linha adiante.
  IF auth.uid() IS NOT NULL AND NOT crm.is_company_member(NEW.company_id) THEN
    RETURN NEW;
  END IF;

  IF v_id_changed AND NEW.lost_reason_id IS NOT NULL THEN
    SELECT * INTO v_item FROM crm.loss_reasons WHERE company_id = NEW.company_id AND id = NEW.lost_reason_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Motivo de perda não encontrado' USING ERRCODE = '23503', HINT = 'invalid_item';
    END IF;
    IF NOT v_item.is_active THEN
      RAISE EXCEPTION 'O motivo "%" está desativado', v_item.name USING ERRCODE = '23514', HINT = 'inactive_item';
    END IF;
    IF v_item.is_other THEN
      -- Texto que sobrou do item anterior não vale como texto de "Outro".
      IF length(COALESCE(v_text, '')) < 3 OR (NOT v_text_changed AND v_old_id IS NOT NULL) THEN
        RAISE EXCEPTION 'Descreva o motivo da perda' USING ERRCODE = '23514', HINT = 'reason_required';
      END IF;
      NEW.lost_reason := v_text;
    ELSE
      NEW.lost_reason := v_item.name;
    END IF;
    RETURN NEW;
  END IF;

  IF v_id_changed AND NOT v_text_changed THEN  -- tirou o motivo
    NEW.lost_reason := NULL;
    RETURN NEW;
  END IF;

  IF v_text IS NULL THEN
    IF NEW.lost_reason_id IS NOT NULL THEN  -- manteve o item e não mandou texto
      SELECT * INTO v_item FROM crm.loss_reasons WHERE id = NEW.lost_reason_id;
      NEW.lost_reason := CASE WHEN NOT v_item.is_other THEN v_item.name END;
    END IF;
  ELSIF v_text_changed OR NEW.lost_reason_id IS NULL THEN
    -- Nome igual primeiro; depois sem diferenciar maiúsculas, preferindo o item atual e os ativos.
    SELECT * INTO v_item FROM crm.loss_reasons
     WHERE company_id = NEW.company_id AND lower(name) = lower(crm.clean_text(v_text))
     ORDER BY name = crm.clean_text(v_text) DESC, id IS NOT DISTINCT FROM NEW.lost_reason_id DESC,
              is_active DESC, created_at, id
     LIMIT 1;
    IF FOUND THEN
      NEW.lost_reason_id := v_item.id;
      NEW.lost_reason := CASE WHEN v_item.is_other THEN v_text ELSE v_item.name END;
    ELSE
      PERFORM crm.ensure_other_items(NEW.company_id);
      SELECT id INTO NEW.lost_reason_id FROM crm.loss_reasons WHERE company_id = NEW.company_id AND is_other;
      NEW.lost_reason := v_text;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION crm.tg_deal_project_type()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_item         crm.project_types;
  v_text         text := NULLIF(btrim(COALESCE(NEW.project_type, '')), '');
  v_old_id       uuid;
  v_id_changed   boolean;
  v_text_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_id_changed := NEW.project_type_id IS NOT NULL;
    v_text_changed := true;
  ELSE
    v_old_id := OLD.project_type_id;
    v_id_changed := NEW.project_type_id IS DISTINCT FROM OLD.project_type_id;
    v_text_changed := NEW.project_type IS DISTINCT FROM OLD.project_type;
    IF NOT v_id_changed AND NOT v_text_changed THEN
      RETURN NEW;
    END IF;
  END IF;
  IF auth.uid() IS NOT NULL AND NOT crm.is_company_member(NEW.company_id) THEN
    RETURN NEW;
  END IF;

  IF v_id_changed AND NEW.project_type_id IS NOT NULL THEN
    SELECT * INTO v_item FROM crm.project_types WHERE company_id = NEW.company_id AND id = NEW.project_type_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Tipo de projeto não encontrado' USING ERRCODE = '23503', HINT = 'invalid_item';
    END IF;
    IF NOT v_item.is_active THEN
      RAISE EXCEPTION 'O tipo "%" está desativado', v_item.name USING ERRCODE = '23514', HINT = 'inactive_item';
    END IF;
    IF v_item.is_other THEN
      IF v_text IS NULL OR (NOT v_text_changed AND v_old_id IS NOT NULL) THEN
        v_text := v_item.name;
      END IF;
      NEW.project_type := v_text;
    ELSE
      NEW.project_type := v_item.name;
    END IF;
    RETURN NEW;
  END IF;

  IF v_id_changed AND NOT v_text_changed THEN  -- tirou o tipo
    NEW.project_type := NULL;
  ELSIF v_text IS NULL THEN
    NEW.project_type_id := NULL;
    NEW.project_type := NULL;
  ELSE
    SELECT * INTO v_item FROM crm.project_types
     WHERE company_id = NEW.company_id AND lower(name) = lower(crm.clean_text(v_text))
     ORDER BY name = crm.clean_text(v_text) DESC, id IS NOT DISTINCT FROM NEW.project_type_id DESC,
              is_active DESC, created_at, id
     LIMIT 1;
    IF FOUND THEN
      NEW.project_type_id := v_item.id;
      NEW.project_type := CASE WHEN v_item.is_other THEN v_text ELSE v_item.name END;
    ELSE
      PERFORM crm.ensure_other_items(NEW.company_id);
      SELECT id INTO NEW.project_type_id FROM crm.project_types WHERE company_id = NEW.company_id AND is_other;
      NEW.project_type := v_text;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Os nomes vêm antes de "opportunities_stage", que exige o texto do motivo.
CREATE TRIGGER opportunities_lists_reason BEFORE INSERT OR UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_deal_lost_reason();
CREATE TRIGGER opportunities_lists_type BEFORE INSERT OR UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_deal_project_type();
CREATE TRIGGER card_passages_lists_reason BEFORE INSERT OR UPDATE ON crm.card_passages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_deal_lost_reason();

-- Renomeou o item: os negócios que apontam para ele acompanham, e os Relatórios não se dividem.
CREATE FUNCTION crm.tg_list_renamed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'loss_reasons' THEN
    UPDATE crm.opportunities SET lost_reason = NEW.name
     WHERE company_id = NEW.company_id AND lost_reason_id = NEW.id;
    UPDATE crm.card_passages SET lost_reason = NEW.name
     WHERE company_id = NEW.company_id AND lost_reason_id = NEW.id AND lost_reason IS DISTINCT FROM NEW.name;
  ELSE
    UPDATE crm.opportunities SET project_type = NEW.name
     WHERE company_id = NEW.company_id AND project_type_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER loss_reasons_renamed AFTER UPDATE OF name ON crm.loss_reasons
  FOR EACH ROW WHEN (NEW.name IS DISTINCT FROM OLD.name AND NOT NEW.is_other)
  EXECUTE FUNCTION crm.tg_list_renamed();
CREATE TRIGGER project_types_renamed AFTER UPDATE OF name ON crm.project_types
  FOR EACH ROW WHEN (NEW.name IS DISTINCT FROM OLD.name AND NOT NEW.is_other)
  EXECUTE FUNCTION crm.tg_list_renamed();

-- ---------------------------------------------------------------------
-- 6. Funções que já existiam, agora levando o id
-- ---------------------------------------------------------------------
-- A passagem do funil de origem espelha o card (igual à 021, mais lost_reason_id).
CREATE OR REPLACE FUNCTION crm.tg_home_passage()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO crm.card_passages (company_id, opportunity_id, pipeline_id, stage_id, responsible_id,
      entered_at, last_movement_at, won_at, lost_at, lost_reason, lost_reason_id)
    VALUES (NEW.company_id, NEW.id, NEW.pipeline_id, NEW.stage_id,
      COALESCE(crm.default_responsible(NEW.id, NEW.pipeline_id), NEW.owner_id),
      NEW.created_at, NEW.last_movement_at, NEW.won_at, NEW.lost_at, NEW.lost_reason, NEW.lost_reason_id);
    -- Quem abre o card num funil com papel do setor (ex.: SDR) ocupa o papel:
    -- assim continua vendo o card depois que o negócio passa para o vendedor.
    INSERT INTO crm.card_roles (company_id, opportunity_id, role_id, user_id, assigned_by)
    SELECT NEW.company_id, NEW.id, r.id, NEW.owner_id, auth.uid()
      FROM crm.pipelines p
      JOIN crm.card_role_types r ON r.company_id = p.company_id AND r.id = p.sector_role_id AND NOT r.is_owner
     WHERE p.company_id = NEW.company_id AND p.id = NEW.pipeline_id AND NEW.owner_id IS NOT NULL
    ON CONFLICT (opportunity_id, role_id) DO NOTHING;
    RETURN NULL;
  END IF;

  IF (NEW.stage_id, NEW.created_at, NEW.last_movement_at, NEW.won_at, NEW.lost_at, NEW.lost_reason, NEW.lost_reason_id)
     IS DISTINCT FROM
     (OLD.stage_id, OLD.created_at, OLD.last_movement_at, OLD.won_at, OLD.lost_at, OLD.lost_reason, OLD.lost_reason_id) THEN
    UPDATE crm.card_passages
       SET stage_id = NEW.stage_id, entered_at = NEW.created_at, last_movement_at = NEW.last_movement_at,
           won_at = NEW.won_at, lost_at = NEW.lost_at, lost_reason = NEW.lost_reason,
           lost_reason_id = NEW.lost_reason_id
     WHERE opportunity_id = NEW.id AND pipeline_id = NEW.pipeline_id AND removed_at IS NULL;
  END IF;

  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    UPDATE crm.card_passages t
       SET responsible_id = NEW.owner_id
      FROM crm.pipelines p
      LEFT JOIN crm.card_role_types r ON r.company_id = p.company_id AND r.id = p.sector_role_id
     WHERE t.opportunity_id = NEW.id AND t.removed_at IS NULL
       AND p.company_id = t.company_id AND p.id = t.pipeline_id
       AND (r.is_owner
            OR (t.responsible_id IS NOT DISTINCT FROM OLD.owner_id
                AND (p.sector_role_id IS NULL
                     OR (t.pipeline_id = NEW.pipeline_id AND crm.role_holder(NEW.id, r.id) IS NULL))));
  END IF;
  RETURN NULL;
END;
$$;

-- Ganha um parâmetro no fim; as chamadas de antes continuam valendo.
DROP FUNCTION crm.move_opportunity(uuid, uuid, uuid, text, text);
CREATE FUNCTION crm.move_opportunity(
  p_opportunity_id     uuid,
  p_to_stage_id        uuid,
  p_expected_stage_id  uuid,
  p_lost_reason        text DEFAULT NULL,
  p_note               text DEFAULT NULL,
  p_lost_reason_id     uuid DEFAULT NULL
)
RETURNS crm.opportunities
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_opp     crm.opportunities;
  v_pass    crm.card_passages;
  v_to      crm.pipeline_stages;
  v_funnel  uuid;
  v_reason  text := NULLIF(btrim(COALESCE(p_lost_reason, '')), '');
BEGIN
  IF p_opportunity_id IS NULL OR NOT crm.can_see_opportunity(p_opportunity_id) THEN
    RAISE EXCEPTION 'Oportunidade não encontrada' USING ERRCODE = 'P0002';
  END IF;
  -- Trava o card: dois pedidos ao mesmo tempo entram em fila.
  SELECT * INTO v_opp FROM crm.opportunities WHERE id = p_opportunity_id FOR UPDATE;
  IF v_opp.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Oportunidade arquivada não pode ser movida' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO v_to FROM crm.pipeline_stages WHERE company_id = v_opp.company_id AND id = p_to_stage_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coluna não encontrada' USING ERRCODE = 'P0002';
  END IF;
  v_funnel := COALESCE(
    (SELECT s.pipeline_id FROM crm.pipeline_stages s WHERE s.company_id = v_opp.company_id AND s.id = p_expected_stage_id),
    v_to.pipeline_id);
  SELECT * INTO v_pass FROM crm.card_passages
   WHERE opportunity_id = v_opp.id AND pipeline_id = v_funnel AND removed_at IS NULL FOR UPDATE;
  IF NOT FOUND OR v_to.pipeline_id <> v_funnel THEN
    RAISE EXCEPTION 'O card só anda entre as colunas do mesmo funil. Para outro funil, use "Enviar para outro funil".'
      USING ERRCODE = '23514', HINT = 'cross_pipeline';
  END IF;
  IF NOT (crm.sees_all(v_opp.company_id) OR v_pass.responsible_id IS NOT DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'Só o responsável por este funil, gerente ou administrador podem mover o card'
      USING ERRCODE = '42501', HINT = 'not_responsible';
  END IF;
  IF p_expected_stage_id IS NOT NULL AND v_pass.stage_id <> p_expected_stage_id THEN
    RAISE EXCEPTION 'Esta oportunidade foi movida por outra pessoa. O funil foi atualizado; tente de novo.'
      USING ERRCODE = 'PT409', HINT = 'stage_conflict';
  END IF;
  IF v_pass.stage_id = p_to_stage_id THEN
    RETURN v_opp;
  END IF;

  IF v_funnel = v_opp.pipeline_id THEN
    -- Funil de origem: o card manda; o gatilho copia para a passagem.
    UPDATE crm.opportunities
       SET stage_id = p_to_stage_id, lost_reason = v_reason, lost_reason_id = p_lost_reason_id
     WHERE id = v_opp.id RETURNING * INTO v_opp;
  ELSE
    PERFORM 1 FROM crm.pipeline_stages WHERE id = v_to.id FOR SHARE;
    IF NOT EXISTS (SELECT 1 FROM crm.pipeline_stages WHERE id = v_to.id AND is_active) THEN
      RAISE EXCEPTION 'A etapa de destino está inativa' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM crm.pipelines WHERE id = v_funnel AND is_active) THEN
      RAISE EXCEPTION 'Este funil está desativado' USING ERRCODE = '23514', HINT = 'pipeline_inactive';
    END IF;
    -- Só o id informado: o nome do item já serve de texto.
    IF v_reason IS NULL AND p_lost_reason_id IS NOT NULL THEN
      SELECT r.name INTO v_reason FROM crm.loss_reasons r
       WHERE r.company_id = v_opp.company_id AND r.id = p_lost_reason_id AND NOT r.is_other;
    END IF;
    IF v_to.stage_type = 'lost' AND length(COALESCE(v_reason, '')) < 3 THEN
      RAISE EXCEPTION 'Informe o motivo da perda para mover para "%"', v_to.name USING ERRCODE = '23514';
    END IF;
    UPDATE crm.card_passages
       SET stage_id = v_to.id,
           last_movement_at = now(),
           won_at = CASE WHEN v_to.stage_type = 'won' THEN now() END,
           lost_at = CASE WHEN v_to.stage_type = 'lost' THEN now() END,
           lost_reason = CASE WHEN v_to.stage_type = 'lost' THEN v_reason END,
           lost_reason_id = CASE WHEN v_to.stage_type = 'lost' THEN p_lost_reason_id END
     WHERE id = v_pass.id
    RETURNING * INTO v_pass;
    -- Devolve o card com a etapa e as datas deste funil (é o que a tela mostra).
    v_opp.pipeline_id := v_funnel;
    v_opp.stage_id := v_pass.stage_id;
    v_opp.last_movement_at := v_pass.last_movement_at;
    v_opp.won_at := v_pass.won_at;
    v_opp.lost_at := v_pass.lost_at;
    v_opp.lost_reason := v_pass.lost_reason;
    v_opp.lost_reason_id := v_pass.lost_reason_id;
  END IF;

  IF p_note IS NOT NULL AND btrim(p_note) <> '' THEN
    INSERT INTO crm.notes (company_id, opportunity_id, client_id, pipeline_id, body)
    VALUES (v_opp.company_id, v_opp.id, v_opp.client_id, v_funnel, btrim(p_note));
  END IF;
  RETURN v_opp;
END;
$$;

CREATE OR REPLACE FUNCTION crm.create_opportunity(
  p_company_id   uuid,
  p_client_id    uuid,
  p_client       jsonb,
  p_opportunity  jsonb
)
RETURNS crm.opportunities
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_client_id   uuid := p_client_id;
  v_stage_id    uuid := NULLIF(p_opportunity ->> 'stage_id', '')::uuid;
  v_pipeline_id uuid := NULLIF(p_opportunity ->> 'pipeline_id', '')::uuid;
  v_opp         crm.opportunities;
BEGIN
  IF v_client_id IS NULL THEN
    IF p_client IS NULL OR NULLIF(btrim(p_client ->> 'name'), '') IS NULL THEN
      RAISE EXCEPTION 'Informe o cliente' USING ERRCODE = '23514';
    END IF;
    INSERT INTO crm.clients (company_id, client_type, name, phone, whatsapp, email, city, state, lead_source_id)
    VALUES (
      p_company_id,
      COALESCE(NULLIF(p_client ->> 'client_type', ''), 'pf'),
      btrim(p_client ->> 'name'),
      NULLIF(p_client ->> 'phone', ''),
      NULLIF(p_client ->> 'whatsapp', ''),
      NULLIF(btrim(p_client ->> 'email'), ''),
      NULLIF(btrim(p_client ->> 'city'), ''),
      NULLIF(upper(btrim(p_client ->> 'state')), ''),
      NULLIF(p_client ->> 'lead_source_id', '')::uuid
    )
    RETURNING id INTO v_client_id;
  END IF;

  IF v_stage_id IS NULL THEN
    SELECT s.id INTO v_stage_id
      FROM crm.pipeline_stages s
      JOIN crm.pipelines p ON p.company_id = s.company_id AND p.id = s.pipeline_id
     WHERE s.company_id = p_company_id AND s.is_active AND s.stage_type = 'open'
       AND CASE WHEN v_pipeline_id IS NULL THEN p.is_sales ELSE p.id = v_pipeline_id END
     ORDER BY s.position LIMIT 1;
    IF v_stage_id IS NULL THEN
      RAISE EXCEPTION 'O funil desta empresa ainda não tem etapas configuradas' USING ERRCODE = '23514';
    END IF;
  END IF;

  INSERT INTO crm.opportunities (
    company_id, client_id, pipeline_id, stage_id, owner_id, title, project_type, project_type_id,
    estimated_value, lead_source_id, expected_close_date, lost_reason, lost_reason_id
  ) VALUES (
    p_company_id,
    v_client_id,
    v_pipeline_id,
    v_stage_id,
    NULLIF(p_opportunity ->> 'owner_id', '')::uuid,
    btrim(COALESCE(p_opportunity ->> 'title', '')),
    NULLIF(btrim(p_opportunity ->> 'project_type'), ''),
    NULLIF(p_opportunity ->> 'project_type_id', '')::uuid,
    NULLIF(p_opportunity ->> 'estimated_value', '')::numeric,
    NULLIF(p_opportunity ->> 'lead_source_id', '')::uuid,
    NULLIF(p_opportunity ->> 'expected_close_date', '')::date,
    NULLIF(btrim(p_opportunity ->> 'lost_reason'), ''),
    NULLIF(p_opportunity ->> 'lost_reason_id', '')::uuid
  )
  RETURNING * INTO v_opp;

  RETURN v_opp;
END;
$$;

-- O quadro ganha as duas colunas novas no fim.
CREATE OR REPLACE VIEW crm.card_board WITH (security_invoker = true) AS
SELECT o.id, t.id AS passage_id, o.company_id, o.client_id, t.pipeline_id, t.stage_id,
       o.pipeline_id AS home_pipeline_id, o.origin_opportunity_id, o.owner_id, t.responsible_id,
       o.title, o.project_type, o.estimated_value, o.lead_source_id, o.expected_close_date, o.next_activity_at,
       t.last_movement_at, t.won_at, t.lost_at, t.lost_reason,
       t.entered_at AS created_at, o.created_at AS card_created_at, o.updated_at, o.archived_at, t.removed_at,
       (crm.sees_all(o.company_id) OR t.responsible_id IS NOT DISTINCT FROM auth.uid()) AS counts_for_me,
       ARRAY(SELECT x.pipeline_id FROM crm.card_passages x
              WHERE x.opportunity_id = o.id AND x.removed_at IS NULL AND x.id <> t.id
              ORDER BY x.entered_at, x.id) AS other_pipeline_ids,
       t.lost_reason_id, o.project_type_id
  FROM crm.card_passages t
  JOIN crm.opportunities o ON o.company_id = t.company_id AND o.id = t.opportunity_id;

-- Empresa nova: igual à 021, mais as origens novas e as duas listas.
CREATE OR REPLACE FUNCTION crm.setup_company_defaults(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sales uuid;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT crm.is_company_manager(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores e gerentes da empresa podem configurar o funil'
      USING ERRCODE = '42501';
  END IF;

  -- Só na primeira vez: funil apagado pelo administrador não volta.
  IF NOT EXISTS (SELECT 1 FROM crm.pipelines WHERE company_id = p_company_id) THEN
    INSERT INTO crm.pipelines (company_id, name, position, is_sales) VALUES (p_company_id, 'Vendas', 1, true);
    PERFORM crm.add_default_pipelines(p_company_id);
  END IF;
  SELECT id INTO v_sales FROM crm.pipelines WHERE company_id = p_company_id AND is_sales;

  IF NOT EXISTS (SELECT 1 FROM crm.pipeline_stages WHERE company_id = p_company_id AND pipeline_id = v_sales) THEN
    INSERT INTO crm.pipeline_stages (company_id, pipeline_id, name, position, stage_type, stage_key) VALUES
      (p_company_id, v_sales, 'Lead recebido',                 1, 'open', 'lead_received'),
      (p_company_id, v_sales, 'Primeiro contato',              2, 'open', 'first_contact'),
      (p_company_id, v_sales, 'Qualificação',                  3, 'open', 'qualification'),
      (p_company_id, v_sales, 'Visita técnica / Levantamento', 4, 'open', 'technical_visit'),
      (p_company_id, v_sales, 'Proposta em elaboração',        5, 'open', 'proposal_drafting'),
      (p_company_id, v_sales, 'Proposta enviada',              6, 'open', 'proposal_sent'),
      (p_company_id, v_sales, 'Negociação',                    7, 'open', 'negotiation'),
      (p_company_id, v_sales, 'Venda ganha',                   8, 'won',  'won'),
      (p_company_id, v_sales, 'Venda perdida',                 9, 'lost', 'lost');
  END IF;
  PERFORM crm.add_default_card_setup(p_company_id);

  IF NOT EXISTS (SELECT 1 FROM crm.lead_sources WHERE company_id = p_company_id) THEN
    INSERT INTO crm.lead_sources (company_id, name) VALUES
      (p_company_id, 'Indicação'),
      (p_company_id, 'WhatsApp'),
      (p_company_id, 'Instagram'),
      (p_company_id, 'Site'),
      (p_company_id, 'Google'),
      (p_company_id, 'Prospecção ativa'),
      (p_company_id, 'Parceiro'),
      (p_company_id, 'Cliente antigo'),
      (p_company_id, 'Anúncio pago'),
      (p_company_id, 'Loja / visita espontânea'),
      (p_company_id, 'Evento / feira'),
      (p_company_id, 'Outro');
  END IF;
  PERFORM crm.add_default_lists(p_company_id);
END;
$$;

-- ---------------------------------------------------------------------
-- 7. Minha conta
-- ---------------------------------------------------------------------
-- Troca de senha pela tela do CRM: só conta criada pelo CRM, sem vínculo no
-- Lion Systems e que não seja de super administrador (regra D33).
CREATE FUNCTION crm.my_account(p_company_id uuid)
RETURNS TABLE (full_name text, email text, commercial_role text, job_title text, can_change_password boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.full_name, u.email::text, m.commercial_role, m.job_title,
         EXISTS (SELECT 1 FROM crm.member_accounts a WHERE a.user_id = m.user_id)
           AND NOT EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.user_id = m.user_id)
           AND NOT crm.account_is_super_admin(m.user_id)
    FROM crm.members m
    LEFT JOIN auth.users u ON u.id = m.user_id
   WHERE m.company_id = p_company_id
     AND m.user_id = auth.uid()
     AND crm.is_company_member(p_company_id)
$$;

-- Cada um troca só o próprio nome, na empresa em uso.
CREATE FUNCTION crm.update_my_name(p_company_id uuid, p_full_name text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(regexp_replace(COALESCE(p_full_name, ''), '\s+', ' ', 'g'));
BEGIN
  IF NOT COALESCE(crm.is_company_member(p_company_id), false) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta empresa' USING ERRCODE = '42501';
  END IF;
  IF length(v_name) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'O nome precisa ter de 2 a 120 caracteres' USING ERRCODE = '23514', HINT = 'invalid_name';
  END IF;
  UPDATE crm.members SET full_name = v_name WHERE company_id = p_company_id AND user_id = auth.uid();
  RETURN v_name;
END;
$$;

-- ---------------------------------------------------------------------
-- 8. Privilégios: nada para visitante; gatilhos e funções internas fora da API
-- ---------------------------------------------------------------------
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
     WHERE p.pronamespace = 'crm'::regnamespace
       AND p.proname IN ('clean_text', 'logo_company_id', 'tg_company_profile', 'tg_list_item',
                         'tg_list_renamed', 'ensure_other_items', 'add_default_lists', 'tg_deal_lost_reason',
                         'tg_deal_project_type', 'move_opportunity', 'my_account', 'update_my_name')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
-- clean_text e logo_company_id são usadas por gatilho e política que rodam como o usuário.
GRANT EXECUTE ON FUNCTION crm.clean_text(text), crm.logo_company_id(text),
  crm.move_opportunity(uuid, uuid, uuid, text, text, uuid),
  crm.my_account(uuid), crm.update_my_name(uuid, text) TO authenticated;

-- A API do Supabase recarrega o desenho do banco (colunas e funções novas).
NOTIFY pgrst, 'reload schema';
