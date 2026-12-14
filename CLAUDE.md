# Lion CRM — instruções obrigatórias para agentes

Responda e documente sempre em **português do Brasil**. Fuso America/Fortaleza.

## Antes de desenvolver (nesta ordem)

1. Leia o [README.md](README.md).
2. Leia o [ARCHITECTURE.md](ARCHITECTURE.md).
3. Leia o [FUTURE.md](FUTURE.md).
4. Leia o [docs/INDEX.md](docs/INDEX.md).
5. Leia a documentação do módulo envolvido em `docs/modules/`.
6. Leia a nota do projeto no Cérebro: `/var/lib/openbot/Projetos/Cerebro/Projetos/Lion CRM.md` (e siga o `/var/lib/openbot/Projetos/Cerebro/CLAUDE.md`).

## Regras

7. **Não misture funcionalidades entre módulos.** Cada módulo vive em `src/modules/<id>/` e só conversa com outro por serviços/tipos exportados ou pelo `core`.
8. **Atualize a documentação após mudanças relevantes**: doc do módulo, `CHANGELOG.md`, `FUTURE.md` (novas necessidades) e `ROADMAP.md` (fases).
9. **Registre decisões arquiteturais** em [docs/DECISIONS.md](docs/DECISIONS.md) e, quando for decisão do responsável, também em `/var/lib/openbot/Projetos/Cerebro/Decisoes/`.
10. **Visual único e obrigatório.** Toda tela, componente ou módulo novo segue o [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md) (visual base de 11/12/2026, decisão D12): tokens de `src/styles/tokens.css`, componentes de `src/components`, layout com sidebar/cabeçalho atuais, temas claro e escuro. Não crie paletas, sombras, fontes ou estilos paralelos; se faltar algo, estenda o design system (token + documentação) antes de usar.
11. **Nunca execute migrations em produção sem autorização expressa do José Samuel.** Teste antes com `npm run test:db`.
12. **Conector do Supabase (servidor vps-lion, 14/12/2026).** Migrations e funções vão só para o `lion-crm-dev` (`vddcajnbqomtjsjnibze`). Antes de qualquer `apply_migration`, `execute_sql` que mude dados, ou `deploy_edge_function`, confira o `project_id`. Qualquer outro projeto (produção, Lion Systems) só com ordem expressa do José no chat.

## Limites permanentes

- Não altere o Lion Systems (`/var/lib/openbot/Projetos/Lion-systems`), seu `init.sql` nem tabelas do schema `public`.
- Não misture dados, clientes ou material da JSSolar.
- Exceção aprovada pelo José em 14/12/2026: o **código** do `jssolar-propostas` (cálculos, leitura da fatura e montagem do PDF) pode ser trazido para o módulo de Propostas, adaptado à Lion.
  - Não entram clientes, propostas, logo, textos de marca, banco nem configurações da JSSolar.
  - O repositório `jssolar-propostas` só pode ser lido. Nada é alterado nele.
- Nada de dados fictícios, indicadores simulados ou botões sem ação.
- Interface pronta não é funcionalidade concluída: precisa estar integrada ao banco, validada e testada.
- Nenhuma chave `service_role` no frontend.
- Não implemente matriz complexa de permissões antes da fase prevista.
- Ao terminar uma etapa, atualize a nota `Projetos/Lion CRM.md` do Cérebro (estado, pendências, próxima fase).
