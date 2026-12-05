# PLANA: Roadmap

Objetivo: uma plataforma completa para marcenaria de planejados, do primeiro contato do cliente até a entrega, o recebimento total e o pós-venda.

Legenda: ✅ pronto e no ar · 🟡 pronto nesta entrega (precisa de deploy) · 🔴 urgente, corrigido nesta entrega · 🔜 próximo · 💡 planejado · ⏸️ adiado para depois

---

## Ordem de execução (prioridades)

O negócio é venda consultiva de ticket alto e ciclo longo (lead → visita → orçamento → produção → instalação → pós-venda). Cada dia com uma proposta parada ou um lead sem retorno é dinheiro parado — por isso a ordem é: primeiro nada quebrado, depois saber de onde vem o cliente, depois acelerar o que já está no funil, e só então construir coisa nova.

1. 🔴 **Nada quebrado (esta entrega)** — Compras abrindo, Equipe carregando, navegação da Gestão sem duplicidade, cadastro de cliente/fornecedor salvando de verdade. Sem isso, o resto não importa.
2. 🟡 **Canais e indicação (esta entrega)** — saber de onde vem cada cliente (canal + UTM + quem indicou) para investir no canal certo.
3. 🟡 **Consolidar a gestão (esta entrega)** — primeiro o que já existe ficar muito bom: Painel sem erro, Financeiro e Compras com os campos que cuidam do negócio (forma de pagamento, adiantamento, NF com foto), Configurações com modelo de contrato. Só depois, novas skills.
4. 🟡 **Importação inteligente (esta entrega)** — o projeto feito no Promob ou no SketchUp entra no Plana e vira informação útil: cadastro de materiais com preço por fornecedor e preço médio, etapa de importação no projeto (XML do Promob / CSV do OpenCutList), conciliação dos materiais com o cadastro (com mapeamento guardado) e custo calculado com preços reais, alimentando orçamento e lista de compras. O arquivo nativo (.promob/.skp) entra só como anexo — nenhum sistema o lê direto.
5. ⏸️ **Fase 2 — Projetista (em pausa)** — o 3D saiu da tela: o nicho já usa Promob/SketchUp. Ficam a importação do projeto e a calculadora de custos; integração via API fica para depois que o usuário descobrir qual ferramenta o nicho usa.
6. 💡 **Follow-up de propostas paradas (depois)** — proposta enviada e sem resposta é o maior vazamento de receita do funil. Lembretes em 3, 7 e 15 dias, com o próximo passo visível na tela Hoje.
7. 💡 **Entrega e pós-venda (depois)** — checklist de instalação com fotos, termo de aceite, garantia/chamados, NPS e pedido de indicação: é de onde vem o próximo cliente barato (indicação) e a recompra.
8. 💡 **Fase 4 — Operação e financeiro avançado** — estoque, agenda, cobrança Pix/boleto, DRE.
9. 💡 **Fase 5 — Plataforma e robustez** — permissões finas, auditoria, PWA/offline, testes/CI.

⏸️ **Canal × aprovação × ticket médio — adiado para depois** (decisão do usuário, 4 dez 2026): os dados de canal já são coletados desde a entrega de canais; a visão de qual canal traz o melhor cliente fica para depois do Projetista.

## Fase 0: Base (✅ no ar)
- ✅ Login, organização (empresa), equipe e convites com papéis: dono, vendedor, projetista, produção, montador
- ✅ Funil de projetos por etapa (lead, visita, orçamento, aprovado, produção, instalação, pós-venda) com travas: visita técnica validada, proposta aprovada, contrato assinado e entrada paga
- ✅ Orçamento com tabela de preços, margem, comissão (RT), imposto e vendedor; propostas com link público para o cliente aprovar
- ✅ Contrato gerado e assinado por link; cronograma de pagamentos por projeto
- ✅ Visita técnica (medidas e fotos), importação de lista de peças, plano de corte, compras e produção por projeto
- ✅ Aditivos (change orders), linha do tempo do projeto, rentabilidade por projeto (`/app/resultados`)
- ✅ Projetista com render por IA (Cloudflare Workers AI)

