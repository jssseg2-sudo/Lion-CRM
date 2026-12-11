-- =====================================================================
-- Lion CRM · Migration 003 · Clientes, oportunidades, atividades e notas
-- ---------------------------------------------------------------------
-- Integridade entre empresas: as FKs são compostas (company_id, id), então
-- uma oportunidade da empresa A nunca aponta para cliente/etapa da empresa B.
-- Exclusões: preferir arquivamento (archived_at) para preservar o histórico.
-- =====================================================================

-- Preenche created_by com o usuário logado (ignora o valor enviado pelo cliente).
CREATE OR REPLACE FUNCTION crm.tg_set_created_by()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

-- Garante que o responsável (owner_id) é membro comercial ativo da empresa.
CREATE OR REPLACE FUNCTION crm.tg_validate_owner()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.owner_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id)
     AND NOT crm.is_active_member(NEW.company_id, NEW.owner_id) THEN
    RAISE EXCEPTION 'O responsável precisa ser um membro comercial ativo da empresa'
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- Clientes
-- ---------------------------------------------------------------------
CREATE TABLE crm.clients (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL,
  client_type     text NOT NULL DEFAULT 'pf' CHECK (client_type IN ('pf', 'pj')),
  name            text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 200),
  document        text CHECK (document IS NULL OR document ~ '^([0-9]{11}|[0-9]{14})$'),  -- CPF/CNPJ só dígitos
  phone           text CHECK (phone IS NULL OR phone ~ '^[0-9]{10,13}$'),
  whatsapp        text CHECK (whatsapp IS NULL OR whatsapp ~ '^[0-9]{10,13}$'),
  email           text CHECK (email IS NULL OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  postal_code     text CHECK (postal_code IS NULL OR postal_code ~ '^[0-9]{8}$'),
  street          text,
  street_number   text,
  district        text,
  city            text,
  state           text CHECK (state IS NULL OR state ~ '^[A-Z]{2}$'),
  lead_source_id  uuid,
  notes           text,
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  archived_at     timestamptz,
  CONSTRAINT clients_company_id_key UNIQUE (company_id, id),
  CONSTRAINT clients_lead_source_fk FOREIGN KEY (company_id, lead_source_id)
    REFERENCES crm.lead_sources (company_id, id) ON DELETE RESTRICT
);
-- Um CPF/CNPJ por empresa entre clientes não arquivados (detecção de duplicidade).
CREATE UNIQUE INDEX clients_company_document_key
  ON crm.clients (company_id, document) WHERE document IS NOT NULL AND archived_at IS NULL;
CREATE INDEX clients_company_name_idx ON crm.clients (company_id, lower(name));
CREATE INDEX clients_company_phone_idx ON crm.clients (company_id, phone) WHERE phone IS NOT NULL;
CREATE INDEX clients_company_whatsapp_idx ON crm.clients (company_id, whatsapp) WHERE whatsapp IS NOT NULL;

-- ---------------------------------------------------------------------
-- Oportunidades (cards do funil)
-- ---------------------------------------------------------------------
CREATE TABLE crm.opportunities (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           uuid NOT NULL,
  client_id            uuid NOT NULL,
  stage_id             uuid NOT NULL,
  owner_id             uuid,                      -- membro comercial responsável (auth.users.id)
  title                text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 200),
  project_type         text CHECK (project_type IS NULL OR length(project_type) <= 120),
  estimated_value      numeric(14,2) CHECK (estimated_value IS NULL OR estimated_value >= 0),
  lead_source_id       uuid,
  expected_close_date  date,
  next_activity_at     timestamptz,
  last_movement_at     timestamptz NOT NULL DEFAULT now(),
  won_at               timestamptz,
  lost_at              timestamptz,
  lost_reason          text,
  created_by           uuid,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  archived_at          timestamptz,
  CONSTRAINT opportunities_company_id_key UNIQUE (company_id, id),
  CONSTRAINT opportunities_client_fk FOREIGN KEY (company_id, client_id)
    REFERENCES crm.clients (company_id, id) ON DELETE RESTRICT,
  CONSTRAINT opportunities_stage_fk FOREIGN KEY (company_id, stage_id)
    REFERENCES crm.pipeline_stages (company_id, id) ON DELETE RESTRICT,
  CONSTRAINT opportunities_lead_source_fk FOREIGN KEY (company_id, lead_source_id)
    REFERENCES crm.lead_sources (company_id, id) ON DELETE RESTRICT
);
CREATE INDEX opportunities_company_stage_idx ON crm.opportunities (company_id, stage_id) WHERE archived_at IS NULL;
CREATE INDEX opportunities_company_owner_idx ON crm.opportunities (company_id, owner_id) WHERE archived_at IS NULL;
CREATE INDEX opportunities_company_client_idx ON crm.opportunities (company_id, client_id);
CREATE INDEX opportunities_company_movement_idx ON crm.opportunities (company_id, last_movement_at);

