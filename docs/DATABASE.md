# Banco de dados — schema `crm`

O Lion CRM usa o **mesmo projeto Supabase** do Lion Systems (identidade compartilhada) e guarda todos os dados comerciais no schema **`crm`**. O schema `public` (Lion Systems) e o `auth` não são alterados.

## Princípios

1. **Isolamento físico**: nenhuma FK, gatilho ou política do CRM fica em tabelas `public.*` ou `auth.*`. As referências a `companies` e `auth.users` são validadas por gatilho. Assim, o Lion Systems continua podendo excluir empresas/usuários sem ser bloqueado pelo CRM, e o histórico comercial é preservado.
2. **Isolamento lógico**: toda tabela tem `company_id` e RLS. FKs internas são compostas `(company_id, id)`, então nenhum registro aponta para outra empresa.
3. **Identidade única**: usuários são os do `auth.users`; nome/foto vêm de `public.profiles` (leitura). O CRM guarda só a associação comercial em `crm.members`.
4. **Histórico não se perde**: `crm.audit_log` é append-only e alimentado por gatilhos `SECURITY DEFINER`.
5. **Privilégio mínimo**: `anon` não acessa nada; `authenticated` só o que o RLS permite; funções de bootstrap só `service_role`.

## Tabelas

| Tabela | Conteúdo | Observações |
|---|---|---|
| `members` | `company_id`, `user_id`, `commercial_role` (`admin`/`seller`), `job_title`, `is_active` | Único por (empresa, usuário). Exige vínculo em `public.user_companies` |
| `pipeline_stages` | nome, posição, `stage_type` (`open`/`won`/`lost`), `stage_key`, cor, ativo | Nome único por empresa (sem diferenciar maiúsculas); `stage_key` estável nas 9 padrão (`lead_received` … `lost`) |
| `lead_sources` | nome, ativo | Nome único por empresa |
| `clients` | tipo (pf/pj), nome, CPF/CNPJ (só dígitos), telefones, e-mail, endereço, origem, observações, `archived_at` | CPF/CNPJ único por empresa entre não arquivados |
| `opportunities` | cliente, etapa, responsável, título, tipo de projeto, valor, origem, datas de movimento/ganho/perda, motivo de perda | `won_at`/`lost_at`/`last_movement_at`/`next_activity_at` mantidos por gatilho; perda exige motivo; etapa de destino precisa estar ativa |
| `activities` | tipo (ligação, WhatsApp, reunião, visita técnica, entrega de proposta, negociação, retorno, outro), vencimento, conclusão, responsável | Liga a oportunidade e/ou cliente |
| `notes` | texto, autor | Só o autor edita; só admin exclui |
| `audit_log` | entidade, ação, descrição, diferenças (`changes`), autor, data/hora | Somente leitura para usuários |
| `company_settings` | `company_id` (único), `stalled_days` (1 a 365, padrão 7), `proposal_stage_keys` (lista de `stage_key` de etapas abertas, padrão `proposal_drafting` e `proposal_sent`), `updated_by` | Fase 05. Uma linha por empresa, opcional: sem linha o app usa os padrões (D16). Gatilho valida as etapas contra o funil da própria empresa, remove duplicadas e grava `updated_by`. Auditada |

Datas: sempre `timestamptz` (UTC no banco; exibição em America/Fortaleza no app).

## Funções

