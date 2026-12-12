# Membros

| | |
|---|---|
| Módulo | `members` |
| Entrega | Fase 05 |
| Rota | `/membros` |
| Status | **Disponível** (Fase 05, 11/12/2026). Telas integradas às funções do banco (migration 009, aplicada no `lion-crm-dev`). Produção depende de autorização. |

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

## Regras de negócio

- Identidade (nome, e-mail, telefone, foto) vem de `auth.users`/`public.profiles` — não é copiada
- Só pode ser membro quem tem vínculo com a empresa em `public.user_companies`
- Cargo do Lion Systems **não** concede cargo comercial (mapeamento explícito, ver `src/core/shared/roles.ts`)
- Membro inativo, vínculo inativo ou perfil bloqueado = sem acesso (RLS)
- Primeiro admin criado por `crm.bootstrap_admin` (service_role)
- Sem matriz de permissões nesta fase

## Estrutura de dados

`crm.members`: empresa, usuário, `commercial_role`, cargo (`job_title`), ativo, criado por, datas. Detalhes em [DATABASE.md](../DATABASE.md).

## Organização do código

```
src/modules/members/
├── module.ts                         manifesto (status available)
├── index.ts                          API pública (MembersPage, roleLabel, tipos)
├── types.ts                          tipos das funções do banco
├── domain/members.ts                 regras puras (cargo, último admin, resumo)
├── services/members-service.ts       funções do banco (list_company_members, add_member...)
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

Lê `public.profiles` e `public.user_companies` (somente leitura).

## Dependências

Usuário precisa existir no Lion Systems (mesmo Supabase Auth).

## Funcionalidades futuras

- Convite de novos usuários por servidor
- Matriz de permissões
- Metas por vendedor (registradas no [FUTURE.md](../../FUTURE.md))

## Testes

- Banco: `supabase/tests/` (isolamento, vendedor sem gestão, último admin) e `test:remote` no dev.
- Domínio: `tests/` (cargo, último admin, resumo).
- Navegação: `tests/navigation.test.ts` (módulo disponível, rota `/membros`).
- Tela conferida em navegador contra o dev em 11/12/2026 (ver histórico).

## Pendências

- E2E de membros com login real (admin e vendedor): a cargo do QA.
- Regra do último administrador conferida no banco; na tela a prévia depende de haver um só administrador efetivo.

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-11 | Fase 05 (Frontend): tela `/membros` com lista (tabela/cartões), resumo, incluir, editar, ativar/desativar com confirmação, regra do último administrador e selo de falta de vínculo; vendedor em modo leitura. Conferida no navegador contra o dev em claro, escuro e celular (375 px) como administrador. |
