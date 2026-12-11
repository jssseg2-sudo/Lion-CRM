-- =====================================================================
-- Lion CRM · Migration 004 · Histórico / auditoria reutilizável
-- ---------------------------------------------------------------------
-- crm.audit_log é append-only: usuários só leem (da própria empresa).
-- As linhas são gravadas por gatilhos SECURITY DEFINER, então nenhuma
-- movimentação de etapa, de responsável ou alteração cadastral se perde
-- silenciosamente. Outros módulos (propostas, contratos, WhatsApp) usam
-- a mesma tabela com outro entity_type.
-- =====================================================================

CREATE TABLE crm.audit_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id   uuid NOT NULL,
  entity_type  text NOT NULL,     -- 'client' | 'opportunity' | 'activity' | 'note' | 'member' | 'pipeline_stage' | 'lead_source' | ...
  entity_id    uuid NOT NULL,
  action       text NOT NULL,     -- 'created' | 'updated' | 'stage_changed' | 'owner_changed' | 'archived' | 'deleted' | ...
  description  text,
  changes      jsonb NOT NULL DEFAULT '{}'::jsonb,   -- { campo: { "old": ..., "new": ... } }
  actor_id     uuid,              -- auth.uid() de quem fez a ação (NULL = sistema/service_role)
  occurred_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_entity_idx ON crm.audit_log (company_id, entity_type, entity_id, occurred_at DESC);
CREATE INDEX audit_log_company_time_idx ON crm.audit_log (company_id, occurred_at DESC);
COMMENT ON TABLE crm.audit_log IS 'Histórico cronológico e auditoria de todos os módulos do CRM (append-only).';

-- Diferença entre duas versões da linha, ignorando colunas técnicas.
CREATE OR REPLACE FUNCTION crm.row_diff(p_old jsonb, p_new jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_object_agg(k, jsonb_build_object('old', p_old -> k, 'new', p_new -> k)), '{}'::jsonb)
  FROM jsonb_object_keys(COALESCE(p_new, '{}'::jsonb) || COALESCE(p_old, '{}'::jsonb)) AS k
  WHERE k NOT IN ('updated_at', 'created_at')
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

CREATE TRIGGER members_audit AFTER INSERT OR UPDATE OR DELETE ON crm.members
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('member');
CREATE TRIGGER pipeline_stages_audit AFTER INSERT OR UPDATE OR DELETE ON crm.pipeline_stages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('pipeline_stage');
CREATE TRIGGER lead_sources_audit AFTER INSERT OR UPDATE OR DELETE ON crm.lead_sources
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('lead_source');
CREATE TRIGGER clients_audit AFTER INSERT OR UPDATE OR DELETE ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('client');
CREATE TRIGGER opportunities_audit AFTER INSERT OR UPDATE OR DELETE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('opportunity');
CREATE TRIGGER activities_audit AFTER INSERT OR UPDATE OR DELETE ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('activity');
CREATE TRIGGER notes_audit AFTER INSERT OR UPDATE OR DELETE ON crm.notes
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('note');
