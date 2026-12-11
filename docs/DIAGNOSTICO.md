---
tipo: diagnostico
projeto: Lion CRM
data: 2026-12-11
fase: 01 - Diagnóstico
---

# Lion CRM — Diagnóstico (Fase 01)

Levantamento feito em 11/12/2026 na pasta `C:\Projetos` do PC do José Samuel. Nenhum código foi alterado e nenhum arquivo foi criado no PC.

## Resumo executivo

- **Não existe CRM em nenhuma pasta.** Procurei por nome de arquivo (`crm`, `funil`, `kanban`, `pipeline`) em todo `C:\Projetos` e por conteúdo no Cérebro: zero resultados relevantes. O Lion CRM é um projeto novo (greenfield).
- **Mas não começa do zero.** O `Lion-systems` (app de ordens de serviço da Lion, v1.9.0, em produção em lionsystems.uk) já tem autenticação, empresas, membros com cargos, design system, exportação Excel/CSV e deploy na Cloudflare. É a base técnica natural do CRM.
- **O "cérebro do PC" é um vault do Obsidian** em `C:\Projetos\Cerebro`, com hooks Python que consultam o vault antes de cada mensagem do Claude Code e gravam as conversas depois. A integração real é: notas `.md` em `Cerebro/Projetos/` apontando para a documentação do Lion CRM.
- **Duas decisões precisam de você** antes da Fase 02: (1) onde o CRM vai morar e qual banco usa; (2) a cor de destaque (o prompt pede laranja, mas a marca aprovada da Lion usa amarelo `#FFD400`).

---

## 1. Arquitetura atual

Não há arquitetura do CRM. O ecossistema que existe em `C:\Projetos`:

| Pasta | O que é | Empresa | Relevância para o CRM |
|---|---|---|---|
| **Lion-systems** | App de OS/checklists de campo, React + Supabase + Cloudflare, v1.9.0 em produção | Lion | **Alta**: base técnica, auth, membros, padrões visuais |
| Lion-systems-backup-2026-12-04 / Backups | Cópia de segurança do Lion-systems | Lion | Nenhuma (só backup) |
| Lion-monitor, lion-webmonitor | Monitoramento de usinas (Python) | Lion | Baixa (integração futura) |
| bot-pagamentos-lion | Bot de pagamentos (Python, SQLite) | Lion | Baixa |
| **Cerebro** | Vault Obsidian, memória primária | Pessoal | **Alta**: integração de conhecimento |
| Editor de Video | Kit Prisma, inclui a marca Lion Engenharia | Lion/JSSolar | Média: identidade visual oficial |
| jssolar-propostas, Site Empresarial, _js_brand_work | Propostas e site da JSSolar | **JSSolar** | **Não usar** (ver regra abaixo) |
| automacao-solar, assinaflix, Erp-lojas, Widget-Chats | Outros projetos | Diversos | Nenhuma |

> **Regra de ética registrada no Cérebro** (`Pessoas/José Samuel.md`): Lion e JSSolar ficam separadas, sem misturar clientes, dados nem material. Por isso o `jssolar-propostas` (que tem um "CRM" de propostas) **não** será reaproveitado no Lion CRM, nem como código nem como dados. O "Site Empresarial" citado também é da JSSolar.

### Arquitetura do Lion-systems (referência)

```
React 19 (navegador / PWA / APK Capacitor)
   ├── Supabase Auth + Postgres (RLS por empresa)
   └── API mesma origem (Cloudflare Worker em produção; Express em dev)
         ├── Cloudflare R2 (fotos)
         ├── Web Push (VAPID)
         └── Resend (e-mail)
```

Multiempresa (`companies` + `user_companies` com cargo), React Router, TanStack Query, providers de sessão/empresa/tema.

## 2. Tecnologias utilizadas (Lion-systems)

