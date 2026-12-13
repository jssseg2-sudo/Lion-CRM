# Membros

| | |
|---|---|
| Módulo | `members` |
| Entrega | Fase 05 e 05.1 |
| Rota | `/membros` |
| Status | **Disponível** (Fase 05). **Fase 05.1 em andamento**: banco, Edge Function e serviços prontos no `lion-crm-dev`; faltam as telas, o E2E e o QA. Produção depende de autorização. |

## Objetivo

Gerenciar quem usa o CRM e com qual cargo comercial, sem duplicar a identidade dos usuários.

## Funcionalidades

- **Lista da equipe**: tabela no computador, cartões no celular (sem rolagem horizontal). Ativos primeiro, depois inativos. Mostra nome, "Você", cargo comercial, cargo, situação e, só para administrador, o e-mail.
- **Resumo** com as contagens reais (`summarizeMembers`): ativos, administradores, vendedores, inativos. Aviso quando há membros ativos sem vínculo no Lion Systems.
- **Incluir membro** (só admin): escolhe entre quem tem vínculo ativo na empresa e ainda não é membro (`fetchAddableUsers`), define cargo comercial (Administrador ou Vendedor) e cargo (até 120 caracteres).
- **Editar** cargo comercial e cargo (só admin).
- **Desativar e reativar** com confirmação (só admin).
- **Último administrador**: o botão "Desativar" fica desabilitado e o seletor de cargo comercial travado, com explicação na tela (`wouldRemoveLastAdmin`). Se o banco recusar mesmo assim (`isLastAdmin`, `isAlreadyMember`, `isNotLinked`), a mensagem em português aparece dentro da janela aberta.
- **Selo "Sem vínculo no Lion Systems"** quando `has_access = false` (a pessoa perdeu o vínculo com a empresa e não entra no CRM). Ela ainda pode ser desativada.
- **Vendedor** vê a lista em modo leitura: sem botões de gestão e sem e-mails (o banco já entrega `email = NULL` para ele).
- Atalho para **Regras do funil** (só admin), que fica em `/funil/configuracoes` (ver [SALES-PIPELINE.md](SALES-PIPELINE.md)).
- Responsáveis das oportunidades continuam vindo de `company_directory` (decisão do Arquiteto, Fase 05); depois de qualquer mudança aqui a lista de responsáveis do funil é recarregada.

## Fase 05.1: membros independentes (backend)

- Quatro cargos: vendedor, supervisor, gerente e administrador. Permissões no banco (ver [DATABASE.md](../DATABASE.md)).
- Criar membro por e-mail: `createMember` devolve `created` (com senha provisória, mostrar uma vez e não guardar) ou `linked` (a conta já existia).
- Nova senha provisória: `resetMemberPassword`, só quando `can_reset_password` for verdadeiro.
- Primeiro acesso: com `must_change_password`, mostrar "Troque sua senha" e usar `changeProvisionalPassword(nova)`. Até lá os dados vêm vazios.
- Apoio para as telas em `domain/members.ts`: `canManageMembers`, `assignableRoles`, `seesAllRecords`, `canConfigureFunnel`, `roleLabel`, `validateNewMember`, `validateNewPassword`.
- **Falta nas telas**: elas ainda testam `commercial_role === "admin"` (funil, regras do funil, membros) e o resumo só conta administradores e vendedores.

A descrição de telas acima é a da Fase 05.

## Regras de negócio

- E-mail vem de `auth.users` e foto de `public.profiles`; o **nome** do membro fica em `crm.members`
- Não precisa de vínculo em `public.user_companies`: conta nova ou existente entra como membro
- Cargo do Lion Systems **não** concede cargo comercial (mapeamento explícito, ver `src/core/shared/roles.ts`)
- Membro inativo, troca de senha pendente ou perfil bloqueado/excluído = sem acesso (RLS)
- Primeiro admin criado por `crm.bootstrap_admin` (service_role)
- Sem matriz de permissões nesta fase

## Estrutura de dados

`crm.members`: empresa, usuário, nome, `commercial_role`, cargo (`job_title`), ativo, `must_change_password`, criado por, datas. `crm.member_accounts`: contas criadas pelo CRM. Detalhes em [DATABASE.md](../DATABASE.md).

## Organização do código

```
src/modules/members/
├── module.ts                         manifesto (status available)
├── index.ts                          API pública (MembersPage, roleLabel, tipos)
├── types.ts                          tipos das funções do banco
├── domain/members.ts                 regras puras (cargo, último admin, resumo)
├── services/members-service.ts       funções do banco e da Edge Function crm-members
├── hooks/use-members.ts              React Query + mensagens de erro em português
├── components/
│   ├── members-summary.tsx           contagens da equipe
│   ├── add-member-dialog.tsx         incluir membro
│   ├── edit-member-dialog.tsx        editar cargo comercial e cargo
│   └── member-status-dialog.tsx      confirmar desativar/reativar
└── pages/members-page.tsx            tela /membros (tabela, cartões, ações)
```

Componentes do design system usados: `Card`, `Badge`, `Avatar`, `Button`, `Dialog`, `Table`, `Input/Select/FormField`, `EmptyState/ErrorState/Skeleton`.

## Rotas

`/membros`

## Integrações

Lê `public.profiles` e `public.user_companies` (somente leitura). Edge Function `crm-members` (`supabase/functions/`).

## Dependências

Supabase Auth compartilhado com o Lion Systems. O usuário **não** precisa existir no Lion Systems.

## Funcionalidades futuras

- Matriz de permissões (além dos 4 cargos)
- Metas por vendedor (registradas no [FUTURE.md](../../FUTURE.md))

## Testes

- Banco: `supabase/tests/` (isolamento, vendedor sem gestão, último admin) e `test:remote` no dev.
- Fase 05.1: `supabase/tests/crm-roles.test.ts` (negativos por cargo) e `crm-members-function.test.ts` (função com Auth falso).
- Domínio: `tests/` e `supabase/tests/members-domain.test.ts` (cargos, último admin, resumo).
- Navegação: `tests/navigation.test.ts` (módulo disponível, rota `/membros`).
- Tela conferida em navegador contra o dev em 11/12/2026 (ver histórico).

## Pendências

- Fase 05.1: telas (Frontend) e E2E dos 4 cargos (QA). Os E2E atuais supõem que "inativo" é o vínculo inativo no Lion Systems, o que não vale mais.
- Regra do último administrador conferida no banco; na tela a prévia depende de haver um só administrador efetivo.

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-11 | Fase 05 (Frontend): tela `/membros` com lista (tabela/cartões), resumo, incluir, editar, ativar/desativar com confirmação, regra do último administrador e selo de falta de vínculo; vendedor em modo leitura. Conferida no navegador contra o dev em claro, escuro e celular (375 px) como administrador. |
| 2026-12-12 | Fase 05.1 (Backend): membros independentes, 4 cargos no RLS, senha provisória e Edge Function `crm-members`. Migrations 011 e 012 no dev. |
