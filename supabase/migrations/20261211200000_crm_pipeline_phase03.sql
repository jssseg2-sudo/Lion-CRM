-- =====================================================================
-- Lion CRM · Migration 006 · Funil de vendas (Fase 03)
-- ---------------------------------------------------------------------
-- O que esta migration faz (somente no schema crm):
--   1. pipeline_stages.stage_key: identificador estável das etapas padrão
--      (permite achar "Proposta enviada" mesmo se a etapa for renomeada).
--   2. Regras de movimentação no banco: etapa de destino precisa estar
--      ativa; "Venda perdida" exige motivo; sair de "perdida" limpa o motivo.
--   3. Histórico: ignora colunas derivadas (last_movement_at e
--      next_activity_at) e guarda o NOME das etapas na movimentação.
--   4. crm.move_opportunity(): move com checagem de concorrência (se outra
--      pessoa moveu antes, recusa em vez de sobrescrever em silêncio) e
--      registra observação opcional na mesma transação.
--   5. crm.create_opportunity(): cria cliente (se novo) + oportunidade de
--      forma atômica.
--   6. next_activity_at mantido por gatilho a partir de crm.activities.
--   7. crm.company_directory(): nomes dos membros da empresa (responsáveis
--      e autores do histórico) sem abrir public.profiles.
-- Funções novas são SECURITY INVOKER (o RLS continua valendo), exceto
-- company_directory, que só lê perfis de membros da empresa do chamador.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Chave estável das etapas
-- ---------------------------------------------------------------------
ALTER TABLE crm.pipeline_stages
  ADD COLUMN stage_key text CHECK (stage_key IS NULL OR stage_key ~ '^[a-z_]{2,40}$');
CREATE UNIQUE INDEX pipeline_stages_company_stage_key
  ON crm.pipeline_stages (company_id, stage_key) WHERE stage_key IS NOT NULL;
COMMENT ON COLUMN crm.pipeline_stages.stage_key IS
  'Identificador estável das etapas padrão (lead_received ... lost). NULL para etapas criadas depois.';

UPDATE crm.pipeline_stages SET stage_key = CASE name
    WHEN 'Lead recebido' THEN 'lead_received'
    WHEN 'Primeiro contato' THEN 'first_contact'
    WHEN 'Qualificação' THEN 'qualification'
    WHEN 'Visita técnica / Levantamento' THEN 'technical_visit'
    WHEN 'Proposta em elaboração' THEN 'proposal_drafting'
    WHEN 'Proposta enviada' THEN 'proposal_sent'
    WHEN 'Negociação' THEN 'negotiation'
    WHEN 'Venda ganha' THEN 'won'
    WHEN 'Venda perdida' THEN 'lost'
  END
WHERE stage_key IS NULL;

