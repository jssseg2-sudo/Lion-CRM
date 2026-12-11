# Membros

| | |
|---|---|
| Módulo | `members` |
| Entrega | Fase 05 |
| Rota | `/membros` |
| Status | Planejado. Tabela `crm.members` pronta e usada pelo login (associação comercial). |

## Objetivo

Gerenciar quem usa o CRM e com qual cargo comercial, sem duplicar a identidade dos usuários.

## Funcionalidades

- Listar, incluir, editar, ativar/desativar membros
- Cargo comercial: Administrador ou Vendedor
- Associar oportunidades a vendedores e consultar por responsável

## Regras de negócio

- Identidade (nome, e-mail, telefone, foto) vem de `auth.users`/`public.profiles` — não é copiada
- Só pode ser membro quem tem vínculo com a empresa em `public.user_companies`
- Cargo do Lion Systems **não** concede cargo comercial (mapeamento explícito, ver `src/core/shared/roles.ts`)
- Membro inativo, vínculo inativo ou perfil bloqueado = sem acesso (RLS)
- Primeiro admin criado por `crm.bootstrap_admin` (service_role)
- Sem matriz de permissões nesta fase

## Estrutura de dados

`crm.members`: empresa, usuário, `commercial_role`, cargo (`job_title`), ativo, criado por, datas. Detalhes em [DATABASE.md](../DATABASE.md).

## Componentes

A criar: `MembersTable`, `MemberForm`, `RoleBadge`.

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

## Pendências

- Impedir desativar o último administrador (regra no banco)

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
