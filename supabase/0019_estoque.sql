-- 0019_estoque.sql: Materiais como estoque da empresa
-- Só aditivo e idempotente. NÃO aplicar no Supabase por aqui — deixar só o
-- arquivo no repo e aplicar no SQL Editor; o app funciona sem a tabela e
-- passa a mostrar/controlar o estoque quando ela existir.
--
-- Por que existe: até aqui o cadastro de materiais guardava só preço por
-- fornecedor (migration 0011) — não havia quantidade em estoque. Com esta
-- tabela, Materiais vira o estoque da empresa: cada movimentação registra
-- uma entrada, uma saída ou um ajuste de um material, com origem
-- (NF, compra, projeto, ajuste manual ou estoque inicial) e, quando for o
-- caso, o projeto e o fornecedor. O estoque atual de um material é a soma
-- das movimentações — nunca um campo editado à mão — e o histórico fica
-- registrado para sempre.
--
-- Regras que o código (src/lib/estoque.ts) aplica sobre esta tabela:
-- - entrada soma, saída subtrai; ajuste soma a quantidade com sinal
--   (positiva = acerto para cima, negativa = acerto para baixo).
-- - A baixa para um projeto só acontece pela ação explícita do dono
--   ("Dar baixa no estoque", na aba Compras do projeto) e nunca deixa o
--   estoque negativo em silêncio: o que não tem estoque suficiente fica
--   pendente, listado para comprar.
-- - A entrada de uma NF é idempotente: a mesma NF + mesmo material só
--   entra uma vez (source='nf' + source_id). A baixa de um projeto
--   também: o mesmo projeto + mesmo material só é baixado uma vez
--   (source='projeto' + source_id = project_id) — o índice único abaixo
--   garante isso no banco, e uma segunda baixa vai para o ajuste manual.
-- - Estoque inicial dos materiais existentes é ZERO — nada é inventado:
--   o dono registra a entrada inicial manualmente (source='inicial').
-- - Valor em estoque = quantidade × custo médio ponderado das entradas
--   com custo conhecido. Sem custo conhecido, o valor mostra "—" (nunca
--   R$ 0 inventado).
--
-- Unidade: a movimentação não guarda unidade — vale a unidade do
-- material (materials.unit: chapa, m, m2, un). A quantidade da NF é
-- registrada na unidade do material (CH → chapa, M → m, UN → un).

create table if not exists stock_movements(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  material_id uuid not null references materials on delete cascade,
  supplier_id uuid references suppliers on delete set null,
  project_id uuid references projects on delete set null,
  type text not null check (type in ('entrada', 'saida', 'ajuste')),
  -- Entrada/saída: quantidade positiva (o tipo diz o sentido).
  -- Ajuste: quantidade com sinal (positiva soma, negativa subtrai).
  quantity numeric not null check (quantity <> 0),
  unit_cost numeric check (unit_cost >= 0),
  source text not null check (source in ('nf', 'compra', 'projeto', 'ajuste', 'inicial')),
  source_id text,
  notes text,
  created_at timestamptz default now()
);
create index if not exists stock_movements_org_mat_idx on stock_movements(org_id, material_id, created_at desc);
create index if not exists stock_movements_project_idx on stock_movements(project_id, created_at desc);
-- Idempotência: a mesma origem + mesmo material só entra uma vez.
-- (NF confirmada 2×, baixa do mesmo projeto 2×.) Ajustes manuais e
-- estoque inicial têm source_id nulo e não entram nesta regra.
create unique index if not exists stock_movements_origem_uq
  on stock_movements(org_id, source, source_id, material_id) where source_id is not null;
alter table stock_movements enable row level security;
drop policy if exists stock_movements_rw on stock_movements;
create policy stock_movements_rw on stock_movements for all using (is_member(org_id)) with check (is_member(org_id));
grant select, insert, update, delete on stock_movements to authenticated;

comment on table stock_movements is
  'Movimentações de estoque de materiais: entrada, saída ou ajuste. O estoque atual de um material é a soma das movimentações; o histórico fica registrado com origem, projeto e fornecedor.';
