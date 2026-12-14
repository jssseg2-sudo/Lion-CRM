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