## Fase 1: Gestão do negócio (🟡 esta entrega)
Tudo em `/app/gestao`.
- 🟡 **Painel**: recebido, pago e resultado do mês; a receber e a pagar (com vencidos); pipeline; fluxo de caixa de 6 meses (3 passados, atual, 2 previstos); alertas (cobranças vencidas, compras atrasadas, prazos de projeto, clientes sem contato há 30+ dias); funil
- 🟡 **Clientes**: cadastro completo; busca e filtro; ficha com projetos do cliente (link direto para cada um), financeiro (contratado, recebido, em aberto), ticket médio, **padrão do cliente** (pontualidade de pagamento, recompra, último contato) e histórico unificado (contatos registrados + linha do tempo dos projetos); criar novo projeto pela ficha
- 🟡 **Fornecedores**: cadastro; ranking por gasto, **índice de preço** (vs. o menor preço visto no mesmo item), pontualidade de entrega, prazo médio e **margem média dos projetos** onde foi usado; ficha com **memória de preços por item** e aviso quando outro fornecedor vende mais barato; contas a pagar; histórico de negociações; alerta de concentração (>50% das compras num só)
- 🟡 **Compras**: visão única de todos os projetos e do estoque; nova compra com **memória de preço** (última, menor e média) e comparação do pedido na hora; status, baixa de pagamento, vínculo com fornecedor
- 🟡 **Financeiro**: fluxo unificado (recebimentos de projetos + compras + lançamentos avulsos); receitas e despesas avulsas com categorias, recorrência (N meses), forma de pagamento e vínculo com projeto/cliente/fornecedor; filtros de período, tipo e situação; baixa e estorno; "para onde vai o dinheiro"; **rentabilidade por projeto**; exportação CSV
- 🟡 Segurança: lançamentos financeiros só visíveis ao dono (no banco); vendedor acessa apenas Clientes

## Fase UX: Interface e usabilidade (🟡 esta entrega)
Reformulação aprovada pelo usuário (protótipo "Nova interface Plana"): a plataforma funcionava, mas era confusa — menus duplicados, rolagem única com tudo empilhado, cadastros acima das listas, tabelas densas e `alert()` nativo. Mesmas rotas, mesmos dados, mesmas regras de etapa e de cálculo; só a forma de usar muda.
1. 🟡 **Navegação única**: um só menu lateral, agrupado em Operação (Hoje, Funil, Projetos, Projetista), Gestão (Painel, Clientes, Fornecedores, Compras, Financeiro) e Análise (Resultados, Equipe); `GestaoTabs` fica só com as abas da Gestão; `Nav.tsx` desativado; `useGestaoOrg` reaproveita a organização já resolvida pelo layout
2. 🟡 **Tela Hoje** (`/app/hoje`): o que pede atenção (vencidos, entregas atrasadas), próximos passos por projeto, agenda do dia e resumo do funil — tudo com dados reais do Supabase
3. 🟡 **Projeto em abas guiadas pela etapa**: stepper das 7 etapas, cartão de próximo passo e abas (Visão geral, Orçamento, Visita técnica, Contrato e pagamentos, Produção, Financeiro); Contrato e Produção mostram um aviso explicativo até a etapa liberar
4. 🟡 **Cadastros em drawer**: Novo cliente/fornecedor/compra/lançamento/convite em painel lateral, com campos essenciais; lista e busca passam a ser o conteúdo principal da página
5. 🟡 **Deduplicação**: Compras, Financeiro e Cliente têm um lugar cada — sem duplicar o que já existe no projeto; busca global (cliente, projeto, fornecedor) no topo do app
6. 🟡 **Design system mínimo e mobile de obra**: tokens em `globals.css` (cor de destaque, radius, sombras), componentes `Toast`/`Drawer`/`Skeleton`, toast no lugar de `alert()` para sucesso, skeleton no lugar de "Carregando…", tabelas densas virando cards no celular e menu lateral adaptado

