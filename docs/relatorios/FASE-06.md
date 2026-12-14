# Fase 06 (Calendário): conferência de QA e Segurança (etapa 06c)

**Veredito atual da correção 06g (celular e "Regras do funil"): APROVADA** (14/12/2026). G1 e G2 corrigidos, sem regressão e sem falha de segurança. 06f e 06e seguem aprovadas. O histórico está abaixo.

## Teste da 06g, celular e regras sem internet (14/12/2026)

- **Revisado:** branch `fix/fase-06g-celular`, commit `64bacc5` (3 linhas de código).
- **Ambiente:** só o Supabase de desenvolvimento e um banco local descartável. Produção não acessada. Sem merge, push, publicação ou mudança em código de produto.

### Resultado

| Item | Situação |
| --- | --- |
| G1: "Nova oportunidade" rolava para o lado | **Corrigido.** Em 360 e 320 px, pela ficha e pelo Funil, nome de cliente com mais de 80 caracteres (com e sem espaços): a janela não rola nem corta campo |
| G1: criar pelo Funil com cliente existente | 1 negócio gravado, nenhum cliente duplicado |
| G2: "Salvar regras" e "Voltar ao padrão" sem internet | **Corrigido**, com sinal ruim e em modo avião: aviso em cerca de 0,2 s e botão livre junto. Nada gravado sem rede e nada enviado sozinho |
| G2: com a rede de volta | O valor salvo aparece certo, também depois de recarregar |
| Segurança | Sem segredo no diff, sem dependência, migration ou `.env`; `npm audit --omit=dev`: 0 vulnerabilidades |

### Sobre os três testes instáveis

- **(c) "salvar 3 dias" lia 7: corrida do teste, não da G2.** Logo após recarregar, o campo aparece com o padrão 7 por um instante, antes de o valor salvo entrar. Reproduzido sem salvar nada, só atrasando a leitura. Já era assim antes da 06g. Teste corrigido: agora espera o valor.
- **(a) "hoje 23:30" virava atrasada:** a tarefa do teste passou para 23:59. Sobra só o último minuto do dia.
- **(b) "Nova atividade, modo avião":** não se repetiu (passou na bateria, mais 3 rodadas isoladas, e no teste do QA). Sem causa encontrada; acompanhar.

### Pontos para depois (nenhum bloqueia, os dois já existiam)

**G3 (Baixo): a ficha do cliente rola para o lado em telas menores que 353 px.** Como reproduzir: abra qualquer ficha em 320 px. Os três botões do cabeçalho não quebram de linha (`client-detail-page.tsx`, linha 128). Em 360 px está certo. Sugestão: `flex-wrap`. Responsável: Frontend.

**G4 (Baixo): "Voltar ao padrão" com a rede caindo logo depois de gravar.** O banco volta a 7 e o aviso de sucesso aparece, mas o campo ainda mostra o valor antigo, com a faixa "Sem conexão". "Tentar de novo" mostra 7. Antes da 06g era igual, só que com o botão preso por cerca de 16 s.

No mesmo caso, ao **salvar**, a tela mostra o que foi digitado, que é o que ficou no banco. Em nenhum caminho testado a tela voltou ao valor antigo depois de salvar.

### Testes ajustados ou novos (do QA, não são do produto)

- Novo: `tests/e2e/fase06g-qa.e2e.ts` (21 casos).
- `membros.e2e.ts`: espera o valor depois de recarregar, nos dois testes das regras.
- `calendario-fase06.e2e.ts`: tarefa de "hoje" às 23:59.

### Números

