---
tipo: relatorio
projeto: Lion CRM
fase: 02.1 - Homologação do Supabase real
data: 2026-12-11
status: interrompida — sem ambiente seguro de desenvolvimento
---

# Fase 02.1 — Homologação do Supabase real (interrompida)

Conforme a instrução "se não houver ambiente seguro de desenvolvimento, interromper e apresentar as opções", a fase parou no passo 1 (diagnóstico). **Nada foi aplicado em nenhum banco**, nenhuma configuração do Supabase foi alterada e nenhum segredo foi lido ou exibido.

## 1. Diagnóstico do ambiente (11/12/2026, 13h20 em Fortaleza)

| Item | Resultado |
|---|---|
| Projetos Supabase conhecidos | Apenas `egwhcudzvuiymgeqxaph`, citado em `Lion-systems/.env.cloudflare.local` e no backup. É o banco de **produção** do Lion Systems (lionsystems.uk) |
| Ambiente de desenvolvimento | **Não existe** (nenhum outro projeto, branch ou instância local encontrados) |
| Conector Supabase desta sessão | Conectado, mas a lista de projetos volta **vazia**: está ligado a uma conta/organização que não é dona do projeto |
| Supabase CLI no PC | Não instalada; sem token de acesso salvo |
| Docker no PC | Não instalado (WSL disponível; Windows 11 Pro; 14,6 GB de RAM) |
| Credenciais de banco (connection string, senha, service_role) nos `.env` de `C:\Projetos` | Nenhuma encontrada (verificados só os nomes das variáveis) |
| Isolamento da produção | Não há como isolar: o único projeto acessível em teoria é a produção |

Conclusão: **não há ambiente seguro**. Usar o projeto de produção violaria a autorização (nenhuma migration em produção).

## 2. O que falta e opções

| Opção | O que é | O que você precisa fazer | Prós | Contras |
|---|---|---|---|---|
| **A (recomendada)** Projeto Supabase gratuito separado `lion-crm-dev` | Novo projeto no plano Free, só para testes | 1) Criar o projeto no painel do Supabase (região São Paulo). 2) Reconectar o conector Supabase com a conta dona dos projetos, para eu enxergar o `lion-crm-dev` | Supabase real (Auth, API, e-mail de recuperação), isolado da produção, grátis | O plano Free permite 2 projetos ativos por conta; se já houver 2, é preciso pausar um ou usar outra conta |
| B Branch do projeto de produção | Cópia do esquema (sem dados) em banco separado | Plano Pro com branching ativo + conector com acesso ao projeto | Mesmo esquema real da produção | Pago; fica na mesma organização da produção, exige mais cuidado |
| C Supabase local no PC | Docker Desktop + Supabase CLI rodando no Windows | Instalar o Docker Desktop (usa WSL) e autorizar uma sessão Remote Control para eu instalar a CLI e subir o ambiente | Totalmente isolado, grátis, sem internet | E-mail de recuperação só num simulador local (Inbucket); ~4 GB de RAM em uso |

Em qualquer opção, no ambiente de dev eu vou: carregar o SQL do Lion Systems (para ter `companies`, `profiles`, `user_companies`), aplicar as 5 migrations, expor o schema `crm`, cadastrar `http://localhost:3100/redefinir-senha` nas Redirect URLs e criar usuários e empresas de teste. A chave pública (anon) entra no `.env.local` do PC; a service_role nunca vai para o frontend.

Para a comparação com a produção (pedida na Fase 02), basta **leitura**: com o conector reconectado na conta certa, rodo só consultas de catálogo (`information_schema`, `pg_policies`), sem alterar nada.

## 3. Próximo passo

Assim que o ambiente escolhido existir, retomo do passo 2 (aplicar migrations em dev) e completo os testes reais, a integração do frontend e a documentação. A Fase 03 continua aguardando autorização.
