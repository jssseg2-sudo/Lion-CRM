# Clientes

| | |
|---|---|
| Módulo | `clients` |
| Entrega | Fase 04 |
| Rota | `/clientes` |
| Status | Planejado. Tabela `crm.clients` pronta, com validações e índice de duplicidade. |

## Objetivo

Cadastro único de clientes integrado ao funil, preparado para propostas, contratos, instalações e documentos.

## Funcionalidades

- Criar, editar, visualizar e excluir (com confirmação) clientes
- Pesquisa por nome, documento e telefone
- Detecção de duplicidade
- Oportunidades e histórico do cliente
- Associar cliente a oportunidades (um cliente, várias oportunidades)

## Regras de negócio

- CPF (11) ou CNPJ (14) só com dígitos, único por empresa entre clientes não arquivados
- Telefone/WhatsApp com 10 a 13 dígitos; CEP com 8; UF com 2 letras maiúsculas
- Validar dígitos verificadores de CPF/CNPJ no app (Fase 04) além do formato no banco
- Excluir só se não houver oportunidades; senão, arquivar
- Alterações cadastrais vão para `crm.audit_log`

## Estrutura de dados

`crm.clients`: tipo (pf/pj), nome/razão social, documento, telefone, WhatsApp, e-mail, CEP, rua, número, bairro, cidade, UF, origem, observações, `archived_at`. Detalhes em [DATABASE.md](../DATABASE.md).

## Componentes

A criar: `ClientsTable`, `ClientForm`, `ClientDetail`, `DuplicateWarning`.

## Rotas

`/clientes`

## Integrações

Futuro: consulta de CEP; propostas e contratos ligados ao cliente.

## Dependências

Origens de lead (`crm.lead_sources`).

## Funcionalidades futuras

- Consulta de CEP
- Importação de clientes por planilha
- Documentos do cliente (registradas no [FUTURE.md](../../FUTURE.md))

## Pendências

- Decidir provedor de CEP (privacidade dos dados)

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