| Verificação | Resultado |
| --- | --- |
| `npm test` | 326/326 |
| `npm run test:db` / `test:remote` (dev) | 211/211 e 48/48 |
| `npm run test:e2e` | 107 passaram, 1 falha, 1 pendência já conhecida (`todo`) |
| `membros`, repetido sozinho | 26/26 |
| `fase06g-qa` (meu) | 21/21 |
| `fase06g-celular` (do Frontend) | 6/6 |
| `fase06e-sem-internet` / `fase06e-aviso-data` | 25/25, 3/3 |
| `fase06f-sem-internet-digitado` / `fase06f-qa` | 18/18, 38/38 |
| `calendario-fase06` / `fase06-api` | 28/28, 25/25 |
| `npm run lint` e `npm run build` | Sem erros |

A falha do `test:e2e` foi no teste de desativar membro (58 inativos em vez de 57). Outro agente usava o mesmo banco de desenvolvimento naquela hora. Repetido sem ninguém junto, passou.

**Não testado:** Safari, Firefox e aparelho real.

## Teste da 06f, correção sem internet (13/12/2026)

- **Revisado:** branch `fix/fase-06f-sem-internet`, commits `f35f101` e `19e1e82`.
- **Ambiente:** só o Supabase de desenvolvimento e um banco local descartável. Chromium, telas em 360 px com toque nos meus casos. Produção não acessada. Sem merge, push, publicação ou mudança em código de produto.

### Resultado

| Item | Situação |
| --- | --- |
| O1: a internet cai com formulário aberto | **Corrigido**, com sinal ruim e em modo avião, mais de 75 s sem rede em cada caso |
| O2: botões do Calendário presos em "Salvando..." | **Corrigido**: "Mudar data", "Editar", "Concluir" e "Reabrir" liberam junto com o aviso |
| Gravação sem internet, envio sozinho ou duplicado | **Não acontece**: nada gravado sem rede; salvando de novo, exatamente 1 registro |
| Sessão vencida sem internet | Não desloga nem perde o que foi digitado |
| Membro desativado com a tela aberta | Vê "Sem acesso comercial"; o cliente some da tela |
| Segurança | Sem segredo novo no código, sem migration, sem `.env`; pacote sem referência à produção |

**O1, o que foi conferido** (14 formulários: nova oportunidade; painel com nova atividade, edição, observação e venda perdida; atividade nova e edição no Calendário; novo cliente; observação, edição e nova oportunidade na ficha; novo membro; edição de membro; regras do funil): o texto fica, o foco fica, não aparece tela de erro, a faixa "Sem conexão" aparece e some quando o sinal volta.

No Funil e no Calendário a faixa apareceu dentro dos 75 s sozinha. Nas outras telas, que não se atualizam sozinhas, ela apareceu depois que a rede oscilou.

### Pontos para depois (nenhum bloqueia)

**P1 (Médio, já existia antes da 06f): janela "Nova oportunidade" rola para o lado no celular.** Como reproduzir, com internet: em tela de 360 px, abra a ficha de um cliente de nome longo (ex.: "[E2E] Comercial de Materiais Elétricos Fortaleza") e toque em "Nova oportunidade" (ou escolha um cliente existente desse tamanho). A janela abre deslocada, com campos cortados (largura 619 px numa janela de 326 px). Causa: os dois `fieldset` de `new-opportunity-dialog.tsx` (linhas 88 e 151). Correção: acrescentar `min-w-0` neles (conferido no navegador). Responsável: Frontend.

**P2 (Baixo): "Regras do funil" espera a releitura para liberar o botão.** Sem internet, o aviso e o botão levam cerca de 16 s, com "Salvando..." na tela. É a mesma correção de uma linha do O2 (`use-pipeline.ts`, `useInvalidateSettings`). Vale entrar. **Membros não precisa:** o botão libera junto com o aviso (0,2 a 1 s), porque o salvar dele não espera a releitura.

**P3 (Baixo, já existia): pedido que fica pendurado.** Se a rede não responde nem falha, não há faixa nem aviso, e "Salvando..." seguiu depois de 90 s (testado em Novo cliente). O app não tem tempo limite de pedido. Quem fechar e repetir pode duplicar, se o primeiro pedido chegar ao servidor.

