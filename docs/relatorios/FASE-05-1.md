# Fase 05.1: membros independentes. Teste e revisão de segurança

- **Data:** 12/12/2026
- **Branch:** `feat/fase-05-1-membros-independentes`
- **Código de produto testado:** até o commit `79809a3`
- **Commit dos testes:** `f7fb89d`
- **Ambiente:** somente o Supabase de desenvolvimento (`vddcajnbqomtjsjnibze`) e bancos locais descartáveis. A produção não foi acessada. Sem merge, push ou publicação.

## Reteste (12/12/2026): APROVADO

Não há achado crítico, alto ou médio em aberto no código desta fase. M1, B1, B2, B3, B4, B5 e B7 estão corrigidos. Restam duas observações baixas, que podem ir para o `FUTURE.md`.

- **Código testado:** até o commit `98637d1`. **Commit dos testes do reteste:** `0b9f588`.
- **Ambiente:** só o Supabase de desenvolvimento e bancos locais descartáveis. Sem produção, merge, push ou publicação. Nenhum código de produto foi alterado.

### Números

| Suíte | Total | Passou | Falhou | Pendente (todo) |
|---|---|---|---|---|
| `npm test` | 250 | 250 | 0 | 0 |
| `npm run test:db` | 193 | 193 | 0 | 0 |
| `npm run test:remote` | 45 | 45 | 0 | 0 |
| `npm run test:e2e` completo, servidor recém-aberto | 109 | 108 | 0 | 1 |

- `npm run build`: passou.
- `npm audit`: sem alerta alto; resta 1 baixo (`esbuild`, só no servidor de desenvolvimento).
- O pendente é o `is_blocked` gravável pelo próprio usuário (política do Lion Systems, decisão do José).

### Correções conferidas

| Item | Resultado | Como foi conferido |
|---|---|---|
| M1 tarefas acompanham o responsável | Corrigido | API e tela: para vazio, saindo de vazio e entre vendedores; concluídas ficam |
| B1 360 px | Corrigido | Primeiro acesso, `/entrar`, `/recuperar-senha` (antes e depois de enviar) e `/redefinir-senha`, com e-mail longo, claro e escuro |
| B2 Esc e janela da senha | Corrigido | "Membro criado" e "Nova senha gerada": Esc e clique fora não fecham; só "Já anotei, fechar" |
| B3 super admin | Corrigido | API no dev (marca no perfil) e banco local (marca no login e lista de e-mails) |
| B4 `INSERT` direto | Corrigido | API: recusado para os 4 cargos |
| B5 marca de senha | Corrigido | API: não dá para ler, filtrar nem ordenar; histórico novo não guarda a marca |
| B6 e-mail não confirmado | Corrigido no banco | Só banco local e mensagem da tela. A resposta 409 da função no dev **não** foi exercitada, para não mexer no Auth |
| B7 texto do funil | Corrigido | Tela do vendedor |

**Regressão dos 4 cargos:** passou (suítes de tela e de API).

**`update_member` e `set_member_active` agora rodam como dono do banco:** administrador de outra empresa, anônimo, vendedor e supervisor são recusados; o gerente continua sem mexer em admin ou gerente.

**Comportamento aceito (tarefa do supervisor em negócio sem responsável):** não abre brecha. Vendedores não veem a tarefa e ela vai junto quando o negócio ganha responsável. Quem coloca o supervisor como dono é a tela; direto pela API, sem `owner_id`, a tarefa fica sem responsável, o que também é visível só a supervisor ou acima e também vai junto.

**Vazamentos:** nenhuma senha de teste, `sb_secret_` ou chave JWT no `dist/`, no histórico do Git ou nos testes.

### Instabilidade no `clientes.e2e` (12 falhas por tempo)

