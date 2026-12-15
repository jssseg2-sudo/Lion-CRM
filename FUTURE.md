# FUTURE — funcionalidades futuras do Lion CRM

Registro central de tudo que ainda **não** está implementado. Atualize ao descobrir novas necessidades e ao concluir itens (mova para o CHANGELOG).

Prioridade: **P1** (próxima fase) · **P2** (fase planejada) · **P3** (depois da Fase 08). Status: `planejado` · `em análise` · `bloqueado`.

## Módulo 01 — Funil de vendas

O Kanban, a movimentação com histórico, filtros, busca, indicadores e o motivo de perda obrigatório foram entregues na Fase 03 (ver CHANGELOG). Pendências:

| Funcionalidade | Módulo | Objetivo | Dependências | Integração planejada | Prioridade | Status |
|---|---|---|---|---|---|---|
| Restaurar oportunidade arquivada e lista de arquivadas | sales-pipeline | Recuperar card arquivado por engano | Funil | `archived_at = null` (RLS já permite) | P2 | planejado |
| Atualização em tempo real (Supabase Realtime) | sales-pipeline | Ver movimentos de colegas na hora (hoje: a cada 30 s) | Publicação do schema crm no Realtime | Canal por empresa | P3 | planejado |
| Ordenação manual dentro da coluna | sales-pipeline | Priorizar cards | Kanban | Coluna `position` em opportunities | P3 | planejado |
| Previsão de vendas (forecast) | sales-pipeline / reports | Valor ponderado por etapa | Funil + relatórios | Probabilidade por etapa | P3 | planejado |
| Retirar sobras da cópia de cards | sales-pipeline | As telas não usam mais a cópia (08.1b). Apagar `fetchCardLinks` junto com o teste remoto que o importa e, depois, `origin_opportunity_id` | Fase 08.1b | Telas da 08.1b publicadas | P2 | planejado |
| Etapas configuráveis | sales-pipeline | Admin renomeia/reordena/ativa etapas | Kanban | `crm.pipeline_stages` (já existe) | P2 | planejado |
| Consulta de CEP | clients | Preencher endereço | CRUD de clientes (entregue) | Serviço externo (ViaCEP ou similar), avaliar privacidade | P3 | em análise |
| Importação de clientes por planilha | clients | Trazer a base atual sem digitar | CRUD de clientes | CSV com checagem de duplicidade por `find_client_duplicates` | P3 | planejado |
| Mesclar clientes duplicados | clients | Unir dois cadastros e mover as oportunidades | CRUD de clientes | Função `crm.merge_clients()` (INVOKER, só admin), com histórico | P3 | planejado |
| Documentos do cliente (arquivos) | clients | Guardar RG, conta de luz, contrato social | Supabase Storage com RLS por empresa | Bucket privado `crm-client-files` | P3 | planejado |
| Seletores segmentados com navegação por setas | design system | Acessibilidade dos grupos "Ativos/Arquivados", "PF/PJ" e foco rápido do funil | — | `RadioGroup`/`ToggleGroup` do Base UI no design system | P3 | planejado |
| Revalidar documentos antigos | clients | Achar CPF/CNPJ inválidos gravados antes da Fase 04 | Migration 008 | Consulta com `crm.is_valid_cpf_cnpj()` (a regra só vale ao criar/alterar o documento); rodar antes de aplicar a 008 em produção | P2 | planejado |
| Convite de novos usuários | members | Incluir alguém que ainda não tem conta | Fluxo de cadastro do Lion Systems | Edge Function `crm-members` (Fase 05.1) cria o login com senha provisória | P3 | entregue na Fase 05.1 (no dev) |
| Calendário mês/semana/dia | calendar | Atividades comerciais | Atividades | `crm.activities` (já existe) | P2 | feito na branch (Fase 06b), aguarda QA |
| Tarefa reaberta pelo gestor acompanhar o dono atual do negócio | activities | Não deixar pendência com quem já não vê o negócio | Regra de reabrir (06a.1) | Ao reabrir, passar ao dono atual, ou a tela perguntar o responsável | P3 | em análise |
| Dashboard comercial com filtros | reports | Indicadores reais | Funil, clientes, atividades | Views/RPCs agregadas no schema crm | P2 | feito na branch (Fase 07b), aguarda QA |
| Exportação CSV e relatórios semanais/mensais | reports | Controle comercial | Dashboard | Geração no cliente a partir de consultas reais | P2 | feito na branch (Fase 07b), aguarda QA |
| N2: travar a linha em `update_member` e `set_member_active` (`FOR UPDATE`) | members | Evitar que dois admins sobrescrevam um ao outro ao mesmo tempo | Fase 05.1 | Ajuste nas funções do banco | P3 | planejado |
| Passar também os clientes sem negócio ao excluir um membro | members / clients | Hoje o cliente que ele cadastrou sem negócio fica visível só para supervisor para cima | Excluir membro (022) | Coluna de responsável no cliente | P3 | em análise |
| Matriz de permissões | members | Regras finas de acesso | Fase 08 | Evolução de `crm.members` (os 4 cargos fixos entraram na Fase 05.1) | P3 | planejado |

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
| Testes E2E em Firefox/Safari e com leitor de tela | Fase 05 testada só no Chromium | planejado (Fase 08) |
| Teste remoto de vínculo desativado e perfil bloqueado | Exige alterar `public.user_companies`/`profiles` com privilégio; hoje coberto só no PGlite (o conector bloqueia SQL de alteração sem confirmação manual) | planejado |
| Teste de recuperação de senha por e-mail no dev | Os usuários de teste usam `example.com` (sem caixa de entrada); validar com um e-mail real do José ou SMTP próprio. O Supabase Free envia poucos e-mails por hora | planejado |
| Proteção contra senhas vazadas (Auth) | Aviso do Security Advisor no dev; avaliar também na produção (é configuração do Lion Systems) | em análise |