**Menores:** "Nova atividade" do Calendário leva cerca de 8 s para avisar (faz uma leitura antes de gravar). Nas janelas, a faixa fixa cobre uns 70 px do topo do formulário quando se rola. Em "Voltar ao padrão", o aviso de sucesso aparece um instante antes de o campo voltar a 7.

### Testes ajustados (do QA, não são do produto)

- `membros`, "Voltar ao padrão": **era instável**, e não por causa da 06f. O teste lia o campo antes de a releitura terminar (com a leitura atrasada em 3 s, o campo ainda mostrava 3). Agora espera o valor.
- `calendario-fase06`, "negócio passa com a tela aberta" (antigo O3): aceita que o cartão suma antes do clique.
- `calendario-fase06`, "URL torta não derruba a tela": falhou em 2 de 4 rodadas depois da primeira (que passou), porque esperava só 3 s e a aba ainda mostrava "Carregando seu acesso comercial". Agora espera a tela carregar (até 12 s); passou 2 de 2.
- Novo: `tests/e2e/fase06f-qa.e2e.ts` (sinal ruim, modo avião e pedido pendurado; variável `MODES`).

### Números

| Verificação | Resultado |
| --- | --- |
| `npm test` | 326/326 |
| `npm run test:db` | 211/211 |
| `npm run test:remote` (dev) | 48/48 |
| `npm run test:e2e` | 108 passaram, 0 falhas, 1 pendência já conhecida (`todo`) |
| `fase06e-sem-internet` | 25/25 |
| `fase06f-sem-internet-digitado` (do Frontend) | 18/18 |
| `fase06f-qa` (meu) | 38/38 |
| `calendario-fase06` | 28/28 na primeira rodada; ver "Testes ajustados" |
| `fase06-api` / `fase06e-aviso-data` | 25/25, 3/3 |
| `membros`, depois do ajuste | 26/26 |
| `npm run lint` e `npm run build` | Sem erros |
| `npm audit --omit=dev` | 0 vulnerabilidades |

**Não testado:** Safari, Firefox e aparelho real. Pedido pendurado só em "Novo cliente". Produção, por regra.

## Reteste da 06e, depois da R3 (13/12/2026)

- **Revisado:** branch `fix/fase-06e-ajustes`, até o commit `ef58a9e` (correção em `ae4d9a6`).
- **Ambiente:** só o Supabase de desenvolvimento e um banco local descartável. Chromium, a maior parte em 360 px com toque. Produção não acessada. Sem merge, push ou mudança em código de produto.

### Resultado

| Item | Situação |
| --- | --- |
| S1: modo avião | **Fechado.** Funil, Clientes, ficha, Membros e Calendário mostram o aviso em português; nenhuma tela ou gravação fica esperando sem fim |
| Nada aparece como salvo sem ter salvo | **Aprovado**, incluindo o "Concluída" |
| Envio sozinho ou duplicado na volta da internet | **Não acontece.** No passo a passo de Atividades: 0 gravadas na volta; repetindo uma vez, exatamente 1 |
| B1 no Calendário, sinal ruim e modo avião | **Aprovado:** carregar, "Tentar de novo", Concluir, Mudar data, Editar e Nova atividade |
| Regressão do produto | Nenhuma encontrada |

No passo a passo, a repetição agora só é possível com internet: depois da falha, o Funil troca o quadro pelo aviso "Sem conexão".

### O1 (Médio, não bloqueia a 06e): o Funil apaga o que estava sendo digitado quando a internet cai

**Como reproduzir (só no dev):** abra o Funil, toque em "Nova oportunidade", preencha nome e telefone e ligue o modo avião. Sem tocar em nada, o formulário some em cerca de 44 segundos e a tela vira "Sem conexão". Quando a internet volta, o formulário não reaparece.

