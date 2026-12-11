# Funil de vendas

| | |
|---|---|
| Módulo | `sales-pipeline` |
| Entrega | Fase 03 (11/12/2026) |
| Rota | `/funil` |
| Status | **Disponível.** Integrado ao banco (`lion-crm-dev`), testado (banco, domínio e E2E). Produção depende de autorização para aplicar a migration 006. |

## Objetivo

Tela principal do Lion CRM: Kanban das oportunidades comerciais, do lead recebido à venda ganha ou perdida, com histórico completo de cada movimentação.

## Funcionalidades

- Kanban com as etapas ativas da empresa (9 padrão), rolagem horizontal, coluna com quantidade e soma dos valores.
- **Arrastar e soltar** com mouse, toque (pressão longa de ~0,2 s) e teclado (Espaço pega, setas trocam de etapa, Espaço solta, Esc cancela). Alternativa sem arrastar: menu "⋯ → Mover para" no card.
- Card: cliente, telefone (toque liga), cidade/UF, tipo de projeto, valor estimado, responsável, origem, data de entrada, última movimentação, próxima atividade, selo **Atividade atrasada** (borda vermelha) e **Parada** (borda amarela), motivo nas vendas perdidas.
- Painel de detalhes (abre ao clicar ou Enter): resumo, troca de responsável, edição (título, tipo, valor, origem, previsão), **Atividades** (criar próxima, registrar contato realizado, concluir), **Observações**, **Histórico** (quem, quando, de qual etapa para qual), mover etapa, ligar, arquivar.
- **Nova oportunidade**: cliente já cadastrado (sugestões por nome ou telefone para não duplicar) ou cadastro rápido (nome, tipo PF/PJ, telefone, WhatsApp, cidade, UF, e-mail). Dados da oportunidade: tipo de projeto, título, valor, origem, responsável, etapa inicial, previsão de fechamento.
- Pesquisa sem acentos por cliente, título, cidade, tipo de projeto e telefone.
- Foco rápido: Todas, Paradas, Atrasadas, Propostas pendentes, Perdidas. Filtros: responsável (todos, meus, sem responsável, membro), origem, período de entrada.
- Indicadores (sobre o que está filtrado): em aberto (quantidade e valor), ganhas (quantidade e valor), perdidas, conversão (ganhas ÷ decididas; "—" quando não há decisões), paradas, atrasadas. Paradas, atrasadas e perdidas são clicáveis e aplicam o foco.
- Atualização automática a cada 30 s e ao voltar para a aba. Movimento otimista: a tela muda na hora e volta atrás, com aviso, se o banco recusar.
- Empresa sem etapas: o admin comercial cria as etapas padrão pelo botão "Configurar etapas padrão".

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
| **Parada** = aberta e 7+ dias sem mudar de etapa | `domain/pipeline.ts` (`STALLED_DAYS`) — a confirmar com o responsável |
| **Atrasada** = aberta com próxima atividade vencida | `domain/pipeline.ts` |
| **Propostas pendentes** = etapas `proposal_drafting` e `proposal_sent` | `domain/pipeline.ts` |
| Exclusão física só por admin; na tela existe apenas **arquivar** | RLS |

## Estrutura de dados

`crm.opportunities`, `crm.pipeline_stages` (com `stage_key`), `crm.lead_sources`, `crm.clients`, `crm.activities`, `crm.notes`, `crm.audit_log`. Funções: `move_opportunity`, `create_opportunity`, `company_directory`, `setup_company_defaults`. Detalhes em [DATABASE.md](../DATABASE.md).

## Organização do código

```
src/modules/sales-pipeline/
├── module.ts                      manifesto (status available, wide)
├── types.ts                       tipos espelhando o schema crm
├── domain/pipeline.ts             regras puras: parada, atraso, filtros, indicadores, formatação, validação
├── domain/labels.ts               rótulos (tipos de atividade, tons de etapa, campos do histórico)
├── services/pipeline-service.ts   acesso ao banco (crmDb(), RPCs)
├── hooks/use-pipeline.ts          React Query (consultas, mutações otimistas, atualização automática)
├── components/
│   ├── kanban-board.tsx           DndContext, colunas, overlay, acessibilidade
│   ├── opportunity-card.tsx       card e menu "Mover para"
│   ├── pipeline-stats.tsx         indicadores
│   ├── pipeline-filters.tsx       pesquisa, foco rápido, filtros
│   ├── move-dialog.tsx            confirmação de movimento / motivo de perda
│   ├── new-opportunity-dialog.tsx nova oportunidade + detecção de duplicidade
│   └── opportunity-sheet.tsx      painel de detalhes (resumo, atividades, observações, histórico)
└── pages/pipeline-page.tsx
```

Componentes do design system usados: `Card`, `Badge`, `Button`, `Dialog`, `Sheet`, `Tabs`, `Menu`, `Input/Select/Textarea/FormField`, `Avatar`, `EmptyState/ErrorState/Skeleton`.

## Rotas

`/funil`

## Integrações

- Entrada futura de leads (WhatsApp, formulários, importação) chamará `crm.create_opportunity` por servidor.
- Ganho poderá gerar OS no Lion Systems (futuro, ver [INTEGRATIONS.md](../INTEGRATIONS.md)).
- Calendário (Fase 06) reutilizará `crm.activities`; atrasos já aparecem no funil.

## Dependências

Clientes (cadastro rápido aqui; CRUD na Fase 04), Membros (responsáveis via `company_directory`; CRUD na Fase 05), `@dnd-kit/core`.

## Testes

- `supabase/tests/crm-pipeline.test.ts` (23): etapas padrão, criação atômica, isolamento entre empresas, concorrência, motivo de perda (inclusive tentativa de burla por UPDATE direto), reabertura, etapa inativa, arquivada, próxima atividade, diretório, anon.
- `tests/sales-pipeline-domain.test.ts` (16): parada, atraso, filtros, busca, agrupamento, indicadores, formatação, validação.
- `tests/e2e/funil.e2e.ts` (8, Playwright, Supabase de dev): criar, arrastar (persistência após recarregar), histórico, atividades, observação, perda com motivo, pesquisa/foco, celular sem rolagem horizontal e tema escuro, arquivar.

## Funcionalidades futuras

Etapas configuráveis pela interface, restaurar arquivadas, tempo real, ordenação manual, forecast, distribuição automática de leads (ver [FUTURE.md](../../FUTURE.md)).

## Pendências

- Confirmar com o responsável: 7 dias para "parada" e quais etapas contam como "proposta pendente".
- Aplicar as migrations em produção (somente com autorização expressa).

## Histórico de alterações

| Data | Alteração |
|---|---|
| 2026-12-11 | Documento criado na Fase 02 (planejamento). |
| 2026-12-11 | Fase 03 entregue: Kanban, movimentação com histórico e concorrência, detalhes, atividades, observações, filtros, indicadores, migration 006, testes de banco/domínio/E2E. |
