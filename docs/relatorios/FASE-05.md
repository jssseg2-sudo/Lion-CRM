---
tipo: relatorio
projeto: Lion CRM
fase: 05 - Membros e regras do funil (revisão de QA e Segurança)
data: 2026-12-11
status: APROVADA pelo QA no reteste de 11/12/2026 — nenhum achado crítico, alto ou médio em aberto
---

# Fase 05 — Membros e regras do funil (QA e Segurança)

## Reteste (após as correções dos commits 6f9a26a e ff5576b) — APROVADA

| Verificação | Resultado |
|---|---|
| `npm test` (unitários + banco PGlite) | 192/192 |
| `npm run build` | ok |
| `npm run test:remote` (dev, inclui o teste novo do diretório) | 40/40 |
| `npm run test:e2e` completo (funil 8 + clientes 12 + membros 26 + segurança 19) | 65/65 |
| E2E de membros rodado 2 vezes seguidas, com conferência do dev entre as rodadas | 26/26 e 26/26; equipe, cargos, regras e candidato à inclusão idênticos ao original |
| Autocura: dev sujado de propósito (usuário "sem vínculo" incluído com cargo `[E2E]`) e E2E rodado em seguida | 26/26; o teste removeu o resto sozinho e restaurou |

Achados anteriores: **#1 (alto) corrigido** (a tela de regras marca e desmarca etapas sem cair; E2E passa); **#2 (médio) corrigido** (migration 010: `crm.company_directory` devolve e-mail só para administrador, vendedor recebe nulo, ordenação só por nome; teste de segurança por API 19/19, testes de banco e remoto novos); **#3 (baixo) corrigido** (mensagem "Informe um número inteiro de 1 a 365 dias." junto do campo); **#4 (baixo) corrigido** (iniciais de "E2E Admin (DEV)" agora "ED"; teste `avatar-initials.test.ts`). Revisão das correções: migration mantém assinatura, colunas, `SECURITY DEFINER`, `search_path` vazio e grants; o front continua com o fallback "Membro" quando não há nome nem e-mail. Sem achados novos. Informativos 5 e 6 seguem como estavam.

**Causa da falha da pré-condição do dev (24/26 do Frontend):** uma execução anterior interrompida deixou "Teste CRM NO_MEMBER" como membro e o cargo do teste de HTML no vendedor; a rodada seguinte fotografou esse estado sujo como "original" e o restaurou sujo. Correção no teste: ao começar, o E2E remove o usuário "sem vínculo" da equipe e limpa cargos `[E2E]`/de HTML antes de fotografar o estado. Se a API não permitisse, o passo manual seria apagar a linha em `crm.members` desse usuário; a API (DELETE de admin) permite, então não há passo manual.

---

## Revisão original (reprovada) — mantida como histórico

Branch `feat/fase-05-membros` (commits da00d84…556f360), migration `20261211230000_crm_members_phase05.sql` já aplicada no `lion-crm-dev`. Revisão feita no `lion-crm-dev`, com login real de vendedor e administrador da Empresa Teste A. Nada em produção, nada de `service_role`, nenhum código do produto alterado por esta revisão.

## Entregue (pelo Backend/Frontend, conferido)

- `/membros`: lista da equipe (tabela no computador, cartões no celular), resumo (ativos, administradores, vendedores, inativos); administrador inclui, edita cargo/perfil e desativa/reativa; vendedor vê só leitura e sem e-mails.
- `/funil/configuracoes`: dias para "parada" (1 a 365) e etapas de "propostas pendentes", por empresa, com "Voltar ao padrão" (7 dias, elaboração e enviada).
- Banco: RPCs `list_company_members`, `list_addable_users`, `add_member`, `update_member`, `set_member_active`; gatilho do último administrador; tabela `crm.company_settings` com RLS e auditoria.

## Validação