- O mesmo acontece com o título digitado na aba Atividades do painel do negócio (o painel reabre quando a internet volta, sem o texto).
- Nova atividade do Calendário **não** perde o texto.
- **Causa:** o Funil se atualiza sozinho a cada 30 segundos. Quando a atualização falha, a tela de erro substitui tudo, mesmo havendo dados carregados (`pipeline-page.tsx`, `if (error)`; `DetailState` em `opportunity-sheet.tsx`). Pelo código, voltar para o app depois de um tempo também dispara a atualização (não testado).
- **Desde quando:** com sinal ruim, já acontece na `main`. Em modo avião, passou a acontecer com a R3, que eu sugeri sem medir este efeito. Antes, a tela ficava parada e o pedido ia para uma fila.
- **Classificação:** pode ficar para depois da 06e. Não grava nada errado, não reenvia e não expõe dados. Recomendo resolver antes do uso real pelos vendedores.
- **Correção sugerida (Frontend):** mostrar a tela de erro só quando não houver dados (`error && !data`), como `require-auth.tsx` já faz, com uma faixa pequena de "Sem conexão".

### O2 (Baixo): "Salvando..." continua cerca de 15 segundos depois do aviso

Em "Mudar data" e "Editar" no Calendário, o aviso de falha aparece, mas o botão segue em "Salvando..." por 15 a 16 segundos, nos dois modos. Depois libera e nada é gravado. O botão espera a tela se atualizar, e a biblioteca do banco repete a leitura várias vezes antes de desistir.

### O3 (teste do QA, não é do produto)

`calendario-fase06`, caso "negócio passa com a tela aberta", falhou uma vez na rodada completa: o cartão sumiu da tela (comportamento certo) entre o teste contar e clicar. Sozinho, passou 3 de 3. Ajustar o teste na próxima rodada.

### Números do reteste

| Verificação | Resultado |
| --- | --- |
| `npm test` | 326/326 |
| `npm run test:db` | 211/211 |
| `npm run test:remote` | 48/48 |
| `npm run test:e2e` | 108 passam, 0 falham, 1 pendente marcado (todo) |
| `fase06e-sem-internet` | 25/25 |
| `fase06-api`, `calendario-fase06` e `fase06e-aviso-data` | 55/56 na rodada completa; o caso O3 passou 3/3 sozinho |
| Conferências extras (temporárias): Calendário nos dois modos, O1 e Atividades | 16 casos; os 4 de Mudar data e Editar foram repetidos com espera maior (O2) e passaram |
| `npm run lint` e `npm run build` | ok |
| Segurança | `npm audit --omit=dev` sem vulnerabilidades; bundle sem a referência da produção e sem chave secreta |

Dados de teste arquivados ou apagados e contas de QA desativadas.

**Não testado:** "Reabrir" sem internet, produção (proibida), Safari, Firefox e aparelho de verdade.

## Entrega 06e, primeira conferência (13/12/2026)

- **Revisado:** branch `fix/fase-06e-ajustes`, até o commit `968b882` (R1 em `fbcf4e5`, R2 em `37cdfcc`).
- **Ambiente:** só o Supabase de desenvolvimento e um banco local descartável. Chromium em 360 px com toque; "sem internet" simulado. Produção não acessada. Sem merge, push ou mudança em código de produto.

### Resultado

| Item | Situação |
| --- | --- |
| R1: mensagem sem internet | **Reprovado em parte** (ver S1) |
| R2: aviso de data ao trocar de modo | **Aprovado.** Some no Funil; Calendário e novo negócio se comportam igual |
| Regressão | Nenhuma encontrada |

### R1: os dois jeitos de ficar sem internet

- **Sinal ruim:** o aparelho acha que está conectado, mas o servidor não responde.
- **Modo avião:** o aparelho sabe que está desconectado.

