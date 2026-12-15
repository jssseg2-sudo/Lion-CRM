# Roadmap do Lion CRM

| Fase | Entregas | Critério de conclusão | Status |
|---|---|---|---|
| 01 Diagnóstico | Análise do ambiente, tecnologias, banco, Cérebro | Relatório aprovado | ✅ Concluída (11/12/2026) |
| 02 Estrutura | Projeto, docs, design system, layout, navegação, auth, schema `crm`, testes de isolamento | Ver checklist abaixo | ✅ Concluída (11/12/2026) — com pendências de ambiente real |
| 03 Funil Kanban | 9 etapas, cards, arrastar e soltar, movimentações com histórico, filtros, busca, indicadores do funil | Movimentar card grava `audit_log`; testes de regra de negócio; validado em dev | ✅ Concluída (11/12/2026) — aguardando revisão do responsável |
| 04 Clientes | CRUD, validação CPF/CNPJ/CEP, duplicidade, pesquisa, vínculo 1:N com oportunidades | Testes de validação e duplicidade | ✅ Concluída (11/12/2026) — aguardando revisão do responsável |
| 05 Membros + Configurações | CRUD de membros, admin/vendedor, ativar/desativar, último admin protegido, regras do funil por empresa | Sem matriz de permissões; QA aprova | ✅ Concluída (11/12/2026), aprovada pelo QA, na `main` (956ba94) e no site de teste |
| 05.1 Membros independentes | Logins criados pelo CRM (Edge Function), senha provisória com troca obrigatória, 4 cargos (vendedor, supervisor, gerente, administrador) com permissões no RLS, acesso sem depender de `user_companies` | E2E dos 4 cargos; QA aprova | ✅ Concluída (13/12/2026), aprovada pelo QA no reteste, na `main` (c1ff30e); migrations 011–013 e função `crm-members` só no dev |
| 06 Calendário | Atividades, visões mês/semana/dia, cores, arrastar data | Atrasadas aparecem no funil | ◐ 06a Dados e 06b Telas prontas na branch (13/12/2026); falta 06c QA |
| 07 Relatórios | Dashboard com dados reais, CSV, relatórios semanais/mensais | Números batem com SQL de conferência | ◐ 07a Dados (13/12/2026, migration 017 só no dev) e 07b Telas (14/12/2026) prontas na branch; falta 07c QA |
| 08.1 Card único | Um negócio em vários funis, sequência entre funis, papéis do card, linha do tempo | Sem cópia; visibilidade por papel; Relatórios de Vendas iguais; QA aprova | ◐ 08.1a banco e serviços prontos na branch (14/12/2026, migration 021 só no dev); telas da 08.1b prontas em branch, em teste; falta o QA 08.1c |
| Excluir membro de vez | O admin exclui o membro, o trabalho passa para outro e o histórico fica | Tudo ou nada; login do Lion Systems preservado; QA aprova | ◐ Banco e serviços prontos na branch; migration 022 aplicada no dev (14/12/2026); faltam o botão na tela e o QA |
| 08 Homologação | Testes, responsividade, revisão de banco, docs | Aprovação do responsável | ○ |

## Fase 02 — checklist de conclusão

- [x] Projeto independente criado (`C:\Projetos\Lion-CRM`)
- [x] Repositório Git organizado (local, independente do Lion Systems)
- [x] Estrutura modular implementada
- [x] Documentação principal criada
- [x] FUTURE.md atualizado
- [x] CLAUDE.md criado
- [x] Cérebro integrado documentalmente
- [x] Identidade visual aplicada (tokens + teste de contraste)
- [x] Layout principal funcionando
- [x] Navegação funcionando
- [~] Autenticação validada em desenvolvimento — fluxo implementado e testado com Supabase simulado; **falta validar contra um projeto Supabase de desenvolvimento real** (ver pendências)
- [x] Schema `crm` preparado
- [x] Migrations testadas em desenvolvimento (Postgres local PGlite com o SQL real do Lion Systems)
- [x] RLS e isolamento validados (testes entre empresas, inativos, sem associação, anon)
- [x] Testes automatizados aprovados
- [x] Build aprovado
- [x] CHANGELOG atualizado
- [x] Nota do Cérebro atualizada

### Pendências que dependem do responsável

