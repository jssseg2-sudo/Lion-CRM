# Deploy do ambiente de testes (Hostinger)

Ambiente para testar o Lion CRM fora do localhost. **Nunca aponta para produção.**

## Destino
- **No ar desde 11/12/2026:** https://crm-teste.lionengenharia.com.br (Hostinger, conta da Lion, site próprio criado pelo conector).
- Não tocar nos sites WordPress `lionengenharia.com.br` e `lionengenharia.solar`.

## Gerar o pacote
1. Crie `.env.staging` (não versionado) com:
   ```
   VITE_SUPABASE_URL=https://vddcajnbqomtjsjnibze.supabase.co
   VITE_SUPABASE_ANON_KEY=<chave publishable do lion-crm-dev>
   ```
   Só chave pública (anon/publishable). Nunca `service_role` / `sb_secret_`.
2. `npm run build:teste` → gera `dist/` com `.htaccess` (fallback SPA para `index.html`).
3. Pacote para upload: `deploy/hostinger/lion-crm-teste.zip` (antes, `find dist -type d -exec chmod 755 {} + && find dist -type f -exec chmod 644 {} +`, porque o zip guarda as permissões e arquivo `600` dá erro 403 no site; depois gerar com `(cd dist && python3 -m zipfile -c ../deploy/hostinger/lion-crm-teste.zip .htaccess favicon.png apple-touch-icon.png index.html assets)`; o `Compress-Archive` grava caminhos com barra invertida).

## Depois de publicar
No Supabase `lion-crm-dev` → Authentication → URL Configuration, adicionar em **Redirect URLs**:
- `https://<subdominio>/redefinir-senha`
- `https://<subdominio>/**`

O Site URL pode continuar `http://localhost:3100` enquanto o desenvolvimento local for o principal.
O schema `crm` precisa estar em Data API → Exposed schemas.

## Como publicar uma nova versão
1. `npm run build:teste` e gerar o zip (sem os `.map`, se quiser um pacote menor).
2. Enviar o zip para `public_html` do site `crm-teste.lionengenharia.com.br` e extrair (conector Hostinger: deploy de arquivo; ou Gerenciador de Arquivos do hPanel).
3. Conferir: `/`, `/entrar` e `/redefinir-senha` devem responder 200 e `/.htaccess` deve dar 403.
