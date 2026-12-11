-- =====================================================================
-- Lion CRM · Migration 005 · RLS e privilégios mínimos
-- ---------------------------------------------------------------------
--   * anon: nenhum acesso ao schema crm.
--   * authenticated: acesso só às linhas das empresas em que é membro
--     comercial ativo (crm.active_company_ids()).
--   * Exclusão física e catálogos/membros: só admin comercial.
--   * audit_log: somente leitura.
--   * Nenhuma política com USING (true).
-- =====================================================================

ALTER TABLE crm.members          ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.pipeline_stages  ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.lead_sources     ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.clients          ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.opportunities    ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.activities       ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.notes            ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.audit_log        ENABLE ROW LEVEL SECURITY;

-- Membros ----------------------------------------------------------------
CREATE POLICY members_select ON crm.members FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY members_insert ON crm.members FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_admin(company_id));
CREATE POLICY members_update ON crm.members FOR UPDATE TO authenticated
  USING (crm.is_company_admin(company_id)) WITH CHECK (crm.is_company_admin(company_id));
CREATE POLICY members_delete ON crm.members FOR DELETE TO authenticated
  USING (crm.is_company_admin(company_id));

-- Catálogos (etapas e origens) ---------------------------------------------
CREATE POLICY pipeline_stages_select ON crm.pipeline_stages FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY pipeline_stages_write ON crm.pipeline_stages FOR ALL TO authenticated
  USING (crm.is_company_admin(company_id)) WITH CHECK (crm.is_company_admin(company_id));

CREATE POLICY lead_sources_select ON crm.lead_sources FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY lead_sources_write ON crm.lead_sources FOR ALL TO authenticated
  USING (crm.is_company_admin(company_id)) WITH CHECK (crm.is_company_admin(company_id));

-- Dados comerciais -----------------------------------------------------------
CREATE POLICY clients_select ON crm.clients FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY clients_insert ON crm.clients FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_member(company_id));
CREATE POLICY clients_update ON crm.clients FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id)) WITH CHECK (crm.is_company_member(company_id));
CREATE POLICY clients_delete ON crm.clients FOR DELETE TO authenticated
  USING (crm.is_company_admin(company_id));

CREATE POLICY opportunities_select ON crm.opportunities FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY opportunities_insert ON crm.opportunities FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_member(company_id));
CREATE POLICY opportunities_update ON crm.opportunities FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id)) WITH CHECK (crm.is_company_member(company_id));
CREATE POLICY opportunities_delete ON crm.opportunities FOR DELETE TO authenticated
  USING (crm.is_company_admin(company_id));

CREATE POLICY activities_select ON crm.activities FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY activities_insert ON crm.activities FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_member(company_id));
CREATE POLICY activities_update ON crm.activities FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id)) WITH CHECK (crm.is_company_member(company_id));
CREATE POLICY activities_delete ON crm.activities FOR DELETE TO authenticated
  USING (crm.is_company_admin(company_id));

CREATE POLICY notes_select ON crm.notes FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));
CREATE POLICY notes_insert ON crm.notes FOR INSERT TO authenticated
  WITH CHECK (crm.is_company_member(company_id));
CREATE POLICY notes_update ON crm.notes FOR UPDATE TO authenticated
  USING (crm.is_company_member(company_id) AND created_by = auth.uid())
  WITH CHECK (crm.is_company_member(company_id) AND created_by = auth.uid());
CREATE POLICY notes_delete ON crm.notes FOR DELETE TO authenticated
  USING (crm.is_company_admin(company_id));

-- Histórico ------------------------------------------------------------------
CREATE POLICY audit_log_select ON crm.audit_log FOR SELECT TO authenticated
  USING (crm.is_company_member(company_id));

-- ---------------------------------------------------------------------
-- Privilégios
-- ---------------------------------------------------------------------
REVOKE ALL ON ALL TABLES    IN SCHEMA crm FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA crm FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA crm FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  crm.members, crm.pipeline_stages, crm.lead_sources,
  crm.clients, crm.opportunities, crm.activities, crm.notes
TO authenticated;
GRANT SELECT ON crm.audit_log TO authenticated;

GRANT EXECUTE ON FUNCTION
  crm.active_company_ids(),
  crm.is_company_member(uuid),
  crm.is_company_admin(uuid),
  crm.is_active_member(uuid, uuid),
  crm.setup_company_defaults(uuid)
TO authenticated;

GRANT ALL ON ALL TABLES    IN SCHEMA crm TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA crm TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA crm TO service_role;

-- Objetos criados no futuro também nascem fechados.
ALTER DEFAULT PRIVILEGES IN SCHEMA crm REVOKE ALL ON TABLES    FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA crm REVOKE ALL ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA crm REVOKE ALL ON SEQUENCES FROM PUBLIC;
