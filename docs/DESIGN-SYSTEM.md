# Design system

Identidade oficial da Lion Engenharia (aprovada em 30/11/2026). Visual base "Lion CRM 2026" adotado em 11/12/2026 (decisão D12) a partir da referência enviada pelo José Samuel (`lion-crm-visual.zip`). **Todo desenvolvimento novo segue este documento** (regra obrigatória no `CLAUDE.md`).

Tokens em [`src/styles/tokens.css`](../src/styles/tokens.css), expostos ao Tailwind em `src/index.css`. Nenhuma cor, sombra ou gradiente é escrito direto num componente: se faltar algo, crie o token primeiro.

## Cores da marca

| Token | Valor | Uso |
|---|---|---|
| `--lion-primary` | `#070486` | Azul profundo: ações principais, títulos de destaque |
| `--lion-accent` | `#FFD400` | Amarelo: item ativo, ação de destaque, selos |
| `--lion-background` | `#FCF8EC` | Marfim: fundo do tema claro |
| `--lion-primary-deep` | `#06046e` | Barra lateral |
| `--lion-primary-bright` / `--lion-primary-night` | `#1a17b8` / `#04025a` | Pontas do gradiente da marca |

**Regras**
- Laranja não é usado.
- Amarelo **nunca** como texto sobre marfim ou branco (contraste < 2:1). Amarelo é fundo, com texto azul `#070486` (≈10:1).
- No tema escuro, a ação principal passa a ser amarela com texto azul.
- Todos os pares texto/fundo passam em WCAG AA (4,5:1), verificado por `tests/design-tokens.test.ts`.

## Papéis semânticos

`background`, `foreground`, `surface`, `muted`, `border`, `primary`, `accent`, `highlight`, `success`, `warning`, `danger`, `sidebar*`. Use sempre as classes semânticas (`bg-surface`, `text-muted-foreground`, `bg-primary`…). Cores fixas da marca (`bg-lion-primary`, `bg-lion-accent`) só em áreas de marca (banner, tela de login).

## Superfícies, sombras e efeitos

| Utilitário | Origem | Quando usar |
|---|---|---|
| `shadow-card` | `--shadow-card` | Cards, tabelas, campos em repouso |
| `shadow-elevated` | `--shadow-elevated` | Banner, hover de card clicável, dialog, menu, gaveta mobile |
| `bg-brand` | `--gradient-brand` | Fundo de áreas de marca (banner da visão geral, painel do login). Nunca em conteúdo comum |
| `bg-grid` | `--pattern-grid` | Textura sobre `bg-brand`, sempre com `mask-image` radial |
| `animate-rise` | `@keyframes rise` | Entrada suave de blocos de página (0,45 s). Desligada com `prefers-reduced-motion` |

- Raio base `--radius: 0.875rem`. Cards `rounded-xl`; dialog, estado vazio e banners `rounded-2xl`/`rounded-3xl`; botões e campos `rounded-lg`.
- Bordas suaves: `border-border/70` em cards, tabelas, cabeçalho, dialog e menu.
- Na barra lateral e no banner, divisórias com `border-white/5`; elementos translúcidos com `bg-white/10`.
- Formas decorativas (círculo amarelo, anéis) sempre com `aria-hidden`, atrás do conteúdo (`isolate` + `-z-10`) e reduzidas no celular para nunca ficarem sob texto.

## Logo

- Arte oficial da Lion Engenharia (leão com raio), em `src/assets/brand`, usada só por `components/brand/logo.tsx`. Não redesenhar nem mudar proporções.
- `LionWordmark` (símbolo + "Lion CRM"): barra lateral e menu do celular. Recolhida, fica só o símbolo.
- `LionLogo` (logo completa + "Lion CRM"): login e telas de senha.
- Fundo escuro usa a versão clara (leão creme `#FCF8EC`, raio amarelo). Fundo claro usa a versão azul.
- Ícones em `public/`: `favicon.png` (64 px) e `apple-touch-icon.png` (180 px), símbolo claro sobre azul `#070486`.

