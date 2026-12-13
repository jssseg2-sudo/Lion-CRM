# Calendário

| | |
|---|---|
| Módulo | `calendar` |
| Entrega | Fase 06 |
| Rota | `/calendario` |
| Status | 06a e 06a.1 (dados) prontas no código, aguardando QA. Tela (06b) pendente. |

## Objetivo

Visualizar e organizar as atividades comerciais no tempo, alternando com o Kanban.

## Funcionalidades

- Visões mensal, semanal e diária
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

## Componentes

A criar: `CalendarView` (mês/semana/dia), `ActivityForm`, `ActivityPill`.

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