| Ação em 360 px | Sinal ruim | Modo avião |
| --- | --- | --- |
| Abrir Funil, Clientes, ficha, Membros ou Calendário | ✓ | — carregando sem fim |
| Criar membro, nova senha, troca da senha provisória | ✓ | ✓ |
| Cadastrar cliente, observação, atividade no Funil | ✓ | — fica em "Salvando…" |
| Concluir no Calendário | ✓ | — mostra "Concluída" sem ter salvo |

Em nenhum caso apareceu texto em inglês ou tela quebrada.

### S1 (Médio, anterior à 06e): em modo avião o app não avisa e envia depois

**Como reproduzir (só no dev):**

1. Entre no app no celular, abra o painel de um negócio do Funil e a aba Atividades.
2. Ligue o modo avião e toque em "Criar atividade". O botão fica em "Salvando…", sem aviso.
3. Feche o painel, abra de novo e repita.
4. Desligue o modo avião. **São gravadas 2 atividades iguais.**

**Impacto:**

- O pedido fica numa fila e é enviado sozinho quando a internet volta, mesmo que a pessoa tenha fechado o painel.
- Repetir a tentativa cria registro duplicado.
- No Calendário, a tarefa aparece como concluída antes de ser salva.
- A fila fica só na memória. Pelo funcionamento, fechar o app antes de a internet voltar perde o pedido (não testado).

**Causa:** a biblioteca que busca os dados (TanStack Query) pausa os pedidos quando o navegador informa que está desconectado. O pedido nem chega ao serviço, então a tradução do R1 não é usada. Isso já existia antes da 06e e, portanto, também está na `main`.

**Correção sugerida**, em `src/core/providers/app-providers.tsx`: `networkMode: "always"` nas consultas e nas gravações, mais `refetchOnReconnect: true` nas consultas. Testei a ideia alterando o arquivo apenas dentro do navegador de teste: os 24 casos de sem internet e o de duplicidade passaram.

**Falha minha no reteste 06d:** só testei o "sinal ruim". Por isso o B1 (Calendário) foi dado como fechado sem cobrir o modo avião, e o R1 foi descrito sem este caso.

### Números da 06e

| Verificação | Resultado |
| --- | --- |
| `npm test` | 326/326 |
| `npm run test:db` | 211/211 |
| `npm run test:remote` | 48/48 |
| `npm run test:e2e` | 108 passam, 0 falham, 1 pendente marcado (todo) |
| `fase06-api` e `calendario-fase06` | 53/53 |
| `fase06e-aviso-data` | 3/3 |
| Novo: `tests/e2e/fase06e-sem-internet.e2e.ts` | 15/25 (as 10 falhas são o S1) |
| `npm run lint` e `npm run build` | ok |
| Segurança | `npm audit --omit=dev` sem vulnerabilidades; bundle sem a referência da produção e sem chave secreta |

- O e2e de Membros não ficou instável desta vez (uma rodada completa).
- O teste B1 de `calendario-fase06` agora **exige** que nenhuma tela mostre texto em inglês.
- Para retestar o S1, com `npm run dev` na porta 3100:

```bash
node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06e-sem-internet.e2e.ts
```

**Não testado:** produção (proibida), Safari, Firefox e aparelho de verdade.

## Reteste 06d (13/12/2026)

- **Revisado:** branch `feat/fase-06-calendario`, até o commit `c677da6` (correções em `781a8cb`, `c9dccb2`, `7b6505d`, `0421dac` e `63e337e`).
- **Ambiente:** só o Supabase de desenvolvimento e um banco local descartável. Produção não acessada. Sem merge, push ou mudança em código de produto.

### Achados anteriores