## Correções urgentes (🔴 feito nesta entrega)
Bugs encontrados no uso real, logo depois do merge da Fase UX. Causa raiz corrigida em cada um — nada só escondido.
1. 🔴 **Compras quebrava ao abrir** (`/app/gestao/compras` → "A client-side exception has occurred"): `Compras` e a ficha do fornecedor importavam `brl` de `@/lib/gestao`, mas essa função não existe lá (só `brl2`) — o valor chegava como `undefined` e `brl(...)` derrubava a renderização. O `next.config.mjs` ignora erros de TypeScript, então o build da Vercel passava e só o navegador quebrava. Correção: `brl` importado de `@/lib/pricing` (a fonte canônica) nas duas páginas e exportado também em `@/lib/gestao` como alias, para não acontecer de novo. Verificado: nenhum outro import inexistente no projeto (varredura de todos os imports de `@/lib/*`).
2. 🔴 **Equipe só ficava carregando** (`/app/equipe`): o skeleton aparecia sempre que a lista estava vazia — mesmo depois de carregada ou com erro de leitura — então a página nunca saía do "carregando". Correção: estado `loaded` (skeleton só durante o carregamento, mensagem de vazio depois, erro vira toast). Junto: a página comparava o papel com `"owner"`, mas no banco o dono é `"dono"` — o botão de convite nunca aparecia. E o padrão do convite era `"comercial"`, papel que nenhum outro código reconhece (a Gestão barrava quem entrava com ele). Taxonomia alinhada nos papéis do banco (`dono`, `vendedor`, `projetista`, `producao`, `montador`); `src/lib/rbac.ts` normaliza os aliases antigos (`owner` → `dono`, `comercial` → `vendedor`), então convites e memberships antigos continuam válidos, e o padrão do convite volta a ser `vendedor`.
3. 🔴 **Gestão duplicada (abas em laranja)**: a Gestão tinha duas navegações com os mesmos 5 links — o menu lateral (manter) e a barra de abas `GestaoTabs` em laranja no topo de cada página (remover). Correção: `GestaoTabs` desativado e removido do layout da Gestão; o menu lateral é a navegação única.
4. 🔴 **Cadastro de cliente e de fornecedor não salvava**: as páginas da Gestão usavam `origem`/`note`, colunas que nunca existiram no banco (`contacts` tem `source`/`notes`, `suppliers` tem `notes`) — o Supabase rejeitava o insert/update. Correção: campos alinhados com o banco (`source`/`notes`) nas páginas de Clientes e Fornecedores (lista e ficha).
5. 🔴 **Botões Salvar/Cancelar dos drawers não apareciam** (achado na verificação desta entrega, `npx tsc --noEmit`): todas as páginas passam `footer` ao `Drawer`, mas o componente não aceitava nem renderizava essa prop — os botões eram descartados em silêncio e não havia como salvar nada dentro de um drawer. Correção: `Drawer` passa a aceitar e renderizar `footer` (com estilo `.drawer-f`). Aproveitado para corrigir também um erro de tipo em `gestao/page.tsx` (`prox(d: Date)` → `d: number`, sem efeito em runtime) e para dar estilo aos filtros `.filtros` (Compras, Financeiro e Clientes por canal), que não tinham regra de CSS.
6. 🔴 **Listas variavam entre carregamentos (achado no reteste de 5 dez 2026)**: o usuário é dono de 4 empresas no banco (3 vazias, criadas sem querer na configuração inicial) e o layout escolhia a empresa com `memberships ... limit(1)` sem ordem — o Postgres podia devolver qualquer uma a cada carregamento, e as listas mostravam outra empresa (ou vazia). Correção: resolução determinística em `src/lib/org.ts` (empresa mais antiga primeiro, escolha guardada em localStorage) usada pelo layout e pelo fallback da Gestão. Junto: valores de projeto/orçamento passam a ser gravados arredondados em 2 casas (`round2`) e exibidos com `brl2` — o total da ficha do cliente exibia "R$ 26.854,545" (3 casas) porque o valor gravado era um float longo (26854.545454545452) e a formatação não limitava o máximo de casas. E o toast de erro era uma pílula (`border-radius: 999px`) que virava um bloco vermelho enorme com mensagem longa — agora é um cartão com ícone em selo e erro fica 6 s na tela. O Funil recarrega ao voltar a ficar visível, para nunca mostrar a primeira renderização defasada.

