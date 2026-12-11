---
tipo: relatorio
projeto: Lion CRM
fase: 04 - Clientes
data: 2026-12-11
status: concluída em desenvolvimento — aguardando revisão do responsável
---

# Fase 04 — Clientes

## Entregue

- Lista `/clientes` com pesquisa (nome, CPF/CNPJ, telefone, e-mail, cidade), filtros de tipo, origem e arquivados, paginação no servidor e contagem de oportunidades; tabela no computador e cartões no celular.
- Cadastro e edição com todos os campos da seção 6 do prompt mestre, máscaras e validação (CPF/CNPJ com dígito verificador, inclusive o CNPJ alfanumérico da Receita desde 07/2026; telefone; e-mail; CEP; UF).
- Duplicidade ao digitar: CPF/CNPJ de cliente ativo bloqueia; telefone/WhatsApp, e-mail e nome avisam; arquivados aparecem para restaurar.
- Ficha `/clientes/:id`: dados, ligar/WhatsApp/e-mail, oportunidades (link abre o painel no funil), observações, histórico completo; nova oportunidade com o cliente já escolhido; arquivar/restaurar; excluir só admin e só sem oportunidades.
- Funil: atalho "Ficha do cliente" no painel e `/funil?oportunidade=<id>`.
- Banco (migration 008, só no `lion-crm-dev`): `is_valid_cpf_cnpj`, gatilho `clients_validate`, `find_client_duplicates`, `delete_client`, índices; CHECK do documento ampliado para o CNPJ alfanumérico.

## Validação

| Verificação | Resultado |
|---|---|
| `npm test` (unitários + banco PGlite) | 121/121 |
| Testes novos de banco (`crm-clients.test.ts`) | 20/20 |
| E2E Playwright de Clientes com login real no `lion-crm-dev` (vendedor + admin) | 12/12 |
| E2E do funil (regressão) | 8/8 |
| `npm run build` e `npm run build:teste` | ok |
| Supabase advisors (segurança) no dev | sem avisos novos (os mesmos da Fase 03) |
| Revisão independente (agente) | 0 crítico, 2 altos (exclusão podia apagar notas de oportunidade de outro cliente; CNPJ alfanumérico recusado), 4 médios, 11 baixos. Altos, médios e a maior parte dos baixos corrigidos, com testes |

## Pendências

- Migration 008 em produção: **somente com autorização expressa do José Samuel** (antes, conferir documentos inválidos já gravados).
- Regras do funil ajustáveis por empresa (pedido de 11/12), consulta de CEP, importação por planilha, mesclar duplicados (FUTURE.md).
- Usuário de teste admin criado só no dev: `crm.e2e.admin@example.com` (senha só no `.env.e2e.local` do ambiente de testes).

## Capturas

`/mnt/project-files/lion-crm/visual/fase-04/` (lista, validações, ficha, duplicidade, histórico, oportunidades, funil, celular, exclusão bloqueada).
