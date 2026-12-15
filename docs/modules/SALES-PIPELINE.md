# Funil de vendas

| | |
|---|---|
| Módulo | `sales-pipeline` |
| Entrega | Fase 03 (11/12/2026) |
| Rota | `/funil` e `/funil/configuracoes` (Fase 05) |
| Status | **Disponível.** Integrado ao banco (`lion-crm-dev`), testado (banco, domínio e E2E). Produção depende de autorização para aplicar a migration 006. |

## Objetivo

Tela principal do Lion CRM: Kanban das oportunidades comerciais, do lead recebido à venda ganha ou perdida, com histórico completo de cada movimentação.

## Funcionalidades

- Kanban com as etapas ativas da empresa (9 padrão), rolagem horizontal, coluna com quantidade e soma dos valores.
- **Arrastar e soltar** com mouse, toque (pressão longa de ~0,2 s) e teclado (Espaço pega, setas trocam de etapa, Espaço solta, Esc cancela). Alternativa sem arrastar: menu "⋯ → Mover para" no card.
- Card: cliente, telefone (toque liga), cidade/UF, tipo de projeto, valor estimado, responsável, origem, data de entrada, última movimentação, próxima atividade, selo **Atividade atrasada** (borda vermelha) e **Parada** (borda amarela), motivo nas vendas perdidas.
- **Respeito ao cargo** (Fase 05.1): o vendedor vê e cria só o que é dele (sem filtro nem campo de responsável). Supervisor para cima vê a equipe e tem **Passar para outro vendedor** no painel do negócio (ou deixar sem responsável); as tarefas abertas vão junto, pelo banco. Tarefa nova no negócio fica com o responsável por ele.
- Ficha do card (abre ao clicar ou Enter), com as abas **Resumo** ("Onde está", "Responsáveis", dados e edição) e **Atividades** (registrar próxima atividade, contato feito ou nota; pendentes; **linha do tempo**), além de mover etapa, enviar para outro funil, ligar e arquivar. Ver "Telas do card único".
- **Nova oportunidade**: cliente já cadastrado (sugestões por nome ou telefone para não duplicar) ou cadastro rápido (nome, tipo PF/PJ, telefone, WhatsApp, cidade, UF, e-mail). Dados da oportunidade: tipo de projeto, título, valor, origem, responsável, etapa inicial, previsão de fechamento.
- Pesquisa sem acentos por cliente, título, cidade, tipo de projeto e telefone.
- Foco rápido: Todas, Paradas, Atrasadas, Propostas pendentes, Perdidas. Filtros: responsável (todos, meus, sem responsável, membro), origem, período de entrada.
- Indicadores (sobre o que está filtrado): em aberto (quantidade e valor), ganhas (quantidade e valor), perdidas, conversão (ganhas ÷ decididas; "—" quando não há decisões), paradas, atrasadas. Paradas, atrasadas e perdidas são clicáveis e aplicam o foco.
- Atualização automática a cada 30 s e ao voltar para a aba. Movimento otimista: a tela muda na hora e volta atrás, com aviso, se o banco recusar.
- Empresa sem etapas: o gerente ou administrador cria as etapas padrão pelo botão "Configurar etapas padrão".
- **Regras do funil por empresa** (Fase 05; gerente e administrador desde a 05.1, em `/funil/configuracoes`; botão "Regras do funil" no topo do funil): dias para "parada" (1 a 365) e etapas abertas que contam como "propostas pendentes". Botões "Salvar regras" e "Voltar ao padrão". O funil lê as regras (`fetchPipelineRules`) e as repassa a cards, painel, indicadores e filtros: o texto "Paradas" e o indicador "N+ dias sem mover" acompanham o valor salvo. Se as regras não puderem ser lidas, o funil segue com o padrão e avisa na tela. Vendedor ou supervisor que abrir a página vê aviso de que não pode alterar.

## Regras de negócio

