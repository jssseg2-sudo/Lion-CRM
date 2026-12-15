-- =====================================================================
-- Lion CRM · Migration 021 · Card único em vários funis (Fase 08.1a)
-- ---------------------------------------------------------------------
-- O negócio é UM só (1 cliente, 1 título, 1 valor, 1 histórico). Ele tem
-- uma "passagem" em cada funil: etapa, responsável e datas próprios, com no
-- máximo 1 passagem ativa por funil.
--
--   * A passagem do funil em que o card nasceu (opportunities.pipeline_id) é
--     a cópia fiel das colunas do card: o gatilho escreve nela, ninguém mais.
--   * As outras passagens só mudam pelas funções desta migration.
--   * Sequência entre funis, papéis do card e papel do setor: só o admin.
--   * Quem tem papel no card, ou é responsável por uma passagem, vê o card
--     inteiro. Gerente, supervisor e administrador continuam vendo tudo.
--   * As cópias da migration 019 viram passagens do negócio de origem.
-- Somente o schema crm muda.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Papéis do card (lista da empresa) e papel do setor de cada funil
-- ---------------------------------------------------------------------
CREATE TABLE crm.card_role_types (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  name       text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  position   integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true,
  -- "Vendedor (dono)": quem ocupa é o responsável do negócio (opportunities.owner_id).
  is_owner   boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT card_role_types_company_id_key UNIQUE (company_id, id),
  CONSTRAINT card_role_types_owner_stays_active CHECK (NOT is_owner OR is_active)
);
CREATE UNIQUE INDEX card_role_types_name_key ON crm.card_role_types (company_id, lower(btrim(name)));
CREATE UNIQUE INDEX card_role_types_owner_key ON crm.card_role_types (company_id) WHERE is_owner;

ALTER TABLE crm.pipelines
  ADD COLUMN sector_role_id uuid,
  ADD CONSTRAINT pipelines_sector_role_fk FOREIGN KEY (company_id, sector_role_id)
    REFERENCES crm.card_role_types (company_id, id);
COMMENT ON COLUMN crm.pipelines.sector_role_id IS
  'Papel do setor: quem ocupa este papel no card é o responsável da passagem neste funil.';

-- Uma pessoa por papel em cada card. O papel "dono" não entra aqui.
CREATE TABLE crm.card_roles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL,
  opportunity_id uuid NOT NULL,
  role_id        uuid NOT NULL,
  user_id        uuid NOT NULL,
  assigned_by    uuid,
  assigned_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT card_roles_one_person UNIQUE (opportunity_id, role_id),
  CONSTRAINT card_roles_opportunity_fk FOREIGN KEY (company_id, opportunity_id)
    REFERENCES crm.opportunities (company_id, id) ON DELETE CASCADE,
  CONSTRAINT card_roles_role_fk FOREIGN KEY (company_id, role_id)
    REFERENCES crm.card_role_types (company_id, id)
);
CREATE INDEX card_roles_user_idx ON crm.card_roles (user_id, opportunity_id);

-- ---------------------------------------------------------------------
-- 2. Passagens do card pelos funis
-- ---------------------------------------------------------------------
CREATE TABLE crm.card_passages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL,
  opportunity_id   uuid NOT NULL,
  pipeline_id      uuid NOT NULL,
  stage_id         uuid NOT NULL,
  responsible_id   uuid,
  entered_at       timestamptz NOT NULL DEFAULT now(),
  last_movement_at timestamptz NOT NULL DEFAULT now(),
  won_at           timestamptz,
  lost_at          timestamptz,
  lost_reason      text CHECK (lost_reason IS NULL OR length(lost_reason) <= 1000),
  removed_at       timestamptz,
  converted_from_id uuid,  -- cópia da migration 019 que virou esta passagem
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT card_passages_opportunity_fk FOREIGN KEY (company_id, opportunity_id)
    REFERENCES crm.opportunities (company_id, id) ON DELETE CASCADE,
  CONSTRAINT card_passages_pipeline_fk FOREIGN KEY (company_id, pipeline_id)
    REFERENCES crm.pipelines (company_id, id),
  CONSTRAINT card_passages_stage_fk FOREIGN KEY (company_id, pipeline_id, stage_id)
    REFERENCES crm.pipeline_stages (company_id, pipeline_id, id)
);
-- A regra principal: uma passagem ativa por funil (vale também na disputa).
CREATE UNIQUE INDEX card_passages_one_per_pipeline
  ON crm.card_passages (opportunity_id, pipeline_id) WHERE removed_at IS NULL;
CREATE INDEX card_passages_board_idx ON crm.card_passages (company_id, pipeline_id) WHERE removed_at IS NULL;
CREATE INDEX card_passages_stage_idx ON crm.card_passages (company_id, stage_id);
CREATE INDEX card_passages_responsible_idx ON crm.card_passages (responsible_id, opportunity_id) WHERE removed_at IS NULL;

