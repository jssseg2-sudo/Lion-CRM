# PLANO.md: plano de coordenação do Lion CRM

> Arquivo do **Arquiteto (Líder)**. Os agentes Backend, Frontend e QA leem este arquivo, não a conversa.
> Status: **APROVADO pelo José Samuel em 11/12/2026.** Fase 05 em andamento: código do Backend pronto (187 testes locais); migration 009 **aplicada no dev** em 11/12 (test:remote 39/39); telas do Frontend prontas (commit 556f360); **QA reprovou** (1 alto: tela de regras quebra ao marcar etapa; 1 médio: `company_directory` mostra e-mail ao vendedor; 2 baixos). **Etapa atual: correções.** Backend ✅ (migration `20261212000000` aplicada no dev, commit 6f9a26a, test:remote 40/40); Frontend ✅ (commit ff5576b). **QA APROVOU no reteste** (192/192, remoto 40/40, E2E 65/65). **Etapa atual: aguardando o José aprovar o merge** do branch `feat/fase-05-membros` na `main`.

## 1. Decisão de rumo (aprovada por José Samuel em 11/12/2026)

- O time lidera e evolui o **Lion CRM** (Lion Engenharia), na pasta `C:\Projetos\Lion-CRM`.
- **Não é** o CRM da JSSolar. Vale a regra do `CLAUDE.md`: não misturar dados, clientes ou material da JSSolar, nem reaproveitar o `jssolar-propostas`.
- Os perfis dos agentes falam em "JSSolar": neste projeto, leia "Lion CRM / Lion Engenharia".

## 2. Fontes oficiais (não duplicar aqui)

Antes de qualquer trabalho, siga o [CLAUDE.md](CLAUDE.md) e a ordem de leitura dele: README, ARCHITECTURE, FUTURE, docs/INDEX, doc do módulo, nota do Cérebro. Regras de código, banco, testes e Git: [docs/DEVELOPMENT-RULES.md](docs/DEVELOPMENT-RULES.md) e [docs/GIT-FLUXO.md](docs/GIT-FLUXO.md). Visual: [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md). Decisões: [docs/DECISIONS.md](docs/DECISIONS.md).

## 3. Stack (mantida, sem troca)

React 19 + TypeScript + Vite + Tailwind 4 no navegador; Supabase (login + Postgres, schema `crm` com RLS por empresa); teste na Hostinger, produção planejada na Cloudflare.

**Por que manter:** já funciona, tem 121 testes passando, é a mesma do Lion Systems (um só jeito de trabalhar), roda sem servidor próprio (custo quase zero no plano gratuito/atual do Supabase) e é bem conhecida por ferramentas de IA, o que facilita a manutenção pelo José. Trocar agora só custaria tempo.

## 4. Onde estamos (11/12/2026)

| Fase | Status |
|---|---|
| 01 Diagnóstico, 02 Estrutura, 02.1 Homologação no dev | ✅ |
| 03 Funil Kanban | ✅ no dev, **aguarda revisão do José** |
| 04 Clientes | ✅ no dev, **aguarda revisão do José** |
| 05 Membros + Configurações | ✅ no dev, QA aprovou, **aguarda merge** |
| 06 Calendário (tarefas e follow-up com data) | ○ |
| 07 Relatórios | ○ |
| 08 Homologação e produção | ○ |
| Depois da 08 | Propostas, WhatsApp, planilhas, PWA (FUTURE, P3) |

Ambiente de teste: https://crm-teste.lionengenharia.com.br (aponta só para o Supabase de dev `lion-crm-dev`). Produção: **nenhuma migration aplicada**.

## 5. Como o time trabalha

### Quem faz o quê

| Agente | Pode mexer em | Não mexe em |
|---|---|---|
| **Backend** | `supabase/migrations/`, `supabase/tests/`, `src/modules/<id>/services/`, `types.ts`, `domain/`, `docs/DATABASE.md` | telas, componentes, estilos |
| **Frontend** | `src/modules/<id>/pages/`, `components/`, `hooks/`, `module.ts`, rotas, `src/components/` (só estendendo o design system) | migrations, RLS, funções do banco |
| **QA e Segurança** | `tests/`, `tests/e2e/`, relatórios em `docs/relatorios/` | código de produto (relata, não corrige) |
| **Arquiteto** | `PLANO.md`, docs de decisão, revisão, merge com aval do José | código de produto (só para destravar) |

