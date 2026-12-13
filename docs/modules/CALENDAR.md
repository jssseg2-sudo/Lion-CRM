# Calendário

| | |
|---|---|
| Módulo | `calendar` |
| Entrega | Fase 06 |
| Rota | `/calendario` |
| Status | 06a, 06a.1 (dados) e 06b (telas) prontas na branch, aguardando QA (06c). Só no dev. |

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

## Estrutura de dados

`crm.activities`: tipo, título, descrição, vencimento, conclusão, responsável, oportunidade/cliente. Detalhes em [DATABASE.md](../DATABASE.md).

## Serviço de dados (06a)

Arquivo `src/modules/calendar/services/calendar-service.ts`. Usa `crm.activities` com o RLS e os gatilhos; a única migration é a 014 (regra de reabrir).

| Função | O que faz |
|---|---|
| `fetchCalendarActivities({ companyId, from, to, ownerId? })` | Atividades do período, em ordem de data, com `client_name`, `opportunity_title` e `owner_name`. `from` e `to` são dias "YYYY-MM-DD" de Fortaleza, incluídos |
| `fetchOverdueActivities({ companyId, before, ownerId? })` | Atrasadas antigas para a Agenda: em aberto, vencidas e antes de 00:00 (Fortaleza) do dia `before`. Mesmo formato da consulta por período. No máximo 200 (`OVERDUE_LIMIT`), mais antigas primeiro |
| `createCalendarActivity({ companyId, opportunityId?, clientId?, type, title, description?, dueAt, ownerId? })` | Cria e devolve o id. Precisa de oportunidade **ou** cliente; com oportunidade, grava o cliente dela |
| `completeCalendarActivity(companyId, id)` | Conclui; repetir mantém a data da primeira conclusão |
| `reopenCalendarActivity(companyId, id)` | Limpa `completed_at` |
| `rescheduleCalendarActivity(companyId, id, dueAt)` | Muda `due_at`; `dueAt` é ISO com fuso (use `fromFortalezaInput`) |
| `editCalendarActivity(companyId, id, { title?, type?, description? })` | Título de 2 a 200 caracteres, descrição até 10000 (limite do app) |

- Regras puras em `domain/calendar.ts`: `fortalezaDay(due_at)` (dia em que o item aparece), `isActivityOverdue(item)`, `periodBounds`.
- Erros: `CalendarError` (banco; `code === "not_found"` quando não existe ou é de outra pessoa) e `CalendarInputError` (dado inválido), com mensagem em português.
- Agenda: chame `fetchOverdueActivities` com `before` = primeiro dia do período mostrado; assim nada se repete. Se vierem 200, avise que há mais.
- Criar: `createCalendarActivity`. Sem `ownerId`, a tarefa do vendedor fica com ele; a do gestor fica sem responsável (igual ao funil).
- Reabrir: numa tarefa concluída de um negócio, o vendedor só reabre se ainda for o dono do negócio; supervisor para cima sempre. A recusa chega como `CalendarError` com o motivo pronto para mostrar. Dica de tela: esconder "Reabrir" do vendedor quando `opportunity_id` existe e `opportunity_title` é `null`.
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

## Componentes

`src/modules/calendar/`: `pages/calendar-page.tsx`; `components/` com `calendar-views.tsx` (Mês, Semana, Dia, Agenda), `activity-item.tsx` (cartão e etiqueta), `activity-form.tsx`, `activity-sheet.tsx` (detalhes, edição e "Mudar data"), `activity-style.ts` (ícone e cor por tipo) e `view-logic.ts` (regras de tela, testadas em `tests/calendar-view.test.ts`); `hooks/use-calendar.ts`.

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