Era do teste, não do produto. Com o `npm run dev` recém-aberto, o primeiro teste levou cerca de 15 s, contra 5 s com o servidor já aquecido, porque o Vite ainda compila as telas. O limite é de 15 s por ação, e uma falha no começo derruba os 12. Não reproduzi a falha aqui, mas a margem era quase zero. Corrigi no próprio teste, com um aquecimento antes do primeiro caso. A suíte completa passou depois, com o cache do Vite apagado.

### Achados novos

Nenhum crítico, alto ou médio.

**N1 (baixo, já existia antes das correções). O antigo responsável reabre a própria tarefa concluída depois que o negócio passou.**

1. Vendedor A conclui uma tarefa num negócio dele.
2. O supervisor passa o negócio para o vendedor B.
3. Pela API, A grava `completed_at = null` nessa tarefa. É aceito.
4. Fica uma tarefa aberta, de A, num negócio de B. B não a vê.

Não expõe dado de ninguém: A só mexe na própria tarefa. Sugestão: recusar a reabertura quando a pessoa não vê mais o negócio. Não testei pela tela.

**N2 (muito baixo, só leitura do código, não reproduzido).** Sem a regra por linha, `update_member` e `set_member_active` conferem o cargo atual e depois gravam, sem travar a linha. Se um admin promover alguém no mesmo instante em que um gerente edita essa pessoa, a edição do gerente pode passar. Sugestão: `SELECT ... FOR UPDATE` na conferência.

**Resíduo só no dev:** há 63 registros antigos no histórico, anteriores à migration 013, que ainda guardam a marca de senha. Os novos não guardam. Se as migrations desta fase nunca rodaram na produção, como informado, lá não haverá esse resíduo.

**Dados no dev ao final:** as 19 contas `e2e-f051-*` da equipe estão inativas, não há cliente nem negócio `[E2E]` da fase 05 ou 05.1 sem arquivar, e restam 2 admins e 4 vendedores ativos.

---

## Primeira rodada: REPROVADO (devolver para correções pequenas)

Não há achado **crítico** nem **alto** no código desta fase. O que impede a aprovação:

1. **M1:** o vendedor antigo continua vendo tarefas de um negócio que saiu da mão dele.
2. **B1:** a tela de primeiro acesso tem rolagem horizontal em 360 px (critério de pronto).
3. **B3 e B4:** duas brechas de permissão pequenas, de correção curta.

**Para reaprovar:** corrigir M1, B1, B3 e B4. B2, B5, B6 e B7 são recomendados e podem ficar registrados no `FUTURE.md`.

**Antes de publicar** (fora desta fase, decisão do José): ler a seção "Lion Systems". Pelo SQL do repositório, o item "pessoa criada pelo CRM não vê nada do Lion Systems" não se sustentaria na produção.

## Números

| Suíte | Total | Passou | Falhou | Pulado | Pendente (todo) |
|---|---|---|---|---|---|
| `npm test`, como entregue | 238 | 238 | 0 | 0 | 0 |
| `npm test`, com o teste de banco novo | 243 | 240 | 0 | 0 | 3 |
| `npm run test:db` | 188 | 188 | 0 | 0 | 0 |
| `npm run test:remote` | 44 | 44 | 0 | 0 | 0 |
| E2E antigos ajustados (funil, clientes, membros, segurança 05) | 65 | 65 | 0 | 0 | 0 |
| `seguranca-fase051.e2e.ts` (API, novo) | 27 | 25 | 0 | 0 | 2 |
| `membros-fase051.e2e.ts` (tela, 4 cargos, novo) | 10 | 8 | 0 | 0 | 2 |

- `npm run build`: passou (inclui a checagem de tipos dos testes).
- "Pendente (todo)" é teste que hoje falha por causa de um achado abaixo. Depois da correção, basta tirar o `todo`.

## O que passou

