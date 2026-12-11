# Calendário

| | |
|---|---|
| Módulo | `calendar` |
| Entrega | Fase 06 |
| Rota | `/calendario` |
| Status | Planejado. Tabela `crm.activities` pronta. |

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

- Escolher biblioteca de calendário ou implementação própria

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