| Regra | Onde é garantida |
|---|---|
| Toda movimentação registra data/hora, usuário, etapa anterior e nova (ids e **nomes**) | Gatilho `crm.tg_audit` (`stage_changed`) |
| Movimento sobre card já movido por outra pessoa é recusado (não sobrescreve) | `crm.move_opportunity` (erro `PT409`, HTTP 409) |
| "Venda perdida" exige motivo (mín. 3 caracteres, máx. 1000) e não pode ficar sem motivo | Gatilho `crm.tg_opportunity_stage` + validação na tela |
| Reabrir venda perdida limpa motivo e `lost_at` (o motivo antigo fica no histórico) | Gatilho |
| Etapa de destino precisa estar ativa; card arquivado não se move | Gatilho / `move_opportunity` |
| Ganho preenche `won_at`; perda, `lost_at`; toda mudança de etapa, `last_movement_at` | Gatilho |
| Próxima atividade = menor vencimento entre as atividades abertas | Gatilho `crm.tg_sync_next_activity` |
| Responsável deve ser membro comercial ativo | Gatilho `crm.tg_validate_owner` |
| Criação de cliente + oportunidade é atômica | `crm.create_opportunity` |
| **Parada** = aberta e N+ dias sem mudar de etapa (padrão 7; ajustável por empresa) | `domain/pipeline.ts` (`PipelineRules.stalledDays`, lida de `crm.company_settings`) |
| **Atrasada** = aberta com próxima atividade vencida | `domain/pipeline.ts` |
| **Propostas pendentes** = etapas escolhidas pelo admin (padrão `proposal_drafting` e `proposal_sent`) | `domain/pipeline.ts` (`PipelineRules.proposalStageKeys`) |
| Exclusão física só por admin; na tela existe apenas **arquivar** | RLS |

## Estrutura de dados

`crm.opportunities`, `crm.pipeline_stages` (com `stage_key`), `crm.company_settings` (Fase 05), `crm.lead_sources`, `crm.clients`, `crm.activities`, `crm.notes`, `crm.audit_log`. Funções: `move_opportunity`, `create_opportunity`, `company_directory`, `setup_company_defaults`. Detalhes em [DATABASE.md](../DATABASE.md).

## Organização do código

```
src/modules/sales-pipeline/
├── module.ts                      manifesto (status available, wide)
├── types.ts                       tipos espelhando o schema crm
├── domain/pipeline.ts             regras puras: parada, atraso, filtros, indicadores, formatação, validação (aceitam `rules`)
├── domain/labels.ts               rótulos (tipos de atividade, tons de etapa, campos do histórico)
├── services/pipeline-service.ts   acesso ao banco (crmDb(), RPCs)
├── services/pipeline-settings-service.ts  regras por empresa (company_settings)
├── hooks/use-pipeline.ts          React Query (consultas, mutações otimistas, atualização automática, regras)
├── components/
│   ├── funnel-menu.tsx            botão "Funil: …" do quadro, com a lista de funis e, para a gestão, a configuração
│   ├── kanban-board.tsx           DndContext, colunas, overlay, acessibilidade
│   ├── opportunity-card.tsx       card e menu "Mover para"
│   ├── pipeline-stats.tsx         indicadores
│   ├── pipeline-filters.tsx       pesquisa, foco rápido, filtros
│   ├── move-dialog.tsx            confirmação de movimento / motivo de perda
│   ├── new-opportunity-dialog.tsx nova oportunidade + detecção de duplicidade
│   ├── opportunity-sheet.tsx      ficha do card (abas Resumo e Atividades)
│   ├── card-overview.tsx          "Onde está" e os papéis do card
│   ├── card-activities.tsx        registrar, pendentes e linha do tempo
│   ├── card-settings.tsx          papel do setor, sequência entre funis e papéis do card
│   └── send-to-pipeline-dialog.tsx enviar para outro funil
└── pages/
    ├── pipeline-page.tsx          o funil
    └── pipeline-settings-page.tsx regras do funil (gerente e administrador)
```

Componentes do design system usados: `Card`, `Badge`, `Button`, `Dialog`, `Sheet`, `Tabs`, `Menu`, `Input/Select/Textarea/FormField`, `Avatar`, `EmptyState/ErrorState/Skeleton`.

## Tela do funil

Os controles ficam no cabeçalho do app (`layout/header-slot.tsx`), e o quadro ocupa o resto da altura:

