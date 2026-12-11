-- =====================================================================
-- Lion CRM · Migration 007 · Endurecimento das regras do funil (Fase 03)
-- ---------------------------------------------------------------------
-- Achados da revisão independente da Fase 03:
--   * Um UPDATE direto (sem trocar de etapa) conseguia apagar motivo/data
--     de uma venda perdida ou gravar won_at/lost_at numa oportunidade aberta.
--   * Ao trocar de etapa, won_at/lost_at aceitavam valor retroativo do cliente.
--   * Oportunidade arquivada podia mudar de etapa por UPDATE direto.
-- Regra agora: datas de movimento/ganho/perda são do sistema (o valor enviado
-- é ignorado); motivo só existe (e é obrigatório) em etapa de perda.
-- =====================================================================

CREATE OR REPLACE FUNCTION crm.tg_opportunity_stage()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_type   text;
  v_active boolean;
  v_moved  boolean := TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id;
BEGIN
  IF TG_OP = 'UPDATE' AND v_moved AND OLD.archived_at IS NOT NULL THEN
    RAISE EXCEPTION 'Oportunidade arquivada não pode ser movida' USING ERRCODE = '23514';
  END IF;

  SELECT s.stage_type, s.is_active INTO v_type, v_active FROM crm.pipeline_stages s
   WHERE s.company_id = NEW.company_id AND s.id = NEW.stage_id;

  IF v_moved THEN
    IF v_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'A etapa de destino está inativa' USING ERRCODE = '23514';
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
      RAISE EXCEPTION 'Informe o motivo da perda para mover para "Venda perdida"' USING ERRCODE = '23514';
    END IF;
    NEW.lost_reason := btrim(NEW.lost_reason);
  ELSE
    NEW.lost_reason := NULL;  -- motivo anterior continua no histórico (audit_log)
  END IF;

  RETURN NEW;
END;
$$;
