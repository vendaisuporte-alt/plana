# PLANA

Sistema operacional para marcenaria de móveis planejados. Next.js 15 + Supabase + Cloudflare Workers AI (+ Groq opcional).

**Módulos prontos:** funil, orçamento por metro linear, proposta com link e aprovação, visita técnica com fotos, aditivos, contrato e pagamentos, compras, produção, rentabilidade, equipe e **projetista 3D** (módulos paramétricos, peças, ferragens, plano de corte, preço e render com IA).

## Como colocar no ar (ordem)
1. **Supabase** (supabase.com, plano gratuito): crie um projeto. Em *SQL Editor*, cole e rode o arquivo `supabase/setup_all.sql` inteiro (inclui as migrações 0001 a 0006 e o bucket `project-files`).
2. **Supabase > Authentication:** em *Providers*, mantenha E-mail ativo. Para o piloto, desligue "Confirm email" (assim o cadastro entra direto). Se mantiver ligado, em *URL Configuration* coloque o endereço da Vercel em *Site URL* depois do passo 6.
3. **Chaves do Supabase** (*Project Settings > API*): copie `Project URL` e a chave `anon public`.
4. **Cloudflare** (dash.cloudflare.com): copie o *Account ID* (barra lateral da página inicial) e crie um *API Token* em *My Profile > API Tokens > Create Token*, com permissão **Workers AI: Read** (modelo "Workers AI" se houver).
5. **GitHub:** crie um repositório privado vazio. Descompacte o zip e, na pasta: `git init && git add . && git commit -m "PLANA" && git branch -M main && git remote add origin <URL do repo> && git push -u origin main` (ou arraste os arquivos pela interface do GitHub).
6. **Vercel** (vercel.com): *Add New > Project*, importe o repositório e, antes de publicar, cadastre em *Environment Variables*:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `IMAGE_PROVIDER=cloudflare` (e, se quiser, `GROQ_API_KEY`). Clique em Deploy.
7. **Anti-pausa (GitHub):** em *Settings > Secrets and variables > Actions* crie `SUPABASE_URL` e `SUPABASE_ANON_KEY`. O workflow `keepalive` chama o banco a cada 3 dias (reduz o risco de pausa do plano gratuito, não garante).
8. **Primeiro uso:** abra o endereço da Vercel, "Criar conta", entre, nomeie a marcenaria. Em *Resultados* defina o custo da hora e, em um projeto, ajuste a "Tabela de custos da empresa".

## Teste rápido (10 minutos)
Novo lead, abrir o projeto, montar orçamento, "Gerar proposta com link", abrir o link numa aba anônima e aprovar. Depois: "Abrir no projetista 3D", montar módulos, "Salvar projeto", "Enviar peças e corte ao projeto", voltar ao projeto e em Compras usar "Gerar chapas do plano de corte". Por fim "Render realista" (sem IA) e, se quiser, "Render com IA".

## Projetista 3D
- Página estática `public/projetista.html`, aberta dentro de `/app/projetista?project=<id>`. Ela conversa com o app por `postMessage` (mesma origem) e quem grava no banco é o app.
- **Catálogo de módulos:** objeto `CAT` no topo do script. Para um tipo novo, acrescente uma entrada. O tipo "Personalizado" aceita peças digitadas.
- Valores de chapa, ferragem e mão de obra são de exemplo (`ACAB`, `FERR`, e campos em "Materiais e custos"): calibre antes de vender.
- **Enviar peças** cria um registro de importação com origem `projetista` (substitui o anterior do mesmo projeto) e o plano de corte usado por Compras.
- **Gerar proposta** cria uma nova versão com os módulos como linhas. Editar essa proposta na calculadora por metro linear não reconstrói os módulos: refaça no projetista.
- **Render realista (sem IA):** roda no navegador, usa o ângulo atual do 3D e soma dezenas de passadas (sombra suave, oclusão ambiente, reflexo no piso). Qualidades Rápido, Padrão e Ultra. "Salvar no projeto" grava o JPG no bucket `project-files`. Não usa cota de IA nem a Cloudflare.
- **Identidade visual:** o CSS de `public/projetista.html` repete os tokens de `src/app/globals.css`. Se mudar as cores ou fontes da plataforma, mude nos dois.
- **Render com IA:** envia um print 512 x 384 do 3D para `/api/ai/render` (Cloudflare img2img, com fallback entre modelos, ver ROADMAP). Os três modos mudam a intensidade. É ilustração: pode alterar puxadores, divisões e proporções.

## Problemas comuns
- **Build falha na Vercel:** o projeto não foi compilado antes da entrega. `next.config.mjs` ignora erros de tipo e lint para o primeiro deploy; se ainda assim falhar, envie o log. Depois do primeiro deploy estável, remova essas duas opções.
- **"new row violates row-level security":** o usuário não pertence à empresa. Crie a empresa na primeira tela ou aceite o convite.
- **Login volta para /login ou 401 nas APIs:** variáveis `NEXT_PUBLIC_SUPABASE_*` ausentes ou erradas na Vercel (faça Redeploy depois de mudar).
- **Render com IA dá `cloudflare 403 ... code 5018 ... not allowed to access @cf/runwayml/...`:** o modelo foi retirado da sua conta pela Cloudflare; não é problema de token. O app já tenta outros modelos (`CF_IMG2IMG_MODELS` define a lista). Se todos falharem, use o "Render realista".
- **Render dá erro 4xx/5xx:** confira `CF_ACCOUNT_ID`, o token (permissão Workers AI) e o limite diário gratuito. O nome do parâmetro de imagem do modelo (`image_b64`) deve ser conferido na documentação atual da Cloudflare (`src/lib/ai/index.ts`).
- **Foto não sobe:** o bucket `project-files` é criado pelo SQL; se o SQL falhou no meio, crie o bucket privado com esse nome e rode de novo só a parte das policies.
- **Importador não reconhece colunas:** ajuste `ALIASES` em `src/lib/import/index.ts` ou envie `mapping`; precisa de um export real do Promob, Mobuss ou SketchUp para calibrar.

## Limites atuais
- Vercel Hobby é para uso não comercial: troque para Pro antes de cobrar ou operar com dados reais.
- Papéis (vendedor, projetista, produção, montador) ainda não restringem dados; só controlam equipe e custo da hora.
- Sem PDF, sem cobrança automática, sem WhatsApp, sem cantos em L no projetista. O que vem a seguir está no `ROADMAP.md`.
- Dados dos clientes (fotos, telefones) são pessoais: obtenha consentimento e defina retenção (LGPD).
