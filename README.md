# PLANA – Fase 0

Next.js + Supabase + Cloudflare Workers AI (imagem) + Groq (texto, opcional).

## Subir do zero
1. **Supabase:** crie um projeto. No SQL Editor, rode `supabase/migrations/0001_init.sql`. Em Authentication, ative e-mail/senha.
2. **Local:** `cp .env.example .env.local`, preencha as chaves (Supabase em Project Settings > API) e rode `npm install && npm run dev`.
3. **Cloudflare:** crie um API Token com permissão Workers AI e copie o Account ID para `CF_ACCOUNT_ID` e `CF_API_TOKEN`.
4. **GitHub:** `git init && git add . && git commit -m "fase 0"`, crie o repositório privado e dê push.
5. **Vercel:** importe o repositório e cadastre as mesmas variáveis de ambiente.
6. **Anti-pausa do Supabase gratuito:** em Settings > Secrets do GitHub, crie `SUPABASE_URL` e `SUPABASE_ANON_KEY`. O workflow `keepalive` faz uma chamada a cada 3 dias. Isso reduz o risco de pausa, não garante.
7. **Primeira empresa:** com um usuário logado, rode `select create_org('Minha Marcenaria');` (função RPC `create_org`).

## Testar o importador (sem salvar)
```
curl -X POST localhost:3000/api/import -H "Authorization: Bearer <JWT do usuário>" \
 -F file=@samples/exemplo-pecas.csv -F org_id=<ORG> -F project_id=<PROJ> -F source=promob -F dry=1
```
A resposta mostra colunas reconhecidas, avisos, chapas e aproveitamento.

## Integração Promob, SketchUp e Mobuss
- Entrada atual: **CSV** (`;`, `,` ou tabulação, vírgula decimal e BOM aceitos), com unidade `mm|cm|m|in`.
- Os três usam o mesmo mapeador por apelidos de cabeçalho (`src/lib/import/index.ts`, `ALIASES`). Para SketchUp, o caminho previsto é CSV de plugin de lista de corte (OpenCutList, CutList).
- **Os apelidos são palpites razoáveis, não leitura de exports reais.** Falta calibrar com um arquivo real de cada sistema: coloque em `samples/`, ajuste `ALIASES` ou passe `mapping` no upload e me envie para eu escrever os testes.
- Fora do escopo agora: XLSX/XML nativos, ferragens e vínculo de peça com módulo 3D.

## Limites conhecidos
- Plano de corte: encaixe por faixas, sem rotação por veio e sem sobras reaproveitáveis. Serve para estimar chapas; otimização fina vem na Fase 2.
- Imagem com IA: os modelos SD 1.5 da Cloudflare rendem melhor em ~512 px; reduza a foto no navegador antes do envio (funções da Vercel limitam o corpo da requisição, em torno de 4,5 MB, confira). Parâmetros do inpainting devem ser conferidos na documentação atual.
- Groq: `groq.chat()` está pronto em `src/lib/ai`, mas ainda não ligado a nenhuma rota. Primeiro uso sugerido: sugerir `mapping` quando o CSV vier com colunas desconhecidas.
- Nada aqui foi compilado nem executado (sem rede no ambiente de criação): rode `npm run build` e corrija o que aparecer.
- Vercel Hobby é para uso não comercial: troque para Pro antes de cobrar ou operar com dados reais de clientes.

## Fase 1 (MVP de vendas)
- Rode também `supabase/migrations/0002_proposals.sql`.
- Fluxo: `/login` → criar empresa → novo lead → funil → abrir o projeto → montar orçamento → "Gerar proposta com link" → cliente abre `/p/<token>`, vê valores, prazo e aprova (fica na linha do tempo).
- Ajuste a tabela de custos em "Tabela de custos da empresa" antes de usar valores reais.
- Limites: uma empresa por usuário na tela (o banco aceita várias), sem convite de equipe, sem PDF (a proposta é página web), sem editar proposta aprovada (gera nova versão), sem contrato e sem pagamentos ainda.
- Não foi compilado nem executado: rode `npm run build` e me mande os erros.

## Fase 2 (parte 1)
- Rode `0003_visita.sql` (ou, num projeto novo, só `supabase/setup_all.sql`, que junta as três migrações).
- **Visita técnica:** checklist + medidas + fotos (bucket `project-files`). Validar exige tudo marcado, medidas e ao menos 1 foto. Editar depois desfaz a validação.
- **Trava de etapa:** o projeto só vai para Produção ou Instalação com visita validada **e** proposta aprovada.
- **Aditivos:** registro com valor e prazo; "Cliente aprovou" soma o valor ao projeto e grava na linha do tempo.

## Fase 2 (parte 2): contrato, pagamentos, compras e produção
- Em projeto novo rode só `supabase/setup_all.sql` (inclui 0001 a 0004). Em projeto que já tem 0001-0003, rode apenas `0004_contrato_compras_producao.sql`.
- **Contrato:** gerado da proposta aprovada, editável antes de enviar; o cliente assina em `/c/<token>`. O modelo tem lacunas (garantia, multa): revise com advogado.
- **Pagamentos:** cronograma de entrada 50% + 4 parcelas mensais, "Marcar pago", atraso destacado. Não há cobrança nem conciliação bancária.
- **Compras:** chapas geradas do plano de corte importado, itens manuais (ferragens), fornecedor, custo, prazo, status e alerta de atraso.
- **Produção:** 6 etapas (corte a expedição) com status e horas por etapa.
- **Trava de Produção:** exige visita validada, proposta aprovada, contrato assinado e entrada paga.
- Fora desta versão: rentabilidade (orçado x real), estoque de chapas, convite de equipe, PDF, etiquetas QR.

## Fase 3 (parte 1): rentabilidade e equipe
- Em projeto novo rode só `supabase/setup_all.sql` (0001 a 0005). Em projeto que já tem 0001-0004, rode `0005_rentabilidade_equipe.sql`.
- **Rentabilidade:** no projeto (painel "Rentabilidade") e em `/app/resultados` (todos os projetos com proposta aprovada). Custo real = compras lançadas + horas de produção × custo da hora (definido em Resultados, só o dono edita). Frete e montagem terceirizada precisam ser lançados em Compras.
- **Desvio médio de custo** aparece em Resultados: é o primeiro passo da "inteligência acumulativa" (comparar orçado e real para recalibrar a tabela de custos).
- **Equipe** (`/app/equipe`): o dono gera convite com e-mail e papel e envia o link. A pessoa cria conta com o mesmo e-mail e abre `/convite/<token>`. O dono pode remover pessoas.
- Limite: todos os papéis enxergam os mesmos dados da empresa. Permissões por papel no banco ficam para a próxima etapa.
