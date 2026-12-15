# Banco de dados — schema `crm`

O Lion CRM usa o **mesmo projeto Supabase** do Lion Systems (identidade compartilhada) e guarda todos os dados comerciais no schema **`crm`**. O schema `public` (Lion Systems) e o `auth` não são alterados.

## Princípios

1. **Isolamento físico**: nenhuma FK, gatilho ou política do CRM fica em tabelas `public.*` ou `auth.*`. As referências a `companies` e `auth.users` são validadas por gatilho. Assim, o Lion Systems continua podendo excluir empresas/usuários sem ser bloqueado pelo CRM, e o histórico comercial é preservado.
2. **Isolamento lógico**: toda tabela tem `company_id` e RLS. FKs internas são compostas `(company_id, id)`, então nenhum registro aponta para outra empresa.
3. **Identidade única**: usuários são os do `auth.users`. O CRM guarda em `crm.members` a associação comercial e o **nome do membro** (`full_name`, desde a Fase 05.1); a foto continua vindo de `public.profiles` (leitura). Nenhuma senha é gravada no `crm`.
4. **Histórico não se perde**: `crm.audit_log` é append-only e alimentado por gatilhos `SECURITY DEFINER`.
5. **Privilégio mínimo**: `anon` não acessa nada; `authenticated` só o que o RLS permite; funções de bootstrap só `service_role`.

## Tabelas

| Tabela | Conteúdo | Observações |
|---|---|---|
| `members` | `company_id`, `user_id`, `full_name`, `commercial_role` (`admin`/`manager`/`supervisor`/`seller`), `job_title`, `is_active`, `must_change_password` | Único por (empresa, usuário). Não exige vínculo em `public.user_companies` (Fase 05.1). Desde a migration 013, ninguém inclui por `INSERT` direto e `must_change_password` não é legível nem gravável pela API |
| `deleted_members` | `company_id`, `user_id`, cargo, quando, quem excluiu, quem recebeu | Migration 022. Sem nome nem e-mail. Interna: acesso só por funções |
| `member_accounts` | `user_id`, `company_id` que criou a conta, `password_fingerprint` | Fase 05.1. Interna: sem políticas e sem acesso para usuários logados. Marca as contas criadas pelo CRM. A impressão é um SHA-256 do hash do Auth, nunca a senha |
| `pipeline_stages` | nome, posição, `stage_type` (`open`/`won`/`lost`), `stage_key`, cor, ativo | `pipeline_id`; nome único por funil (sem diferenciar maiúsculas); `stage_key` estável nas 9 padrão (`lead_received` … `lost`) |
| `pipelines` | nome, posição, ativo, `is_sales` (funil "Vendas"), `stalled_days` (opcional), `sector_role_id` (papel do setor) | Fase 08a. Nome único por empresa; um só `is_sales`. Membro lê, só admin grava |
| `card_passages` | card, funil, etapa, responsável (pode ser vazio), entrada, último movimento, ganho/perda, motivo, `removed_at` | Fase 08.1. O card em cada funil. No máximo 1 ativa por card e funil. A do funil de origem espelha o card (gatilho) |
| `card_role_types` | nome, posição, ativo, `is_owner` | Fase 08.1. Lista de papéis da empresa. "Vendedor" (`is_owner`) é o dono do card |
| `card_roles` | card, papel, pessoa, quem atribuiu | Fase 08.1. 1 pessoa por papel em cada card |
| `pipeline_sequences` | funil de origem, coluna (vazio = qualquer ganho), funil de destino | Fase 08.1. Regras "ao chegar aqui, abrir lá" |
| `lead_sources` | nome, ativo | Nome único por empresa |
| `clients` | tipo (pf/pj), nome, CPF/CNPJ (só dígitos), telefones, e-mail, endereço, origem, observações, `archived_at` | CPF/CNPJ único por empresa entre não arquivados |
| `opportunities` | cliente, funil (`pipeline_id`), etapa, `origin_opportunity_id` (histórico da 08), `merged_into_id` (cópia unida), responsável (dono), título, tipo de projeto, valor, origem, datas de movimento/ganho/perda, motivo de perda | `won_at`/`lost_at`/`last_movement_at`/`next_activity_at` mantidos por gatilho; perda exige motivo; etapa de destino precisa estar ativa |
| `activities` | tipo (ligação, WhatsApp, reunião, visita técnica, entrega de proposta, negociação, retorno, outro), vencimento, conclusão, responsável | Liga a oportunidade e/ou cliente |
| `notes` | texto, autor | Só o autor edita; só admin exclui |
| `audit_log` | entidade, ação, descrição, diferenças (`changes`), autor, data/hora | Somente leitura para usuários |
| `company_settings` | `company_id` (único), `stalled_days` (1 a 365, padrão 7), `proposal_stage_keys` (lista de `stage_key` de etapas abertas, padrão `proposal_drafting` e `proposal_sent`), `updated_by` | Fase 05. Uma linha por empresa, opcional: sem linha o app usa os padrões (D16). Gatilho valida as etapas contra o funil da própria empresa, remove duplicadas e grava `updated_by`. Auditada |

