# PLANO.md: plano de coordenação do Lion CRM

> Arquivo do **Arquiteto (Líder)**. Os agentes Backend, Frontend e QA leem este arquivo, não a conversa.
> Status: **APROVADO pelo José Samuel em 11/12/2026.** Fase 05 em andamento: código do Backend pronto (187 testes locais); migration 009 **aplicada no dev** em 11/12 (test:remote 39/39); telas do Frontend prontas (commit 556f360); **QA reprovou** (1 alto: tela de regras quebra ao marcar etapa; 1 médio: `company_directory` mostra e-mail ao vendedor; 2 baixos). **Etapa atual: correções.** Backend ✅ (migration `20261212000000` aplicada no dev, commit 6f9a26a, test:remote 40/40); Frontend ✅ (commit ff5576b). **QA APROVOU no reteste** (192/192, remoto 40/40, E2E 65/65). **Merge na `main` aprovado pelo José e feito em 11/12/2026** (commit 956ba94). Publicado no site de teste em 12/12/2026. **Atual: Fase 05.1, Membros independentes (seção 6), aprovada pelo José em 12/12/2026. Backend ✅ (commits 2310280, d5516d2, a9aef2f; migrations e função `crm-members` só no dev; conferido pelo Arquiteto: test:db 188/188, npm test 236/0 falhas, test:remote 44/44, build ok). Frontend ✅ (commits a267a27 e 91b78f1; conferido: npm test 238/238, build ok). **QA reprovou** (relatório `docs/relatorios/FASE-05-1.md`: 0 crítico, 0 alto, 1 médio, 3 baixos obrigatórios). Correções: Backend ✅ (migration `20261212180000_crm_qa_fixes_phase051.sql` e função republicada, só no dev; commits c29ffa4, 0078e51, 9c87fd8; conferido: npm test 250/250, test:db 193/193, test:remote 45/45 duas vezes seguidas, build ok). Frontend ✅ (commits 558caf8 e daba06b; `react-router-dom` 7.18.7; conferido: npm test 250/250, build ok, `npm audit` sem alerta alto). **QA APROVOU no reteste** (commits 0b9f588 e d1df34b: npm test 250/250, test:db 193/193, test:remote 45/45, test:e2e 108/109 + 1 todo do Lion Systems, build ok). **Merge na `main` aprovado pelo José e feito em 13/12/2026** (commit c1ff30e; conferido na `main`: npm test 250/250, build ok). **No site de teste** desde 13/12/2026: conferido pelo Arquiteto, os arquivos são idênticos ao build da `main`. Pendente do José: revisar o site de teste. **Fase 06 Calendário (seção 6b): QA aprovou; merge na `main` aprovado pelo José e feito em 13/12/2026 (commit b2a5ea5, enviado ao GitHub); no site de teste desde 13/12/2026.** **Atual: entrega curta 06e (seção 6b). O QA reprovou porque a tela falhava em modo avião. A correção R3 (ae4d9a6) resolveu, e o **QA APROVOU a 06e** (8b832c3). **Merge na `main` aprovado pelo José e feito em 13/12/2026** (commit 3e27f1c, enviado ao GitHub; conferido na `main`: npm test 326/326, lint e build ok). **No site de teste desde 13/12/2026**: os arquivos são os do build da `main`, as páginas respondem 200, `.htaccess` dá 403 e não há referência à produção. **06f (sem internet, o digitado não some): QA aprovou; merge na `main` aprovado pelo José e feito em 13/12/2026 (e90fd6a, enviado ao GitHub; conferido: npm test 326/326, lint e build ok); no site de teste desde 13/12/2026.** **06g e Fase 07 Relatórios: QA aprovou; merge na `main` aprovado pelo José e feito em 14/12/2026 (c514552, enviado ao GitHub); no site de teste desde 14/12/2026.** Migration 017 só no dev. **07d: QA aprovou; merge na `main` aprovado pelo José e feito em 14/12/2026 (6d01b64, enviado ao GitHub); no site de teste desde 14/12/2026.** Migrations 017 e 018 só no dev. **Atual: Fase 08, vários funis (seção 6d), aprovada pelo José em 14/12/2026; 08a com o Backend.**

## 1. Decisão de rumo (aprovada por José Samuel em 11/12/2026)

- O time lidera e evolui o **Lion CRM** (Lion Engenharia), na pasta `/var/lib/openbot/Projetos/Lion-CRM`.
- **Ambiente (desde 14/12/2026):** o time roda no servidor **vps-lion** (Linux, usuário `openbot`). Cérebro em `/var/lib/openbot/Projetos/Cerebro`, arquivos compartilhados em `/var/lib/openbot/OpenBot/Shared`. Use `npm`/`npx` (não `npm.cmd`). Chaves do banco de dev já estão nos `.env*.local` (fora do Git). O conector do Supabase só aplica mudanças no `lion-crm-dev` (regra 12 do `CLAUDE.md`). A publicação no site de teste usa o navegador do servidor (hPanel) e o passo a passo de `docs/DEPLOY-TESTES.md`.
- **Não é** o CRM da JSSolar. Vale a regra do `CLAUDE.md`: não misturar dados, clientes ou material da JSSolar. Exceção aprovada pelo José em 14/12/2026: só o **código** do `jssolar-propostas` pode ser trazido para a Fase 09 Propostas (cálculos, fatura e PDF), adaptado à Lion e sem nenhum dado ou marca da JSSolar.
- Os perfis dos agentes falam em "JSSolar": neste projeto, leia "Lion CRM / Lion Engenharia".

## 2. Fontes oficiais (não duplicar aqui)

Antes de qualquer trabalho, siga o [CLAUDE.md](CLAUDE.md) e a ordem de leitura dele: README, ARCHITECTURE, FUTURE, docs/INDEX, doc do módulo, nota do Cérebro. Regras de código, banco, testes e Git: [docs/DEVELOPMENT-RULES.md](docs/DEVELOPMENT-RULES.md) e [docs/GIT-FLUXO.md](docs/GIT-FLUXO.md). Visual: [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md). Decisões: [docs/DECISIONS.md](docs/DECISIONS.md).

## 3. Stack (mantida, sem troca)

React 19 + TypeScript + Vite + Tailwind 4 no navegador; Supabase (login + Postgres, schema `crm` com RLS por empresa); teste na Hostinger, produção planejada na Cloudflare.

**Por que manter:** já funciona, tem 121 testes passando, é a mesma do Lion Systems (um só jeito de trabalhar), roda sem servidor próprio (custo quase zero no plano gratuito/atual do Supabase) e é bem conhecida por ferramentas de IA, o que facilita a manutenção pelo José. Trocar agora só custaria tempo.

## 3a. Ritmo dos testes (decisão do José, 14/12/2026)

Vale para todas as entregas, inclusive as que estão em andamento.

- **Modo rápido (o padrão, enquanto o José está no PC):** cada entrega roda `npm test`, `lint` e `build`. Quando mexe no banco, roda também `test:remote`. No e2e, roda **só** as suítes das telas ou funções que mudaram (a nova e as diretamente afetadas). Nada de e2e completo nem de repetir os testes de disputa várias vezes. Depois de cada entrega, o QA faz uma **conferência rápida**, só do que mudou (uns 15 minutos: ler o código e rodar só as suítes dele), e o Arquiteto revisa.
- **Bateria completa (só quando o José disser algo como "pronto, agora vamos testar"):** e2e completo, `test:remote`, repetições dos testes de disputa e a conferência completa do QA. O José costuma mandar à noite ou quando vai sair.
- **Publicação no site de teste (José, 14/12/2026):** na fase de montagem nada está em uso. Então, com os testes rápidos passando, a conferência rápida do QA e a revisão do Arquiteto, o Arquiteto faz o merge na `main`, envia ao GitHub e publica no site de teste **sem esperar a bateria completa e sem pedir antes**, e depois avisa o José. Migrations entram no banco de dev antes do app. A **produção** continua só quando o José mandar.
- Continua valendo: uma bateria por vez no banco de dev, e as sobras [E2E] limpas.

## 4. Onde estamos (11/12/2026)

| Fase | Status |
|---|---|
| 01 Diagnóstico, 02 Estrutura, 02.1 Homologação no dev | ✅ |
| 03 Funil Kanban | ✅ no dev, **aguarda revisão do José** |
| 04 Clientes | ✅ no dev, **aguarda revisão do José** |
| 05 Membros + Configurações | ✅ na `main` (956ba94) e no site de teste |
| 05.1 Membros independentes (4 cargos, logins criados pelo CRM) | ✅ Concluída: QA aprovou no reteste (12/12); merge na `main` em 13/12/2026 (c1ff30e) |
| 06 Calendário (tarefas e follow-up com data) | ✅ Na `main` (b2a5ea5) e no site de teste desde 13/12/2026; falta a 06e (R1 e R2) |
| 07 Relatórios | ✅ Na `main` (6d01b64) e no site de teste desde 14/12/2026 |
| 08 Configurações + vários funis | Aprovada pelo José (14/12/2026), seção 6d; 08a ✅ 75cff40, 08b ✅ 4a2e0ad, 08c ✅ QA aprovou (bae2f8c), 08c.1 ✅ (d9a2490). **Na `main` (704624f) e no site de teste desde 14/12/2026.** Faltam 08d/08e (outras seções de Configurações) e a conferência completa na bateria noturna |
| 09 Propostas (gerar o PDF no CRM, com o código do `jssolar-propostas`) | ordem e reúso aprovados pelo José em 14/12/2026; especificação a escrever |
| 10 Homologação e produção | ○ |
| Depois da 10 | WhatsApp, planilhas, PWA (FUTURE, P3) |
| WhatsApp (chat no CRM ligado a cliente e funil) | Em 14/12/2026 o José pediu um agente só para isso: **agente WhatsApp** criado. Estudo entregue em 14/12: `/var/lib/openbot/OpenBot/Shared/lion-whatsapp\ESTUDO-WHATSAPP.md`. **Decisões do José (14/12):** API oficial da Meta (Cloud API), direto e sem intermediário; a W0 (cadastro e verificação na Meta, sem código) começa já; o código (W1 Dados → W2 Servidor → W3 Tela → W4 Ações → W5 QA → W6 Piloto) entra **depois da Fase 09**; a Lion usa um número central e também os celulares dos vendedores. Até a W1, o agente não usa o banco de dev. ✅ Guia da W0 entregue (`...\lion-whatsapp\W0-GUIA.md`): 7 passos do José, de 2 a 3 h, sem custo; a verificação leva até 14 dias úteis. A 1ª versão usa só o número central; os celulares pessoais ficam fora. A coexistência exige virar Tech Provider: testar com um chip de teste, nunca primeiro com o central. **Com o José:** fazer a W0 e responder as 13 perguntas da Parte 3 antes da W1 |
| Reúso do DeskcommCRM | O DeskcommCRM é um CRM open source com **licença MIT**: pode copiar, mantendo o aviso de autoria de Rafael Melgaço. Em 14/12/2026 o José decidiu **copiar peças para o Lion CRM, sem trocar de sistema**, olhando o CRM inteiro. Mapas só de estudo, em `/var/lib/openbot/OpenBot/Shared/lion-reuso-deskcomm\`: o Backend faz o `MAPA-CRM.md` e o agente WhatsApp, o `MAPA-WHATSAPP.md`. A stack deles é outra (Next.js, Redis, workers, VPS), então só entra lógica pura, SQL, regras e ideias de tela, adaptadas ao nosso Vite + Supabase. Escopo novo volta ao José.<br>**Direção aprovada pelo José em 14/12** (`PROPOSTA-REUSO.md` na mesma pasta):<br>• 08 restante: motivos de perda em lista + etapa da perda; gravar a data de entrada na etapa.<br>• Curta, depois do merge da 08: travar UPDATE/DELETE/TRUNCATE do `audit_log` + teste de catálogo; atualizações pequenas.<br>• 09: regras de proposta (numeração, revisão, centavos; fuso America/Fortaleza) e sequência de retorno.<br>• W1–W5: parte invisível do WhatsApp.<br>• Antes da produção: importar clientes em CSV **e XLSX** (`fflate` aprovada) e LGPD.<br>• Depois da 09: metas (a Lion tem meta mensal), tempo e perdas por etapa.<br>• IA fora.<br>Cópia MIT: `THIRD_PARTY_NOTICES.md` + cabeçalho por arquivo. Cada fase continua com aprovação própria. **Produção e uso pelos vendedores só quando o José disser**; até lá, montar e testar à vontade. |

Ambiente de teste: https://crm-teste.lionengenharia.com.br (aponta só para o Supabase de dev `lion-crm-dev`). Produção: **nenhuma migration aplicada**.

## 5. Como o time trabalha

### Quem faz o quê

| Agente | Pode mexer em | Não mexe em |
|---|---|---|
| **Backend** | `supabase/migrations/`, `supabase/tests/`, `src/modules/<id>/services/`, `types.ts`, `domain/`, `docs/DATABASE.md` | telas, componentes, estilos |
| **Frontend** | `src/modules/<id>/pages/`, `components/`, `hooks/`, `module.ts`, rotas, `src/components/` (só estendendo o design system) | migrations, RLS, funções do banco |
| **QA e Segurança** | `tests/`, `tests/e2e/`, relatórios em `docs/relatorios/` | código de produto (relata, não corrige) |
| **Arquiteto** | `PLANO.md`, docs de decisão, revisão, merge com aval do José | código de produto (só para destravar) |
| **WhatsApp** | estudo e, depois da Fase 09, a integração W1–W6 (mesmas regras de pasta do Backend e do Frontend) | nada antes da W0 do José |
| **Analista de Negócios** | análises em `/var/lib/openbot/OpenBot/Shared/lion-analise-negocios/` (processo, prioridades, histórias com critérios de aceite, indicadores) | código, `PLANO.md`, escopo sem o José |
| **Analista de Tecnologias** | pareceres em `/var/lib/openbot/OpenBot/Shared/lion-analise-tecnologia/` (ferramentas, custos, licenças, dependências, riscos); só comandos de leitura | código, testes no banco de dev, troca de ferramenta sem o José |

Os dois analistas atendem o projeto inteiro e entregam ao Arquiteto, que leva ao José.

### Ciclo de uma entrega

```
Arquiteto define entrega e critérios (aqui)
  -> Backend: migration + testes de banco + serviços (branch feat/fase-NN-...)
  -> Frontend: telas no mesmo branch, depois do Backend
  -> QA: npm test, build, E2E no dev, revisão de segurança -> aprova ou devolve
  -> Arquiteto revisa, atualiza docs/PLANO e abre o PR
  -> José aprova o merge e a publicação no ambiente de teste