## Canais de origem e indicação (🟡 feito nesta entrega)
De onde vem cada cliente, para investir no canal certo — pedido do usuário, parte da Fase 3 (captação).
- 🟡 **Canal do cliente**: `contacts.source` passa a ser uma lista fechada (`CANAIS` em `src/lib/gestao.ts`): Indicação, Instagram, TikTok, Facebook, WhatsApp, Google, Landing page, Showroom, Arquiteto(a), Cliente antigo, Outros. Vale no cadastro de cliente, na ficha e no formulário de novo projeto/lead. Valores livres antigos são normalizados pela migration.
- 🟡 **UTM do link**: `utm_source`, `utm_medium`, `utm_campaign` em `contacts` — preenchidos quando o canal é um link (Instagram, TikTok, Facebook, Google, Landing page), para medir qual link/campanha trouxe o cliente.
- 🟡 **Indicação**: canal "Indicação" registra quem indicou (`indicado_por`), na criação do lead e na ficha do cliente.
- 🟡 **Resumo por canal na aba Clientes**: contagem de clientes por canal, com filtro por canal ao clicar.
- 🟡 **Migration `supabase/0008_canais.sql`**: só aditiva e idempotente (novas colunas + normalização dos valores antigos de `source` + índice). Aplicada no Supabase em 4 dez 2026 (versão 20261205021909, `canais_utm_indicacao`).

## Gestão em foco — consolidar antes de novas skills (🟡 esta entrega)
Decisão do usuário (5 dez 2026): o Projetista é ambicioso demais para agora — o nicho já usa Promob/SketchUp. A prioridade é deixar MUITO bom o que já existe na gestão, com telas limpas e leves, antes de pensar em novas skills. O que entra nesta rodada:
- 🔴 **Erro do Painel corrigido**: a tela mostrava em vermelho `column v_fluxo.data does not exist` — o Painel e o Financeiro ordenavam `v_fluxo` por `data`, mas a view (0007) não tinha essa coluna (só `vencimento` e `pago_em`). Correção: a view ganha a coluna `data` (data de caixa unificada: `pago_em` quando pago, `vencimento` quando a vencer) e `forma`, via migration `supabase/0010_gestao_foco.sql`; o tipo `Fluxo` passa a ter `data` e `forma`, e `dataCaixa()` usa a coluna nova.
- 🟡 **Financeiro por projeto**: o cronograma de pagamentos mostra valor do projeto, quanto já entrou, adiantamento (sinal — quanto da entrada já foi pago), quanto falta receber e o que está vencido; cada parcela tem forma de pagamento (editável na hora), data de pagamento e botão de estorno. O cronograma nasce com a forma escolhida para todas as parcelas. Lançamentos avulsos também registram a forma de pagamento.
- 🟡 **Compras com os campos obrigatórios**: fornecedor, forma de pagamento e vencimento passam a ser obrigatórios — compra sem fornecedor não salva mais. Número da nota fiscal e foto da NF (upload para o bucket `project-files`, exibida por link assinado). O cartão da compra mostra forma, situação (pago / a pagar / vencido) e a NF.
- 🟡 **Configurações (`/app/configuracoes`)**: dados da empresa (nome, razão social, CNPJ, endereço, telefone, e-mail) usados nas propostas e contratos, e modelo de contrato enviado pela empresa. O modelo usa marcadores `{{...}}` (ex.: `{{cliente_nome}}`, `{{valor}}`, `{{prazo_dias}}`) substituídos pelos dados do cliente/projeto na hora de gerar o contrato; sem modelo ativo, continua o texto padrão. Um botão opcional usa a IA de texto Groq para mapear um modelo em linguagem livre para os marcadores — o caminho principal não depende da IA. Só o dono altera os dados da empresa.
- ⏸️ **Projetista em pausa**: o 3D saiu do menu e da tela (código mantido — `public/projetista.html` e o iframe voltam com uma flag). Ficam a importação do projeto feito em outra ferramenta (arquivo guardado no bucket e ligado ao projeto) e a calculadora de custos com os acabamentos e parâmetros da empresa. Integração via API com a ferramenta do nicho fica para depois.
- 🟡 **Telas mais limpas**: Painel sem o subtítulo redundante e sem o link duplicado para o funil; cartões de Clientes sem a linha "Criado em"; Fornecedores sem o "prazo não informado".
- 🟡 **Migration `supabase/0010_gestao_foco.sql`**: só aditiva e idempotente — `data` e `forma` em `v_fluxo`, `forma` em `payments` e `purchase_orders`, `nf_foto` em `purchase_orders`, dados da empresa em `orgs`, tabela nova `contract_templates`. **Ainda não aplicada no Supabase** — rodar no SQL Editor antes de usar os campos novos em produção; sem ela, o Painel volta a mostrar o erro da coluna `data`.