| # | Situação | Como foi conferido |
| --- | --- | --- |
| A1 (Alto) | **Fechado** | Pela API, o banco recusa datas fora de 2000 a 2100, ao criar e ao alterar, por vendedor e administrador (atividades, oportunidades, notas e clientes). Na tela, com datas impossíveis simuladas na resposta do servidor, o Calendário mostra "Data inválida", e Funil, detalhe do cliente, início e lista de clientes não quebram. Um erro inesperado mostra "Esta tela não abriu", com o menu funcionando |
| B1 (Baixo) | **Fechado no Calendário** | Falha de rede mostra "Sem conexão. Confira a internet", sem texto em inglês |
| B2 (Baixo) | **Fechado** | 200 atrasadas sem aviso; 201 e 205 mostram "200+", também depois de concluir uma |
| B3 (Baixo) | **Fechado** | Endereços com datas extremas ou lixo e os botões anterior/próximo nas bordas não travam nem quebram |

### O que mais foi conferido

| Item | Resultado |
| --- | --- |
| D37 e D38 pela API e pela tela | O antigo dono não edita, reagenda, reabre, apaga nem grava por cima a tarefa concluída de um negócio que passou. Supervisor, gerente e administrador podem. Na tela (360 e 1440 px) os botões somem, e uma tela desatualizada recebe o erro em português |
| Cargos e fuso de Fortaleza | Sem regressão |
| Funil e Clientes com as colunas limitadas | Funcionam; data digitada fora da faixa é recusada com mensagem em português |
| Migrations 015 e 016 sobre dados já fora da faixa (banco local) | Aplicam sem erro, não sobra registro fora da faixa e nenhuma atividade se perde |
| `won_at`, `lost_at`, `last_movement_at` sem limite no banco | Sem risco: o gatilho ignora valor vindo de fora |
| Segurança | Sem chave secreta no front; bundle sem a referência da produção; `npm audit --omit=dev` sem vulnerabilidades |

### Números do reteste

| Verificação | Resultado |
| --- | --- |
| `npm test` | 321/321 |
| `npm run test:db` | 211/211 |
| `npm run test:remote` (duas vezes seguidas) | 48/48 e 48/48 |
| `npm run test:e2e` | 108 passam, 0 falham, 1 pendente marcado (todo, anterior a esta fase) |
| `tests/e2e/fase06-api.e2e.ts` | 25/25 |
| `tests/e2e/calendario-fase06.e2e.ts` | 28/28 |
| `npm run lint` e `npm run build` | ok |

A primeira rodada completa do `test:e2e` teve 3 falhas instáveis, nas telas de Membros (navegação no meio do teste e tempo esgotado). Os dois arquivos passaram sozinhos (37/37) e a rodada completa seguinte passou. Vale ficar de olho.

Os casos de teste que gravavam data impossível foram ajustados: agora o esperado é o banco recusar. Os dados de teste do dev foram arquivados ou apagados e as contas temporárias desativadas.

### Achados novos (não reprovam)

| # | Gravidade | O que acontece | De quem |
| --- | --- | --- | --- |
| R1 | Baixo, anterior à fase | Sem rede, aparece `TypeError: Failed to fetch` no Funil **e também** na lista de Clientes, no detalhe do cliente e em Membros | Backend |
| R2 | Cosmético | No painel do Funil, o erro de data fora da faixa continua visível ao trocar entre "Criar próxima atividade" e "Registrar contato realizado" | Frontend |

- **R1:** não é só o `pipeline-service`. O `fail()` de `clients-service.ts` e o de `members-service.ts` também repassam o texto bruto. Para reproduzir: corte a rede e carregue `/funil`, `/clientes`, `/clientes/:id` ou `/membros`.
- **R2:** para reproduzir, no painel de um negócio, aba de atividades, digite uma data de 1999, salve e troque de modo.

### Não testado no reteste

- Produção (proibida).
- Safari, Firefox e aparelho de toque real.

---

# Primeira rodada (etapa 06c): REPROVADO

Há 1 falha **alta** de segurança: um vendedor consegue derrubar o Calendário e o Funil de toda a gestão. As regras por cargo, o N1/D37 e o fuso passaram.

