-- =====================================================================
-- Lion CRM · Migration 016 · Tarefa concluída de negócio que passou (D38)
-- ---------------------------------------------------------------------
-- A migration 014 já impedia o antigo vendedor de reabrir ou tirar do
-- negócio. Agora ele não altera mais nada nela (título, descrição, data...).
-- Dono atual do negócio, supervisor, gerente e administrador seguem iguais.
-- Só amplia o gatilho da 014. Somente o schema crm muda.
-- =====================================================================

CREATE OR REPLACE FUNCTION crm.tg_guard_activity_reopen()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- can_see_opportunity: dono do negócio, ou supervisor para cima.
  -- Quem não é membro é barrado pelo RLS.
  IF crm.is_company_member(OLD.company_id) AND NOT crm.can_see_opportunity(OLD.opportunity_id) THEN
    IF NEW.completed_at IS NULL OR NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id THEN
      RAISE EXCEPTION 'Este negócio passou para outra pessoa: só supervisor, gerente ou administrador podem reabrir a tarefa'
        USING ERRCODE = '42501', HINT = 'reopen_not_allowed';
    END IF;
    RAISE EXCEPTION 'Este negócio passou para outra pessoa: só supervisor, gerente ou administrador podem alterar a tarefa concluída'
      USING ERRCODE = '42501', HINT = 'done_task_locked';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER activities_guard_reopen ON crm.activities;
CREATE TRIGGER activities_guard_reopen BEFORE UPDATE ON crm.activities
  FOR EACH ROW
  WHEN (OLD.completed_at IS NOT NULL AND OLD.opportunity_id IS NOT NULL)
  EXECUTE FUNCTION crm.tg_guard_activity_reopen();