| Verificação | Resultado |
|---|---|
| `npm test` (unitários + banco PGlite) | 187/187 |
| `npm run build` (tsc + vite) | ok |
| `npm run test:remote` (RLS e RPCs reais no dev, com os testes da Fase 05) | 39/39 |
| E2E Membros (`membros.e2e.ts`, vendedor + admin, computador e 390 px) | 25/26 — a falha é o achado ALTO #1; o mesmo bloco passa 11/11 com a correção local de 1 linha (aplicada e desfeita, não commitada) |
| E2E Segurança por API (`seguranca-fase05.e2e.ts`) | 18/19 — a falha é o achado MÉDIO #2 |
| E2E Funil (regressão) | 8/8 |
| E2E Clientes (regressão) | 12/12 |
| Dev restaurado ao estado original (equipe, cargos, ativos, regras sem linha, oportunidades [E2E] arquivadas) | conferido por consulta, igual ao encontrado |

### O que os testes cobrem (os 4 pontos pedidos)

1. **Vendedor**: a API devolve `email` nulo em todas as linhas; tela sem e-mail (nem no HTML), sem Incluir/Editar/Desativar/Reativar, sem coluna Ações, sem atalho "Regras do funil"; `/funil/configuracoes` mostra "Só administradores mudam as regras do funil" sem formulário; celular sem rolagem lateral.
2. **Último administrador**: com 2 admins o botão do outro está liberado; reduzido a 1, "Desativar" fica desabilitado com a explicação e o cargo comercial trava; banco recusa por API (PT409, dica `last_admin`), inclusive UPDATE/DELETE direto em `crm.members`; promover outro libera o botão; com a tela desatualizada (outro admin rebaixado em paralelo) o banco recusa e a mensagem aparece na janela, o admin continua ativo. Tudo restaurado.
3. **Incluir/editar/desativar**: validações (pessoa obrigatória, cargo > 120), inclusão confere no banco e some dos candidatos, segunda inclusão recusada (`already_member`), edição com Salvar só habilitado com mudança e persistência após recarregar, Cancelar não muda nada, desativar/reativar conferem resumo e banco, HTML no cargo aparece como texto (sem XSS). O membro incluído é removido ao final.
4. **Card parado**: com 7 dias (padrão) o card de 3 dias não está parado e o de 8 está; ao salvar 3 dias passa a ficar "Parada" (selo, filtro "Paradas", "3+ dias sem mover") inclusive ao voltar ao funil pela própria tela; com 4 dias deixa de ficar; o vendedor vê a mesma regra; "Voltar ao padrão" apaga a linha e volta a 7. **Atenção**: o banco impede alterar `last_movement_at` para o passado (correto), então a *idade* do card é simulada reescrevendo a resposta da API no navegador (`page.route`); a regra, os dias e o salvamento são reais.

### Segurança (migration 009 e telas)

Verificado por API com contas reais: vendedor não executa nenhuma RPC de administração (42501), não se promove por PATCH/INSERT/DELETE em `crm.members`, não grava `company_settings`; administrador da Empresa B não vê nem altera nada da Empresa A (lista vazia, RPCs 42501, regras invisíveis), e o admin da A não planta membros/regras na B nem troca `company_id`; `is_active_member` não vaza entre empresas e não é chamável por anon; anon, usuário sem vínculo e usuário inativo não enxergam nada; entradas inválidas recusadas (dias 0/366/-3/7,5/texto/nulo, etapas inexistentes ou fechadas, lista nula, 25 etapas, cargo de 121 caracteres, perfil inválido, usuário inexistente); HTML e SQL no cargo são gravados como texto. `public.profiles` não expõe colegas ao vendedor. As funções SECURITY DEFINER novas têm verificação de empresa/admin e `search_path` fixo.

## Achados

