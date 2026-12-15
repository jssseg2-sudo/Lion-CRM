# Configurações

Um lugar só para ajustar o CRM sem programador. Entrou na Fase 08d; as demais seções chegam nas fases 08e a 08g e por isso aparecem no menu com o selo "Em breve".

## Rotas

| Endereço | Quem vê | O que tem |
|---|---|---|
| `/configuracoes` | todos | menu das 15 seções; abre em Minha conta |
| `/configuracoes/minha-conta` | todos | nome, e-mail, cargo e troca da própria senha |
| `/configuracoes/empresa` | administrador | razão social, CNPJ, endereço, contato, redes, logo e fuso (só leitura) |
| `/configuracoes/fluxos` | administrador e gerente | Funis e colunas, Regras, Sequência e Papéis do card |
| `/configuracoes/fluxos/regras` | administrador e gerente | dias para "parada" e colunas de proposta |
| `/configuracoes/fluxos/sequencia` | administrador | sequência entre funis |
| `/configuracoes/fluxos/papeis` | administrador | papéis do card |
| `/configuracoes/listas` | administrador e gerente | origens, motivos de perda e tipos de projeto |

Os endereços antigos `/funil/configuracoes` e `/funil/configuracoes/funis` redirecionam para os novos. O vendedor e o supervisor só veem Minha conta.

## Minha conta

- Lê de `my_account` (nome, e-mail, cargo, função e `can_change_password`).
- `update_my_name` grava o nome; `validatePassword` do login confere a senha antes de `updatePassword`.
- Conta que também usa o Lion Systems não troca a senha aqui: a tela explica que a troca é por lá.

## Empresa

- Uma linha por empresa em `crm.company_profiles`; a primeira gravação cria.
- O formulário aplica máscara de CNPJ, CEP e telefone; o banco limpa a pontuação e valida cada campo, devolvendo um `hint` (`invalid_cnpj`, `invalid_email` etc.) que a tela mostra no campo certo.
- Logo no bucket público `crm-company-logos`, pasta `{company_id}/`, PNG/JPG/WebP até 1 MB (`uploadLogo`), com "Remover" que só limpa o caminho (`removeLogo`).
- O fuso aparece (`America/Fortaleza`) e não muda nesta fase: mexer nele mudaria os números do passado.

## Listas do funil

- Três abas: `lead_sources`, `loss_reasons` e `project_types`, com criar, renomear, ativar e desativar.
- Nada é apagado: desativar tira o item dos cadastros novos e mantém os negócios antigos.
- O item "Outro" (`is_other`) é do sistema: aceita texto livre e não se renomeia nem desativa.
- Motivos de perda têm categoria (`LOSS_REASON_CATEGORIES`).
- Renomear acompanha os negócios antigos, para os Relatórios não se dividirem.
- Em `src/modules/settings/`, a parte de dados veio do Backend na migration 023: `types.ts`, `services/settings-service.ts` e `hooks/use-settings.ts`.

## O cadastro do negócio

- Nova oportunidade: a origem continua em `lead_sources`; o **tipo de projeto** passou a ser uma lista (com o item "Outro" pedindo o texto). O banco preenche o texto espelho a partir do id.
- Mover para a coluna de perda: o motivo vem da lista de motivos; "Outro" pede a descrição. O banco guarda `lost_reason_id` e o texto, e voltar para uma etapa aberta limpa o motivo.

## Cuidados

- Quem pode o quê é conferido no banco (RLS e funções). A tela esconde o que o cargo não pode, mas nunca é a única trava.
- Toda mudança de empresa, lista, motivo e tipo vai para o `crm.audit_log`.

## Testes

- `tests/settings-domain.test.ts`: máscaras, formulário da empresa e igualdade.
- `tests/navigation.test.ts`: módulo no menu, rota e documentação.
- `tests/e2e/configuracoes.e2e.ts`: telas de Minha conta, Empresa e Listas no dev (contas `[E2E]`).
