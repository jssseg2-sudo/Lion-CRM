# Relatórios

| | |
|---|---|
| Módulo | `reports` |
| Entrega | Fase 07 |
| Rota | `/relatorios` |
| Status | Planejado. |

## Objetivo

Indicadores e exportações com dados reais do banco para controle semanal e mensal.

## Funcionalidades

- Dashboard: total de oportunidades, leads, em negociação, propostas enviadas, ganhas, perdidas, valor em negociação, valor vendido, conversão, sem movimentação, atividades atrasadas
- Filtros por período, vendedor, etapa e origem
- Exportação CSV: clientes, leads, negociação, propostas enviadas, ganhas, perdidas, por vendedor, histórico, atividades realizadas e pendentes
- Relatórios semanais e mensais com desempenho por vendedor

## Regras de negócio

- Nunca usar números fictícios
- Conversão = ganhas / (ganhas + perdidas) no período (confirmar fórmula com o responsável)
- CSV com `;` e UTF-8 com BOM

## Estrutura de dados

Views/RPCs agregadas no schema `crm` (a criar), sobre opportunities, activities e audit_log. Detalhes em [DATABASE.md](../DATABASE.md).

## Componentes

A criar: `StatCard`, `ReportFilters`, `ExportButton`.

## Rotas

`/relatorios`

## Integrações

Futuro: incluir propostas, contratos e WhatsApp.

## Dependências

Funil, Clientes, Calendário.

## Funcionalidades futuras

- Relatórios avançados cruzando WhatsApp, propostas e contratos
- Envio automático por e-mail (registradas no [FUTURE.md](../../FUTURE.md))

## Pendências

- Confirmar fórmulas dos indicadores

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
