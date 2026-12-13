-- =====================================================================
-- Lion CRM · Migration 017 · Relatórios (Fase 07a, decisões D39 e D42)
-- ---------------------------------------------------------------------
-- Os números são somados no banco. Todas as funções são SECURITY INVOKER:
-- rodam com o RLS de quem chama, então o vendedor só soma o que é dele e
-- supervisor para cima soma a empresa toda. Nada aqui altera dados.
--
-- Regras (as mesmas das telas, para os números baterem):
--   * negócio arquivado fica de fora, como no Funil;
--   * atividade de negócio ou cliente arquivado fica de fora, como no Calendário;
--   * parado = aberto sem trocar de etapa há stalled_days dias ou mais;
--   * atrasada = não concluída com data antes de agora;
--   * conversão = ganhos ÷ (ganhos + perdidos) no período; nula sem nenhum;
--   * período em dias de Fortaleza (início e fim inclusive);
--   * filtros de vendedor, origem e etapa (a etapa é a etapa ATUAL do negócio).
-- =====================================================================

-- Confere o acesso e o período e devolve o intervalo em UTC: [starts_at, ends_at).
CREATE FUNCTION crm.report_bounds(p_company_id uuid, p_from date, p_to date)
RETURNS TABLE (starts_at timestamptz, ends_at timestamptz)
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
BEGIN
  IF p_company_id IS NULL OR NOT crm.is_company_member(p_company_id) THEN
    RAISE EXCEPTION 'Você não tem acesso a esta empresa.' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL
     OR p_from < DATE '2000-01-01' OR p_from > DATE '2100-12-31'
     OR p_to   < DATE '2000-01-01' OR p_to   > DATE '2100-12-31' THEN
    RAISE EXCEPTION 'Informe o período com datas entre 2000 e 2100.'
      USING ERRCODE = '22023', HINT = 'report_input';
  END IF;
  IF p_from > p_to THEN
    RAISE EXCEPTION 'O fim do período é anterior ao início.'
      USING ERRCODE = '22023', HINT = 'report_input';
  END IF;
  RETURN QUERY SELECT p_from::timestamp AT TIME ZONE 'America/Fortaleza',
                      (p_to + 1)::timestamp AT TIME ZONE 'America/Fortaleza';
END;
$$;

-- Negócios que entram nos números, já com os filtros. Filtro nulo = todos.
CREATE FUNCTION crm.report_deals(p_company_id uuid, p_owner_id uuid, p_source_id uuid, p_stage_id uuid)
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
     AND o.archived_at IS NULL
     AND (p_owner_id IS NULL OR o.owner_id = p_owner_id)
     AND (p_source_id IS NULL OR o.lead_source_id = p_source_id)
     AND (p_stage_id IS NULL OR o.stage_id = p_stage_id)
$$;

-- Atividades que entram nos números. Origem e etapa vêm do negócio da
-- atividade: com um desses filtros, atividade sem negócio fica de fora.
CREATE FUNCTION crm.report_tasks(p_company_id uuid, p_owner_id uuid, p_source_id uuid, p_stage_id uuid)
RETURNS TABLE (owner_id uuid, due_at timestamptz, completed_at timestamptz)
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  -- Parte só dos arquivados (poucos): assim o RLS não é conferido três vezes
  -- por atividade só para descobrir o que esconder.
  WITH gone_clients AS (
    SELECT c.id FROM crm.clients c WHERE c.company_id = p_company_id AND c.archived_at IS NOT NULL
  ),
  gone_deals AS (
    SELECT o.id FROM crm.opportunities o WHERE o.company_id = p_company_id AND o.archived_at IS NOT NULL
    UNION
    SELECT o.id FROM gone_clients g JOIN crm.opportunities o ON o.client_id = g.id
  )
  SELECT a.owner_id, a.due_at, a.completed_at
    FROM crm.activities a
   WHERE a.company_id = p_company_id
     AND (a.opportunity_id IS NULL OR a.opportunity_id NOT IN (SELECT g.id FROM gone_deals g))
     AND (a.client_id IS NULL OR a.client_id NOT IN (SELECT g.id FROM gone_clients g))
     AND (p_owner_id IS NULL OR a.owner_id = p_owner_id)
     AND ((p_source_id IS NULL AND p_stage_id IS NULL) OR a.opportunity_id IN (
           SELECT o.id FROM crm.opportunities o
            WHERE o.company_id = p_company_id
              AND (p_source_id IS NULL OR o.lead_source_id = p_source_id)
              AND (p_stage_id IS NULL OR o.stage_id = p_stage_id)))