- **Computador:** faixa 1 com o título "Funil", o botão "Funil: …", "Resumo", "Nova oportunidade" e a empresa; faixa 2 com pesquisa, foco rápido e "Filtros". Abaixo de 1280 px o foco rápido desce para uma linha própria; a partir de 1800 px tudo cabe em uma faixa.
- **Celular:** o botão "Funil: …" faz o papel do título, ao lado de "Resumo" e "Nova"; abaixo, pesquisa e "Filtros", depois o foco rápido.
- **Celular deitado (até 500 px de altura):** a página rola inteira e o quadro tem 18rem.

Para gerente e administrador, o botão "Funil: …" também leva a "Funis e colunas" e "Regras do funil", sem precisar abrir o Resumo.

"Resumo" abre o título "Oportunidades em andamento", os indicadores e os atalhos de configuração; começa fechado e a escolha fica no navegador (`lion-crm-ui`). Com um foco ativo e o resumo fechado, um selo com o nome do foco aparece antes da pesquisa (na faixa única ele some, porque a aba marcada fica ao lado). Os filtros avançados abrem acima do quadro. Avisos (funil desativado, regras não carregadas, limite de cards, dados desatualizados) ficam sempre visíveis.

## Rotas

`/funil`, `/funil/configuracoes` (gerente e administrador)

## Integrações

- Entrada futura de leads (WhatsApp, formulários, importação) chamará `crm.create_opportunity` por servidor.
- Ganho poderá gerar OS no Lion Systems (futuro, ver [INTEGRATIONS.md](../INTEGRATIONS.md)).
- Calendário (Fase 06) reutilizará `crm.activities`; atrasos já aparecem no funil.

## Dependências

Clientes (cadastro rápido aqui; CRUD na Fase 04), Membros (responsáveis via `company_directory`; CRUD na Fase 05, mantido o `company_directory` como fonte do seletor), `@dnd-kit/core`.

## Testes

- `supabase/tests/crm-pipeline.test.ts` (23): etapas padrão, criação atômica, isolamento entre empresas, concorrência, motivo de perda (inclusive tentativa de burla por UPDATE direto), reabertura, etapa inativa, arquivada, próxima atividade, diretório, anon.
- `tests/sales-pipeline-domain.test.ts` (16): parada, atraso, filtros, busca, agrupamento, indicadores, formatação, validação.
- `tests/e2e/funil.e2e.ts` (8, Playwright, Supabase de dev): criar, arrastar (persistência após recarregar), linha do tempo, atividades, nota, perda com motivo, pesquisa/foco, celular sem rolagem horizontal e tema escuro, arquivar.
- `tests/card-domain.test.ts` (5): responsável no funil, selo "Também em", responsável automático e filtros da linha do tempo.
- `tests/e2e/fase081b-card.e2e.ts` (4): "Onde está" e responsáveis, nota e atividade no funil de quem registra, filtros, vendedor só consulta, sequência entre funis e papel do setor.

## Funcionalidades futuras

Etapas configuráveis pela interface, restaurar arquivadas, tempo real, ordenação manual, forecast, distribuição automática de leads (ver [FUTURE.md](../../FUTURE.md)).

## Pendências

- Os 7 dias e as etapas de proposta são só o padrão: cada empresa ajusta em `/funil/configuracoes`.
- Aplicar as migrations em produção (somente com autorização expressa).

## Vários funis (Fase 08a, migration 019)

Cada empresa tem vários funis (quadros), cada um com as próprias colunas: **Vendas** (o funil que já existia), **SDR**, **Projetos**, **Compras** e **Instalação**. As telas ainda mostram só Vendas; esta seção é o que elas usam para mostrar os outros.

### Regras (garantidas no banco)

