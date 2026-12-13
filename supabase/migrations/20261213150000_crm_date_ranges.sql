-- =====================================================================
-- Lion CRM · Migration 015 · Faixa de datas (A1 do QA, Fase 06d)
-- ---------------------------------------------------------------------
-- O banco aceitava "infinity", anos antes de Cristo e ano 20000. As telas
-- não conseguem formatar essas datas e quebram para todos que enxergam o
-- registro. Regra: de 2000-01-01 até antes de 2101-01-01 (Fortaleza).
-- Colunas vazias continuam permitidas onde já eram.
--
-- Limitadas: as datas que as telas formatam e que a API deixa gravar.
-- won_at, lost_at e last_movement_at ficam de fora: o gatilho de etapa
-- sempre grava o valor dele, ignorando o que vier de fora.
-- Somente o schema crm muda.
-- =====================================================================

-- 1. Corrige o que já estiver fora da faixa (senão a restrição não entra).
--    Data obrigatória vira "agora"; concluída continua concluída.
UPDATE crm.activities
   SET due_at = CASE WHEN due_at >= '2000-01-01 00:00:00-03' AND due_at < '2101-01-01 00:00:00-03'
                     THEN due_at ELSE now() END,
       completed_at = CASE WHEN completed_at IS NULL THEN NULL
                           WHEN completed_at >= '2000-01-01 00:00:00-03' AND completed_at < '2101-01-01 00:00:00-03'
                           THEN completed_at ELSE now() END
 WHERE NOT (due_at >= '2000-01-01 00:00:00-03' AND due_at < '2101-01-01 00:00:00-03')
    OR NOT (completed_at >= '2000-01-01 00:00:00-03' AND completed_at < '2101-01-01 00:00:00-03');

-- A próxima atividade do card volta a ser a menor data em aberto.
UPDATE crm.opportunities o
   SET next_activity_at = (SELECT min(a.due_at) FROM crm.activities a
                            WHERE a.company_id = o.company_id AND a.opportunity_id = o.id AND a.completed_at IS NULL)
 WHERE NOT (o.next_activity_at >= '2000-01-01 00:00:00-03' AND o.next_activity_at < '2101-01-01 00:00:00-03');

UPDATE crm.opportunities SET created_at = now()
 WHERE NOT (created_at >= '2000-01-01 00:00:00-03' AND created_at < '2101-01-01 00:00:00-03');
UPDATE crm.opportunities SET expected_close_date = NULL
 WHERE NOT (expected_close_date >= DATE '2000-01-01' AND expected_close_date < DATE '2101-01-01');
UPDATE crm.notes SET created_at = now()
 WHERE NOT (created_at >= '2000-01-01 00:00:00-03' AND created_at < '2101-01-01 00:00:00-03');
UPDATE crm.clients
   SET created_at = CASE WHEN created_at >= '2000-01-01 00:00:00-03' AND created_at < '2101-01-01 00:00:00-03'
                         THEN created_at ELSE now() END,
       updated_at = now(),
       archived_at = CASE WHEN archived_at IS NULL THEN NULL
                          WHEN archived_at >= '2000-01-01 00:00:00-03' AND archived_at < '2101-01-01 00:00:00-03'
                          THEN archived_at ELSE now() END
 WHERE NOT (created_at >= '2000-01-01 00:00:00-03' AND created_at < '2101-01-01 00:00:00-03')
    OR NOT (updated_at >= '2000-01-01 00:00:00-03' AND updated_at < '2101-01-01 00:00:00-03')
    OR NOT (archived_at >= '2000-01-01 00:00:00-03' AND archived_at < '2101-01-01 00:00:00-03');

-- 2. Restrições. O nome termina em "_date_range": o app usa isso para
--    mostrar a mensagem em português.
ALTER TABLE crm.activities
  ADD CONSTRAINT activities_due_at_date_range
    CHECK (due_at >= '2000-01-01 00:00:00-03' AND due_at < '2101-01-01 00:00:00-03'),
  ADD CONSTRAINT activities_completed_at_date_range
    CHECK (completed_at >= '2000-01-01 00:00:00-03' AND completed_at < '2101-01-01 00:00:00-03');

ALTER TABLE crm.opportunities
  ADD CONSTRAINT opportunities_next_activity_at_date_range
    CHECK (next_activity_at >= '2000-01-01 00:00:00-03' AND next_activity_at < '2101-01-01 00:00:00-03'),
  ADD CONSTRAINT opportunities_created_at_date_range
    CHECK (created_at >= '2000-01-01 00:00:00-03' AND created_at < '2101-01-01 00:00:00-03'),
  ADD CONSTRAINT opportunities_expected_close_date_date_range
    CHECK (expected_close_date >= DATE '2000-01-01' AND expected_close_date < DATE '2101-01-01');

ALTER TABLE crm.notes
  ADD CONSTRAINT notes_created_at_date_range
    CHECK (created_at >= '2000-01-01 00:00:00-03' AND created_at < '2101-01-01 00:00:00-03');

ALTER TABLE crm.clients
  ADD CONSTRAINT clients_created_at_date_range
    CHECK (created_at >= '2000-01-01 00:00:00-03' AND created_at < '2101-01-01 00:00:00-03'),
  ADD CONSTRAINT clients_updated_at_date_range
    CHECK (updated_at >= '2000-01-01 00:00:00-03' AND updated_at < '2101-01-01 00:00:00-03'),
  ADD CONSTRAINT clients_archived_at_date_range
    CHECK (archived_at >= '2000-01-01 00:00:00-03' AND archived_at < '2101-01-01 00:00:00-03');