$$;

-- ---------------------------------------------------------------------
-- 1. Resumo: números de agora e números do período.
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.report_summary(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
DECLARE
  v_start timestamptz;
  v_end   timestamptz;
  v_days  int := 7;
  v_keys  text[] := ARRAY['proposal_drafting', 'proposal_sent'];
  v_now   jsonb;
  v_in    jsonb;
BEGIN
  SELECT b.starts_at, b.ends_at INTO v_start, v_end FROM crm.report_bounds(p_company_id, p_from, p_to) b;

  -- Sem linha em company_settings valem os padrões acima (decisão D16).
  SELECT cs.stalled_days, cs.proposal_stage_keys INTO v_days, v_keys
    FROM crm.company_settings cs WHERE cs.company_id = p_company_id;
  v_days := COALESCE(v_days, 7);
  v_keys := COALESCE(v_keys, ARRAY['proposal_drafting', 'proposal_sent']);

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
    FROM crm.report_deals(p_company_id, p_owner_id, p_source_id, p_stage_id) d;

  SELECT v_now || jsonb_build_object('overdue_count',
           count(*) FILTER (WHERE t.completed_at IS NULL AND t.due_at < now())),
         v_in || jsonb_build_object('done_count',
           count(*) FILTER (WHERE t.completed_at >= v_start AND t.completed_at < v_end))
    INTO v_now, v_in
    FROM crm.report_tasks(p_company_id, p_owner_id, p_source_id, p_stage_id) t;

  v_in := v_in || jsonb_build_object('conversion_rate',
    round((v_in ->> 'won_count')::numeric
          / NULLIF((v_in ->> 'won_count')::int + (v_in ->> 'lost_count')::int, 0), 4));

  RETURN jsonb_build_object('period', jsonb_build_object('from', p_from, 'to', p_to),
                            'now', v_now, 'in_period', v_in);
END;
$$;

-- ---------------------------------------------------------------------
-- 2. Por vendedor: uma linha por pessoa. Vendedor só recebe a própria.
--    user_id nulo = negócios e atividades sem responsável.
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.report_sellers(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL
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
      FROM crm.report_deals(p_company_id, p_owner_id, p_source_id, p_stage_id) d
     GROUP BY d.owner_id
  ),
  late AS (
    SELECT t.owner_id, count(*) AS overdue_count
      FROM crm.report_tasks(p_company_id, p_owner_id, p_source_id, p_stage_id) t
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

-- ---------------------------------------------------------------------
-- 3. Principais motivos de perda no período. Maiúsculas e espaços a mais
--    não separam motivos; o texto mostrado é o da perda mais recente.
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.report_loss_reasons(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL,
  p_limit int DEFAULT 5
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
        FROM crm.report_deals(p_company_id, p_owner_id, p_source_id, p_stage_id) d
       WHERE d.stage_type = 'lost' AND d.lost_at >= v_start AND d.lost_at < v_end
    ) x
   GROUP BY lower(x.clean)
   ORDER BY 2 DESC, 3 DESC, 1
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 5), 1), 50);
END;
$$;

-- ---------------------------------------------------------------------
-- 4. Tela inteira numa chamada só (D39).
-- ---------------------------------------------------------------------
CREATE FUNCTION crm.report_overview(
  p_company_id uuid, p_from date, p_to date,
  p_owner_id uuid DEFAULT NULL, p_source_id uuid DEFAULT NULL, p_stage_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT crm.report_summary(p_company_id, p_from, p_to, p_owner_id, p_source_id, p_stage_id)
    || jsonb_build_object(
         'sellers', COALESCE((SELECT jsonb_agg(to_jsonb(s))
            FROM crm.report_sellers(p_company_id, p_from, p_to, p_owner_id, p_source_id, p_stage_id) s), '[]'::jsonb),
         'loss_reasons', COALESCE((SELECT jsonb_agg(to_jsonb(r))
            FROM crm.report_loss_reasons(p_company_id, p_from, p_to, p_owner_id, p_source_id, p_stage_id) r), '[]'::jsonb))
$$;

-- ---------------------------------------------------------------------
-- Privilégios: só usuário logado (e o serviço). Visitante não chama.
-- ---------------------------------------------------------------------
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
     WHERE p.pronamespace = 'crm'::regnamespace AND p.proname LIKE 'report\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END $$;