- **Revisado:** branch `feat/fase-06-calendario`, até o commit `4f14149`.
- **Ambiente:** só o Supabase de desenvolvimento (`vddcajnbqomtjsjnibze`) e bancos locais descartáveis. Produção não acessada. Sem merge, push ou mudança em código de produto.
- **Navegador:** Chromium (Playwright). Toque e tamanhos de celular simulados.

## Achados

| # | Gravidade | O que quebra | De quem |
| --- | --- | --- | --- |
| A1 | **Alto** | Atividade com data impossível derruba a Agenda e o Funil de quem a enxerga | Backend e Frontend |
| B1 | Baixo | Falha de rede mostra texto técnico em inglês | Backend/Frontend |
| B2 | Baixo | Com exatamente 200 atrasadas, a tela diz que há mais | Frontend |
| B3 | Baixo | Endereço com data extrema trava a aba ou mostra tela de erro | Frontend |

Nenhum achado crítico ou médio.

### A1 (Alto): data impossível derruba Agenda e Funil

O banco aceita qualquer valor em `crm.activities.due_at`, inclusive "infinito" e anos antes de Cristo. A tela não consegue formatar essas datas e quebra inteira.

**Como reproduzir (só no dev):**

1. Entre como vendedor e pegue o token da própria sessão (ferramentas do navegador).
2. Envie `POST /rest/v1/activities` (cabeçalho `Content-Profile: crm`) com `company_id`, `activity_type: "call"`, um `title`, o `opportunity_id` e o `client_id` de um negócio dele e `due_at: "-infinity"`. O banco aceita.
3. Entre como administrador e abra `/calendario?visao=agenda` (é a visão inicial no celular). Aparece `Unexpected Application Error! Invalid time value`.
4. Abra `/funil`. A mesma tela de erro.

| Valor de `due_at` | Banco | Agenda | Funil |
| --- | --- | --- | --- |
| `-infinity` | aceita | quebra | quebra |
| `4000-01-01 00:00:00+00 BC` | aceita | quebra | quebra |
| `infinity` | aceita | abre | quebra |
| `20000-01-01` | aceita | não testado | não testado |

**Impacto:**

- Basta um login de vendedor. Não há vazamento de dados.
- O efeito é permanente e atinge quem enxerga a atividade: o próprio vendedor, supervisor, gerente e administrador.
- Não há conserto pela tela: só apagando o registro direto no banco ou pela API.
- O trecho do Funil que quebra (`opportunity-card.tsx`, linha 102) também existe na `main`. O bloco "Atrasadas" da Agenda é novo desta fase. Não conferi a produção.

**Capturas** (só no computador local, a pasta fica fora do Git): [Agenda](capturas/fase-06/qa-falha-agenda-data-impossivel.png), [Funil](capturas/fase-06/qa-falha-funil-data-impossivel.png).

**Correção sugerida (as três juntas):**

1. **Banco:** migration nova limitando `due_at` e `completed_at` a uma faixa razoável (ex.: 2000 a 2100), tratando antes os registros que já estejam fora. `completed_at` também não tem limite (vi no código, não testei).
2. **Tela:** `formatDateTime` e `fortalezaDay` não podem lançar erro; mostrar "Data inválida".
3. **Rede de proteção:** o roteador não tem `errorElement`/`ErrorBoundary`, então qualquer erro de desenho derruba a página toda.

### B1 (Baixo): erro em inglês

- **Passos:** abra o Calendário, corte a rede e recarregue os dados ou toque em "Concluir".
- **Resultado:** "Não foi possível carregar o calendário" (ou "salvar") seguido de `TypeError: Failed to fetch`. A tela desfaz a mudança corretamente.
- **Esperado:** mensagem em português, como diz `docs/modules/CALENDAR.md`. Origem: `fail()` em `calendar-service.ts` repassa o texto bruto.

### B2 (Baixo): aviso de "mais de 200" com exatamente 200