| # | Severidade | Achado | Como reproduzir | Arquivo provável |
|---|---|---|---|---|
| 1 | **Alto** | A tela de regras do funil quebra (tela de erro do roteador) ao marcar ou desmarcar qualquer etapa. Impede configurar "propostas pendentes" pela tela. Reproduz no build de produção também. Sem risco de dados. | Entrar como admin → `/funil/configuracoes` → clicar em qualquer caixa de etapa → `TypeError: Cannot read properties of null (reading 'checked')`. | `src/modules/sales-pipeline/pages/pipeline-settings-page.tsx` (linha ~121): `e.currentTarget` é lido dentro da função do `setKeys`, que roda depois do evento. Correção: `const on = e.currentTarget.checked;` antes do `setKeys` (testada localmente, passa). |
| 2 | **Médio** (segurança) | `crm.company_directory(p_company_id)` entrega `email` (e foto) de **todos** os membros, inclusive inativos, a um **vendedor** chamando a API direto. Contradiz a regra da fase "vendedor não vê e-mails". Função da Fase 03, não alterada pela 009. | Logar como vendedor A → `rpc("company_directory", { p_company_id: A })` no schema `crm` → linhas com `email`. | `supabase/migrations/20261211200000_crm_pipeline_phase03.sql` (corpo da função; correção em **nova** migration: `CASE WHEN crm.is_company_admin(p_company_id) THEN p.email END`) e fallback de nome no front: `src/modules/sales-pipeline/domain/labels.ts:25`, `client-detail-page.tsx:38` (usar "Membro" em vez do e-mail). Atualizar `docs/DATABASE.md` linha 43. |
| 3 | Baixo (UX) | Dias inválidos (0, 366, vazio) só desabilitam "Salvar regras"; nenhuma mensagem explica o motivo (o erro só aparece após enviar, e o botão já está bloqueado). | `/funil/configuracoes` → digitar 0 em "Dias sem mudar de etapa". | `pipeline-settings-page.tsx:94` (`error={daysError && formError ? …}`): mostrar `daysError` assim que o campo for editado. |
| 4 | Baixo (visual) | Iniciais do avatar de "E2E Admin (DEV)" saem como "E(" (pega o parêntese). | `/membros`, linha do E2E Admin. | função de iniciais do módulo de membros. |
| 5 | Informativo | O gatilho do último administrador conta admins efetivos no momento da ação. Se o Lion Systems desvincular depois o único administrador, a empresa fica sem admin (recuperação por `bootstrap_admin`). | — | — |
| 6 | Informativo | O formulário de regras é recarregado se as regras salvas mudam enquanto a pessoa edita (outra aba); edição não salva se perde. | — | — |

## Pendências

- (Histórico) Reprovada até corrigir os achados 1 e 2 e 3 e 4: todos corrigidos e verificados no reteste acima.
- Não testado: produção (proibido); Lion Systems real (vínculo de usuários é simulado pelos usuários de teste); migração em dados reais antigos; desempenho com muitos membros; leitores de tela; Safari/Firefox (só Chromium).
- `docs/DEVELOPMENT-RULES.md` (seção E2E) precisa listar as variáveis que os E2E novos usam: `VITE_SUPABASE_ANON_KEY`, `CRM_TEST_COMPANY_A`, `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD` e (opcional) `E2E_AUTHOR_NAME` — nome do usuário do `E2E_EMAIL`, usado pelo teste do funil (antes fixo em "E2E Funil (teste automatizado)").
- `npm run test:e2e` agora roda funil, clientes, membros e segurança; exige o Chromium do Playwright (`npx playwright install chromium`).

## Capturas

Geradas localmente com `E2E_SCREENSHOTS=capturas` (pasta `capturas/`, não versionada): `membros-vendedor-lista`, `membros-vendedor-config-bloqueada`, `membros-vendedor-celular`, `membros-admin-lista`, `membros-admin-celular`, `membros-incluir`, `membros-desativado`, `membros-ultimo-admin`, `membros-ultimo-admin-recusado`, `membros-regras-padrao`, `membros-parado-8-dias`, `membros-parado-3-dias`, `membros-vendedor-parado`.
