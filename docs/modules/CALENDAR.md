# Calendário

| | |
|---|---|
| Módulo | `calendar` |
| Entrega | Fase 06 |
| Rota | `/calendario` |
| Status | 06a, 06a.1 (dados) e 06b (telas) na branch. O QA (06c) reprovou; 06d (correções, dados e telas) pronta na branch, falta o reteste do QA. Só no dev. |

## Objetivo

Visualizar e organizar as atividades comerciais no tempo, alternando com o Kanban.

## Funcionalidades

- Visões Mês, Semana, Dia e Agenda
- Próximos contatos, retornos, reuniões, visitas técnicas, entregas de proposta, negociações
- Atividades atrasadas destacadas
- Cores por tipo e identificação do vendedor
- Criar, editar, mudar data (arrastar) e abrir detalhes
- Associar a cliente e oportunidade

## Regras de negócio

- Atividade precisa de oportunidade ou cliente
- Atrasada = `due_at` passado e sem `completed_at`
- Horários exibidos em America/Fortaleza
- Responsável deve ser membro ativo
- Datas entre 01/01/2000 e 31/12/2100 (Fortaleza); o banco recusa o resto
- Tarefa concluída de um negócio que passou para outra pessoa: o antigo responsável não altera nada

## Estrutura de dados

`crm.activities`: tipo, título, descrição, vencimento, conclusão, responsável, oportunidade/cliente. Detalhes em [DATABASE.md](../DATABASE.md).

## Serviço de dados (06a)

Arquivo `src/modules/calendar/services/calendar-service.ts`. Usa `crm.activities` com o RLS e os gatilhos; migrations próprias: 014 (reabrir), 015 (faixa de datas) e 016 (trava da tarefa concluída). As listas são lidas por `crm.countable_activities` (migration 018), a mesma regra dos [Relatórios](REPORTS.md): atividade de negócio ou cliente arquivado não aparece para ninguém.

| Função | O que faz |
|---|---|
| `fetchCalendarActivities({ companyId, from, to, ownerId? })` | Atividades do período, em ordem de data, com `client_name`, `opportunity_title` e `owner_name`. `from` e `to` são dias "YYYY-MM-DD" de Fortaleza, incluídos |
| `fetchOverdueActivities({ companyId, before, ownerId? })` | Atrasadas antigas para a Agenda: em aberto, vencidas e antes de 00:00 (Fortaleza) do dia `before`. Mesmo formato da consulta por período. No máximo 200 (`OVERDUE_LIMIT`), mais antigas primeiro; `hasMore === true` na lista quando ficou alguma de fora |
| `createCalendarActivity({ companyId, opportunityId?, clientId?, type, title, description?, dueAt, ownerId? })` | Cria e devolve o id. Precisa de oportunidade **ou** cliente; com oportunidade, grava o cliente dela |
| `completeCalendarActivity(companyId, id)` | Conclui; repetir mantém a data da primeira conclusão |
| `reopenCalendarActivity(companyId, id)` | Limpa `completed_at` |
| `rescheduleCalendarActivity(companyId, id, dueAt)` | Muda `due_at`; `dueAt` é ISO com fuso (use `fromFortalezaInput`) |
| `editCalendarActivity(companyId, id, { title?, type?, description? })` | Título de 2 a 200 caracteres, descrição até 10000 (limite do app) |

- Regras puras em `domain/calendar.ts`: `fortalezaDay(due_at)` (dia em que o item aparece), `isActivityOverdue(item)`, `periodBounds`.
- Erros: `CalendarError` (banco; `code === "not_found"` quando não existe ou é de outra pessoa) e `CalendarInputError` (dado inválido), com mensagem em português. Falha de rede: `code === "network"` e o texto "Sem conexão. Confira a internet e tente de novo." (`OFFLINE_MESSAGE`). Texto técnico em inglês nunca é repassado.
- Datas: criar, mudar data e `addActivity` (funil) recusam o que estiver fora da faixa antes de chamar o banco. Em `@/lib/datetime.ts`: `DATE_MIN`, `DATE_MAX`, `DATE_RANGE_MESSAGE` e `isDateInRange`.
- Agenda: chame `fetchOverdueActivities` com `before` = primeiro dia do período mostrado; assim nada se repete. Avise que há mais só quando `lista.hasMore` for `true` (e não pelo tamanho da lista).
- Criar: `createCalendarActivity`. Sem `ownerId`, a tarefa do vendedor fica com ele; a do gestor fica sem responsável (igual ao funil).
- Reabrir: numa tarefa concluída de um negócio, o vendedor só reabre se ainda for o dono do negócio; supervisor para cima sempre. A recusa chega como `CalendarError` com o motivo pronto para mostrar. Dica de tela: esconder "Reabrir" do vendedor quando `opportunity_id` existe e `opportunity_title` é `null`.
- Tarefa concluída de negócio passado: o antigo vendedor também não edita título, tipo, descrição nem data (`CalendarError` com o motivo). A mesma dica de tela vale: com `completed_at`, `opportunity_id` e `opportunity_title` `null`, esconder "Reabrir", "Editar" e "Mudar data" do vendedor.
- Nomes dos tipos: `@/core/shared/activities.ts`.
- Nomes vêm `null` quando o RLS não deixa a pessoa ver o cliente ou a oportunidade: a tela precisa de um texto reserva.
- Atividades de oportunidade ou cliente arquivado não aparecem.

