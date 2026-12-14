# Fase 08 (vários funis): conferência de QA e Segurança (etapa 08c)

**Veredito: APROVADA** (14/12/2026). Não há achado crítico nem alto, e não há falha de segurança. Há **1 achado médio** (card repetido ao reenviar), que recomendo corrigir antes de publicar, e 6 baixos.

- **Revisado:** branch `feat/fase-08b-funis`, commit `4a2e0ad` (08a `75cff40` + 08b).
- **Ambiente:** só o Supabase de desenvolvimento. Chromium, 360 e 1366 px. Produção não acessada. Sem merge, push, publicação ou mudança em código de produto.

## Regras do PLANO 6d

| Regra | Resultado |
| --- | --- |
| Funil ativo com coluna aberta, de ganho e de perdido; tipo dessas não muda | ✓ em uso normal. Falha só com dois pedidos simultâneos (B1) |
| Coluna ou funil com card não se apaga, só se desativa (card arquivado conta) | ✓ (ver B2 e B3) |
| "Vendas" não se apaga, não se desativa, não perde a marca | ✓ |
| Card só anda no próprio funil, por nenhum caminho de edição | ✓ |
| "Enviar para outro funil": card novo na 1ª coluna, ligado nos dois sentidos, original intacto | ✓ (ver M1) |
| Vendedor envia só o seu, sem trocar responsável; supervisor, gerente e admin trocam | ✓ |
| Nome de coluna único no funil, repetível entre funis | ✓ na tela e nas funções (ver B5) |
| Só admin altera funis e colunas, testado pela API (funções e gravação direta) | ✓ |
| Prazo de "parado" por funil: só gerente e admin, 1 a 365 | ✓ |
| Toda mudança no histórico, com quem fez | ✓ |
| Números do funil Vendas não mudam com a migration 019 | ✓ (teste de antes e depois no banco local; enviar card também não muda) |
| Filtro de funil nos Relatórios, funil no Calendário, coluna "Funil" no CSV | ✓ |

## Segurança

- Sem login: não lê funis nem executa nenhuma das funções testadas.
- Outra empresa: não vê os funis, não altera e não envia card desta.
- Gerente, supervisor e vendedor: recusados ao alterar funis e colunas.
- Origem do card ("veio de") não se forja nem se edita.
- Diff sem senha ou chave; sem `dangerouslySetInnerHTML`; `npm audit` = 0.

## Achados

**M1 (Médio): o mesmo card pode ser enviado duas vezes e virar card repetido.**
- Como reproduzir: abrir um card, "Enviar para outro funil", e cortar a internet depois que o pedido sai (o banco grava, a resposta não volta). A tela mostra "Sem conexão... tente de novo" com o diálogo aberto. Clicar de novo em "Enviar card" cria o segundo.
- Pela API: chamar `enviar_para_outro_funil` duas vezes cria 2 cards; três chamadas simultâneas criam mais 3.
- Efeito: dado duplicado, com o mesmo cliente e valor no funil de destino. Dá para arquivar o repetido.
- Sugestão: a função travar o card original e recusar (ou pedir confirmação) se já houver card dele, não arquivado, no funil de destino; a tela reler os links depois de erro de rede. Responsável: Backend e Frontend.

**B1 (Baixo): duas desativações ao mesmo tempo deixam o funil sem coluna de ganho (ou de perdido).**
- Como reproduzir: funil com duas colunas "ganho"; chamar `set_stage_active(..., false)` para as duas juntas. Falhou de 1 a 2 vezes em 15, nos dois tipos.
- Precisa de dois administradores (ou duas chamadas diretas) no mesmo instante.
- Sugestão: travar a linha do funil (`FOR UPDATE`) na conferência das colunas. Responsável: Backend.

**B2 (Baixo): card movido no mesmo instante em que a coluna é desativada fica numa coluna desativada.**
- Como reproduzir: `move_opportunity` para a coluna X junto com `set_stage_active(X, false)`. De 2 a 4 vezes em 15.
- Efeito (lido no código, não visto na tela): o card some do quadro, que só mostra colunas ativas. Continua no banco e volta se a coluna for reativada.
- Sugestão: travar a coluna (`FOR SHARE`) ao mover o card. Responsável: Backend.

