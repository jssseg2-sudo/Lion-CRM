# Relatórios

| | |
|---|---|
| Módulo | `reports` |
| Entrega | Fase 07 |
| Rota | `/relatorios` |
| Status | Dados (07a) e telas com CSV (07b) prontos na branch, no banco de dev; falta o QA (07c). |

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
- **Quem consulta não muda o número (D42, migration 018):** vale o negócio e o cliente reais da atividade, mesmo que o responsável por ela não os enxergue. Atividade em negócio ou cliente arquivado não conta nem aparece para ninguém, no relatório, no Calendário e no CSV
- **Origem e etapa não revelam o negócio de um colega:** o filtro só usa o negócio que o responsável pela atividade enxerga (o dele, ou qualquer um se for supervisor, gerente ou admin). A atividade de um vendedor no negócio de outro aparece e conta sem filtro, e não entra em filtro nenhum, para ninguém. O mesmo vale para a tarefa já concluída num negócio que depois passou para outra pessoa
- Novos, ganhos e perdidos contam para o responsável atual do negócio; atividades, para o responsável da atividade
- O filtro de etapa é a etapa atual do negócio; com filtro de origem ou etapa, atividade sem negócio não entra
- Vendedor só soma o que é dele (RLS) e recebe só a própria linha na tabela
- CSV com `;` e UTF-8 com BOM

## Estrutura de dados

Funções `crm.report_*` (migration 017), todas `SECURITY INVOKER`. Detalhes em [DATABASE.md](../DATABASE.md).

A migration 018 acrescenta `crm.countable_activity_ids` (`SECURITY DEFINER`), que responde quais atividades contam olhando o negócio real. Só devolve ids de atividades que quem chama já pode ver. `crm.countable_activities` (`SECURITY INVOKER`) entrega essas linhas ao Calendário e ao CSV.

A função de ids não pode voltar a ser `INVOKER`: com o RLS, o vendedor não enxerga o negócio do colega e não saberia que ele está arquivado (era o R1). O vendedor ainda percebe que um negócio de colega foi arquivado, porque a própria atividade some das listas; é o efeito pedido.

A tela chama uma vez só, pelo serviço `services/report-service.ts`:

```ts
const report = await fetchReport({ companyId, from, to, ownerId, sourceId, stageId });
// report.now, report.in_period, report.sellers, report.loss_reasons (formato em types.ts)
```

- Os períodos prontos saem de `reportPeriod("week" | "month" | "last_month", hoje)`, em `domain/report.ts`.
- `conversion_rate` vai de 0 a 1.
- Linha de `sellers` com `user_id` nulo = sem responsável.
- O CSV (D40) usa consultas paginadas com o RLS (`services/export-service.ts`, 1000 linhas por vez).

## Tela

- Período: "Esta semana", "Este mês" (abre assim), "Mês passado" ou "Escolher datas". Data inválida mostra o aviso e desliga a exportação.
- "Agora": em aberto, em proposta, parados e atividades atrasadas (não dependem do período).
- "No período": novos, ganhos, valor vendido, perdidos, conversão e atividades concluídas.
- Motivos de perda: os 5 mais frequentes.
- Vendedores: só supervisor e acima. Lista no celular e no tablet, tabela no computador.
- Filtros: vendedor (supervisor e acima), origem e etapa atual. No celular ficam atrás do botão "Filtros".
- Atualiza sozinha a cada 1 minuto e ao voltar para a janela. Sem internet, mantém os dados com a faixa "Sem conexão".

## Planilhas CSV

Separador `;`, UTF-8 com BOM, datas em `dd/mm/aaaa` no fuso de Fortaleza e vírgula decimal. Texto começado por `=`, `+`, `-` ou `@` ganha um apóstrofo, para o Excel não tratar como fórmula. Cada arquivo traz só o que o RLS deixa a pessoa ver.

| Planilha | O que entra | Filtros que valem |
|---|---|---|
| Negócios do período | Entraram, foram ganhos ou perdidos no período (colunas Sim/Não para cada caso); sem arquivados | período, vendedor, origem, etapa |
| Clientes | Todos os ativos visíveis, sem olhar o período | origem |
| Atividades | Marcadas ou concluídas no período; sem as de negócio ou cliente arquivado | período, vendedor, origem, etapa |
| Desempenho por vendedor ("Meu desempenho" para o vendedor) | As mesmas linhas da tela | período, vendedor, origem, etapa |

## Componentes

`ReportsPage`, `ReportFilters`, `StatCard`, `LossReasons`, `SellerPerformance` e `ExportButton`, em `src/modules/reports/`.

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

- 07c: conferência do QA
- Com muitos registros, o relatório custa cerca de 5 vezes o carregamento do Funil (o RLS é conferido linha a linha)

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-13 | Fase 07a: funções de resumo, por vendedor e de motivos de perda (migration 017, só no dev). |
| 2026-12-14 | Fase 07b: tela `/relatorios`, filtros e 4 planilhas CSV. |
| 2026-12-14 | Fase 07d (R1): os números de uma pessoa são iguais para ela e para o supervisor (migration 018, só no dev). |
| 2026-12-14 | Fase 07d: Calendário e CSV de atividades seguem a mesma regra; o filtro de origem e etapa não revela o negócio de um colega. |