### Ciclo de uma entrega

```
Arquiteto define entrega e critérios (aqui)
  -> Backend: migration + testes de banco + serviços (branch feat/fase-NN-...)
  -> Frontend: telas no mesmo branch, depois do Backend
  -> QA: npm test, build, E2E no dev, revisão de segurança -> aprova ou devolve
  -> Arquiteto revisa, atualiza docs/PLANO e abre o PR
  -> José aprova o merge e a publicação no ambiente de teste
```

- Um agente por vez na pasta (Backend antes do Frontend) para não haver conflito.
- Migrations: PGlite (`npm.cmd run test:db`) -> `lion-crm-dev` -> `npm.cmd run test:remote`. **Produção só com autorização expressa do José.**
- Ninguém faz merge na `main`, publica ou aplica nada em produção sem o aval do José.
- Mudou escopo ou custo: o Arquiteto pergunta ao José antes.

## 6. Próxima entrega: Fase 05, Membros + Configurações do funil (proposta)

**Objetivo:** o admin comercial gerencia quem usa o CRM e ajusta as regras do funil, sem depender de SQL.

### Backend
1. Função para o admin listar os membros da empresa com nome e e-mail (sem abrir `public.profiles` inteiro).
2. Função para o admin listar quem tem vínculo ativo com a empresa (`public.user_companies`) e ainda não é membro, e incluí-lo como Administrador ou Vendedor.
3. Editar cargo comercial e cargo (`job_title`); ativar/desativar.
4. Regra no banco: **não permitir desativar ou rebaixar o último administrador** da empresa.
5. Tabela `crm.company_settings` (lê membro, edita admin): dias para "parada" (padrão 7) e etapas de "propostas pendentes" (padrão elaboração + enviada). O funil passa a ler daqui em vez das constantes.
6. Restringir `crm.is_active_member` a quem é membro da empresa (pendência da 02.1, obrigatória antes da produção).
7. Testes de banco: isolamento entre empresas, vendedor não consegue gerenciar, anon bloqueado, último admin.

### Frontend
1. Tela `/membros`: lista (tabela no computador, cartões no celular), incluir, editar cargo, ativar/desativar, com confirmações.
2. Tela de configurações do funil (só admin): dias de parada e etapas de propostas pendentes.
3. Vendedor vê a lista em modo leitura, sem botões de gestão.
4. Segue o design system, claro/escuro, celular sem rolagem horizontal.

### Critérios de pronto (QA confere)
- [ ] `npm.cmd test` e `npm.cmd run build` passando, sem teste pulado
- [ ] Migration aplicada no `lion-crm-dev` e `npm.cmd run test:remote` passando
- [ ] E2E novo de membros e configurações com login real (admin e vendedor) + regressão do funil e clientes
- [ ] Último admin não pode ser desativado (testado no banco e na tela)
- [ ] Alterar "dias para parada" muda os cards parados no funil
- [ ] Revisão de segurança sem achado crítico ou alto em aberto
- [ ] Docs atualizadas: MEMBERS.md, SALES-PIPELINE.md, DATABASE.md, DECISIONS, CHANGELOG, FUTURE, ROADMAP, nota do Cérebro

**Fora desta fase:** convite de usuário novo por e-mail, matriz de permissões, metas por vendedor.

## 7. Decisões pendentes do José

1. ~~Aprovar este plano e a Fase 05 como próxima~~ aprovado em 11/12/2026.
2. Revisar as Fases 03 e 04 no ambiente de teste (ou liberar o time para seguir sem essa revisão).
3. Quando quiser ir para produção: acesso de leitura ao Supabase de produção para comparar com o `init.sql`.

## Histórico

| Data | Alteração |
|---|---|
| 2026-12-11 | Rascunho criado pelo Arquiteto após estudar o projeto. |
| 2026-12-11 | Plano e Fase 05 aprovados pelo José; Fase 05 delegada ao Backend. |
| 2026-12-11 | Fase 05: QA reprovou (1 alto, 1 médio, 2 baixos), correções do Backend (migration 010) e do Frontend, QA aprovou no reteste. |