1. Acesso de leitura ao projeto Supabase de produção (`egwhcudzvuiymgeqxaph`) para comparar o banco real com o `init.sql` antes de qualquer migration.
2. Um ambiente Supabase de desenvolvimento (branch do Supabase, projeto gratuito separado ou Docker + Supabase CLI no PC) para validar login real e aplicar as migrations fora de produção.
3. Expor o schema `crm` na API (Settings → API → Exposed schemas) e cadastrar `http://localhost:3100/redefinir-senha` nas Redirect URLs do Auth — **somente** no ambiente de desenvolvimento.
4. Criar repositório remoto no GitHub (opcional) para o Lion CRM.

## Fase 03 — checklist de conclusão

- [x] Migrations 006 e 007 testadas em PGlite (`npm run test:db`) e aplicada no Supabase de desenvolvimento `lion-crm-dev`
- [x] Movimentar card grava `audit_log` com data/hora, usuário, etapa anterior e nova (inclusive nomes)
- [x] Concorrência: movimento sobre card já movido por outra pessoa é recusado, não sobrescrito
- [x] Motivo de perda obrigatório no banco e na tela
- [x] Isolamento entre empresas nas funções novas (testes)
- [x] Filtros, pesquisa e indicadores com dados reais
- [x] E2E Playwright com login real no dev (8 cenários)
- [x] Revisão independente de código e segurança
- [x] Documentação, CHANGELOG, FUTURE, ROADMAP
- [ ] Migration em produção — **somente com autorização expressa do José Samuel**

## Fase 04 — checklist de conclusão

- [x] Migration 008 testada em PGlite (`npm run test:db`) e aplicada no Supabase de desenvolvimento `lion-crm-dev`
- [x] CPF/CNPJ com dígito verificador no app e no banco (coerente com o tipo PF/PJ)
- [x] Duplicidade por documento (bloqueia), telefone/WhatsApp, e-mail e nome (avisa), incluindo arquivados
- [x] Exclusão só por admin e só sem oportunidades; com oportunidades, arquivar (sem perda de informação)
- [x] Lista com pesquisa, filtros e paginação no servidor; ficha com oportunidades, observações e histórico
- [x] Nova oportunidade a partir da ficha e link da oportunidade para o funil (e do funil para a ficha)
- [x] Isolamento entre empresas e anon nas funções novas (testes)
- [x] E2E Playwright com login real no dev
- [x] Revisão independente de código e segurança
- [x] Documentação, CHANGELOG, FUTURE, ROADMAP
- [ ] Migration em produção — **somente com autorização expressa do José Samuel**

## Fase 05 — checklist de conclusão

- [x] Migrations 009 e 010 testadas em PGlite e aplicadas no `lion-crm-dev`; `npm run test:remote` 40/40
- [x] Último admin não pode ser desativado, rebaixado ou excluído (banco e tela)
- [x] Regras do funil por empresa (dias de parada, propostas pendentes) usadas pelo funil
- [x] `crm.is_active_member` restrita (pendência da 02.1) e e-mail oculto para vendedor (`list_company_members` e `company_directory`)
- [x] E2E com admin e vendedor (membros 26/26 duas vezes seguidas, segurança 19/19) + regressão funil 8/8 e clientes 12/12
- [x] QA e segurança: reprovado na 1ª rodada (1 alto, 1 médio, 2 baixos), aprovado no reteste sem achados em aberto
- [x] Documentação, CHANGELOG, FUTURE, ROADMAP, relatório `docs/relatorios/FASE-05.md`
- [ ] Migrations em produção — **somente com autorização expressa do José Samuel**

## Fase 05.1 — checklist de conclusão

- [x] Logins criados pelo CRM pela Edge Function `crm-members` (chave de serviço só no ambiente da função), senha provisória exibida uma vez, troca obrigatória
- [x] 4 cargos (vendedor, supervisor, gerente, administrador) com RLS por cargo; acesso sem depender de `user_companies`
- [x] Migrations 011–013 testadas em PGlite e aplicadas no `lion-crm-dev`; `npm run test:remote` 45/45 duas vezes seguidas
- [x] npm test 250/250, test:db 193/193, test:e2e 108/109 + 1 todo (do Lion Systems)
- [x] QA e segurança: reprovado na 1ª rodada (0 alto, 1 médio, baixos), aprovado no reteste; N1 e N2 no FUTURE
- [x] Documentação, CHANGELOG, relatório `docs/relatorios/FASE-05-1.md`
- [ ] Corrigir no Lion Systems de produção a leitura aberta de `profiles` e a autoalteração de `is_super_admin`/`is_blocked` (decisão 6 do PLANO)
- [ ] Migrations em produção — **somente com autorização expressa do José Samuel**
