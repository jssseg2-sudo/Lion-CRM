-- =====================================================================
-- Lion CRM · Migration 019 · Vários funis (Fase 08a, PLANO 6d)
-- ---------------------------------------------------------------------
--   * crm.pipelines: os funis da empresa. O funil de hoje vira "Vendas"
--     (is_sales), que não pode ser apagado nem desativado.
--   * Colunas (pipeline_stages) e cards (opportunities) passam a ter funil.
--     O card sempre está no funil da sua coluna (chave estrangeira).
--   * origin_opportunity_id liga o card novo ao card de onde ele veio.
--   * Editar funis e colunas: só administrador. Enviar card para outro funil:
--     quem já enxerga o card.
--   * Relatórios, Calendário e CSV ganham o filtro de funil. Com o filtro em
--     "Vendas", os números são os mesmos de antes desta migration.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Funis
-- ---------------------------------------------------------------------
CREATE TABLE crm.pipelines (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL,
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  position     integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  is_active    boolean NOT NULL DEFAULT true,
  is_sales     boolean NOT NULL DEFAULT false,
  stalled_days integer CHECK (stalled_days BETWEEN 1 AND 365),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pipelines_company_id_key UNIQUE (company_id, id),
  CONSTRAINT pipelines_sales_stays_active CHECK (NOT is_sales OR is_active)
);
COMMENT ON TABLE crm.pipelines IS 'Funis (quadros kanban) da empresa. is_sales = funil "Vendas", usado pelos relatórios.';
COMMENT ON COLUMN crm.pipelines.stalled_days IS
  'Dias sem trocar de coluna para o card contar como parado. Nulo = o padrão da empresa (company_settings).';

CREATE UNIQUE INDEX pipelines_company_name_key ON crm.pipelines (company_id, lower(btrim(name)));
CREATE UNIQUE INDEX pipelines_company_sales_key ON crm.pipelines (company_id) WHERE is_sales;

CREATE TRIGGER pipelines_lock_company BEFORE UPDATE ON crm.pipelines
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_company();
CREATE TRIGGER pipelines_updated_at BEFORE UPDATE ON crm.pipelines
  FOR EACH ROW EXECUTE FUNCTION crm.tg_set_updated_at();
CREATE TRIGGER pipelines_audit AFTER INSERT OR UPDATE OR DELETE ON crm.pipelines
  FOR EACH ROW EXECUTE FUNCTION crm.tg_audit('pipeline');

ALTER TABLE crm.pipelines ENABLE ROW LEVEL SECURITY;
CREATE POLICY pipelines_select ON crm.pipelines FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY pipelines_write ON crm.pipelines FOR ALL TO authenticated
  USING (crm.is_company_admin(company_id)) WITH CHECK (crm.is_company_admin(company_id));

REVOKE ALL ON crm.pipelines FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON crm.pipelines TO authenticated;
GRANT ALL ON crm.pipelines TO service_role;

-- Colunas: antes gerente também escrevia; agora só administrador.
DROP POLICY pipeline_stages_write ON crm.pipeline_stages;
CREATE POLICY pipeline_stages_write ON crm.pipeline_stages FOR ALL TO authenticated
  USING (crm.is_company_admin(company_id)) WITH CHECK (crm.is_company_admin(company_id));

-- ---------------------------------------------------------------------
-- 2. O funil de hoje vira "Vendas", com todas as etapas e todos os negócios
-- ---------------------------------------------------------------------
ALTER TABLE crm.pipeline_stages ADD COLUMN pipeline_id uuid;
ALTER TABLE crm.opportunities
  ADD COLUMN pipeline_id uuid,
  ADD COLUMN origin_opportunity_id uuid;

-- Sem gatilhos: a mudança de estrutura não mexe em datas nem no histórico dos cards.
ALTER TABLE crm.pipeline_stages DISABLE TRIGGER USER;
ALTER TABLE crm.opportunities DISABLE TRIGGER USER;

INSERT INTO crm.pipelines (company_id, name, position, is_sales)
SELECT DISTINCT company_id, 'Vendas', 1, true FROM crm.pipeline_stages;

UPDATE crm.pipeline_stages s SET pipeline_id = p.id
  FROM crm.pipelines p WHERE p.company_id = s.company_id AND p.is_sales;

UPDATE crm.opportunities o SET pipeline_id = s.pipeline_id
  FROM crm.pipeline_stages s WHERE s.company_id = o.company_id AND s.id = o.stage_id;

ALTER TABLE crm.pipeline_stages ENABLE TRIGGER USER;
ALTER TABLE crm.opportunities ENABLE TRIGGER USER;

ALTER TABLE crm.pipeline_stages
  ALTER COLUMN pipeline_id SET NOT NULL,
  ADD CONSTRAINT pipeline_stages_pipeline_fk FOREIGN KEY (company_id, pipeline_id)
    REFERENCES crm.pipelines (company_id, id),
  ADD CONSTRAINT pipeline_stages_pipeline_id_key UNIQUE (company_id, pipeline_id, id);

-- Nome de coluna único dentro do funil ("Concluído" pode repetir entre funis).
DROP INDEX crm.pipeline_stages_company_name_key;
CREATE UNIQUE INDEX pipeline_stages_pipeline_name_key
  ON crm.pipeline_stages (company_id, pipeline_id, lower(name));

