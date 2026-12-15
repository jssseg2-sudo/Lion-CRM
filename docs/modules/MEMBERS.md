# Membros

| | |
|---|---|
| Módulo | `members` |
| Entrega | Fase 05 e 05.1 |
| Rota | `/membros` |
| Status | **Disponível** (Fase 05). **Fase 05.1**: banco, Edge Function, serviços e telas prontos no `lion-crm-dev`; faltam o E2E dos 4 cargos e o QA. Produção depende de autorização. |

## Objetivo

Gerenciar quem usa o CRM e com qual cargo comercial, sem duplicar a identidade dos usuários.

## Funcionalidades

- **Lista da equipe**: tabela em telas largas, cartões no celular e no tablet (sem rolagem horizontal a 360 px). Só os ativos por padrão; **Mostrar inativos (N)** acrescenta os desativados, depois dos ativos (aparece só quando há algum). Mostra nome, "Você", cargo comercial, cargo/função, situação e o e-mail quando o banco entrega (só para quem pode gerenciar aquele cargo).
- **Resumo** com as contagens reais (`summarizeMembers`): ativos, administradores, gerentes, supervisores, vendedores e inativos.
- **Novo membro** (gerente e administrador): nome, e-mail, cargo comercial (só os de `assignableRoles`) e cargo/função. O resultado `created` mostra a **senha provisória uma única vez**, com botão copiar; o resultado `linked` avisa que a pessoa entra com a senha que já usa.
- **Editar** nome, cargo comercial e cargo/função; **desativar e reativar** com confirmação; **Gerar nova senha provisória** com confirmação. Cada botão aparece só se o banco permitir (`can_manage`, `can_reset_password`).
- **Excluir de vez** (só administrador, em membros ativos ou inativos, nunca na própria linha): escolhe quem recebe os negócios, avisa que não dá para desfazer e mostra as recusas do banco em português (ver abaixo).
- **Selos**: "Aguarda 1º acesso" (`must_change_password`) e "Conta bloqueada" (`has_access = false`). Contas que também são do Lion Systems mostram "Senha trocada pelo Lion Systems".
- **Último administrador**: "Desativar" desabilitado e cargo travado, com explicação na tela.
- **Vendedor e supervisor** veem a lista em modo leitura.
- **Troque sua senha** (primeiro acesso e depois de nova senha provisória): ocupa o app inteiro até a troca, valida com `validateNewPassword` e tem "Sair".
- Atalho para **Regras do funil** (gerente e administrador), em `/funil/configuracoes` (ver [SALES-PIPELINE.md](SALES-PIPELINE.md)).
- Responsáveis das oportunidades continuam vindo de `company_directory`; depois de qualquer mudança aqui a lista é recarregada.

### A senha provisória na tela

Criar membro e gerar senha **não usam `useMutation`** (o React Query guardaria a resposta no cache). A senha fica só no estado da janela aberta, que é desmontada ao fechar; não vai para cache, armazenamento do navegador, console ou URL. Com a senha na tela, toque fora, Esc e "X" não fecham a janela: só o botão "Já anotei, fechar".

## Fase 05.1: membros independentes (backend)

- Quatro cargos: vendedor, supervisor, gerente e administrador. Permissões no banco (ver [DATABASE.md](../DATABASE.md)).
- Criar membro por e-mail: `createMember` devolve `created` (com senha provisória, mostrar uma vez e não guardar) ou `linked` (a conta já existia).
- Nova senha provisória: `resetMemberPassword`, só quando `can_reset_password` for verdadeiro.
- Primeiro acesso: com `must_change_password`, mostrar "Troque sua senha" e usar `changeProvisionalPassword(nova)`. Até lá os dados vêm vazios.
- Apoio para as telas em `domain/members.ts`: `canManageMembers`, `assignableRoles`, `seesAllRecords`, `canConfigureFunnel`, `roleLabel`, `validateNewMember`, `validateNewPassword`.
## Correções do QA da 05.1 (backend, migration 013)

- Ao trocar o responsável de um negócio, todas as tarefas abertas vão junto; sem responsável, só supervisor ou acima as vê.
- Nova senha provisória recusa super admin do Lion Systems (`reset_not_allowed`).
- Incluir membro só pelas funções; `INSERT` direto em `members` é recusado.
- `members.must_change_password` não é legível por leitura direta: usar `my_memberships()` ou `list_company_members()`, e pedir as colunas pelo nome.
- Conta com e-mail nunca confirmado não é vinculada: erro `email_not_confirmed` (409).

Na tela, `email_not_confirmed` tem texto próprio em `FUNCTION_ERROR_MESSAGES` (`hooks/member-messages.ts`).

## Excluir membro de vez (migration 022)

Na tela, `delete-member-dialog.tsx`: só lista para receber quem está ativo, com acesso e não é a própria pessoa excluída (`receiverOptions`). O botão **Excluir de vez** fica desabilitado até a escolha.

Só o administrador. Serviço `deleteMember(memberId, transferToUserId)` ou hook `useDeleteMember()`; devolve quantos negócios, passagens, papéis e tarefas passaram e `loginDeleted`.