Datas: sempre `timestamptz` (UTC no banco; exibição em America/Fortaleza no app).

## Funções

| Função | Uso | Quem executa |
|---|---|---|
| `crm.active_company_ids()` | Empresas onde o usuário logado opera: membro ativo, sem troca de senha pendente e conta não bloqueada/excluída (Fase 05.1: sem `user_companies`) | authenticated (usada no RLS) |
| `crm.is_company_member(uuid)` / `crm.is_company_admin(uuid)` / `crm.is_company_manager(uuid)` | Checagens do RLS (`manager` = gerente ou admin) | authenticated |
| `crm.has_role(empresa, cargos[])` / `crm.can_manage_role(empresa, cargo)` / `crm.sees_all(empresa)` | Fase 05.1. Cargo de quem chama; quem gerencia qual cargo (admin: todos; gerente: vendedor e supervisor); supervisor ou acima | authenticated |
| `crm.can_see_client` / `can_see_opportunity` / `can_see_activity` / `can_see_note` / `owns_client_deal` | Fase 05.1. Visibilidade por registro, usada nas políticas | authenticated (DEFINER) |
| `crm.is_active_member(empresa, usuário)` | Valida responsáveis. Desde a migration 009 só responde `true` se quem chama for membro ativo da empresa (não dá para sondar outras empresas); `service_role` e SQL Editor (sem usuário) seguem funcionando | authenticated (DEFINER) |
| `crm.setup_company_defaults(uuid)` | Cria as 9 etapas e 7 origens padrão se ainda não existirem | gerente ou admin da empresa |
| `crm.bootstrap_admin(empresa, usuário)` | Cria/reativa o primeiro admin comercial | **somente service_role** (SQL Editor) |
| `crm.move_opportunity(oportunidade, etapa_destino, etapa_esperada, motivo_perda, observação)` | Move o card; recusa com `PT409` se a etapa atual não for a esperada; grava observação opcional na mesma transação | authenticated (INVOKER, RLS vale) |
| `crm.create_opportunity(empresa, cliente_id, cliente jsonb, oportunidade jsonb)` | Cria cliente (se novo) e oportunidade de forma atômica; etapa padrão = primeira aberta ativa | authenticated (INVOKER) |
| `crm.is_valid_cpf_cnpj(texto)` | Dígitos verificadores de CPF (11) ou CNPJ (14, numérico ou alfanumérico); recusa sequências repetidas | authenticated (IMMUTABLE) |
| `crm.find_client_duplicates(empresa, documento, telefone, whatsapp, email, nome, excluir_id)` | Até 10 clientes parecidos com os motivos (`document`, `phone`, `email`, `name`), arquivados incluídos | authenticated (INVOKER, RLS vale) |
| `crm.delete_client(cliente)` | Exclui cliente sem oportunidades (e as observações/atividades só dele); recusa com `PT409` se houver oportunidade | admin comercial (INVOKER) |
| `crm.delete_member(membro, quem_recebe)` | Migration 022: exclui o membro de vez. Transfere negócios, passagens, papéis e tarefas abertas, grava `deleted_members` e apaga o login só se foi criado pelo CRM e não é usado em outro lugar (Lion Systems, outra empresa). Tudo ou nada. Recusas: `admin_only`, `self_delete`, `invalid_receiver`, `last_admin`, `member_not_found` | só admin (DEFINER) |
| `crm.company_directory(empresa)` | Membros da empresa com nome (de `crm.members`), foto e cargo (inclui inativos, marcados; excluídos vêm como "Membro excluído" com `is_deleted`). **E-mail só para admin comercial** (os demais recebem `NULL`) | authenticated; só devolve linhas a membro ativo da empresa (DEFINER) |
| `crm.report_overview(empresa, de, até, vendedor?, origem?, etapa?, funil?)` | Tela de Relatórios numa chamada: números de agora, do período, por vendedor e motivos de perda; sem funil = "Vendas" (junta `report_summary`, `report_sellers` e `report_loss_reasons`) | authenticated membro ativo; soma só o que o RLS deixa ver (INVOKER) |
| `crm.create_pipeline`, `rename_pipeline`, `reorder_pipelines`, `set_pipeline_active`, `delete_pipeline`; `create_stage`, `rename_stage`, `set_stage_color`, `reorder_stages`, `set_stage_active`, `delete_stage` | Fase 08a: administração dos funis e das colunas | authenticated; só admin da empresa |
| `crm.set_pipeline_stalled_days(funil, dias)` | "Dias para parada" do funil (nulo = padrão da empresa) | authenticated; gerente ou admin |
| `crm.enviar_para_outro_funil(card, funil, responsável?)` | Fase 08.1: abre uma **passagem no mesmo card** (repetir devolve a mesma e ignora o responsável informado). Devolve a passagem | dono, responsável de uma passagem ou gestão. Só a gestão escolhe o responsável (DEFINER) |
| `crm.set_card_role(card, papel, pessoa?)`, `crm.set_passage_responsible(passagem, pessoa?)`, `crm.remove_passage(passagem)` | Fase 08.1: quem ocupa cada papel, responsável de um funil, tirar o card de um funil | supervisor, gerente ou admin (DEFINER) |
| `crm.create_card_role`, `rename_card_role`, `set_card_role_active`, `set_pipeline_sector_role`, `create_sequence_rule`, `update_sequence_rule`, `delete_sequence_rule` | Fase 08.1: configuração de papéis, papel do setor e sequência entre funis | só admin (DEFINER) |
| `crm.card_timeline(card, tipos?, funil?)` | Fase 08.1: atividades, observações (`note`) e movimentações (`movement`) do card, da mais nova para a mais antiga | authenticated; o RLS vale (INVOKER) |
| `crm.countable_activity_ids(empresa, origem?, etapa?)` | Ids das atividades que valem, pelo negócio e cliente reais (arquivados ficam de fora); origem e etapa só pelo negócio que o responsável enxerga; só devolve as que quem chama pode ver | authenticated membro ativo (DEFINER) |
| `crm.countable_activities(empresa, origem?, etapa?)` | As mesmas, em linhas: é o que o Calendário e o CSV de atividades leem | authenticated membro ativo (INVOKER, com o RLS) |
| `crm.list_company_members(empresa)` | Membros (ativos e inativos): `member_id`, `user_id`, `full_name`, `email`, `commercial_role`, `job_title`, `is_active`, `has_access`, datas, `must_change_password`, `can_manage`, `can_reset_password`. E-mail e flag de senha só para quem pode gerenciar aquele cargo | membro ativo da empresa (DEFINER) |
| `crm.my_memberships()` | Fase 05.1. Vínculos do usuário logado com nome da empresa. Funciona com troca de senha pendente | authenticated (DEFINER) |
| `crm.complete_password_change()` | Fase 05.1. A própria pessoa limpa a flag depois de trocar a senha no Auth. `false` se não havia troca pendente; `PT409` `password_unchanged` se a senha é a mesma | authenticated (DEFINER) |
| `crm.prepare_member_account` / `register_member` / `prepare_password_reset` / `register_password_reset` | Fase 05.1. Passos da Edge Function `crm-members`. Recebem o autor já autenticado e aplicam as regras de cargo | **somente service_role** (DEFINER) |
| `crm.list_addable_users(empresa)` | Fase 05. Usuários com vínculo ativo em `user_companies`, perfil liberado e que ainda não são membros (`user_id`, `full_name`, `email`; até 500) | admin comercial (DEFINER); outro recebe `42501` |
| `crm.add_member(empresa, usuário, cargo_comercial, job_title)` | Inclui quem já tem vínculo ativo no Lion Systems; recusa já-membro (`23505`, `already_member`), sem vínculo (`23514`, `not_linked`) e cargo acima do permitido (`42501`, `role_not_allowed`). Conta nova ou só por e-mail: Edge Function | gerente ou admin (DEFINER) |
| `crm.update_member(empresa, usuário, cargo_comercial, job_title, full_name)` | Edita cargo comercial, `job_title` (vazio limpa) e nome (`NULL` mantém); `P0002` se não existir; `role_not_allowed` para gerente fora do alcance | gerente ou admin (DEFINER desde a 013; a regra de cargo é conferida na função) |
| `crm.set_member_active(empresa, usuário, ativo)` | Ativa/desativa; `P0002` se não existir; mesma regra de cargo | gerente ou admin (DEFINER desde a 013) |
| `crm.account_is_super_admin(usuário)` | Migration 013. Marca de super admin (Auth ou `profiles`) ou e-mail em `super_admin_emails`. Usada por `account_allows_reset` | **somente service_role** (DEFINER) |

