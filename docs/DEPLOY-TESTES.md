# Deploy do ambiente de testes (Hostinger)

Ambiente para testar o Lion CRM fora do localhost. **Nunca aponta para produção.**

## Destino
- Hostinger, conta da Lion. Subdomínio novo sugerido: `crm-teste.lionengenharia.com.br`.
- Não tocar nos sites WordPress `lionengenharia.com.br` e `lionengenharia.solar`.

## Gerar o pacote
1. Crie `.env.staging` (não versionado) com:
   ```
   VITE_SUPABASE_URL=https://vddcajnbqomtjsjnibze.supabase.co
   VITE_SUPABASE_ANON_KEY=<chave publishable do lion-crm-dev>
   ```
   Só chave pública (anon/publishable). Nunca `service_role` / `sb_secret_`.
2. `npm.cmd run build:teste` → gera `dist/` com `.htaccess` (fallback SPA para `index.html`).
3. Pacote para upload: `deploy/hostinger/lion-crm-teste.zip` (gerar com `tar.exe -a -c -f deploy/hostinger/lion-crm-teste.zip -C dist .htaccess favicon.svg index.html assets`; o `Compress-Archive` grava caminhos com barra invertida).

## Depois de publicar
No Supabase `lion-crm-dev` → Authentication → URL Configuration, adicionar em **Redirect URLs**:
- `https://<subdominio>/redefinir-senha`
- `https://<subdominio>/**`

O Site URL pode continuar `http://localhost:3100` enquanto o desenvolvimento local for o principal.
O schema `crm` precisa estar em Data API → Exposed schemas.
