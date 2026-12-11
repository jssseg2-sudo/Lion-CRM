# Lion CRM

Sistema de gestão comercial da **Lion Engenharia**: funil de vendas, clientes, membros, calendário e relatórios. Projeto independente do Lion Systems (app de ordens de serviço), mas com a mesma stack e a mesma identidade de usuários (Supabase Auth).

- Idioma: pt-BR · Fuso: America/Fortaleza
- Estado atual: **Fase 02 (estruturação) concluída**. Próxima: Fase 03, Funil Kanban. Veja o [ROADMAP](ROADMAP.md).

## Tecnologias

| Camada | Escolha | Versão |
|---|---|---|
| Linguagem | TypeScript | 5.8.3 |
| UI | React · React Router | 19.2.6 · 7.15.0 |
| Build | Vite · Tailwind CSS | 7.3.8 · 4.3.0 |
| Componentes | Base UI (padrão shadcn) · Lucide · Sonner | 1.4.1 · 0.546.0 · 2.0.7 |
| Dados | TanStack Query · Zustand | 5.100.9 · 5.0.13 |
| Backend | Supabase (Auth + Postgres, schema `crm`) | supabase-js 2.105.4 |
| Hospedagem | Cloudflare Workers (assets estáticos) | preparado, sem deploy |
| Testes | `node --test` + tsx · PGlite (Postgres local) | Node 22.12+ |

As versões são as mesmas do Lion Systems 1.9.0, fixadas sem `^` (detalhes em [ARCHITECTURE.md](ARCHITECTURE.md#versões)).

## Rodar no computador (Windows / PowerShell)

Requisitos: Node.js 22.12 ou superior e Git. No PowerShell, use `npm.cmd` se a política de execução bloquear `npm`.

```powershell
cd C:\Projetos\Lion-CRM
npm.cmd ci
Copy-Item .env.example .env.local   # preencha com o projeto Supabase de DESENVOLVIMENTO
npm.cmd run dev                     # http://localhost:3100
```

Sem `.env.local` o app abre uma tela explicando a configuração que falta (não inventa dados).

| Comando | O que faz |
|---|---|
| `npm.cmd run dev` | Servidor de desenvolvimento na porta 3100 |
| `npm.cmd run build` | Verificação de tipos + build de produção em `dist/` |
| `npm.cmd test` | Todos os testes (unitários + banco/RLS) |
| `npm.cmd run test:db` | Só os testes do schema `crm` (Postgres local em memória) |
| `npm.cmd run test:e2e` | E2E Playwright do funil contra o Supabase de **dev** (precisa de `npm run dev` e `.env.e2e.local`) |

## Banco de dados

O CRM usa o **mesmo projeto Supabase** do Lion Systems, com todas as tabelas no schema isolado `crm`. As migrations ficam em [`supabase/migrations`](supabase/migrations) e **nunca foram aplicadas em produção**. Antes de aplicar em qualquer ambiente real, siga o checklist de [docs/DATABASE.md](docs/DATABASE.md#aplicar-em-um-ambiente-real).

## Documentação

Comece por [docs/INDEX.md](docs/INDEX.md). Agentes de IA devem seguir [CLAUDE.md](CLAUDE.md). O estado do projeto também é registrado no Cérebro: `C:\Projetos\Cerebro\Projetos\Lion CRM.md`.
