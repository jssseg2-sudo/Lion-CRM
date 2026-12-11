# WhatsApp

| | |
|---|---|
| Módulo | `whatsapp` |
| Entrega | Futuro (após Fase 08) |
| Rota | — (não está no menu) |
| Status | Somente planejamento. Nada implementado. |

## Objetivo

Caixa de entrada de WhatsApp integrada ao CRM, com conversas por vendedor ligadas a clientes e oportunidades.

## Funcionalidades

- Caixa de entrada e conversas por vendedor
- Histórico de mensagens associado ao cliente
- Identificar leads recebidos e criar oportunidades a partir da conversa
- Distribuição de leads
- Envio e recebimento por integração oficial ou provedor compatível

## Regras de negócio

- Webhooks e tokens só em servidor
- Toda interação registrada no histórico

## Estrutura de dados

A criar: `crm.whatsapp_conversations`, `crm.whatsapp_messages`. Detalhes em [DATABASE.md](../DATABASE.md).

## Componentes

A definir.

## Rotas

— (não está no menu)

## Integrações

Ver docs/INTEGRATIONS.md §4 e §3 (lead-intake).

## Dependências

Funil, Clientes, Membros; provedor de WhatsApp; servidor (Worker/Edge Function).

## Funcionalidades futuras

- Respostas rápidas
- Chatbot de triagem (registradas no [FUTURE.md](../../FUTURE.md))

## Pendências

- Escolher provedor
- Definir custos

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
