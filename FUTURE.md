# FUTURE — funcionalidades futuras do Lion CRM

Registro central de tudo que ainda **não** está implementado. Atualize ao descobrir novas necessidades e ao concluir itens (mova para o CHANGELOG).

Prioridade: **P1** (próxima fase) · **P2** (fase planejada) · **P3** (depois da Fase 08). Status: `planejado` · `em análise` · `bloqueado`.

## Módulo 01 — Funil de vendas (foco atual)

| Funcionalidade | Módulo | Objetivo | Dependências | Integração planejada | Prioridade | Status |
|---|---|---|---|---|---|---|
| Kanban com 9 etapas | sales-pipeline | Tela principal com colunas por `crm.pipeline_stages` | Schema crm aplicado em dev (feito na 02.1) | Lê etapas/oportunidades via `crmDb()` | P1 | planejado |
| Arrastar e soltar entre etapas | sales-pipeline | Mover card atualiza `stage_id` | Kanban; biblioteca DnD (avaliar dnd-kit) | Gatilho grava `stage_changed` no `audit_log` | P1 | planejado |
| Card com dados completos | sales-pipeline | Cliente, telefone, cidade, tipo, valor, responsável, datas, atraso, origem | Clientes e membros | Joins clients/members/lead_sources | P1 | planejado |
| Filtros, busca e indicador de atraso/parada | sales-pipeline | Encontrar oportunidades rapidamente | Kanban | Índices já criados | P1 | planejado |
| Motivo de perda obrigatório | sales-pipeline | Não perder a causa de vendas perdidas | Kanban | Regra no banco (check/gatilho) | P1 | planejado |
| Etapas configuráveis | sales-pipeline | Admin renomeia/reordena/ativa etapas | Kanban | `crm.pipeline_stages` (já existe) | P2 | planejado |
| Clientes: CRUD, CPF/CNPJ, CEP, duplicidade | clients | Cadastro completo integrado ao funil | — | `crm.clients` (já existe, com índice de duplicidade) | P2 | planejado |
| Consulta de CEP | clients | Preencher endereço | CRUD de clientes | Serviço externo (ViaCEP ou similar), avaliar privacidade | P3 | em análise |
| Membros: CRUD, ativar/desativar | members | Gestão de vendedores e admins | — | `crm.members` (já existe) | P2 | planejado |
| Convite de novos usuários | members | Incluir alguém que ainda não tem conta | Fluxo de cadastro do Lion Systems | Precisa de função de servidor (não usar service_role no front) | P3 | em análise |
| Calendário mês/semana/dia | calendar | Atividades comerciais | Atividades | `crm.activities` (já existe) | P2 | planejado |
| Dashboard comercial com filtros | reports | Indicadores reais | Funil, clientes, atividades | Views/RPCs agregadas no schema crm | P2 | planejado |
| Exportação CSV e relatórios semanais/mensais | reports | Controle comercial | Dashboard | Geração no cliente a partir de consultas reais | P2 | planejado |
| Matriz de permissões | members | Regras finas de acesso | Fase 08 | Evolução de `crm.members` | P3 | planejado |

## Módulos futuros (somente planejamento)

| Funcionalidade | Módulo | Objetivo | Dependências | Integração planejada | Prioridade | Status |
|---|---|---|---|---|---|---|
| Caixa de entrada WhatsApp | whatsapp | Conversas por vendedor ligadas a clientes | Provedor oficial (Cloud API) ou compatível; servidor para webhooks | Worker/Edge Function recebe webhook e grava em `crm.whatsapp_*` | P3 | planejado |
| Criar oportunidade a partir de conversa | whatsapp | Lead entra no funil automaticamente | Camada de entrada de leads | `lead-intake` (ver INTEGRATIONS) | P3 | planejado |
| Propostas com versões | proposals | Propostas ligadas a cliente/oportunidade | Funil e clientes | `crm.proposals` + `crm.proposal_versions` | P3 | planejado |
| Contratos e status de assinatura | contracts | Contrato ligado à venda | Propostas | `crm.contracts`; avaliar assinatura eletrônica | P3 | planejado |
| Entrada automática de leads | sales-pipeline | Cards por formulário, importação, integrações | Funil | Função `crm.intake_lead()` chamada por servidor | P3 | planejado |
| Venda ganha → OS no Lion Systems | integração | Passar a obra para a operação | Funil + autorização do Lion Systems | Evento de ganho → criação de OS por servidor (sem alterar tabelas do Lion Systems pelo CRM) | P3 | em análise |
| Google Calendar | calendar | Sincronizar atividades | Calendário | OAuth por usuário em servidor; campo `external_event_id` | P3 | planejado |
| Relatórios avançados (cruzando WhatsApp, propostas, contratos) | reports | Visão completa do ciclo | Módulos acima | Views no schema crm | P3 | planejado |
| PWA / app instalável | core | Uso em campo no celular | Fase 08 | vite-plugin-pwa (mesmo do Lion Systems) | P3 | planejado |
| Deploy na Cloudflare | core | Publicar o CRM | Homologação e autorização | `wrangler.jsonc` já preparado | P2 | bloqueado (autorização) |

## Infraestrutura pendente

| Item | Por quê | Status |
|---|---|---|
| Comparar banco de produção com `init.sql` | Pré-requisito para qualquer migration real | bloqueado (acesso) |
| Repositório remoto no GitHub | Backup e PRs | planejado |
| Tipos gerados do banco (`supabase gen types`) | Tipagem automática das tabelas crm | planejado (o `lion-crm-dev` já permite gerar) |
| Restringir `crm.is_active_member(empresa, usuário)` | Hoje qualquer usuário logado consegue perguntar se um usuário é membro de qualquer empresa (só devolve verdadeiro/falso, sem dados). Nova migration limitando a quem é membro da empresa | planejado (P2, antes da produção) |
| Teste remoto de vínculo desativado e perfil bloqueado | Exige alterar `public.user_companies`/`profiles` com privilégio; hoje coberto só no PGlite (o conector bloqueia SQL de alteração sem confirmação manual) | planejado |
| Teste de recuperação de senha por e-mail no dev | Os usuários de teste usam `example.com` (sem caixa de entrada); validar com um e-mail real do José ou SMTP próprio. O Supabase Free envia poucos e-mails por hora | planejado |
| Proteção contra senhas vazadas (Auth) | Aviso do Security Advisor no dev; avaliar também na produção (é configuração do Lion Systems) | em análise |
