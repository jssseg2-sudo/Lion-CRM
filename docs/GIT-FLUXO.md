# Fluxo de Git, branches e versões

Repositório: `github.com/jssseg2-sudo/Lion-CRM` (privado). Branch principal: `main`.

## Branches
- `main`: sempre funcionando e pronta para publicar. Não se trabalha direto nela.
- Trabalho novo em branch curta, criada a partir da `main` atualizada:
  - `feat/<assunto>`: funcionalidade nova (ex.: `feat/clientes`)
  - `fix/<assunto>`: correção
  - `docs/<assunto>`, `chore/<assunto>`: documentação, manutenção
- Cada branch vira um Pull Request no GitHub. Revisou e passou nos testes (`npm.cmd run lint` e `npm.cmd test`), aí faz o merge na `main` e apaga a branch.

## Commits
Formato Conventional Commits, em português: `feat: cadastro de clientes`, `fix: login no Safari`, `docs: fluxo de deploy`.

## Versões
- SemVer (`MAJOR.MINOR.PATCH`). Enquanto o produto estiver em construção, fica em `0.x`: cada fase entregue sobe o MINOR (`0.2.0`, `0.3.0`), correções sobem o PATCH.
- Ao fechar uma versão: mover os itens de `[Não lançado]` no `CHANGELOG.md` para a nova versão com a data, atualizar `version` no `package.json`, commitar e criar a tag:
  ```
  git tag -a v0.2.0 -m "v0.2.0"
  git push origin main --tags
  ```
- No GitHub, a tag pode virar uma Release com o trecho do CHANGELOG.

## Nunca versionar
`.env*` (exceto `.env.example`), chaves, `dist/`, `deploy/hostinger/*.zip`. Só chave pública (publishable) no frontend; `service_role` nunca entra no repositório.
