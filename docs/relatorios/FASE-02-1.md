---
tipo: relatorio
projeto: Lion CRM
fase: 02.1 - Homologação do Supabase real
data: 2026-12-11
status: concluída em desenvolvimento — produção não tocada
---

# Fase 02.1 — Homologação do Supabase real

A fase foi feita **só no projeto de desenvolvimento** `lion-crm-dev`. Nenhuma migration, configuração ou dado do banco de produção (`egwhcudzvuiymgeqxaph`) foi alterado, e nada do Lion Systems mudou. Nenhuma `service_role` foi usada. Nenhuma senha ou chave secreta aparece neste relatório.

## 1. Histórico

| Quando (Fortaleza) | O quê |
|---|---|
| 11/12, 13h20 | Diagnóstico: não havia ambiente de desenvolvimento. Fase interrompida e opções apresentadas (A: projeto gratuito separado; B: branch; C: Docker local) |
| 11/12, 13h32 | José escolheu a opção A (projeto gratuito `lion-crm-dev`) |
| 11/12, 13h33 | A pedido do José, projeto criado pelo conector na organização que o conector enxerga ("jssseg2-8451's projects", integrada pela Vercel): plano Free, São Paulo, custo zero |
| 11/12, 13h38 | O envio do `init.sql` completo do Lion Systems pediu confirmação (o script tem `DROP`) e foi cancelado sem executar nada. José escolheu **aplicar só o mínimo do Lion Systems** + as migrations do CRM |
| 11/12, 13h40–13h44 | Base mínima e as 5 migrations aplicadas; catálogo conferido; empresas e usuários de teste criados |
| 11/12, tarde | José expôs o schema `crm`, configurou as URLs do Auth e testou o login no ambiente de testes (https://crm-teste.lionengenharia.com.br) |
| 11/12, 17h16 | Homologação remota pela API: 31/31 aprovados |

## 2. O que foi aplicado no `lion-crm-dev`

| Ordem | Migration | Resultado |
|---|---|---|
| 0 | `dev_lion_systems_minimal_baseline` (arquivo `supabase/dev/lion-systems-minimal-baseline.sql`): `public.companies`, `public.user_companies`, `public.profiles` com as mesmas colunas do `init.sql`, `get_user_companies()` e gatilho que cria o profile. Sem a política `profiles USING (true)` | ok |
| 1 | `20261211160000_crm_schema_and_members.sql` | ok |
| 2 | `20261211160100_crm_catalogs.sql` | ok |
| 3 | `20261211160200_crm_core_tables.sql` | ok |
| 4 | `20261211160300_crm_audit_log.sql` | ok |
| 5 | `20261211160400_crm_rls_and_grants.sql` | ok |

Antes de aplicar no Supabase, a mesma sequência (base mínima + 5 migrations) foi executada no PGlite sem erros.

## 3. Verificação do catálogo

Comparei uma impressão digital (md5) de cada grupo de objetos do schema `crm` no Supabase (PostgreSQL 17.12) com a do PGlite:

| Grupo | Quantidade | Igual ao PGlite |
|---|---|---|
| Tabelas (com RLS ligada) | 8 | sim |
| Colunas (tipo, nulidade, padrão) | 93 | sim |
| Constraints (PK, FK compostas, UNIQUE, CHECK) | 44 | sim (*) |
| Índices | 32 | sim |
| Funções (corpo, SECURITY DEFINER, `search_path`) | 14 | sim |
| Gatilhos | 29 | sim |
| Políticas RLS | 25 | sim |
| Grants de tabela | 85 | sim |
| Funções executáveis por `authenticated` | 5 (`active_company_ids`, `is_company_member`, `is_company_admin`, `is_active_member`, `setup_company_defaults`) | sim |
| Funções executáveis por `anon` / uso do schema por `anon` | 0 / não | sim |

(*) O PGlite (PostgreSQL 19) também lista os 54 `NOT NULL` como constraints; sem eles, os 44 conferem.

## 4. Usuários e empresas de teste

Empresas "Empresa Teste A (DEV)" e "Empresa Teste B (DEV)", cada uma com as 9 etapas e as 7 origens padrão.

| Usuário | Lion Systems (`user_companies`) | CRM (`crm.members`) |
|---|---|---|
| Admin A | admin na A | admin na A |
| Vendedor A | technician na A | seller na A |
| Admin B | admin na B | admin na B |
| Sem associação | viewer na A | nenhum |
| Inativo | viewer na A | seller na A, `is_active = false` |

E-mails `crm.*@example.com`. As senhas estão só em `C:\Projetos\Lion-CRM\.env.test.local` (fora do Git).

## 5. Testes reais pela API (`npm.cmd run test:remote`)

31 testes, **31 aprovados, 0 falhas** (17,7 s). Login real por e-mail e senha, chave publishable, PKCE.

| Área | O que foi provado |
|---|---|
| Autenticação | Senha errada recusada; sessão com JWT `role=authenticated` e `sub` correto; `getUser` validado no servidor |
| Anônimo | `anon` recebe `42501 permission denied for schema crm` |
| Associação | `active_company_ids` devolve só a empresa de cada um; sem associação e inativo recebem lista vazia |
| Leitura | Admin A vê só membros e etapas da A; admin B só da B |
| Inserção | Vendedor A cria cliente, oportunidade, atividade e nota na A; inserir na B é recusado (`42501`) |
| Atualização | Vendedor A edita cliente da A; admin B não altera nada da A; trocar `company_id` é recusado; nota só o autor edita |
| Exclusão | Vendedor não exclui; admin exclui só na própria empresa |
| Isolamento | Admin B não lê, não altera e não exclui cliente, atividade ou histórico da A |
| CPF/CNPJ | Formato com máscara recusado (`23514`); CPF duplicado na mesma empresa recusado (`23505`); mesmo CPF em outra empresa aceito; CNPJ de 14 dígitos aceito |
| Oportunidades | Cliente de outra empresa recusado (FK composta, `23503`); responsável de outra empresa ou inativo recusado; etapa de outra empresa recusada |
| Movimentação e histórico | Mudar de etapa grava `stage_changed` com "Etapa alterada de "Lead recebido" para "Primeiro contato"" e o autor; etapa de ganho preenche `won_at`; histórico não aceita inserção nem exclusão pelo usuário |
| Catálogos e funções | Vendedor não altera o funil nem cria membros; admin B não roda `setup_company_defaults` na A; `bootstrap_admin` não é executável por usuário logado |
| Lion Systems | Usuário do CRM não altera `public.companies` |

Os registros de teste foram excluídos ao final; ficaram apenas as linhas do `audit_log` (append-only, por projeto).

Testes locais no PC após atualizar a `main` (com o visual base): `npm.cmd test` 55/55 aprovados e `npm.cmd run build` sem erros.

## 6. Frontend

- `.env.local` no PC aponta para o `lion-crm-dev` com a chave **publishable** (nunca `service_role`; o app recusa chave administrativa).
- O José testou o login no ambiente de testes https://crm-teste.lionengenharia.com.br, que usa o mesmo projeto de dev, e confirmou que funcionou.
- Cliente com PKCE, `storageKey` `lion-crm-auth`, schema `crm` exposto, associação da empresa pela tabela `crm.members`, dados reais (sem dados fictícios).

## 7. Segurança e achados

- **Security Advisor do dev:** no schema `crm`, só avisos esperados (funções `SECURITY DEFINER` executáveis por `authenticated`, que são justamente as checagens de acesso usadas pelo RLS). Nada executável por `anon`. Os avisos em `public` vêm da base mínima do Lion Systems.
- **Achado (baixo risco):** `crm.is_active_member(empresa, usuário)` responde verdadeiro/falso para qualquer empresa. Um usuário logado poderia descobrir se outra pessoa é membro de outra empresa, sem acessar dados. Correção proposta em nova migration antes da produção (registrado no `FUTURE.md`).
- **Auth do dev:** proteção contra senhas vazadas desligada (aviso do Advisor). Avaliar também na produção.

## 8. Limitações (o que não foi possível provar aqui)

| Item | Motivo | Situação |
|---|---|---|
| Vínculo do Lion Systems desativado e perfil bloqueado cortando o acesso, no Supabase real | Exige alterar `public.user_companies`/`profiles` como administrador; o conector exige confirmação manual para SQL de alteração e a cancelou automaticamente | Coberto pelos testes PGlite (`npm.cmd run test:db`); pendente no remoto |
| Recuperação de senha por e-mail | Usuários de teste em `example.com` não têm caixa de entrada; o plano Free envia poucos e-mails por hora | Telas e redirect configurados; falta um teste com e-mail real |
| Comparação com a produção | O conector não enxerga o projeto de produção | Continua bloqueado (acesso de leitura) |

## 9. Critério de conclusão

| Critério | Situação |
|---|---|
| Migrations aplicadas em dev | ✅ |
| Login real funcionando | ✅ (API e ambiente de testes) |
| Schema acessível pela API | ✅ |
| RLS validada | ✅ 31/31 remoto + testes PGlite |
| Isolamento entre empresas comprovado | ✅ |
| Nenhuma alteração em produção | ✅ |
| Testes aprovados | ✅ 31/31 remoto, 55/55 local, build ok |
| Documentação atualizada | ✅ DATABASE, INTEGRATIONS, DEVELOPMENT-RULES, CHANGELOG, FUTURE, este relatório e a nota do Cérebro |

**A Fase 03 (Funil Kanban) não foi iniciada e aguarda autorização.**
