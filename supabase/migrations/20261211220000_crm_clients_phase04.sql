-- =====================================================================
-- Lion CRM · Migration 008 · Clientes (Fase 04)
-- ---------------------------------------------------------------------
-- 1. crm.is_valid_cpf_cnpj(): dígitos verificadores de CPF/CNPJ, inclusive
--    o CNPJ alfanumérico emitido pela Receita desde julho de 2026
--    (IN RFB 2.229/2024): 12 posições [0-9A-Z] + 2 dígitos numéricos.
-- 2. Gatilho de validação do cliente: documento válido e coerente com o
--    tipo (PF = CPF, PJ = CNPJ), checado só quando o documento muda, para
--    não travar registros antigos.
-- 3. crm.find_client_duplicates(): procura clientes parecidos (mesmo
--    documento, telefone/WhatsApp, e-mail ou nome) antes de salvar.
-- 4. crm.delete_client(): exclusão definitiva só para administradores e
--    só sem oportunidades; com oportunidades, o caminho é arquivar.
-- 5. Índices para pesquisa e para a contagem de oportunidades por cliente.
-- Todas as funções novas são SECURITY INVOKER: a RLS continua valendo.
-- Não toca no schema public (Lion-systems).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Validação de CPF/CNPJ
-- ---------------------------------------------------------------------
-- O formato aceito passa a incluir o CNPJ alfanumérico (letras maiúsculas).
ALTER TABLE crm.clients DROP CONSTRAINT clients_document_check;
ALTER TABLE crm.clients ADD CONSTRAINT clients_document_check
  CHECK (document IS NULL OR document ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$');

CREATE OR REPLACE FUNCTION crm.is_valid_cpf_cnpj(p_document text)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  d   int[];
  s   int;
  r   int;
  w1  int[] := ARRAY[5,4,3,2,9,8,7,6,5,4,3,2];
  w2  int[] := ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2];
  i   int;
BEGIN
  IF p_document IS NULL OR p_document !~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$' THEN
    RETURN false;
  END IF;
  -- Sequências repetidas (000..., 111...) passam no cálculo, mas são inválidas.
  -- Cada posição vale ascii - 48 (0-9 → 0-9; A-Z → 17-42), como define a Receita.
  IF p_document ~ '^(.)\1*$' THEN
    RETURN false;
  END IF;
  SELECT array_agg(ascii(substr(p_document, n, 1)) - 48 ORDER BY n) INTO d
    FROM generate_series(1, length(p_document)) AS n;

  IF length(p_document) = 11 THEN
    s := 0;
    FOR i IN 1..9 LOOP s := s + d[i] * (11 - i); END LOOP;
    r := (s * 10) % 11; IF r = 10 THEN r := 0; END IF;
    IF r <> d[10] THEN RETURN false; END IF;
    s := 0;
    FOR i IN 1..10 LOOP s := s + d[i] * (12 - i); END LOOP;
    r := (s * 10) % 11; IF r = 10 THEN r := 0; END IF;
    RETURN r = d[11];
  END IF;

  s := 0;
  FOR i IN 1..12 LOOP s := s + d[i] * w1[i]; END LOOP;
  r := s % 11; r := CASE WHEN r < 2 THEN 0 ELSE 11 - r END;
  IF r <> d[13] THEN RETURN false; END IF;
  s := 0;
  FOR i IN 1..13 LOOP s := s + d[i] * w2[i]; END LOOP;
  r := s % 11; r := CASE WHEN r < 2 THEN 0 ELSE 11 - r END;
  RETURN r = d[14];
END;
$$;
COMMENT ON FUNCTION crm.is_valid_cpf_cnpj(text) IS 'true quando o texto é um CPF (11 dígitos) ou CNPJ (14 posições, numérico ou alfanumérico) com dígitos verificadores corretos.';

-- ---------------------------------------------------------------------
-- 2. Gatilho de validação do cliente
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.tg_validate_client()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.name := btrim(NEW.name);
  IF NEW.email IS NOT NULL THEN
    NEW.email := lower(btrim(NEW.email));
    IF NEW.email = '' THEN NEW.email := NULL; END IF;
  END IF;

  IF NEW.document IS NOT NULL THEN
    NEW.document := NULLIF(upper(btrim(NEW.document)), '');
  END IF;

  IF NEW.document IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.document IS DISTINCT FROM OLD.document
          OR NEW.client_type IS DISTINCT FROM OLD.client_type) THEN
    IF NOT crm.is_valid_cpf_cnpj(NEW.document) THEN
      RAISE EXCEPTION 'CPF/CNPJ inválido.'
        USING ERRCODE = '23514', HINT = 'invalid_document';
    END IF;
    IF (NEW.client_type = 'pf' AND length(NEW.document) <> 11)
       OR (NEW.client_type = 'pj' AND length(NEW.document) <> 14) THEN
      RAISE EXCEPTION 'Pessoa física usa CPF (11 dígitos) e pessoa jurídica usa CNPJ (14 dígitos).'
        USING ERRCODE = '23514', HINT = 'document_type_mismatch';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER clients_validate BEFORE INSERT OR UPDATE ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.tg_validate_client();