| Função | Uso | Quem executa |
|---|---|---|
| `crm.active_company_ids()` | Empresas onde o usuário logado opera (membro comercial ativo + `user_companies` ativo + perfil liberado) | authenticated (usada no RLS) |
| `crm.is_company_member(uuid)` / `crm.is_company_admin(uuid)` | Checagens do RLS | authenticated |
| `crm.is_active_member(empresa, usuário)` | Valida responsáveis. Desde a migration 009 só responde `true` se quem chama for membro ativo da empresa (não dá para sondar outras empresas); `service_role` e SQL Editor (sem usuário) seguem funcionando | authenticated (DEFINER) |
| `crm.setup_company_defaults(uuid)` | Cria as 9 etapas e 7 origens padrão se ainda não existirem | admin comercial da empresa |
| `crm.bootstrap_admin(empresa, usuário)` | Cria/reativa o primeiro admin comercial | **somente service_role** (SQL Editor) |
| `crm.move_opportunity(oportunidade, etapa_destino, etapa_esperada, motivo_perda, observação)` | Move o card; recusa com `PT409` se a etapa atual não for a esperada; grava observação opcional na mesma transação | authenticated (INVOKER, RLS vale) |
| `crm.create_opportunity(empresa, cliente_id, cliente jsonb, oportunidade jsonb)` | Cria cliente (se novo) e oportunidade de forma atômica; etapa padrão = primeira aberta ativa | authenticated (INVOKER) |
| `crm.is_valid_cpf_cnpj(texto)` | Dígitos verificadores de CPF (11) ou CNPJ (14, numérico ou alfanumérico); recusa sequências repetidas | authenticated (IMMUTABLE) |
| `crm.find_client_duplicates(empresa, documento, telefone, whatsapp, email, nome, excluir_id)` | Até 10 clientes parecidos com os motivos (`document`, `phone`, `email`, `name`), arquivados incluídos | authenticated (INVOKER, RLS vale) |
| `crm.delete_client(cliente)` | Exclui cliente sem oportunidades (e as observações/atividades só dele); recusa com `PT409` se houver oportunidade | admin comercial (INVOKER) |
| `crm.company_directory(empresa)` | Membros da empresa com nome/foto/cargo do perfil (inclui inativos, marcados). **E-mail só para admin comercial** (vendedor recebe `NULL`, desde a migration 010) | authenticated; só devolve linhas a membro ativo da empresa (DEFINER) |
| `crm.list_company_members(empresa)` | Fase 05. Membros (ativos e inativos) com `member_id`, `user_id`, `full_name`, `email`, `commercial_role`, `job_title`, `is_active`, `has_access` (acesso de fato), datas. **E-mail só para admin** (vendedor recebe `NULL`) | membro ativo da empresa (DEFINER, sem abrir `public.profiles` ao app) |
| `crm.list_addable_users(empresa)` | Fase 05. Usuários com vínculo ativo em `user_companies`, perfil liberado e que ainda não são membros (`user_id`, `full_name`, `email`; até 500) | admin comercial (DEFINER); outro recebe `42501` |
| `crm.add_member(empresa, usuário, cargo_comercial, job_title)` | Fase 05. Inclui como `admin` ou `seller`; recusa já-membro (`23505`, dica `already_member`) e sem vínculo ativo (`23514`, dica `not_linked`) | admin comercial (DEFINER) |
| `crm.update_member(empresa, usuário, cargo_comercial, job_title)` | Fase 05. Edita cargo comercial e `job_title` (vazio limpa); `P0002` se não existir | admin comercial (INVOKER, RLS vale) |
| `crm.set_member_active(empresa, usuário, ativo)` | Fase 05. Ativa/desativa; `P0002` se não existir | admin comercial (INVOKER) |

## Políticas RLS (resumo)

| Tabela | Ler | Criar/editar | Excluir |
|---|---|---|---|
| members, pipeline_stages, lead_sources, company_settings | membro | admin | admin |
| clients, opportunities, activities | membro | membro | admin |
| notes | membro | membro (edita só as próprias) | admin |
| audit_log | membro | — (gatilho) | — |

**Regra do último administrador (migration 009).** O gatilho `members_protect_last_admin` impede desativar, rebaixar ou excluir o único administrador efetivo de uma empresa (efetivo = admin comercial ativo + vínculo ativo em `user_companies` + perfil não bloqueado/excluído). Erro `PT409`, dica `last_admin`. Vale para todos, inclusive `service_role` e SQL Editor; a recuperação é `crm.bootstrap_admin`. Uma trava (`pg_advisory_xact_lock` por empresa) evita que dois admins se desativem ao mesmo tempo.

Nenhuma política usa `USING (true)`. O super admin do Lion Systems **não** recebe acesso automático ao CRM.

## Migrations

| Arquivo | Conteúdo |
|---|---|
| `20261211160000_crm_schema_and_members.sql` | Schema, utilitários, `members`, funções de acesso, `bootstrap_admin` |
| `20261211160100_crm_catalogs.sql` | `pipeline_stages`, `lead_sources`, `setup_company_defaults` |
| `20261211160200_crm_core_tables.sql` | `clients`, `opportunities`, `activities`, `notes` e gatilhos |
| `20261211160300_crm_audit_log.sql` | `audit_log` e gatilhos de histórico |
| `20261211160400_crm_rls_and_grants.sql` | RLS e privilégios |
| `20261211200000_crm_pipeline_phase03.sql` | Fase 03: `stage_key`, regras de movimentação, histórico com nome das etapas (ignora colunas derivadas), `move_opportunity`, `create_opportunity`, `next_activity_at` por gatilho, `company_directory` |
| `20261211210000_crm_pipeline_hardening.sql` | Correções da revisão independente: datas de movimento/ganho/perda sempre do sistema, motivo de perda impossível de apagar por UPDATE direto, arquivada não muda de etapa |
| `20261211220000_crm_clients_phase04.sql` | Fase 04: CHECK do documento ampliado para o CNPJ alfanumérico, validação de CPF/CNPJ (gatilho `clients_validate`, também normaliza documento, nome e e-mail), `find_client_duplicates`, `delete_client`, índices de e-mail e data de cadastro |
| `20261211230000_crm_members_phase05.sql` | Fase 05: `company_settings`, regra do último admin, `list_company_members`, `list_addable_users`, `add_member`, `update_member`, `set_member_active`, `is_active_member` restrita à própria empresa, `tg_validate_member` (vínculo só exigido ao incluir/reativar) |
| `20261212000000_crm_directory_email_admin_only.sql` | Fase 05 (correção do QA): `company_directory` passa a entregar o e-mail só ao admin comercial (mesma assinatura e colunas); ordenação só por nome |

Estado no `lion-crm-dev`: migrations 001–010 aplicadas (001–008 em 11/12/2026; **009 e 010 aplicadas em 12/12/2026** pelo SQL Editor, `test:remote` 40/40). Produção: nenhuma.