-- ---------------------------------------------------------------------
-- 3. Sequência entre funis
-- ---------------------------------------------------------------------
CREATE TABLE crm.pipeline_sequences (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id       uuid NOT NULL,
  from_pipeline_id uuid NOT NULL,
  from_stage_id    uuid,          -- nulo = qualquer coluna de ganho/concluído
  to_pipeline_id   uuid NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pipeline_sequences_from_fk FOREIGN KEY (company_id, from_pipeline_id)
    REFERENCES crm.pipelines (company_id, id) ON DELETE CASCADE,
  CONSTRAINT pipeline_sequences_to_fk FOREIGN KEY (company_id, to_pipeline_id)
    REFERENCES crm.pipelines (company_id, id) ON DELETE CASCADE,
  CONSTRAINT pipeline_sequences_stage_fk FOREIGN KEY (company_id, from_pipeline_id, from_stage_id)
    REFERENCES crm.pipeline_stages (company_id, pipeline_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX pipeline_sequences_key ON crm.pipeline_sequences
  (company_id, from_pipeline_id, to_pipeline_id, COALESCE(from_stage_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------
-- 4. Atividades e observações guardam o funil em que foram criadas
-- ---------------------------------------------------------------------
ALTER TABLE crm.activities
  ADD COLUMN pipeline_id uuid,
  ADD CONSTRAINT activities_pipeline_fk FOREIGN KEY (company_id, pipeline_id)
    REFERENCES crm.pipelines (company_id, id);
ALTER TABLE crm.notes
  ADD COLUMN pipeline_id uuid,
  ADD CONSTRAINT notes_pipeline_fk FOREIGN KEY (company_id, pipeline_id)
    REFERENCES crm.pipelines (company_id, id);
ALTER TABLE crm.opportunities
  ADD COLUMN merged_into_id uuid,  -- cópia que virou passagem de outro card
  ADD CONSTRAINT opportunities_merged_fk FOREIGN KEY (company_id, merged_into_id)
    REFERENCES crm.opportunities (company_id, id);
CREATE INDEX opportunities_merged_idx ON crm.opportunities (merged_into_id) WHERE merged_into_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- 5. Conversão dos dados de hoje (sem gatilhos: nada de datas novas)
-- ---------------------------------------------------------------------
ALTER TABLE crm.opportunities DISABLE TRIGGER USER;
ALTER TABLE crm.activities DISABLE TRIGGER USER;
ALTER TABLE crm.notes DISABLE TRIGGER USER;

-- 5.1 Todo card ganha a passagem do funil em que está.
INSERT INTO crm.card_passages (company_id, opportunity_id, pipeline_id, stage_id, responsible_id,
  entered_at, last_movement_at, won_at, lost_at, lost_reason)
SELECT company_id, id, pipeline_id, stage_id, owner_id, created_at, last_movement_at, won_at, lost_at, lost_reason
  FROM crm.opportunities;
UPDATE crm.activities a SET pipeline_id = o.pipeline_id
  FROM crm.opportunities o WHERE o.company_id = a.company_id AND o.id = a.opportunity_id;
UPDATE crm.notes n SET pipeline_id = o.pipeline_id
  FROM crm.opportunities o WHERE o.company_id = n.company_id AND o.id = n.opportunity_id;

-- 5.2 Cópias que podem virar passagem do card de origem (a "raiz" da corrente).
-- Ficam como cards separados os casos que não cabem na regra: cópia ativa de
-- origem arquivada, ou segunda passagem ativa no mesmo funil.
CREATE TEMP TABLE crm_merge ON COMMIT DROP AS
WITH RECURSIVE up (copy_id, ancestor_id) AS (
  SELECT id, origin_opportunity_id FROM crm.opportunities WHERE origin_opportunity_id IS NOT NULL
  UNION
  SELECT u.copy_id, o.origin_opportunity_id FROM up u
    JOIN crm.opportunities o ON o.id = u.ancestor_id WHERE o.origin_opportunity_id IS NOT NULL
),
candidates AS (
  SELECT c.id AS copy_id, r.id AS root_id, c.company_id, c.pipeline_id, c.archived_at,
         row_number() OVER (PARTITION BY r.id, c.pipeline_id, c.archived_at IS NULL ORDER BY c.created_at, c.id) AS nth
    FROM up u
    JOIN crm.opportunities r ON r.id = u.ancestor_id AND r.origin_opportunity_id IS NULL
    JOIN crm.opportunities c ON c.id = u.copy_id
   WHERE r.client_id = c.client_id
     AND NOT (c.archived_at IS NULL AND r.archived_at IS NOT NULL)
     AND (c.archived_at IS NOT NULL OR c.pipeline_id <> r.pipeline_id)
)
SELECT copy_id, root_id, company_id, pipeline_id, archived_at FROM candidates
 WHERE archived_at IS NOT NULL OR nth = 1;

INSERT INTO crm.card_passages (company_id, opportunity_id, pipeline_id, stage_id, responsible_id,
  entered_at, last_movement_at, won_at, lost_at, lost_reason, removed_at, converted_from_id)
SELECT c.company_id, m.root_id, c.pipeline_id, c.stage_id, c.owner_id,
       c.created_at, c.last_movement_at, c.won_at, c.lost_at, c.lost_reason,
       -- Cópia arquivada vira passagem retirada. No mesmo funil da origem também (não cabem duas).
       c.archived_at, c.id
  FROM crm_merge m JOIN crm.opportunities c ON c.id = m.copy_id;

-- Cópia ativa em "Vendas": o número dos relatórios é o dela (valor, origem e vendedor).
UPDATE crm.opportunities r
   SET estimated_value = c.estimated_value, lead_source_id = c.lead_source_id, owner_id = c.owner_id
  FROM crm_merge m
  JOIN crm.opportunities c ON c.id = m.copy_id
  JOIN crm.pipelines p ON p.company_id = c.company_id AND p.id = c.pipeline_id AND p.is_sales
 WHERE r.id = m.root_id AND m.archived_at IS NULL;

UPDATE crm.activities a SET opportunity_id = m.root_id
  FROM crm_merge m WHERE a.company_id = m.company_id AND a.opportunity_id = m.copy_id;
UPDATE crm.notes n SET opportunity_id = m.root_id
  FROM crm_merge m WHERE n.company_id = m.company_id AND n.opportunity_id = m.copy_id;

UPDATE crm.opportunities c
   SET merged_into_id = m.root_id, archived_at = COALESCE(c.archived_at, now()), next_activity_at = NULL
  FROM crm_merge m WHERE c.id = m.copy_id;

UPDATE crm.opportunities r
   SET next_activity_at = (SELECT min(a.due_at) FROM crm.activities a
                            WHERE a.company_id = r.company_id AND a.opportunity_id = r.id AND a.completed_at IS NULL)
 WHERE r.id IN (SELECT root_id FROM crm_merge);

INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes)
SELECT m.company_id, 'opportunity', m.root_id, 'card_merged',
       format('Card do funil "%s" unido a este (card único)', p.name),
       jsonb_build_object('merged_opportunity_id', m.copy_id,
                          'pipeline_id', jsonb_build_object('old', NULL, 'new', m.pipeline_id))
  FROM crm_merge m JOIN crm.pipelines p ON p.company_id = m.company_id AND p.id = m.pipeline_id;

ALTER TABLE crm.opportunities ENABLE TRIGGER USER;
ALTER TABLE crm.activities ENABLE TRIGGER USER;
ALTER TABLE crm.notes ENABLE TRIGGER USER;

-- Daqui em diante toda atividade ou nota de um card tem funil.
ALTER TABLE crm.activities ADD CONSTRAINT activities_pipeline_required
  CHECK (opportunity_id IS NULL OR pipeline_id IS NOT NULL);
ALTER TABLE crm.notes ADD CONSTRAINT notes_pipeline_required
  CHECK (opportunity_id IS NULL OR pipeline_id IS NOT NULL);

-- A ligação antiga entre cópias deixa de existir como regra.
DROP INDEX crm.opportunities_sent_once_key;
DROP TRIGGER opportunities_audit_sent ON crm.opportunities;
DROP FUNCTION crm.tg_audit_sent_card();

CREATE OR REPLACE FUNCTION crm.tg_guard_origin()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- current_user só é authenticated/anon em escrita vinda direto da API.
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' AND (NEW.origin_opportunity_id IS NOT NULL OR NEW.merged_into_id IS NOT NULL) THEN
      RAISE EXCEPTION 'A ligação entre os cards não pode ser alterada' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' AND (NEW.origin_opportunity_id IS DISTINCT FROM OLD.origin_opportunity_id
                             OR NEW.merged_into_id IS DISTINCT FROM OLD.merged_into_id) THEN
      RAISE EXCEPTION 'A ligação entre os cards não pode ser alterada' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.merged_into_id IS NOT NULL AND NEW.archived_at IS NULL THEN
    RAISE EXCEPTION 'Este card foi unido a outro e não pode ser desarquivado' USING ERRCODE = '23514', HINT = 'merged_card';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER opportunities_guard_origin ON crm.opportunities;
CREATE TRIGGER opportunities_guard_origin
  BEFORE INSERT OR UPDATE OF origin_opportunity_id, merged_into_id, archived_at ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_guard_origin();

-- ---------------------------------------------------------------------
-- 6. Quem participa do card e quem enxerga o quê
-- ---------------------------------------------------------------------
-- A pessoa tem papel no card ou é responsável por uma passagem dele?
CREATE FUNCTION crm.user_in_card(p_opportunity_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.card_roles r
                  WHERE r.opportunity_id = p_opportunity_id AND r.user_id = p_user_id)
      OR EXISTS (SELECT 1 FROM crm.card_passages t
                  WHERE t.opportunity_id = p_opportunity_id AND t.responsible_id = p_user_id AND t.removed_at IS NULL)
$$;

CREATE FUNCTION crm.is_card_participant(p_opportunity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT crm.user_in_card(p_opportunity_id, auth.uid()) $$;

-- Card unido: vale a visibilidade do card que ficou (o histórico antigo vem junto).
CREATE OR REPLACE FUNCTION crm.can_see_opportunity(p_opportunity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.opportunities x
      JOIN crm.opportunities o ON o.id = COALESCE(x.merged_into_id, x.id)
     WHERE x.id = p_opportunity_id
       AND crm.is_company_member(o.company_id)
       AND (crm.sees_all(o.company_id) OR o.owner_id = auth.uid() OR crm.is_card_participant(o.id))
  )
$$;

CREATE FUNCTION crm.participates_in_client(p_client_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.opportunities o
                  WHERE o.client_id = p_client_id AND o.archived_at IS NULL AND crm.user_in_card(o.id, auth.uid()))
$$;

CREATE OR REPLACE FUNCTION crm.can_see_client(p_client_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.clients c
     WHERE c.id = p_client_id
       AND crm.is_company_member(c.company_id)
       AND (crm.sees_all(c.company_id) OR c.created_by = auth.uid() OR crm.owns_client_deal(c.id)
            OR crm.participates_in_client(c.id))
  )
$$;

CREATE OR REPLACE FUNCTION crm.can_see_activity(p_activity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.activities a
     WHERE a.id = p_activity_id
       AND crm.is_company_member(a.company_id)
       AND (crm.sees_all(a.company_id) OR a.owner_id = auth.uid()
            OR (a.opportunity_id IS NOT NULL AND crm.can_see_opportunity(a.opportunity_id)))
  )
$$;

-- Ver o cliente por participar de um card não deixa abrir outro negócio para ele
-- (isso daria, por tabela, o direito de editar o cadastro).
CREATE OR REPLACE FUNCTION crm.tg_guard_opportunity()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NOT crm.is_company_member(NEW.company_id) OR crm.sees_all(NEW.company_id) THEN
    RETURN NEW;  -- quem não é membro é barrado pelo RLS
  END IF;
  IF TG_OP = 'INSERT' AND NEW.owner_id IS NULL THEN
    NEW.owner_id := auth.uid();
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.owner_id <> auth.uid())
     OR (TG_OP = 'UPDATE' AND NEW.owner_id IS DISTINCT FROM OLD.owner_id) THEN
    RAISE EXCEPTION 'Só supervisor, gerente ou administrador podem passar um negócio para outra pessoa'
      USING ERRCODE = '42501', HINT = 'transfer_not_allowed';
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.client_id IS DISTINCT FROM OLD.client_id)
     AND NOT (crm.owns_client_deal(NEW.client_id)
              OR EXISTS (SELECT 1 FROM crm.clients c
                          WHERE c.id = NEW.client_id AND c.created_by = auth.uid())) THEN
    RAISE EXCEPTION 'Cliente não encontrado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- Ver o card inteiro. Editar o negócio e o cliente continua como antes.
DROP POLICY clients_select ON crm.clients;
CREATE POLICY clients_select ON crm.clients FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR created_by = auth.uid() OR crm.owns_client_deal(id)
              OR crm.participates_in_client(id)));