## Políticas RLS (resumo, desde as migrations 012 e 013)

Vale sempre: só membro ativo, sem troca de senha pendente. "Próprio" para o vendedor: negócio e tarefa com `owner_id` dele; cliente cadastrado por ele (`created_by`) ou com negócio dele.

**Fase 08.1:** o vendedor também vê o card inteiro (negócio, passagens, papéis, atividades, observações, histórico e o cadastro do cliente, este só para leitura) quando tem um papel no card ou é responsável por uma passagem. Perdeu o papel, deixou de ver. Mover uma passagem: o responsável dela ou supervisor para cima. `card_passages`, `card_roles`, `card_role_types` e `pipeline_sequences` não aceitam gravação direta: só pelas funções.

| Tabela | Vendedor | Supervisor | Gerente | Administrador |
|---|---|---|---|---|
| clients | lê/cria/edita os próprios | lê/cria/edita todos | igual ao supervisor | tudo, exclui |
| opportunities, activities | lê/cria/edita as próprias | todas, troca o responsável | igual ao supervisor | tudo, exclui |
| notes | dos próprios registros (edita só as dele) | todas (edita só as dele) | igual ao supervisor | tudo, exclui |
| audit_log | só dos próprios registros | tudo | tudo | tudo |
| pipeline_stages, lead_sources, company_settings | lê | lê | lê e grava | lê e grava |
| members | lê | lê | edita vendedor e supervisor | edita todos; exclui só por `delete_member` |

