-- 0010_gestao_foco.sql: rodada de gestão (Painel, Financeiro, Compras, Configurações)
-- Só aditivo: não remove nem renomeia nada existente. Seguro para rodar mais de uma vez.
--
-- 1. v_fluxo ganha a coluna `data` (data de caixa unificada: pago_em quando
--    pago, vencimento quando a vencer) e `forma` (forma de pagamento). A tela
--    do Painel ordenava por "data" e a view não tinha essa coluna — era o erro
--    vermelho "column v_fluxo.data does not exist".
-- 2. payments e purchase_orders ganham `forma` (Pix, Boleto, Cartão, Dinheiro,
--    Transferência, Cheque). fin_entries já tinha `forma` desde a 0007.
-- 3. purchase_orders ganha `nf_foto` (caminho da foto da NF no bucket
--    project-files). O número da NF já existia (coluna `nf`, da 0007).
-- 4. orgs ganha os dados da empresa usados em Configurações e no contrato.
-- 5. contract_templates: modelos de contrato enviados pela empresa; o ativo
--    é usado para gerar o contrato do cliente, com {{marcadores}}.
-- NÃO RODE NADA AQUI PELO APP: aplicar no SQL Editor do Supabase.

-- ---- 1. forma de pagamento e foto da NF ----
alter table payments add column if not exists forma text;
alter table purchase_orders add column if not exists forma text;
alter table purchase_orders add column if not exists nf_foto text;

-- ---- 2. dados da empresa (Configurações) ----
alter table orgs add column if not exists razao_social text;
alter table orgs add column if not exists cnpj text;
alter table orgs add column if not exists endereco text;
alter table orgs add column if not exists telefone text;
alter table orgs add column if not exists email text;

-- ---- 3. modelos de contrato ----
create table if not exists contract_templates(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null, body text not null default '', file_path text,
  active boolean not null default false,
  created_at timestamptz default now());
create index if not exists contract_templates_org_idx on contract_templates(org_id, created_at desc);
alter table contract_templates enable row level security;
drop policy if exists contract_templates_rw on contract_templates;
create policy contract_templates_rw on contract_templates for all
  using (is_member(org_id)) with check (is_member(org_id));

-- ---- 4. v_fluxo com `data` e `forma` ----
-- CREATE OR REPLACE VIEW não aceita colunas novas no meio da lista
-- (o Postgres interpreta como renomeação — erro 42P16); por isso a view
-- é derrubada antes de ser recriada.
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
  select o.org_id, 'compra', o.id, 'saida', coalesce(o.item,'Compra'), coalesce(o.categoria,'Materiais'), o.custo, coalesce(o.venc_pagto, o.prazo, o.created_at::date), o.pago_em,
    coalesce(o.pago_em::date, o.venc_pagto, o.prazo, o.created_at::date) as data,
    o.forma, o.project_id, null::uuid, o.supplier_id from purchase_orders o where o.custo is not null;
revoke all on v_fluxo from anon;
grant select on v_fluxo to authenticated;
