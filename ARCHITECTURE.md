# Arquitetura do Lion CRM

## Visão geral

```mermaid
flowchart LR
  UI["React SPA (navegador)"] -->|Supabase Auth| AUTH["auth.users (compartilhado)"]
  UI -->|PostgREST schema crm + RLS| CRM["schema crm"]
  UI -->|somente leitura| PUB["public.profiles / public.companies (Lion Systems)"]
  CRM -. funções SECURITY DEFINER leem .-> PUB
  UI -->|token do usuário| FN["Edge Function crm-members"]
  FN -->|service_role: criar conta e senha provisória| AUTH
  FN -->|funções restritas| CRM
  CF["Cloudflare Workers (assets)"] --> UI
```

- **Frontend**: SPA React servida como arquivos estáticos (Cloudflare Workers assets, ainda sem deploy).
- **Identidade**: Supabase Auth do mesmo projeto do Lion Systems. Mesmo e-mail e senha; o CRM não cria segunda tabela de usuários.
- **Dados comerciais**: só no schema `crm`, com RLS por empresa. O Lion Systems não é alterado.
- **Servidor**: só a Edge Function `crm-members` (Fase 05.1), porque criar login exige chave administrativa. Outras integrações com segredo (WhatsApp, Google Calendar) virão nas fases próprias (ver [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)).

## Camadas e pastas

```
src/
├── core/                 infraestrutura comum (nenhuma regra de negócio de módulo)
│   ├── auth/             sessão, login/logout/recuperação, associação comercial, proteção de rotas
│   ├── database/         cliente Supabase e validação de ambiente (crmDb() → schema crm)
│   ├── navigation/       rotas, registro de módulos, páginas de sistema
│   ├── providers/        tema, React Query, toasts
│   └── shared/           cargos comerciais, estado de UI (Zustand)
├── modules/              um diretório por módulo; cada um exporta module.ts (manifesto)
│   ├── overview/         tela de boas-vindas
│   ├── sales-pipeline/   (Fase 03)  clients/ (04)  members/ (05)  calendar/ (06)  reports/ (07)
├── components/
│   ├── ui/               design system (botões, campos, cards, dialog, menu, tabela, badge, avatar)
│   ├── feedback/         carregamento, vazio, erro, toasts
│   ├── layout/           sidebar, cabeçalho, menu mobile
│   └── brand/            marca
├── lib/                  utilitários puros (cn, datas pt-BR/Fortaleza)
├── styles/tokens.css     tokens de design (fonte única de cores)
└── types/                tipos compartilhados
supabase/
├── migrations/           SQL versionado do schema crm
├── functions/            Edge Functions (crm-members)
└── tests/                testes de isolamento/RLS (PGlite) + fixtures do Lion Systems
tests/                    testes unitários do frontend
```

WhatsApp, Propostas e Contratos ainda não têm pasta em `src/modules/`: por regra, não criamos código vazio. Eles existem como documentação de planejamento em `docs/modules/`.

## Contrato de um módulo

Cada módulo expõe `src/modules/<id>/module.ts` com `CrmModule` (rota, rótulo, ícone, status, fase, documento, `wide` opcional para páginas largas). O registro em `src/core/navigation/modules.ts` monta a barra lateral; `router.tsx` liga cada módulo disponível às suas páginas (`MODULE_PAGES`, com sub-rotas como `/clientes/:id`), e os planejados mostram a página de aviso de fase. O Funil de vendas (Fase 03) é o primeiro módulo com a estrutura interna completa abaixo. Quando um módulo for implementado, ele terá a estrutura interna:

```
src/modules/<id>/
├── module.ts            manifesto
├── pages/               telas
├── components/          componentes exclusivos do módulo
├── services/            acesso a dados (sempre via crmDb())
├── hooks/               React Query do módulo
├── domain/              regras de negócio puras (testáveis sem banco)
└── types.ts
```

Regras de dependência:
- `modules/*` podem importar de `core`, `components`, `lib`, `types`.
- `core` e `components` **não** importam de `modules/*` (exceção única: o registro de navegação).
- Um módulo não importa arquivos internos de outro módulo. Integração entre módulos é pela API pública do módulo (`src/modules/<id>/index.ts`) ou por eventos registrados em `crm.audit_log`. Exemplo: Clientes abre "Nova oportunidade" com `NewOpportunityLauncher` e monta links com `opportunityHref()`, ambos exportados por `modules/sales-pipeline/index.ts`.
- Formatos e validações brasileiros (telefone, CPF/CNPJ, CEP, UF) ficam em `src/lib/brazil.ts`, compartilhados por todos os módulos.

## Autenticação e acesso

1. Login por e-mail e senha no Supabase Auth (fluxo PKCE, sessão em `localStorage` com chave própria `lion-crm-auth`).
2. Após o login, `RequireAuth` busca as associações por `crm.my_memberships()`. Sem associação ativa → tela "Sem acesso comercial".
3. O RLS do banco decide de fato o que cada usuário vê: membro ativo, sem troca de senha pendente e conta não bloqueada/excluída (`crm.active_company_ids()`), e depois o cargo (vendedor só o próprio).
4. Cargos comerciais: `admin`, `manager`, `supervisor` e `seller`. Não há conversão automática a partir dos cargos do Lion Systems.

## Versões

Mesmas versões do Lion Systems 1.9.0 (lockfile de 05/12/2026), fixadas exatamente para evitar atualizações involuntárias. Únicas adições: `@fontsource-variable/inter-tight` (fonte oficial da marca) e `@electric-sql/pglite` (somente testes). Não usamos `vite-plugin-pwa`, Capacitor, Express nem o plugin Cloudflare do Vite nesta fase porque o CRM ainda não precisa deles.

## Decisões

Registro completo em [docs/DECISIONS.md](docs/DECISIONS.md).