- **Transferência**: só supervisor ou acima (`42501`, `transfer_not_allowed`). **Todas** as tarefas em aberto do negócio vão para o novo responsável (migration 013), também ao sair de "sem responsável". Se o negócio ficar sem responsável, as tarefas em aberto ficam sem responsável e só supervisor ou acima as vê. Concluídas não mudam.
- **Documento repetido**: se o CPF/CNPJ é de um cliente que o vendedor não enxerga, o erro é genérico (`23505`, `duplicate_document`), sem dados do outro cadastro.
- `created_by` do cliente não muda por usuário logado (é o que dá visibilidade).
- **Incluir membro só pelas funções** (`add_member` ou a Edge Function). `INSERT` direto em `members` dá `42501` para qualquer usuário logado (migration 013).
- **`must_change_password`** não sai em leitura direta de `members` nem no histórico. A própria pessoa usa `my_memberships()`; quem gerencia vê em `list_company_members()`. Por isso `select("*")` em `members` é recusado: peça as colunas pelo nome. **Coluna nova em `members` precisa entrar no `GRANT SELECT` por coluna** (ver a migration 013).

**Regra do último administrador.** O gatilho `members_protect_last_admin` impede desativar, rebaixar ou excluir o único administrador efetivo de uma empresa (efetivo = admin ativo + sem troca de senha pendente + conta não bloqueada/excluída). Erro `PT409`, dica `last_admin`. Vale para todos, inclusive `service_role` e SQL Editor; a recuperação é `crm.bootstrap_admin`. Uma trava (`pg_advisory_xact_lock` por empresa) evita que dois admins se desativem ao mesmo tempo.

Nenhuma política usa `USING (true)`. O super admin do Lion Systems **não** recebe acesso automático ao CRM.

## Edge Function `crm-members`

Código em `supabase/functions/crm-members/` (`handler.ts` com as regras, testável no Node; `index.ts` liga ao Supabase). Publicada **só no `lion-crm-dev`**. Usa `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`, que a plataforma injeta: nenhuma chave no repositório.

`POST /functions/v1/crm-members` com o token do usuário logado (`supabase.functions.invoke('crm-members', { body })`).

| Pedido | Resposta |
|---|---|
| `{ action: "create", companyId, email, fullName, role, jobTitle? }` | `{ status: "created", userId, memberId, temporaryPassword }` (conta nova) ou `{ status: "linked", userId, memberId }` (e-mail já tinha conta) |
| `{ action: "reset_password", memberId }` | `{ status: "reset", temporaryPassword }` |

