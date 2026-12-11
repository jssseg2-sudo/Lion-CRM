# Roadmap do Lion CRM

| Fase | Entregas | Critério de conclusão | Status |
|---|---|---|---|
| 01 Diagnóstico | Análise do ambiente, tecnologias, banco, Cérebro | Relatório aprovado | ✅ Concluída (11/12/2026) |
| 02 Estrutura | Projeto, docs, design system, layout, navegação, auth, schema `crm`, testes de isolamento | Ver checklist abaixo | ✅ Concluída (11/12/2026) — com pendências de ambiente real |
| 03 Funil Kanban | 9 etapas, cards, arrastar e soltar, movimentações com histórico, filtros, busca, indicadores do funil | Movimentar card grava `audit_log`; testes de regra de negócio; validado em dev | ⏳ Aguardando autorização |
| 04 Clientes | CRUD, validação CPF/CNPJ/CEP, duplicidade, pesquisa, vínculo 1:N com oportunidades | Testes de validação e duplicidade | ○ |
| 05 Membros | CRUD de membros, admin/vendedor, ativar/desativar, responsáveis | Sem matriz de permissões | ○ |
| 06 Calendário | Atividades, visões mês/semana/dia, cores, arrastar data | Atrasadas aparecem no funil | ○ |
| 07 Relatórios | Dashboard com dados reais, CSV, relatórios semanais/mensais | Números batem com SQL de conferência | ○ |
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
