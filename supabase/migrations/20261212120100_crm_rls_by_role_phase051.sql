-- =====================================================================
-- Lion CRM · Migration 012 · RLS por cargo nos dados comerciais (Fase 05.1)
-- ---------------------------------------------------------------------
-- Vendedor vê e mexe só no próprio:
--   negócio e tarefa = owner_id dele;
--   cliente = cadastrado por ele (created_by) ou com negócio dele.
-- Supervisor, gerente e administrador veem tudo da empresa e podem passar
-- um negócio para outra pessoa. Excluir continua só para admin.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Perguntas de visibilidade (DEFINER: evitam recursão entre políticas)
-- ---------------------------------------------------------------------
-- Todas respondem apenas sobre o que o próprio usuário logado pode ver.
CREATE FUNCTION crm.sees_all(p_company_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT crm.has_role(p_company_id, ARRAY['admin', 'manager', 'supervisor']) $$;

CREATE FUNCTION crm.owns_client_deal(p_client_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM crm.opportunities o
                  WHERE o.client_id = p_client_id AND o.owner_id = auth.uid())
$$;

CREATE FUNCTION crm.can_see_client(p_client_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.clients c
     WHERE c.id = p_client_id
       AND crm.is_company_member(c.company_id)
       AND (crm.sees_all(c.company_id) OR c.created_by = auth.uid() OR crm.owns_client_deal(c.id))
  )
$$;

CREATE FUNCTION crm.can_see_opportunity(p_opportunity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.opportunities o
     WHERE o.id = p_opportunity_id
       AND crm.is_company_member(o.company_id)
       AND (crm.sees_all(o.company_id) OR o.owner_id = auth.uid())
  )
$$;

CREATE FUNCTION crm.can_see_activity(p_activity_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.activities a
     WHERE a.id = p_activity_id
       AND crm.is_company_member(a.company_id)
       AND (crm.sees_all(a.company_id) OR a.owner_id = auth.uid())
  )
$$;

CREATE FUNCTION crm.can_see_note(p_note_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.notes n
     WHERE n.id = p_note_id
       AND crm.is_company_member(n.company_id)
       AND (crm.sees_all(n.company_id)
            OR ((n.opportunity_id IS NULL OR crm.can_see_opportunity(n.opportunity_id))
                AND (n.client_id IS NULL OR crm.can_see_client(n.client_id))))
  )
$$;

CREATE INDEX IF NOT EXISTS opportunities_client_owner_idx ON crm.opportunities (client_id, owner_id);

-- ---------------------------------------------------------------------
-- 2. Guardas de escrita
-- ---------------------------------------------------------------------
-- Quem cadastrou o cliente não muda (é o que dá a visibilidade ao vendedor).
CREATE FUNCTION crm.tg_keep_client_author()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    NEW.created_by := OLD.created_by;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clients_keep_author BEFORE UPDATE ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.tg_keep_client_author();

-- CPF/CNPJ já usado por um cliente que o vendedor não enxerga: avisa sem
-- mostrar nada do outro cadastro. O nome do gatilho começa com "z" para
-- rodar depois da normalização do documento (clients_validate).
CREATE FUNCTION crm.tg_hidden_duplicate_document()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.document IS NOT NULL AND NEW.archived_at IS NULL
     AND crm.is_company_member(NEW.company_id) AND NOT crm.sees_all(NEW.company_id)
     AND EXISTS (
       SELECT 1 FROM crm.clients c
        WHERE c.company_id = NEW.company_id AND c.document = NEW.document
          AND c.archived_at IS NULL AND c.id <> NEW.id
          AND NOT crm.can_see_client(c.id)
     ) THEN
    RAISE EXCEPTION 'Já existe um cliente com esse documento, fale com seu supervisor'
      USING ERRCODE = '23505', HINT = 'duplicate_document';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clients_z_hidden_duplicate BEFORE INSERT OR UPDATE OF document, archived_at ON crm.clients
  FOR EACH ROW EXECUTE FUNCTION crm.tg_hidden_duplicate_document();

-- Vendedor: o negócio nasce dele, não muda de responsável e só aponta para
-- cliente que ele já enxerga (senão ganharia acesso ao cliente de outro).
CREATE FUNCTION crm.tg_guard_opportunity()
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
     AND NOT crm.can_see_client(NEW.client_id) THEN
    RAISE EXCEPTION 'Cliente não encontrado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER opportunities_guard_role BEFORE INSERT OR UPDATE ON crm.opportunities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_guard_opportunity();

CREATE FUNCTION crm.tg_guard_activity()
RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NOT crm.is_company_member(NEW.company_id) OR crm.sees_all(NEW.company_id) THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND NEW.owner_id IS NULL THEN
    NEW.owner_id := auth.uid();
  END IF;
  IF (TG_OP = 'INSERT' AND NEW.owner_id <> auth.uid())
     OR (TG_OP = 'UPDATE' AND NEW.owner_id IS DISTINCT FROM OLD.owner_id) THEN
    RAISE EXCEPTION 'Só supervisor, gerente ou administrador podem passar uma tarefa para outra pessoa'
      USING ERRCODE = '42501', HINT = 'transfer_not_allowed';
  END IF;
  IF NEW.opportunity_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.opportunity_id IS DISTINCT FROM OLD.opportunity_id)
     AND NOT crm.can_see_opportunity(NEW.opportunity_id) THEN
    RAISE EXCEPTION 'Oportunidade não encontrada' USING ERRCODE = '42501';
  END IF;
  IF NEW.client_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.client_id IS DISTINCT FROM OLD.client_id)
     AND NOT crm.can_see_client(NEW.client_id) THEN
    RAISE EXCEPTION 'Cliente não encontrado' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activities_guard_role BEFORE INSERT OR UPDATE ON crm.activities
  FOR EACH ROW EXECUTE FUNCTION crm.tg_guard_activity();