## Tipografia

- Títulos: **Inter Tight** (`font-heading`), `letter-spacing: -0.02em`.
- Texto: **Geist** (`font-sans`). Números de ordem e códigos de fase: `font-mono`.
- Rótulos de grupo ("Geral", "Em breve", "Lion CRM" no cabeçalho): 10–11 px, maiúsculas, `tracking-wide`/`tracking-[0.14em]`, `text-muted-foreground` (ou `text-sidebar-muted`).
- Hierarquia: título da página no cabeçalho fixo (h1); seções com `SectionHeader` (h2, `text-xl`); título de card `font-heading font-semibold`.
- Seleção de texto: fundo amarelo, texto azul.
- Fontes empacotadas via `@fontsource-variable` (sem depender do Google Fonts).

## Layout

- **Barra lateral** (`layout/sidebar.tsx`): fundo `--sidebar`, logo no topo com divisória, itens agrupados por status ("Geral" para módulos disponíveis, "Em breve" para planejados), item ativo amarelo com sombra amarela suave, selo da fase em `font-mono` (`F03`). Recolhível (Zustand). O menu mobile (`layout/mobile-nav.tsx`) usa a mesma navegação e o mesmo visual. No rodapé dos dois fica o menu do usuário (`layout/user-menu.tsx`): avatar, nome e cargo (só o avatar com a barra recolhida), abrindo para cima com tema e "Sair".
- **Cabeçalho** (`layout/header.tsx`): translúcido (`bg-background/80 backdrop-blur-md`), rótulo "Lion CRM" acima do título da página, empresa em pílula.
- **Conteúdo**: `max-w-7xl`, blocos espaçados com `gap-8`, cada bloco com `animate-rise` (atraso de 80 ms entre blocos: `[animation-delay:80ms]`).
- **Exceção, Funil** (`/funil`): o cabeçalho recebe o seletor, os botões e os filtros da tela (`layout/header-slot.tsx`, sem o rótulo "Lion CRM"); a tela tem a altura da janela (`h-dvh` no `AppLayout`, menos em telas com até 500 px de altura, variante `flat`), com margens menores; a página não rola, as colunas do quadro rolam por dentro. Se o resumo estiver aberto ou a tela for muito baixa, rola só a área de conteúdo (o quadro mantém no mínimo 18rem).
- **Banner de marca**: `bg-brand` + `bg-grid` mascarado + círculo amarelo; pílulas `bg-white/10`; destaque em pílula amarela com texto azul.
- **Grade de cards clicáveis**: `Link` envolvendo `Card` com `group`; no hover sobe 0,5 (`-translate-y-0.5`), borda `primary/30` e `shadow-elevated`; ícone em quadrado `rounded-xl bg-primary/8`; rodapé com divisória e seta que desliza.

## Componentes (`src/components`)

