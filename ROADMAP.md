# PLANA: Roadmap

Objetivo: uma plataforma completa para marcenaria de planejados, do primeiro contato do cliente até a entrega, o recebimento total e o pós-venda.

Legenda: ✅ pronto e no ar · 🟡 pronto nesta entrega (precisa de deploy) · 🔜 próximo · 💡 planejado

---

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

## Fase 2: Projetista e renderização (🔜 próximo)
Pedido: escolher cores, simular a peça no ambiente do cliente, várias peças por projeto, ferramentas estilo SketchUp.
Hoje `designs.project_id` é **UNIQUE** (um desenho por projeto). Isto precisa mudar primeiro.
1. 🔜 **Várias peças por projeto**: trocar o desenho único por uma lista de peças (ambiente, módulo, cor, medidas), com total e custo por peça refletindo no orçamento
2. 🔜 **Cores e acabamentos**: paleta/catálogo por org (MDF, laca, vidro, puxadores), aplicado por peça e por face; o render usa a escolha
3. 🔜 **Foto do ambiente**: upload (bucket `project-files`), marcação da parede/área e simulação da peça na foto (render por IA com a foto de entrada, que o `/api/ai/render` já aceita como `input_path`)
4. 🔜 **Ferramentas estilo SketchUp**: duplicar e replicar (matriz), espelhar, alinhar com encaixe (snap), agrupar em módulo reutilizável, cotas, desfazer/refazer, copiar peça entre projetos
5. 💡 Biblioteca de módulos prontos (balcão, torre, gaveteiro) com regras de ferragem
6. 💡 Peças do desenho alimentando automaticamente lista de peças, plano de corte e compras

## Fase 3: Ciclo completo do cliente (💡)
**Pré-venda**
- Captação: formulário público e link de WhatsApp que criam o lead; origem rastreada
- Qualificação (score), agenda de visitas técnicas e lembretes
- Follow-up automático de propostas paradas (3, 7, 15 dias)

**Entrega e pós-venda**
- Checklist de instalação com fotos; termo de entrega e aceite por link (assinatura)
- Garantia e **chamados de assistência** (abertura pelo cliente por link, prazo, custo)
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

---

## Dívida técnica (resolver cedo)
1. `typescript.ignoreBuildErrors` e `eslint.ignoreDuringBuilds` seguem ligados. Isso já escondeu um erro real de import. Rodar `npx tsc --noEmit` localmente, corrigir e **desligar**
2. Vercel Hobby é para uso não comercial: migrar para Pro antes de operar com clientes reais
3. Funções `SECURITY DEFINER` expostas ao `anon` (esperado só para os links por token: `get_proposal`, `approve_proposal`, `get_contract`, `sign_contract`, `get_invite`). Revogar `EXECUTE` de `anon` em `create_org`, `is_member`, `is_owner` e `accept_invite`; fixar `search_path` em `ping`
4. Ativar "Leaked password protection" no Supabase (Authentication)
5. Recriar `CF_API_TOKEN` na Vercel como variável **Sensitive** e marcar as variáveis também para Preview
6. Indicadores da Fase 1 são calculados no navegador: com milhares de registros, mover para funções/views SQL
7. ✅ Duas versões de `useOrg` e do menu (`Nav`) convivem; unificar e incluir o link "Gestão" no menu principal — resolvido na Fase UX (menu único em `src/app/app/layout.tsx`, `GestaoTabs` só com as abas da Gestão, `Nav.tsx` desativado, `useGestaoOrg` delega para o `OrgCtx`)
