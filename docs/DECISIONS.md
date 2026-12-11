# Registro de decisões arquiteturais

| # | Data | Decisão | Motivo | Aprovação |
|---|---|---|---|---|
| D01 | 2026-12-11 | Projeto independente em `C:\Projetos\Lion-CRM`, mesma stack do Lion Systems | Reaproveitar conhecimento e padrões sem acoplar vendas ao app de campo | José Samuel (autorização da Fase 02) |
| D02 | 2026-12-11 | Mesmo projeto Supabase, schema exclusivo `crm` | Identidade única (login compartilhado) com dados comerciais isolados | José Samuel |
| D03 | 2026-12-11 | Identidade visual oficial: azul `#070486`, amarelo `#FFD400`, marfim `#FCF8EC`, Inter Tight + Geist | Marca aprovada em 30/11/2026; laranja descartado | José Samuel |
| D04 | 2026-12-11 | Sem FKs/gatilhos do CRM em tabelas `public`/`auth`; validação por gatilho no próprio `crm` | FKs criariam gatilhos internos nas tabelas do Lion Systems e poderiam bloquear exclusões lá | Técnica (Fase 02) |
| D05 | 2026-12-11 | Acesso comercial exige `crm.members` ativo + `user_companies` ativo + perfil liberado; sem herança de cargos do Lion Systems | Requisito de não assumir equivalência de cargos; privilégio mínimo | Técnica, conforme instrução |
| D06 | 2026-12-11 | FKs compostas `(company_id, id)` entre tabelas do CRM | Impede referências entre empresas mesmo com bug no frontend | Técnica |
| D07 | 2026-12-11 | `audit_log` único, append-only, alimentado por gatilhos | Histórico reutilizável por todos os módulos e impossível de perder silenciosamente | Técnica |
| D08 | 2026-12-11 | Testes de banco com PGlite + SQL real do Lion Systems | Não há Docker no PC e o conector Supabase não acessa o projeto; permite testar sem tocar em banco real | Técnica |
| D09 | 2026-12-11 | Sem backend próprio na Fase 02; SPA estático na Cloudflare | Nada nesta fase exige segredo no servidor | Técnica |
| D10 | 2026-12-11 | Auth com fluxo PKCE e chave de sessão própria (`lion-crm-auth`) | Mais seguro que o fluxo implícito; não interfere na sessão do Lion Systems | Técnica |
| D11 | 2026-12-11 | Módulos futuros sem pasta em `src/` (só docs) | Regra de não criar arquivos vazios | Técnica, conforme instrução |
| D12 | 2026-12-11 | Visual base "Lion CRM 2026" (gradiente da marca, sombras em dois níveis, sidebar agrupada, cards clicáveis, animação de entrada) como padrão obrigatório de todas as telas | Referência visual enviada pelo responsável; mesma marca, mais acabamento; consistência entre módulos futuros | José Samuel |
| D13 | 2026-12-11 | Arrastar e soltar com `@dnd-kit/core` 6.3.1 (só o núcleo) | Acessível (teclado e leitor de tela), suporta toque, sem dependências extras; ordenação dentro da coluna não é necessária | Técnica |
| D14 | 2026-12-11 | Movimentação por `crm.move_opportunity()` com etapa esperada (erro `PT409` se outra pessoa moveu antes) | Evita sobrescrever em silêncio uma movimentação feita por outro vendedor | Técnica |
| D15 | 2026-12-11 | Funções novas do funil são `SECURITY INVOKER` (RLS continua valendo); só `company_directory` é `SECURITY DEFINER`, devolvendo membros da empresa do próprio chamador | Privilégio mínimo; nomes de colegas sem abrir `public.profiles` | Técnica |
| D16 | 2026-12-11 | "Parada" = 7 dias sem mudar de etapa; "Propostas pendentes" = etapas `proposal_drafting` e `proposal_sent` | Confirmado como padrão em 11/12/2026; deve ficar **ajustável por empresa** (admin edita), ver FUTURE | José Samuel (11/12/2026) |
| D17 | 2026-12-11 | Cadastro rápido de cliente dentro de "Nova oportunidade"; CRUD completo fica na Fase 04 | O funil precisa de cliente obrigatório; evita bloquear a Fase 03 | Técnica |
| D18 | 2026-12-11 | CPF/CNPJ validado com dígito verificador no app e por gatilho no banco (`crm.tg_validate_client`), só quando o documento ou o tipo mudam | Garantia no banco sem travar a edição de registros antigos | Técnica |
| D19 | 2026-12-11 | Excluir cliente só por admin e só sem oportunidades (`crm.delete_client`, erro `PT409`); nos demais casos, arquivar | Requisito de não perder informação; o histórico guarda a exclusão | Técnica, conforme docs/modules/CLIENTS.md |
| D20 | 2026-12-11 | Duplicidade: CPF/CNPJ igual a cliente ativo bloqueia; telefone/WhatsApp, e-mail e nome só avisam; arquivados aparecem para restaurar | Evita duplicar sem impedir casos legítimos (mesmo telefone de família, homônimos) | Técnica |
| D21 | 2026-12-11 | Integração entre módulos por API pública `src/modules/<id>/index.ts` (Clientes usa `NewOpportunityLauncher` e `opportunityHref` do funil); utilitários brasileiros em `src/lib/brazil.ts` | Regra 7: um módulo não importa arquivos internos de outro | Técnica |
| D22 | 2026-12-11 | Aceitar o CNPJ alfanumérico (Receita, desde julho de 2026; IN RFB 2.229/2024): 12 posições [0-9A-Z] + 2 dígitos, cálculo com ASCII − 48; o CHECK de `clients.document` foi ampliado na migration 008 | Empresas abertas desde julho de 2026 já recebem CNPJ com letras; recusar impediria cadastrá-las | Técnica (achado da revisão independente) |