| Componente | Arquivo | Notas |
|---|---|---|
| Botões (`primary`, `accent`, `secondary`, `ghost`, `danger`, `link`) | `ui/button.tsx` | `accent` no máximo uma vez por tela; leve `active:scale-[0.98]` |
| Cards | `ui/card.tsx` | Borda suave + `shadow-card` |
| Input, Textarea, Select, Label, FormField | `ui/field.tsx` | Select nativo; foco com anel largo e translúcido (`ring-4 ring-ring/15`) |
| Modal | `ui/dialog.tsx` | Base UI Dialog, `rounded-2xl`, `shadow-elevated` |
| Painel lateral | `ui/sheet.tsx` | Base UI Dialog à direita (tela cheia no celular), `rounded-l-2xl`, entra deslizando; detalhes de registro |
| Abas | `ui/tabs.tsx` | Base UI Tabs; lista em pílula `bg-muted`, aba ativa `bg-surface` + `shadow-card` |
| Menu | `ui/menu.tsx` | Base UI Menu, `rounded-xl`, `shadow-elevated` |
| Tabela | `ui/table.tsx` | Rolagem horizontal no celular; cabeçalho em maiúsculas espaçadas |
| Badge, Avatar | `ui/badge.tsx`, `ui/avatar.tsx` | Badge não quebra linha. Avatar: iniciais = 1ª letra/número da primeira e da última palavra; palavras sem letra nem número ("(DEV)" vira DEV, "-" e "&" são ignorados) |
| Carregamento, vazio, erro | `feedback/states.tsx` | Estado vazio com ícone em quadrado amarelo-claro e anel |
| Falha na atualização com dados na tela | `feedback/stale-data.tsx` | `StaleData` envolve a tela e `StaleNotice` mostra a faixa "Sem conexão"; diálogos e painéis já a trazem. A tela de erro é só para quando não há dados |
| Toasts | `feedback/toaster.tsx` | `notify.success/error/info` |
| Sidebar, cabeçalho, menu mobile | `layout/` | |
| Cabeçalho de seção | `layout/section-header.tsx` | Título h2, descrição e selo/ação real à direita |

## Kanban (Fase 03)

- Colunas `bg-muted/50`, `rounded-2xl`, borda suave; ponto de cor pelo tipo da etapa (aberta `primary`, ganha `success`, perdida `danger`); contador em pílula `font-mono`.
- Card = superfície `shadow-card`, hover `shadow-elevated`; borda esquerda `danger` (atividade atrasada) ou `warning` (parada).
- Indicadores em cards compactos com ícone em quadrado tonal (`primary/8`, `success/12`, `warning/12`, `danger/10`); os clicáveis aplicam filtro.
- Foco rápido em grupo de pílulas (mesmo padrão das abas).
- Página larga: módulos com `wide: true` usam até `max-w-[120rem]`.

## Calendário (Fase 06)

Cor por tipo de atividade, em tokens `--activity-*` (classes `text-activity-*` e `border-l-activity-*`). A cor vem sempre com o ícone do tipo; o vermelho (`danger`) fica só para atraso.

| Tipo | Token | Claro | Escuro |
|---|---|---|---|
| Ligação | `activity-call` | `#0369a1` | `#7dd3fc` |
| WhatsApp | `activity-whatsapp` | `#15803d` | `#4ccb7f` |
| Reunião | `activity-meeting` | `#7c3aed` | `#c4b5fd` |
| Visita técnica | `activity-visit` | `#8a5a00` | `#ffcf5c` |
| Entrega de proposta | `activity-proposal` | `#070486` | `#a5b4fc` |
| Negociação | `activity-negotiation` | `#a21caf` | `#f0abfc` |
| Retorno | `activity-follow-up` | `#0f766e` | `#5eead4` |
| Outro | `activity-other` | `#5c5a53` | `#b3b1d6` |

- Atrasada: borda e fundo `danger`, ícone de alerta e a palavra "Atrasada".
- Concluída: esmaecida, título riscado e "Concluída" ou botão "Reabrir".

## Temas

Claro (padrão), escuro e automático, escolhidos no menu do usuário e salvos no navegador (`lion-crm-theme`). Todo token novo precisa de valor nos dois temas.

## Checklist para telas novas

1. Usar só componentes de `src/components` e classes semânticas; criar token antes de qualquer cor nova.
2. Seções com `SectionHeader`; blocos com `animate-rise`.
3. Lista de itens navegáveis em grade de cards clicáveis; dados tabulares com `Table`.
4. Estados de carregamento, vazio e erro com `feedback/states.tsx` (o vazio explica o próximo passo).
5. Conferir claro, escuro e celular (390 px) antes do PR.
6. Nada de números, cards ou botões fictícios.

## Princípios visuais

Moderno e limpo, com a marca forte só nas áreas de marca (barra lateral, banner, login) e conteúdo calmo em superfícies claras. Movimento discreto e funcional. Telas vazias explicam o próximo passo; nunca exibir números ou cards fictícios.