DROP POLICY opportunities_select ON crm.opportunities;
CREATE POLICY opportunities_select ON crm.opportunities FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR owner_id = auth.uid() OR crm.is_card_participant(id)));
DROP POLICY activities_select ON crm.activities;
CREATE POLICY activities_select ON crm.activities FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR owner_id = auth.uid()
              OR (opportunity_id IS NOT NULL AND crm.can_see_opportunity(opportunity_id))));

-- Tabelas novas: leitura por RLS; gravação só pelas funções desta migration.
ALTER TABLE crm.card_role_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.card_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.card_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.pipeline_sequences ENABLE ROW LEVEL SECURITY;
CREATE POLICY card_role_types_select ON crm.card_role_types FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY pipeline_sequences_select ON crm.pipeline_sequences FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY card_roles_select ON crm.card_roles FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR crm.can_see_opportunity(opportunity_id)));
CREATE POLICY card_passages_select ON crm.card_passages FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR crm.can_see_opportunity(opportunity_id)));
REVOKE ALL ON crm.card_role_types, crm.card_roles, crm.card_passages, crm.pipeline_sequences
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON crm.card_role_types, crm.card_roles, crm.card_passages, crm.pipeline_sequences TO authenticated;
GRANT ALL ON crm.card_role_types, crm.card_roles, crm.card_passages, crm.pipeline_sequences TO service_role;

CREATE TRIGGER card_role_types_updated_at BEFORE UPDATE ON crm.card_role_types
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
CREATE TRIGGER card_role_types_audit AFTER INSERT OR UPDATE OR DELETE ON crm.card_role_types
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('card_role_type');
CREATE TRIGGER pipeline_sequences_updated_at BEFORE UPDATE ON crm.pipeline_sequences
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
CREATE TRIGGER pipeline_sequences_audit AFTER INSERT OR UPDATE OR DELETE ON crm.pipeline_sequences
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('pipeline_sequence');
CREATE TRIGGER card_passages_updated_at BEFORE UPDATE ON crm.card_passages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();