-- Ao passar o negócio, as tarefas em aberto do responsável anterior vão junto.
CREATE FUNCTION crm.tg_transfer_open_activities()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE crm.activities a
     SET owner_id = NEW.owner_id
   WHERE a.company_id = NEW.company_id
     AND a.opportunity_id = NEW.id
     AND a.completed_at IS NULL
     AND a.owner_id IS NOT DISTINCT FROM OLD.owner_id;
  RETURN NULL;
END;
$$;
CREATE TRIGGER opportunities_transfer_activities AFTER UPDATE OF owner_id ON crm.opportunities
  FOR EACH ROW WHEN (NEW.owner_id IS NOT NULL AND NEW.owner_id IS DISTINCT FROM OLD.owner_id)
  EXECUTE FUNCTION crm.tg_transfer_open_activities();

-- A "próxima atividade" do card considera todas as tarefas, inclusive as que
-- quem está mexendo não enxerga.
ALTER FUNCTION crm.tg_sync_next_activity() SECURITY DEFINER;

-- ---------------------------------------------------------------------
-- 3. Políticas
-- ---------------------------------------------------------------------
DROP POLICY clients_select ON crm.clients;
DROP POLICY clients_update ON crm.clients;
CREATE POLICY clients_select ON crm.clients FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR created_by = auth.uid() OR crm.owns_client_deal(id)));
CREATE POLICY clients_update ON crm.clients FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR created_by = auth.uid() OR crm.owns_client_deal(id)))
  WITH CHECK (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id) OR created_by = auth.uid() OR crm.owns_client_deal(id)));

DROP POLICY opportunities_select ON crm.opportunities;
DROP POLICY opportunities_insert ON crm.opportunities;
DROP POLICY opportunities_update ON crm.opportunities;
CREATE POLICY opportunities_select ON crm.opportunities FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()));
CREATE POLICY opportunities_insert ON crm.opportunities FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()));
CREATE POLICY opportunities_update ON crm.opportunities FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()))
  WITH CHECK (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()));

DROP POLICY activities_select ON crm.activities;
DROP POLICY activities_insert ON crm.activities;
DROP POLICY activities_update ON crm.activities;
CREATE POLICY activities_select ON crm.activities FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()));
CREATE POLICY activities_insert ON crm.activities FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()));
CREATE POLICY activities_update ON crm.activities FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()))
  WITH CHECK (crm.is_company_member(company_id) AND (crm.sees_all(company_id) OR owner_id = auth.uid()));

-- Notas seguem o negócio e o cliente a que pertencem.
DROP POLICY notes_select ON crm.notes;
DROP POLICY notes_insert ON crm.notes;
DROP POLICY notes_update ON crm.notes;
CREATE POLICY notes_select ON crm.notes FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id)
              OR ((opportunity_id IS NULL OR crm.can_see_opportunity(opportunity_id))
                  AND (client_id IS NULL OR crm.can_see_client(client_id)))));
CREATE POLICY notes_insert ON crm.notes FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id)
              OR ((opportunity_id IS NULL OR crm.can_see_opportunity(opportunity_id))
                  AND (client_id IS NULL OR crm.can_see_client(client_id)))));
CREATE POLICY notes_update ON crm.notes FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id) AND created_by = auth.uid()
         AND (crm.sees_all(company_id)
              OR ((opportunity_id IS NULL OR crm.can_see_opportunity(opportunity_id))
                  AND (client_id IS NULL OR crm.can_see_client(client_id)))))
  WITH CHECK (crm.is_company_member(company_id) AND created_by = auth.uid()
         AND (crm.sees_all(company_id)
              OR ((opportunity_id IS NULL OR crm.can_see_opportunity(opportunity_id))
                  AND (client_id IS NULL OR crm.can_see_client(client_id)))));

-- Histórico: vendedor só vê o dos próprios registros.
DROP POLICY audit_log_select ON crm.audit_log;
CREATE POLICY audit_log_select ON crm.audit_log FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id)
         AND (crm.sees_all(company_id)
              OR CASE entity_type
                   WHEN 'client'      THEN crm.can_see_client(entity_id)
                   WHEN 'opportunity' THEN crm.can_see_opportunity(entity_id)
                   WHEN 'activity'    THEN crm.can_see_activity(entity_id)
                   WHEN 'note'        THEN crm.can_see_note(entity_id)
                   ELSE false
                 END));

-- ---------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION
  crm.sees_all(uuid),
  crm.owns_client_deal(uuid),
  crm.can_see_client(uuid),
  crm.can_see_opportunity(uuid),
  crm.can_see_activity(uuid),
  crm.can_see_note(uuid),
  crm.tg_keep_client_author(),
  crm.tg_hidden_duplicate_document(),
  crm.tg_guard_opportunity(),
  crm.tg_guard_activity(),
  crm.tg_transfer_open_activities()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  crm.sees_all(uuid),
  crm.owns_client_deal(uuid),
  crm.can_see_client(uuid),
  crm.can_see_opportunity(uuid),
  crm.can_see_activity(uuid),
  crm.can_see_note(uuid)
TO authenticated, service_role;