## Testes

`npm.cmd run test:db` monta um Postgres em memória (PGlite), carrega uma simulação mínima do Supabase (papéis `anon`/`authenticated`/`service_role`, `auth.uid()`), o **SQL real do Lion Systems** (cópia conferida por SHA-256) e as migrations do CRM. Cobertura: os 8 cenários exigidos (acesso próprio, outra empresa, sem associação, leitura, escrita, inativos, autenticação, Lion Systems inalterado), além de histórico e validações. As garantias foram conferidas por mutação: abrir uma política (`USING (true)`) ou alterar uma tabela `public` faz os testes falharem.

Limite conhecido: o PGlite 0.6.3 é PostgreSQL compilado para WebAssembly, em versão diferente da usada pelo Supabase, e a plataforma (PostgREST, Auth) é simulada. Por isso existe também a homologação remota abaixo.

### Homologação remota (Supabase real de desenvolvimento)

`npm.cmd run test:remote` roda `supabase/tests/remote/crm-remote.spec.ts` contra o projeto **`lion-crm-dev`** pela API real (PostgREST + Auth), com login por e-mail e senha dos usuários de teste e **só a chave publishable**. O script recusa rodar se a URL não for a do projeto de dev (`CRM_DEV_PROJECT_REF`) ou se a chave for administrativa. Credenciais ficam em `.env.test.local` (ignorado pelo Git). Os registros criados levam a marca `rt-<timestamp>` e são excluídos ao final pelo admin de cada empresa (o `audit_log` mantém o histórico, por ser append-only).

Cobertura (40 testes, 9 da Fase 05): login real e senha errada, JWT `authenticated`, `anon` bloqueado no schema (`42501`), associação por empresa (`active_company_ids`), membros, etapas e permissões de admin, CRUD de clientes, CPF/CNPJ (formato, duplicidade na empresa, mesmo documento em outra empresa), troca de `company_id`, usuários sem associação e inativos, oportunidades (FK composta, responsável de outra empresa/inativo, movimentação de etapa com histórico e autor, `won_at`), atividades, notas, histórico somente leitura e isolado, e tabelas do Lion Systems inalteráveis pelo usuário do CRM.

## Ambiente de desenvolvimento (`lion-crm-dev`)

| Item | Valor |
|---|---|
| Projeto | `lion-crm-dev`, ref `vddcajnbqomtjsjnibze`, região São Paulo (`sa-east-1`), plano Free, PostgreSQL 17 |
| Organização | "jssseg2-8451's projects" (integrada pela Vercel), separada da produção |
| Base do Lion Systems | **Mínima**, por decisão do José (11/12): `supabase/dev/lion-systems-minimal-baseline.sql` cria só `public.companies`, `public.user_companies` e `public.profiles` (mesmas colunas do `init.sql`), `get_user_companies()` e um gatilho que cria o profile. A política `profiles USING (true)` do Lion Systems **não** foi reproduzida. Nunca aplicar esse arquivo em produção |
| Migrations | As 5 do CRM, aplicadas em ordem em 11/12/2026 |
| Catálogo | Conferido por impressão digital (md5) contra o PGlite: tabelas, colunas, constraints, índices, funções, gatilhos, políticas e grants idênticos (a única diferença é que o PG 19 do PGlite lista `NOT NULL` como constraint) |
| API | Schema `crm` em *Exposed schemas* |
| Auth | Site URL `http://localhost:3100`; Redirect URLs `http://localhost:3100/redefinir-senha` e as do ambiente de testes (`docs/DEPLOY-TESTES.md`) |
| Dados de teste | Empresas "Empresa Teste A (DEV)" e "Empresa Teste B (DEV)"; usuários admin A, vendedor A, admin B, sem associação e inativo (e-mails `crm.*@example.com`, senhas só em `.env.test.local`) |

## Aplicar em um ambiente real

**Produção exige autorização expressa do José Samuel.** Para qualquer ambiente:

1. Confirmar o projeto (`egwhcudzvuiymgeqxaph` é o de produção do Lion Systems).
2. Inspecionar: schemas existentes (`crm` não pode existir), extensões (`pgcrypto`), estrutura de `public.companies`, `public.user_companies` (`is_active`), `public.profiles` (`is_blocked`, `deleted_at`), políticas RLS e grants.
3. Comparar o banco real com `supabase/tests/fixtures/lion-systems-init.sql`; divergências nas colunas usadas acima bloqueiam a aplicação.
4. Fazer backup (Database → Backups) ou usar um branch.
5. Aplicar as migrations em ordem (SQL Editor ou `supabase db push` no ambiente de dev).
6. Em Settings → Data API, adicionar `crm` aos *Exposed schemas* (feito no `lion-crm-dev`).
7. Rodar o roteiro de verificação manual (dois usuários de empresas diferentes) e registrar o resultado.
8. Criar o primeiro admin: `select crm.bootstrap_admin('<company_id>', '<user_id>');` e, logado como ele, `select crm.setup_company_defaults('<company_id>');`.

Reverter (somente ambiente de dev): `drop schema crm cascade;` remove tudo do CRM sem tocar no Lion Systems.
