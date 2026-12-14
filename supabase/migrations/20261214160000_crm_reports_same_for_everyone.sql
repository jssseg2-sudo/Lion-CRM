-- =====================================================================
-- Lion CRM · Migration 018 · Relatórios: o mesmo número para todos (D42)
-- ---------------------------------------------------------------------
-- Problema (R1 do QA da 07c): o vendedor não enxerga o negócio do colega,
-- então, rodando com o RLS dele, o banco não sabia que o negócio de uma
-- atividade dele estava arquivado. A atividade contava para ele e não para
-- o supervisor. O filtro de origem e de etapa tinha o mesmo desvio.
--
-- Regra: se uma atividade entra nos números depende do negócio e do cliente
-- REAIS, não do que quem consulta consegue ver.
--   * negócio arquivado, cliente arquivado ou negócio de cliente arquivado:
--     a atividade não conta para ninguém (atrasadas e concluídas);
--   * filtro de origem e etapa: vale o negócio real da atividade.
--
-- Só a pergunta "quais atividades contam" passa a ignorar o RLS. Ela devolve
-- apenas ids de atividades que quem chama já pode ver (a mesma condição da
-- política activities_select), e crm.report_tasks continua lendo as
-- atividades com o RLS de quem chama.
-- =====================================================================

CREATE FUNCTION crm.countable_activity_ids(p_company_id uuid, p_source_id uuid, p_stage_id uuid)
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
  )
  SELECT a.id
    FROM crm.activities a
   WHERE a.company_id = p_company_id
     -- Quem pode ver o quê. Os (SELECT ...) fazem a conferência uma vez só.
     AND (SELECT crm.is_company_member(p_company_id))
     AND ((SELECT crm.sees_all(p_company_id)) OR a.owner_id = (SELECT auth.uid()))
     AND (a.opportunity_id IS NULL OR a.opportunity_id NOT IN (SELECT g.id FROM gone_deals g))
     AND (a.client_id IS NULL OR a.client_id NOT IN (SELECT g.id FROM gone_clients g))
     AND ((p_source_id IS NULL AND p_stage_id IS NULL) OR a.opportunity_id IN (
           SELECT o.id FROM crm.opportunities o
            WHERE o.company_id = p_company_id
              AND (p_source_id IS NULL OR o.lead_source_id = p_source_id)
              AND (p_stage_id IS NULL OR o.stage_id = p_stage_id)))
$$;

REVOKE ALL ON FUNCTION crm.countable_activity_ids(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crm.countable_activity_ids(uuid, uuid, uuid) TO authenticated, service_role;

-- Mesma assinatura de antes: os privilégios da função continuam os mesmos.
CREATE OR REPLACE FUNCTION crm.report_tasks(p_company_id uuid, p_owner_id uuid, p_source_id uuid, p_stage_id uuid)
RETURNS TABLE (owner_id uuid, due_at timestamptz, completed_at timestamptz)
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT a.owner_id, a.due_at, a.completed_at
    FROM crm.activities a
   WHERE a.company_id = p_company_id
     AND (p_owner_id IS NULL OR a.owner_id = p_owner_id)
     AND a.id IN (SELECT crm.countable_activity_ids(p_company_id, p_source_id, p_stage_id))
$$;