```

- Um agente por vez na pasta (Backend antes do Frontend) para não haver conflito.
- Migrations: PGlite (`npm run test:db`) -> `lion-crm-dev` -> `npm run test:remote`. **Produção só com autorização expressa do José.**
- Ninguém faz merge na `main`, publica ou aplica nada em produção sem o aval do José.
- Mudou escopo ou custo: o Arquiteto pergunta ao José antes.
- **Tudo vai para o Cérebro** (pedido do José em 13/12/2026). O vault fica em `/var/lib/openbot/Projetos/Cerebro`; siga o `CLAUDE.md` de lá. Sem senhas, chaves nem dados de clientes.
  - O Arquiteto atualiza a nota `Projetos/Lion CRM.md` a cada etapa e registra as decisões do José em `Decisoes/`.
  - Cada agente, ao entregar, informa na resposta o que deve ir para o Cérebro: o que mudou, os números dos testes e o que ficou pendente.
  - Procedimento novo (como publicar, como rodar algo) vai para `Conhecimento/`.

## 6. Entrega atual: Fase 05.1, Membros independentes (aprovada pelo José em 12/12/2026)

**Objetivo:** Membros vira o cadastro completo de quem usa o CRM. O administrador cria a pessoa com nome, e-mail, cargo e uma senha provisória, e ela entra direto no CRM, sem precisar de cadastro no Lion Systems.

**Decisões do José (12/12/2026):**
- Continua no **mesmo projeto Supabase** do Lion Systems, e **os logins são criados pelo CRM**.
- Primeiro acesso com **senha provisória**: o próprio sistema gera, o admin entrega à pessoa e ela é obrigada a trocar no primeiro login. Não depende de e-mail.
- 4 cargos, com estas permissões:

| Pode | Vendedor | Supervisor | Gerente | Administrador |
|---|---|---|---|---|
| Ver e mexer nos **próprios** clientes, negócios e tarefas | ✓ | ✓ | ✓ | ✓ |
| Ver e mexer nos de **todos** | — | ✓ | ✓ | ✓ |
| Passar um negócio para outro vendedor | — | ✓ | ✓ | ✓ |
| Cadastrar, editar e desativar vendedores e supervisores | — | — | ✓ | ✓ |
| Configurações do funil | — | — | ✓ | ✓ |
| Cadastrar, editar e desativar gerentes e administradores | — | — | — | ✓ |

"Próprios" quer dizer:
- **negócio** e **tarefa**: `owner_id` = a pessoa;
- **cliente**: criado por ela (`created_by`) ou com pelo menos um negócio dela.

### O que muda na base (Backend)

1. **Cargos.** `commercial_role` passa a aceitar `admin`, `manager`, `supervisor` e `seller`. Os membros atuais mantêm o cargo que têm. A regra de "último administrador" continua valendo.
2. **Independência do Lion Systems.**
   - O acesso ao CRM deixa de exigir vínculo em `public.user_companies`. Passa a valer só o `crm.members` ativo (revisa D05 e D27).
   - O nome do membro fica no próprio `crm.members`. O app não depende mais de `public.profiles` para exibir nomes.
   - `company_id` continua sendo a empresa Lion Engenharia de `public.companies`, só para leitura.
   - Nada no schema `public` é alterado.
3. **Função de servidor `crm-members` (Supabase Edge Function, gratuita).** Esta é a primeira peça de servidor do CRM. Ela usa a chave `service_role`, que fica **só** no ambiente da função e nunca no front. A função faz:
   - **criar membro**:
     - confere se quem chama é admin ou gerente, e se o cargo pedido é permitido para ele;
     - se o e-mail **não** tem conta, cria o login com senha provisória gerada pelo sistema e marca "precisa trocar a senha";
     - se o e-mail **já tem** conta (por exemplo, alguém do Lion Systems), só vincula ao CRM, sem mexer na senha dela;
   - **gerar nova senha provisória** para um membro (o "esqueci a senha" sem e-mail). Segue a mesma regra de quem pode gerenciar quem.
   - A senha provisória aparece **uma vez só** para o admin, e nunca é gravada em log, auditoria ou banco do CRM.
4. **Troca obrigatória da senha.** Enquanto "precisa trocar a senha" estiver marcado:
   - o banco nega acesso aos dados do CRM;
   - a pessoa só consegue trocar a senha.

   Depois da troca, a marcação sai.
5. **Permissões por cargo no RLS**, conforme a tabela acima, para clientes, negócios, tarefas, histórico e relatórios.
   - Vendedor não enxerga dados de outros nem por API direta.
   - Para CPF/CNPJ que já existe num cliente de outro vendedor: mensagem "já existe um cliente com esse documento, fale com seu supervisor", sem mostrar os dados.
6. **Gerente não promove ninguém** a gerente nem a administrador, e não edita nem desativa administradores ou gerentes.
7. **Desativar** continua sendo o "excluir" do CRM. O histórico fica, e o login do Lion Systems **não** é bloqueado.
8. Testes de banco (PGlite) cobrindo:
   - cada cargo, com o que ele **não** pode fazer;
   - vendedor A tentando ler e editar dados do vendedor B;
   - gerente tentando criar admin;
   - pessoa com senha provisória tentando ler dados;
   - último admin;
   - membro sem `user_companies` entrando normalmente.
   - Testes da função com uma conta falsa, sem nenhuma chamada a produção.

### Telas (Frontend)

1. `/membros`:
   - "Novo membro": nome, e-mail, cargo e cargo/função, com a lista de cargos limitada ao que quem está logado pode dar;
   - depois de salvar, mostra a senha provisória uma vez, com botão copiar e o aviso "entregue à pessoa; ela troca no 1º acesso";
   - editar, desativar, reativar e "Gerar nova senha provisória";
   - quem não pode gerenciar vê só a lista.
2. Tela **"Troque sua senha"** no primeiro acesso, que bloqueia o resto do app até a troca.
3. Funil, clientes e tarefas respeitam o cargo:
   - o vendedor vê só o que é dele;
   - supervisor e acima veem tudo e ganham "Passar para outro vendedor" no negócio.
4. Design system, claro e escuro, e celular sem rolagem horizontal.

### Entrega do Backend (12/12/2026, conferida pelo Arquiteto)

- Commits 2310280 (migrations e RLS), d5516d2 (função e serviços), a9aef2f (docs).
- Migrations `20261212120000_crm_independent_members_phase051.sql` e `20261212120100_crm_rls_by_role_phase051.sql`, aplicadas **só no dev**. Função `crm-members` publicada **só no dev**.
- **Contrato da função** (`supabase.functions.invoke('crm-members')`):
  - `{action:"create", companyId, email, fullName, role, jobTitle?}` → `{status:"created", userId, memberId, temporaryPassword}` ou `{status:"linked", userId, memberId}` (e-mail que já tinha conta: sem senha nova).
  - `{action:"reset_password", memberId}` → `{status:"reset", temporaryPassword}`.
  - Erros: `{error:{code,message}}`. Códigos: `invalid_request`, `not_authenticated`, `forbidden`, `reserved_email`, `member_not_found`, `already_member`, `reset_not_allowed`, `member_inactive`, `internal`.
- Serviços para o front: `createMember`, `resetMemberPassword`, `changeProvisionalPassword`, `updateMember` (aceita `fullName`). Regras em `domain/members.ts`: `canManageMembers`, `assignableRoles`, `seesAllRecords`, `canConfigureFunnel`, `roleLabel`, `validateNewMember`, `validateNewPassword`. Passar negócio: `updateOpportunity(id, {owner_id})`.
- **Ajustes do Backend em relação ao plano** (aceitos pelo Arquiteto; o item 1 foi confirmado pelo José em 12/12):
  1. **D33:** "Gerar nova senha provisória" só para contas criadas pelo CRM nesta empresa, sem vínculo no Lion Systems e sem outra empresa. Nos outros casos: `reset_not_allowed`. Evita tomar a conta de alguém do Lion Systems.
  2. Perfil bloqueado ou excluído no Lion Systems continua sem acesso; e-mail de super admin do Lion é recusado.
  3. Ao passar um negócio, as tarefas abertas dele vão junto.
  4. `add_member` antigo continua exigindo vínculo Lion; o caminho novo é a função.
- O site de teste já tem o front da 05.1 (13/12/2026), alinhado com as regras novas do banco do dev. Sobrou no dev uma conta de teste desativada (`smoke-fase051-…@example.com`).

### Entrega do Frontend (12/12/2026, conferida pelo Arquiteto)

- Commits a267a27 (telas) e 91b78f1 (docs). Capturas em `capturas/fase-05.1/` (desktop e 360 px, claro e escuro).
- Mudanças de comportamento aceitas pelo Arquiteto:
  - tarefa nova num negócio fica com o responsável pelo negócio, não com quem criou;
  - "Passar para outro vendedor" também permite "Deixar sem responsável". Só supervisor ou acima vê o negócio nesse caso.
- Não testado pelo Frontend no navegador: cargo gerente, e desativar/reativar. O aviso "e-mail já tinha conta" só foi testado com resposta simulada.
- Ficaram no dev, desativados ou arquivados, dados de teste `e2e-f051-*` e registros `[E2E]`.

### Correções pedidas pelo QA (12/12/2026, relatório `docs/relatorios/FASE-05-1.md`)

**Backend (primeiro):**
- **M1:** quando o responsável de um negócio muda, **todas** as tarefas abertas do negócio vão para o novo responsável. Se o negócio ficar sem responsável, as tarefas abertas também ficam sem responsável, e só supervisor ou acima as vê. Vale também ao sair de "sem responsável" para um vendedor.
- **B3:** "Gerar nova senha provisória" recusa quem é super admin no Lion Systems (lista `super_admin_emails` ou marca de super admin).
- **B4:** gerente não inclui membro por gravação direta em `crm.members`. Incluir só pelas funções.
- **B5** (recomendado): "precisa trocar a senha" não é legível pelos colegas por leitura direta.
- **B6** (recomendado): não vincular conta cujo e-mail nunca foi confirmado; devolver erro claro.

**Frontend (depois do Backend):**
- **B1:** primeiro acesso sem rolagem horizontal em 360 px, com e-mail longo.
- **B2:** Esc não fecha a janela da senha provisória.
- **B7:** texto das regras do funil passa a citar gerente e administrador.
- `package.json`: `test:e2e` passa a rodar as duas suítes novas do QA.
- `react-router` atualizado para 7.18.7 ou mais (alerta alto do `npm audit`), sem mudar mais nada.

**Bloqueio antes da produção (Lion Systems, não é desta fase):** pelo `init.sql`, `public.profiles` é legível sem login e cada usuário pode marcar `is_super_admin` e `is_blocked` no próprio perfil. Como o CRM cria logins na mesma base, isso precisa ser conferido e corrigido na produção do Lion Systems antes de o CRM ir para produção. Decisão do José (seção 7).

### Critérios de pronto (QA confere)

- [ ] `npm test` e `npm run build` passando, sem teste pulado
- [ ] Migration aplicada no `lion-crm-dev`, `test:remote` passando e a função publicada **só no dev**
- [ ] E2E com login real dos 4 cargos:
  - admin cria vendedor;
  - vendedor entra com a senha provisória, é obrigado a trocar e vê só os próprios dados;
  - supervisor passa um negócio;
  - gerente não consegue criar admin.
- [ ] Senha provisória e `service_role` não aparecem em nenhum log, resposta repetida, bundle do front nem no Git
- [ ] Revisão de segurança sem achado crítico ou alto em aberto
- [ ] Docs: MEMBERS.md, DATABASE.md, ARCHITECTURE.md (identidade e primeira Edge Function), DECISIONS (revisão de D05 e D27, decisões novas), CHANGELOG, FUTURE, ROADMAP, nota do Cérebro

**Riscos e atenções:**
- **Mesma base de logins.** Uma pessoa criada pelo CRM também passa a existir na base de logins do Lion Systems, e o gatilho do próprio Lion Systems cria o perfil dela.
  - Sem vínculo de empresa lá, ela não deve ver nada no Lion Systems. O QA confere isso no dev.
  - Quem já usa o Lion Systems e é vinculado ao CRM continua com **uma senha só** para os dois.
- **Publicar a função.** Precisa do login da Supabase CLI no dev. Se pedir login, o José entra quando for a hora.
- **Custo:** R$ 0. Edge Functions estão incluídas no plano atual do Supabase.
- **Fora desta fase:**
  - convite por e-mail;
  - equipes (supervisor só da própria equipe);
  - metas por vendedor;
  - bloquear o login também no Lion Systems.

## 6b. Fase 06 (Calendário): APROVADA pelo José em 13/12/2026

**Branch:** `feat/fase-06-calendario` (criada da `main`). **✅ QA APROVOU no reteste em 13/12/2026** (commit d88c2ba; relatório `docs/relatorios/FASE-06.md`, seção "Reteste 06d").
- Números do QA: npm test 321/321, test:db 211/211, test:remote 48/48 duas vezes, test:e2e 108 ok + 1 todo antigo, fase06-api 25/25, calendario-fase06 28/28, lint e build ok, `npm audit` sem vulnerabilidades.
- **Merge na `main` aprovado pelo José e feito em 13/12/2026** (commit b2a5ea5, enviado ao GitHub). Conferido na `main`: npm test 321/321, test:db 211/211, lint e build ok.
- **No site de teste desde 13/12/2026:** build de teste só com o banco dev (0 referências à produção), `/`, `/entrar`, `/calendario` e `/redefinir-senha` respondem 200 e `/.htaccess` dá 403. As migrations 014 a 016 seguem só no dev; produção só com aval do José.
- **Entrega curta 06e (branch `fix/fase-06e-ajustes`, criada da `main`):**

  | Parte | Dono | Critério de pronto |
  |---|---|---|
  | R1 | Backend | Erro de rede ("Failed to fetch" e parecidos) vira mensagem em português em `pipeline-service`, `clients-service` e `members-service`, como já faz o Calendário; teste unitário para cada serviço; npm test, lint e build ok |
  | R2 | Frontend | No painel do Funil, o aviso de data some ao trocar de modo; teste ou e2e cobrindo; npm test, lint e build ok |
  | Conferência | QA | Reteste de R1 e R2 sem internet no celular de 360 px; observar o e2e de Membros |

  - **R1 ✅ Backend** (commit fbcf4e5): "Sem conexão. Confira a internet e tente de novo." no Funil, em Clientes e em Membros. Helper comum em `src/core/shared/network-error.ts`. Conferido pelo Arquiteto: npm test 326/326, lint e build ok. **Regra nova:** todo serviço novo usa `isNetworkError`/`OFFLINE_MESSAGE` no tratamento de erro.
  - **R2 ✅ Frontend** (commit 37cdfcc): o aviso de data some ao trocar de modo no painel do Funil. O defeito só existia ali; Calendário e novo negócio ganharam teste. Novo e2e `tests/e2e/fase06e-aviso-data.e2e.ts` (3/3 no dev). Conferido pelo Arquiteto: npm test 326/326, lint e build ok, captura 360 px revisada.
  - **Conferência: QA REPROVOU a 06e** (0e1089c, relatório em `docs/relatorios/FASE-06.md`, seção "Entrega 06e"). R2 aprovado, sem regressão. O R1 só funciona com sinal ruim. Em **modo avião** aparece o achado **S1 (médio)**, que já existia antes e também está na `main`:
    - Funil, Clientes, ficha, Membros e Calendário ficam carregando sem fim;
    - as gravações ficam em "Salvando…" sem aviso, e concluir no Calendário mostra "Concluída" sem ter salvo;
    - o pedido é enviado sozinho quando a internet volta, e repetir grava em dobro.
    - **Causa:** o TanStack Query pausa os pedidos quando o navegador está offline, então o serviço nem é chamado.
  - **R3 (Frontend, branch `fix/fase-06e-ajustes`):**
    - em `src/core/providers/app-providers.tsx`: `networkMode: "always"` nas consultas e nas gravações, e `refetchOnReconnect: true` nas consultas;
    - nada pode aparecer como salvo sem ter salvo (o "Concluída" do Calendário).
    - **Pronto quando:** `tests/e2e/fase06e-sem-internet.e2e.ts` passa 25/25; npm test, lint e build ok; nenhuma gravação repete sozinha quando a internet volta.
    - Depois, o reteste do QA, com o B1 do Calendário também em modo avião.
  - **R3 ✅ Frontend** (ae4d9a6):
    - consultas e gravações com `networkMode: "always"` e `refetchOnReconnect` nas consultas.
    - Números do Frontend: fase06e-sem-internet 25/25; test:e2e 108 pass, 0 fail, 1 todo.
    - Conferido pelo Arquiteto: npm test 326/326, lint e build ok, diff só em `app-providers.tsx`, no teste e no CHANGELOG.
    - Ponto aberto (baixo, fora da R3): se uma atualização em segundo plano falha sem internet, a tela já carregada troca os dados pelo aviso "Sem conexão". Fica para depois, salvo se o QA classificar como obrigatório.
    - **Reteste delegado ao QA.**
  - **✅ QA APROVOU a 06e no reteste** (relatório: commit 8b832c3, `docs/relatorios/FASE-06.md`, seção "Reteste da 06e, depois da R3").
    - S1 fechado, e o B1 do Calendário está ok com sinal ruim e com modo avião. Sem falha de segurança.
    - Números: npm test 326/326, test:db 211/211, test:remote 48/48, test:e2e 108 pass/0 fail/1 todo, fase06e-sem-internet 25/25, lint e build ok, audit 0, bundle sem a referência da produção.
    - Atividades sem internet: 0 gravações repetidas quando a internet volta.
    - **Próximo passo: o José aprovar o merge na `main`**, o envio ao GitHub e a publicação no site de teste.
  - **06f (Frontend, depois da P6b.1 do Painel; em paralelo com a 07a):**
    - **O1 (médio):** cerca de 44 s depois de a internet cair, a atualização automática do Funil troca a tela por "Sem conexão", e o que estava sendo digitado em "Nova oportunidade" ou no título da atividade se perde. Com sinal ruim isso já acontecia na `main`; em modo avião veio com a R3.
      - Correção: mostrar a tela de erro só quando não houver dados (`error && !data`); com dados na tela, mostrar só uma faixa de "Sem conexão".
      - O QA recomenda resolver antes de os vendedores usarem o CRM de verdade.
    - **O2 (baixo):** no Calendário, "Mudar data" e "Editar" ficam em "Salvando..." por cerca de 15 s depois do aviso. Depois liberam, sem gravar nada.
    - **O3 (só teste, com o QA):** corrida de tempo no teste "negócio passa com a tela aberta".
    - Ainda não testado: "Reabrir" sem internet, Safari, Firefox e aparelho real.
    - **✅ Frontend (f35f101, 19e1e82):** componente `StaleData`/`StaleNotice` (`src/components/feedback/stale-data.tsx`), aplicado em 7 telas e nos diálogos. No Calendário, o `onSettled` não espera mais a recarga.
      - Números do Frontend: fase06f 18/18, fase06e 25/25, e2e 107/109 (1 todo; "Voltar ao padrão" passou ao repetir).
      - Conferido pelo Arquiteto: npm test 326/326, lint ok, sem migration e sem referência à produção.
      - Fora do escopo: o salvar de Membros e de Regras do funil também espera a recarga.
      - **QA delegado (13/12/2026).**
    - **✅ QA APROVOU a 06f (8a88423, `docs/relatorios/FASE-06.md`).**
      - O1 foi confirmado com sinal ruim e em modo avião: 14 formulários, mais de 75 s sem rede. O texto fica, nada é gravado offline e salvar de novo grava 1 vez.
      - O2 foi confirmado.
      - Números: npm test 326/326, test:db 211/211, test:remote 48/48, e2e 108 + 1 todo, fase06f-qa 38/38, audit 0.
      - "Voltar ao padrão" era corrida do teste, já corrigida.
      - **José aprovou. Merge na `main` (e90fd6a), enviado ao GitHub e publicado no site de teste (13/12/2026).**
  - **06g (Frontend), achados anteriores à 06f, que o QA viu no teste:**
    - **G1 (médio):** em 360 px, com nome de cliente longo, "Nova oportunidade" (aberta pela ficha) rola para o lado e corta campos, mesmo com internet. Falta `min-w-0` nos `fieldset` de `new-opportunity-dialog.tsx` (linhas ~88 e ~151).
    - **G2 (baixo):** sem rede, o salvar de Regras do funil fica ~16 s em "Salvando…". Não esperar a recarga em `useInvalidateSettings` (`use-pipeline.ts`), como foi feito no Calendário. Membros não precisa.
    - ✅ **Frontend (64bacc5).** ✅ **QA APROVOU em 14/12/2026 (c86d8df)**, sem falha de segurança.
      - G1 testado em 360 e 320 px; G2 testado com sinal ruim, em modo avião e com a rede de volta.
      - Números: npm test 326/326, test:db 211/211, test:remote 48/48, e2e 107 + 1 todo. Uma falha veio de outro agente usando o mesmo banco: Membros sozinho passou 26/26.
      - ✅ José aprovou: merge na `main` com a Fase 07 (c514552), GitHub e site de teste em 14/12/2026.
    - **Achados antigos para depois (baixos, Frontend, não bloqueiam):**
      - **G3:** a ficha do cliente rola de lado em telas com menos de 353 px (`client-detail-page.tsx:128`).
      - **G4:** se a rede cai logo depois de "Voltar ao padrão", o campo mostra o valor antigo sob a faixa "Sem conexão".
    - **Regra nova:** não rodar baterias de teste ao mesmo tempo no banco de dev.
    - **Para depois (baixo, sem dono ainda):** pedido pendurado não tem tempo limite. "Salvando…" seguiu por mais de 90 s em Novo cliente, com risco de duplicar se a pessoa repetir. Pede desenho próprio, então não entra na 06g.
  - **Regra nova (QA, 13/12/2026):** todo teste "sem internet" cobre os dois casos, sinal ruim e modo avião.
- **Achados baixos da 06 (resolvidos na 06e):**
  - **R1:** sem internet, aparece "TypeError: Failed to fetch" em Funil, Clientes e Membros (já existia antes desta fase). Dono: Backend.
  - **R2:** no painel do Funil, o erro de data continua na tela ao trocar de modo (cosmético). Dono: Frontend.
- O e2e de Membros ficou instável uma vez: observar.

- **06a ✅** (commits 6dac13a, f91f863 e 110cc84; sem migration; decisão D36: API direta, sem RPC e sem biblioteca). Conferido pelo Arquiteto: npm test 275/275, test:remote 46/46, lint ok, build ok.
- **06a.1 ✅** (commits 9dbdb6f, ee55f3c e 50dd061; migration 014 `20261213090000_crm_activity_reopen_guard.sql` aplicada só no dev).
  - `createCalendarActivity`: cria atividade ligada a uma oportunidade ou só a um cliente.
  - `fetchOverdueActivities`: traz as atrasadas antigas para a Agenda, no máximo 200.
  - N1 corrigido (decisão D37): numa tarefa concluída, só o dono atual do negócio ou um supervisor para cima pode reabrir a tarefa ou tirá-la do negócio.
  - Conferido pelo Arquiteto: npm test 287/287, test:db 205/205, test:remote 47/47, lint ok, build ok.
- **06b ✅** (commits 0bef968 e 782d34c): telas Mês, Semana, Dia e Agenda.
  - Até 768 px abre a Agenda; acima disso abre o Mês.
  - Criar com oportunidade ou só com cliente; filtro por vendedor só para gestor.
  - Capturas em `docs/relatorios/capturas/fase-06/`, que ficam fora do Git, como nas fases anteriores.
  - Conferido pelo Arquiteto: npm test 300/300, lint ok, build ok, capturas revisadas.
- **06c: o QA REPROVOU** (relatório `docs/relatorios/FASE-06.md`, commit cf0b8a0).
  - Nenhum achado crítico ou médio.
  - **A1, alto:** data impossível (infinito, antes de Cristo) gravada por um vendedor derruba a Agenda e o Funil de quem vê o negócio.
  - **B1:** erro de rede aparece em inglês.
  - **B2:** com exatamente 200 atrasadas, a tela avisa que há mais.
  - **B3:** data extrema no endereço trava a aba.
  - Passaram: cargos, N1/D37 e fuso.
  - Números: npm test 300/300, test:db 205/205, remoto 47/47 duas vezes, e2e 108 ok.
- **06d, correções:**
  - **Backend:**
    - migration 015 com limite de datas (2000 a 2100) em `due_at`, `completed_at` e outras colunas de data que o funil mostra;
    - validação no serviço;
    - erro de rede em português (B1);
    - `fetchOverdueActivities` passa a dizer se sobrou atividade de fora (B2);
    - **D38, decisão do Arquiteto:** numa tarefa concluída de negócio que passou para outra pessoa, o antigo dono não altera mais nada; supervisor para cima continua podendo.
  - **Frontend (depois):**
    - formatação de data que não quebra ("Data inválida");
    - tela de erro no roteador (`errorElement`);
    - mensagens do B1;
    - aviso "mais de 200" só quando há mais (B2);
    - faixa de anos no endereço (B3).
  - **QA:** reteste.
**Decisão do José:** no celular, a visão **Agenda** abre primeiro; no computador, **Mês**.

**Objetivo:** cada vendedor ver e organizar os próprios compromissos (ligações, visitas, propostas) num calendário; o gestor vê o time todo. Fonte: `docs/modules/CALENDAR.md` e linha 06 do roteiro.

**O que já existe (não refazer):**
- Tabela `crm.activities` com tipo, título, data (`due_at`), conclusão (`completed_at`), dono e vínculo com cliente ou oportunidade.
- Regras de acesso por papel da 05.1: vendedor só enxerga e altera as próprias atividades.
- Índices por empresa + data e por dono + data (consulta por período já é rápida).
- Selo "Atividade atrasada" no cartão do funil: o critério "atrasadas aparecem no funil" já está cumprido.
- Biblioteca de arrastar (`@dnd-kit`) já instalada.

**Decisão técnica do Arquiteto:** calendário feito por nós, sem biblioteca nova e sem custo. Motivo: só precisamos de mês, semana e dia; uma biblioteca pronta pesa no celular e é difícil de deixar com a cara do CRM.

**O que o José vai ver:**
- Menu "Calendário" (`/calendario`) com visões **Mês**, **Semana**, **Dia** e **Agenda** (lista dos próximos dias).
- Cores por tipo de atividade; nome ou inicial do vendedor quando o gestor vê o time.
- Atrasadas em vermelho; botão "Concluir" com um toque.
- Criar atividade clicando no dia, sempre ligada a um cliente ou oportunidade.
- Mudar a data arrastando (computador) ou pelo botão "Mudar data" (celular).
- Abrir a atividade leva ao cliente ou à oportunidade.
- Gestor e admin filtram por vendedor.
- Horário sempre de Fortaleza.

**Entregas (uma por vez, cada uma só avança com aprovação do QA):**

| Entrega | Quem | Pronto quando |
|---|---|---|
| 06a Dados | Backend | Consulta de atividades por período (com filtro de vendedor) e ações concluir, reabrir e mudar data; testes provando que vendedor não vê nem altera atividade de outro; testes passando local e no dev |
| 06b Tela | Frontend | Visões mês, semana, dia e agenda funcionando em 360 px e no computador; criar, editar, concluir, arrastar; prints anexados |
| 06c Conferência | QA | Regras por papel, fuso de Fortaleza, atrasadas, celular; relatório `docs/relatorios/FASE-06.md` aprovado |

**Fora desta fase:** avisos por e-mail ou WhatsApp, lembretes, integração com Google Calendar (fica no futuro), atividades repetidas.

**Custo:** nenhum serviço novo. Banco continua só no dev.

## 6c. Fase 07 (Relatórios): APROVADA pelo José em 13/12/2026

**Aprovada com as fórmulas abaixo.** Conversão confirmada: ganhos ÷ (ganhos + perdidos) no período. Começa com a 07a (Backend) logo depois que a 06e for aprovada pelo QA e entrar na `main`. Até lá ninguém cria a branch, porque a pasta é compartilhada e a 06e está em andamento.

**Ordem confirmada pelo José em 13/12/2026:** a 07 é Relatórios, como no roteiro. Propostas continua depois da 08. Para quando chegar a vez dela: hoje a Lion monta proposta em planilha ou Word/PDF.

**Insumo para a fase de Propostas (14/12/2026).** O José mandou um PDF de proposta real, de 10 páginas. O arquivo não fica no repositório porque tem dados de cliente. Estrutura:
1. **Capa:** potência (kWp), cliente, consultor, número e data.
2. **Páginas fixas:**
   - como funciona a energia solar;
   - missão, visão e valores;
   - projetos executados;
   - o que a proposta inclui;
   - garantias: instalação 12 meses, módulos 12 anos, inversor 10 anos, desempenho de cerca de 25 anos.
3. **Projeto:**
   - cidade, consumo médio, tipo de conexão e tipo de telhado;
   - potência, geração estimada (kWh/mês) e área útil;
   - economia mensal e anual;
   - gráfico de geração contra consumo, mês a mês.
4. **Equipamentos:** módulos e inversor (modelo e quantidade), os 5 passos e os números de CO², árvores e carros.
5. **Condições comerciais:** preço à vista, o que está incluso e as observações 1 a 4.
6. **Análise financeira:**
   - payback, VPL e TIR;
   - comparação com poupança e renda fixa (110% do CDI);
   - Fio B, pela Lei 14.300;
   - fluxo de caixa de 25 anos.
7. **Fecho:** contrato à parte, CNPJ e contatos, QR codes e validade de 7 dias.

**Decisões do José (14/12/2026):**
- Hoje a proposta sai de um programa pago. O CRM vai **gerar o PDF** e **substituir esse programa**.
- **Reaproveitar só o código** do gerador do José (`C:\Projetos\jssolar-propostas`, só no PC do José e fora do servidor, React/Vite + Cloudflare Worker + Supabase próprio, de 1 usuário):
  - o que vem: cálculos on-grid, leitura da fatura da Cosern, catálogo de kits e PDF;
  - adaptado ao `crm`, com RLS por empresa e cargo, ligado ao cliente e ao negócio;
  - com a marca e o modelo de 10 páginas da Lion;
  - sem dados, kits, logo ou banco da JSSolar.
- **Ordem:** 08 Configurações (com os cadastros que a proposta usa), 09 Propostas, 10 Homologação e produção.

Detalhes do modelo atual para o José revisar:
- o texto da validade está sobreposto na última página;
- erros de digitação: "Concessinária" e "FUNC IONA";
- a visão fala em "até 2025";
- na tabela de fluxo de caixa, os títulos das colunas parecem trocados.

**Branch:** `feat/fase-07-relatorios`, criada da `main` depois que a 06e entrar. Fonte: `docs/modules/REPORTS.md` e linha 07 do `ROADMAP.md`.

**Objetivo:** o José e os gestores veem, toda semana e todo mês, quanto o time vendeu, o que está parado e quem está atrasado. Os números são reais, do banco, e batem com uma conta feita direto no SQL.

**O que entra:**
1. **Menu "Relatórios"** (`/relatorios`) com período: esta semana, este mês, mês passado ou datas escolhidas. Horário de Fortaleza.
2. **Números de agora**, que valem para o momento e não dependem do período:
   - negócios abertos e o valor deles;
   - quantos estão em proposta (etapas de `company_settings.proposal_stage_keys`);
   - quantos estão parados (`stalled_days`);
   - atividades atrasadas.
3. **Números do período:**
   - negócios novos;
   - ganhos e valor vendido (por `won_at`);
   - perdidos (por `lost_at`) e os principais motivos;
   - conversão;
   - atividades concluídas.
4. **Desempenho por vendedor:** uma linha por pessoa com novos, ganhos, valor vendido, conversão e atrasadas.
   - Só supervisor e acima veem a tabela do time.
   - O vendedor vê só os próprios números.
5. **Filtros:** vendedor (supervisor e acima), origem e etapa.
6. **Exportar planilha (CSV com `;`, UTF-8 com BOM, abre certo no Excel):** negócios do período, clientes, atividades e desempenho por vendedor. Cada um respeita o que a pessoa pode ver.
7. **Celular 360 px:** cartões em 2 colunas e tabela de vendedores em lista. **Computador:** grade de cartões e tabela.

**Decisões técnicas (para o time):**
- **D39.** Os números são somados no banco, numa função `crm.report_*` com `SECURITY INVOKER`. Assim vale o RLS de cada cargo, e o celular não baixa milhares de linhas. Tudo vem em uma chamada por tela.
- **D40.** O CSV é montado no navegador a partir de consultas paginadas com o RLS (padrão do Calendário). Sem serviço novo.
- **D41.** Sem biblioteca de gráficos. As barras simples são feitas em CSS, com os tokens do design system.
- **Regra da casa:** a função nova usa o helper de erro de rede (`src/core/shared/network-error.ts`). Toda data nova segue a faixa de 2000 a 2100.

**Fórmulas (o José confirma ao aprovar):**

| Número | Conta proposta |
|---|---|
| Conversão | ganhos ÷ (ganhos + perdidos) com `won_at`/`lost_at` no período |
| Valor vendido | soma do valor dos ganhos no período |
| Parado | negócio aberto sem movimento há mais que `stalled_days` (padrão 7) |
| Atrasada | atividade não concluída com data antes de agora |

**Entregas, uma por vez:**

| Entrega | Dono | Critério de pronto |
|---|---|---|
| 07a Dados | Backend | Funções de resumo, por vendedor e motivos de perda. Testes provam que o vendedor só soma o que é seu e que cada número bate com um SQL de conferência escrito à mão. Testes passando local (PGlite) e no dev. Migration só no dev. |
| 07b Tela | Frontend | `/relatorios` em 360 px e no computador, com filtros, cartões, tabela por vendedor e os 4 CSV abrindo certo no Excel, com acentos. Prints anexados. |
| 07c Conferência | QA | Números da tela contra SQL de conferência no dev, por cargo. Fuso de Fortaleza nas viradas de semana e mês. CSV no Excel. Celular. Relatório `docs/relatorios/FASE-07.md` aprovado. |

- **07a ✅ Backend** (e15e9bd, branch `feat/fase-07-relatorios`):
  - migration 017 (`20261214090000_crm_reports.sql`), **só no dev**;
  - funções `crm.report_summary`, `report_sellers`, `report_loss_reasons` e `report_overview` (a tela chama só esta, por `fetchReport`);
  - números do Backend: test:remote 49/49 duas vezes, e as funções no dev são idênticas às testadas no PGlite;
  - conferido pelo Arquiteto: npm test 344/344 e crm-reports 15/15.
  - **D42, confirmada pelo Arquiteto (13/12/2026):**
    - negócio arquivado fica de fora, como no Funil;
    - atividade de negócio ou de cliente arquivado também fica de fora, como no Calendário;
    - "parado" conta a partir de 7 dias, como no Funil;
    - os números contam para o responsável atual;
    - o filtro de etapa usa a etapa atual.
  - Atenção: com muito volume, o relatório custa umas 5 vezes o carregamento do Funil, por causa do RLS linha a linha (medido no PGlite com 3000 negócios). Aceito por enquanto; rever se ficar lento.
- **07b (Frontend):** começa depois da 06f, na branch `feat/fase-07-relatorios`.
  - Contrato: `fetchReport({companyId, from, to, ownerId, sourceId, stageId})` e `reportPeriod("week"|"month"|"last_month", hoje)`; formato em `src/modules/reports/types.ts` e regras em `docs/modules/REPORTS.md`.
  - O CSV (D40) é desta entrega.
  - No merge, conferir o CHANGELOG.md junto com a 06f.
  - **Delegada ao Frontend em 14/12/2026**, na pasta principal `/var/lib/openbot/Projetos/Lion-CRM`.
    - A branch já tem a 06f: merge da `main` em 63d8922, npm test 344/344.
    - Em paralelo, o QA testa a 06g no worktree `/var/lib/openbot/Projetos/Lion-CRM-06f`.
    - Erros de rede usam o helper comum (`network-error.ts`) e a faixa `StaleData`/`StaleNotice` da 06f.
  - ✅ **Frontend entregou em 14/12/2026 (3f29a43).**
    - Arquiteto conferiu: npm test 355/355, lint e build ok, sem referência à produção.
    - e2e da 07b: 7/7.
    - Regras de exportação que o Frontend escolheu, a confirmar no QA:
      - CSV de clientes: todos os ativos visíveis, sem período; só o filtro de origem vale.
      - CSV de negócios: os que entraram, foram ganhos ou perdidos no período.
      - CSV de atividades: as marcadas ou concluídas no período.
      - Texto começado por `= + - @` ganha apóstrofo (contra fórmula no Excel).
    - Atenção do QA:
      - a tabela por vendedor mostra "NO_MEMBER" e "INACTIVE" do dev: confirmar se não vaza nome de fora da empresa;
      - os CSV leem as tabelas com o RLS de quem exporta.
    - **07c entregue ao QA**, depois da 06g.
  - ✅ **07c: QA APROVOU em 14/12/2026 (2568992)**, sem falha de segurança.
    - O que passou:
      - números batem por cargo, nas viradas de mês e de semana no fuso de Fortaleza;
      - o vendedor só vê os próprios números, mesmo forçando a API;
      - os CSV respeitam o RLS e a outra empresa, e no Excel em pt-BR nada vira fórmula;
      - sem internet, e em 360 e 320 px.
    - NO_MEMBER e INACTIVE são vendedores ativos da empresa A, de propósito desde a 05.1. Não é vazamento.
    - Números:
      - 07c-qa 28 + 1 todo (R1), 07b 7/7;
      - npm test 355/355, test:db 226/226, test:remote 49/49;
      - test:e2e 108 + 1 todo;
      - build ok, audit 0.
    - Não testado: Safari, Firefox, celular de verdade, mais de 1000 linhas reais (paginação só simulada).
    - **Achados baixos, ficam para uma 07d depois do merge:**
      - **R1 (Backend):** uma atividade do vendedor A num negócio arquivado do vendedor B conta como atrasada para A, mas não para o supervisor (3 contra 2). Fere a D42.
      - **R2 (Frontend):** um vendedor desativado que tem números aparece na tabela sem "(inativo)".
    - ✅ **José aprovou em 14/12/2026. Merge na `main` junto com a 06g (c514552), enviado ao GitHub e publicado no site de teste.**
      - Conferido na `main`: npm test 355/355, lint e build ok, CHANGELOG sem conflito.
      - No ar: `/`, `/entrar`, `/redefinir-senha`, `/calendario` e `/relatorios` dão 200, e `.htaccess` dá 403.
      - Os 5 JS são iguais ao build, sem referência à produção.
    - A migration 017 está só no dev, o que basta para o site de teste.
- **07d: ajustes baixos (branch `fix/fase-07d-ajustes`, saída da `main` em c514552). Delegada em 14/12/2026.**
  - **Backend: R1.**
    - A atividade atrasada num negócio arquivado deve contar igual para o dono e para o supervisor, seguindo a D42.
    - Migration 018, só no dev.
    - A Fase 08 passa a usar a 019.
    - **Pronto em 14/12 (08e4067).** Negócio arquivado, cliente arquivado ou negócio de cliente arquivado não conta para ninguém, nem em atrasadas nem em concluídas. O filtro de origem/etapa também foi corrigido.
      - Nova função `crm.countable_activity_ids` (DEFINER). Migration 018, só no dev.
      - 358/358, test:db 229/229, test:remote 49/49, lint ok.
    - **Extensão aprovada (14/12, sem mudar escopo nem custo):**
      - o Calendário (lista, atrasadas, contagem) e o CSV de atividades seguem a mesma regra, porque hoje o cartão diz 2 e a lista mostra 3;
      - fechar ou documentar o efeito colateral da função DEFINER: filtrando por origem/etapa, um vendedor poderia deduzir a origem ou a etapa do negócio de um colega.
      - Se precisar de migration nova, usa a 019 e a Fase 08 passa à 020.
    - **Extensão pronta (9cbf857, 14/12).** Calendário, cartão e CSV usam a nova `crm.countable_activities` (INVOKER) e dão o mesmo número para o vendedor e para o supervisor.
      - Os filtros de origem e etapa só usam o negócio que o responsável pela atividade enxerga. **Para o QA julgar:** a atividade num negócio de colega (inclusive uma tarefa concluída de negócio repassado) não entra em nenhum total filtrado.
      - Resta uma dedução aceita: quando o negócio do colega é arquivado, a atividade some. Está no REPORTS.md.
      - Continua na **migration 018**, só no dev. Na produção, a 018 entra antes do app. A Fase 08 segue com a 019.
      - Números: 360/360, test:db 231/231, test:remote 49/49, lint ok, e2e fase07c-qa 30/30. calendario-fase06: as 2 falhas eram dados sobrando de uma rodada interrompida; foram limpos e os testes passaram. O e2e completo fica com o Frontend.
  - **Frontend: R2, G3 e G4.**
    - R2: "(inativo)" ao lado do vendedor desativado na tabela.
    - G3: a ficha do cliente sem rolagem lateral até 320 px.
    - G4: depois de "Voltar ao padrão" com a rede caindo, o campo não fica com o valor antigo.
    - **Commit local ac87330 (14/12):** 360/360, lint e build ok. O e2e completo roda depois do Backend, para não usar o banco ao mesmo tempo.
    - **Fechado na 9cbf857 (14/12):** test:e2e completo 108/109 (0 falhas, 1 todo), calendario-fase06 28/28, 07c-qa 33/33, telas 126/126.
      - Na repetição, sobras de uma rodada cortada (etiqueta qa06t-mxn37qfw) causaram 2 falhas. Foram limpas e a rodada seguinte passou.
      - **Atenção:** salvar um arquivo na pasta durante um e2e recarrega a página e pode derrubar o teste.
  - **QA: reteste da 07d na 9cbf857**, delegado em 14/12. Depois, o José decide o merge, o push e a publicação.
  - **✅ QA APROVOU a 07d em 14/12 (739e0df).** Nenhum achado alto ou médio.
    - Números: npm test 360/360, test:db 231/231, test:remote 49/49, e2e 108 + 1 todo (0 falhas), fase07d-qa 13 + 1 todo. Lint e build ok, sem segredos.
    - 65 filtros testados não revelaram dados de colega. Os efeitos 1 e 2 foram aceitos como baixos (o QA sugere um aviso na tela para o efeito 1).
    - **Achados baixos, vão para a 08b (Frontend):**
      - B1: erro desconhecido do banco aparece cru no funil (`fail()` em `pipeline-service.ts`);
      - B2: "(inativo)" só aparece depois de recarregar;
      - B3: ao sair e voltar para as regras do funil sem internet, o aviso "não confirmado" se perde.
    - B4: `npm audit fix` (esbuild, só desenvolvimento), na 08a.
    - **Antes de publicar:** a migration 018 entra no banco antes do app.
    - Não testado: produção, Safari, Firefox, aparelho real e grande volume de dados.

**Fora desta fase:**
- envio automático por e-mail ou WhatsApp;
- gráficos avançados;
- PDF;
- propostas, contratos e WhatsApp nos relatórios (ficam no futuro).

**Custo:** nenhum serviço novo. Banco continua só no dev.

## 6d. Fase 08 Configurações: RASCUNHO, aguardando o José (pedido de 13/12/2026)

**Pedido do José (13/12/2026, noite):** "Depois [dos Relatórios] quero que faça a aba de configuração. Você começa com o que temos e amanhã eu volto para adicionar mais."

- **Status:** rascunho. Nenhuma linha de código antes do José aprovar e completar a lista.
- **Ordem (José, 14/12/2026):** 08 Configurações, depois 09 Propostas, depois 10 Homologação e produção.
- **Começa:** depois da 07d.
- **Para preparar a 09 (proposta do Arquiteto, depende do ok do José):** as seções abaixo seriam cadastros que a Proposta usa.
  - **Dados da empresa:** razão social, CNPJ, endereço, contatos, redes e validade padrão da proposta.
  - **Kits e equipamentos:** catálogo da Lion com módulos, inversores e preço. Os kits da JSSolar não entram.
  - **Tarifas e premissas:** tarifa da Cosern, fator de geração (kWh/kWp), reajuste da conta, CDI e Fio B.
  - **Textos fixos da proposta:** o que está incluso, garantias, observações e passos.

### Vários funis com colunas próprias (pedido do José, 14/12/2026)

**Pedido:** "alterar o nome da aba de funil de vendas e deixar apenas funil; lá dentro cada etapa personalizada, que eu possa criar a própria coluna do kanban; e mais de 1 funil: Vendas, SDR, Projetos, Compras, Instalação. Assim fica mais organizado e eu posso desfazer e fazer novamente."

**Decisões do José (14/12/2026):**
- entra na Fase 08, antes das Propostas;
- entre funis: botão "Enviar para outro funil";
- todos veem todos os funis;
- só admin cria e edita funis e etapas.

**Como fica:**
- **Menu:** a aba passa a se chamar **"Funil"**. No topo do kanban há um seletor de funil (Vendas, SDR, Projetos, Compras, Instalação…), e a tela lembra o último funil escolhido.
- **Funis:** o admin cria, renomeia, reordena e desativa funis. Só se apaga um funil vazio.
  - O funil de hoje vira **"Vendas"**, com as mesmas etapas e todos os negócios.
  - SDR, Projetos, Compras e Instalação já nascem criados, cada um com 3 colunas iniciais ("A fazer", "Em andamento", "Concluído") e mais "Perdido/Cancelado". São só um ponto de partida: o José renomeia, cria e apaga do jeito dele.
- **Etapas (colunas):** o admin cria, renomeia, muda a cor, reordena (arrastando ou com setas no celular) e desativa. "Desfazer e fazer de novo":
  - coluna vazia pode ser apagada;
  - coluna com cards só pode ser desativada, depois de mover os cards para outra;
  - coluna desativada pode ser reativada.
- **Enviar para outro funil:** botão na ficha do negócio.
  - Cria um card novo no funil escolhido, na 1ª coluna, com o mesmo cliente, o mesmo responsável (dá para trocar) e um link nos dois sentidos ("veio de…" / "enviado para…").
  - O card original não muda e continua contando nas vendas.
  - **Quem usa (Arquiteto, 14/12):** quem enxerga o card. O vendedor envia só os cards dele e não troca o responsável. Supervisor, gerente e admin podem trocar.
- **Quem vê:** todos os funis aparecem para todos. A regra de hoje continua: o vendedor vê só os cards dele, e gerente e admin veem tudo.
- **Relatórios e Calendário** (escolha do Arquiteto):
  - os Relatórios ganham um filtro de funil, começando em "Vendas", para que valor vendido e conversão não misturem Compras e Instalação;
  - o Calendário mostra o nome do funil junto da atividade;
  - o CSV de negócios ganha a coluna "Funil".
- **Regras do funil:** "dias para parado" passa a ser por funil. "Conta como proposta" continua por etapa.

**Regras que o QA vai cobrar:**
- todo funil ativo tem pelo menos 1 coluna aberta ativa, 1 de ganho/concluído e 1 de perdido/cancelado; o tipo dessas duas não muda;
- não se apaga coluna nem funil com cards, só se desativa;
- o funil "Vendas" não pode ser apagado nem desativado, porque os Relatórios dependem dele;
- o card só anda entre colunas do mesmo funil; para outro funil, só pelo botão;
- o nome da coluna é único dentro do funil, e dá para repetir "Concluído" em funis diferentes;
- vendedor e gerente não alteram funis nem colunas (só admin);
- toda mudança vai para o `audit_log`;
- os números de hoje dos Relatórios (funil Vendas) não mudam depois da migração.

**✅ Aprovado pelo José em 14/12/2026.** O Backend começa a 08a em paralelo, numa pasta separada (worktree), sem rodar testes no banco enquanto o QA retesta a 07d.

**Entregas:**
- **08a (Backend):** migration 019, só no dev.
  - Tabela `crm.pipelines`, `pipeline_id` nas etapas e nos negócios, ligação de origem entre cards, migração do funil atual para "Vendas" e criação dos outros 4.
  - Funções de editar funis e etapas e de "enviar para outro funil", com RLS e audit.
  - Ajuste dos Relatórios, do Calendário e do CSV para o filtro de funil.
- **08b (Frontend):** nome "Funil", seletor de funil no kanban, tela de funis e colunas em Configurações, botão "Enviar para outro funil", filtro nos Relatórios. Em 360 px e no computador.
- **Andamento (14/12):**
  - **08a:** commits b8840bd a 15f7c88 na worktree `Lion-CRM-08a`.
    - Migration 019 aplicada no dev; com o filtro em Vendas, os números dos relatórios não mudaram.
    - npm test 398/398, test:db 262/262, test:remote 50/50, audit 0 (B4).
    - e2e completo: 2 falhas esperadas (o Calendário traz o nome do funil; o CSV de negócios ganhou a coluna "Funil"). Os testes foram ajustados e passaram (25/25 e 7/7), e o resto também. ✅ **08a pronta: 75cff40** (rebase em 6d01b64). e2e 333 passam, 0 falham, 2 todo antigos. npm audit 0 (o esbuild só de desenvolvimento ficou em 0.27.2). Dev limpo (sobras [E2E] arquivadas). Colunas: 9 → 25 por empresa (Vendas 9 + 4 funis × 4).
  - **08b:** delegada ao Frontend em 14/12, na worktree `Lion-CRM-08b`, a partir da 15f7c88. Inclui B1 a B3 e o aviso do efeito 1. O e2e só roda depois que o Backend liberar o banco.
    - **Telas prontas (até e564839):** npm test 403/403, lint e build ok. Faltam o e2e (`fase08b-funis` e o completo) e as imagens.
    - **12h07:** banco de dev liberado para o Frontend; o Backend não roda mais baterias até novo aviso.
    - Limite do banco: "propostas pendentes" aceita no máximo 20 colunas, somando todos os funis.
    - ✅ **08b pronta: 4a2e0ad** (sobre a 75cff40). npm test 403/403 (conferido pelo Arquiteto), lint e build ok. e2e completo: 341 testes, 339 passam, 0 falham, 2 todo. fase08b-funis 6/6. Dev limpo. Imagens em `/var/lib/openbot/OpenBot/Shared/lion-08b-capturas\`. Para depois: as suítes antigas deixam 2 clientes [E2E] por rodada (a limpeza deve arquivá-los).
- **08c (QA):** delegada em 14/12 às ~15h, na worktree `Lion-CRM-08b` (4a2e0ad).
  - ✅ **QA APROVOU (bae2f8c)**, relatório `docs/relatorios/FASE-08.md`: 0 crítico, 0 alto, 1 médio, 6 baixos, sem falha de segurança. npm test 403/403, lint/build ok, audit 0, remote 50/50, e2e 339/341 (0 falhas). B1 a B3 da 07d corrigidos.
  - M1 (médio, corrigir antes de publicar): "Enviar para outro funil" repetido (rede caiu ou 2 chamadas) cria card duplicado.
- **08c.1 (correções, antes do merge):**
  - **Backend** (delegada em 14/12, worktree `Lion-CRM-08a`, branch `feat/fase-08c1-correcoes` a partir da bae2f8c, **migration 020** só no dev): M1 no banco (travar o card e recusar se já houver card não arquivado no destino), B1 (travar o funil), B2 (travar a coluna ao mover), B5 (cortar espaços no gatilho da coluna). Os `todo` do QA viram testes normais; os de disputa passam 5 vezes seguidas.
    - ✅ **Backend pronto: 6e3df86** (migration `20261214230000_crm_funis_qa_fixes.sql` só no dev). Índice único garante um só card ativo por funil de destino; reenvio recusado com hint `already_sent`. npm test 405/405, lint e build ok, test:remote 50/50 (agora lê em páginas, o dev passou de 1000 cards), fase08c-qa 21/21 (0 todo), fase08b-funis 6/6. O e2e completo foi parado em ~1/3 pelo modo rápido: 1 falha no calendário 360 px com toque, que não se repetiu isolada (8/8). Fica para a bateria noturna. Dev limpo e liberado.
    - Efeito novo: desarquivar card antigo com outro ativo no destino é recusado (mensagem genérica; a tela trata na parte do Frontend).
    - Para depois (visto no código): desarquivar card cuja coluna foi desativada o deixa nessa coluna.
  - **Frontend** (delegada em 14/12, worktree `Lion-CRM-08b`, branch `feat/fase-08c1-front` a partir da 6e3df86; o banco de dev é do Frontend): M1 na tela (reler os links depois de erro de rede, mostrar a frase do banco), frase clara ao desarquivar recusado, B3 (coluna só com card arquivado: explicar e oferecer só "desativar"), B4 (limite de 20 sem contar funis desativados, ou dizer onde estão), B6 (indicar rolagem no seletor em 360 px). Testes focados: fase08c-tela, fase08c-qa, fase08b-funis.
    - ✅ **Frontend pronto: d9a2490** (sobre a 6e3df86). npm test 406/406, lint e build ok, fase08c-tela 8/8 (sem todo). Os testes do M1 (agora 2 casos) e do B4 (aviso com a lista) mudaram junto com o fluxo. A frase de desarquivar só aparece quando existir um botão de desarquivar card, que a tela ainda não tem. As imagens de 360 px foram revisadas pelo Arquiteto (seletor com seta e degradê; "Conferir e enviar" depois de cair a rede). Dev liberado.
    - ✅ **Conferência rápida do QA: APROVOU** (d9a2490). M1 e B1 a B6 resolvidos, sem falha de segurança, lint ok, npm test 406/406, fase08c-qa 21/21, fase08c-tela 8/8. Notas para a bateria completa: a busca de card arquivado lê no máximo 1000 linhas (baixo); reenviar quando a cópia no destino está concluída exige arquivá-la antes (decisão de produto); a frase de desarquivar só tem teste de unidade.
  - ✅ **Merge na `main` (704624f), enviado ao GitHub e publicado no site de teste** em 14/12. Conferido: 406/406, lint e build ok; páginas 200, `.htaccess` 403, os 5 JS iguais ao build, sem referência à produção. A conferência completa vem na próxima bateria (com o tropeço do calendário 360 px com toque).
- **Depois:** as outras seções de Configurações (Minha conta, Regras do funil, Origens de lead, atalho de Membros) como 08d/08e. Os cadastros que a Proposta usa (empresa, kits, tarifas, textos) entram no começo da Fase 09.
- **Custo:** nenhum serviço novo. Leva mais tempo que o previsto para a Fase 08, e as Propostas ficam um pouco mais para frente.

### Logo oficial da Lion (pedido do José, 14/12/2026)

- O símbolo provisório deu lugar à logo oficial da Lion Engenharia (arquivos do José em `/var/lib/openbot/OpenBot/Shared/lion-logo/`). Ela aparece na barra lateral, no menu do celular, no login, nas telas de senha e no favicon. As cores não mudaram.
- Frontend: `7a0ae0d`. QA: conferência rápida APROVADA, sem falha de segurança. Na `main` (7a0ae0d), enviada ao GitHub e publicada no site de teste em 14/12. Conferido: páginas 200, `.htaccess` 403, favicon 200, JS igual ao build, sem referência à produção.
- Pendências:
  - ✅ achado baixo do QA (logo encostava em "Gestão comercial" no login em telas baixas): Frontend 41005cb, QA aprovou, merge f57cc5a na `main`, GitHub e site de teste em 14/12;
  - sourcemaps: o build gera `.map` (`sourcemap: true`); a publicação de teste já os apaga, mas é preciso rever antes da produção.
- Regra do Arquiteto: merge e publicação só na worktree `/var/lib/openbot/Projetos/Lion-CRM-arquiteto`, nunca na pasta principal, que é de quem está trabalhando.

### Funil amplo (pedido do José, 14/12/2026)

- **Pedido:** botão que mostra em qual funil (fluxo) a pessoa está e deixa trocar; o bloco "Oportunidades em andamento" fica oculto, com um botão para abrir; o menu do usuário vai para o canto inferior esquerdo, junto do "Recolher"; o kanban fica maior e à vista.
- **Como fica (escolhas do Arquiteto):**
  - uma barra única no topo com "Funil: X ▾", "Nova oportunidade" e "Resumo"; o resumo começa fechado e a escolha fica salva no navegador;
  - quando um indicador está em foco, aparece um selo na barra;
  - o quadro ocupa o resto da tela, com rolagem dentro das colunas;
  - o menu do usuário fica no rodapé da barra lateral (só o avatar quando recolhida) e no rodapé do menu do celular;
  - os avisos importantes continuam visíveis.
- **Entrega:** Frontend em `feat/funil-amplo`, a partir da `2c957dd`. Depois, conferência rápida do QA e site de teste. Vem antes da 08.1b, que vai mexer no mesmo kanban.
- **Ajuste do José (14/12):** seleção do funil, botões, busca, abas e Filtros sobem para o cabeçalho, junto com "Funil" e "Lion Engenharia". O quadro passa a começar em 117 px no 1366×657 (antes 404), 76 no 1920×1080 e 169 no celular de 360.
- ✅ **QA APROVOU em 14/12** (sem falha de segurança). e2e 79/81: as 2 falhas são da 08.1b. Merge na `main` 5da0217, enviado ao GitHub e **publicado no site de teste em 14/12** (conferido: páginas 200, `.htaccess` 403, JS igual ao build, 0 referência à produção).
  - Achado baixo, para a 08.1b: para admin e gerente, "Funis e colunas" e "Regras do funil" só aparecem com o Resumo aberto. Precisam de um acesso visível com o Resumo fechado.

### Fase 08.1: card único em vários funis (pedido do José, 14/12/2026)

**Pedido:** "fazer o card ser ligado a todos os funis; saber em qual funil e qual etapa está (se vendi, dispara para financeiro, instalação, compras e projetos, cada um com um fluxo diferente, porém o mesmo card); histórico ligado ao card inicial; observação ligada a todos; ver quem é responsável (dono vendedor, SDR que mandou, técnico, projetista, instalador, pós-venda); acessar a oportunidade de todos; menu de atividades como atividade geral do card, com filtro por tipo (ex.: nota)".

**Decisões do José (14/12/2026):** tudo configurável pelo admin; quem estiver em qualquer papel no card vê o card inteiro (todos os funis, atividades e histórico). Gerente e admin continuam vendo todos.

**Como fica (troca o modelo da 08: sai a cópia do card, entra 1 card com várias passagens):**
- **Passagem (trilha):** o mesmo negócio pode estar em vários funis ao mesmo tempo. Em cada funil ele tem a sua etapa, o seu responsável e as suas datas (entrou, concluiu). No máximo 1 passagem ativa por funil.
- **Sequência entre funis (configurável, Configurações > Funis):** o admin define "quando o card chegar à coluna de concluído/ganho do funil A (ou a uma coluna escolhida), abrir nos funis B, C…", na 1ª coluna de cada um. Ponto de partida, editável: SDR → Vendas; Vendas → Financeiro, Projetos, Compras e Instalação (juntos); Instalação → Pós-venda. Os funis **Financeiro** e **Pós-venda** passam a nascer criados (cada um com as colunas iniciais da 08).
- **Abrir em outro funil (manual):** o botão "Enviar para outro funil" passa a abrir uma passagem no mesmo card, em vez de criar cópia.
- **Papéis (configurável):** o admin cria, renomeia e desativa os papéis. Ponto de partida: Vendedor (dono), SDR, Técnico, Projetista, Instalador, Pós-venda, Financeiro, Compras. Cada card tem 1 pessoa por papel (ou vazio). Cada funil pode ter um "papel do setor" (ex.: Projetos → Projetista): quem está nesse papel é o responsável da passagem; vazio = "sem responsável", e o gerente distribui.
- **Quem vê:** o dono, qualquer pessoa em um papel do card e o responsável de qualquer passagem veem o card inteiro. Gerente e admin veem todos. Quem move o card num funil: o responsável daquela passagem, gerente e admin.
- **Ficha do card:** bloco "Onde está" com cada funil, a etapa atual e o responsável (clicar leva ao card naquele funil); bloco "Responsáveis" com os papéis. A mesma ficha abre a partir de qualquer funil.
- **Atividades = linha do tempo geral do card:** atividades, observações (como tipo "Nota") e mudanças de etapa num lugar só, cada item com funil/setor de origem, autor e data. Filtros por tipo (Nota, Ligação, WhatsApp, Reunião, Visita técnica, Entrega de proposta, Negociação, Retorno, Outro, Movimentação) e por funil.
- **Kanban:** cada funil mostra as passagens dele; o card mostra discretamente em quais outros funis também está.
- **Relatórios:** valor vendido e conversão continuam vindo da passagem no funil Vendas; os números de hoje não mudam.

**Regras que o QA vai cobrar:**
- 1 card = 1 cliente, 1 título, 1 valor, 1 histórico; nada de cópia;
- no máximo 1 passagem ativa por funil; repetir o disparo (rede caiu, 2 cliques) não duplica;
- a sequência não entra em laço (A → B → A) nem abre em funil desativado;
- vendedor sem papel no card continua sem ver o card; quem perde o papel deixa de ver;
- só admin muda sequência, papéis e "papel do setor"; vendedor não troca responsável de outro setor;
- tudo vai para o `audit_log`; Relatórios de Vendas iguais antes e depois.

**Entregas:**
- **08.1a (Backend):** migration 021 só no dev (a 08d passa a usar a 022). Passagens, sequência configurável, papéis, RLS por papel, linha do tempo e conversão das cópias que existem no dev para passagens do card de origem (atividades e observações das cópias vão para o card de origem).
  - **Entregue em 14/12** (branch `feat/fase-08-1-card-unico`, commits 1e375b3 e 04e5ed2, rebaseada sobre a 66e4000). Migration 021 **aplicada só no dev**. Conversão: 58 cópias viraram passagens; 398 atividades e 230 notas preservadas; relatórios de Vendas idênticos antes e depois. npm test 424/424, test:db 283/283, test:remote 53/53. Contrato da API: `docs/modules/SALES-PIPELINE.md` e `/var/lib/openbot/OpenBot/Shared/backend-08-1a-contrato-api.md`.
  - **Regras assumidas pelo Arquiteto (o José pode mudar):** supervisor vê tudo e atribui papéis como gerente e admin; só a gestão atribui papéis do card; card criado direto num funil com papel do setor deixa esse papel com o dono; ver o cliente por participar do card não dá direito de editá-lo nem de criar negócio; enviar para um funil onde o card já está devolve a passagem que existe; a passagem de origem não sai (arquive o card); papel do setor vago deixa a passagem sem responsável; ganhar em Vendas abre sozinho Financeiro, Projetos, Compras e Instalação; o calendário mostra o funil da atividade.
  - Três testes de tela dependem da 08.1b: envio sem resposta, ligações do card e indicador de rolagem do seletor em 360 px.
  - **QA APROVOU em 14/12** (npm test 424/424, test:db 286/286 com 3 sondas de RLS do QA, sem falha de segurança). Merge na `main` (1922689 + sondas ec3401b), enviado ao GitHub e **publicado no site de teste em 14/12** (conferido: páginas 200, `.htaccess` 403, JS igual ao build, 0 referência à produção). Motivo da pressa: a tela antiga já quebrava sobre o banco com a 021.
  - Achados baixos para a 08.1b e a 08d: (1) até a 08.1b, nota ou atividade criada abrindo o card por outro funil é gravada no funil de origem; a 08.1b deve mandar o `pipeline_id` do quadro aberto. (2) `crm.home_pipeline`/`card_is_in` deixam quem tem o UUID de um card saber em que funil ele está (nenhum outro dado); o Backend fecha na 022.
- **08.1b (Frontend):** ficha com "Onde está" e "Responsáveis", linha do tempo com filtros, kanban por passagem, telas de sequência e papéis em Configurações. 360 px e computador.
- **08.1c (QA):** conferência rápida do que mudou; o completo fica para a bateria noturna.
- ✅ **08.1b aprovada pelo QA em 14/12** (5b44f8e), sem falha de segurança.
  - Testes: npm test 432/432; e2e funil, fase08b, fase08c, fase081b e fase06e 31/31; teste do QA `tests/e2e/qa-081b.e2e.ts` 4/4.
  - Os achados baixos 1 e 2 da 08.1a foram resolvidos na tela: a nota sai com o funil certo e o Calendário mostra o funil.
  - Merge na `main` (1e72fac e ae3dfab), GitHub e **site de teste em 14/12**. Conferido: páginas 200, `.htaccess` 403, JS igual ao build, 0 referência à produção.
  - **Médio (decisão do José):** sem a antiga aba Histórico, nenhuma tela mostra quem mudou valor, campos, vendedor, responsável ou papel; isso só fica no `audit_log`. Se o José quiser ver na tela, o Backend inclui esses eventos no `card_timeline`.
  - **Baixo:** o menu do card (e talvez o arrastar) oferece "Mover para" a quem não é responsável da passagem. O banco recusa e a tela explica; o certo é esconder a opção. ✅ Corrigido em fa3b3dc: o QA aprovou, o merge entrou na main 7fb9f32 e foi publicado no site de teste em 14/12.
  - Ficam para a bateria completa: fase06f-qa (modo avião e pendurado), calendario-fase06 inteiro, e o arrastar por quem não é responsável.
- Depois volta a 08d/08e (outras seções de Configurações).
- **Custo:** nenhum serviço novo.

### Excluir membro de vez (pedido do José, 14/12/2026)

- **Pedido:** a aba Membros tinha 87 inativos e nenhum podia ser excluído. Conferido no dev: **os 87 são contas de teste automático** (`[E2E]`, e-mail `example.com`), nenhuma pessoa real.
- **Decisão do José (14/12, muda a regra de 12/12 "excluir = desativar"):** qualquer membro pode ser **excluído de vez**. O que estava com ele passa para outro membro, escolhido na hora. No histórico, o nome dele vira "Membro excluído".
- **Regras:**
  - Só o administrador exclui.
  - Não se exclui a si mesmo nem o último administrador ativo.
  - Antes de excluir, escolher quem recebe (um membro ativo). Passam para essa pessoa:
    - os negócios de que ele é dono;
    - as passagens em que é responsável;
    - os papéis do card;
    - as atividades ainda não concluídas.
  - Histórico já feito (atividades concluídas, notas, movimentos de coluna) continua no card, com autor "Membro excluído". Nenhum registro é apagado.
  - Login: se a conta foi criada pelo CRM (`crm.member_accounts`), apaga o login. Se a pessoa também usa o Lion Systems, **só sai do CRM**, e o login dela continua.
  - Tudo numa transação só; se algo falhar, nada muda.
  - A lista de Membros mostra só ativos por padrão, com "Mostrar inativos".
- **Entregas:**
  - **Backend:** migration 022, só no dev; a 08d passa para a 023. Função de excluir com transferência e testes de RLS e de "último admin". Faxina das contas `[E2E]` no dev, e os testes passam a apagar o que criam.
  - **Frontend:** botão "Excluir" no membro, com confirmação e escolha de quem recebe, e o filtro "Mostrar inativos".
  - **QA:** conferência rápida.
- ✅ **Concluída (15/12/2026):** QA aprovou (451/451, e2e 51/51, sem achado de segurança; baixo: a transferência de dono não grava `audit_log`, fica para a bateria completa). Merge na `main` em 547bc84 (migration 022 já no dev), npm test 452/452, lint e build ok, enviada ao GitHub e **publicada no site de teste** em 15/12 às 02h. Conferido: `/`, `/entrar`, `/redefinir-senha`, `/membros` 200, `/.htaccess` 403, JS igual ao build, 0 referência à produção.

### Menu de Configurações completo (pedido do José, 14/12/2026): APROVADO pelo José em 14/12/2026

**Pedido:** "próximo passo vai ser o menu de configuração: empresa, propostas (em andamento), contratos (em andamento), fluxos do funil, lojas (em andamento). Dê uma geral no site e veja o que mais precisa de configuração, quero o máximo lá."

**Varredura do Arquiteto (14/12):** o que hoje está fixo no código ou espalhado:
- tipos de atividade fixos (Ligação, WhatsApp, Reunião, Visita técnica, Entrega de proposta, Negociação, Retorno, Outro);
- tipo de projeto e motivo de perda em texto livre, o que espalha os Relatórios;
- origens de lead sem tela;
- regras do funil escondidas dentro do Funil;
- fuso fixo em America/Fortaleza;
- tamanho mínimo da senha fixo em 8;
- nenhuma tela para os dados da empresa;
- nenhuma tela para o `audit_log`;
- sem metas, sem avisos e sem importação.

**Menu proposto** (`/configuracoes`, no menu lateral; o vendedor só vê "Minha conta"):

| # | Seção | O que tem | Quem mexe | Situação |
|---|---|---|---|---|
| 1 | Minha conta | nome, foto, troca de senha, tema | cada um | novo |
| 2 | Empresa | razão social, CNPJ, endereço, telefone, e-mail, site, redes, logo, fuso horário | admin | novo |
| 3 | Fluxos do funil | funis e colunas; regras (dias "parado", colunas de proposta); sequência entre funis; papéis do card; papel do setor | admin (regras: gerente também) | já existe espalhado; junta aqui |
| 4 | Listas do funil | origens de lead, motivos de perda (lista fixa), tipos de projeto (lista fixa) | gerente e admin | novo |
| 5 | Atividades e calendário | tipos de atividade (criar, renomear, desativar), duração padrão | gerente e admin | novo |
| 6 | Membros e permissões | membros (atalho), o que cada cargo pode fazer (tabela só para ler na 1ª versão) | admin | parte existe |
| 7 | Clientes | campos obrigatórios do cadastro, regra de cliente repetido (telefone, CPF/CNPJ, e-mail) | admin | novo |
| 8 | Metas | meta mensal de vendas por vendedor e da empresa, que aparece nos Relatórios | gerente e admin | novo |
| 9 | Avisos | lembrete de atividade atrasada e de card parado, dentro do CRM (e-mail pelo Resend depois) | admin | novo |
| 10 | Registro de alterações | quem mudou o quê e quando (lê o `audit_log`) | admin | novo |
| 11 | Importar e exportar | importar clientes por planilha; baixar cópia dos dados | admin | novo |
| 12 | Propostas | kits e equipamentos, tarifas da Cosern e premissas, textos fixos, validade, numeração | admin | "em andamento" (Fase 09) |
| 13 | Contratos | modelos, cláusulas, numeração | admin | "em andamento" |
| 14 | Lojas | **filiais da Lion** (José, 14/12): endereço, equipe de cada filial, negócios por filial | admin | "em andamento" |
| 15 | Integrações | WhatsApp, planilhas | admin | "em andamento" |

- Seções "em andamento" aparecem no menu com o selo "Em breve", sem tela ainda.
- **Ordem sugerida das entregas:**
  1. **08d:** casca do menu, Minha conta, Empresa, Fluxos do funil (juntar o que existe) e Listas do funil.
  2. **08e:** Atividades, Clientes, Membros e permissões, Registro de alterações.
  3. **08f:** Metas e Avisos.
  4. **08g:** Importar e exportar.
  Cada uma passa por Backend, Frontend e QA rápido, e depois vai para o site de teste.
- **Custo:** nenhum serviço novo. O e-mail dos avisos usa o Resend que o José já tem, e só depois.
- **Aprovado pelo José em 14/12/2026:** tudo, na ordem 08d → 08g. Isto substitui a tabela de "Restante da Fase 08" abaixo; as regras de segurança de lá continuam valendo.

#### 08d: critérios de pronto

- **Backend** (migration 023, só no dev):
  - dados da empresa (tabela única por empresa: razão social, CNPJ validado, endereço, telefone, e-mail, site, redes, logo no Storage). O fuso horário **só aparece, sem editar** (ver "Analistas" abaixo);
  - logo: bucket público só para a marca; upload só do admin, na pasta `{company_id}/`; sem política de listar; até 1 MB; PNG, JPG ou WebP, sem SVG. Documento sensível vai para outro bucket, privado;
  - listas da empresa com ativar e desativar: origens de lead (já existe `crm.lead_sources`), motivos de perda (com categoria) e tipos de projeto. Desativar, nunca apagar;
  - o negócio passa a guardar o id do motivo e do tipo **ao lado** da coluna de texto, que continua. Os textos antigos viram itens da lista com a mesma limpeza do relatório, sem juntar maiúsculas e sem perder nada. O parâmetro antigo das RPCs continua funcionando. "Outro" aceita texto livre;
  - itens iniciais das listas: as sugestões do Analista de Negócios, que o José ajusta na tela;
  - Relatórios: mesmos números antes e depois;
  - RLS: o vendedor só lê; gerente e admin mexem nas listas; só o admin mexe na Empresa;
  - tudo no `audit_log`;
  - "Minha conta": trocar o próprio nome e a senha.
- **Frontend:**
  - tela `/configuracoes` com o menu das 15 seções, "Em breve" nas 4 pendentes, e o vendedor só vê Minha conta;
  - telas de Minha conta, Empresa e Listas do funil;
  - "Fluxos do funil" junta Funis e colunas, Regras, Sequência, Papéis e Papel do setor. Os endereços antigos redirecionam;
  - o cadastro do negócio passa a usar as listas;
  - 360 px e computador.
- **QA:** conferência rápida.
- **Estado (15/12/2026):** ✅ QA aprovou na conferência rápida (qa-08d 7/7, 483/483). Na `main` (c9ffd33 + teste do QA 07540ed), no GitHub e no site de teste, conferido. Achados baixos do QA para depois: (1) apagar logo não apaga o arquivo (falta SELECT no bucket): Backend prepara a migration 024 com função de apagar só para admin; (2) troca de senha em Minha conta não pede a senha atual, decisão do José; (3) gerente que abre `/configuracoes/fluxos/sequencia` ou `/papeis` pela URL vê área em branco; (4) regex de site aceita aspas (sem risco enquanto não vira link); (5) itens [E2E] desativados acumulam no dev, e o e2e `configuracoes` deixa a Empresa em branco no fim.

#### Analistas e respostas do José (14/12/2026)

**Respostas do José:**
- os itens novos sugeridos pelo Analista de Negócios entram na **Fase 09 (Propostas)**, não nas Configurações agora:
  - campos solares no negócio (consumo, conta, concessionária, ligação, telhado);
  - campos da homologação no funil Projetos (UC, protocolo Cosern, datas);
  - avisos "negócio sem próxima atividade" e "card novo para você em outro funil".
  A ordem 08d → 08g continua igual;
- lead "Desqualificado" **conta como perda**; a fórmula de conversão de 13/12 não muda;
- metas: **R$ vendido e número de vendas por mês** (08f);
- visita técnica: **os dois** (vendedor ou técnico), dependendo do caso. O CRM marca quem fez; o checklist fica para depois da 09.
- **Perguntas ainda abertas:**
  - etapas reais da homologação na Cosern;
  - quantas filiais existem e se cada uma tem equipe;
  - em quantas horas o lead novo deve receber o primeiro contato.

**Analista de Tecnologias** (parecer em `Shared/lion-analise-tecnologia/PARECER-CONFIGURACOES.md`; nenhum custo novo):
- **08d:**
  - regras do logo e das listas, já incluídas nos critérios acima;
  - fuso: risco alto, porque o `-03:00` está fixo em uns 12 arquivos do front e o America/Fortaleza no SQL dos relatórios, e mudar o fuso muda os números do passado. Na 08d o fuso só aparece; a decisão sai junto com Lojas.
- **08f, Avisos:**
  - dentro do CRM, sem agendador: uma função SQL de leitura (atrasadas, cards parados) mostrada num sininho;
  - e-mail depois: Supabase Cron (pg_cron + pg_net) → Edge Function → Resend, com resumo diário às 07h de Fortaleza, tabela contra envio duplicado e chave própria no Vault.
- **08g, Importar:**
  - CSV com o leitor do DeskcommCRM; XLSX com `fflate` (já aprovada), carregada só na tela de importação. Nada de SheetJS (CVE-2023-30533) nem exceljs;
  - limite de 5 MB e 5.000 linhas, com trava contra zip bomb (~50 MB descompactado);
  - prévia antes de gravar; gravação em lotes por RPC.
- **08g, Exportar:**
  - ZIP de CSVs gerado no navegador com o `csv.ts` que já barra fórmula;
  - isso não é backup que restaura. O backup real (Supabase Pro ou `supabase db dump` agendado) é decisão do José, antes da produção.

### Restante da Fase 08

**Objetivo:** um lugar só, "Configurações", no menu lateral, para ajustar o CRM sem programador. Hoje os ajustes estão espalhados (Regras do funil dentro do Funil, Membros no menu) ou nem existem na tela (etapas e origens só mudam pelo banco).

**Com o que já temos (proposta do Arquiteto):**

| Seção | Quem vê | O que faz | Hoje |
|---|---|---|---|
| Minha conta | todos | ver nome, e-mail e cargo; trocar a própria senha | só existe a troca obrigatória do 1º acesso (05.1) |
| Regras do funil | gerente e admin | dias para "parado" e etapas que contam como proposta | já existe em `/funil/configuracoes`; muda para cá e o endereço antigo redireciona |
| Funis e etapas | admin | ver "Vários funis com colunas próprias" acima | entra na 08a/08b |
| Origens de lead | gerente e admin | criar, renomear, ativar e desativar (Indicação, Instagram, Site…) | tabela `crm.lead_sources` (com `is_active`) já existe; hoje sem tela |
| Membros | admin | atalho para `/membros` | já existe; não duplicar |

**Regras de segurança que o QA vai cobrar:**
- etapa com negócio não pode ser apagada, só desativada;
- as etapas de "ganho" e "perdido" não mudam de tipo;
- sempre sobra pelo menos 1 etapa aberta ativa;
- origem desativada some do cadastro novo, mas continua nos negócios antigos e nos Relatórios;
- toda mudança vai para o `audit_log`;
- o vendedor não altera nada da empresa.

**Entregas, depois da aprovação:**
- **08d (Backend):** funções e RLS para editar origens e as regras restantes, migration 023 só no dev (a 022 ficou com "Excluir membro de vez") (a 018 ficou com a 07d, a 019 com os funis, a 020 com as correções da 08c.1 e a 021 com a 08.1).
- **08e (Frontend):** tela `/configuracoes` com as seções, layout de 360 px e computador.
- **08f (QA).**
- **Custo:** nenhum serviço novo.

**Para o José decidir amanhã:**
1. O que mais entra na lista. Ideias, sem compromisso:
   - lista fixa de motivos de perda (hoje é texto livre, o que espalha os Relatórios);
   - dados da empresa no rodapé e nos relatórios;
   - tipos de atividade do Calendário;
   - avisos e lembretes.
2. ~~Quem pode mexer em Etapas~~: só admin (José, 14/12/2026).

## 7. Decisões pendentes do José

1. ~~Aprovar este plano e a Fase 05 como próxima~~ aprovado em 11/12/2026.
2. ~~Aprovar a Fase 05.1 (seção 6) antes do Calendário~~ aprovado em 12/12/2026.
3. Revisar as Fases 03 a 05 no ambiente de teste (ou liberar o time para seguir sem essa revisão).
4. Quando quiser ir para produção: acesso de leitura ao Supabase de produção para comparar com o `init.sql`.
5. ~~Confirmar a D33 da Fase 05.1~~ confirmada pelo José em 12/12/2026: "Gerar nova senha provisória" só para quem foi criado pelo CRM; quem também usa o Lion Systems troca a senha por lá.
6. Lion Systems, antes de o CRM ir para produção: conferir e corrigir na produção a leitura aberta de `profiles` e a autoalteração de `is_super_admin` e `is_blocked` (achado do QA na Fase 05.1, pelo `init.sql`). Recomendação do Arquiteto: tratar como bloqueio da Fase 08.
7. ~~Aprovar a Fase 06 (seção 6b)~~ aprovada em 13/12/2026; no celular abre a Agenda.
8. ~~Aprovar a Fase 07 Relatórios (seção 6c) e as fórmulas~~ aprovada em 13/12/2026; conversão = ganhos ÷ (ganhos + perdidos) no período.
9. Fase 08 Configurações (seção 6d): o José completa a lista em 14/12/2026 e aprova antes de qualquer código.

## Histórico

| Data | Alteração |
|---|---|
| 2026-12-11 | Rascunho criado pelo Arquiteto após estudar o projeto. |
| 2026-12-11 | Plano e Fase 05 aprovados pelo José; Fase 05 delegada ao Backend. |
| 2026-12-11 | Fase 05: QA reprovou (1 alto, 1 médio, 2 baixos), correções do Backend (migration 010) e do Frontend, QA aprovou no reteste. |
| 2026-12-11 | Merge da Fase 05 na `main` (956ba94), com aval do José. |
| 2026-12-12 | Fase 05 publicada no site de teste pelo José. O José pediu Membros independentes do Lion Systems: mesmo banco, logins criados pelo CRM, senha provisória e 4 cargos. Plano da Fase 05.1 escrito (seção 6) e aprovado pelo José no mesmo dia. Branch `feat/fase-05-1-membros-independentes`; Backend primeiro. |
| 2026-12-12 | Fase 05.1: Backend entregou (2310280, d5516d2, a9aef2f; migrations e função só no dev). Arquiteto conferiu: test:db 188/188, npm test 236 sem falha, test:remote 44/44, build ok, nenhuma chave no `src`. Frontend delegado. D33 confirmada pelo José. |
| 2026-12-12 | Fase 05.1: Frontend entregou (a267a27, 91b78f1). Arquiteto conferiu: npm test 238/238, build ok, senha provisória sem storage nem log no código, capturas revisadas. QA delegado. |
| 2026-12-12 | Fase 05.1: QA reprovou (f7fb89d, faa00dc): 0 crítico, 0 alto; M1, B1, B3 e B4 obrigatórios, B2 e B5–B7 recomendados. Alerta sobre o Lion Systems na produção (decisão 6). Correções delegadas ao Backend. |
| 2026-12-12 | Fase 05.1: Backend corrigiu M1 e B3–B6 (migration 013, c29ffa4, 0078e51). O Arquiteto achou o `test:remote` não repetível (sobra de tarefa de teste no dev); Backend limpou só os dados da rodada e corrigiu (9c87fd8). Conferido: test:remote 45/45 em duas rodadas seguidas. Correções do Frontend delegadas. |
| 2026-12-12 | Fase 05.1: Frontend corrigiu B1, B2 e B7, a mensagem de `email_not_confirmed`, o `test:e2e` e o `react-router-dom` 7.18.7 (558caf8, daba06b). Conferido: npm test 250/250, build ok, audit sem alto, captura de 360 px revisada. Aceito: tarefa criada por supervisor num negócio sem responsável fica com ele até o negócio ganhar responsável. Reteste do QA delegado. |
| 2026-12-12 | Fase 05.1: **QA APROVOU no reteste** (0b9f588, d1df34b). Sem crítico, alto ou médio. Ficam para depois (baixos): N1, o antigo responsável consegue reabrir pela API a própria tarefa concluída depois da passagem (já existia), e N2, `update_member` e `set_member_active` sem `FOR UPDATE`. O B6 foi provado só em banco local. Restam no dev 63 registros antigos de auditoria com a marca de senha (só a marca, nunca a senha). Arquiteto conferiu: npm test 250/250, build ok. Aguarda o José para o merge. |
| 2026-12-13 | Fase 05.1: merge na `main` aprovado pelo José ("Pode juntar e enviar") e feito (c1ff30e), enviado ao GitHub. Conferido na `main`: npm test 250/250, build ok. N1 e N2 registrados no FUTURE. O dev já tem as migrations 011–013 e a função `crm-members`; o José publica o site de teste. Produção segue bloqueada (decisão 6). |
| 2026-12-13 | Fase 05.1 **no site de teste** (crm-teste.lionengenharia.com.br). O José pediu a publicação ao Arquiteto, que gerou o `build:teste` da `main` (1903ed4): aponta só para o dev, sem o banco de produção. O `public_html` da Hostinger já tinha arquivos idênticos (mesmo hash), então não houve envio. Conferido: `/`, `/entrar` e `/redefinir-senha` dão 200, `/.htaccess` dá 403, e o pacote tem a função `crm-members`. Próximo: revisão do José. |
| 2026-12-13 | Plano da Fase 06 (Calendário, seção 6b) escrito e **aprovado pelo José** no mesmo dia; no celular abre a Agenda. Calendário feito pelo time, sem biblioteca nova. Branch `feat/fase-06-calendario`; 06a delegada ao Backend. |
| 2026-12-13 | Fase 06a entregue pelo Backend (6dac13a, f91f863, 110cc84), sem migration. Conferido: npm test 275/275, test:remote 46/46, lint e build ok. O commit do PLANO de15f85 ficou na branch e entra com a fase. Pedida a 06a.1: atividade só com cliente, atrasadas antigas para a Agenda e correção do N1. |
| 2026-12-13 | 06a.1 entregue pelo Backend (9dbdb6f, ee55f3c, 50dd061; migration 014 só no dev). N1 fechado, decisão D37: vendedor que concluiu tarefa em negócio de outro não a reabre sozinho. Fica no FUTURE: tarefa reaberta por gestor num negócio que já passou continua com o antigo responsável. Conferido: 287/287, test:db 205/205, remoto 47/47, lint e build ok. 06b delegada ao Frontend. |
| 2026-12-13 | 06b entregue pelo Frontend (0bef968, 782d34c), sem biblioteca nova. Conferido: npm test 300/300, lint e build ok, capturas de 360 px e do computador revisadas. 06c delegada ao QA. |
| 2026-12-13 | 06c: **QA reprovou** (cf0b8a0): A1 alto (data impossível derruba Agenda e Funil) e B1–B3 baixos. Correções 06d delegadas: Backend primeiro (migration 015 de limite de datas, D38), depois Frontend, depois reteste. |
| 2026-12-13 | 06d, Backend ✅: commits 781a8cb, c9dccb2 e 7b6505d. Migrations só no dev: 015 (`20261213150000_crm_date_ranges`, datas de 2000 a 2100 em atividades, negócios, anotações e clientes; 0 registros fora da faixa no dev) e 016 (`20261213150100_crm_done_activity_lock`, D38). Também: erro de rede em português e `hasMore` nas atrasadas. Conferido: npm test 313/313, test:db 211/211, remoto 48/48, lint e build ok. Regra nova: toda coluna de data que a tela mostra nasce com limite de faixa. Parte de tela delegada ao Frontend. |
| 2026-12-13 | 06d, Frontend ✅ (0421dac, 63e337e).<br>• "Data inválida" em vez de quebrar a tela, no Calendário e no Funil.<br>• Tela de erro amigável no roteador.<br>• Campos de data de 2000 a 2100.<br>• B1, B2, B3 e D38 corrigidos na tela.<br>Conferido: npm test 321/321, lint e build ok, capturas revisadas. Reteste do QA delegado. Para depois: erro de rede em inglês no `pipeline-service` do Funil, que já existia antes desta fase. |
| 2026-12-13 | Fase 06: **QA APROVOU no reteste** (d88c2ba).<br>• A1, B1 (Calendário), B2 e B3 fechados.<br>• D37 e D38 ok.<br>• Sem regressão.<br>• As migrations 015 e 016 aplicam sem erro sobre dados fora da faixa (testado em banco local).<br>Achados novos, baixos: R1, erro de rede em inglês também em Clientes e Membros; R2, cosmético no painel do Funil. Aguarda o José para o merge. |
| 2026-12-13 | José aprovou o merge, o envio ao GitHub e a publicação. Merge na `main` (b2a5ea5) enviado ao GitHub; conferido na `main`: npm test 321/321, test:db 211/211, lint e build ok. Publicado no site de teste pelo Arquiteto (só banco dev; páginas 200, `.htaccess` 403). Entrega curta 06e (R1 Backend, depois R2 Frontend, depois QA) delegada ao Backend. |
| 2026-12-13 | José confirmou a ordem do roteiro: Fase 07 = Relatórios; Propostas depois da 08 (hoje a Lion faz proposta em planilha ou Word/PDF). Proposta da Fase 07 escrita (seção 6c), aguarda aprovação. |
| 2026-12-13 | **Fase 07 Relatórios APROVADA pelo José** (seção 6c). Conversão = ganhos ÷ (ganhos + perdidos) no período. 07a (Backend) começa depois que a 06e entrar na `main`. |
| 2026-12-13 | 06e: **QA reprovou** (0e1089c). R2 ok, sem regressão; R1 falha em modo avião. Achado S1 (médio, também na `main`): telas carregando sem fim, gravações sem aviso e repetidas quando a internet volta. R3 delegada ao Frontend (`networkMode: "always"`), depois reteste. |
| 2026-12-13 | 06e: R3 ✅ (ae4d9a6). **QA APROVOU no reteste** (8b832c3; sinal ruim e modo avião ok). Para depois: O1 médio (a atualização automática que falha apaga o formulário aberto no Funil) e O2 baixo ("Salvando..." dura ~15 s), na 06f com o Frontend. Aguardando o José aprovar o merge na `main`. |
| 2026-12-13 | 06e: o José aprovou. **Merge na `main`** (3e27f1c), enviado ao GitHub e **publicado no site de teste**. Conferido: páginas 200, `.htaccess` 403, bundle igual ao build e sem referência à produção. 06f delegada ao Frontend; 07a delegada ao Backend. |
| 2026-12-13 | 06f: **QA APROVOU** (8a88423). O José aprovou. **Merge na `main`** (e90fd6a), enviado ao GitHub e **publicado no site de teste**. Conferido: páginas 200, `.htaccess` 403, os 5 JS iguais ao build, sem referência à produção, faixa "Sem conexão" presente. 06g delegada ao Frontend. |
| 2026-12-14 | 06g: Frontend ✅ (64bacc5), **QA APROVOU** (c86d8df). G3 e G4, baixos, ficam para depois. 07b: Frontend ✅ (3f29a43), conferida (355/355), 07c com o QA. Aguardando o José aprovar o merge da 06g. |
| 2026-12-14 | Fase 07: **QA APROVOU** (2568992). O José aprovou. **Merge da 06g e da Fase 07 na `main`** (c514552), enviado ao GitHub e **publicado no site de teste**. Conferido: 355/355, lint e build ok; páginas 200 (inclusive `/relatorios`), `.htaccess` 403, os 5 JS iguais ao build, sem referência à produção. 07d delegada (R1 Backend; R2, G3 e G4 Frontend). |
| 2026-12-14 | 07d: **QA APROVOU** (739e0df), só achados baixos (B1 a B3 vão para a 08b; B4 para a 08a). O José aprovou. **Merge na `main`** por fast-forward (6d01b64), enviado ao GitHub e **publicado no site de teste**. Conferido: 360/360, lint ok, build ok; páginas 200, `.htaccess` 403, os 5 JS iguais ao build, sem referência à produção. Fase 08 com vários funis aprovada pelo José; 08a com o Backend (migration 019 no dev; o José aceitou que o kanban do site de teste mostre as colunas misturadas até a 08b). |
| 2026-12-14 | 08c: **QA APROVOU** (bae2f8c), com 1 médio (card duplicado ao reenviar para outro funil) e 6 baixos. Correções 08c.1 antes do merge: Backend primeiro (migration 020: M1, B1, B2, B5), depois Frontend (M1 na tela, B3, B4, B6), depois reteste. |
| 2026-12-14 | 08c.1: QA aprovou na conferência rápida. **Merge da Fase 08 na `main` (704624f)**, enviado ao GitHub e **publicado no site de teste** sem pedir antes (regra nova do José). Conferido: 406/406, lint e build ok; páginas 200, `.htaccess` 403, os 5 JS iguais ao build, sem referência à produção. |
| 2026-12-14 | Time novo, a pedido do José: **Analista de Negócios** e **Analista de Tecnologias**, para o projeto inteiro (sem código; entregam ao Arquiteto). Primeiras tarefas: mapa de negócio e sugestões para as 13 perguntas do WhatsApp; inventário técnico e parecer de cópia MIT do DeskcommCRM. |
| 2026-12-15 | Rotina da madrugada: "Excluir membro de vez" (022 + tela) aprovado pelo QA, merge na `main` (547bc84), npm test 452/452, lint e build ok, publicado no site de teste e conferido. 08d: migration 023 aplicada no dev pelo Backend (test:remote 53/53, commit 85da842); tela da 08d com o Frontend, que traz a `main` para a branch antes de entregar. Depois: QA rápido da 08d e bateria completa autorizada pelo José para esta noite. |
| 2026-12-15 | 08d: QA aprovou na conferência rápida (qa-08d 7/7). **Merge na `main` (c9ffd33)** + teste do QA (07540ed), npm test 483/483, lint e build ok, enviado ao GitHub e **publicado no site de teste**. Conferido: páginas 200 (inclusive `/configuracoes`), `.htaccess` 403, os 5 JS iguais ao build, sem referência à produção. Bateria completa pedida ao QA (banco de dev só dele até liberar); Backend prepara a 024 (apagar logo) só local. |
| 2026-12-15 | **Decisão do José: trocar de sistema.** O DeskcommCRM passa a ser a base, com o visual da Lion; o que só o Lion CRM tem vai para ele. Custo só se for grátis (Supabase local em Docker na VPS). Código em `/var/lib/openbot/Projetos/DeskcommCRM`. Falta o Docker (root). Analistas consultados. O Lion CRM continua no site de teste até a troca ser aprovada. |