- **Passos:** vendedor com exatamente 200 atrasadas, abrir a Agenda.
- **Resultado:** "Atrasadas (200+)" e "Mostrando as mais antigas…", sem nada escondido.
- **Sugestão:** buscar 201 e avisar só quando vier a 201ª (`calendar-page.tsx`, `overdueCapped`).

### B3 (Baixo): data extrema no endereço

- `/calendario?visao=mes&dia=0000-01-01`: a aba trava (a montagem do mês entra em repetição sem fim).
- `/calendario?visao=mes&dia=9999-12-31`: tela `Unexpected Application Error!`.
- Só afeta quem abre o endereço. **Sugestão:** `parseDay` (`view-logic.ts`) aceitar só uma faixa de anos.

## O que passou

| Item do pedido | Resultado |
| --- | --- |
| 1. Regras por cargo pela API | Vendedor não vê, altera, conclui, reabre, arrasta, apaga nem cria em nome de outro. Supervisor, gerente e admin veem o time. Admin de outra empresa, desativado, troca de senha pendente e anônimo não veem nem gravam |
| 2. N1 e D37 | Tarefa em aberto segue o negócio; concluída fica. Antigo dono não reabre nem tira do negócio. Supervisor reabre. Negócio devolvido volta a permitir. Regras antigas mantidas |
| 3. Fuso de Fortaleza | 23:59 e 00:00 caem no dia certo, inclusive com o navegador em Tóquio. Atrasada = vencida e sem conclusão |
| 4. Telas em 360, 768, 769 e 1440 px, com e sem toque | Agenda até 768, Mês acima. Sem rolagem lateral e sem erro no console, nas quatro visões, com um título longo (cerca de 180 letras) sem espaço |
| 4. Criar, erros e estados | Criação com oportunidade e só com cliente. Recusa de permissão em português. Vazio, carregando, erro com "Tentar de novo". Arrastar mantém a hora; concluída não arrasta |
| 5. Pontos não exercitados | Com 205 atrasadas: aparecem as 200 mais antigas e o aviso. "Reabrir" some para o vendedor na lista, no Mês e nos detalhes |
| 6. Segurança | Sem chave ou `service_role` no front; bundle sem a referência da produção; a consulta não traz telefone, documento nem endereço; título com HTML aparece como texto; `npm audit` sem vulnerabilidades |

## Números

| Verificação | Resultado |
| --- | --- |
| `npm test` | 300/300 |
| `npm run test:db` | 205/205 |
| `npm run test:remote` (duas vezes seguidas) | 47/47 e 47/47 |
| `npm run test:e2e` | 108 passam, 0 falham, 1 pendente marcado (todo) |
| `npm run lint` e `npm run build` | ok |
| Novo: `tests/e2e/fase06-api.e2e.ts` | 18/19 (a falha é o A1) |
| Novo: `tests/e2e/calendario-fase06.e2e.ts` | 18/22 (3 falhas do A1, 1 do B3; rodada completa mais o teste do endereço repetido) |

Os dois arquivos novos ficam fora de `npm run test:e2e` e falham de propósito até a correção. Para retestar, com `npm run dev` na porta 3100:

```bash
node --env-file=.env.e2e.local --import tsx --test --test-concurrency=1 tests/e2e/fase06-api.e2e.ts tests/e2e/calendario-fase06.e2e.ts
```

Os dados de teste do dev foram apagados e as contas temporárias desativadas.

## Observações (não reprovam)

- A D37 cobre reabrir e tirar do negócio. Pelo código, o antigo dono ainda pode editar título, descrição e data da própria tarefa concluída. Não testei; decidir se é desejado.
- Em 769 px o Mês corta os títulos em poucas letras. Funciona, mas lê-se pouco.

## Não testado

- Produção (proibida).
- Safari, Firefox e aparelho de toque real.
- `20000-01-01` na tela e datas impossíveis em `completed_at`.
