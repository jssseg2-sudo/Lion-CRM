-- =====================================================================
-- Lion CRM · Migration 022 · Excluir membro de vez (pedido do José, 14/12)
-- ---------------------------------------------------------------------
-- Substitui a regra "excluir = desativar": o administrador exclui o membro,
-- o que estava com ele passa para outro membro ativo, o histórico continua
-- no card com o autor "Membro excluído" e o login criado pelo CRM é apagado.
--   * Nada de apagar registros do negócio. Os autores guardam só o id; a
--     tabela crm.deleted_members diz que aquele id era um membro.
--   * Junto: home_pipeline e card_is_in só respondem para quem vê o card
--     (achado baixo do QA na 08.1a).
-- Muda o schema crm. Em auth.users só apaga o login criado pelo CRM.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Quem foi excluído (sem nome nem e-mail: excluir apaga o dado pessoal)
-- ---------------------------------------------------------------------
CREATE TABLE crm.deleted_members (
  company_id      uuid NOT NULL,
  user_id         uuid NOT NULL,
  commercial_role text NOT NULL,
  deleted_at      timestamptz NOT NULL DEFAULT now(),
  deleted_by      uuid,
  transferred_to  uuid,
  PRIMARY KEY (company_id, user_id)
);
COMMENT ON TABLE crm.deleted_members IS
  'Membros excluídos: só o id, para o histórico mostrar "Membro excluído". Acesso apenas por funções.';
ALTER TABLE crm.deleted_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON crm.deleted_members FROM PUBLIC, anon, authenticated;
GRANT ALL ON crm.deleted_members TO service_role;

-- Apagar direto na tabela pularia a transferência: agora só por crm.delete_member.
DROP POLICY members_delete ON crm.members;
REVOKE DELETE ON crm.members FROM authenticated;

-- ---------------------------------------------------------------------
-- 2. Troca de dono durante a exclusão não mexe nas tarefas de terceiros
-- ---------------------------------------------------------------------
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
     AND NOT crm.user_in_card(NEW.id, a.owner_id)
     -- Excluindo um membro, só as tarefas dele mudam de mão.
     AND COALESCE(current_setting('crm.removing_member', true), '') IN ('', a.owner_id::text);
  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------