CREATE OR REPLACE FUNCTION crm.setup_company_defaults(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT crm.is_company_admin(p_company_id) THEN
    RAISE EXCEPTION 'Apenas administradores comerciais da empresa podem configurar o funil'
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
-- 2. Regras de movimentação
-- ---------------------------------------------------------------------
ALTER TABLE crm.opportunities
  ADD CONSTRAINT opportunities_lost_reason_length CHECK (lost_reason IS NULL OR length(lost_reason) <= 1000);

CREATE OR REPLACE FUNCTION crm.tg_opportunity_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_type   text;
  v_active boolean;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    SELECT s.stage_type, s.is_active INTO v_type, v_active FROM crm.pipeline_stages s
     WHERE s.company_id = NEW.company_id AND s.id = NEW.stage_id;

    IF v_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'A etapa de destino está inativa' USING ERRCODE = '23514';
    END IF;

    IF v_type = 'lost' THEN
      IF NEW.lost_reason IS NULL OR length(btrim(NEW.lost_reason)) < 3 THEN
        RAISE EXCEPTION 'Informe o motivo da perda para mover para "Venda perdida"' USING ERRCODE = '23514';
      END IF;
      NEW.lost_reason := btrim(NEW.lost_reason);
    ELSE
      NEW.lost_reason := NULL;  -- o motivo anterior continua no histórico (audit_log)
    END IF;

    NEW.last_movement_at := now();
    NEW.won_at  := CASE WHEN v_type = 'won'  THEN COALESCE(NEW.won_at, now())  ELSE NULL END;
    NEW.lost_at := CASE WHEN v_type = 'lost' THEN COALESCE(NEW.lost_at, now()) ELSE NULL END;
  ELSIF NEW.lost_at IS NOT NULL
        AND (NEW.lost_reason IS NULL OR length(btrim(NEW.lost_reason)) < 3) THEN
    RAISE EXCEPTION 'Venda perdida precisa manter o motivo da perda' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- 3. Histórico
-- ---------------------------------------------------------------------
-- Colunas derivadas não geram linha de histórico: last_movement_at acompanha
-- a mudança de etapa (já registrada) e next_activity_at acompanha as
-- atividades (registradas com entity_type = 'activity').
CREATE OR REPLACE FUNCTION crm.row_diff(p_old jsonb, p_new jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_object_agg(k, jsonb_build_object('old', p_old -> k, 'new', p_new -> k)), '{}'::jsonb)
  FROM jsonb_object_keys(COALESCE(p_new, '{}'::jsonb) || COALESCE(p_old, '{}'::jsonb)) AS k
  WHERE k NOT IN ('updated_at', 'created_at', 'last_movement_at', 'next_activity_at')
    AND (p_old -> k) IS DISTINCT FROM (p_new -> k)
$$;

CREATE OR REPLACE FUNCTION crm.tg_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_entity  text := TG_ARGV[0];
  v_old     jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  v_new     jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  v_row     jsonb := COALESCE(v_new, v_old);
  v_changes jsonb;
  v_action  text;
  v_desc    text;
  v_from    text;
  v_to      text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'created';
    v_changes := crm.row_diff(NULL, v_new);
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'deleted';
    v_changes := crm.row_diff(v_old, NULL);
  ELSE
    v_changes := crm.row_diff(v_old, v_new);
    IF v_changes = '{}'::jsonb THEN
      RETURN NULL;  -- nada mudou de fato
    END IF;
    v_action := 'updated';

    IF v_entity = 'opportunity' AND v_changes ? 'stage_id' THEN
      v_action := 'stage_changed';
      SELECT name INTO v_from FROM crm.pipeline_stages
       WHERE company_id = (v_row ->> 'company_id')::uuid AND id = (v_old ->> 'stage_id')::uuid;
      SELECT name INTO v_to FROM crm.pipeline_stages
       WHERE company_id = (v_row ->> 'company_id')::uuid AND id = (v_new ->> 'stage_id')::uuid;
      v_desc := format('Etapa alterada de "%s" para "%s"', v_from, v_to);
      -- O nome fica gravado: o histórico continua legível se a etapa for renomeada.
      v_changes := v_changes || jsonb_build_object('stage_name', jsonb_build_object('old', v_from, 'new', v_to));
    ELSIF v_entity = 'opportunity' AND v_changes ? 'owner_id' THEN
      v_action := 'owner_changed';
      v_desc := 'Responsável alterado';
    ELSIF v_changes ? 'archived_at' AND (v_new ->> 'archived_at') IS NOT NULL THEN
      v_action := 'archived';
    END IF;
  END IF;

  INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
  VALUES ((v_row ->> 'company_id')::uuid, v_entity, (v_row ->> 'id')::uuid, v_action, v_desc, v_changes, auth.uid());

  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------
-- 4. Mover oportunidade (arrastar e soltar)
-- ---------------------------------------------------------------------
-- p_expected_stage_id = etapa em que o card estava na tela do usuário.
-- Se outra pessoa já moveu, devolve erro PT409 (HTTP 409 no PostgREST).
CREATE OR REPLACE FUNCTION crm.move_opportunity(
  p_opportunity_id     uuid,
  p_to_stage_id        uuid,
  p_expected_stage_id  uuid,
  p_lost_reason        text DEFAULT NULL,
  p_note               text DEFAULT NULL
)
RETURNS crm.opportunities
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_opp crm.opportunities;
BEGIN
  SELECT * INTO v_opp FROM crm.opportunities WHERE id = p_opportunity_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oportunidade não encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_opp.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Oportunidade arquivada não pode ser movida' USING ERRCODE = '23514';
  END IF;
  IF p_expected_stage_id IS NOT NULL AND v_opp.stage_id IS DISTINCT FROM p_expected_stage_id THEN
    RAISE EXCEPTION 'Esta oportunidade foi movida por outra pessoa. O funil foi atualizado; tente de novo.'
      USING ERRCODE = 'PT409', HINT = 'stage_conflict';
  END IF;
  IF v_opp.stage_id = p_to_stage_id THEN
    RETURN v_opp;
  END IF;

  UPDATE crm.opportunities
     SET stage_id = p_to_stage_id,
         lost_reason = NULLIF(btrim(COALESCE(p_lost_reason, '')), '')
   WHERE id = p_opportunity_id
  RETURNING * INTO v_opp;

  IF p_note IS NOT NULL AND btrim(p_note) <> '' THEN
    INSERT INTO crm.notes (company_id, opportunity_id, client_id, body)
    VALUES (v_opp.company_id, v_opp.id, v_opp.client_id, btrim(p_note));
  END IF;

  RETURN v_opp;
END;
$$;

-- ---------------------------------------------------------------------
-- 5. Criar oportunidade (com cliente novo ou existente) de forma atômica
-- ---------------------------------------------------------------------
-- p_client (só quando p_client_id é NULL): client_type, name, phone,
--   whatsapp, email, city, state, lead_source_id.
-- p_opportunity: title, project_type, estimated_value, lead_source_id,
--   owner_id, stage_id (padrão: primeira etapa aberta ativa), expected_close_date.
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
  v_client_id uuid := p_client_id;
  v_stage_id  uuid := NULLIF(p_opportunity ->> 'stage_id', '')::uuid;
  v_opp       crm.opportunities;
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
    SELECT s.id INTO v_stage_id FROM crm.pipeline_stages s
     WHERE s.company_id = p_company_id AND s.is_active AND s.stage_type = 'open'
     ORDER BY s.position LIMIT 1;
    IF v_stage_id IS NULL THEN
      RAISE EXCEPTION 'O funil desta empresa ainda não tem etapas configuradas' USING ERRCODE = '23514';
    END IF;
  END IF;

  INSERT INTO crm.opportunities (
    company_id, client_id, stage_id, owner_id, title, project_type,
    estimated_value, lead_source_id, expected_close_date, lost_reason
  ) VALUES (
    p_company_id,
    v_client_id,
    v_stage_id,
    NULLIF(p_opportunity ->> 'owner_id', '')::uuid,
    btrim(COALESCE(p_opportunity ->> 'title', '')),
    NULLIF(btrim(p_opportunity ->> 'project_type'), ''),
    NULLIF(p_opportunity ->> 'estimated_value', '')::numeric,
    NULLIF(p_opportunity ->> 'lead_source_id', '')::uuid,
    NULLIF(p_opportunity ->> 'expected_close_date', '')::date,
    NULLIF(btrim(p_opportunity ->> 'lost_reason'), '')
  )
  RETURNING * INTO v_opp;

  RETURN v_opp;
END;
$$;

-- ---------------------------------------------------------------------
-- 6. Próxima atividade da oportunidade
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.tg_sync_next_activity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_ids uuid[] := array_remove(ARRAY[
    CASE WHEN TG_OP <> 'INSERT' THEN OLD.opportunity_id END,
    CASE WHEN TG_OP <> 'DELETE' THEN NEW.opportunity_id END
  ], NULL);
BEGIN
  IF cardinality(v_ids) = 0 THEN
    RETURN NULL;
  END IF;
  UPDATE crm.opportunities o
     SET next_activity_at = n.next_at
    FROM (
      SELECT o2.id,
             (SELECT min(a.due_at) FROM crm.activities a
               WHERE a.company_id = o2.company_id AND a.opportunity_id = o2.id AND a.completed_at IS NULL) AS next_at
        FROM crm.opportunities o2
       WHERE o2.id = ANY (v_ids)
    ) n
   WHERE o.id = n.id AND o.next_activity_at IS DISTINCT FROM n.next_at;
  RETURN NULL;
END;
$$;

CREATE TRIGGER activities_sync_next_activity
  AFTER INSERT OR UPDATE OF due_at, completed_at, opportunity_id OR DELETE ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_sync_next_activity();

CREATE INDEX activities_open_by_opportunity_idx
  ON crm.activities (company_id, opportunity_id, due_at) WHERE completed_at IS NULL;

-- ---------------------------------------------------------------------
-- 7. Diretório de membros da empresa (nomes para o funil e o histórico)
-- ---------------------------------------------------------------------
-- Devolve linhas só se quem chama for membro comercial ativo da empresa.
-- Inclui membros inativos (is_active = false) para o histórico continuar
-- mostrando quem fez cada ação.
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
         p.email,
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
   ORDER BY lower(COALESCE(p.full_name, p.email, ''))
$$;

-- ---------------------------------------------------------------------
-- Privilégios das funções novas
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  crm.move_opportunity(uuid, uuid, uuid, text, text),
  crm.create_opportunity(uuid, uuid, jsonb, jsonb),
  crm.company_directory(uuid),
  crm.tg_sync_next_activity()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  crm.move_opportunity(uuid, uuid, uuid, text, text),
  crm.create_opportunity(uuid, uuid, jsonb, jsonb),
  crm.company_directory(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION
  crm.move_opportunity(uuid, uuid, uuid, text, text),
  crm.create_opportunity(uuid, uuid, jsonb, jsonb),
  crm.company_directory(uuid),
  crm.tg_sync_next_activity()
TO service_role;