- Passam para quem recebe (membro ativo da empresa): negócios (inclusive ganhos, perdidos e arquivados), passagens, papéis do card e atividades não concluídas.
- Ficam como estão: atividades concluídas, observações e movimentações. O nome vira "Membro excluído" (`company_directory`, com `is_deleted = true`).
- Listas de escolha de pessoa devem ignorar quem tem `is_deleted`.
- O login só é apagado se a conta foi criada pelo CRM e não é usada em outra empresa nem no Lion Systems.
- Recusas (`hint`): `admin_only`, `self_delete`, `invalid_receiver`, `last_admin`, `member_not_found`.
- Clientes que a pessoa cadastrou sem nenhum negócio continuam cadastrados, visíveis para supervisor para cima.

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
├── index.ts                          API pública (páginas, regras de cargo, tipos)
├── types.ts                          tipos das funções do banco
├── domain/members.ts                 regras puras (cargo, último admin, resumo)
├── services/members-service.ts       funções do banco e da Edge Function crm-members
├── hooks/use-members.ts              React Query; criar e gerar senha fora do cache
├── hooks/member-messages.ts          mensagens de erro em português (puro)
├── components/
│   ├── members-summary.tsx           contagens da equipe
│   ├── new-member-dialog.tsx         novo membro
│   ├── temporary-password.tsx        senha provisória (uma vez, com copiar)
│   ├── reset-password-dialog.tsx     gerar nova senha provisória
│   ├── edit-member-dialog.tsx        editar nome, cargo comercial e cargo/função
│   ├── role-hints.ts                 o que cada cargo faz
│   ├── member-status-dialog.tsx      confirmar desativar/reativar
│   └── delete-member-dialog.tsx      excluir de vez, com quem recebe os negócios
└── pages/
    ├── members-page.tsx              tela /membros (tabela, cartões, ações)
    └── first-access-page.tsx         "Troque sua senha" (usada pelo RequireAuth)
```

Componentes do design system usados: `Card`, `Badge`, `Avatar`, `Button`, `Dialog`, `Table`, `Input/Select/FormField`, `EmptyState/ErrorState/Skeleton`.

## Rotas

`/membros`

## Integrações

Lê `public.profiles` e `public.user_companies` (somente leitura). `delete_member` apaga de `auth.users` o login criado pelo CRM. Edge Function `crm-members` (`supabase/functions/`).

## Dependências

Supabase Auth compartilhado com o Lion Systems. O usuário **não** precisa existir no Lion Systems.

## Funcionalidades futuras

- Matriz de permissões (além dos 4 cargos)
- Metas por vendedor (registradas no [FUTURE.md](../../FUTURE.md))

## Testes

- Banco: `supabase/tests/` (isolamento, vendedor sem gestão, último admin) e `test:remote` no dev.
- Fase 05.1: `supabase/tests/crm-roles.test.ts` (negativos por cargo) e `crm-members-function.test.ts` (função com Auth falso).
- Domínio: `tests/` e `supabase/tests/members-domain.test.ts` (cargos, último admin, resumo).
- E2E da exclusão: `tests/e2e/excluir-membro.e2e.ts` (cargo, inativos, 360 px, recusa, transferência conferida no banco, “Membro excluído” no histórico e fora dos seletores).
- Navegação: `tests/navigation.test.ts` (módulo disponível, rota `/membros`).
- Tela conferida em navegador contra o dev em 11/12/2026 (ver histórico).

## Pendências

- Fase 05.1: E2E dos 4 cargos (QA). Os E2E atuais usam o botão "Incluir membro" e o seletor de responsável, que mudaram, e supõem que "inativo" é o vínculo inativo no Lion Systems.
- `add_member` e `list_addable_users` continuam no serviço, sem tela que os use.
- Regra do último administrador conferida no banco; na tela a prévia depende de haver um só administrador efetivo.

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-11 | Fase 05 (Frontend): tela `/membros` com lista (tabela/cartões), resumo, incluir, editar, ativar/desativar com confirmação, regra do último administrador e selo de falta de vínculo; vendedor em modo leitura. Conferida no navegador contra o dev em claro, escuro e celular (375 px) como administrador. |
| 2026-12-12 | Fase 05.1 (Backend): membros independentes, 4 cargos no RLS, senha provisória e Edge Function `crm-members`. Migrations 011 e 012 no dev. |
| 2026-12-12 | Fase 05.1 (Frontend): novo membro com senha provisória, nova senha, edição do nome, 4 cargos no resumo, tela "Troque sua senha" e telas respeitando o cargo. Conferida no dev em desktop e 360 px, claro e escuro. |
| 2026-12-12 | Fase 05.1 (Backend): correções do QA (M1, B3 a B6). Migration 013 e função `crm-members` republicada, só no dev. |
| 2026-12-14 | Excluir membro de vez (Backend): migration 022 (`delete_member`, `deleted_members`), serviço e hook. Testes em `supabase/tests/crm-excluir-membro.test.ts`. |
| 2026-12-14 | Excluir membro de vez (Frontend): botão e diálogo na tela `/membros`, “Mostrar inativos” desligado por padrão e excluídos fora do filtro Responsável do funil. |
