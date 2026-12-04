-- 0007_gestao.sql: módulo de gestão (fornecedores, histórico/CRM, financeiro, compras avulsas)
-- Só aditivo: não remove nem renomeia nada existente. Seguro para rodar mais de uma vez.

create table if not exists suppliers(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null, doc text, category text, contact_name text, phone text, email text, city text,
  cond_pagto text, notes text, ativo boolean not null default true, created_at timestamptz default now());
create unique index if not exists suppliers_org_name_uq on suppliers(org_id, lower(name));
create index if not exists suppliers_org_idx on suppliers(org_id);

create table if not exists interactions(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  contact_id uuid references contacts on delete cascade,
  supplier_id uuid references suppliers on delete cascade,
  project_id uuid references projects on delete set null,
  kind text not null default 'nota', body text not null,
  created_by uuid default auth.uid(), created_at timestamptz default now(),
  constraint interactions_alvo check (contact_id is not null or supplier_id is not null));
create index if not exists interactions_contact_idx on interactions(contact_id, created_at desc);
create index if not exists interactions_supplier_idx on interactions(supplier_id, created_at desc);
create index if not exists interactions_org_idx on interactions(org_id);
create index if not exists interactions_project_idx on interactions(project_id);

create table if not exists fin_entries(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  kind text not null check (kind in ('entrada','saida')),
  categoria text, descricao text not null, valor numeric not null check (valor >= 0),
  vencimento date not null default current_date, pago_em timestamptz, forma text,
  project_id uuid references projects on delete set null,
  contact_id uuid references contacts on delete set null,
  supplier_id uuid references suppliers on delete set null,
  created_at timestamptz default now());
create index if not exists fin_entries_org_venc_idx on fin_entries(org_id, vencimento);
create index if not exists fin_entries_project_idx on fin_entries(project_id);
create index if not exists fin_entries_supplier_idx on fin_entries(supplier_id);
create index if not exists fin_entries_contact_idx on fin_entries(contact_id);

alter table contacts add column if not exists doc text, add column if not exists endereco text, add column if not exists cidade text, add column if not exists aniversario date;

-- compras avulsas (estoque / despesas da oficina) e controle de pagamento ao fornecedor
alter table purchase_orders alter column project_id drop not null;
alter table purchase_orders add column if not exists supplier_id uuid references suppliers on delete set null, add column if not exists categoria text, add column if not exists venc_pagto date, add column if not exists pago_em timestamptz, add column if not exists nf text;
create index if not exists purchase_orders_supplier_idx on purchase_orders(supplier_id);
create index if not exists purchase_orders_project_idx on purchase_orders(project_id);
create index if not exists projects_contact_idx on projects(contact_id);

do $$ declare t text; begin foreach t in array array['suppliers','interactions'] loop
  execute format('alter table %I enable row level security', t);
  execute format('drop policy if exists %I on %I', t||'_rw', t);
  execute format('create policy %I on %I for all using (is_member(org_id)) with check (is_member(org_id))', t||'_rw', t);
end loop; end $$;
-- lançamentos financeiros (aluguel, retiradas, impostos…) só o dono vê e altera
alter table fin_entries enable row level security;
drop policy if exists fin_entries_rw on fin_entries;
create policy fin_entries_rw on fin_entries for all using (is_owner(org_id)) with check (is_owner(org_id));

-- fornecedores a partir do texto livre que já existia em purchase_orders.fornecedor
insert into suppliers(org_id, name)
select distinct on (org_id, lower(btrim(fornecedor))) org_id, btrim(fornecedor) from purchase_orders where nullif(btrim(fornecedor),'') is not null
on conflict do nothing;
update purchase_orders p set supplier_id = s.id from suppliers s
 where p.supplier_id is null and s.org_id = p.org_id and lower(s.name) = lower(btrim(p.fornecedor));

-- fluxo de caixa unificado: recebimentos de projetos + lançamentos avulsos + compras. Respeita o RLS de quem consulta.
create or replace view v_fluxo with (security_invoker = true) as
  select p.org_id, 'recebimento'::text as origem, p.id, 'entrada'::text as kind, coalesce(p.descricao,'Recebimento') as descricao, 'Projetos'::text as categoria,
    coalesce(p.valor,0) as valor, p.vencimento, case when p.status='pago' then coalesce(p.pago_em, p.created_at) end as pago_em,
    p.project_id, null::uuid as contact_id, null::uuid as supplier_id from payments p
  union all
  select f.org_id, 'lancamento', f.id, f.kind, f.descricao, coalesce(f.categoria,'Outros'), f.valor, f.vencimento, f.pago_em, f.project_id, f.contact_id, f.supplier_id from fin_entries f
  union all
  select o.org_id, 'compra', o.id, 'saida', coalesce(o.item,'Compra'), coalesce(o.categoria,'Materiais'), o.custo, coalesce(o.venc_pagto, o.prazo, o.created_at::date), o.pago_em, o.project_id, null::uuid, o.supplier_id from purchase_orders o where o.custo is not null;
revoke all on v_fluxo from anon;
grant select on v_fluxo to authenticated;