-- 3. Excluir membro
-- ---------------------------------------------------------------------
-- Erros (hint): member_not_found, admin_only, self_delete, invalid_receiver,
-- last_admin (gatilho members_protect_last_admin).
-- Devolve o que foi transferido e se o login foi apagado ("deleted"/"kept").
CREATE FUNCTION crm.delete_member(p_member_id uuid, p_transfer_to_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_company    uuid;
  v_member     crm.members;
  v_user       uuid;
  v_deals      integer;
  v_passages   integer;
  v_roles      integer;
  v_activities integer;
  v_login      text := 'kept';
BEGIN
  SELECT company_id INTO v_company FROM crm.members WHERE id = p_member_id;
  IF v_company IS NULL OR NOT crm.is_company_member(v_company) THEN
    RAISE EXCEPTION 'Membro não encontrado' USING ERRCODE = 'P0002', HINT = 'member_not_found';
  END IF;
  -- Mesma trava da proteção do último admin: duas exclusões não se cruzam.
  PERFORM pg_advisory_xact_lock(hashtextextended('crm.admins:' || v_company::text, 0));
  IF NOT crm.has_role(v_company, ARRAY['admin']) THEN
    RAISE EXCEPTION 'Só o administrador pode excluir membros' USING ERRCODE = '42501', HINT = 'admin_only';
  END IF;
  SELECT * INTO v_member FROM crm.members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membro não encontrado' USING ERRCODE = 'P0002', HINT = 'member_not_found';
  END IF;
  v_user := v_member.user_id;
  IF v_user = auth.uid() THEN
    RAISE EXCEPTION 'Você não pode excluir a si mesmo' USING ERRCODE = 'PT409', HINT = 'self_delete';
  END IF;
  PERFORM 1 FROM crm.members m
    WHERE m.company_id = v_company AND m.user_id = p_transfer_to_user_id AND m.user_id <> v_user
      AND m.is_active AND NOT crm.account_is_blocked(m.user_id)
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Escolha um membro ativo da empresa para receber o que era desta pessoa'
      USING ERRCODE = 'PT409', HINT = 'invalid_receiver';
  END IF;

  -- Atividades ainda não concluídas (as concluídas ficam como histórico).
  UPDATE crm.activities SET owner_id = p_transfer_to_user_id
   WHERE company_id = v_company AND owner_id = v_user AND completed_at IS NULL;
  GET DIAGNOSTICS v_activities = ROW_COUNT;

  SELECT count(*) INTO v_passages FROM crm.card_passages
   WHERE company_id = v_company AND responsible_id = v_user AND removed_at IS NULL;

  PERFORM set_config('crm.removing_member', v_user::text, true);
  UPDATE crm.opportunities SET owner_id = p_transfer_to_user_id
   WHERE company_id = v_company AND owner_id = v_user;
  GET DIAGNOSTICS v_deals = ROW_COUNT;
  PERFORM set_config('crm.removing_member', '', true);

  -- O que o gatilho do card não levou (passagens de cards de outra pessoa).
  UPDATE crm.card_passages SET responsible_id = p_transfer_to_user_id
   WHERE company_id = v_company AND responsible_id = v_user AND removed_at IS NULL;

  WITH moved AS (
    UPDATE crm.card_roles SET user_id = p_transfer_to_user_id, assigned_by = auth.uid(), assigned_at = now()
     WHERE company_id = v_company AND user_id = v_user
    RETURNING opportunity_id, role_id
  )
  INSERT INTO crm.audit_log (company_id, entity_type, entity_id, action, description, changes, actor_id)
  SELECT v_company, 'opportunity', m.opportunity_id, 'role_changed', format('Papel "%s" alterado', t.name),
         jsonb_build_object('role_id', m.role_id,
                            'user_id', jsonb_build_object('old', v_user, 'new', p_transfer_to_user_id)),
         auth.uid()
    FROM moved m JOIN crm.card_role_types t ON t.company_id = v_company AND t.id = m.role_id;
  GET DIAGNOSTICS v_roles = ROW_COUNT;

  INSERT INTO crm.deleted_members (company_id, user_id, commercial_role, deleted_by, transferred_to)
  VALUES (v_company, v_user, v_member.commercial_role, auth.uid(), p_transfer_to_user_id)
  ON CONFLICT (company_id, user_id) DO UPDATE
     SET commercial_role = excluded.commercial_role, deleted_at = now(),
         deleted_by = excluded.deleted_by, transferred_to = excluded.transferred_to;
  DELETE FROM crm.members WHERE id = v_member.id;

  -- Login: só o criado pelo CRM e que não é usado em mais nenhum lugar.
  IF EXISTS (SELECT 1 FROM crm.member_accounts a WHERE a.user_id = v_user)
     AND NOT EXISTS (SELECT 1 FROM crm.members m WHERE m.user_id = v_user)
     AND NOT EXISTS (SELECT 1 FROM public.user_companies uc WHERE uc.user_id = v_user)
     AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_user AND p.is_super_admin) THEN
    BEGIN
      DELETE FROM auth.users WHERE id = v_user;
      DELETE FROM crm.member_accounts WHERE user_id = v_user;
      v_login := 'deleted';
    EXCEPTION WHEN foreign_key_violation THEN
      v_login := 'kept';  -- algum registro do Lion Systems aponta para a conta
    END;
  END IF;

  RETURN jsonb_build_object('deals', v_deals, 'passages', v_passages, 'card_roles', v_roles,
                            'activities', v_activities, 'login', v_login);
END;
$$;

