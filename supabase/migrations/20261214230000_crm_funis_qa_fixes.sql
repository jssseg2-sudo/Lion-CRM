-- ---------------------------------------------------------------------
-- Migration 020: correções do QA da Fase 08 (docs/relatorios/FASE-08.md).
-- M1 card repetido ao reenviar; B1 e B2 disputas entre dois pedidos ao mesmo
-- tempo; B5 nome de coluna com espaço sobrando.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 1. M1: um card só tem UM card não arquivado em cada funil de destino.
--    Quem garante é o índice: vale para pedidos simultâneos, para gravação
--    direta e mesmo quando quem envia não enxerga o card que já está lá
--    (RLS). Arquivado o card de destino, pode enviar de novo.
-- ---------------------------------------------------------------------
CREATE UNIQUE INDEX opportunities_sent_once_key
  ON crm.opportunities (company_id, origin_opportunity_id, pipeline_id)
  WHERE origin_opportunity_id IS NOT NULL AND archived_at IS NULL;

-- Igual à migration 019, mais a trava no card original e a recusa em português.
CREATE OR REPLACE FUNCTION crm.enviar_para_outro_funil(
  p_opportunity_id uuid, p_pipeline_id uuid, p_owner_id uuid DEFAULT NULL
)
RETURNS crm.opportunities
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_from       crm.opportunities;
  v_stage      uuid;
  v_row        crm.opportunities;
  v_constraint text;
BEGIN
  -- Trava o original: dois envios do mesmo card entram em fila.
  SELECT * INTO v_from FROM crm.opportunities WHERE id = p_opportunity_id FOR UPDATE;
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
EXCEPTION WHEN unique_violation THEN
  GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
  IF v_constraint IS DISTINCT FROM 'opportunities_sent_once_key' THEN
    RAISE;
  END IF;
  -- Código 23514 (regra do CRM): a tela mostra esta frase como está.
  RAISE EXCEPTION 'Este card já foi enviado para esse funil. Para enviar de novo, arquive o card que está lá.'
    USING ERRCODE = '23514', HINT = 'already_sent';
END;
$$;

-- ---------------------------------------------------------------------
-- 2. B1: duas desativações (ou exclusões) de coluna ao mesmo tempo. A conferência
--    das colunas trava a linha do funil, e a segunda só conta depois de a
--    primeira gravar. "NO KEY" não atrapalha quem está criando cards no funil.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.tg_check_pipeline_columns()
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
  PERFORM 1 FROM crm.pipelines p WHERE p.id = v_pipeline FOR NO KEY UPDATE;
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

-- ---------------------------------------------------------------------
-- 3. B2: card entrando numa coluna enquanto ela é desativada. Trava a coluna de
--    destino antes de o gatilho "opportunities_stage" (roda depois, pela ordem
--    dos nomes) conferir se ela está ativa. SECURITY DEFINER porque vendedor
--    não tem permissão de travar linhas de coluna; gatilho não é chamado direto.
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.tg_lock_destination_stage()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    PERFORM 1 FROM crm.pipeline_stages s
      WHERE s.company_id = NEW.company_id AND s.id = NEW.stage_id FOR SHARE;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opportunities_lock_stage BEFORE INSERT OR UPDATE OF stage_id ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_lock_destination_stage();

REVOKE ALL ON FUNCTION crm.tg_lock_destination_stage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crm.tg_lock_destination_stage() TO service_role;

-- ---------------------------------------------------------------------
-- 4. B5: o nome da coluna perde os espaços das pontas também na gravação direta,
--    como o nome do funil. O resto do gatilho é igual à migration 019.
-- ---------------------------------------------------------------------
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

-- A API (PostgREST) relê a estrutura sem precisar reiniciar.
NOTIFY pgrst, 'reload schema';
