# Fase 07 (Relatórios): conferência de QA e Segurança (etapa 07c)

**Veredito: APROVADA** (14/12/2026). Os números da tela batem com a conta de conferência em todos os cargos e não há falha de segurança. Ficam pontos de gravidade baixa, que não bloqueiam.

- **Revisado:** branch `feat/fase-07-relatorios`, commits `e15e9bd` (dados) e `3f29a43` (telas e CSV).
- **Ambiente:** só o Supabase de desenvolvimento e um banco local descartável. Chromium, 320, 360 e 1366 px; Excel em português. Produção não acessada. Sem merge, push, publicação ou mudança em código de produto.

## Resultado

| Ponto | Situação |
| --- | --- |
| Números por cargo | Admin, gerente, supervisor e dois vendedores, em 8 combinações de período e filtro: cartões, tabela e motivos batem. A tela mostra os mesmos valores |
| Virada do mês e da semana (Fortaleza) | Certo, também com o aparelho em outro fuso |
| Vendedor | Só os próprios números; sem tabela do time nem filtro de vendedor. Pedindo pela API o número de outra pessoa, vem vazio |
| Sem login, outra empresa, desativado, primeiro acesso | Nada, nas funções e nas tabelas |
| Nomes na tabela por vendedor | Só gente desta empresa. "Teste CRM NO_MEMBER" e "INACTIVE" viraram vendedores ativos do dev na Fase 05.1, de propósito: o nome confunde, mas não é vazamento |
| CSV e permissões | Batem com os cartões e só trazem o que a pessoa vê nas outras telas. Empresa B não recebe nada da A |
| CSV no Excel | `;`, BOM, acentos e vírgula decimal certos. Nenhuma célula virou fórmula, inclusive `=HYPERLINK(...)` |
| Mais de 1000 linhas | A paginação junta tudo, sem repetir (testado com resposta simulada, até 2500) |
| Regras de exportação do Frontend | Coerentes com o PLANO 6c e explicadas nos botões |
| Sem internet (sinal ruim e modo avião) | Com números na tela: faixa de aviso e números mantidos. Sem números: tela de erro com "Tentar de novo". Exportar não baixa arquivo pela metade |
| Datas erradas ou impossíveis | A tela não cai e não exporta |
| Celular 360 e 320 px | Sem rolagem lateral, com nome enorme, valor enorme e motivo sem espaço |
| Segurança | Funções rodam com as permissões de quem chama; sem segredo no diff; sem dependência nova |

## Achados (nenhum bloqueia)

**R1 (Baixo): "Atividades atrasadas" pode divergir entre vendedor e supervisor.**

- Como reproduzir: o supervisor cria para o vendedor A uma atividade no negócio do vendedor B, e o negócio é arquivado.
- O que acontece: o relatório do vendedor A continua contando a atividade (3); o do supervisor, olhando o mesmo vendedor A, não conta (2). Pela D42 ela não deveria contar.
- Causa: o vendedor A não enxerga o negócio do colega, então o banco não sabe, para ele, que foi arquivado.
- Sem exposição de dado. Só acontece com atividade em negócio de outra pessoa; ao trocar o responsável do negócio, as tarefas em aberto já acompanham.
- Sugestão: conferir o arquivamento por uma função interna, sem abrir o negócio ao vendedor. Vale olhar o Calendário, que usa a mesma regra. Responsável: Backend.

**R2 (Baixo, visual): vendedor desativado com números aparece na tabela sem a marca "(inativo)".** O filtro de vendedor já marca. Responsável: Frontend.

### Observações

- O CSV de atividades traz as marcadas ou concluídas no período. Uma atrasada de meses atrás conta no cartão "Atrasadas", mas não sai no CSV "deste mês".
- No Excel, o apóstrofo de proteção aparece na célula (por exemplo `'=1+1`). É o esperado.
- Dados de teste no dev: há contas de teste ativas como vendedores da empresa A, e elas aparecem zeradas na tabela.
- O cliente "[E2E] Cliente 2026-12-14 04:06", citado pelo Arquiteto, não aparece mais como ativo no dev. Nada a limpar.

## Testes novos (do QA, não são do produto)

`tests/e2e/fase07c-qa.e2e.ts`. Com o `npm run dev` aberto:

```
node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase07c-qa.e2e.ts
```

O caso R1 fica marcado como pendência (`todo`) até ser corrigido.

## Números

| Verificação | Resultado |
| --- | --- |
| `fase07c-qa` (meu) | 28 passaram, 1 pendência (R1) |
| `fase07b-relatorios` (do Frontend) | 7/7 |
| `npm test` | 355/355 |
| `npm run test:db` / `test:remote` (dev) | 226/226 e 49/49 |
| `npm run test:e2e` | 108 passaram, 0 falhas, 1 pendência já conhecida (`todo`) |
| `npm run build` (inclui o lint) | Sem erros |
| `npm audit --omit=dev` | 0 vulnerabilidades |

As 11 falhas em cascata do `clientes.e2e.ts`, vistas pelo Frontend, não se repetiram.

**Não testado:** Safari, Firefox, aparelho real e mais de 1000 linhas reais no banco.

---

# Reteste 07d (14/12/2026)

Branch `fix/fase-07d-ajustes`, código da `9cbf857` (os commits seguintes só mexem no `PLANO.md`). Só o banco de dev.