- Só o **administrador** cria e edita funis e colunas. "Dias para parada" do funil: gerente e administrador.
- "Vendas" não pode ser apagado nem desativado.
- Todo funil ativo tem pelo menos 1 coluna aberta, 1 de ganho e 1 de perdido ativas. O tipo da coluna não muda.
- Coluna ou funil com cards não é apagado (só desativado; coluna, depois de mover os cards).
- O card só anda entre colunas do próprio funil. Para outro funil: **Enviar para outro funil**, que cria um card novo na 1ª coluna aberta do destino, do mesmo cliente, ligado ao original. O original não muda.
- Quem enxerga o card pode enviá-lo. O vendedor não troca o responsável; supervisor, gerente e administrador podem.
- A visibilidade dos cards não mudou (vendedor só os dele).

### Serviços para as telas

Todos aceitam um último argumento opcional `db` (usado nos testes). Erros saem como `PipelineError`, em português.

| Serviço (arquivo em `services/`) | Uso |
|---|---|
| `fetchPipelines(empresa)` | Lista dos funis (`Pipeline`), inclusive desativados |
| `fetchStages(empresa, funil?, { includeInactive })` | Colunas. Sem funil = Vendas; `ALL_PIPELINES` = todos |
| `fetchOpportunities(empresa, funil?)` | Cards. Mesmo padrão |
| `createOpportunity(..., { pipeline_id })` | Sem `stage_id`, entra na 1ª coluna do funil pedido (ou Vendas) |
| `fetchPipelineRules(empresa, funil?)` | Regras do funil, com os "dias para parada" dele |
| `createPipeline`, `renamePipeline`, `reorderPipelines`, `setPipelineActive`, `deletePipeline`, `setPipelineStalledDays` | Administração dos funis |
| `createStage`, `renameStage`, `setStageColor`, `reorderStages`, `setStageActive`, `deleteStage` | Administração das colunas (cor `#RRGGBB` ou `null`) |
| `sendToPipeline(card, funil, responsável?)` | Enviar para outro funil |
| `fetchCardLinks(card)` | `{ origin, sent }`: "veio de" e "enviado para". `origin` nulo com `origin_opportunity_id` preenchido = card que a pessoa não vê |

`ALL_PIPELINES` está em `src/core/shared/pipelines.ts`.

Campos novos: `PipelineStage.pipeline_id`, `Opportunity.pipeline_id` e `origin_opportunity_id`, `CalendarActivity.pipeline_name`, `ClientOpportunity.pipeline`, `ReportQuery.pipelineId` (vazio = Vendas).

Histórico: o card de origem ganha a linha `action = 'sent_to_pipeline'`, com a frase pronta em `description`.

Códigos (`PipelineError.hint`): `has_cards`, `sales_pipeline`, `pipeline_columns`, `cross_pipeline`, `pipeline_inactive`, `duplicate_name`, `transfer_not_allowed`.

## Card único em vários funis (Fase 08.1, migration 021)

Substitui a cópia de card da Fase 08. Um negócio (um cliente, um título, um valor, um histórico) tem uma **passagem** por funil, cada uma com a sua etapa, o seu responsável e as suas datas.

### Regras (garantidas no banco)

- No máximo 1 passagem ativa por card e funil; enviar de novo, ou repetir o mesmo ganho, não duplica.
- O funil em que o card nasceu é o de origem: a passagem dele espelha o card e não pode ser retirada (arquive o card).
- **Sequência:** chegou à coluna de ganho (ou à coluna escolhida) do funil A, abre nos funis B, C…, na 1ª coluna aberta. Padrão: SDR → Vendas; Vendas → Financeiro, Projetos, Compras e Instalação; Instalação → Pós-venda. Laço e funil desativado são recusados.
- **Papéis:** 1 pessoa por papel em cada card. Se o funil tem "papel do setor", o responsável da passagem é quem ocupa o papel; papel vazio = passagem sem responsável. Funil sem papel do setor fica com o dono.
- **Quem vê:** o dono, quem tem papel no card, o responsável de qualquer passagem e a gestão. Quem vê o card vê tudo dele.
- **Quem move:** o responsável daquela passagem e supervisor para cima.
- **Quem distribui** papéis e responsáveis: supervisor, gerente e administrador. Sequência, lista de papéis e papel do setor: só administrador.
- **Números:** cada funil conta as suas passagens. "Vendas" é o padrão dos Relatórios; o vendedor soma só as passagens em que é o responsável.
- **Cópias antigas:** viraram passagens do card de origem (atividades e observações foram junto). A cópia fica arquivada, com `merged_into_id`.