ALTER TABLE crm.opportunities
  ALTER COLUMN pipeline_id SET NOT NULL,
  ADD CONSTRAINT opportunities_pipeline_fk FOREIGN KEY (company_id, pipeline_id)
    REFERENCES crm.pipelines (company_id, id),
  -- Mesmo nome de antes (a API usa nos relacionamentos), agora com o funil junto.
  DROP CONSTRAINT opportunities_stage_fk,
  ADD CONSTRAINT opportunities_stage_fk FOREIGN KEY (company_id, pipeline_id, stage_id)
    REFERENCES crm.pipeline_stages (company_id, pipeline_id, id),
  ADD CONSTRAINT opportunities_origin_fk FOREIGN KEY (company_id, origin_opportunity_id)
    REFERENCES crm.opportunities (company_id, id) ON DELETE SET NULL (origin_opportunity_id),
  ADD CONSTRAINT opportunities_origin_not_self CHECK (origin_opportunity_id <> id);

CREATE INDEX opportunities_pipeline_idx ON crm.opportunities (company_id, pipeline_id);
CREATE INDEX opportunities_origin_idx ON crm.opportunities (company_id, origin_opportunity_id)
  WHERE origin_opportunity_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- 3. Regras garantidas no banco (valem para as funções e para escrita direta)
-- ---------------------------------------------------------------------

-- Funil: a marca "Vendas" não muda; "Vendas" e funil com cards não se apagam.
CREATE FUNCTION crm.tg_guard_pipeline()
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
  IF EXISTS (SELECT 1 FROM crm.opportunities o WHERE o.company_id = OLD.company_id AND o.pipeline_id = OLD.id) THEN
    RAISE EXCEPTION 'Este funil tem cards: ele só pode ser desativado' USING ERRCODE = '23503', HINT = 'has_cards';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER pipelines_guard BEFORE INSERT OR UPDATE OR DELETE ON crm.pipelines
  FOR EACH ROW EXECUTE FUNCTION crm.tg_guard_pipeline();

-- Coluna: não troca de funil nem de tipo; só se apaga vazia; só se desativa sem cards.
CREATE FUNCTION crm.tg_guard_stage()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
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
         SELECT 1 FROM crm.opportunities o
          WHERE o.company_id = OLD.company_id AND o.stage_id = OLD.id AND o.archived_at IS NULL) THEN
      RAISE EXCEPTION 'Mova os cards para outra coluna antes de desativar esta' USING ERRCODE = '23514', HINT = 'has_cards';
    END IF;
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM crm.opportunities o WHERE o.company_id = OLD.company_id AND o.stage_id = OLD.id) THEN
    RAISE EXCEPTION 'Esta coluna tem cards: ela só pode ser desativada, depois de mover os cards'
      USING ERRCODE = '23503', HINT = 'has_cards';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER pipeline_stages_guard BEFORE INSERT OR UPDATE OR DELETE ON crm.pipeline_stages
  FOR EACH ROW EXECUTE FUNCTION crm.tg_guard_stage();

-- Todo funil ativo tem pelo menos 1 coluna aberta, 1 de ganho e 1 de perdido.
-- Conferido no fim da transação, para o funil novo poder nascer antes das colunas.
CREATE FUNCTION crm.tg_check_pipeline_columns()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_pipeline uuid;
BEGIN
  IF TG_TABLE_NAME = 'pipelines' THEN
    v_pipeline := NEW.id;
  ELSE
    v_pipeline := OLD.pipeline_id;
  END IF;
  IF EXISTS (
       SELECT 1 FROM crm.pipelines p
        WHERE p.id = v_pipeline AND p.is_active
          AND (SELECT count(DISTINCT s.stage_type) FROM crm.pipeline_stages s
                WHERE s.company_id = p.company_id AND s.pipeline_id = p.id AND s.is_active) < 3) THEN
    RAISE EXCEPTION 'Todo funil ativo precisa de pelo menos uma coluna aberta, uma de ganho e uma de perdido'
      USING ERRCODE = '23514', HINT = 'pipeline_columns';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER pipelines_columns_on_create AFTER INSERT ON crm.pipelines
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.is_active)
  EXECUTE FUNCTION crm.tg_check_pipeline_columns();
CREATE CONSTRAINT TRIGGER pipelines_columns_on_reactivate AFTER UPDATE OF is_active ON crm.pipelines
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.is_active AND NOT OLD.is_active)
  EXECUTE FUNCTION crm.tg_check_pipeline_columns();
CREATE CONSTRAINT TRIGGER pipeline_stages_columns_on_disable AFTER UPDATE OF is_active ON crm.pipeline_stages
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.is_active AND NOT NEW.is_active)
  EXECUTE FUNCTION crm.tg_check_pipeline_columns();
CREATE CONSTRAINT TRIGGER pipeline_stages_columns_on_delete AFTER DELETE ON crm.pipeline_stages
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION crm.tg_check_pipeline_columns();

-- Card: o funil vem da coluna e só anda dentro dele. O resto é igual à migration 007.
CREATE OR REPLACE FUNCTION crm.tg_opportunity_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_type     text;
  v_active   boolean;
  v_name     text;
  v_pipeline uuid;
  v_pipeline_active boolean;
  v_moved    boolean := TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id;