-- ---------------------------------------------------------------------
-- 7. Responsável da passagem e abertura de passagem (uso interno)
-- ---------------------------------------------------------------------
-- Quem ocupa o papel no card (o papel "dono" é o responsável do negócio).
CREATE FUNCTION crm.role_holder(p_opportunity_id uuid, p_role_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT CASE WHEN t.is_owner THEN o.owner_id
              ELSE (SELECT r.user_id FROM crm.card_roles r
                     WHERE r.opportunity_id = o.id AND r.role_id = t.id) END
    FROM crm.opportunities o
    JOIN crm.card_role_types t ON t.company_id = o.company_id AND t.id = p_role_id
   WHERE o.id = p_opportunity_id
$$;

-- Funil com papel do setor: quem ocupa o papel (ou ninguém). Sem papel: o dono.
CREATE FUNCTION crm.default_responsible(p_opportunity_id uuid, p_pipeline_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT CASE WHEN p.sector_role_id IS NULL THEN o.owner_id
              ELSE crm.role_holder(o.id, p.sector_role_id) END
    FROM crm.opportunities o
    JOIN crm.pipelines p ON p.company_id = o.company_id AND p.id = p_pipeline_id
   WHERE o.id = p_opportunity_id
$$;

-- Abre a passagem na 1ª coluna aberta. Repetir não duplica: devolve a que existe.
CREATE FUNCTION crm.open_passage(p_opportunity_id uuid, p_pipeline_id uuid, p_responsible uuid)
RETURNS crm.card_passages
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_company uuid;
  v_stage   uuid;
  v_row     crm.card_passages;
BEGIN
  SELECT company_id INTO v_company FROM crm.opportunities WHERE id = p_opportunity_id;
  SELECT s.id INTO v_stage FROM crm.pipeline_stages s
   WHERE s.company_id = v_company AND s.pipeline_id = p_pipeline_id AND s.is_active AND s.stage_type = 'open'
   ORDER BY s.position, s.created_at LIMIT 1 FOR SHARE;
  IF v_stage IS NOT NULL THEN
    INSERT INTO crm.card_passages (company_id, opportunity_id, pipeline_id, stage_id, responsible_id)
    VALUES (v_company, p_opportunity_id, p_pipeline_id, v_stage, p_responsible)
    ON CONFLICT (opportunity_id, pipeline_id) WHERE removed_at IS NULL DO NOTHING;
  END IF;
  SELECT * INTO v_row FROM crm.card_passages
   WHERE opportunity_id = p_opportunity_id AND pipeline_id = p_pipeline_id AND removed_at IS NULL;
  RETURN v_row;
END;
$$;

-- A passagem do funil de origem espelha o card. Mudou o dono, o responsável acompanha.
CREATE FUNCTION crm.tg_home_passage()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO crm.card_passages (company_id, opportunity_id, pipeline_id, stage_id, responsible_id,
      entered_at, last_movement_at, won_at, lost_at, lost_reason)
    VALUES (NEW.company_id, NEW.id, NEW.pipeline_id, NEW.stage_id,
      COALESCE(crm.default_responsible(NEW.id, NEW.pipeline_id), NEW.owner_id),
      NEW.created_at, NEW.last_movement_at, NEW.won_at, NEW.lost_at, NEW.lost_reason);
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

  IF (NEW.stage_id, NEW.created_at, NEW.last_movement_at, NEW.won_at, NEW.lost_at, NEW.lost_reason)
     IS DISTINCT FROM
     (OLD.stage_id, OLD.created_at, OLD.last_movement_at, OLD.won_at, OLD.lost_at, OLD.lost_reason) THEN
    UPDATE crm.card_passages
       SET stage_id = NEW.stage_id, entered_at = NEW.created_at, last_movement_at = NEW.last_movement_at,
           won_at = NEW.won_at, lost_at = NEW.lost_at, lost_reason = NEW.lost_reason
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
-- Nome em ordem alfabética antes de "opportunities_transfer_activities".
CREATE TRIGGER opportunities_home_passage AFTER INSERT OR UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_home_passage();

-- Sequência: chegou na coluna da regra, abre nos funis de destino (ativos).
CREATE FUNCTION crm.tg_run_sequence()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_to uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.stage_id = OLD.stage_id THEN
    RETURN NULL;
  END IF;
  IF NEW.removed_at IS NOT NULL
     OR EXISTS (SELECT 1 FROM crm.opportunities o WHERE o.id = NEW.opportunity_id AND o.archived_at IS NOT NULL) THEN
    RETURN NULL;
  END IF;
  FOR v_to IN
    SELECT q.to_pipeline_id
      FROM crm.pipeline_sequences q
      JOIN crm.pipelines p ON p.company_id = q.company_id AND p.id = q.to_pipeline_id AND p.is_active
      JOIN crm.pipeline_stages s ON s.company_id = q.company_id AND s.id = NEW.stage_id
     WHERE q.company_id = NEW.company_id AND q.from_pipeline_id = NEW.pipeline_id
       AND (q.from_stage_id = NEW.stage_id OR (q.from_stage_id IS NULL AND s.stage_type = 'won'))
     ORDER BY p.position
  LOOP
    PERFORM crm.open_passage(NEW.opportunity_id, v_to, crm.default_responsible(NEW.opportunity_id, v_to));
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER card_passages_sequence AFTER INSERT OR UPDATE OF stage_id ON crm.card_passages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_run_sequence();

-- Histórico do card: passagens abertas, movidas, retiradas e troca de responsável.
CREATE FUNCTION crm.tg_audit_passage()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_home     boolean;
  v_pipeline text;
  v_from     text;
  v_to       text;
  v_funnel   jsonb;
BEGIN
  SELECT o.pipeline_id = NEW.pipeline_id INTO v_home FROM crm.opportunities o WHERE o.id = NEW.opportunity_id;
  SELECT p.name INTO v_pipeline FROM crm.pipelines p WHERE p.id = NEW.pipeline_id;
  v_funnel := jsonb_build_object('old', NULL, 'new', NEW.pipeline_id);

  IF TG_OP = 'INSERT' THEN
    IF NOT v_home THEN
      INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
      VALUES (NEW.company_id, 'opportunity', NEW.opportunity_id, 'passage_opened',
        format('Aberto no funil "%s"', v_pipeline),
        jsonb_build_object('pipeline_id', v_funnel, 'responsible_id', jsonb_build_object('old', NULL, 'new', NEW.responsible_id)),
        auth.uid());
    END IF;
    RETURN NULL;
  END IF;

  IF NEW.stage_id <> OLD.stage_id AND NOT v_home THEN  -- o funil de origem já é registrado pelo card
    SELECT name INTO v_from FROM crm.pipeline_stages WHERE id = OLD.stage_id;
    SELECT name INTO v_to FROM crm.pipeline_stages WHERE id = NEW.stage_id;
    INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
    VALUES (NEW.company_id, 'opportunity', NEW.opportunity_id, 'stage_changed',
      format('Etapa alterada de "%s" para "%s" no funil "%s"', v_from, v_to, v_pipeline),
      jsonb_build_object('pipeline_id', v_funnel,
        'stage_id', jsonb_build_object('old', OLD.stage_id, 'new', NEW.stage_id),
        'stage_name', jsonb_build_object('old', v_from, 'new', v_to),
        'lost_reason', jsonb_build_object('old', OLD.lost_reason, 'new', NEW.lost_reason)),
      auth.uid());
  END IF;
  IF NEW.responsible_id IS DISTINCT FROM OLD.responsible_id THEN
    INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
    VALUES (NEW.company_id, 'opportunity', NEW.opportunity_id, 'responsible_changed',
      format('Responsável no funil "%s" alterado', v_pipeline),
      jsonb_build_object('pipeline_id', v_funnel,
        'responsible_id', jsonb_build_object('old', OLD.responsible_id, 'new', NEW.responsible_id)),
      auth.uid());
  END IF;
  IF OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL THEN
    INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
    VALUES (NEW.company_id, 'opportunity', NEW.opportunity_id, 'passage_removed',
      format('Retirado do funil "%s"', v_pipeline), jsonb_build_object('pipeline_id', v_funnel), auth.uid());
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER card_passages_audit AFTER INSERT OR UPDATE ON crm.card_passages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit_passage();

-- Ao passar o negócio, as tarefas em aberto vão junto, menos as de quem
-- continua no card (outro setor não perde a tarefa).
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
     AND a.owner_id IS DISTINCT FROM NEW.owner_id
     AND NOT crm.user_in_card(NEW.id, a.owner_id);
  RETURN NULL;
END;
$$;

-- Mover etapa do funil de origem direto na tabela: só o responsável da passagem ou a gestão.
CREATE FUNCTION crm.tg_guard_mover()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') AND NEW.stage_id IS DISTINCT FROM OLD.stage_id
     AND NOT crm.sees_all(OLD.company_id)
     AND NOT EXISTS (SELECT 1 FROM crm.card_passages t
                      WHERE t.opportunity_id = OLD.id AND t.pipeline_id = OLD.pipeline_id
                        AND t.removed_at IS NULL AND t.responsible_id = auth.uid()) THEN
    RAISE EXCEPTION 'Só o responsável por este funil, gerente ou administrador podem mover o card'
      USING ERRCODE = '42501', HINT = 'not_responsible';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opportunities_guard_mover BEFORE UPDATE OF stage_id ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_guard_mover();

-- Atividade e observação: o funil informado (o card precisa estar nele) ou o de origem.
CREATE FUNCTION crm.tg_card_item_pipeline()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.opportunity_id IS NOT DISTINCT FROM OLD.opportunity_id THEN
    IF NEW.pipeline_id IS DISTINCT FROM OLD.pipeline_id AND current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'O funil em que o registro foi criado não muda' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.pipeline_id := NULL;  -- mudou de card: volta ao funil de origem do novo
  END IF;
  IF NEW.opportunity_id IS NULL THEN
    NEW.pipeline_id := NULL;
  ELSIF NEW.pipeline_id IS NULL THEN
    NEW.pipeline_id := crm.home_pipeline(NEW.opportunity_id);
  ELSIF NOT crm.card_is_in(NEW.opportunity_id, NEW.pipeline_id) THEN
    RAISE EXCEPTION 'Este card não está nesse funil' USING ERRCODE = '23514', HINT = 'not_in_pipeline';
  END IF;
  RETURN NEW;
END;
$$;
CREATE FUNCTION crm.home_pipeline(p_opportunity_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT o.pipeline_id FROM crm.opportunities o
   WHERE o.id = p_opportunity_id AND (auth.uid() IS NULL OR crm.is_company_member(o.company_id))
$$;
CREATE FUNCTION crm.card_is_in(p_opportunity_id uuid, p_pipeline_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.card_passages t
                  WHERE t.opportunity_id = p_opportunity_id AND t.pipeline_id = p_pipeline_id
                    AND t.removed_at IS NULL AND (auth.uid() IS NULL OR crm.is_company_member(t.company_id)))
$$;
CREATE TRIGGER activities_pipeline BEFORE INSERT OR UPDATE OF opportunity_id, pipeline_id ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_card_item_pipeline();
CREATE TRIGGER notes_pipeline BEFORE INSERT OR UPDATE OF opportunity_id, pipeline_id ON crm.notes
  FOR EACH ROW EXECUTE FUNCTION crm.tg_card_item_pipeline();

-- ---------------------------------------------------------------------
-- 8. Funil e coluna: "tem cards" agora olha as passagens
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.tg_guard_pipeline()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.is_sales IS DISTINCT FROM OLD.is_sales THEN
      RAISE EXCEPTION 'A marca do funil "Vendas" não pode ser alterada' USING ERRCODE = '23514';
    END IF;
    IF OLD.is_sales AND NOT NEW.is_active THEN
      RAISE EXCEPTION 'O funil de vendas não pode ser desativado' USING ERRCODE = '23514', HINT = 'sales_pipeline';
    END IF;
    NEW.name := btrim(NEW.name);
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.name := btrim(NEW.name);
    RETURN NEW;
  END IF;
  IF OLD.is_sales THEN
    RAISE EXCEPTION 'O funil de vendas não pode ser apagado' USING ERRCODE = '23514', HINT = 'sales_pipeline';
  END IF;
  IF EXISTS (SELECT 1 FROM crm.card_passages t WHERE t.company_id = OLD.company_id AND t.pipeline_id = OLD.id) THEN
    RAISE EXCEPTION 'Este funil tem cards: ele só pode ser desativado' USING ERRCODE = '23503', HINT = 'has_cards';
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION crm.tg_guard_stage()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP <> 'DELETE' THEN
    NEW.name := btrim(NEW.name);
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.pipeline_id IS NULL THEN
      SELECT p.id INTO NEW.pipeline_id FROM crm.pipelines p WHERE p.company_id = NEW.company_id AND p.is_sales;
    END IF;
    -- Toda coluna aberta tem uma chave, para poder ser marcada como "conta como proposta".
    IF NEW.stage_type = 'open' AND NEW.stage_key IS NULL THEN
      NEW.stage_key := 'etapa_' || translate(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20),
                                             '0123456789', 'ghijklmnop');
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.pipeline_id IS DISTINCT FROM OLD.pipeline_id THEN
      RAISE EXCEPTION 'A coluna não pode mudar de funil' USING ERRCODE = '23514';
    END IF;
    IF NEW.stage_type IS DISTINCT FROM OLD.stage_type THEN
      RAISE EXCEPTION 'O tipo da coluna (aberta, ganho ou perdido) não pode mudar' USING ERRCODE = '23514';
    END IF;
    IF OLD.is_active AND NOT NEW.is_active AND EXISTS (
         SELECT 1 FROM crm.card_passages t
           JOIN crm.opportunities o ON o.id = t.opportunity_id
          WHERE t.company_id = OLD.company_id AND t.stage_id = OLD.id
            AND t.removed_at IS NULL AND o.archived_at IS NULL) THEN
      RAISE EXCEPTION 'Mova os cards para outra coluna antes de desativar esta' USING ERRCODE = '23514', HINT = 'has_cards';
    END IF;
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM crm.card_passages t WHERE t.company_id = OLD.company_id AND t.stage_id = OLD.id) THEN
    RAISE EXCEPTION 'Esta coluna tem cards: ela só pode ser desativada, depois de mover os cards'
      USING ERRCODE = '23503', HINT = 'has_cards';
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION crm.delete_pipeline(p_pipeline_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines := crm.admin_pipeline(p_pipeline_id);
BEGIN
  IF v_row.is_sales THEN
    RAISE EXCEPTION 'O funil de vendas não pode ser apagado' USING ERRCODE = '23514', HINT = 'sales_pipeline';
  END IF;
  IF crm.pipeline_has_cards(v_row.id) THEN
    RAISE EXCEPTION 'Este funil tem cards: ele só pode ser desativado' USING ERRCODE = '23503', HINT = 'has_cards';
  END IF;
  -- Tira das "propostas pendentes" as colunas que vão sumir.
  UPDATE crm.company_settings cs
     SET proposal_stage_keys = ARRAY(SELECT k FROM unnest(cs.proposal_stage_keys) AS k
                                      WHERE k NOT IN (SELECT s.stage_key FROM crm.pipeline_stages s
                                                       WHERE s.pipeline_id = v_row.id AND s.stage_key IS NOT NULL))
   WHERE cs.company_id = v_row.company_id
     AND cs.proposal_stage_keys && ARRAY(SELECT s.stage_key FROM crm.pipeline_stages s
                                          WHERE s.pipeline_id = v_row.id AND s.stage_key IS NOT NULL);
  DELETE FROM crm.pipeline_stages WHERE company_id = v_row.company_id AND pipeline_id = v_row.id;
  DELETE FROM crm.pipelines WHERE id = v_row.id;
END;
$$;
CREATE FUNCTION crm.pipeline_has_cards(p_pipeline_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.card_passages t
                  WHERE t.pipeline_id = p_pipeline_id AND crm.is_company_admin(t.company_id))
$$;

-- ---------------------------------------------------------------------
-- 9. Mover, enviar e retirar passagens
-- ---------------------------------------------------------------------
-- Mesma assinatura de antes. O funil é o da coluna em que o card estava na tela.
CREATE OR REPLACE FUNCTION crm.move_opportunity(
  p_opportunity_id     uuid,
  p_to_stage_id        uuid,
  p_expected_stage_id  uuid,
  p_lost_reason        text DEFAULT NULL,
  p_note               text DEFAULT NULL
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
    UPDATE crm.opportunities SET stage_id = p_to_stage_id, lost_reason = v_reason
     WHERE id = v_opp.id RETURNING * INTO v_opp;
  ELSE
    PERFORM 1 FROM crm.pipeline_stages WHERE id = v_to.id FOR SHARE;
    IF NOT EXISTS (SELECT 1 FROM crm.pipeline_stages WHERE id = v_to.id AND is_active) THEN
      RAISE EXCEPTION 'A etapa de destino está inativa' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM crm.pipelines WHERE id = v_funnel AND is_active) THEN
      RAISE EXCEPTION 'Este funil está desativado' USING ERRCODE = '23514', HINT = 'pipeline_inactive';
    END IF;
    IF v_to.stage_type = 'lost' AND length(COALESCE(v_reason, '')) < 3 THEN
      RAISE EXCEPTION 'Informe o motivo da perda para mover para "%"', v_to.name USING ERRCODE = '23514';
    END IF;
    UPDATE crm.card_passages
       SET stage_id = v_to.id,
           last_movement_at = now(),
           won_at = CASE WHEN v_to.stage_type = 'won' THEN now() END,
           lost_at = CASE WHEN v_to.stage_type = 'lost' THEN now() END,
           lost_reason = CASE WHEN v_to.stage_type = 'lost' THEN v_reason END
     WHERE id = v_pass.id
    RETURNING * INTO v_pass;
    -- Devolve o card com a etapa e as datas deste funil (é o que a tela mostra).
    v_opp.pipeline_id := v_funnel;
    v_opp.stage_id := v_pass.stage_id;
    v_opp.last_movement_at := v_pass.last_movement_at;
    v_opp.won_at := v_pass.won_at;
    v_opp.lost_at := v_pass.lost_at;
    v_opp.lost_reason := v_pass.lost_reason;
  END IF;

  IF p_note IS NOT NULL AND btrim(p_note) <> '' THEN
    INSERT INTO crm.notes (company_id, opportunity_id, client_id, pipeline_id, body)
    VALUES (v_opp.company_id, v_opp.id, v_opp.client_id, v_funnel, btrim(p_note));
  END IF;
  RETURN v_opp;
END;
$$;

-- Coloca a pessoa no papel (nulo tira). Sem conferir permissão: uso interno.
CREATE FUNCTION crm.apply_card_role(p_opportunity_id uuid, p_role_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_opp  crm.opportunities;
  v_role crm.card_role_types;
  v_old  uuid;
BEGIN
  SELECT * INTO v_opp FROM crm.opportunities WHERE id = p_opportunity_id FOR UPDATE;
  SELECT * INTO v_role FROM crm.card_role_types WHERE company_id = v_opp.company_id AND id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Papel não encontrado' USING ERRCODE = 'P0002';
  END IF;
  IF p_user_id IS NOT NULL THEN
    IF NOT v_role.is_active THEN
      RAISE EXCEPTION 'Este papel está desativado' USING ERRCODE = '23514', HINT = 'role_inactive';
    END IF;
    IF NOT crm.is_active_member(v_opp.company_id, p_user_id) THEN
      RAISE EXCEPTION 'O responsável precisa ser um membro comercial ativo da empresa' USING ERRCODE = '23503';
    END IF;
  END IF;
  IF v_role.is_owner THEN
    UPDATE crm.opportunities SET owner_id = p_user_id WHERE id = v_opp.id AND owner_id IS DISTINCT FROM p_user_id;
    RETURN;
  END IF;

  SELECT user_id INTO v_old FROM crm.card_roles WHERE opportunity_id = v_opp.id AND role_id = v_role.id;
  IF v_old IS NOT DISTINCT FROM p_user_id THEN
    RETURN;
  END IF;
  IF p_user_id IS NULL THEN
    DELETE FROM crm.card_roles WHERE opportunity_id = v_opp.id AND role_id = v_role.id;
  ELSE
    INSERT INTO crm.card_roles (company_id, opportunity_id, role_id, user_id, assigned_by)
    VALUES (v_opp.company_id, v_opp.id, v_role.id, p_user_id, auth.uid())
    ON CONFLICT (opportunity_id, role_id)
    DO UPDATE SET user_id = excluded.user_id, assigned_by = excluded.assigned_by, assigned_at = now();
  END IF;
  -- Nos funis em que este é o papel do setor, o responsável é quem ocupa o papel.
  UPDATE crm.card_passages t SET responsible_id = p_user_id
    FROM crm.pipelines p
   WHERE t.opportunity_id = v_opp.id AND t.removed_at IS NULL
     AND p.id = t.pipeline_id AND p.sector_role_id = v_role.id;
  -- Quem saiu do card deixa as tarefas em aberto para quem entrou.
  IF v_old IS NOT NULL AND v_old IS DISTINCT FROM v_opp.owner_id AND NOT crm.user_in_card(v_opp.id, v_old) THEN
    UPDATE crm.activities SET owner_id = COALESCE(p_user_id, v_opp.owner_id)
     WHERE company_id = v_opp.company_id AND opportunity_id = v_opp.id AND completed_at IS NULL AND owner_id = v_old;
  END IF;
  INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
  VALUES (v_opp.company_id, 'opportunity', v_opp.id, 'role_changed', format('Papel "%s" alterado', v_role.name),
          jsonb_build_object('role_id', v_role.id,
                             'user_id', jsonb_build_object('old', v_old, 'new', p_user_id)), auth.uid());
END;
$$;

-- Card que quem chama enxerga, já travado, pronto para mudar.
CREATE FUNCTION crm.open_card(p_opportunity_id uuid)
RETURNS crm.opportunities
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_opp crm.opportunities;
BEGIN
  IF p_opportunity_id IS NULL OR NOT crm.can_see_opportunity(p_opportunity_id) THEN
    RAISE EXCEPTION 'Oportunidade não encontrada' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_opp FROM crm.opportunities WHERE id = p_opportunity_id FOR UPDATE;
  IF v_opp.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Oportunidade arquivada não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  RETURN v_opp;
END;
$$;

CREATE FUNCTION crm.set_card_role(p_opportunity_id uuid, p_role_id uuid, p_user_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_opp crm.opportunities := crm.open_card(p_opportunity_id);
BEGIN
  IF NOT crm.sees_all(v_opp.company_id) THEN
    RAISE EXCEPTION 'Só supervisor, gerente ou administrador podem definir quem ocupa os papéis do card'
      USING ERRCODE = '42501', HINT = 'transfer_not_allowed';
  END IF;
  PERFORM crm.apply_card_role(v_opp.id, p_role_id, p_user_id);
END;
$$;

CREATE FUNCTION crm.set_passage_responsible(p_passage_id uuid, p_user_id uuid DEFAULT NULL)
RETURNS crm.card_passages
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_pass crm.card_passages;
  v_opp  crm.opportunities;
  v_role uuid;
BEGIN
  SELECT * INTO v_pass FROM crm.card_passages WHERE id = p_passage_id AND removed_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Passagem não encontrada' USING ERRCODE = 'P0002';
  END IF;
  v_opp := crm.open_card(v_pass.opportunity_id);
  IF NOT crm.sees_all(v_opp.company_id) THEN
    RAISE EXCEPTION 'Só supervisor, gerente ou administrador podem trocar o responsável do setor'
      USING ERRCODE = '42501', HINT = 'transfer_not_allowed';
  END IF;
  SELECT sector_role_id INTO v_role FROM crm.pipelines WHERE id = v_pass.pipeline_id;
  IF v_role IS NOT NULL THEN
    PERFORM crm.apply_card_role(v_opp.id, v_role, p_user_id);
  END IF;
  IF p_user_id IS NOT NULL AND NOT crm.is_active_member(v_opp.company_id, p_user_id) THEN
    RAISE EXCEPTION 'O responsável precisa ser um membro comercial ativo da empresa' USING ERRCODE = '23503';
  END IF;
  UPDATE crm.card_passages SET responsible_id = p_user_id WHERE id = v_pass.id RETURNING * INTO v_pass;
  RETURN v_pass;
END;
$$;

-- Enviar para outro funil: abre uma passagem no MESMO card. Repetir devolve a mesma.
DROP FUNCTION crm.enviar_para_outro_funil(uuid, uuid, uuid);
CREATE FUNCTION crm.enviar_para_outro_funil(
  p_opportunity_id uuid, p_pipeline_id uuid, p_owner_id uuid DEFAULT NULL
)
RETURNS crm.card_passages
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_opp  crm.opportunities := crm.open_card(p_opportunity_id);
  v_row  crm.card_passages;
  v_role uuid;
  v_default uuid;
BEGIN
  IF NOT (crm.sees_all(v_opp.company_id) OR v_opp.owner_id IS NOT DISTINCT FROM auth.uid()
          OR EXISTS (SELECT 1 FROM crm.card_passages t WHERE t.opportunity_id = v_opp.id
                      AND t.responsible_id = auth.uid() AND t.removed_at IS NULL)) THEN
    RAISE EXCEPTION 'Só o dono do negócio, um responsável ou a gestão podem enviar o card para outro funil'
      USING ERRCODE = '42501', HINT = 'not_responsible';
  END IF;
  IF EXISTS (SELECT 1 FROM crm.clients c WHERE c.id = v_opp.client_id AND c.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Cliente arquivado: reative o cliente antes de enviar' USING ERRCODE = '23514';
  END IF;
  SELECT sector_role_id INTO v_role FROM crm.pipelines
   WHERE id = p_pipeline_id AND company_id = v_opp.company_id AND is_active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Funil não encontrado ou desativado' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_row FROM crm.card_passages
   WHERE opportunity_id = v_opp.id AND pipeline_id = p_pipeline_id AND removed_at IS NULL;
  IF FOUND THEN
    RETURN v_row;
  END IF;

  v_default := crm.default_responsible(v_opp.id, p_pipeline_id);
  IF p_owner_id IS NOT NULL AND p_owner_id IS DISTINCT FROM v_default THEN
    IF NOT crm.sees_all(v_opp.company_id) THEN
      RAISE EXCEPTION 'Só supervisor, gerente ou administrador podem escolher o responsável de outro setor'
        USING ERRCODE = '42501', HINT = 'transfer_not_allowed';
    END IF;
    IF NOT crm.is_active_member(v_opp.company_id, p_owner_id) THEN
      RAISE EXCEPTION 'O responsável precisa ser um membro comercial ativo da empresa' USING ERRCODE = '23503';
    END IF;
    v_default := p_owner_id;
    IF v_role IS NOT NULL THEN
      PERFORM crm.apply_card_role(v_opp.id, v_role, p_owner_id);
    END IF;
  END IF;
  RETURN crm.open_passage(v_opp.id, p_pipeline_id, v_default);
END;
$$;

-- Tirar o card de um funil (engano). A de origem não sai: arquive o card.
CREATE FUNCTION crm.remove_passage(p_passage_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_pass crm.card_passages;
  v_opp  crm.opportunities;
BEGIN
  SELECT * INTO v_pass FROM crm.card_passages WHERE id = p_passage_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Passagem não encontrada' USING ERRCODE = 'P0002';
  END IF;
  v_opp := crm.open_card(v_pass.opportunity_id);
  IF NOT crm.sees_all(v_opp.company_id) THEN
    RAISE EXCEPTION 'Só supervisor, gerente ou administrador podem tirar o card de um funil'
      USING ERRCODE = '42501', HINT = 'not_responsible';
  END IF;
  IF v_pass.pipeline_id = v_opp.pipeline_id THEN
    RAISE EXCEPTION 'Este é o funil de origem do card. Para tirar, arquive o card.'
      USING ERRCODE = '23514', HINT = 'home_passage';
  END IF;
  UPDATE crm.card_passages SET removed_at = now() WHERE id = v_pass.id AND removed_at IS NULL;
END;
$$;

-- ---------------------------------------------------------------------
-- 10. Administração: papéis, papel do setor e sequência (só administrador)
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.create_card_role(p_company_id uuid, p_name text)
RETURNS crm.card_role_types
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row crm.card_role_types;
BEGIN
  PERFORM crm.require_pipeline_admin(p_company_id);
  INSERT INTO crm.card_role_types (company_id, name, position)
  SELECT p_company_id, btrim(p_name), COALESCE(max(position), 0) + 1
    FROM crm.card_role_types WHERE company_id = p_company_id
  RETURNING * INTO v_row;
  RETURN v_row;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe um papel com esse nome' USING ERRCODE = '23505', HINT = 'duplicate_name';
END;
$$;

CREATE FUNCTION crm.admin_card_role(p_role_id uuid)
RETURNS crm.card_role_types
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.card_role_types;
BEGIN
  SELECT * INTO v_row FROM crm.card_role_types WHERE id = p_role_id FOR UPDATE;
  IF NOT FOUND OR NOT crm.is_company_member(v_row.company_id) THEN
    RAISE EXCEPTION 'Papel não encontrado' USING ERRCODE = 'P0002';
  END IF;
  PERFORM crm.require_pipeline_admin(v_row.company_id);
  RETURN v_row;
END;
$$;

CREATE FUNCTION crm.rename_card_role(p_role_id uuid, p_name text)
RETURNS crm.card_role_types
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row crm.card_role_types := crm.admin_card_role(p_role_id);
BEGIN
  UPDATE crm.card_role_types SET name = btrim(p_name) WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe um papel com esse nome' USING ERRCODE = '23505', HINT = 'duplicate_name';
END;
$$;

CREATE FUNCTION crm.set_card_role_active(p_role_id uuid, p_active boolean)
RETURNS crm.card_role_types
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row crm.card_role_types := crm.admin_card_role(p_role_id);
BEGIN
  IF NOT p_active AND v_row.is_owner THEN
    RAISE EXCEPTION 'O papel do dono do negócio não pode ser desativado' USING ERRCODE = '23514', HINT = 'owner_role';
  END IF;
  IF NOT p_active AND EXISTS (SELECT 1 FROM crm.pipelines p WHERE p.sector_role_id = v_row.id) THEN
    RAISE EXCEPTION 'Este é o papel do setor de um funil. Tire do funil antes de desativar.'
      USING ERRCODE = '23514', HINT = 'role_in_use';
  END IF;
  UPDATE crm.card_role_types SET is_active = p_active WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- Papel do setor: vale para as próximas passagens e trocas de papel.
CREATE FUNCTION crm.set_pipeline_sector_role(p_pipeline_id uuid, p_role_id uuid DEFAULT NULL)
RETURNS crm.pipelines
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines := crm.admin_pipeline(p_pipeline_id);
BEGIN
  IF p_role_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM crm.card_role_types t
        WHERE t.id = p_role_id AND t.company_id = v_row.company_id AND t.is_active) THEN
    RAISE EXCEPTION 'Papel não encontrado ou desativado' USING ERRCODE = 'P0002';
  END IF;
  UPDATE crm.pipelines SET sector_role_id = p_role_id WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- Regra de sequência: sem laço e sem funil desativado. Vale para qualquer gravação.
CREATE FUNCTION crm.tg_check_sequence()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- Uma regra por vez em cada empresa: duas regras opostas simultâneas não formam laço.
  PERFORM pg_advisory_xact_lock(hashtextextended('crm.pipeline_sequences:' || NEW.company_id::text, 0));
  IF EXISTS (SELECT 1 FROM crm.pipelines p
              WHERE p.company_id = NEW.company_id AND p.id IN (NEW.from_pipeline_id, NEW.to_pipeline_id)
                AND NOT p.is_active) THEN
    RAISE EXCEPTION 'Funil desativado não entra na sequência' USING ERRCODE = '23514', HINT = 'pipeline_inactive';
  END IF;
  IF NEW.from_pipeline_id = NEW.to_pipeline_id OR EXISTS (
       WITH RECURSIVE reach (id) AS (
         SELECT NEW.to_pipeline_id
         UNION
         SELECT q.to_pipeline_id FROM crm.pipeline_sequences q JOIN reach r ON q.from_pipeline_id = r.id
          WHERE q.company_id = NEW.company_id AND q.id <> NEW.id
       )
       SELECT 1 FROM reach WHERE id = NEW.from_pipeline_id) THEN
    RAISE EXCEPTION 'Essa regra faria o card voltar ao mesmo funil (laço)' USING ERRCODE = '23514', HINT = 'sequence_loop';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER pipeline_sequences_check BEFORE INSERT OR UPDATE ON crm.pipeline_sequences
  FOR EACH ROW EXECUTE FUNCTION crm.tg_check_sequence();

CREATE FUNCTION crm.create_sequence_rule(p_from_pipeline_id uuid, p_to_pipeline_id uuid, p_from_stage_id uuid DEFAULT NULL)
RETURNS crm.pipeline_sequences
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_from crm.pipelines := crm.admin_pipeline(p_from_pipeline_id);
  v_row  crm.pipeline_sequences;
BEGIN
  INSERT INTO crm.pipeline_sequences (company_id, from_pipeline_id, from_stage_id, to_pipeline_id)
  VALUES (v_from.company_id, v_from.id, p_from_stage_id, p_to_pipeline_id)
  RETURNING * INTO v_row;
  RETURN v_row;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Essa regra já existe' USING ERRCODE = '23505', HINT = 'duplicate_name';
  WHEN foreign_key_violation THEN
    RAISE EXCEPTION 'Funil ou coluna não encontrados' USING ERRCODE = 'P0002';
END;
$$;

CREATE FUNCTION crm.update_sequence_rule(
  p_rule_id uuid, p_from_pipeline_id uuid, p_to_pipeline_id uuid, p_from_stage_id uuid DEFAULT NULL
)
RETURNS crm.pipeline_sequences
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_from crm.pipelines := crm.admin_pipeline(p_from_pipeline_id);
  v_row  crm.pipeline_sequences;
BEGIN
  UPDATE crm.pipeline_sequences
     SET from_pipeline_id = v_from.id, from_stage_id = p_from_stage_id, to_pipeline_id = p_to_pipeline_id
   WHERE id = p_rule_id AND company_id = v_from.company_id
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Regra não encontrada' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_row;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Essa regra já existe' USING ERRCODE = '23505', HINT = 'duplicate_name';
  WHEN foreign_key_violation THEN
    RAISE EXCEPTION 'Funil ou coluna não encontrados' USING ERRCODE = 'P0002';
END;
$$;

CREATE FUNCTION crm.delete_sequence_rule(p_rule_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_company uuid;
BEGIN
  SELECT company_id INTO v_company FROM crm.pipeline_sequences WHERE id = p_rule_id;
  IF v_company IS NULL OR NOT crm.is_company_member(v_company) THEN
    RAISE EXCEPTION 'Regra não encontrada' USING ERRCODE = 'P0002';
  END IF;
  PERFORM crm.require_pipeline_admin(v_company);
  DELETE FROM crm.pipeline_sequences WHERE id = p_rule_id;
END;
$$;

-- ---------------------------------------------------------------------
-- 11. Padrões: funis Financeiro e Pós-venda, papéis, papel do setor, sequência
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.add_default_pipelines(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_name text;
  v_id   uuid;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['SDR', 'Projetos', 'Compras', 'Instalação', 'Financeiro', 'Pós-venda'] LOOP
    IF NOT EXISTS (SELECT 1 FROM crm.pipelines WHERE company_id = p_company_id AND lower(btrim(name)) = lower(v_name)) THEN
      INSERT INTO crm.pipelines (company_id, name, position)
      SELECT p_company_id, v_name, COALESCE(max(position), 0) + 1 FROM crm.pipelines WHERE company_id = p_company_id
      RETURNING id INTO v_id;
      PERFORM crm.add_default_columns(p_company_id, v_id);
    END IF;
  END LOOP;
END;
$$;

CREATE FUNCTION crm.add_default_card_setup(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM crm.card_role_types WHERE company_id = p_company_id) THEN
    RETURN;  -- já configurada: não desfaz o que o administrador mudou
  END IF;
  INSERT INTO crm.card_role_types (company_id, name, position, is_owner)
  SELECT p_company_id, n.name, n.position, n.position = 1
    FROM unnest(ARRAY['Vendedor', 'SDR', 'Técnico', 'Projetista', 'Instalador', 'Pós-venda', 'Financeiro', 'Compras'])
         WITH ORDINALITY AS n(name, position);

  UPDATE crm.pipelines p SET sector_role_id = t.id
    FROM (VALUES ('Vendas', 'Vendedor'), ('SDR', 'SDR'), ('Projetos', 'Projetista'), ('Compras', 'Compras'),
                 ('Instalação', 'Instalador'), ('Financeiro', 'Financeiro'), ('Pós-venda', 'Pós-venda')) AS d(funnel, role)
    JOIN crm.card_role_types t ON t.company_id = p_company_id AND t.name = d.role
   WHERE p.company_id = p_company_id
     AND (CASE WHEN d.funnel = 'Vendas' THEN p.is_sales ELSE lower(btrim(p.name)) = lower(d.funnel) END);

  INSERT INTO crm.pipeline_sequences (company_id, from_pipeline_id, to_pipeline_id)
  SELECT p_company_id, f.id, t.id
    FROM (VALUES ('SDR', 'Vendas'), ('Vendas', 'Financeiro'), ('Vendas', 'Projetos'), ('Vendas', 'Compras'),
                 ('Vendas', 'Instalação'), ('Instalação', 'Pós-venda')) AS d(origin, target)
    JOIN crm.pipelines f ON f.company_id = p_company_id AND f.is_active
     AND (CASE WHEN d.origin = 'Vendas' THEN f.is_sales ELSE lower(btrim(f.name)) = lower(d.origin) END)
    JOIN crm.pipelines t ON t.company_id = p_company_id AND t.is_active
     AND (CASE WHEN d.target = 'Vendas' THEN t.is_sales ELSE lower(btrim(t.name)) = lower(d.target) END);
END;
$$;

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
      (p_company_id, 'Outro');
  END IF;
END;
$$;

-- Empresas que já usam o CRM.
SELECT crm.add_default_pipelines(p.company_id), crm.add_default_card_setup(p.company_id)
  FROM crm.pipelines p WHERE p.is_sales;

-- Cards já existentes: o responsável de cada passagem ocupa o papel daquele setor.
INSERT INTO crm.card_roles (company_id, opportunity_id, role_id, user_id)
SELECT DISTINCT ON (t.opportunity_id, r.id) t.company_id, t.opportunity_id, r.id, t.responsible_id
  FROM crm.card_passages t
  JOIN crm.pipelines p ON p.company_id = t.company_id AND p.id = t.pipeline_id
  JOIN crm.card_role_types r ON r.company_id = p.company_id AND r.id = p.sector_role_id AND NOT r.is_owner
 WHERE t.removed_at IS NULL AND t.responsible_id IS NOT NULL
 ORDER BY t.opportunity_id, r.id, t.entered_at;

-- ---------------------------------------------------------------------
-- 12. Leitura: quadro (card + passagem) e linha do tempo
-- ---------------------------------------------------------------------
-- Uma linha por passagem, com os nomes de coluna que o card já usava.
-- created_at = entrada no funil; counts_for_me = entra nos meus números.
CREATE VIEW crm.card_board WITH (security_invoker = true) AS
SELECT o.id, t.id AS passage_id, o.company_id, o.client_id, t.pipeline_id, t.stage_id,
       o.pipeline_id AS home_pipeline_id, o.origin_opportunity_id, o.owner_id, t.responsible_id,
       o.title, o.project_type, o.estimated_value, o.lead_source_id, o.expected_close_date, o.next_activity_at,
       t.last_movement_at, t.won_at, t.lost_at, t.lost_reason,
       t.entered_at AS created_at, o.created_at AS card_created_at, o.updated_at, o.archived_at, t.removed_at,
       (crm.sees_all(o.company_id) OR t.responsible_id IS NOT DISTINCT FROM auth.uid()) AS counts_for_me,
       ARRAY(SELECT x.pipeline_id FROM crm.card_passages x
              WHERE x.opportunity_id = o.id AND x.removed_at IS NULL AND x.id <> t.id
              ORDER BY x.entered_at, x.id) AS other_pipeline_ids
  FROM crm.card_passages t
  JOIN crm.opportunities o ON o.company_id = t.company_id AND o.id = t.opportunity_id;
REVOKE ALL ON crm.card_board FROM PUBLIC, anon, authenticated;
GRANT SELECT ON crm.card_board TO authenticated, service_role;

-- Relações da visão para a API: select=*,client:board_client(name),stage:board_stage(name)
CREATE FUNCTION crm.board_client(crm.card_board) RETURNS SETOF crm.clients
LANGUAGE sql STABLE ROWS 1
AS $$ SELECT c.* FROM crm.clients c WHERE c.company_id = $1.company_id AND c.id = $1.client_id $$;
CREATE FUNCTION crm.board_stage(crm.card_board) RETURNS SETOF crm.pipeline_stages
LANGUAGE sql STABLE ROWS 1
AS $$ SELECT s.* FROM crm.pipeline_stages s WHERE s.company_id = $1.company_id AND s.id = $1.stage_id $$;
CREATE FUNCTION crm.board_pipeline(crm.card_board) RETURNS SETOF crm.pipelines
LANGUAGE sql STABLE ROWS 1
AS $$ SELECT p.* FROM crm.pipelines p WHERE p.company_id = $1.company_id AND p.id = $1.pipeline_id $$;

-- Atividades, notas e movimentações do card, da mais nova para a mais antiga.
-- p_types: tipos de atividade (call, whatsapp, ...), 'note' e 'movement'.
CREATE FUNCTION crm.card_timeline(p_opportunity_id uuid, p_types text[] DEFAULT NULL, p_pipeline_id uuid DEFAULT NULL)
RETURNS TABLE (
  kind text, type text, id text, pipeline_id uuid, pipeline_name text, author_id uuid,
  occurred_at timestamptz, title text, body text, due_at timestamptz, completed_at timestamptz
)
LANGUAGE sql STABLE SET search_path = ''
AS $$
  WITH items AS (
    SELECT 'activity' AS kind, a.activity_type AS type, a.id::text AS id, a.pipeline_id, a.created_by AS author_id,
           a.created_at AS occurred_at, a.title, a.description AS body, a.due_at, a.completed_at
      FROM crm.activities a WHERE a.opportunity_id = p_opportunity_id
    UNION ALL
    SELECT 'note', 'note', n.id::text, n.pipeline_id, n.created_by, n.created_at, NULL, n.body, NULL, NULL
      FROM crm.notes n WHERE n.opportunity_id = p_opportunity_id
    UNION ALL
    SELECT 'movement', 'movement', l.id::text,
           COALESCE((l.changes -> 'pipeline_id' ->> 'new')::uuid,
                    (SELECT s.pipeline_id FROM crm.pipeline_stages s
                      WHERE s.id = (l.changes -> 'stage_id' ->> 'new')::uuid)),
           l.actor_id, l.occurred_at,
           CASE WHEN l.action = 'created' THEN 'Negócio criado' ELSE l.description END,
           l.changes -> 'lost_reason' ->> 'new', NULL, NULL
      FROM crm.audit_log l
     WHERE l.entity_type = 'opportunity'
       AND l.action IN ('created', 'stage_changed', 'passage_opened', 'passage_removed', 'card_merged')
       AND (l.entity_id = p_opportunity_id
            OR l.entity_id IN (SELECT m.id FROM crm.opportunities m WHERE m.merged_into_id = p_opportunity_id))
  )
  SELECT i.kind, i.type, i.id, i.pipeline_id, p.name, i.author_id, i.occurred_at, i.title, i.body, i.due_at, i.completed_at
    FROM items i
    LEFT JOIN crm.pipelines p ON p.id = i.pipeline_id
   WHERE (p_types IS NULL OR i.type = ANY (p_types))
     AND (p_pipeline_id IS NULL OR i.pipeline_id = p_pipeline_id)
   ORDER BY i.occurred_at DESC, i.id DESC
$$;

-- ---------------------------------------------------------------------
-- 13. Relatórios, Calendário e CSV leem a passagem do funil
-- ---------------------------------------------------------------------
-- Igual à migration 019, com o funil da atividade e a etapa da passagem.
CREATE OR REPLACE FUNCTION crm.countable_activity_ids(
  p_company_id uuid, p_source_id uuid, p_stage_id uuid, p_pipeline_id uuid DEFAULT NULL
)
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH gone_clients AS (
    SELECT c.id FROM crm.clients c WHERE c.company_id = p_company_id AND c.archived_at IS NOT NULL
  ),
  gone_deals AS (
    SELECT o.id FROM crm.opportunities o WHERE o.company_id = p_company_id AND o.archived_at IS NOT NULL
    UNION
    SELECT o.id FROM gone_clients g JOIN crm.opportunities o ON o.client_id = g.id
  ),
  -- Quem enxerga todos os negócios. Sem olhar is_active: desativar alguém não muda o histórico.
  sees_every_deal AS (
    SELECT m.user_id FROM crm.members m
     WHERE m.company_id = p_company_id AND m.commercial_role IN ('admin', 'manager', 'supervisor')
  )
  SELECT a.id
    FROM crm.activities a
   WHERE a.company_id = p_company_id
     -- Quem pode ver o quê. Os (SELECT ...) fazem a conferência uma vez só.
     AND (SELECT crm.is_company_member(p_company_id))
     AND ((SELECT crm.sees_all(p_company_id)) OR a.owner_id = (SELECT auth.uid()))
     AND (a.opportunity_id IS NULL OR a.opportunity_id NOT IN (SELECT g.id FROM gone_deals g))
     AND (a.client_id IS NULL OR a.client_id NOT IN (SELECT g.id FROM gone_clients g))
     -- Card tirado do funil: as atividades daquele funil saem dos números.
     AND (a.opportunity_id IS NULL OR EXISTS (
           SELECT 1 FROM crm.card_passages t
            WHERE t.opportunity_id = a.opportunity_id AND t.pipeline_id = a.pipeline_id AND t.removed_at IS NULL))
     AND (p_pipeline_id IS NULL
          OR (a.opportunity_id IS NOT NULL AND a.pipeline_id = p_pipeline_id)
          OR (a.opportunity_id IS NULL AND (SELECT p_pipeline_id = crm.sales_pipeline_id(p_company_id))))
     AND ((p_source_id IS NULL AND p_stage_id IS NULL) OR EXISTS (
           SELECT 1 FROM crm.opportunities o
             JOIN crm.card_passages t ON t.opportunity_id = o.id AND t.pipeline_id = a.pipeline_id AND t.removed_at IS NULL
            WHERE o.id = a.opportunity_id AND o.company_id = p_company_id
              AND (p_source_id IS NULL OR o.lead_source_id = p_source_id)
              AND (p_stage_id IS NULL OR t.stage_id = p_stage_id)
              -- O responsável enxerga este negócio? (sem responsável: só gestor vê a atividade)
              AND (a.owner_id IS NULL OR o.owner_id = a.owner_id
                   OR a.owner_id IN (SELECT s.user_id FROM sees_every_deal s)
                   OR crm.user_in_card(o.id, a.owner_id))))
$$;

-- Os negócios de um funil são as passagens nele. Cada vendedor conta as suas.
CREATE OR REPLACE FUNCTION crm.report_deals(
  p_company_id uuid, p_owner_id uuid, p_source_id uuid, p_stage_id uuid, p_pipeline_id uuid DEFAULT NULL
)
RETURNS TABLE (
  owner_id uuid, value numeric, stage_type text, stage_key text,
  created_at timestamptz, won_at timestamptz, lost_at timestamptz,
  lost_reason text, last_movement_at timestamptz
)
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT b.responsible_id, COALESCE(b.estimated_value, 0), s.stage_type, s.stage_key,
         b.created_at, b.won_at, b.lost_at, b.lost_reason, b.last_movement_at
    FROM crm.card_board b
    JOIN crm.pipeline_stages s ON s.company_id = b.company_id AND s.id = b.stage_id
   WHERE b.company_id = p_company_id
     AND b.pipeline_id = COALESCE(p_pipeline_id, crm.sales_pipeline_id(p_company_id))
     AND b.archived_at IS NULL AND b.removed_at IS NULL AND b.counts_for_me
     AND (p_owner_id IS NULL OR b.responsible_id = p_owner_id)
     AND (p_source_id IS NULL OR b.lead_source_id = p_source_id)
     AND (p_stage_id IS NULL OR b.stage_id = p_stage_id)
$$;

-- ---------------------------------------------------------------------
-- 14. Privilégios: nada para visitante; funções internas não são chamadas pela API
-- ---------------------------------------------------------------------
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
     WHERE p.pronamespace = 'crm'::regnamespace
       AND p.proname IN (
         -- usadas pela tela ou pelas políticas
         'user_in_card', 'is_card_participant', 'participates_in_client', 'home_pipeline', 'card_is_in',
         'pipeline_has_cards', 'set_card_role', 'set_passage_responsible', 'enviar_para_outro_funil',
         'remove_passage', 'create_card_role', 'rename_card_role', 'set_card_role_active',
         'set_pipeline_sector_role', 'create_sequence_rule', 'update_sequence_rule', 'delete_sequence_rule',
         'card_timeline', 'board_client', 'board_stage', 'board_pipeline',
         -- internas
         'role_holder', 'default_responsible', 'open_passage', 'apply_card_role', 'open_card', 'admin_card_role',
         'add_default_card_setup', 'tg_home_passage', 'tg_run_sequence', 'tg_audit_passage', 'tg_guard_mover',
         'tg_card_item_pipeline', 'tg_check_sequence')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
     WHERE p.pronamespace = 'crm'::regnamespace
       AND p.proname IN (
         'is_card_participant', 'participates_in_client', 'home_pipeline', 'card_is_in',
         'pipeline_has_cards', 'set_card_role', 'set_passage_responsible', 'enviar_para_outro_funil',
         'remove_passage', 'create_card_role', 'rename_card_role', 'set_card_role_active',
         'set_pipeline_sector_role', 'create_sequence_rule', 'update_sequence_rule', 'delete_sequence_rule',
         'card_timeline', 'board_client', 'board_stage', 'board_pipeline')
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $$;

-- A API (PostgREST) relê a estrutura sem precisar reiniciar.
NOTIFY pgrst, 'reload schema';
