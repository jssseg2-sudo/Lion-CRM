# Integrações

Estado após a Fase 02.1: **apenas Supabase Auth/Postgres**, homologado no projeto de desenvolvimento `lion-crm-dev`. Tudo abaixo do item 2 é contrato previsto, **não implementado**. Nenhuma API foi criada.

## 1. Supabase (ativo)

- Mesmo projeto do Lion Systems. Cliente em `src/core/database/supabase.ts`; dados comerciais por `crmDb()` (schema `crm`).
- Variáveis: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (chave pública). A `service_role` nunca vai para o navegador; o app recusa se for usada.
- Requer, no ambiente: schema `crm` exposto na API e `…/redefinir-senha` nas Redirect URLs do Auth.
- **Desenvolvimento:** projeto `lion-crm-dev` (ref `vddcajnbqomtjsjnibze`). Schema `crm` exposto e Redirect URLs configuradas em 11/12/2026. `.env.local` (local) e `.env.staging` (ambiente de testes) usam a chave **publishable** desse projeto.
- **Produção:** projeto do Lion Systems (`egwhcudzvuiymgeqxaph`). Nada aplicado; exige autorização expressa e a comparação prévia com o `init.sql`.
- Homologação remota: `npm.cmd run test:remote` (ver `docs/DATABASE.md`).

## 2. Cloudflare (preparado, sem deploy)

- `wrangler.jsonc` publica `dist/` como SPA (`not_found_handling: single-page-application`).
- Publicar exige autorização. Comando previsto: `npm.cmd run build` e `npx.cmd wrangler deploy`.
- Domínio a definir (sugestão: subdomínio próprio, separado de `lionsystems.uk`).

## Princípio comum das integrações futuras

Toda integração que usa segredo ou recebe webhook roda em **servidor** (Cloudflare Worker ou Supabase Edge Function), nunca no navegador. O servidor grava no schema `crm` com uma função específica e o histórico em `crm.audit_log` (`actor_id` nulo = sistema, `changes.source` = origem).

## 3. Entrada automática de oportunidades (`lead-intake`)

Contrato previsto da função de banco (a criar):

```
crm.intake_lead(
  p_company_id uuid,
  p_source text,          -- 'manual' | 'whatsapp' | 'form' | 'import' | 'proposal' | 'external'
  p_external_ref text,    -- id da origem, para idempotência
  p_client jsonb,         -- { name, document?, phone?, whatsapp?, email?, city?, state? }
  p_opportunity jsonb     -- { title, project_type?, estimated_value?, owner_id? }
) returns uuid            -- id da oportunidade
```

Regras: deduplicar cliente por CPF/CNPJ e, na falta, por telefone/WhatsApp; criar na etapa "Lead recebido"; idempotente por `(company_id, p_source, p_external_ref)`; executável só por `service_role`.

## 4. WhatsApp

Provedor: WhatsApp Cloud API (oficial) ou provedor compatível (decisão futura). Webhook → Worker valida assinatura → `crm.whatsapp_conversations` / `crm.whatsapp_messages` (a criar) → `intake_lead` para contatos novos. Conversas por vendedor via `owner_id`.

## 5. Propostas

Tabelas previstas `crm.proposals` (cliente, oportunidade, status, valor, validade, data de envio) e `crm.proposal_versions`. Envio de proposta move a oportunidade para "Proposta enviada" e registra no histórico. **Não reaproveitar o `jssolar-propostas`** (empresa diferente).

## 6. Contratos

`crm.contracts` (oportunidade, cliente, status de assinatura, documentos em storage). Assinatura eletrônica a avaliar.

## 7. Lion Systems

Ideia: venda ganha gera uma OS no Lion Systems. O CRM **não grava** em tabelas do Lion Systems; a criação deve ser feita por servidor com regra aprovada pelo responsável, mantendo `crm.opportunities.id` como referência externa.

## 8. Relatórios e exportação CSV

Fase 07. Consultas reais (views/RPCs agregadas no schema `crm`), geração do CSV no cliente com separador `;` e UTF-8 com BOM (compatível com Excel pt-BR). Exportações previstas: clientes, leads, em negociação, propostas enviadas, ganhas, perdidas, por vendedor, histórico de movimentações, atividades realizadas e pendentes.

## 9. Google Calendar

OAuth por usuário em servidor; `crm.activities` ganha `external_provider` e `external_event_id`. Sincronização em um sentido primeiro (CRM → Google).