- **4 cargos com login real:** o admin cria o vendedor; o vendedor entra com a senha provisória, é obrigado a trocar em qualquer rota e vê só o que é dele; o supervisor passa um negócio e as tarefas abertas vão junto; tarefa nova fica com o responsável pelo negócio; "sem responsável" esconde do vendedor e o supervisor continua vendo.
- **Gerente:** não cria, edita, rebaixa, desativa, apaga nem gera senha para admin ou gerente, pela tela, pela função, por RPC ou por gravação direta. Também não promove vendedor a gerente.
- **Desativar e reativar:** o acesso é cortado na hora, mesmo com o token antigo.
- **Vendedor A contra vendedor B:** não lê nem altera nada do outro.
- **Senha provisória:** quem não trocou não lê nem grava nada, e não conclui a troca repetindo a mesma senha. Depois de gerar outra, o token e a sessão antigos deixam de funcionar.
- **D33:** `reset_not_allowed` para conta com vínculo no Lion Systems (senha inalterada), para conta que já existia e para a própria conta.
- **E-mail de super admin:** recusado na criação. Provado só em banco local, porque o dev não tem a tabela `super_admin_emails`. Conta que já existe é apenas vinculada, sem troca de senha.
- **CPF/CNPJ repetido:** erro genérico, sem dados do outro cliente.
- **Vazamentos:** senha provisória fora de storage, URL, console, auditoria e da tela depois de fechar ou recarregar. Nenhuma senha de teste, `sb_secret_` ou chave `service_role` no `dist/`, no histórico do Git, nos testes ou nos logs. As menções a `service_role` no bundle são comentários da biblioteca e a trava do próprio app.
- **Visual:** 360 px sem rolagem horizontal, claro e escuro, nas telas novas, **exceto** o primeiro acesso (B1). Capturas em `capturas/fase-05.1-qa/` (pasta fora do Git).

## Achados desta fase

### Crítico

Nenhum.

### Alto

Nenhum.

### Médio

**M1. Passar o negócio em duas etapas deixa as tarefas com o vendedor antigo.**

1. Entre como supervisor e abra um negócio do vendedor A com uma tarefa aberta.
2. "Passar para outro vendedor" → "Deixar sem responsável".
3. "Passar para outro vendedor" → vendedor B.
4. **Resultado:** a tarefa continua com A, que ainda a vê. B não a vê.

- **Causa:** o gatilho `tg_transfer_open_activities` só move tarefas cujo dono é o responsável anterior. Na segunda etapa o anterior está vazio.
- **Sugestão:** ao atribuir um responsável a um negócio sem dono, levar também as tarefas abertas dele. Decidir o que acontece com as tarefas quando o negócio fica sem responsável.
- **Teste:** `tests/e2e/seguranca-fase051.e2e.ts` (todo).

### Baixo

**B1. Primeiro acesso com rolagem horizontal em 360 px.**

1. Crie um membro com e-mail longo (ex.: `e2e-f051-qa-ui-vendedor-xxxxxxx@example.com`).
2. Entre com a senha provisória numa janela de 360 px.
3. **Resultado:** a página fica com 376 a 381 px de largura. Captura: `360-claro-primeiro-acesso.png`.

- **Sugestão:** `min-w-0` no `main` do `auth-layout` e quebra ou corte do e-mail.

**B2. A tecla Esc fecha a janela da senha provisória.** Em "Membro criado" ou "Nova senha gerada", apertar Esc fecha e a senha se perde; é preciso gerar outra. O clique fora já é bloqueado. Bloquear também o Esc.

**B3. Conta criada pelo CRM que depois vira super admin no Lion Systems ainda aceita senha nova.** (Banco local.)

1. Crie uma conta pelo CRM, sem vínculo no Lion Systems.
2. Marque essa conta como super admin no Lion Systems.
3. Um admin do CRM usa "Gerar nova senha provisória".
4. **Resultado:** a troca é aceita, e o admin do CRM passa a conhecer a senha de um super admin.

- É improvável, mas o impacto seria grande.
- **Sugestão:** `account_allows_reset` recusar quem estiver em `super_admin_emails` ou tiver a marca de super admin.

**B4. Gerente inclui membro por gravação direta, pulando a regra do `add_member`.** (Banco local.)