## Importação inteligente — o projeto de fora vira informação útil (🟡 esta entrega)
Decisão do usuário (5 dez 2026): o arquivo nativo do Promob (.promob) e do SketchUp (.skp) é fechado e nenhum sistema o lê direto — o intercâmbio real é por exportação. O Plana já tinha um importador de CSV enterrado na aba de Orçamento; esta entrega vira isso numa etapa estruturada dentro do projeto.
- 🟡 **Cadastro de materiais (`/app/gestao/materiais`)**: material (nome, tipo: chapa/ferragem/fita/outros, espessura) + preço por fornecedor. O preço médio é a média dos preços cadastrados; a tela mostra também a última compra do item (memória de preços). Sem preço cadastrado, o material aparece como "sem preço" — nada é inventado.
- 🟡 **Etapa "Importar projeto" na página do projeto**: subir o arquivo → o sistema detecta o tipo (XML do Promob, CSV do OpenCutList, ou .promob/.skp que entram só como anexo, com a orientação de como exportar o arquivo legível) → lê as peças (nome, quantidade, medidas, material, cor, bordas) → mostra a prévia do que entendeu antes de confirmar.
- 🟡 **Conciliação inteligente**: cada material importado é casado com um material cadastrado — primeiro pelo mapeamento guardado de importações anteriores, depois por nome normalizado + espessura; quando não há certeza, o sistema sugere o mais próximo e pede confirmação, e guarda o mapeamento. Opcional: botão "Sugerir com IA (Groq)" para nomes desconhecidos — o caminho principal é determinístico e não depende dela.
- 🟡 **Tradução em informações úteis**: depois de confirmada, a importação gera lista de peças, necessidade de material (chapas, metros de fita, ferragens), custo calculado com os preços reais, plano de corte (reaproveitando `src/lib/cutting.ts`) e, a um clique, a proposta e a lista de compras — sem redigitar nada. Materiais sem preço ficam sinalizados.
- 🟡 **Migration `supabase/0011_materiais.sql`**: só aditiva e idempotente — tabelas novas `materials`, `material_prices`, `material_mappings` e colunas `imports.kind/data`, `parts.material_id/unit_cost`, `purchase_orders.import_id`. **Ainda não aplicada no Supabase** — sem ela, o cálculo usa os preços de exemplo e avisa na tela; com ela, usa os preços reais.
- 💡 **Para depois**: integração direta via API com a ferramenta do nicho, quando houver.

## Listas organizadas + leitura de nota fiscal (🟡 esta entrega)
- 🟡 **Listas verticais (causa raiz)**: a classe `.cards` nunca existiu no `globals.css` e o cartão era um `<a>` inline — por isso os cartões de Clientes ficavam lado a lado e cortados na horizontal. Agora `.cards` é uma coluna flex de largura total e o cartão é um bloco flex. Vale para Clientes, Fornecedores, Compras, Financeiro, Projetos e Equipe.
- 🟡 **Filtro como seletor, não fileira de chips**: o canal em Clientes virou um `<select>` ("Todos (2)", "Instagram (1)", "Indicação (1)"…) com a contagem; o mesmo padrão vale para o status em Compras e para a aba no Financeiro.
- 🟡 **Materiais em lista vertical**: a tabela antiga rolava na horizontal no celular — agora é um item por linha (nome, tipo, preço médio, menor preço, última compra).
- 🟡 **Ler nota fiscal (Compras e Materiais → "Ler nota fiscal")**: subir a NF em PDF ou foto → revisar → confirmar; só grava depois da confirmação. PDF com camada de texto é lido de forma determinística (`src/lib/nf/parse.ts`, pdf-parse — sem IA, sem chave); foto usa a visão do Groq (`qwen/qwen3.8-27b`, `GROQ_VISION_MODEL`) e sem `GROQ_API_KEY` a tela explica que precisa da chave gratuita. PDF escaneado (sem texto) pede a foto da NF — o servidor não rasteriza PDF.
- 🟡 **O que a leitura grava**: fornecedor (casa por CNPJ/nome ou cadastra), itens casados com o cadastro pelo mapeamento guardado + nome normalizado/espessura, preço por fornecedor com `source='nf'` (o preço médio passa a refletir o que foi pago de fato), uma compra por item com a NF, e o mapeamento guardado para as próximas NFs. Item sem correspondente é criado automaticamente (`materials.origin='nf'`, para revisão posterior) — nunca trava a importação. Nada é inventado: o que não foi lido com confiança vem como campo para confirmar na revisão.
- 🟡 **Migration `supabase/0012_nf.sql`**: só aditiva e idempotente — coluna `materials.origin` (`manual`/`nf`/`importacao`). **Ainda não aplicada no Supabase** — sem ela a leitura funciona, mas os materiais criados da NF não ficam marcados para revisão.

