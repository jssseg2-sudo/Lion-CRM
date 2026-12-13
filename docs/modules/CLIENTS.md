# Clientes

| | |
|---|---|
| Módulo | `clients` |
| Entrega | Fase 04 (11/12/2026) |
| Rotas | `/clientes` (lista) e `/clientes/:id` (ficha) |
| Status | **Disponível** no ambiente de desenvolvimento. Migration 008 aplicada só no `lion-crm-dev`. |

## Objetivo

Cadastro único de clientes integrado ao funil, preparado para propostas, contratos, instalações e documentos. Um cliente pode ter várias oportunidades.

## Funcionalidades

- **Lista** (`ClientsPage`): tabela no computador e cartões no celular; pesquisa por nome, CPF/CNPJ, telefone/WhatsApp, e-mail ou cidade; filtros de tipo (PF/PJ), origem do lead e situação (ativos/arquivados); paginação no servidor (25 por página) com total; quantidade de oportunidades por cliente. Filtros ficam na URL (voltar da ficha mantém a pesquisa).
- **Cadastro e edição** (`ClientFormDialog`): todos os campos da seção 6 do prompt mestre (nome/razão social, CPF/CNPJ, telefone, WhatsApp, e-mail, CEP, endereço, número, bairro, cidade, UF, tipo, origem, observações), com máscaras e validação antes de salvar.
- **Duplicidade** (`DuplicateWarning`): enquanto o usuário digita, consulta `crm.find_client_duplicates` e mostra cadastros parecidos com o motivo e link para a ficha. CPF/CNPJ de cliente ativo bloqueia; telefone/WhatsApp, e-mail e nome só avisam; arquivados aparecem para restaurar em vez de duplicar. Se o documento é de cliente de outro vendedor, ao salvar o campo CPF/CNPJ mostra "já existe um cliente com esse documento, fale com seu supervisor".
- **Ficha** (`ClientDetailPage`): dados, atalhos de ligar/WhatsApp/e-mail, abas Oportunidades (com etapa, valor, responsável e motivo de perda; link abre o painel no funil), Observações do cliente e Histórico (cadastro, alterações campo a campo, arquivamento/restauração e eventos das oportunidades, com autor, data e hora).
- **Nova oportunidade** a partir da ficha, com o cliente já escolhido (componente do funil exportado pela API pública do módulo).
- **Arquivar/restaurar** (qualquer membro) e **excluir** (só admin, com confirmação).
- No funil, o painel da oportunidade ganhou o atalho "Ficha do cliente".

## Regras de negócio

- CPF (11 dígitos) ou CNPJ (14 posições, inclusive o CNPJ alfanumérico emitido desde julho de 2026), com dígito verificador válido (app e banco). PF usa CPF; PJ usa CNPJ. Gravado sem máscara, letras em maiúsculas.
- Documento único por empresa entre clientes não arquivados. Restaurar um cliente cujo documento já está em uso é recusado.
- Telefone/WhatsApp com 10 a 13 dígitos; CEP com 8; UF entre as 27 siglas; e-mail válido e gravado em minúsculas.
- Excluir só se não houver oportunidades (nem arquivadas) nem registros ligados a oportunidades; senão, arquivar. A exclusão leva junto observações e atividades ligadas só ao cliente e fica registrada no histórico.
- Todas as alterações vão para `crm.audit_log` (gatilho).

## Estrutura de dados

`crm.clients` (Fase 02) mais a migration 008 (`20261211220000_crm_clients_phase04.sql`): `crm.is_valid_cpf_cnpj()`, gatilho `clients_validate`, `crm.find_client_duplicates()`, `crm.delete_client()` e índices de e-mail e data. Detalhes em [DATABASE.md](../DATABASE.md).

## Estrutura do código

```
src/modules/clients/
├── module.ts                       manifesto (status available)
├── types.ts
├── domain/client.ts                validação, payload, duplicidade, textos do histórico (puro, testado)
├── services/clients-service.ts     acesso ao schema crm
├── hooks/use-clients.ts            React Query
├── components/client-form-dialog.tsx   ClientFormDialog + DuplicateWarning
└── pages/clients-page.tsx, client-detail-page.tsx
```

Utilitários compartilhados: `src/lib/brazil.ts` (máscaras e validação de telefone, CPF/CNPJ, CEP, UF).

## Integrações

- Funil de vendas: `NewOpportunityLauncher` e `opportunityHref()` de `modules/sales-pipeline/index.ts`; o funil abre o painel com `/funil?oportunidade=<id>`.
- Futuro: consulta de CEP; propostas, contratos e documentos ligados ao cliente.

## Testes

- Banco: `supabase/tests/crm-clients.test.ts` (20 testes: CPF/CNPJ, duplicidade, arquivar/restaurar, exclusão segura, isolamento, anon).
- Domínio: `tests/clients-domain.test.ts`.
- E2E: `tests/e2e/clientes.e2e.ts` (lista, validações, cadastro, duplicidade, pesquisa, edição/histórico, observação, oportunidade a partir da ficha, arquivar/restaurar, celular, exclusão pelo admin).

## Funcionalidades futuras

Consulta de CEP, importação por planilha, mesclar duplicados, documentos do cliente e revalidação de documentos antigos (registradas no [FUTURE.md](../../FUTURE.md)).

## Pendências

- Decidir provedor de CEP (privacidade dos dados).

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-11 | Fase 04 entregue: CRUD, validações, duplicidade, ficha com oportunidades e histórico. |