BEGIN
  IF TG_OP = 'UPDATE' AND v_moved AND OLD.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Oportunidade arquivada não pode ser movida' USING ERRCODE = '23514';
  END IF;

  SELECT s.stage_type, s.is_active, s.name, s.pipeline_id, p.is_active
    INTO v_type, v_active, v_name, v_pipeline, v_pipeline_active
    FROM crm.pipeline_stages s
    JOIN crm.pipelines p ON p.company_id = s.company_id AND p.id = s.pipeline_id
   WHERE s.company_id = NEW.company_id AND s.id = NEW.stage_id;

  IF TG_OP = 'INSERT' THEN
    NEW.pipeline_id := COALESCE(NEW.pipeline_id, v_pipeline);
    IF v_pipeline IS NOT NULL AND NEW.pipeline_id <> v_pipeline THEN
      RAISE EXCEPTION 'A coluna escolhida é de outro funil' USING ERRCODE = '23514', HINT = 'cross_pipeline';
    END IF;
  ELSIF NEW.pipeline_id IS DISTINCT FROM OLD.pipeline_id OR (v_moved AND v_pipeline IS DISTINCT FROM OLD.pipeline_id AND v_pipeline IS NOT NULL) THEN
    RAISE EXCEPTION 'O card só anda entre as colunas do mesmo funil. Para outro funil, use "Enviar para outro funil".'
      USING ERRCODE = '23514', HINT = 'cross_pipeline';
  END IF;

  IF v_moved THEN
    IF v_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'A etapa de destino está inativa' USING ERRCODE = '23514';
    END IF;
    IF v_pipeline_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Este funil está desativado' USING ERRCODE = '23514', HINT = 'pipeline_inactive';
    END IF;
    NEW.last_movement_at := now();
    NEW.won_at  := CASE WHEN v_type = 'won'  THEN now() END;
    NEW.lost_at := CASE WHEN v_type = 'lost' THEN now() END;
  ELSE
    -- Sem troca de etapa: datas do sistema não mudam.
    NEW.last_movement_at := OLD.last_movement_at;
    NEW.won_at := OLD.won_at;
    NEW.lost_at := OLD.lost_at;
  END IF;

  IF v_type = 'lost' THEN
    IF NEW.lost_reason IS NULL OR length(btrim(NEW.lost_reason)) < 3 THEN
      RAISE EXCEPTION 'Informe o motivo da perda para mover para "%"', v_name USING ERRCODE = '23514';
    END IF;
    NEW.lost_reason := btrim(NEW.lost_reason);
  ELSE
    NEW.lost_reason := NULL;  -- motivo anterior continua no histórico (audit_log)
  END IF;

  RETURN NEW;
END;
$$;

-- Ligação de origem: só para card que a pessoa enxerga, do mesmo cliente, e não muda depois.
CREATE FUNCTION crm.tg_guard_origin()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- current_user só é authenticated/anon em escrita vinda da API.
    IF NEW.origin_opportunity_id IS DISTINCT FROM OLD.origin_opportunity_id
       AND current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'A ligação entre os cards não pode ser alterada' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.origin_opportunity_id IS NOT NULL THEN
    IF current_user IN ('authenticated', 'anon') AND NOT crm.can_see_opportunity(NEW.origin_opportunity_id) THEN
      RAISE EXCEPTION 'Oportunidade não encontrada' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM crm.opportunities o
                    WHERE o.company_id = NEW.company_id AND o.id = NEW.origin_opportunity_id
                      AND o.client_id = NEW.client_id) THEN
      RAISE EXCEPTION 'O card de origem precisa ser do mesmo cliente' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opportunities_guard_origin BEFORE INSERT OR UPDATE OF origin_opportunity_id ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_guard_origin();

-- O card original não muda; o envio fica registrado no histórico dele.
CREATE FUNCTION crm.tg_audit_sent_card()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
  SELECT NEW.company_id, 'opportunity', NEW.origin_opportunity_id, 'sent_to_pipeline',
         format('Enviado para o funil "%s"', p.name),
         jsonb_build_object('new_opportunity_id', NEW.id, 'pipeline_id', NEW.pipeline_id), auth.uid()
    FROM crm.pipelines p WHERE p.company_id = NEW.company_id AND p.id = NEW.pipeline_id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER opportunities_audit_sent AFTER INSERT ON crm.opportunities
  FOR EACH ROW WHEN (NEW.origin_opportunity_id IS NOT NULL)
  EXECUTE FUNCTION crm.tg_audit_sent_card();