## Fase 2: Projetista e renderização (⏸️ em pausa desde 5 dez 2026)
**Pausa decidida pelo usuário (5 dez 2026): o Projetista é ambicioso demais para a plataforma agora — o nicho já usa Promob, SketchUp e outras ferramentas.** O 3D saiu do menu e da tela (nada apagado: `public/projetista.html` e o iframe voltam ligando a flag `PROJETISTA_PAUSADO` em `src/app/app/projetista/page.tsx`). Ficam a importação do projeto feito em outra ferramenta (arquivo guardado no bucket `project-files` e ligado ao projeto, registrado em `imports`) e a calculadora de custos com acabamentos e parâmetros da empresa. O usuário vai descobrir qual ferramenta o amigo dele usa e avaliar integração via API mais adiante.
Visão original: o Projetista é uma das principais funcionalidades da plataforma — **a calculadora de custos e o cérebro do projeto**. Não é só um desenho 3D: é de onde sai o preço certo, a lista de peças, o plano de corte e a proposta.
O 3D já existia (módulos, peças, corte e preço dentro do iframe, com render por IA). O que faltava: os custos eram valores de exemplo fixos, iguais para todas as empresas, e as peças só existiam dentro do iframe — a plataforma não as via.
1. 🟡 **Várias peças por projeto, com ambiente**: cada módulo tem um ambiente (Cozinha, Quarto, Banheiro, Sala, ...) e a lista de peças do projeto vive na plataforma (`parts`), agrupada por ambiente — não só dentro do 3D. O desenho continua sendo um por projeto (`designs.project_id` único), e ele já contém N módulos; a lista de peças é o que virou de primeira classe.
2. 🟡 **Calculadora de custos por peça e total do projeto**: painel "Peças e custos do projeto" na tela do Projetista — custo de material por peça (área × R$/m² do acabamento), chapas, ferragens, fita de borda, mão de obra, custo direto, impostos, RT, vendedor, margem e preço final. Os totais vêm do instantâneo calculado pelo 3D ao enviar as peças; chapas, fita e mão de obra também são recalculadas na plataforma.
3. 🟡 **Catálogo de cores e acabamentos por empresa**: acabamentos (nome, R$/m², tipo: melamina, amadeirado ou laca/PU) editáveis na tela do Projetista e salvos por empresa (tabela `projetista_settings`, migration `supabase/0009_projetista.sql`, aplicada no Supabase em 4 dez 2026, versão 20261205025806). O 3D passa a usar esses valores em vez dos exemplos fixos.
4. 🟡 **Parâmetros de custo editáveis**: espessura, fita de borda, mão de obra por peça, instalação por módulo, margem, RT, impostos e vendedor — na mesma tela, salvos por empresa. Os preços de ferragens seguem os kits padrão/premium do 3D por enquanto.
5. 🟡 **Peças alimentando corte e compras**: as peças enviadas pelo 3D já iam para `parts` + `cutting_plans` e as chapas para Compras ("Gerar chapas do plano de corte"); agora o painel da plataforma mostra essa lista com custos, e a última proposta gerada aparece junto. O orçamento continua sendo gerado pelo 3D (`quotes`, status "enviada") e refletindo no valor do projeto.
6. 🟡 **Foto do ambiente**: upload da foto do cômodo do cliente na tela do Projetista (bucket `project-files`, privado — exibição por link assinado), marcação da parede/área com um clique na foto e simulação da peça na foto pelo render por IA (`/api/ai/render`, com a foto como entrada). O prompt da simulação é montado com os módulos e materiais do ambiente e os acabamentos da empresa; a foto fica salva no projeto em `designs.data.ambiente` (sem tabela nova) e cada simulação é registrada em `ai_jobs` (com `input_path` apontando para a foto). O resultado aparece ao lado da foto original, com o histórico de simulações do projeto. Sem mudança de schema — nenhuma migration nesta entrega.
7. 💡 **Ferramentas estilo SketchUp**: duplicar e replicar (matriz), espelhar, alinhar com encaixe (snap), agrupar em módulo reutilizável, cotas, desfazer/refazer, copiar peça entre projetos
8. 💡 Biblioteca de módulos prontos (balcão, torre, gaveteiro) com regras de ferragem
9. 💡 Peças do desenho alimentando automaticamente lista de peças, plano de corte e compras
10. 💡 Preços de ferragens por item editáveis por empresa (hoje só os kits padrão/premium)
11. 💡 **Área de Marketing (proposta futura)**: gerador de links com UTM para bio do Instagram, campanhas etc. — o usuário monta o destino, escolhe canal/campanha e o sistema gera o link com `utm_source`/`utm_medium`/`utm_campaign` pronto para copiar; esses UTMs alimentam o estudo de canais.
12. 🟡 **IA de imagem consertada (esta entrega)** — a simulação por IA tinha parado: a Cloudflare descontinuou em 20/11/2026 todos os modelos que o Plana usava (`dreamshaper-8-lcm`, `stable-diffusion-xl-base-1.0`, `stable-diffusion-xl-lightning`, `stable-diffusion-v1-5-inpainting` — todos devolvem HTTP 410, erro 5028) e o código só tratava 404/403 como "tentar o próximo modelo", então desistia no primeiro. Correção: 410/"deprecated" agora conta como modelo indisponível e a lista padrão passou a ser os substitutos oficiais da Cloudflare, FLUX.2 klein (`@cf/black-forest-labs/flux-2-klein-9b` e `-4b`, img2img por multipart com `input_image_0`). Inpainting com máscara não tem mais modelo na Cloudflare — a rota devolve erro claro em vez de ignorar a máscara. **Fallback**: se a Cloudflare falhar em todos os modelos, a rota tenta o Pollinations (modelo `kontext`, via `gen.pollinations.ai`, só quando `POLLINATIONS_API_KEY` está definida — a chave é gratuita, em enter.pollinations.ai). **Verificado em 05/12/2026: o Pollinations gratuito sem chave NÃO serve para img2img** — o modelo gratuito ignora a imagem de entrada e o `kontext` exige chave. Por isso o fallback gratuito de verdade é o **Render realista** (sem IA, no navegador): ganhou controle de exposição e download em JPG e PNG. Quando a IA falha, a tela diz o que aconteceu e manda usar o Render realista — nunca falha em silêncio. Troca de modelos sem mexer no código: `CF_IMG2IMG_MODELS` (lista separada por vírgula).
13. 🟡 **Projetista avulso (esta entrega)** — o Projetista não exige mais projeto: abre direto do menu, desenha à vontade e o desenho fica guardado neste aparelho (localStorage) até ser vinculado a um projeto existente ou virar um projeto novo (com cliente ou sem). Peças, custos, foto do ambiente e proposta só entram depois de vincular. O Render realista também funciona no modo avulso.
14. 🟡 **Projeto independente (esta entrega)** — dá para criar projeto sem cliente (ex.: peças de pronta entrega): `projects.contact_id` já aceitava nulo no banco, só a tela exigia cliente. Novo projeto tem a opção "Sem cliente", e o cliente pode ser vinculado depois, na ficha do projeto. Fluxo principal continua sendo: cadastrar cliente → gerar projetos para ele → o projeto segue as etapas. O funil continua existindo — só não é mais obrigatório para abrir o Projetista.
15. 🟡 **Tela do projeto mais limpa (esta entrega)** — a faixa de etapas (Lead → Pós-venda) aparecia duas vezes seguidas: uma em `projetos/[id]/page.tsx` e outra dentro de `Project.tsx`. A cópia da página foi removida; ficou só a de dentro do `Project.tsx`, junto do cartão de próximo passo. O seletor de etapa no cabeçalho continua (é o controle de mudança de etapa).

