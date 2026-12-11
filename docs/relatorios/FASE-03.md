---
tipo: relatorio
projeto: Lion CRM
fase: 03 - Funil de vendas (Kanban)
data: 2026-12-11
status: concluída em desenvolvimento — aguardando revisão do responsável
---

# Fase 03 — Funil de vendas (Kanban)

## Entregue

- Tela `/funil` com as 9 etapas, arrastar e soltar (mouse, toque, teclado) e "Mover para" no menu do card.
- Cards completos, painel de detalhes (resumo, responsável, edição, atividades, observações, histórico), nova oportunidade com detecção de cliente duplicado.
- Pesquisa, foco rápido (paradas, atrasadas, propostas pendentes, perdidas), filtros (responsável, origem, período) e 6 indicadores reais.
- Banco (migration 006): motivo de perda obrigatório, etapa ativa, movimentação com checagem de concorrência, criação atômica, próxima atividade automática, diretório de membros e histórico com nomes das etapas.
- Componentes novos do design system: `Sheet` e `Tabs`.

## Validação

| Verificação | Resultado |
|---|---|
| `npm test` (unitários + banco PGlite) | ver PR (todos passando) |
| Testes novos de banco (`crm-pipeline.test.ts`) | 21/21 |
| Testes de domínio (`sales-pipeline-domain.test.ts`) | 16/16 |
| E2E Playwright com login real no `lion-crm-dev` | 8/8 |
| `npm run build` e `npm run build:teste` | ok |
| Supabase advisors (segurança) no dev | só avisos esperados (funções DEFINER de acesso, já existentes; `company_directory` intencional) e proteção de senha vazada desativada no Auth |
| Revisão independente (agente revisor de código e segurança) | ver PR |

## Ambiente

- Migration 006 aplicada **somente** no `lion-crm-dev` (vddcajnbqomtjsjnibze). Produção intocada.
- Usuário de teste automatizado criado no dev: `crm.e2e.funil@example.com` (vendedor da Empresa Teste A). Senha fora do repositório.
- Registros de teste usam o prefixo `[E2E]`; os das execuções desta fase foram removidos do dev.

## Pendências e decisões do responsável

1. Confirmar "parada" = 7 dias sem mudar de etapa, e "propostas pendentes" = Proposta em elaboração + Proposta enviada (D16).
2. Autorizar (ou não) a aplicação da migration 006 em produção — só depois de aplicar também as 001–005, que ainda não estão lá.
3. Ativar "Leaked password protection" no Auth do dev/produção (recomendação do Supabase).
4. Autorizar a Fase 04 (Clientes).

## Próxima fase

Fase 04 — Clientes: CRUD completo, validação de CPF/CNPJ/CEP, duplicidade, pesquisa, oportunidades e histórico do cliente.