-- ---------------------------------------------------------------------
-- 4. Funções de funis e colunas (só administrador)
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.require_pipeline_admin(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF p_company_id IS NULL OR NOT crm.is_company_admin(p_company_id) THEN
    RAISE EXCEPTION 'Só o administrador pode mudar funis e colunas' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- Funil e coluna pedidos, já conferindo que quem chama é o administrador.
CREATE FUNCTION crm.admin_pipeline(p_pipeline_id uuid)
RETURNS crm.pipelines
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines;
BEGIN
  SELECT * INTO v_row FROM crm.pipelines WHERE id = p_pipeline_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Funil não encontrado' USING ERRCODE = 'P0002';
  END IF;
  PERFORM crm.require_pipeline_admin(v_row.company_id);
  RETURN v_row;
END;
$$;

CREATE FUNCTION crm.admin_stage(p_stage_id uuid)
RETURNS crm.pipeline_stages
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipeline_stages;
BEGIN
  SELECT * INTO v_row FROM crm.pipeline_stages WHERE id = p_stage_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coluna não encontrada' USING ERRCODE = 'P0002';
  END IF;
  PERFORM crm.require_pipeline_admin(v_row.company_id);
  RETURN v_row;
END;
$$;

-- Colunas com que um funil nasce.
CREATE FUNCTION crm.add_default_columns(p_company_id uuid, p_pipeline_id uuid)
RETURNS void
LANGUAGE sql SET search_path = ''
AS $$
  INSERT INTO crm.pipeline_stages (company_id, pipeline_id, name, position, stage_type) VALUES
    (p_company_id, p_pipeline_id, 'A fazer',           1, 'open'),
    (p_company_id, p_pipeline_id, 'Em andamento',      2, 'open'),
    (p_company_id, p_pipeline_id, 'Concluído',         3, 'won'),
    (p_company_id, p_pipeline_id, 'Perdido/Cancelado', 4, 'lost');
$$;

CREATE FUNCTION crm.create_pipeline(p_company_id uuid, p_name text)
RETURNS crm.pipelines
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines;
BEGIN
  PERFORM crm.require_pipeline_admin(p_company_id);
  INSERT INTO crm.pipelines (company_id, name, position)
  SELECT p_company_id, p_name, COALESCE(max(position), 0) + 1 FROM crm.pipelines WHERE company_id = p_company_id
  RETURNING * INTO v_row;
  PERFORM crm.add_default_columns(p_company_id, v_row.id);
  RETURN v_row;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe um funil com esse nome' USING ERRCODE = '23505', HINT = 'duplicate_name';
END;
$$;

CREATE FUNCTION crm.rename_pipeline(p_pipeline_id uuid, p_name text)
RETURNS crm.pipelines
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines := crm.admin_pipeline(p_pipeline_id);
BEGIN
  UPDATE crm.pipelines SET name = p_name WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe um funil com esse nome' USING ERRCODE = '23505', HINT = 'duplicate_name';
END;
$$;

-- Recebe os ids na ordem nova. Os que não vierem ficam depois, na ordem em que estavam.
CREATE FUNCTION crm.reorder_pipelines(p_company_id uuid, p_pipeline_ids uuid[])
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  PERFORM crm.require_pipeline_admin(p_company_id);
  IF EXISTS (SELECT 1 FROM unnest(p_pipeline_ids) AS x(id)
              WHERE x.id IS NULL OR x.id NOT IN (SELECT p.id FROM crm.pipelines p WHERE p.company_id = p_company_id)) THEN
    RAISE EXCEPTION 'Funil não encontrado' USING ERRCODE = 'P0002';
  END IF;
  UPDATE crm.pipelines p SET position = n.position
    FROM (SELECT q.id, row_number() OVER (
                   ORDER BY array_position(p_pipeline_ids, q.id) NULLS LAST, q.position, q.created_at, q.id) AS position
            FROM crm.pipelines q WHERE q.company_id = p_company_id) n
   WHERE p.id = n.id AND p.position <> n.position;
END;
$$;

CREATE FUNCTION crm.set_pipeline_active(p_pipeline_id uuid, p_active boolean)
RETURNS crm.pipelines
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines := crm.admin_pipeline(p_pipeline_id);
BEGIN
  UPDATE crm.pipelines SET is_active = p_active WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

CREATE FUNCTION crm.delete_pipeline(p_pipeline_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines := crm.admin_pipeline(p_pipeline_id);
BEGIN
  IF v_row.is_sales THEN
    RAISE EXCEPTION 'O funil de vendas não pode ser apagado' USING ERRCODE = '23514', HINT = 'sales_pipeline';
  END IF;
  IF EXISTS (SELECT 1 FROM crm.opportunities o WHERE o.company_id = v_row.company_id AND o.pipeline_id = v_row.id) THEN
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

-- "Dias para parado" do funil é regra do funil: gerente e administrador, como hoje.
-- Nulo volta a usar o padrão da empresa.
CREATE FUNCTION crm.set_pipeline_stalled_days(p_pipeline_id uuid, p_days integer)
RETURNS crm.pipelines
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row crm.pipelines;
BEGIN
  SELECT * INTO v_row FROM crm.pipelines WHERE id = p_pipeline_id;
  IF NOT FOUND OR NOT crm.is_company_manager(v_row.company_id) THEN
    RAISE EXCEPTION 'Só gerente ou administrador podem mudar as regras do funil' USING ERRCODE = '42501';
  END IF;
  UPDATE crm.pipelines SET stalled_days = p_days WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- Coluna nova aberta entra antes das colunas de fechamento; ganho e perdido, no fim.
CREATE FUNCTION crm.create_stage(
  p_pipeline_id uuid, p_name text, p_stage_type text DEFAULT 'open', p_color text DEFAULT NULL
)
RETURNS crm.pipeline_stages
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_pipeline crm.pipelines := crm.admin_pipeline(p_pipeline_id);
  v_position integer;
  v_row      crm.pipeline_stages;
BEGIN
  IF p_stage_type = 'open' THEN
    SELECT min(s.position) INTO v_position FROM crm.pipeline_stages s
     WHERE s.pipeline_id = v_pipeline.id AND s.stage_type <> 'open';
    IF v_position IS NOT NULL THEN
      UPDATE crm.pipeline_stages SET position = position + 1
       WHERE pipeline_id = v_pipeline.id AND position >= v_position;
    END IF;
  END IF;
  IF v_position IS NULL THEN
    SELECT COALESCE(max(s.position), 0) + 1 INTO v_position FROM crm.pipeline_stages s
     WHERE s.pipeline_id = v_pipeline.id;
  END IF;
  INSERT INTO crm.pipeline_stages (company_id, pipeline_id, name, position, stage_type, color)
  VALUES (v_pipeline.company_id, v_pipeline.id, btrim(p_name), v_position, p_stage_type, p_color)
  RETURNING * INTO v_row;
  RETURN v_row;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe uma coluna com esse nome neste funil' USING ERRCODE = '23505', HINT = 'duplicate_name';
END;
$$;

CREATE FUNCTION crm.rename_stage(p_stage_id uuid, p_name text)
RETURNS crm.pipeline_stages
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipeline_stages := crm.admin_stage(p_stage_id);
BEGIN
  UPDATE crm.pipeline_stages SET name = btrim(p_name) WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe uma coluna com esse nome neste funil' USING ERRCODE = '23505', HINT = 'duplicate_name';
END;
$$;

-- Cor nula volta à cor padrão da tela.
CREATE FUNCTION crm.set_stage_color(p_stage_id uuid, p_color text DEFAULT NULL)
RETURNS crm.pipeline_stages
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipeline_stages := crm.admin_stage(p_stage_id);
BEGIN
  UPDATE crm.pipeline_stages SET color = p_color WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

CREATE FUNCTION crm.reorder_stages(p_pipeline_id uuid, p_stage_ids uuid[])
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_pipeline crm.pipelines := crm.admin_pipeline(p_pipeline_id);
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(p_stage_ids) AS x(id)
              WHERE x.id IS NULL OR x.id NOT IN (SELECT s.id FROM crm.pipeline_stages s WHERE s.pipeline_id = v_pipeline.id)) THEN
    RAISE EXCEPTION 'Coluna não encontrada neste funil' USING ERRCODE = 'P0002';
  END IF;
  UPDATE crm.pipeline_stages s SET position = n.position
    FROM (SELECT q.id, row_number() OVER (
                   ORDER BY array_position(p_stage_ids, q.id) NULLS LAST, q.position, q.created_at, q.id) AS position
            FROM crm.pipeline_stages q WHERE q.pipeline_id = v_pipeline.id) n
   WHERE s.id = n.id AND s.position <> n.position;
END;
$$;

CREATE FUNCTION crm.set_stage_active(p_stage_id uuid, p_active boolean)
RETURNS crm.pipeline_stages
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipeline_stages := crm.admin_stage(p_stage_id);
BEGIN
  UPDATE crm.pipeline_stages SET is_active = p_active WHERE id = v_row.id RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

CREATE FUNCTION crm.delete_stage(p_stage_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row crm.pipeline_stages := crm.admin_stage(p_stage_id);
BEGIN
  DELETE FROM crm.pipeline_stages WHERE id = v_row.id;
  IF v_row.stage_key IS NOT NULL THEN
    UPDATE crm.company_settings SET proposal_stage_keys = array_remove(proposal_stage_keys, v_row.stage_key)
     WHERE company_id = v_row.company_id AND v_row.stage_key = ANY (proposal_stage_keys);
  END IF;
END;
$$;

-- ---------------------------------------------------------------------
-- 5. Enviar para outro funil: quem enxerga o card (roda com o RLS de quem chama).
--    Cria um card na 1ª coluna aberta do funil escolhido, do mesmo cliente,
--    ligado ao original. O original não muda. Sem p_owner_id, o responsável é
--    o mesmo; vendedor não passa para outra pessoa (gatilho da migration 012).
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.enviar_para_outro_funil(
  p_opportunity_id uuid, p_pipeline_id uuid, p_owner_id uuid DEFAULT NULL
)
RETURNS crm.opportunities
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_from  crm.opportunities;
  v_stage uuid;
  v_row   crm.opportunities;
BEGIN
  SELECT * INTO v_from FROM crm.opportunities WHERE id = p_opportunity_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oportunidade não encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_from.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Oportunidade arquivada não pode ser enviada' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM crm.clients c WHERE c.id = v_from.client_id AND c.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Cliente arquivado: reative o cliente antes de enviar' USING ERRCODE = '23514';
  END IF;
  IF p_pipeline_id = v_from.pipeline_id THEN
    RAISE EXCEPTION 'Escolha um funil diferente do atual' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM crm.pipelines p
                  WHERE p.id = p_pipeline_id AND p.company_id = v_from.company_id AND p.is_active) THEN
    RAISE EXCEPTION 'Funil não encontrado ou desativado' USING ERRCODE = 'P0002';
  END IF;
  SELECT s.id INTO v_stage FROM crm.pipeline_stages s
   WHERE s.pipeline_id = p_pipeline_id AND s.is_active AND s.stage_type = 'open'
   ORDER BY s.position, s.created_at LIMIT 1;

  INSERT INTO crm.opportunities (
    company_id, client_id, stage_id, owner_id, title, project_type, estimated_value, lead_source_id,
    origin_opportunity_id
  ) VALUES (
    v_from.company_id, v_from.client_id, v_stage, COALESCE(p_owner_id, v_from.owner_id), v_from.title,
    v_from.project_type, v_from.estimated_value, v_from.lead_source_id, v_from.id
  )
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------
-- 6. Criar negócio: sem coluna informada, vai para a 1ª do funil pedido
--    (p_opportunity.pipeline_id) ou de "Vendas".
-- ---------------------------------------------------------------------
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
    company_id, client_id, pipeline_id, stage_id, owner_id, title, project_type,
    estimated_value, lead_source_id, expected_close_date, lost_reason
  ) VALUES (
    p_company_id,
    v_client_id,
    v_pipeline_id,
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
-- 7. Padrões de uma empresa nova
-- ---------------------------------------------------------------------
-- Os quatro funis além de "Vendas".
CREATE FUNCTION crm.add_default_pipelines(p_company_id uuid)
RETURNS void
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_name     text;
  v_position integer := 1;
  v_id       uuid;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['SDR', 'Projetos', 'Compras', 'Instalação'] LOOP
    v_position := v_position + 1;
    INSERT INTO crm.pipelines (company_id, name, position) VALUES (p_company_id, v_name, v_position)
    RETURNING id INTO v_id;
    PERFORM crm.add_default_columns(p_company_id, v_id);
  END LOOP;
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

-- Empresas que já usam o CRM ganham SDR, Projetos, Compras e Instalação.
SELECT crm.add_default_pipelines(p.company_id) FROM crm.pipelines p WHERE p.is_sales;

-- ---------------------------------------------------------------------
-- 8. Relatórios, Calendário e CSV com filtro de funil
-- ---------------------------------------------------------------------
-- Nos relatórios, funil nulo = "Vendas". Na lista de atividades
-- (countable_activities), nulo = todos os funis, que é o que o Calendário mostra.
-- Atividade sem negócio conta junto com "Vendas", como antes desta migration.
CREATE FUNCTION crm.sales_pipeline_id(p_company_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT p.id FROM crm.pipelines p WHERE p.company_id = p_company_id AND p.is_sales
$$;

-- As assinaturas ganham o funil no fim: apagar e recriar evita duas versões da mesma função.
DROP FUNCTION crm.report_overview(uuid, date, date, uuid, uuid, uuid);
DROP FUNCTION crm.report_summary(uuid, date, date, uuid, uuid, uuid);
DROP FUNCTION crm.report_sellers(uuid, date, date, uuid, uuid, uuid);
DROP FUNCTION crm.report_loss_reasons(uuid, date, date, uuid, uuid, uuid, int);
DROP FUNCTION crm.report_deals(uuid, uuid, uuid, uuid);
DROP FUNCTION crm.report_tasks(uuid, uuid, uuid, uuid);
DROP FUNCTION crm.countable_activities(uuid, uuid, uuid);
DROP FUNCTION crm.countable_activity_ids(uuid, uuid, uuid);

-- Igual à migration 018, mais o funil. O funil usa o negócio real (mesmo o de
-- um colega): assim o número de "Vendas" não muda e é o mesmo para todos.
CREATE FUNCTION crm.countable_activity_ids(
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
     AND (p_pipeline_id IS NULL
          OR a.opportunity_id IN (SELECT o.id FROM crm.opportunities o
                                   WHERE o.company_id = p_company_id AND o.pipeline_id = p_pipeline_id)
          OR (a.opportunity_id IS NULL AND (SELECT p_pipeline_id = crm.sales_pipeline_id(p_company_id))))
     AND ((p_source_id IS NULL AND p_stage_id IS NULL) OR EXISTS (
           SELECT 1 FROM crm.opportunities o
            WHERE o.id = a.opportunity_id AND o.company_id = p_company_id
              AND (p_source_id IS NULL OR o.lead_source_id = p_source_id)
              AND (p_stage_id IS NULL OR o.stage_id = p_stage_id)
              -- O responsável enxerga este negócio? (sem responsável: só gestor vê a atividade)
              AND (a.owner_id IS NULL OR o.owner_id = a.owner_id
                   OR a.owner_id IN (SELECT s.user_id FROM sees_every_deal s))))
$$;

CREATE FUNCTION crm.countable_activities(
  p_company_id uuid, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL, p_pipeline_id uuid DEFAULT NULL
)
RETURNS SETOF crm.activities
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT a.*
    FROM crm.activities a
   WHERE a.company_id = p_company_id
     AND a.id IN (SELECT crm.countable_activity_ids(p_company_id, p_source_id, p_stage_id, p_pipeline_id))
$$;

CREATE FUNCTION crm.report_deals(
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
  SELECT o.owner_id, COALESCE(o.estimated_value, 0), s.stage_type, s.stage_key,
         o.created_at, o.won_at, o.lost_at, o.lost_reason, o.last_movement_at
    FROM crm.opportunities o
    JOIN crm.pipeline_stages s ON s.company_id = o.company_id AND s.id = o.stage_id
   WHERE o.company_id = p_company_id
     AND o.pipeline_id = COALESCE(p_pipeline_id, crm.sales_pipeline_id(p_company_id))
     AND o.archived_at IS NULL
     AND (p_owner_id IS NULL OR o.owner_id = p_owner_id)
     AND (p_source_id IS NULL OR o.lead_source_id = p_source_id)
     AND (p_stage_id IS NULL OR o.stage_id = p_stage_id)
$$;

CREATE FUNCTION crm.report_tasks(
  p_company_id uuid, p_owner_id uuid, p_source_id uuid, p_stage_id uuid, p_pipeline_id uuid DEFAULT NULL
)
RETURNS TABLE (owner_id uuid, due_at timestamptz, completed_at timestamptz)
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT a.owner_id, a.due_at, a.completed_at
    FROM crm.activities a
   WHERE a.company_id = p_company_id
     AND (p_owner_id IS NULL OR a.owner_id = p_owner_id)
     AND a.id IN (SELECT crm.countable_activity_ids(p_company_id, p_source_id, p_stage_id,
                    COALESCE(p_pipeline_id, crm.sales_pipeline_id(p_company_id))))
$$;

CREATE FUNCTION crm.report_summary(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL,
  p_pipeline_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
DECLARE
  v_start timestamptz;
  v_end   timestamptz;
  v_days  int;
  v_keys  text[];
  v_now   jsonb;
  v_in    jsonb;
BEGIN
  SELECT b.starts_at, b.ends_at INTO v_start, v_end FROM crm.report_bounds(p_company_id, p_from, p_to) b;

  -- Sem linha em company_settings valem os padrões (decisão D16).
  SELECT cs.stalled_days, cs.proposal_stage_keys INTO v_days, v_keys
    FROM crm.company_settings cs WHERE cs.company_id = p_company_id;
  v_keys := COALESCE(v_keys, ARRAY['proposal_drafting', 'proposal_sent']);
  -- "Dias para parado" do funil vale mais que o da empresa.
  v_days := COALESCE(
    (SELECT p.stalled_days FROM crm.pipelines p
      WHERE p.company_id = p_company_id AND p.id = COALESCE(p_pipeline_id, crm.sales_pipeline_id(p_company_id))),
    v_days, 7);

  SELECT jsonb_build_object(
           'open_count',     count(*) FILTER (WHERE d.stage_type = 'open'),
           'open_value',     COALESCE(sum(d.value) FILTER (WHERE d.stage_type = 'open'), 0),
           'proposal_count', count(*) FILTER (WHERE d.stage_type = 'open' AND d.stage_key = ANY (v_keys)),
           'stalled_count',  count(*) FILTER (WHERE d.stage_type = 'open'
                                AND d.last_movement_at <= now() - make_interval(hours => 24 * v_days)),
           'stalled_days',   v_days),
         jsonb_build_object(
           'new_count',  count(*) FILTER (WHERE d.created_at >= v_start AND d.created_at < v_end),
           'won_count',  count(*) FILTER (WHERE d.stage_type = 'won' AND d.won_at >= v_start AND d.won_at < v_end),
           'won_value',  COALESCE(sum(d.value) FILTER (WHERE d.stage_type = 'won' AND d.won_at >= v_start AND d.won_at < v_end), 0),
           'lost_count', count(*) FILTER (WHERE d.stage_type = 'lost' AND d.lost_at >= v_start AND d.lost_at < v_end))
    INTO v_now, v_in
    FROM crm.report_deals(p_company_id, p_owner_id, p_source_id, p_stage_id, p_pipeline_id) d;

  SELECT v_now || jsonb_build_object('overdue_count',
           count(*) FILTER (WHERE t.completed_at IS NULL AND t.due_at < now())),
         v_in || jsonb_build_object('done_count',
           count(*) FILTER (WHERE t.completed_at >= v_start AND t.completed_at < v_end))
    INTO v_now, v_in
    FROM crm.report_tasks(p_company_id, p_owner_id, p_source_id, p_stage_id, p_pipeline_id) t;

  v_in := v_in || jsonb_build_object('conversion_rate',
    round((v_in ->> 'won_count')::numeric
          / NULLIF((v_in ->> 'won_count')::int + (v_in ->> 'lost_count')::int, 0), 4));

  RETURN jsonb_build_object('period', jsonb_build_object('from', p_from, 'to', p_to),
                            'now', v_now, 'in_period', v_in);
END;
$$;

CREATE FUNCTION crm.report_sellers(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL,
  p_pipeline_id uuid DEFAULT NULL
)
RETURNS TABLE (
  user_id uuid, full_name text, new_count bigint, won_count bigint, won_value numeric,
  lost_count bigint, conversion_rate numeric, overdue_count bigint
)
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE
  v_start timestamptz;
  v_end   timestamptz;
  v_team  boolean;
BEGIN
  SELECT b.starts_at, b.ends_at INTO v_start, v_end FROM crm.report_bounds(p_company_id, p_from, p_to) b;
  v_team := crm.sees_all(p_company_id);

  RETURN QUERY
  WITH deals AS (
    SELECT d.owner_id,
           count(*) FILTER (WHERE d.created_at >= v_start AND d.created_at < v_end) AS new_count,
           count(*) FILTER (WHERE d.stage_type = 'won' AND d.won_at >= v_start AND d.won_at < v_end) AS won_count,
           COALESCE(sum(d.value) FILTER (WHERE d.stage_type = 'won' AND d.won_at >= v_start AND d.won_at < v_end), 0) AS won_value,
           count(*) FILTER (WHERE d.stage_type = 'lost' AND d.lost_at >= v_start AND d.lost_at < v_end) AS lost_count
      FROM crm.report_deals(p_company_id, p_owner_id, p_source_id, p_stage_id, p_pipeline_id) d
     GROUP BY d.owner_id
  ),
  late AS (
    SELECT t.owner_id, count(*) AS overdue_count
      FROM crm.report_tasks(p_company_id, p_owner_id, p_source_id, p_stage_id, p_pipeline_id) t
     WHERE t.completed_at IS NULL AND t.due_at < now()
     GROUP BY t.owner_id
  ),
  people AS (
    SELECT p.user_id, p.full_name, p.commercial_role = 'seller' AND p.is_active AS is_seller
      FROM crm.company_directory(p_company_id) p
  ),
  ids AS (
    SELECT deals.owner_id FROM deals
    UNION SELECT late.owner_id FROM late
    UNION SELECT people.user_id FROM people
           WHERE people.is_seller AND (p_owner_id IS NULL OR people.user_id = p_owner_id)
  )
  SELECT ids.owner_id, people.full_name,
         COALESCE(deals.new_count, 0), COALESCE(deals.won_count, 0), COALESCE(deals.won_value, 0),
         COALESCE(deals.lost_count, 0),
         round(deals.won_count::numeric / NULLIF(deals.won_count + deals.lost_count, 0), 4),
         COALESCE(late.overdue_count, 0)
    FROM ids
    LEFT JOIN people ON people.user_id = ids.owner_id
    LEFT JOIN deals ON deals.owner_id IS NOT DISTINCT FROM ids.owner_id
    LEFT JOIN late ON late.owner_id IS NOT DISTINCT FROM ids.owner_id
   WHERE (v_team OR ids.owner_id = auth.uid())
     -- Vendedor ativo aparece mesmo zerado; os demais só se tiverem algum número.
     AND (people.is_seller
          OR COALESCE(deals.new_count, 0) + COALESCE(deals.won_count, 0)
             + COALESCE(deals.lost_count, 0) + COALESCE(late.overdue_count, 0) > 0)
   ORDER BY (ids.owner_id IS NULL), 5 DESC, 4 DESC, lower(people.full_name), ids.owner_id;
END;
$$;

CREATE FUNCTION crm.report_loss_reasons(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL,
  p_limit int DEFAULT 5, p_pipeline_id uuid DEFAULT NULL
)
RETURNS TABLE (reason text, lost_count bigint, lost_value numeric)
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
DECLARE
  v_start timestamptz;
  v_end   timestamptz;
BEGIN
  SELECT b.starts_at, b.ends_at INTO v_start, v_end FROM crm.report_bounds(p_company_id, p_from, p_to) b;

  RETURN QUERY
  SELECT (array_agg(x.clean ORDER BY x.lost_at DESC))[1], count(*), sum(x.value)
    FROM (
      SELECT COALESCE(NULLIF(btrim(regexp_replace(d.lost_reason, '\s+', ' ', 'g')), ''), 'Sem motivo informado') AS clean,
             d.value, d.lost_at
        FROM crm.report_deals(p_company_id, p_owner_id, p_source_id, p_stage_id, p_pipeline_id) d
       WHERE d.stage_type = 'lost' AND d.lost_at >= v_start AND d.lost_at < v_end
    ) x
   GROUP BY lower(x.clean)
   ORDER BY 2 DESC, 3 DESC, 1
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 5), 1), 50);
END;
$$;

CREATE FUNCTION crm.report_overview(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL,
  p_pipeline_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT crm.report_summary(p_company_id, p_from, p_to, p_owner_id, p_source_id, p_stage_id, p_pipeline_id)
    || jsonb_build_object(
         'sellers', COALESCE((SELECT jsonb_agg(to_jsonb(s))
            FROM crm.report_sellers(p_company_id, p_from, p_to, p_owner_id, p_source_id, p_stage_id, p_pipeline_id) s), '[]'::jsonb),
         'loss_reasons', COALESCE((SELECT jsonb_agg(to_jsonb(r))
            FROM crm.report_loss_reasons(p_company_id, p_from, p_to, p_owner_id, p_source_id, p_stage_id,
                                         p_pipeline_id => p_pipeline_id) r), '[]'::jsonb))
$$;

-- ---------------------------------------------------------------------
-- 9. Privilégios: nada para visitante. Gatilhos não são chamados direto.
-- ---------------------------------------------------------------------
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
     WHERE p.pronamespace = 'crm'::regnamespace
       AND (p.proname LIKE 'report\_%' OR p.proname IN (
             'countable_activity_ids', 'countable_activities', 'sales_pipeline_id',
             'require_pipeline_admin', 'admin_pipeline', 'admin_stage', 'add_default_columns', 'add_default_pipelines',
             'create_pipeline', 'rename_pipeline', 'reorder_pipelines', 'set_pipeline_active', 'delete_pipeline',
             'set_pipeline_stalled_days', 'create_stage', 'rename_stage', 'set_stage_color', 'reorder_stages',
             'set_stage_active', 'delete_stage', 'enviar_para_outro_funil'))
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION
  crm.tg_guard_pipeline(), crm.tg_guard_stage(), crm.tg_check_pipeline_columns(),
  crm.tg_guard_origin(), crm.tg_audit_sent_card()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  crm.tg_guard_pipeline(), crm.tg_guard_stage(), crm.tg_check_pipeline_columns(),
  crm.tg_guard_origin(), crm.tg_audit_sent_card()
TO service_role;

-- A API (PostgREST) relê a estrutura sem precisar reiniciar.
NOTIFY pgrst, 'reload schema';