## Fase 3: Ciclo completo do cliente (💡)
**Pré-venda**
- 🟡 Captação: origem do cliente rastreada por canal + UTM + indicação (feito nesta entrega — ver "Canais de origem e indicação" acima)
- Captação: formulário público e link de WhatsApp que criam o lead
- Qualificação (score), agenda de visitas técnicas e lembretes
- 💡 **Follow-up de propostas paradas (PRÓXIMO — maior retorno)**: proposta enviada sem resposta em 3, 7 e 15 dias gera lembrete na tela Hoje e no WhatsApp do vendedor, com o próximo passo e o link da proposta. Numa venda de ticket alto e ciclo longo, proposta parada é o maior vazamento de receita do funil — antes de construir qualquer coisa nova, fechar esse vazamento. *Proposta, não implementada nesta entrega.*
- ⏸️ **Qual canal traz o melhor cliente — adiado para depois** (decisão do usuário, 4 dez 2026; fica para depois do Projetista): com o canal registrado, cruzar canal × taxa de aprovação × ticket médio — para decidir onde investir (Instagram, indicação, arquiteto).

**Entrega e pós-venda**
- 💡 **Checklist de entrega e garantia (DEPOIS — segunda prioridade)**: checklist de instalação com fotos, termo de entrega e aceite por link, garantia e chamados de assistência (abertura pelo cliente por link, prazo, custo). É o que protege a margem depois da venda e gera a próxima indicação. *Proposta, não implementada nesta entrega.*
- Pesquisa de satisfação (NPS) e pedido de indicação após a entrega
- Manutenção programada e campanhas de recompra por ambiente