### Serviços para as telas

| Serviço | Uso |
|---|---|
| `fetchOpportunities(empresa, funil)` | Kanban de um funil (lê a visão `crm.card_board`): além dos campos de antes, `passage_id`, `home_pipeline_id`, `responsible_id`, `other_pipeline_ids` |
| `sendToPipeline(card, funil, responsável?)` | Abre a passagem. O `id` devolvido é o **da passagem**, não o de um card novo. Se o card já está no funil, devolve a passagem que existe e **ignora o responsável informado** (trocar: `setPassageResponsible`) |
| `card-service.ts`: `fetchCardPassages`, `setPassageResponsible`, `removePassage` | Bloco "Onde está" |
| `fetchCardRoleTypes`, `fetchCardRoles`, `setCardRole` | Bloco "Responsáveis" |
| `createCardRole`, `renameCardRole`, `setCardRoleActive`, `setPipelineSectorRole` | Configuração de papéis (admin) |
| `fetchSequenceRules`, `createSequenceRule(de, para, coluna?)`, `updateSequenceRule`, `deleteSequenceRule` | Configuração da sequência (admin) |
| `fetchCardTimeline(card, { types, pipelineId })` | Linha do tempo com filtros |
| `addNote(empresa, card, cliente, texto, funil?)`, `addActivity({ ..., pipelineId })` | Sem funil, vale o de origem do card |

`fetchCardLinks` não é mais usado pelas telas; fica só enquanto o teste remoto do banco o importa.

Erros (`PipelineError.hint`): `not_responsible`, `transfer_not_allowed`, `stage_conflict`, `cross_pipeline`, `not_in_pipeline`, `pipeline_inactive`, `sequence_loop`, `home_passage`, `merged_card`, `role_inactive`, `role_in_use`, `owner_role`, `duplicate_name`, `has_cards`, `sales_pipeline`.

### Telas do card único (Fase 08.1b)

- **Quadro:** uma linha por passagem (`crm.card_board`). O selo "Também em …" mostra os outros funis; o nome no rodapé é o de quem cuida do card naquele funil.
- **Onde está:** cada funil com a coluna, o responsável, as datas e "Ir para o funil". A gestão troca o responsável ali mesmo (no funil de origem sem papel do setor, a troca é em "Passar para outro vendedor").
- **Responsáveis:** o vendedor do card e os demais papéis. Só a gestão atribui; os outros veem os papéis preenchidos.
- **Linha do tempo:** atividades, notas e movimentações de todos os funis, com filtro por tipo e por funil. Substitui as abas "Observações" e "Histórico". Alterações de campos e troca de responsável continuam no `audit_log`, mas não entram nela.
- **De qual funil é o registro:** nota ou atividade grava o funil por onde o card está aberto.
- **Botões por cargo:** "Mover etapa", "Mover para" (menu do card) e arrastar para quem cuida do card naquele funil ou a gestão (`canMoveCard`); "Editar informações" e "Arquivar" para o dono ou a gestão; "Enviar para outro funil" para o dono, um responsável de funil ou a gestão.
- **Configuração (admin),** em "Funis e colunas": abas "Funis" (com "Papel do setor"), "Sequência" e "Papéis do card".

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-14 | Fase 08.1b (Frontend): telas do card único, linha do tempo, papéis e sequência; atalhos de configuração no botão "Funil: …". |
| 2026-12-12 | Fase 05.1 (Frontend): telas respeitam o cargo e ganham "Passar para outro vendedor". |
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-11 | Fase 05 (Frontend): página `/funil/configuracoes` (dias para parada e propostas pendentes, salvar e voltar ao padrão) e o funil passou a usar `fetchPipelineRules` em cards, painel, indicadores e filtros (`focusOptions(rules)`). Conferido no dev em claro, escuro e celular. |
| 2026-12-11 | Fase 03 entregue: Kanban, movimentação com histórico e concorrência, detalhes, atividades, observações, filtros, indicadores, migration 006, testes de banco/domínio/E2E. |
