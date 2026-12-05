-- 0011_materiais.sql: cadastro de materiais + preço por fornecedor + conciliação de importação
-- Só aditivo: cria tabelas novas e adiciona colunas que não existiam. Seguro para rodar mais de uma vez.
--
-- Por que existe: até aqui os custos do orçamento usavam preços de exemplo fixos
-- (DEFAULT_TABLE em src/lib/pricing.ts). Com estas tabelas, o custo passa a ser
-- calculado com os preços reais: cada material tem preço por fornecedor, preço
-- médio calculado a partir das compras/NFs, e a importação de projeto casa cada
-- material importado com um material cadastrado (material_mappings guarda o
-- mapeamento para as próximas importações).
--
-- Preço médio: média de material_prices do material (preços cadastrados à mão
-- ou vindos de NF/compra). A tela de Materiais mostra também a última compra
-- do item (memória de preços de purchase_orders), sem misturar os dois.

create table if not exists materials(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  name text not null,
  type text not null default 'outros' check (type in ('chapa', 'ferragem', 'fita', 'outros')),
  unit text not null default 'chapa' check (unit in ('chapa', 'm', 'm2', 'un')),
  thickness_mm numeric,
  active boolean not null default true,
  created_at timestamptz default now()
);
create unique index if not exists materials_org_name_uq on materials(org_id, lower(btrim(name)));
create index if not exists materials_org_idx on materials(org_id, type);
alter table materials enable row level security;
drop policy if exists materials_rw on materials;
create policy materials_rw on materials for all using (is_member(org_id)) with check (is_member(org_id));
grant select, insert, update, delete on materials to authenticated;

-- Preço de um material num fornecedor. source: 'manual' (digitado) ou 'nf' (veio de uma NF/compra).
create table if not exists material_prices(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  material_id uuid not null references materials on delete cascade,
  supplier_id uuid references suppliers on delete set null,
  price numeric not null check (price >= 0),
  unit text not null default 'chapa',
  source text not null default 'manual' check (source in ('manual', 'nf')),
  nf text,
  created_at timestamptz default now()
);
create index if not exists material_prices_mat_idx on material_prices(material_id, created_at desc);
alter table material_prices enable row level security;
drop policy if exists material_prices_rw on material_prices;
create policy material_prices_rw on material_prices for all using (is_member(org_id)) with check (is_member(org_id));
grant select, insert, update, delete on material_prices to authenticated;

-- Mapeamento lembrado: nome importado (normalizado) -> material cadastrado.
-- A conciliação automática usa isto antes de sugerir por similaridade, e o
-- usuário pode corrigir o mapeamento na tela de importação.
create table if not exists material_mappings(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  imported_name text not null,
  material_id uuid not null references materials on delete cascade,
  origin text not null default 'manual' check (origin in ('auto', 'manual', 'ia')),
  created_at timestamptz default now()
);
create unique index if not exists material_mappings_org_name_uq on material_mappings(org_id, imported_name);
alter table material_mappings enable row level security;
drop policy if exists material_mappings_rw on material_mappings;
create policy material_mappings_rw on material_mappings for all using (is_member(org_id)) with check (is_member(org_id));
grant select, insert, update, delete on material_mappings to authenticated;

-- Colunas novas nas tabelas da importação (a importação antiga continua válida).
alter table imports add column if not exists kind text;
alter table imports add column if not exists data jsonb;
alter table parts add column if not exists material_id uuid references materials on delete set null;
alter table parts add column if not exists unit_cost numeric;
alter table purchase_orders add column if not exists import_id uuid references imports on delete set null;