**B3 (Baixo): coluna só com card arquivado oferece "Apagar", e o banco recusa.**
- Como reproduzir: mover um card para uma coluna nova, arquivar o card, abrir "Funis e colunas" e apagar a coluna. A tela diz para mover os cards, que não aparecem. No diálogo de funil a contagem é a mesma (lido no código).
- Sugestão: explicar que há card arquivado e oferecer só "desativar". Responsável: Frontend.

**B4 (Baixo): o limite de 20 "propostas pendentes" conta colunas de funis desativados.**
- Como reproduzir: marcar 20 colunas somando um funil extra, desativar o funil, abrir "Regras do funil", marcar mais uma e salvar. Recusa com "No máximo 20" tendo só 3 marcadas na tela.
- Saída para o usuário hoje: reativar o funil e desmarcar, ou "Voltar ao padrão".
- Sugestão: não contar as escondidas, ou dizer onde elas estão. Responsável: Frontend (o banco também limita a 20).

**B5 (Baixo): pela API, o admin cria "  Vistoria  " ao lado de "Vistoria".**
- Como reproduzir: `insert` direto em `pipeline_stages` com espaços sobrando. A tela e `create_stage` não deixam.
- Sugestão: cortar os espaços no gatilho da coluna, como já é feito no nome do funil. Responsável: Backend.

**B6 (Baixo): em 360 px o seletor de funis corta os últimos nomes sem indicar que dá para rolar.**
- São 453 px de conteúdo em 328 px. Rolando, "Instalação" é alcançada e a página não rola de lado.
- Sugestão: sombra ou degradê na borda direita. Responsável: Frontend.

## B1 a B3 da 07d

| Item | Situação |
| --- | --- |
| Erro cru do banco na tela | Corrigido (também no renomear funil). O `todo` do `fase07d-qa` já passa e pode ser removido |
| "(inativo)" só após recarregar | Corrigido, na tabela e no CSV |
| Aviso "não confirmado" perdido ao voltar sem internet | Corrigido |

## Números

| Comando | Resultado |
| --- | --- |
| `npm test` | 403/403 |
| `npm run lint` / `npm run build` | ok / ok (aviso de pacote maior que 500 kB) |
| `npm audit` | 0 vulnerabilidades |
| `test:remote` | 50/50 |
| e2e completo (todos os `tests/e2e/*.e2e.ts`, antes dos meus) | 341: 339 passam, 0 falham, 2 `todo` |
| `tests/e2e/fase08c-qa.e2e.ts` (novo, API) | 21: 16 passam, 0 falhas, 5 `todo` (M1, B1 duas vezes, B2, B5) |
| `tests/e2e/fase08c-tela.e2e.ts` (novo, telas) | 6: 3 passam, 0 falhas, 3 `todo` (M1, B3, B4) |

Os testes de disputa (B1 e B2) dependem de tempo: um `todo` deles pode passar numa rodada sem o problema estar corrigido.

```
node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase08c-qa.e2e.ts
node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase08c-tela.e2e.ts
```

(o segundo com o `npm run dev` aberto). Imagens: `C:\Users\Dell\OpenBot\Shared\lion-08c-capturas\`.

## Não testado

- Celular de verdade e Safari: só Chromium com tela de celular.
- O efeito de B2 no quadro (lido no código).
- A migration 019 com o volume de produção.

## Estado do banco de dev ao terminar

- Funis, colunas, regras e origens iguais ao começo (as posições de "Compras" foram renumeradas depois dos testes).
- Cliente e negócio ativos do José sem nenhuma alteração.
- Nenhum cliente ou card `[E2E]` ativo. As suítes antigas deixaram 2 clientes `[E2E]` na rodada completa; foram arquivados. Vale corrigir a limpeza delas.
- Contas de QA desativadas; 6 membros ativos, como antes.
- **Banco liberado.**
