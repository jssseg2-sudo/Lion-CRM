# Regras de desenvolvimento

## Fluxo por funcionalidade

1. Consultar a documentação (`CLAUDE.md`, `docs/INDEX.md`, doc do módulo).
2. Analisar o código existente.
3. Definir e apresentar o que será alterado e quais arquivos (mudanças relevantes aguardam aprovação).
4. Implementar.
5. Testar (`npm.cmd test`, `npm.cmd run build`) e conferir o visual em claro, escuro e celular conforme o checklist do `docs/DESIGN-SYSTEM.md`.
6. Corrigir erros. Não ignorar testes que falham, não pular testes.
7. Atualizar a documentação do módulo.
8. Registrar no `CHANGELOG.md`.
9. Atualizar `FUTURE.md` com novas necessidades.
10. Informar o que foi concluído e o que ficou pendente; atualizar a nota do Cérebro.

## Definição de pronto

Uma funcionalidade só está concluída quando está **integrada ao banco, validada e testada**. Interface pronta não basta.

## Código

- TypeScript estrito. Sem `any` em código novo.
- Módulos isolados (ver ARCHITECTURE). Arquivos pequenos e com uma responsabilidade; acima de ~300 linhas, dividir.
- Acesso a dados só por serviços do módulo usando `crmDb()`. Nunca gravar em tabelas `public.*`.
- Regras de negócio críticas também no banco (constraints, gatilhos, RLS), não só no frontend.
- Datas em `timestamptz`; exibição com `src/lib/datetime.ts` (pt-BR, America/Fortaleza).
- Textos da interface em pt-BR.
- Proibido: dados fictícios, botões sem ação, chaves `service_role` no frontend.

## Banco

- Toda mudança é uma nova migration em `supabase/migrations/` (`AAAAMMDDHHMMSS_descricao.sql`). Migrations aplicadas não são editadas.
- Só objetos no schema `crm`. Toda tabela nova: `company_id`, RLS, políticas, grants explícitos, índice por `company_id`, gatilho de histórico.
- Testes em `supabase/tests/` para cada política nova, incluindo acesso entre empresas.
- Produção: somente com autorização expressa (ver DATABASE.md).
- Ordem de aplicação: PGlite (`npm.cmd run test:db`) → projeto `lion-crm-dev` → `npm.cmd run test:remote` → produção (só com autorização).

## Testes

- Unitários: `tests/*.test.ts` (regras puras, configuração, tokens).
- Banco/RLS: `supabase/tests/*.test.ts` (PGlite).
- Homologação remota: `npm.cmd run test:remote` (`supabase/tests/remote/*.spec.ts`) contra o Supabase **de desenvolvimento**, com login real e chave publishable. Rodar depois de toda migration nova aplicada no dev. Nunca apontar para produção (o script recusa) e nunca usar `service_role`.
- Credenciais dos usuários de teste ficam só em `.env.test.local` (fora do Git). Não copiá-las para docs, relatórios ou o Cérebro.
- Ao falhar, reexecutar só o que falhou durante a correção; rodar tudo antes de concluir.

## Git

- Branch principal `main`. Trabalho em branches `fase-NN/descricao` ou `feat/descricao`.
- Commits em português, no imperativo (`adiciona…`, `corrige…`), um assunto por commit.
- Nunca versionar `.env*` (exceto `.env.example`), chaves ou dados de clientes.

## Teste de ponta a ponta (E2E)

`npm.cmd run test:e2e` abre o navegador (Playwright), faz login real e percorre o funil (`funil.e2e.ts`: criar, arrastar, histórico, atividades, observação, perda com motivo, filtros, celular/escuro, arquivar), os clientes (`clientes.e2e.ts`: validações, cadastro, duplicidade, pesquisa, edição/histórico, oportunidade a partir da ficha, arquivar/restaurar, celular, exclusão pelo admin), os membros e regras do funil (`membros.e2e.ts`) e a segurança da Fase 05 por API direta (`seguranca-fase05.e2e.ts`). Só roda contra o projeto de desenvolvimento (recusa a URL de produção).

**Navegador:** em um PC novo, rode uma vez na pasta do projeto `npx.cmd playwright install chromium` (instala o Chromium na versão do Playwright do projeto).

Configuração em `.env.e2e.local` (ignorado pelo Git; os valores vêm do `.env.test.local`, nunca de docs):

```
E2E_BASE_URL=http://localhost:3100
E2E_EMAIL=<vendedor de teste da Empresa A>          # CRM_TEST_SELLER_A_EMAIL
E2E_PASSWORD=<senha do vendedor de teste>
E2E_ADMIN_EMAIL=<admin de teste da Empresa A>       # CRM_TEST_ADMIN_A_EMAIL (exclusão, membros, regras)
E2E_ADMIN_PASSWORD=<senha do admin de teste>
E2E_AUTHOR_NAME=<nome exibido do vendedor>          # opcional: conferência do histórico no funil
CRM_DEV_PROJECT_REF=vddcajnbqomtjsjnibze
VITE_SUPABASE_URL=https://vddcajnbqomtjsjnibze.supabase.co
VITE_SUPABASE_ANON_KEY=<chave publishable do lion-crm-dev>
CRM_TEST_COMPANY_A=<id da Empresa Teste A>
CRM_TEST_COMPANY_B=<id da Empresa Teste B>          # segurança: isolamento entre empresas
CRM_TEST_ADMIN_B_EMAIL=... / CRM_TEST_ADMIN_B_PASSWORD=...
CRM_TEST_NO_MEMBER_EMAIL=... / CRM_TEST_NO_MEMBER_PASSWORD=...
CRM_TEST_INACTIVE_EMAIL=... / CRM_TEST_INACTIVE_PASSWORD=...
E2E_SCREENSHOTS=capturas   # opcional (pasta fora do Git)
```

Os testes que alteram a equipe ou as regras do funil restauram o estado original do dev no final.

Os usuários `crm.e2e.funil@example.com` (vendedor) e `crm.e2e.admin@example.com` (admin comercial) existem só no `lion-crm-dev`, na Empresa Teste A. Os registros criados levam o prefixo `[E2E]` e são arquivados no fim.