## Fase 4: Operação e financeiro avançado (💡)
- Estoque de chapas e ferragens com saldo, mínimo e sobras (retalhos reaproveitáveis)
- Agenda de equipe (produção e instalação) com capacidade por semana
- Ordens de produção e custo real por hora por etapa
- Cobrança por Pix/boleto com lembretes automáticos (WhatsApp e e-mail)
- Conciliação bancária (importar OFX) e DRE mensal com impostos
- Compras: cotação com 2-3 fornecedores e pedido de compra em PDF
- Metas e comparativo mês a mês

## Fase 5: Plataforma e robustez (💡)
- Permissões finas por papel (hoje `payments` e `purchase_orders` são legíveis por qualquer membro)
- Auditoria (quem alterou o quê) e backup/exportação completa
- PWA para uso no celular na obra (visita técnica offline)
- Webhooks/API e multi-loja
- Testes automatizados e CI

## Bem mais adiante (só no roadmap — não implementar agora)
- Controles de login: reforçar o acesso (ex.: verificação em duas etapas, sessões ativas, bloqueio após tentativas)
- "Esqueci minha senha": recuperação de senha por e-mail, com link de redefinição
- Painel admin para gerir usuários: ver usuários da empresa, convidar, mudar papel e remover acesso

---

## Dívida técnica (resolver cedo)
1. `typescript.ignoreBuildErrors` e `eslint.ignoreDuringBuilds` seguem ligados. Isso já escondeu dois erros reais de import: `src/lib/rbac.ts` inexistente (PR #7, build da Vercel falhou) e `brl` importado de `@/lib/gestao`, onde não existe (quebrou Compras no navegador, com o build passando). Rodar `npx tsc --noEmit` localmente, corrigir e **desligar**
2. Vercel Hobby é para uso não comercial: migrar para Pro antes de operar com clientes reais
3. Funções `SECURITY DEFINER` expostas ao `anon` (esperado só para os links por token: `get_proposal`, `approve_proposal`, `get_contract`, `sign_contract`, `get_invite`). Revogar `EXECUTE` de `anon` em `create_org`, `is_member`, `is_owner` e `accept_invite`; fixar `search_path` em `ping`
4. Ativar "Leaked password protection" no Supabase (Authentication)
5. Recriar `CF_API_TOKEN` na Vercel como variável **Sensitive** e marcar as variáveis também para Preview
6. Indicadores da Fase 1 são calculados no navegador: com milhares de registros, mover para funções/views SQL
7. ✅ Duas versões de `useOrg` e do menu (`Nav`) convivem; unificar e incluir o link "Gestão" no menu principal — resolvido na Fase UX (menu único em `src/app/app/layout.tsx`, `Nav.tsx` desativado, `useGestaoOrg` delega para o `OrgCtx`); as abas duplicadas `GestaoTabs` foram desativadas nesta entrega, deixando o menu lateral como navegação única
8. ✅ Taxonomia de papéis: a página de Equipe usava `"owner"`/`"comercial"`, que não existem no banco — resolvido nesta entrega (`src/lib/rbac.ts` com papéis canônicos `dono`/`vendedor`/… e normalização dos aliases antigos)
9. ✅ Campos de cliente/fornecedor: as páginas da Gestão usavam `origem`/`note`, colunas que nunca existiram no banco — resolvido nesta entrega (uso de `source`/`notes`, os campos reais de `contacts`/`suppliers`)