-- Ao mudar de etapa: atualiza last_movement_at e as datas de ganho/perda.
CREATE OR REPLACE FUNCTION crm.tg_opportunity_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_type text;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    SELECT s.stage_type INTO v_type FROM crm.pipeline_stages s
     WHERE s.company_id = NEW.company_id AND s.id = NEW.stage_id;
    NEW.last_movement_at := now();
    NEW.won_at  := CASE WHEN v_type = 'won'  THEN COALESCE(NEW.won_at, now())  ELSE NULL END;
    NEW.lost_at := CASE WHEN v_type = 'lost' THEN COALESCE(NEW.lost_at, now()) ELSE NULL END;
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------
-- Atividades (calendário e próximos passos)
-- ---------------------------------------------------------------------
CREATE TABLE crm.activities (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL,
  opportunity_id  uuid,
  client_id       uuid,
  activity_type   text NOT NULL CHECK (activity_type IN
                    ('call', 'whatsapp', 'meeting', 'technical_visit', 'proposal_delivery',
                     'negotiation', 'follow_up', 'other')),
  title           text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 200),
  description     text,
  due_at          timestamptz NOT NULL,
  completed_at    timestamptz,
  owner_id        uuid,
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT activities_target_check CHECK (opportunity_id IS NOT NULL OR client_id IS NOT NULL),
  CONSTRAINT activities_opportunity_fk FOREIGN KEY (company_id, opportunity_id)
    REFERENCES crm.opportunities (company_id, id) ON DELETE RESTRICT,
  CONSTRAINT activities_client_fk FOREIGN KEY (company_id, client_id)
    REFERENCES crm.clients (company_id, id) ON DELETE RESTRICT
);
CREATE INDEX activities_company_due_idx ON crm.activities (company_id, due_at);
CREATE INDEX activities_company_owner_due_idx ON crm.activities (company_id, owner_id, due_at);
CREATE INDEX activities_opportunity_idx ON crm.activities (company_id, opportunity_id);

-- ---------------------------------------------------------------------
-- Observações
-- ---------------------------------------------------------------------
CREATE TABLE crm.notes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL,
  opportunity_id  uuid,
  client_id       uuid,
  body            text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 10000),
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notes_target_check CHECK (opportunity_id IS NOT NULL OR client_id IS NOT NULL),
  CONSTRAINT notes_opportunity_fk FOREIGN KEY (company_id, opportunity_id)
    REFERENCES crm.opportunities (company_id, id) ON DELETE RESTRICT,
  CONSTRAINT notes_client_fk FOREIGN KEY (company_id, client_id)
    REFERENCES crm.clients (company_id, id) ON DELETE RESTRICT
);
CREATE INDEX notes_opportunity_idx ON crm.notes (company_id, opportunity_id, created_at);
CREATE INDEX notes_client_idx ON crm.notes (company_id, client_id, created_at);

-- ---------------------------------------------------------------------
-- Gatilhos
-- ---------------------------------------------------------------------
CREATE TRIGGER clients_created_by BEFORE INSERT ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_created_by();
CREATE TRIGGER clients_lock_company BEFORE UPDATE ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER clients_updated_at BEFORE UPDATE ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();

CREATE TRIGGER opportunities_created_by BEFORE INSERT ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_created_by();
CREATE TRIGGER opportunities_lock_company BEFORE UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER opportunities_validate_owner BEFORE INSERT OR UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_validate_owner();
CREATE TRIGGER opportunities_stage BEFORE INSERT OR UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_opportunity_stage();
CREATE TRIGGER opportunities_updated_at BEFORE UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();

CREATE TRIGGER activities_created_by BEFORE INSERT ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_created_by();
CREATE TRIGGER activities_lock_company BEFORE UPDATE ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER activities_validate_owner BEFORE INSERT OR UPDATE ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_validate_owner();
CREATE TRIGGER activities_updated_at BEFORE UPDATE ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();

CREATE TRIGGER notes_created_by BEFORE INSERT ON crm.notes
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_created_by();
CREATE TRIGGER notes_lock_company BEFORE UPDATE ON crm.notes
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER notes_updated_at BEFORE UPDATE ON crm.notes
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
