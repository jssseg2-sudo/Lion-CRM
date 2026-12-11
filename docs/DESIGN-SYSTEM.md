# Design system

Identidade oficial da Lion Engenharia (aprovada em 30/11/2026). Tokens em [`src/styles/tokens.css`](../src/styles/tokens.css), expostos ao Tailwind em `src/index.css`.

## Cores da marca

| Token | Valor | Uso |
|---|---|---|
| `--lion-primary` | `#070486` | Azul profundo: ações principais, barra lateral, títulos de destaque |
| `--lion-accent` | `#FFD400` | Amarelo: item ativo, ação de destaque, selos |
| `--lion-background` | `#FCF8EC` | Marfim: fundo do tema claro |

**Regras**
- Laranja não é usado.
- Amarelo **nunca** como texto sobre marfim ou branco (contraste < 2:1). Amarelo é fundo, com texto azul `#070486` (≈10:1).
- No tema escuro, a ação principal passa a ser amarela com texto azul.
- Todos os pares texto/fundo passam em WCAG AA (4,5:1) — verificado por `tests/design-tokens.test.ts`.

## Papéis semânticos

`background`, `foreground`, `surface`, `muted`, `border`, `primary`, `accent`, `highlight`, `success`, `warning`, `danger`, `sidebar*`. Use sempre as classes semânticas (`bg-surface`, `text-muted-foreground`, `bg-primary`…). Cores fixas da marca (`bg-lion-primary`) só em áreas de marca (banner, tela de login).

## Tipografia

- Títulos: **Inter Tight** (`font-heading`).
- Texto: **Geist** (`font-sans`).
- Fontes empacotadas via `@fontsource-variable` (sem depender do Google Fonts).

## Componentes (`src/components`)

| Componente | Arquivo | Notas |
|---|---|---|
| Botões (`primary`, `accent`, `secondary`, `ghost`, `danger`, `link`) | `ui/button.tsx` | `accent` no máximo uma vez por tela |
| Cards | `ui/card.tsx` | |
| Input, Textarea, Select, Label, FormField | `ui/field.tsx` | Select nativo (acessível e bom no celular) |
| Modal | `ui/dialog.tsx` | Base UI Dialog, fecha com Esc e botão |
| Menu | `ui/menu.tsx` | Base UI Menu |
| Tabela | `ui/table.tsx` | Rolagem horizontal no celular |
| Badge, Avatar | `ui/badge.tsx`, `ui/avatar.tsx` | |
| Carregamento, vazio, erro | `feedback/states.tsx` | `Spinner`, `FullPageLoader`, `Skeleton`, `EmptyState`, `ErrorState` |
| Toasts | `feedback/toaster.tsx` | `notify.success/error/info` |
| Sidebar, cabeçalho, menu mobile | `layout/` | Sidebar recolhível (estado em Zustand) |

## Temas

Claro (padrão), escuro e automático, escolhidos no menu do usuário e salvos no navegador (`lion-crm-theme`).

## Princípios visuais

Minimalista, sem excesso de sombras, bordas ou cores. Telas vazias explicam o próximo passo; nunca exibir números ou cards fictícios.