| Camada | Tecnologia |
|---|---|
| Linguagem | TypeScript 5.8 |
| Frontend | React 19, Vite 7, React Router 7 |
| UI | Tailwind CSS 4, shadcn (Base UI), lucide-react, motion, sonner (toasts), next-themes (dia/noite), fonte Geist |
| Estado / dados | TanStack Query 5, Zustand, Dexie (offline, desativado) |
| Backend | Cloudflare Worker (produção) + Express (dev), handlers em `api/` |
| Banco / auth | Supabase (Postgres + Auth + Edge Functions) |
| Arquivos | Cloudflare R2 (S3 SDK) |
| Relatórios | exceljs, jspdf, recharts, date-fns |
| Testes | `node --test` com tsx (só 1 arquivo: `tests/api-security.test.ts`) |
| Deploy | Cloudflare (`cf build` / `cf deploy`), domínio lionsystems.uk |
| Mobile | PWA + Capacitor Android |
| Repositório | github.com/jssseg2-sudo/Lion-systems (branch `main`, PRs) |

## 3. Estrutura de pastas (Lion-systems)

```
Lion-systems/
├── api/                 handlers das APIs (storage, push, e-mail)
├── cloudflare/          worker.ts
├── supabase/            init.sql (602 linhas), migrations/, functions/
├── src/
│   ├── pages/           telas por área (executions, customers, dashboard, settings...)
│   ├── components/      UI + componentes de execução
│   ├── hooks/ providers/ services/ lib/ routes/ types/ constants/ workers/
├── tests/               api-security.test.ts
├── docs/                MAPA-TECNICO.md, DADOS-E-INTEGRACOES.md, OPERACAO.md
├── README.md, CHANGELOG.md, INSTRUCOES_APK.md
```

Pontos de atenção: a organização é **por tipo de arquivo**, não por módulo, e há páginas muito grandes (`executions/index.tsx` com ~172 KB, `customers/index.tsx` ~65 KB, `settings/users.tsx` ~66 KB). É exatamente o que o prompt mestre pede para evitar. Estado do git: `main` em `31284b9` (1.9.0), com `README.md` e `docs/` ainda **não commitados** e `package-lock.json` modificado.

## 4. Banco de dados

Supabase/Postgres do Lion-systems, tabelas no SQL versionado:

| Domínio | Tabelas |
|---|---|
| Identidade e empresas | `profiles`, `companies`, `user_companies` (cargo: admin, supervisor, marketing, technician, viewer), `company_join_requests`, `super_admin_emails` |
| Modelos | `checklist_templates`, `checklist_fields` |
| Operação | `checklist_executions`, `checklist_answers`, `execution_comments`, `checklist_execution_logs` |
| Comunicação | `notifications`, `user_push_subscriptions`, `email_rate_limit` |
| Histórico | `financings` |

**Não existem** tabelas de clientes, oportunidades, etapas, atividades ou origens de lead. Os "clientes" do Lion-systems são agrupados a partir das OS (nome no campo da execução), sem tabela própria. Há só 1 migration incremental; o resto está no `init.sql`.

Não consultei o banco de produção (não tenho acesso ao Supabase do projeto nesta sessão), então o esquema real pode ter diferenças em relação ao SQL versionado.

## 5. Funcionalidades já existentes

**Do CRM:** nenhuma.

**Reaproveitáveis do Lion-systems:** login/cadastro/recuperação de senha, aprovação de acesso, multiempresa, gestão de membros com cargos e ativar/desativar, notificações (painel, push, e-mail), dashboard com gráficos, exportação Excel, tema dia/noite, PWA.

## 6. Documentação Markdown existente