1. Como gerente, chame `add_member` com o id de um usuário sem vínculo no Lion Systems: é recusado.
2. Faça um `INSERT` direto em `crm.members` com o mesmo id.
3. **Resultado:** a gravação é aceita e a pessoa passa a aparecer na equipe.

- Exige conhecer o id interno (UUID) da pessoa.
- **Sugestão:** retirar o `INSERT` direto, deixando só as funções, ou repetir a regra na política.

**B5. A marca "precisa trocar a senha" é legível por qualquer membro.** A lista da equipe esconde o campo do vendedor, mas um `select must_change_password` direto em `crm.members` devolve o dos colegas. Sugestão: tirar a coluna da permissão de leitura direta.

**B6. Vincular conta que nunca confirmou o e-mail.** (Lido no código, não testado.) No dev o cadastro público está ligado e exige confirmação. Alguém pode cadastrar antes o e-mail de um colega; `prepare_member_account` vincula essa conta sem olhar a confirmação. O invasor só entraria se o colega clicasse no link de confirmação que não pediu. Sugestão: tratar conta não confirmada à parte e conferir se a produção aceita cadastro público.

**B7. Texto desatualizado nas regras do funil.** A tela diz "Só administradores mudam as regras do funil", mas o gerente agora também pode.

## Lion Systems (já existia, não é código desta fase)

O CRM usa a mesma base de logins, por isso vale decidir antes de publicar. A produção não foi acessada: o que está abaixo vem do `supabase/init.sql` do repositório e precisa ser conferido no banco real.

| Gravidade estimada | Problema | Como foi visto |
|---|---|---|
| Alta | A leitura de `profiles` é liberada para todos (`USING (true)`, sem exigir login). Uma pessoa criada pelo CRM, sem empresa no Lion Systems, leria os perfis. | SQL do repositório, rodado em banco local. O dev **não** reproduz essa regra. |
| Alta | O usuário altera o próprio perfil sem limite de coluna e consegue marcar `is_super_admin`. O banco não dá poderes por essa marca, mas a tela de super admin e o envio de notificações confiam nela. O próprio `api/_auth.ts` já comenta o problema. | Banco local. |
| Média | Pelo mesmo motivo, quem está bloqueado e ainda tem sessão pode se desbloquear (`is_blocked`). Desativar o membro **no CRM** continua funcionando. | Confirmado no dev. |
| A conferir | Visões sem `security_invoker` (ignoram as regras por linha) e `email_rate_limit` aberta a qualquer logado. | Só leitura do SQL. |

**Item 5 do pedido:** aprovado no dev. Não vale como prova para a produção.

## Outros pontos

- `npm audit`: 1 alerta alto no `react-router` (instalado 7.15.0, corrigido em 7.18.7) e 1 baixo. O `package.json` não mudou nesta fase.
- Senha fraca pela API (a tela exige 8 caracteres): não testado.
- Documentação: os arquivos pedidos foram alterados no branch. A nota do Cérebro não foi conferida.
- `package.json` (`test:e2e`) ainda não roda as duas suítes novas. Sugestão: incluir `tests/e2e/seguranca-fase051.e2e.ts` e `tests/e2e/membros-fase051.e2e.ts`.

## Testes entregues

- `tests/e2e/seguranca-fase051.e2e.ts`, `tests/e2e/membros-fase051.e2e.ts`, `tests/e2e/fase051-contas.ts`
- `tests/seguranca-fase051-banco.test.ts`
- Ajustados: `tests/e2e/seguranca-fase05.e2e.ts` e `tests/e2e/membros.e2e.ts` (colunas novas, "Novo membro", premissas de "inativo" e "sem associação", vendedor vendo só o que é dele).

**Dados no dev:** as contas `e2e-f051-qa-*` na equipe estão desativadas (a `e2e-f051-qa-membros` é removida da equipe ao fim do teste) e os registros `[E2E]` das fases 05 e 05.1 estão arquivados.
