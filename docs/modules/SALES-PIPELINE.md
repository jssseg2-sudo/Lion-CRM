# Funil de vendas

| | |
|---|---|
| Módulo | `sales-pipeline` |
| Entrega | Fase 03 |
| Rota | `/funil` |
| Status | Planejado. Banco pronto (`crm.opportunities`, `crm.pipeline_stages`, `crm.lead_sources`, `crm.audit_log`). Tela com aviso de fase. |

## Objetivo

Tela principal do Lion CRM: Kanban das oportunidades comerciais, do lead recebido à venda ganha ou perdida.

## Funcionalidades

- Kanban com colunas por etapa (9 etapas iniciais, configuráveis depois)
- Arrastar e soltar oportunidades entre etapas
- Card: cliente, telefone, cidade, tipo de projeto, valor estimado, responsável, data de entrada, última movimentação, próxima atividade, indicador de atraso, origem
- Abrir o card com todos os detalhes e o histórico
- Alterar responsável, editar dados, criar observações, registrar contato, criar próxima atividade
- Filtros rápidos (vendedor, etapa, origem, período) e busca por cliente
- Identificar oportunidades paradas, propostas pendentes e vendas perdidas
- Indicadores do funil com dados reais

## Regras de negócio

- Toda movimentação registra data/hora, usuário, etapa anterior e nova (gatilho `crm.tg_audit`, ação `stage_changed`)
- Mover para etapa `won` preenche `won_at`; para `lost`, `lost_at` (gatilho `crm.tg_opportunity_stage`)
- Motivo de perda obrigatório ao mover para "Venda perdida" (a implementar na Fase 03, no banco)
- Responsável deve ser membro comercial ativo da empresa
- "Parada" = sem movimentação há N dias (N a definir com o responsável; sugestão 7)
- Exclusão física só por admin; preferir arquivar (`archived_at`)

## Estrutura de dados

`crm.opportunities` (cliente, etapa, responsável, título, tipo de projeto, valor, origem, previsão de fechamento, próxima atividade, última movimentação, ganho/perda, motivo de perda, arquivamento) · `crm.pipeline_stages` · `crm.lead_sources` · `crm.audit_log`. Detalhes em [DATABASE.md](../DATABASE.md).

## Componentes

A criar: `KanbanBoard`, `KanbanColumn`, `OpportunityCard`, `OpportunityDrawer`, `PipelineFilters`, `PipelineStats`. Usa o design system existente.

## Rotas

`/funil`

## Integrações

Recebe cards de `crm.intake_lead` (futuro: WhatsApp, formulários, importação). Ganho poderá gerar OS no Lion Systems (futuro).

## Dependências

Clientes (cliente obrigatório na oportunidade), Membros (responsável), Calendário (próxima atividade).

## Funcionalidades futuras

- Etapas configuráveis pela interface
- Automação de distribuição de leads
- Previsão de vendas (forecast) (registradas no [FUTURE.md](../../FUTURE.md))

## Pendências

- Escolher biblioteca de arrastar e soltar (avaliar dnd-kit: acessível e com suporte a toque)
- Definir N dias para oportunidade parada
- Validar schema em ambiente Supabase de desenvolvimento

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