| Local | Arquivos | Observação |
|---|---|---|
| Lion-systems | README, CHANGELOG (Keep a Changelog + SemVer), docs/MAPA-TECNICO, docs/DADOS-E-INTEGRACOES, docs/OPERACAO, INSTRUCOES_APK | Bom padrão a seguir; sem CLAUDE.md/AGENTS.md |
| Cerebro | CLAUDE.md, 00-Indice, Projetos/*.md (1 por projeto), Conhecimento/, Decisoes/, Templates/ | Padrão: frontmatter YAML `tipo/data/tags`, wikilinks |
| Editor de Video/0-marcas/lion-engenharia | marca.md, marca.json | Identidade visual oficial da Lion |
| Outros (automacao-solar, lion-webmonitor...) | MAPA-TECNICO, HISTORICO-TECNICO, AGENTS.md, CONTINUIDADE.md | Padrão recorrente: `MAPA-TECNICO.md` |

Não há nenhuma nota "Lion CRM" no Cérebro.

## 7. Como conectar o Lion CRM ao cérebro do PC

**Mecanismo real encontrado:**
- `C:\Projetos\Cerebro` é um vault Obsidian. O `CLAUDE.md` dele manda o Claude consultar o vault antes da própria memória e registrar decisões em `Decisoes/`, fatos em `Conhecimento/` e estado de projeto em `Projetos/Nome.md`.
- Hooks Python em `Cerebro/.claude/hooks/`: `consultar_vault.py` (UserPromptSubmit: busca por palavras-chave no vault e injeta até 6 notas, com peso maior para Conhecimento/Decisoes/Projetos) e `registrar_conversa.py` (grava cada sessão em `Conversas/AAAA/MM/` e no `Diario`). O `settings.json` do vault está vazio, então os hooks são registrados nas configurações globais do Claude Code do usuário (fora de `C:\Projetos`; não verifiquei).
- `Painel.html` é gerado do vault por `.claude/painel/gerar_painel.py`.

**Integração proposta (sem nada fictício):**
1. Criar `Cerebro/Projetos/Lion CRM.md` no padrão das outras notas (frontmatter, pasta, repositório, estado atual, tarefas, links), apontando para os `.md` do projeto.
2. Adicionar o Lion CRM no `00-Indice.md` (linha "Outros projetos").
3. Registrar as decisões de arquitetura em `Cerebro/Decisoes/2026-12-xx ....md` usando `Templates/Decisao.md`.
4. No repositório do CRM, criar `CLAUDE.md` que manda ler `docs/INDEX.md`, `FUTURE.md` e a nota do Cérebro, e manda atualizar a nota `Projetos/Lion CRM.md` ao fim de cada etapa.
5. Como o hook busca por palavras, a nota do projeto deve conter os termos "Lion CRM", "funil", "kanban", "oportunidade", "cliente" para ser sugerida automaticamente.

Não proponho symlink nem cópia dos docs para dentro do vault, para não duplicar documentação (regra 6 do prompt). A fonte é o repositório; o Cérebro guarda o estado e os links.

## 8. O que pode ser reaproveitado

| Item | De onde | Como |
|---|---|---|
| Stack completa | Lion-systems | Mesmas versões (React 19, Vite 7, Tailwind 4, shadcn, TanStack Query, Supabase, Cloudflare) |
| Auth + perfis + empresas + cargos | Lion-systems / Supabase | Se usar o mesmo projeto Supabase, login único; admin/vendedor mapeiam para cargos |
| Componentes UI (shadcn) e tema | `src/components/ui`, `components.json` | Copiar como base do design system |
| Serviço de exportação | `src/services/export-service.ts` | Padrão para CSV/Excel |
| Notificações/e-mail | `api/send-email.ts`, push | Fase futura (lembretes de atividade) |
| Padrão de docs e CHANGELOG | README/docs/CHANGELOG | Mesmo formato |
| Deploy Cloudflare | `cloudflare/`, nota "Lion Systems - deploy no Cloudflare" | Mesmo procedimento |
| Identidade visual | `Editor de Video/0-marcas/lion-engenharia` | Logo, cores, fontes |

**Não reaproveitar:** a estrutura de pastas por tipo e as páginas gigantes; qualquer coisa da JSSolar.

## 9. O que precisa ser criado

- Projeto/pasta do Lion CRM com estrutura modular (`src/core`, `src/modules/<módulo>`, `src/components`, `tests/`).
- Documentação: README, ARCHITECTURE, ROADMAP, FUTURE, CHANGELOG, CLAUDE.md, `docs/` (INDEX, DATABASE, INTEGRATIONS, DESIGN-SYSTEM, DEVELOPMENT-RULES, modules/*.md).
- Banco (migrations, schema próprio `crm`): `clients`, `opportunities`, `pipeline_stages`, `lead_sources`, `activities`, `notes`, `audit_log` (histórico genérico reutilizável), `members` (ou visão sobre `profiles` + `user_companies`), índices e RLS.
- Kanban com drag-and-drop (biblioteca a escolher na Fase 02, ex. dnd-kit), calendário (mês/semana/dia), dashboard, CRUDs, exportação CSV.
- Camada de entrada de leads (`lead-intake`) para criação de cards por manual/WhatsApp/formulário/importação.
- Testes das regras de negócio (movimentação gera histórico, conversão, duplicidade de CPF/CNPJ).
- Nota no Cérebro e decisões registradas.

## 10. Plano de implementação do módulo Funil de Vendas

| Fase | Entregas | Critério de pronto |
|---|---|---|
| **02 Estrutura** | Pasta + repositório, scaffold modular, CLAUDE.md, docs base, design tokens da marca, layout (sidebar/cabeçalho), migrations do schema `crm` com etapas e origens iniciais, auth funcionando | Login e navegação vazios rodando; migrations aplicadas em ambiente de dev |
| **03 Funil Kanban** | 9 etapas, cards com todos os campos, drag-and-drop com registro obrigatório em `audit_log` (usuário, data/hora, etapa anterior/nova), filtros, busca, indicador de atraso/parada | Movimentar card grava histórico no banco; teste automatizado cobre isso |
| **04 Clientes** | CRUD, validação CPF/CNPJ e CEP, detecção de duplicidade, vínculo 1:N com oportunidades | Testes de validação e duplicidade |
| **05 Membros** | Admin/vendedor, ativar/desativar, responsável por oportunidade, filtro por vendedor | Sem matriz de permissões (só estrutura) |
| **06 Calendário** | Atividades com tipo/cor, mês/semana/dia, criar/editar/arrastar data, vínculo cliente+oportunidade | Atividades atrasadas aparecem no Kanban e no dashboard |
| **07 Relatórios** | Dashboard com dados reais e filtros, exportações CSV, relatório semanal/mensal | Números batem com consultas SQL de conferência |
| **08 Homologação** | Testes, responsividade, revisão de banco, docs completos | Checklist de homologação assinado por você |

Cada fase termina com CHANGELOG, FUTURE.md e a nota do Cérebro atualizados.

---

## Decisões pendentes

### A. Onde o CRM mora e qual banco usa (recomendação: opção 1)

1. **App novo em `C:\Projetos\Lion-CRM`, mesma stack do Lion-systems, mesmo projeto Supabase com schema `crm` separado.** Login único com o Lion-systems, reaproveita empresas e membros, e no futuro uma venda ganha pode virar OS sem integração externa. O código nasce modular, sem herdar as páginas gigantes. Risco controlado: as migrations só criam objetos no schema `crm`, sem tocar nas tabelas do Lion-systems.
2. **Módulo dentro do Lion-systems.** Reaproveita tudo direto, mas mistura vendas com o app de campo dos técnicos, aumenta um código já grande e cada deploy do CRM mexe no sistema que está em produção.
3. **App novo com Supabase próprio.** Isolamento total, mas duplica usuários e login, e a integração com as OS vira trabalho extra.

### B. Cor de destaque

O prompt pede azul-marinho + branco + cinza + **laranja**. A marca aprovada em 30/11/2026 (`Editor de Video/0-marcas/lion-engenharia/marca.md`) usa azul profundo `#070486`, marfim `#FCF8EC` e **amarelo `#FFD400`**, com fontes Inter Tight e Geist. Recomendo seguir a marca oficial (azul `#070486` + amarelo `#FFD400` para ações), salvo se o laranja for intencional para diferenciar o CRM.

## Plano de organização da documentação (aguardando aprovação)

Depois da decisão A (opção 1), criar em `C:\Projetos\Lion-CRM\`:

```
README.md  ARCHITECTURE.md  ROADMAP.md  FUTURE.md  CHANGELOG.md  CLAUDE.md
docs/INDEX.md  DATABASE.md  INTEGRATIONS.md  DESIGN-SYSTEM.md  DEVELOPMENT-RULES.md  DIAGNOSTICO.md (este relatório)
docs/modules/SALES-PIPELINE.md  CLIENTS.md  MEMBERS.md  CALENDAR.md  WHATSAPP.md  PROPOSALS.md  CONTRACTS.md  REPORTS.md
```

E no Cérebro (só adições, nada apagado): `Projetos/Lion CRM.md`, uma linha no `00-Indice.md` e as notas de decisão em `Decisoes/`.

Nada será alterado no Lion-systems nesta fase.
