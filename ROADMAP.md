# PLANA: roadmap

Legenda: `[x]` pronto, `[~]` parcial (funciona, mas tem limite conhecido), `[ ]` a fazer.
A ordem das fases é a ordem de prioridade. O que mexe com venda e entrega vem antes de acabamento.

## Estado atual

- [x] Funil, orçamento por metro linear, proposta com link e aprovação
- [x] Visita técnica com fotos, aditivos, contrato e pagamentos
- [x] Compras, produção, rentabilidade, equipe
- [x] Projetista 3D v1: módulos paramétricos, peças, ferragens, plano de corte, preço
- [x] Projetista com a mesma identidade visual da plataforma (mesmos tokens de `globals.css`, claro e escuro)
- [x] Render realista sem IA, v1 (ver Fase 1)
- [~] Render com IA: depende de modelo liberado na conta Cloudflare (ver Decisões)

## Fase 1. Render ultrarrealista sem depender de IA

Objetivo: o render sai da própria plataforma, com textura, reflexo e luz coerentes, sem custo por imagem e sem a IA "inventar" puxadores, divisões ou proporções.

**Feito (v1, rasterização com acúmulo de passadas, roda no navegador)**
- [x] Materiais PBR com textura procedural: madeira com veio, melamínico texturizado, laca com verniz, porcelanato com rejunte, metal dos puxadores
- [x] Sombra suave (sol com abertura) e oclusão ambiente por amostragem da abóbada: cantos e vãos escurecem
- [x] Reflexo planar do piso e luz de ambiente de estúdio (janela, teto, softbox)
- [x] Antisserrilhado por acúmulo, tom cinematográfico (ACES), vinheta leve
- [x] Qualidades Rápido (1280 px), Padrão (1920 px), Ultra (2560 px); cancelar; prévia progressiva
- [x] Baixar JPG e salvar no projeto (bucket `project-files`, registro em `ai_jobs` com `provider = plana-local`)

**Próximos passos**
- [ ] Reflexo do piso mais nítido e com desfoque por rugosidade (hoje é sutil)
- [ ] Biblioteca de acabamentos: mais madeiras, laca fosca/brilho, vidro, espelho, pedra (tampo), inox; cor e padrão editáveis
- [ ] Texturas a partir de foto do catálogo do fornecedor (Duratex, Arauco, Guararapes), com escala real da chapa
- [ ] Ambientes de cena: parede de fundo, janela, luz de teto, piso e tampo escolhidos pelo vendedor
- [ ] Câmeras salvas por projeto e render de vários ângulos em lote
- [ ] Path tracing em GPU (biblioteca `three-gpu-pathtracer`): luz global de verdade, vidro e espelho. Exige migrar `projetista.html` do three r128 para módulos ES atuais
- [ ] Redução de ruído (denoise) para chegar ao resultado final com menos passadas
- [ ] Fila de render no servidor para aparelhos fracos (celular), como alternativa ao render local
- [ ] Marca d'água e capa com logotipo da marcenaria; exportar apresentação em PDF

Pronto quando: o mesmo projeto gera, em menos de 2 minutos num notebook comum, uma imagem que o cliente confunde com foto, e o vendedor escolhe acabamento e ambiente sem sair da tela.

## Fase 2. Editor de elementos (modelagem livre, no espírito do SketchUp)

Objetivo: criar peças e móveis que não existem no catálogo, salvá-los como componentes da empresa e inseri-los em qualquer projeto, com a lista de peças e o preço seguindo junto.

**2a. Núcleo de modelagem**
- [ ] Primitivas: caixa, cilindro, chapa com recorte; contorno 2D com extrusão
- [ ] Empurrar/puxar (push/pull) de faces e arestas
- [ ] Mover, girar, escalar com encaixe (snap) em pontos, arestas, eixos e faces
- [ ] Guias, medidas digitadas no teclado e cotas na tela
- [ ] Grupos e componentes (editar uma instância altera todas), camadas e ocultar/isolar
- [ ] Desfazer e refazer ilimitados; seleção múltipla
- [ ] Atalhos de teclado e ferramentas parecidos com o SketchUp (barra de ferramentas à esquerda)

**2b. Componentes e projetos**
- [ ] Salvar elemento como componente da empresa (tabela nova no banco, por `org_id`)
- [ ] Biblioteca de componentes dentro do projetista e adição ao projeto com um clique
- [ ] Componentes paramétricos (largura, altura, profundidade, nº de portas) criados pelo usuário, sem editar código
- [ ] Cantos em L e em U; ambientes com paredes, portas e janelas; cotas automáticas
- [ ] Versões do projeto 3D e comparação entre versões

**2c. Entrada e saída**
- [ ] Importar OBJ, GLTF e DXF; importar SKP via conversor
- [ ] Exportar OBJ, GLTF e DXF para o CNC e para outros programas
- [ ] Peças de elementos livres entram na lista de peças, no plano de corte e no preço automaticamente

Pronto quando: um projetista desenha um móvel inédito, salva, reutiliza em outro projeto, e a lista de corte e o preço saem sem retrabalho.

Observação de escopo: replicar o SketchUp por inteiro é um projeto grande. A ordem acima entrega valor a cada etapa (2a já permite criar peças próprias). Funções avançadas do SketchUp (Solid Tools, plugins, Dynamic Components) só entram depois de validar o uso real.

## Fase 3. Produção e chão de fábrica

- [ ] Plano de corte com rotação por veio, sobras reaproveitáveis e otimização fina
- [ ] Etiquetas de peça com QR code e fita de borda por lado
- [ ] Exportação para CNC e seccionadora (DXF, formatos de máquina)
- [ ] Lista de ferragens por módulo com código do fornecedor e estoque
- [ ] Papéis (vendedor, projetista, produção, montador) restringindo dados de verdade

## Fase 4. Plataforma e comercial

- [ ] PDF de proposta e contrato
- [ ] WhatsApp: envio de proposta e lembretes
- [ ] Cobrança automática (boleto/PIX) e conciliação
- [ ] LGPD: consentimento, retenção e exclusão de dados e fotos de clientes
- [ ] Vercel Pro antes de operar com dados reais (o plano Hobby é para uso não comercial)
- [ ] Remover `ignoreBuildErrors` e `ignoreDuringBuilds` de `next.config.mjs` após o primeiro deploy estável

## Dívida técnica

- [ ] Mover o projetista de `public/projetista.html` para componente React/TypeScript com testes (hoje é um arquivo estático de ~400 linhas)
- [ ] Catálogo de módulos, acabamentos e ferragens no banco, por empresa (hoje é o objeto `CAT` no código)
- [ ] Testes automatizados do cálculo de peças, plano de corte e preço
- [ ] Remover `scripts/render-cloudflare.mjs` quando o render realista cobrir o uso

## Decisões e riscos

- **Render com IA (Cloudflare).** O modelo `@cf/runwayml/stable-diffusion-v1-5-img2img` foi retirado de várias contas (erro 403, código 5018). O app agora tenta, em ordem, `dreamshaper-8-lcm`, `stable-diffusion-xl-base-1.0` e o SD 1.5, e a lista pode ser trocada pela variável `CF_IMG2IMG_MODELS`. A IA é opcional e fica como recurso secundário: o caminho principal é o render realista da Fase 1.
- **Render no navegador depende do aparelho.** Em celular fraco, use qualidade Rápido. A fila de render no servidor (Fase 1) resolve isso.
- **three.js r128.** Foi mantido por compatibilidade. Path tracing e várias melhorias exigem versão atual, o que pede reescrever a parte 3D como módulo ES.
