# Changelog

Todas as alterações notáveis do Lion CRM. Formato [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/), versionamento [SemVer](https://semver.org/lang/pt-BR/).

## [Não lançado]

### Adicionado

- **Fase 08.1b — telas do card único:** o card aparece em cada funil por onde passa, com o selo "Também em …"; a ficha mostra "Onde está", os "Responsáveis" por papel e uma linha do tempo única com filtro por tipo e por funil (no lugar das abas "Observações" e "Histórico"); nota e atividade ficam no funil em que foram registradas; o admin configura a sequência entre funis, os papéis do card e o papel de cada setor. Gerente e administrador abrem "Funis e colunas" e "Regras do funil" pelo botão "Funil: …".
- **Excluir membro de vez (banco e serviços):** o administrador exclui um membro escolhendo quem recebe os negócios, passagens, papéis e tarefas abertas; o histórico fica como "Membro excluído"; o login criado pelo CRM é apagado, o de quem usa o Lion Systems não (migration 022). Na aba Membros, o administrador tem o botão **Excluir** em cada membro, escolhe quem recebe os negócios e confirma sabendo que não dá para desfazer. **Mostrar inativos** começa desligado, e quem foi excluído não aparece mais no filtro Responsável do funil.
- **Logo oficial da Lion Engenharia** no lugar do símbolo provisório: barra lateral, menu do celular, login, telas de senha, favicon e ícone de atalho no celular, com versão clara para fundo escuro.
- **Fase 08.1a — card único em vários funis (banco e serviços):** o mesmo negócio passa a ter uma passagem por funil, com etapa e responsável próprios, no lugar da cópia; sequência entre funis e papéis do card configuráveis; quem tem papel vê o card inteiro; linha do tempo geral; funis Financeiro e Pós-venda; cópias existentes convertidas (migration 021, só no dev). As telas chegam na 08.1b; até lá, "Enviar para outro funil" na tela antiga não mostra o resultado como antes.
- **Fase 08b — telas dos vários funis:** aba "Funil" com seletor de funil, "Enviar para outro funil" com "veio de"/"enviado para", tela "Funis e colunas" (admin; gerente ajusta os dias para parado), nome do funil no Calendário e na ficha do cliente e filtro de funil nos Relatórios. Corrige os achados B1 a B3 do QA da 07d e avisa que atividades em negócios de colegas não entram nos totais filtrados.
- **Fase 08a — vários funis (banco e serviços):** funis SDR, Projetos, Compras e Instalação ao lado de Vendas, com colunas próprias editáveis pelo admin, "Enviar para outro funil" com ligação entre os cards, filtro de funil nos relatórios e nos CSV (coluna "Funil") e nome do funil no Calendário (migration 019, aplicada só no dev).

### Alterado

- **Funil com o quadro maior:** o quadro ocupa a altura da tela e as colunas rolam por dentro. O cabeçalho reúne o título, o botão "Funil: …" (lista os funis, marca o atual e os desativados), "Resumo", "Nova oportunidade", a pesquisa, o foco rápido e "Filtros": duas faixas no computador e uma só em telas a partir de 1800 px. "Oportunidades em andamento", os indicadores e os atalhos de configuração ficam no "Resumo", fechado por padrão e lembrado no navegador.
- **Menu do usuário** saiu do cabeçalho e foi para o rodapé da barra lateral (no celular, para o rodapé do menu).

### Corrigido

- No quadro do funil, "Mover para" e o arraste só aparecem para quem cuida do card naquele funil ou para a gestão (antes o banco recusava depois do clique).
- **Seletor de funil:** a lista de funis não fecha mais sozinha quando os cards terminam de carregar; em “Funis e colunas” no celular, o funil aberto não fica mais debaixo da seta da ponta quando há muitos funis.
- **Funil do card pelo id:** `home_pipeline` e `card_is_in` só respondem para quem enxerga o card (achado do QA da 08.1a, migration 022).
- **Testes E2E:** as contas de teste são excluídas no fim, em vez de só desativadas, e param de se acumular no banco de dev.
- **Login em telas baixas de computador:** a logo diminui conforme a altura e o painel compacta; não encosta mais no selo "Gestão comercial" nem cria rolagem em 1024×600, 1280×650 e 1366×657.
- **Testes E2E antigos (funil, clientes e membros):** passam a arquivar no fim os clientes e cards `[E2E]` que criam, mesmo quando um teste falha; antes sobravam 2 clientes ativos no banco de dev por rodada.
- **Fase 08c.1 — correções do QA dos vários funis (telas):** envio sem resposta confere se o card chegou antes de enviar de novo; coluna ou funil só com card arquivado oferece "Desativar" em vez de "Apagar"; Regras do funil mostra o que está marcado em funis ou colunas desativados; no celular, o seletor de funis avisa que há mais nomes para o lado; desarquivar card repetido tem frase própria.
- **Fase 08c.1 — correções do QA dos vários funis (banco):** o mesmo card não é mais enviado duas vezes ao mesmo funil (só de novo depois de arquivar o que está lá); duas desativações ao mesmo tempo não deixam o funil sem coluna de ganho ou de perdido; card não entra em coluna que está sendo desativada; nome de coluna perde os espaços das pontas também na gravação direta (migration 020, só no dev).
- **Fase 07d — três ajustes de tela (R2, G3, G4):** vendedor desativado sai com "(inativo)" no desempenho por vendedor e no CSV; a ficha do cliente não rola mais para o lado em 320 px; "Voltar ao padrão" com a rede caindo não mostra mais o valor antigo como se valesse.
- **Fase 07d — Relatórios iguais para todos (R1 do QA):** atividade em negócio ou cliente arquivado de um colega deixa de contar também para o responsável por ela, e os filtros de origem e etapa dão o mesmo número ao vendedor e ao supervisor (migration 018, só no dev).
- Fase 07d — Calendário e CSV de atividades mostram o mesmo que o cartão do relatório (atividade de negócio ou cliente arquivado não aparece para ninguém), e o filtro de origem ou etapa não revela o negócio de um colega.
- **Fase 06g — Nova oportunidade no celular (G1):** nome de cliente longo não faz mais o diálogo rolar para o lado nem cortar campos.
- **Fase 06g — Regras do funil sem internet (G2):** o aviso de erro sai na hora e "Salvar regras" e "Voltar ao padrão" liberam junto, em vez de ficar em "Salvando…" por cerca de 16 s.
- **Fase 06f — sinal que cai com a tela aberta (O1 do QA):** se a atualização falha com os dados já na tela (Funil, painel do negócio, Clientes, ficha, Membros, Calendário e Regras do funil), nada some: o que estava sendo digitado continua e aparece a faixa "Sem conexão", também dentro de diálogos e painéis. A tela de erro fica para quando não há dados.
- **Fase 06f — Calendário (O2 do QA):** sem internet, o botão de "Mudar data" e "Editar" libera junto com o aviso, em vez de ficar em "Salvando…" por cerca de 15 s.
- **Fase 06e — modo avião (R3 do QA):** sem internet, as telas mostram o aviso em português em vez de carregar sem fim; o que não foi salvo falha na hora e não é enviado sozinho (nem em dobro) quando a internet volta.
- **Fase 06e — ajuste de tela (R2 do QA):** no painel do Funil, o aviso de data inválida some ao trocar entre "Criar próxima atividade" e "Registrar contato realizado".
- **Fase 06e — R1:** sem internet, Funil, Clientes e Membros mostram "Sem conexão. Confira a internet e tente de novo." em vez do texto técnico em inglês.
- **Fase 06d — correções do QA (telas):**
  - Data impossível mostra "Data inválida" em vez de derrubar o Calendário ou o Funil.
  - Página que falha mostra uma tela em português, com "Recarregar" e "Voltar ao início".
  - Campos de data limitados a 2000–2100, com aviso em português.
  - Erros do Calendário em português; "200+" só quando há mais atrasadas; data absurda na URL volta para hoje.
  - Antigo dono não vê mais "Reabrir", "Editar" nem "Mudar data" na tarefa concluída de negócio que passou (D38).
- **Fase 06d — correções do QA (parte de dados):**
  - Datas impossíveis (infinito, antes de Cristo, ano 20000) não entram mais no banco nem pelo serviço: faixa de 2000 a 2100 (migration 015).
  - Falha de rede no Calendário mostra mensagem em português.
  - A consulta de atrasadas informa se sobrou alguma (`hasMore`).
  - Antigo dono não altera mais tarefa concluída de negócio que passou (migration 016, D38).
  - Migrations aplicadas só no dev. Totais: 313 testes unitários+banco (211 de banco) e 48 remotos.

### Adicionado

- **Fase 07b — Telas dos Relatórios:**
  - `/relatorios` sai do "em breve": períodos prontos (esta semana, este mês, mês passado) ou datas escolhidas, números de agora e do período, motivos de perda e, para supervisor e acima, a tabela por vendedor.
  - Filtros de vendedor (supervisor e acima), origem e etapa. O vendedor vê só os próprios números.
  - Quatro planilhas CSV para o Excel (`;`, UTF-8 com BOM, vírgula decimal): negócios do período, clientes, atividades e desempenho por vendedor. Texto que começaria uma fórmula no Excel sai com apóstrofo na frente.
  - No celular, cartões em 2 colunas e vendedores em lista, sem rolagem lateral; sem internet, os dados da tela ficam com a faixa "Sem conexão".
  - Sem mudança no banco. Totais: 355 testes unitários+banco e 7 de tela da 07b no dev.
- **Fase 07a — dados dos Relatórios (sem tela):**
  - Funções `crm.report_*` (migration 017, aplicada só no dev): resumo de agora e do período, desempenho por vendedor e motivos de perda, numa chamada (`report_overview`).
  - Vendedor só soma o que é dele; regras iguais às do Funil e do Calendário (D42).
  - Serviço `fetchReport` e períodos prontos (`reportPeriod`) para as telas da 07b.
  - Totais: 344 testes unitários+banco e 49 remotos.

- **Fase 06b — Telas do Calendário:**
  - `/calendario` no menu, com Mês, Semana, Dia e Agenda; no celular abre a Agenda, no computador o Mês.
  - Cor e ícone por tipo, atrasadas em vermelho com aviso, concluídas esmaecidas.
  - Concluir e reabrir com um toque, mudar data (botão ou arrastando), editar e criar (oportunidade ou só cliente).
  - Filtro por vendedor para supervisor, gerente e admin.
  - Sem migration, sem mudança nos serviços de dados e sem biblioteca nova.
- **Fase 06a — Dados do Calendário (sem tela):**
  - Consulta de atividades por período (dias de Fortaleza), com nomes de cliente, oportunidade e responsável e filtro por vendedor.
  - Ações concluir, reabrir, mudar data e editar, respeitando o RLS por papel.
  - Sem migration. Tipos de atividade movidos para `core/shared/activities.ts`.
  - Totais: 275 testes unitários+banco (200 de banco) e 46 remotos no dev.
- **Fase 06a.1:**
  - `createCalendarActivity` (oportunidade ou só cliente) e `fetchOverdueActivities` (até 200 atrasadas antigas).
  - N1 corrigido: vendedor que não é mais o dono do negócio não reabre tarefa concluída. Migration 014 (`20261213090000_crm_activity_reopen_guard.sql`), só no dev.
  - Totais: 287 testes unitários+banco (205 de banco) e 47 remotos no dev.

### Corrigido

- **Fase 05.1 — Correções do QA (telas):**
  - Telas de acesso ("Troque sua senha", recuperar senha) sem rolagem horizontal no celular com e-mail longo.
  - Com a senha provisória na tela, Esc e o "X" não fecham a janela: só "Já anotei, fechar".
  - Textos das regras do funil passam a citar gerente e administrador.
  - Mensagem própria para e-mail não confirmado (`email_not_confirmed`).
  - `react-router-dom` 7.15.0 → 7.18.7 (alerta alto do `npm audit`); `test:e2e` inclui as duas suítes da 05.1.
  - Totais: 250 testes unitários+banco.

- **Fase 05.1 — Correções do QA (backend):**
  - Ao passar um negócio, todas as tarefas abertas vão para o novo responsável, também em duas etapas; negócio sem responsável deixa as tarefas sem responsável.
  - Nova senha provisória recusa quem é super admin no Lion Systems.
  - Membro só é incluído pelas funções (sem `INSERT` direto).
  - A marca "precisa trocar a senha" deixou de ser legível pelos colegas (leitura direta e histórico).
  - Conta com e-mail nunca confirmado não é vinculada (`email_not_confirmed`).
  - Migration 013 (`20261212180000_crm_qa_fixes_phase051.sql`) e função `crm-members` republicada, só no dev.

### Adicionado

- **Fase 05.1 — Membros independentes (telas):**
  - `/membros`: "Novo membro" com senha provisória mostrada uma vez, "Gerar nova senha provisória", edição do nome, resumo com os 4 cargos; ações só para o que o cargo permite.
  - Tela "Troque sua senha", que bloqueia o app até a troca.
  - Vendedor sem filtro nem campo de responsável; supervisor para cima ganha "Passar para outro vendedor"; regras do funil para gerente e administrador.
  - CPF/CNPJ de cliente de outro vendedor aparece como erro no próprio campo. Janelas longas rolam dentro da tela no celular.
  - Tarefa criada no negócio passa a ficar com o responsável pelo negócio, não com quem criou.
  - Totais: 238 testes unitários+banco.

- **Fase 05.1 — Membros independentes (backend):**
  - Cargos vendedor, supervisor, gerente e administrador com permissões no RLS; vendedor vê e altera só o próprio.
  - Acesso sem depender de `user_companies`; nome do membro em `crm.members`.
  - Edge Function `crm-members`: cria o login com senha provisória (ou vincula conta existente) e gera nova senha; troca obrigatória no primeiro acesso.
  - Migrations 011 (`20261212120000_crm_independent_members_phase051.sql`) e 012 (`20261212120100_crm_rls_by_role_phase051.sql`), aplicadas só no dev; função publicada só no dev.
  - Totais: 236 testes unitários+banco e 44 remotos.

- **Fase 05 — Membros + Configurações do funil**, integrada ao banco:
  - Tela `/membros`: lista (tabela no computador, cartões no celular) com resumo, incluir membro (entre quem tem vínculo ativo com a empresa), editar cargo comercial e cargo, ativar/desativar com confirmação, selo "Sem vínculo no Lion Systems". Vendedor vê só leitura e sem e-mails.
  - Regra do último administrador: não é possível desativar, rebaixar ou excluir o único admin efetivo (banco e tela).
  - Tela `/funil/configuracoes` (só admin): dias para "parada" (1 a 365, padrão 7) e etapas de "propostas pendentes", salvar e voltar ao padrão. O funil passa a usar as regras da empresa.
- Migration 009 (`20261211230000_crm_members_phase05.sql`): `list_company_members`, `list_addable_users`, `add_member`, `update_member`, `set_member_active`, gatilho do último admin, tabela `crm.company_settings` e `crm.is_active_member` restrita à própria empresa. Aplicada no Supabase de desenvolvimento.
- Migration 010 (`20261212000000_crm_directory_email_admin_only.sql`): `crm.company_directory` devolve e-mail só para admin. Aplicada no Supabase de desenvolvimento.
- Testes: 51 de banco e 15 de domínio de membros; E2E `membros.e2e.ts` (26, se restaura sozinho) e `seguranca-fase05.e2e.ts` (19, por API direta); teste das iniciais do avatar. Totais: 192 unitários+banco, 40 remotos, 65 E2E.

### Corrigido (Fase 05)

- Tela de regras do funil caía ao marcar/desmarcar etapa; dias inválidos agora mostram mensagem; iniciais do avatar ignoram palavras sem letra ou número.

- **Fase 04 — Clientes**, integrada ao banco:
  - Lista com pesquisa (nome, CPF/CNPJ, telefone, e-mail, cidade), filtros de tipo, origem e arquivados, paginação no servidor e contagem de oportunidades; tabela no computador e cartões no celular.
  - Cadastro e edição com todos os campos do cliente, máscaras (CPF/CNPJ, telefone, CEP), UF em lista e validação de dígito verificador, inclusive do CNPJ alfanumérico.
  - Aviso de duplicidade ao digitar (CPF/CNPJ bloqueia; telefone, e-mail e nome avisam; arquivados aparecem para restaurar).
  - Ficha com dados, atalhos de ligar/WhatsApp/e-mail, oportunidades (link abre o painel no funil), observações e histórico completo.
  - Nova oportunidade a partir da ficha, arquivar/restaurar e excluir (só admin, só sem oportunidades).
- Migration 008 (`20261211220000_crm_clients_phase04.sql`): `crm.is_valid_cpf_cnpj()`, gatilho de validação/normalização do cliente, `crm.find_client_duplicates()`, `crm.delete_client()` e índices. Aplicada no Supabase de desenvolvimento.
- `src/lib/brazil.ts` (formatos e validações brasileiros) e API pública do funil (`modules/sales-pipeline/index.ts`).
- Testes: 20 de banco e 6 de domínio para clientes; E2E `tests/e2e/clientes.e2e.ts` (12 cenários, vendedor e admin).
- **Fase 03 — Funil de vendas (Kanban)**, primeira funcionalidade de negócio, integrada ao banco:
  - Kanban com as 9 etapas, arrastar e soltar (mouse, toque com pressão longa e teclado) e "Mover para" no menu do card.
  - Card com cliente, telefone (link para ligar), cidade/UF, tipo de projeto, valor, responsável, origem, data de entrada, última movimentação, próxima atividade e selos de atraso/parada; motivo visível nas vendas perdidas.
  - Painel de detalhes: resumo, troca de responsável, edição, atividades (criar próxima, registrar contato, concluir), observações e histórico completo com autor, data e hora.
  - Nova oportunidade com cliente existente (busca por nome/telefone para evitar duplicidade) ou cadastro rápido.
  - Pesquisa (sem acentos, por nome, telefone, cidade, tipo), foco rápido (paradas, atrasadas, propostas pendentes, perdidas), filtros de responsável, origem e período.
  - Indicadores reais: em aberto (quantidade e valor), ganhas, perdidas, conversão, paradas e atrasadas.
  - Atualização automática a cada 30 s e ao voltar para a aba; movimento otimista com reversão se o banco recusar.
- Migration 006 (`20261211200000_crm_pipeline_phase03.sql`): `stage_key` nas etapas, motivo de perda obrigatório e etapa ativa exigidos no banco, `crm.move_opportunity()` com checagem de concorrência, `crm.create_opportunity()` atômica, `next_activity_at` por gatilho, `crm.company_directory()` e histórico com nome das etapas. Aplicada no Supabase de desenvolvimento.
- Migration 007 (`20261211210000_crm_pipeline_hardening.sql`), após revisão independente: datas de ganho/perda/movimento sempre do sistema, motivo de perda não pode ser apagado por UPDATE direto, oportunidade arquivada não muda de etapa.
- Componentes `Sheet` (painel lateral) e `Tabs` no design system.
- Testes: 23 de banco (regras do funil, concorrência, isolamento), 16 de domínio e 8 cenários E2E com Playwright contra o Supabase de dev (`npm run test:e2e`).
- Visual base "Lion CRM 2026" (referência `lion-crm-visual.zip`): gradiente e textura da marca (`bg-brand`, `bg-grid`), sombra elevada, animação de entrada (`animate-rise`, respeita movimento reduzido), banner da visão geral, grade de cards das próximas entregas, painel do login com destaques do roadmap, sidebar agrupada ("Geral" / "Em breve"), cabeçalho translúcido, estado vazio renovado.
- Componente `SectionHeader` (`layout/section-header.tsx`).
- Regra obrigatória no `CLAUDE.md`: todo desenvolvimento futuro segue o `docs/DESIGN-SYSTEM.md` (decisão D12).
- Ambiente de testes na Hostinger: script `npm run build:teste` (modo `staging`, lê `.env.staging` com o Supabase de desenvolvimento `lion-crm-dev` e chave publishable) que copia `deploy/hostinger/.htaccess` (fallback de rotas da SPA, `noindex`, cache) para `dist/`. Ver `docs/DEPLOY-TESTES.md`.
- Ambiente de testes publicado em https://crm-teste.lionengenharia.com.br (aponta para o Supabase de desenvolvimento).
- Repositório privado no GitHub (`jssseg2-sudo/Lion-CRM`) e fluxo de branches e versões em `docs/GIT-FLUXO.md`.
- Fase 02.1 — homologação no Supabase real de desenvolvimento (`lion-crm-dev`, ref `vddcajnbqomtjsjnibze`): base mínima do Lion Systems (`supabase/dev/lion-systems-minimal-baseline.sql`), as 5 migrations aplicadas e catálogo conferido contra o PGlite, schema `crm` exposto, Redirect URLs, 2 empresas e 5 usuários de teste.
- Homologação remota `npm run test:remote` (`supabase/tests/remote/crm-remote.spec.ts`): 31 testes pela API real com login de verdade e chave publishable; recusa rodar fora do projeto de dev. Relatório em `docs/relatorios/FASE-02-1.md`.

### Alterado

- Módulo Clientes passa a "disponível"; o roteador aceita sub-rotas por módulo (`/clientes/:id`).
- Funil: painel da oportunidade ganhou o atalho "Ficha do cliente"; `/funil?oportunidade=<id>` abre o painel direto.
- Testes antigos usavam CPF fictício inválido; passaram a usar documentos válidos.
- Módulo Funil de vendas passa a "disponível" na navegação; páginas podem usar largura total (`wide` no manifesto do módulo).
- Dialog, menu, tabela, campos, badge e menu mobile alinhados ao novo visual (raios, bordas suaves, `shadow-elevated`, foco mais visível).
- Páginas de módulos em preparação usam o ícone do próprio módulo.

### Corrigido

- Revisão da Fase 03: diálogo de movimento fecha em caso de conflito; datas de filtro e de atividades sempre no horário de Fortaleza; link de telefone não duplica o DDI 55 nem abre os detalhes ao pressionar Enter; desfazer movimento otimista afeta só o card recusado; aviso quando o funil atinge o limite de 2000 oportunidades carregadas.
- Selo de fase do item ativo da barra lateral ficava ilegível (seletor `.active` não era aplicado pelo `NavLink`; agora usa `aria-current`).

### Segurança

- Nenhuma alteração no banco de produção (`egwhcudzvuiymgeqxaph`) nem no Lion Systems. Nenhuma `service_role` usada; credenciais de teste só em `.env.test.local`.

## [0.1.0] - 2026-12-11

Fase 02 — Estruturação.

### Adicionado

- Projeto independente em `C:\Projetos\Lion-CRM` com repositório Git próprio.
- Stack igual à do Lion Systems 1.9.0 (React 19.2.6, Vite 7.3.8, React Router 7.15.0, Tailwind 4.3.0, Base UI 1.4.1, TanStack Query 5.100.9, Zustand 5.0.13, supabase-js 2.105.4), versões fixadas.
- Estrutura modular: `src/core`, `src/modules`, `src/components`, registro de módulos com manifesto.
- Design system com a identidade oficial da Lion (azul `#070486`, amarelo `#FFD400`, marfim `#FCF8EC`, Inter Tight + Geist), temas claro/escuro/automático e teste automático de contraste WCAG AA.
- Componentes: botão, campos, select, card, dialog, menu, tabela, badge, avatar, estados de carregamento/vazio/erro, toasts.
- Layout: barra lateral recolhível, menu em gaveta no celular, cabeçalho com título, empresa e menu do usuário.
- Autenticação com Supabase Auth compartilhado: login, logout, recuperação e redefinição de senha, sessão, rotas protegidas, contexto de empresa e tela "sem acesso comercial".
- Tela de boas-vindas sem indicadores fictícios; páginas dos módulos futuros informam a fase de entrega.
- Schema `crm` com 5 migrations: `members`, `pipeline_stages`, `lead_sources`, `clients`, `opportunities`, `activities`, `notes`, `audit_log`, funções de acesso, gatilhos de histórico e RLS por empresa.
- 33 testes de banco (isolamento entre empresas, usuários sem associação/inativos/bloqueados, anon, escrita, histórico, validações e prova de que o Lion Systems não muda) e 21 testes unitários.
- Documentação: README, CLAUDE, ARCHITECTURE, ROADMAP, FUTURE, docs/ e documentos por módulo.
- Integração documental com o Cérebro (`Projetos/Lion CRM.md`, índice e decisões).
- `wrangler.jsonc` para hospedar o SPA na Cloudflare (sem deploy).

### Segurança

- Nenhuma migration executada em produção. Nenhum arquivo do Lion Systems alterado.
- App recusa chave `service_role` nas variáveis do navegador.
