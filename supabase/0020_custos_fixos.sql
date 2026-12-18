-- 0020 — custos fixos mensais + v_fluxo sem inventar vencimento.
--
-- NÃO RODE NADA AQUI PELO APP: aplicar no SQL Editor do Supabase
-- (ou pela Management API). O código funciona SEM esta migration:
-- sem ela, os custos fixos mostram um aviso e o resto do Financeiro
-- continua igual; com ela, os custos fixos passam a valer e as
-- compras sem vencimento passam a aparecer como "sem vencimento".
--
-- 1. custos_fixos: o template do custo fixo mensal (energia, internet,
--    aluguel...). A ocorrência de cada mês é calculada no código
--    (src/lib/custos-fixos.ts) a partir do dia do vencimento — nada de
--    gerar 12 linhas por ano no banco. Pagar uma ocorrência grava uma
--    fin_entries com custo_fixo_id (abaixo), e a ocorrência some do
--    "a pagar" sem contar duas vezes.
-- 2. fin_entries.custo_fixo_id: liga o pagamento à ocorrência que ele
--    quitou (resiste a renomear o custo; sem ele, o código casa por
--    nome + vencimento). O avulso comum continua com custo_fixo_id null.
-- 3. v_fluxo: o vencimento da compra passa a ser o venc_pagto REAL
--    (pode ser null). Antes, a view fazia coalesce(venc_pagto, prazo,
--    created_at::date): uma compra vinda de NF sem vencimento herdava
--    a data de criação como se fosse o vencimento (achado do teste do
--    PR #47: NF 123456 sem vencimento aparecia como "vence em
--    07/12/2026", a data de criação). A coluna `data` mantém o
--    fallback só para ordenação/exibição no livro-razão — o que muda
--    é o vencimento usado nas contas de atraso, período e previsão.
--    Nenhum dado é reescrito ou apagado: as compras antigas sem
--    vencimento continuam sem vencimento e passam a aparecer no grupo
--    "Sem vencimento" do Financeiro, com o vencimento editável em Compras.

-- ---- 1. custos fixos ----
create table if not exists custos_fixos(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  nome text not null,
  valor numeric not null check (valor >= 0),
  categoria text,
  dia_vencimento int not null check (dia_vencimento between 1 and 31),
  data_inicio date not null default current_date,
  ativo boolean not null default true,
  created_at timestamptz default now());
create index if not exists custos_fixos_org_idx on custos_fixos(org_id, ativo, data_inicio);
alter table custos_fixos enable row level security;
drop policy if exists custos_fixos_rw on custos_fixos;
-- Mesmo padrão dos lançamentos financeiros (fin_entries, 0007): só o
-- dono vê e altera os custos fixos da empresa.
create policy custos_fixos_rw on custos_fixos for all using (is_owner(org_id)) with check (is_owner(org_id));

-- ---- 2. ligação do pagamento com a ocorrência ----
alter table fin_entries add column if not exists custo_fixo_id uuid references custos_fixos on delete set null;
create index if not exists fin_entries_custo_fixo_idx on fin_entries(custo_fixo_id);

-- ---- 3. v_fluxo sem inventar vencimento ----
-- CREATE OR REPLACE VIEW não aceita trocar o tipo/ordem das colunas no
-- meio da lista (o Postgres interpreta como renomeação — erro 42P16,
-- mesmo motivo da 0010); por isso a view é derrubada antes de recriada.
drop view if exists v_fluxo;
create or replace view v_fluxo with (security_invoker = true) as
  select p.org_id, 'recebimento'::text as origem, p.id, 'entrada'::text as kind, coalesce(p.descricao,'Recebimento') as descricao, 'Projetos'::text as categoria,
    coalesce(p.valor,0) as valor, p.vencimento, case when p.status='pago' then coalesce(p.pago_em, p.created_at) end as pago_em,
    coalesce((case when p.status='pago' then coalesce(p.pago_em, p.created_at) end)::date, p.vencimento) as data,
    p.forma, p.project_id, null::uuid as contact_id, null::uuid as supplier_id from payments p
  union all
  select f.org_id, 'lancamento', f.id, f.kind, f.descricao, coalesce(f.categoria,'Outros'), f.valor, f.vencimento, f.pago_em,
    coalesce(f.pago_em::date, f.vencimento) as data,
    f.forma, f.project_id, f.contact_id, f.supplier_id from fin_entries f
  union all
  select o.org_id, 'compra', o.id, 'saida', coalesce(o.item,'Compra'), coalesce(o.categoria,'Materiais'), o.custo, o.venc_pagto, o.pago_em,
    coalesce(o.pago_em::date, o.venc_pagto, o.prazo, o.created_at::date) as data,
    o.forma, o.project_id, null::uuid, o.supplier_id from purchase_orders o where o.custo is not null;
revoke all on v_fluxo from anon;
grant select on v_fluxo to authenticated;