Erros em `{ error: { code, message } }`: `invalid_request` (400; 405 se não for POST), `not_authenticated` (401), `forbidden` e `reserved_email` (403), `member_not_found` (404), `already_member`, `reset_not_allowed`, `member_inactive` e `email_not_confirmed` (409), `internal` (500).

- `email_not_confirmed` (ao criar): o e-mail já tem cadastro, mas nunca foi confirmado. Nada é vinculado; a pessoa confirma o e-mail e o pedido é refeito. A `message` já vem pronta em português.

- A senha provisória (16 caracteres) aparece **uma vez** na resposta. Não vai para log, histórico nem banco do CRM.
- Nova senha só para conta criada pelo CRM desta empresa, sem vínculo no Lion Systems, que não seja membro de outra (D33) e que não seja super admin do Lion Systems. Gerar uma nova encerra as sessões abertas da pessoa.
- `supabase/functions/` não entra no `tsc`/Vite; os testes importam o `handler.ts` (`supabase/tests/crm-members-function.test.ts`).
- No dev, a publicação foi feita pelo painel com "Verify JWT with legacy secret" ligado. Se o projeto migrar para as chaves de assinatura novas, desligue a opção (a função já confere o token).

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
| `20261212120000_crm_independent_members_phase051.sql` | Fase 05.1: 4 cargos, `full_name`, `must_change_password`, `member_accounts`, acesso sem `user_companies`, `my_memberships`, `complete_password_change`, funções da Edge Function, gestão de membros por cargo |
| `20261212120100_crm_rls_by_role_phase051.sql` | Fase 05.1: RLS por cargo em clientes, oportunidades, atividades, notas e histórico; transferência de negócio; documento repetido sem expor dados |
| `20261212180000_crm_qa_fixes_phase051.sql` | Correções do QA da 05.1: tarefas acompanham o negócio, super admin fora da senha provisória, sem `INSERT` direto em `members`, `must_change_password` fora da leitura direta e do histórico, conta não confirmada não é vinculada |
| `20261213090000_crm_activity_reopen_guard.sql` | Fase 06a.1: tarefa concluída de um negócio só é reaberta (ou movida de negócio) pelo dono atual do negócio ou supervisor para cima |
| `20261213150000_crm_date_ranges.sql` | Fase 06d: datas de 2000 a 2100 em `activities` (`due_at`, `completed_at`), `opportunities` (`next_activity_at`, `created_at`, `expected_close_date`), `notes.created_at` e `clients` (`created_at`, `updated_at`, `archived_at`); corrige antes o que estiver fora |
| `20261213150100_crm_done_activity_lock.sql` | Fase 06d: tarefa concluída de um negócio que passou não é alterada pelo antigo responsável (D38) |
| `20261214090000_crm_reports.sql` | Fase 07a: funções `crm.report_*` dos Relatórios, só leitura, com o RLS de quem chama (D39, D42). Aplicada só no dev |
| `20261214160000_crm_reports_same_for_everyone.sql` | Fase 07d (R1, D42): `crm.countable_activity_ids`, `crm.countable_activities` e nova `crm.report_tasks`, para o número de uma pessoa ser o mesmo visto por ela e pelo supervisor, no relatório, no Calendário e no CSV. Aplicada só no dev. Precisa estar no banco antes de publicar o app |
| `20261214200000_crm_pipelines.sql` | Fase 08a: vários funis (`crm.pipelines`), ligação entre cards, funções de administração e de envio, relatórios por funil. Aplicada só no dev. Atenção: o código de antes da 08a, ligado a este banco, mistura as colunas dos cinco funis. Precisa estar no banco antes de publicar o app |
| `20261214230000_crm_funis_qa_fixes.sql` | Fase 08c.1 (020): índice que impede o mesmo card duas vezes no mesmo funil de destino, travas contra pedidos simultâneos em colunas e nome de coluna sem espaços nas pontas. Aplicada só no dev |
| `20261215090000_crm_card_unico.sql` | Fase 08.1a (021): card único em vários funis (passagens, papéis, sequência, linha do tempo), visibilidade por papel, conversão das cópias em passagens, funis Financeiro e Pós-venda. Aplicada só no dev. **Não publicar em produção antes das telas da 08.1b** |
| `20261216090000_crm_excluir_membro.sql` | 022: excluir membro de vez, "Membro excluído" no diretório, `home_pipeline`/`card_is_in` só para quem vê o card. Único trecho que escreve fora do schema crm: apaga de `auth.users` o login criado pelo CRM |

