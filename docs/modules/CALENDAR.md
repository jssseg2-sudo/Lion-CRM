# Calendário

| | |
|---|---|
| Módulo | `calendar` |
| Entrega | Fase 06 |
| Rota | `/calendario` |
| Status | 06a (dados) pronta no código, aguardando QA. Tela (06b) pendente. |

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

Arquivo `src/modules/calendar/services/calendar-service.ts`. Sem migration: usa `crm.activities` com o RLS e os gatilhos atuais.

| Função | O que faz |
|---|---|
| `fetchCalendarActivities({ companyId, from, to, ownerId? })` | Atividades do período, em ordem de data, com `client_name`, `opportunity_title` e `owner_name`. `from` e `to` são dias "YYYY-MM-DD" de Fortaleza, incluídos |
| `completeCalendarActivity(companyId, id)` | Conclui; repetir mantém a data da primeira conclusão |
| `reopenCalendarActivity(companyId, id)` | Limpa `completed_at` |
| `rescheduleCalendarActivity(companyId, id, dueAt)` | Muda `due_at`; `dueAt` é ISO com fuso (use `fromFortalezaInput`) |
| `editCalendarActivity(companyId, id, { title?, type?, description? })` | Título de 2 a 200 caracteres, descrição até 10000 (limite do app) |

- Regras puras em `domain/calendar.ts`: `fortalezaDay(due_at)` (dia em que o item aparece), `isActivityOverdue(item)`, `periodBounds`.
- Erros: `CalendarError` (banco; `code === "not_found"` quando não existe ou é de outra pessoa) e `CalendarInputError` (dado inválido), com mensagem em português.
- Criar atividade: `addActivity` de `@/modules/sales-pipeline`. Nomes dos tipos: `@/core/shared/activities.ts`.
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

- Criar atividade ligada só a um cliente (hoje `addActivity` exige oportunidade e cliente): decidir na 06b
- Agenda: a consulta traz só o período pedido; atrasadas de antes dele precisam de um período maior
- Biblioteca: decidido fazer o calendário sem biblioteca nova (PLANO, seção 6b)

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-13 | Fase 06a: serviço de dados do calendário (consulta por período e ações). |