-- ---------------------------------------------------------------------
-- 4. Reabrir tarefa concluída por um excluído: passa a ter responsável
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.tg_reassign_deleted_owner()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM crm.deleted_members d WHERE d.company_id = NEW.company_id AND d.user_id = NEW.owner_id)
     AND NOT EXISTS (SELECT 1 FROM crm.members m WHERE m.company_id = NEW.company_id AND m.user_id = NEW.owner_id) THEN
    NEW.owner_id := COALESCE(
      (SELECT o.owner_id FROM crm.opportunities o
         JOIN crm.members m ON m.company_id = o.company_id AND m.user_id = o.owner_id AND m.is_active
        WHERE o.id = NEW.opportunity_id),
      auth.uid());
  END IF;
  RETURN NEW;
END;
$$;
-- O nome em ordem alfabética roda depois das travas de cargo e antes de validate_owner.
CREATE TRIGGER activities_reassign_deleted BEFORE UPDATE OF completed_at ON crm.activities
  FOR EACH ROW WHEN (OLD.completed_at IS NOT NULL AND NEW.completed_at IS NULL)
  EXECUTE FUNCTION crm.tg_reassign_deleted_owner();

-- ---------------------------------------------------------------------
-- 5. Nomes da equipe: inclui os excluídos como "Membro excluído"
-- ---------------------------------------------------------------------
DROP FUNCTION crm.company_directory(uuid);
CREATE FUNCTION crm.company_directory(p_company_id uuid)
RETURNS TABLE (
  user_id         uuid,
  full_name       text,
  email           text,
  avatar_url      text,
  commercial_role text,
  job_title       text,
  is_active       boolean,
  is_deleted      boolean   -- excluído: serve só para mostrar o nome no histórico
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT t.*
    FROM (
      SELECT m.user_id,
             m.full_name,
             CASE WHEN crm.is_company_admin(p_company_id) THEN u.email::text END AS email,
             p.avatar_url,
             m.commercial_role,
             m.job_title,
             m.is_active AND NOT crm.account_is_blocked(m.user_id) AS is_active,
             false AS is_deleted
        FROM crm.members m
        LEFT JOIN public.profiles p ON p.id = m.user_id
        LEFT JOIN auth.users u ON u.id = m.user_id
       WHERE m.company_id = p_company_id
      UNION ALL
      SELECT d.user_id, 'Membro excluído', NULL, NULL, d.commercial_role, NULL, false, true
        FROM crm.deleted_members d
       WHERE d.company_id = p_company_id
         AND NOT EXISTS (SELECT 1 FROM crm.members m WHERE m.company_id = d.company_id AND m.user_id = d.user_id)
    ) t
   WHERE crm.is_company_member(p_company_id)
   ORDER BY t.is_deleted, lower(t.full_name), t.user_id
$$;

-- ---------------------------------------------------------------------
-- 6. Relatórios: atividades concluídas por excluídos continuam contando
-- ---------------------------------------------------------------------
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
    UNION
    -- Membro excluído: o que ele concluiu continua contando (o negócio já é de outra pessoa).
    SELECT d.user_id FROM crm.deleted_members d WHERE d.company_id = p_company_id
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

-- ---------------------------------------------------------------------
-- 7. Funil do card: só responde para quem enxerga o card
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION crm.home_pipeline(p_opportunity_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT o.pipeline_id FROM crm.opportunities o
   WHERE o.id = p_opportunity_id AND (auth.uid() IS NULL OR crm.can_see_opportunity(o.id))
$$;
CREATE OR REPLACE FUNCTION crm.card_is_in(p_opportunity_id uuid, p_pipeline_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.card_passages t
                  WHERE t.opportunity_id = p_opportunity_id AND t.pipeline_id = p_pipeline_id
                    AND t.removed_at IS NULL AND (auth.uid() IS NULL OR crm.can_see_opportunity(t.opportunity_id)))
$$;

-- ---------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  crm.delete_member(uuid, uuid),
  crm.tg_reassign_deleted_owner(),
  crm.company_directory(uuid)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  crm.delete_member(uuid, uuid),
  crm.company_directory(uuid)
TO authenticated, service_role;