Estado no `lion-crm-dev`: migrations 001–021 aplicadas (001–008 em 11/12/2026; 009 a 013 em 12/12/2026; 014 a 020 em 13 e 14/12/2026, pelo SQL Editor; 021 em 14/12/2026 pela API do Supabase, em 4 partes: `crm_card_unico_1_estrutura` a `_4_fecha_consulta_interna`). Produção: nenhuma.

A 013 não refaz o passado: tarefas que já tinham ficado com o vendedor antigo e linhas antigas do histórico não foram alteradas.

## Testes

`npm run test:db` monta um Postgres em memória (PGlite), carrega uma simulação mínima do Supabase (papéis `anon`/`authenticated`/`service_role`, `auth.uid()`), o **SQL real do Lion Systems** (cópia conferida por SHA-256) e as migrations do CRM. Cobertura: os 8 cenários exigidos (acesso próprio, outra empresa, sem associação, leitura, escrita, inativos, autenticação, Lion Systems inalterado), além de histórico e validações. As garantias foram conferidas por mutação: abrir uma política (`USING (true)`) ou alterar uma tabela `public` faz os testes falharem.

Limite conhecido: o PGlite 0.6.3 é PostgreSQL compilado para WebAssembly, em versão diferente da usada pelo Supabase, e a plataforma (PostgREST, Auth) é simulada. Por isso existe também a homologação remota abaixo.

### Homologação remota (Supabase real de desenvolvimento)

`npm run test:remote` roda `supabase/tests/remote/crm-remote.spec.ts` contra o projeto **`lion-crm-dev`** pela API real (PostgREST + Auth), com login por e-mail e senha dos usuários de teste e **só a chave publishable**. O script recusa rodar se a URL não for a do projeto de dev (`CRM_DEV_PROJECT_REF`) ou se a chave for administrativa. Credenciais ficam em `.env.test.local` (ignorado pelo Git). Os registros criados levam a marca `rt-<timestamp>` e são excluídos ao final pelo admin de cada empresa (o `audit_log` mantém o histórico, por ser append-only).

Cobertura (45 testes): login real e senha errada, JWT `authenticated`, `anon` bloqueado no schema (`42501`), associação por empresa (`active_company_ids`), membros, etapas e permissões, CRUD de clientes, CPF/CNPJ (formato, duplicidade na empresa, mesmo documento em outra empresa), troca de `company_id`, usuários sem associação e inativos, oportunidades (FK composta, responsável de outra empresa/inativo, movimentação de etapa com histórico e autor, `won_at`), atividades, notas, histórico somente leitura e isolado, tabelas do Lion Systems inalteráveis pelo usuário do CRM e, da Fase 05.1, visibilidade do vendedor, documento repetido, transferência, funções de senha e recusas da Edge Function (não cria contas). O teste desativa no CRM, só durante a execução, os usuários "sem associação" e "inativo" se estiverem ativos, e restaura no final.

## Ambiente de desenvolvimento (`lion-crm-dev`)

| Item | Valor |
|---|---|
| Projeto | `lion-crm-dev`, ref `vddcajnbqomtjsjnibze`, região São Paulo (`sa-east-1`), plano Free, PostgreSQL 17 |
| Organização | "jssseg2-8451's projects" (integrada pela Vercel), separada da produção |
| Base do Lion Systems | **Mínima**, por decisão do José (11/12): `supabase/dev/lion-systems-minimal-baseline.sql` cria só `public.companies`, `public.user_companies` e `public.profiles` (mesmas colunas do `init.sql`), `get_user_companies()` e um gatilho que cria o profile. A política `profiles USING (true)` do Lion Systems **não** foi reproduzida. Nunca aplicar esse arquivo em produção |
| Migrations | 001–013 do CRM (ver "Migrations"). Edge Function `crm-members` publicada |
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
5. Aplicar as migrations em ordem (SQL Editor ou `supabase db push` no ambiente de dev). Depois publicar a Edge Function `crm-members`.
6. Em Settings → Data API, adicionar `crm` aos *Exposed schemas* (feito no `lion-crm-dev`).
7. Rodar o roteiro de verificação manual (dois usuários de empresas diferentes) e registrar o resultado.
8. Criar o primeiro admin: `select crm.bootstrap_admin('<company_id>', '<user_id>');` e, logado como ele, `select crm.setup_company_defaults('<company_id>');`.

Reverter (somente ambiente de dev): `drop schema crm cascade;` remove tudo do CRM sem tocar no Lion Systems.