-- ---------------------------------------------------------------------
-- 3. Duplicidades
-- ---------------------------------------------------------------------
-- Devolve até 10 clientes da empresa parecidos com os dados informados,
-- com os motivos ('document', 'phone', 'email', 'name'). Inclui arquivados
-- (archived_at preenchido) para o usuário restaurar em vez de duplicar.
CREATE OR REPLACE FUNCTION crm.find_client_duplicates(
  p_company_id  uuid,
  p_document    text DEFAULT NULL,
  p_phone       text DEFAULT NULL,
  p_whatsapp    text DEFAULT NULL,
  p_email       text DEFAULT NULL,
  p_name        text DEFAULT NULL,
  p_exclude_id  uuid DEFAULT NULL
)
RETURNS TABLE (
  id           uuid,
  name         text,
  client_type  text,
  document     text,
  phone        text,
  whatsapp     text,
  email        text,
  city         text,
  state        text,
  archived_at  timestamptz,
  reasons      text[]
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH input AS (
    SELECT NULLIF(upper(regexp_replace(p_document, '[^0-9A-Za-z]', '', 'g')), '') AS doc,
           array_remove(ARRAY[NULLIF(regexp_replace(p_phone, '\D', '', 'g'), ''),
                              NULLIF(regexp_replace(p_whatsapp, '\D', '', 'g'), '')], NULL) AS phones,
           NULLIF(lower(btrim(p_email)), '') AS mail,
           NULLIF(lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g')), '') AS nm
  ),
  matched AS (
    SELECT c.*,
           array_remove(ARRAY[
             CASE WHEN i.doc IS NOT NULL AND c.document = i.doc THEN 'document' END,
             CASE WHEN cardinality(i.phones) > 0
                   AND (c.phone = ANY (i.phones) OR c.whatsapp = ANY (i.phones)) THEN 'phone' END,
             CASE WHEN i.mail IS NOT NULL AND lower(c.email) = i.mail THEN 'email' END,
             CASE WHEN i.nm IS NOT NULL AND length(i.nm) >= 3
                   AND lower(regexp_replace(btrim(c.name), '\s+', ' ', 'g')) = i.nm THEN 'name' END
           ], NULL) AS why
      FROM crm.clients c, input i
     WHERE c.company_id = p_company_id
       AND (p_exclude_id IS NULL OR c.id <> p_exclude_id)
  )
  SELECT m.id, m.name, m.client_type, m.document, m.phone, m.whatsapp, m.email, m.city, m.state,
         m.archived_at, m.why
    FROM matched m
   WHERE cardinality(m.why) > 0
   ORDER BY ('document' = ANY (m.why)) DESC, m.archived_at NULLS FIRST, cardinality(m.why) DESC, m.name
   LIMIT 10
$$;
COMMENT ON FUNCTION crm.find_client_duplicates(uuid, text, text, text, text, text, uuid)
  IS 'Clientes da empresa parecidos com os dados informados (documento, telefone/WhatsApp, e-mail ou nome). SECURITY INVOKER: respeita a RLS.';

-- ---------------------------------------------------------------------
-- 4. Exclusão definitiva
-- ---------------------------------------------------------------------
-- Só administradores (a RLS de DELETE também exige). Recusa com PT409
-- (HTTP 409) se o cliente tiver oportunidades, inclusive arquivadas: o
-- caminho, nesse caso, é arquivar. Observações e atividades ligadas só ao
-- cliente (sem oportunidade) saem junto; se houver alguma ligada a uma
-- oportunidade (de outro cliente, após troca de cliente), também recusa.
-- O histórico (crm.audit_log) guarda tudo.
CREATE OR REPLACE FUNCTION crm.delete_client(p_client_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_company uuid;
BEGIN
  SELECT c.company_id INTO v_company FROM crm.clients c WHERE c.id = p_client_id FOR UPDATE;
  IF v_company IS NULL THEN
    RAISE EXCEPTION 'Cliente não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT crm.is_company_admin(v_company) THEN
    RAISE EXCEPTION 'Só administradores podem excluir clientes.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM crm.opportunities o WHERE o.company_id = v_company AND o.client_id = p_client_id) THEN
    RAISE EXCEPTION 'Este cliente tem oportunidades. Arquive em vez de excluir.'
      USING ERRCODE = 'PT409', HINT = 'client_has_opportunities';
  END IF;

  IF EXISTS (SELECT 1 FROM crm.notes n WHERE n.company_id = v_company AND n.client_id = p_client_id AND n.opportunity_id IS NOT NULL)
     OR EXISTS (SELECT 1 FROM crm.activities a WHERE a.company_id = v_company AND a.client_id = p_client_id AND a.opportunity_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Este cliente tem registros ligados a oportunidades. Arquive em vez de excluir.'
      USING ERRCODE = 'PT409', HINT = 'client_has_opportunities';
  END IF;

  DELETE FROM crm.notes n      WHERE n.company_id = v_company AND n.client_id = p_client_id AND n.opportunity_id IS NULL;
  DELETE FROM crm.activities a WHERE a.company_id = v_company AND a.client_id = p_client_id AND a.opportunity_id IS NULL;
  DELETE FROM crm.clients c    WHERE c.company_id = v_company AND c.id = p_client_id;
END;
$$;
COMMENT ON FUNCTION crm.delete_client(uuid) IS 'Exclui um cliente sem oportunidades (só administradores). SECURITY INVOKER.';

-- ---------------------------------------------------------------------
-- 5. Índices
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS clients_company_email_idx ON crm.clients (company_id, lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS clients_company_created_idx ON crm.clients (company_id, created_at DESC);

-- ---------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION crm.is_valid_cpf_cnpj(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION crm.tg_validate_client() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION crm.find_client_duplicates(uuid, text, text, text, text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION crm.delete_client(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  crm.is_valid_cpf_cnpj(text),
  crm.find_client_duplicates(uuid, text, text, text, text, text, uuid),
  crm.delete_client(uuid)
TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION crm.tg_validate_client() TO service_role;
