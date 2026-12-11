-- =====================================================================
-- Lion CRM · Migration 002 · Catálogos por empresa: etapas e origens
-- =====================================================================

CREATE TABLE crm.pipeline_stages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  position    integer NOT NULL CHECK (position >= 0),
  stage_type  text NOT NULL DEFAULT 'open' CHECK (stage_type IN ('open', 'won', 'lost')),
  color       text CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pipeline_stages_company_id_key UNIQUE (company_id, id)
);
CREATE UNIQUE INDEX pipeline_stages_company_name_key ON crm.pipeline_stages (company_id, lower(name));
CREATE INDEX pipeline_stages_company_position_idx ON crm.pipeline_stages (company_id, position);
COMMENT ON TABLE crm.pipeline_stages IS 'Etapas do funil por empresa. Configuráveis; stage_type marca ganho/perda.';

CREATE TABLE crm.lead_sources (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid NOT NULL,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_sources_company_id_key UNIQUE (company_id, id)
);
CREATE UNIQUE INDEX lead_sources_company_name_key ON crm.lead_sources (company_id, lower(name));
COMMENT ON TABLE crm.lead_sources IS 'Origens de lead por empresa (indicação, Instagram, WhatsApp...).';

CREATE TRIGGER pipeline_stages_lock_company BEFORE UPDATE ON crm.pipeline_stages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER pipeline_stages_updated_at BEFORE UPDATE ON crm.pipeline_stages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
CREATE TRIGGER lead_sources_lock_company BEFORE UPDATE ON crm.lead_sources
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER lead_sources_updated_at BEFORE UPDATE ON crm.lead_sources
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- Configuração inicial de uma empresa (etapas e origens padrão).
-- São configurações, não dados de exemplo. Só um admin comercial executa,
-- e só cria o que ainda não existe.
-- ---------------------------------------------------------------------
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
    INSERT INTO crm.pipeline_stages (company_id, name, position, stage_type) VALUES
      (p_company_id, 'Lead recebido',               1, 'open'),
      (p_company_id, 'Primeiro contato',            2, 'open'),
      (p_company_id, 'Qualificação',                3, 'open'),
      (p_company_id, 'Visita técnica / Levantamento', 4, 'open'),
      (p_company_id, 'Proposta em elaboração',      5, 'open'),
      (p_company_id, 'Proposta enviada',            6, 'open'),
      (p_company_id, 'Negociação',                  7, 'open'),
      (p_company_id, 'Venda ganha',                 8, 'won'),
      (p_company_id, 'Venda perdida',               9, 'lost');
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