## Telas (06b)

- **Visão inicial:** até 768 px abre a Agenda; acima disso, o Mês. A visão e o dia ficam na URL (`?visao=semana&dia=2026-12-14`).
- **Mês:** no computador, até 3 atividades por dia e "+N"; clicar no dia cria, clicar no número abre o Dia. No celular, grade com pontos (número vermelho = atrasadas) e a lista do dia tocado embaixo.
- **Semana:** 7 colunas no computador; no celular, um dia embaixo do outro. Começa no domingo.
- **Agenda:** bloco "Atrasadas" no topo e os próximos 30 dias; "Ver mais dias" acrescenta 30.
- **Ações:** "Concluir" e "Reabrir" com um toque; "Mudar data" por botão; arrastar para outro dia (mouse, Mês e Semana, só atividades em aberto, mantém o horário); editar título, tipo e descrição no painel de detalhes.
- **Criar:** oportunidade ou só o cliente; sem título, usa o nome do tipo. Gestor escolhe o responsável (padrão: dono da oportunidade).
- **Supervisor, gerente e admin:** filtro "Toda a equipe / vendedor" e inicial do responsável em cada atividade. Vendedor não vê o filtro.
- **Estados:** carregando (esqueleto), erro com "Tentar de novo" e vazio. A tela se atualiza a cada minuto.

## Telas: correções do QA (06d)

- **Data impossível:** a formatação nunca derruba a tela; mostra "Data inválida" (Calendário e Funil). Na Agenda, o item fica num bloco "Data inválida" no topo, com "Mudar data" para corrigir.
- **Tela de erro:** se uma página falhar, aparece "Esta tela não abriu", com "Recarregar" e "Voltar ao início"; o menu continua (`RouteErrorPage`, em `core/navigation`).
- **Campos de data:** `min`/`max` da faixa e aviso em português antes de enviar, inclusive com ano de 6 dígitos (`dateFieldError`, em `@/lib/datetime`).
- **Erros:** `components/error-text.ts` só deixa passar o texto em português do serviço.
- **Atrasadas:** "200+" só quando `hasMore`; o número continua certo depois de concluir ou editar (`patchList`).
- **URL:** `?dia=` fora de 2000 a 2100 volta para hoje.
- **D38:** tarefa concluída de negócio que passou não tem "Reabrir", "Editar" nem "Mudar data" para o antigo dono, e não é arrastável (`taskActions`).

## Componentes

`src/modules/calendar/`: `pages/calendar-page.tsx`; `components/` com `calendar-views.tsx` (Mês, Semana, Dia, Agenda), `activity-item.tsx` (cartão e etiqueta), `activity-form.tsx`, `activity-sheet.tsx` (detalhes, edição e "Mudar data"), `error-text.ts` (mensagens de erro) e `view-logic.ts` (regras de tela, testadas em `tests/calendar-view.test.ts` e `tests/calendar-screen-safety.test.ts`); `hooks/use-calendar.ts`. Ícone e cor por tipo ficam em `src/core/shared/activity-style.ts` (usados também na linha do tempo do card).

A tela usa `fetchDirectory`, `fetchOpportunities`, `searchClients` e `opportunityHref`, expostos por `src/modules/sales-pipeline/index.ts`.

## Rotas

`/calendario`

## Integrações

Futuro: Google Calendar (OAuth por usuário em servidor).

## Dependências

Funil e Clientes.

## Funcionalidades futuras

- Google Calendar
- Lembretes por notificação (registradas no [FUTURE.md](../../FUTURE.md))

## Pendências

- Quando o gestor reabre uma tarefa de um negócio que já passou, ela continua com o antigo responsável (ver FUTURE.md)
- Biblioteca: decidido fazer o calendário sem biblioteca nova (PLANO, seção 6b)

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-13 | Fase 06a: serviço de dados do calendário (consulta por período e ações). |
| 2026-12-13 | Fase 06a.1: criar só com cliente, atrasadas antigas e regra de reabrir (N1, migration 014). |
| 2026-12-13 | Fase 06b: telas `/calendario` (Mês, Semana, Dia, Agenda), criar, editar, concluir e mudar data. |
| 2026-12-13 | Fase 06d (dados): faixa de datas (migration 015), trava da tarefa concluída (016, D38), erro de rede em português e `hasMore` nas atrasadas. |
| 2026-12-13 | Fase 06d (telas): "Data inválida" sem quebrar, tela de erro amigável, faixa nos campos de data, erros em português, `hasMore` e botões da D38. |
