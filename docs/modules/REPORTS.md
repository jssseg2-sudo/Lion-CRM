# Relatórios

| | |
|---|---|
| Módulo | `reports` |
| Entrega | Fase 07 |
| Rota | `/relatorios` |
| Status | Dados prontos no banco de dev (07a). Telas e CSV: 07b. |

## Objetivo

Indicadores e exportações com dados reais do banco para controle semanal e mensal.

## Funcionalidades

- Dashboard: total de oportunidades, leads, em negociação, propostas enviadas, ganhas, perdidas, valor em negociação, valor vendido, conversão, sem movimentação, atividades atrasadas
- Filtros por período, vendedor, etapa e origem
- Exportação CSV: clientes, leads, negociação, propostas enviadas, ganhas, perdidas, por vendedor, histórico, atividades realizadas e pendentes
- Relatórios semanais e mensais com desempenho por vendedor

## Regras de negócio

- Nunca usar números fictícios
- Conversão = ganhos ÷ (ganhos + perdidos) no período, por `won_at` e `lost_at` (aprovada pelo José); sem nenhum dos dois, vazia
- Valor vendido = soma do valor dos ganhos no período
- Parado = negócio aberto sem trocar de etapa há `stalled_days` dias ou mais (padrão 7), como no Funil
- Atrasada = atividade não concluída com data antes de agora
- Período em dias de Fortaleza; a semana vai de domingo a sábado, como no Calendário
- Negócio arquivado fica de fora (como no Funil); atividade de negócio ou cliente arquivado também (como no Calendário)
- Novos, ganhos e perdidos contam para o responsável atual do negócio; atividades, para o responsável da atividade
- O filtro de etapa é a etapa atual do negócio; com filtro de origem ou etapa, atividade sem negócio não entra
- Vendedor só soma o que é dele (RLS) e recebe só a própria linha na tabela
- CSV com `;` e UTF-8 com BOM

## Estrutura de dados

Funções `crm.report_*` (migration 017), todas `SECURITY INVOKER`. Detalhes em [DATABASE.md](../DATABASE.md).

A tela chama uma vez só, pelo serviço `services/report-service.ts`:

```ts
const report = await fetchReport({ companyId, from, to, ownerId, sourceId, stageId });
// report.now, report.in_period, report.sellers, report.loss_reasons (formato em types.ts)
```

- Os períodos prontos saem de `reportPeriod("week" | "month" | "last_month", hoje)`, em `domain/report.ts`.
- `conversion_rate` vai de 0 a 1.
- Linha de `sellers` com `user_id` nulo = sem responsável.
- O CSV (D40) usa consultas paginadas com o RLS e fica para a 07b.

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

- 07b: telas, filtros e exportação CSV
- Com muitos registros, o relatório custa cerca de 5 vezes o carregamento do Funil (o RLS é conferido linha a linha)

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-13 | Fase 07a: funções de resumo, por vendedor e de motivos de perda (migration 017, só no dev). |
