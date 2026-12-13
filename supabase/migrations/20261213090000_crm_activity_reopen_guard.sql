-- =====================================================================
-- Lion CRM · Migration 014 · Reabrir tarefa concluída (N1 do QA, Fase 06a.1)
-- ---------------------------------------------------------------------
-- Tarefa concluída não muda de responsável quando o negócio passa para outra
-- pessoa. Sem esta regra, o antigo vendedor conseguia reabri-la pela API e
-- deixar uma pendência escondida do novo dono.
--
-- Agora, numa tarefa concluída de um negócio, só quem é o dono atual do
-- negócio (ou supervisor, gerente, administrador) pode:
--   - reabrir (completed_at volta a vazio);
--   - tirar a tarefa do negócio ou levá-la para outro (seria o atalho para
--     reabrir depois).
-- Nenhuma regra anterior é alterada. Somente o schema crm muda.
-- =====================================================================

CREATE FUNCTION crm.tg_guard_activity_reopen()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- can_see_opportunity: dono do negócio, ou supervisor para cima.
  -- Quem não é membro é barrado pelo RLS.
  IF crm.is_company_member(OLD.company_id) AND NOT crm.can_see_opportunity(OLD.opportunity_id) THEN
    RAISE EXCEPTION 'Este negócio passou para outra pessoa: só supervisor, gerente ou administrador podem reabrir a tarefa'
      USING ERRCODE = '42501', HINT = 'reopen_not_allowed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER activities_guard_reopen BEFORE UPDATE OF completed_at, opportunity_id ON crm.activities
  FOR EACH ROW
  WHEN (OLD.completed_at IS NOT NULL AND OLD.opportunity_id IS NOT NULL
        AND (NEW.completed_at IS NULL OR NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id))
  EXECUTE FUNCTION crm.tg_guard_activity_reopen();

REVOKE ALL ON FUNCTION crm.tg_guard_activity_reopen() FROM PUBLIC, anon, authenticated;