## Resultado

**APROVADA.** Nenhum achado alto ou médio. Os achados baixos não bloqueiam.

| Item | Resultado |
| --- | --- |
| R1: arquivado não conta para ninguém | ✓ Vendedor A e supervisor com o mesmo número (1 atrasada, 1 concluída) no cartão, na tabela, no Calendário e no CSV. Antes de arquivar: 5 e 3 para os dois. |
| Funções novas (`countable_*`) | ✓ Sem login recusado; outra empresa, senha provisória e desativado recebem nada; 65 combinações de filtro não revelaram origem, etapa nem dado de colega. |
| R2: "(inativo)" | ✓ Na tabela, na lista do celular e no CSV (ver B2). |
| G3: ficha em 320 px | ✓ A página não rola de lado, nem com nome e e-mail enormes ou cliente arquivado. Só as abas rolam (417 px em 246 px) e "Histórico" é alcançável. |
| G4: "Voltar ao padrão" sem internet | ✓ Avisa, bloqueia "Salvar" e mostra o salvo depois de "Tentar de novo" (ver B3). |

## Os dois efeitos a julgar

- **Atividade no negócio de um colega sai dos totais filtrados (inclui tarefa concluída de negócio repassado): baixo, aceitável.** Medido: concluídas da equipe com filtro de origem, 1 antes do repasse e 0 depois. Só afeta a visão filtrada e não expõe dado. Sugestão: uma linha na tela avisando, porque hoje só o `REPORTS.md` explica.
- **O vendedor percebe que o negócio do colega foi arquivado: baixo, aceitável.** Ele só deduz isso sobre um negócio ligado a uma atividade dele.

## Achados (nenhum bloqueia)

**B1 (Baixo, anterior à 07d): erro desconhecido do banco aparece cru na tela do funil.**
- Como reproduzir: em `/funil/configuracoes`, fazer o `DELETE` de `company_settings` responder 500 e clicar em "Voltar ao padrão".
- O que acontece: o aviso mostra o texto técnico recebido (`internal error: relation ...`).
- Causa: `fail()` em `src/modules/sales-pipeline/services/pipeline-service.ts` repassa `error.message` quando não conhece o código. Vale para o funil todo. Responsável: Frontend.

**B2 (Baixo): vendedor desativado com o sistema já aberto fica sem "(inativo)" na tabela e no CSV até recarregar a página.** A lista da equipe é guardada por até 5 minutos. Responsável: Frontend.

**B3 (Baixo): o aviso "não confirmado" se perde ao sair da tela e voltar ainda sem internet.** O campo mostra o valor antigo guardado (5), com a faixa "Sem conexão" e "Salvar" bloqueado; no banco já está o padrão. Responsável: Frontend.

**B4 (Baixo, só desenvolvimento): `npm audit` aponta o `esbuild` 0.27.3 a 0.28.0** (servidor local no Windows pode ter arquivo lido). `npm audit --omit=dev` = 0 e a 07d não mexeu em dependências. Correção: `npm audit fix`.

### Observações

- A migration 018 precisa estar no banco antes de publicar o app (já está no `DATABASE.md`).
- A primeira rodada de `fase06f-sem-internet-digitado`, antes de o computador reiniciar, teve 6 falhas no modo "sinal ruim". Rodada sozinha depois: 18/18. Provável lentidão da máquina, não comprovado.
- O `fase07c-qa.e2e.ts` (teste do QA) foi ajustado pelo Backend nesta branch. Revisei: bate com a regra documentada, mas o cálculo esperado dele passou a espelhar a regra do servidor.
- Restam no dev clientes "[E2E]" antigos sem negócio, de suítes anteriores. Os dados das minhas marcas (`qa06t`, `qa07c`, `qa07d`) e as contas de QA ficaram limpos ou desativados.

## Testes novos (do QA)

`tests/e2e/fase07d-qa.e2e.ts`: 14 casos; o de B1 fica como pendência (`todo`).

## Números

| Verificação | Resultado |
| --- | --- |
| `npm test` | 360/360 |
| `npm run test:db` / `test:remote` (dev) | 231/231 e 49/49 |
| `npm run lint` / `build` | Sem erros |
| `npm run test:e2e` | 108 passaram, 0 falhas, 1 `todo` |
| `fase07d-qa` (meu) | 13 passaram, 0 falhas, 1 `todo` (B1) |
| `fase07c-qa` / `fase07d-ajustes` / `fase07b-relatorios` | 30/30, 11/11, 7/7 |
| `calendario-fase06` / `fase06-api` | 28/28, 25/25 |
| `fase06e-aviso-data` / `fase06e-sem-internet` | 3/3, 25/25 |
| `fase06f-qa` / `fase06f-sem-internet-digitado` | 38/38, 18/18 |
| `fase06g-celular` / `fase06g-qa` | 6/6, 21/21 |
| `npm audit` | 1 baixa, só desenvolvimento (B4) |
| Segredos no diff e no build | Nenhum encontrado; build sem referência à produção |

**Não testado:** produção, Safari, Firefox, aparelho real, velocidade das funções novas com muito volume, abrir o CSV no Excel de novo e a releitura chegando no meio de "Voltar ao padrão" (não consegui provocar).
