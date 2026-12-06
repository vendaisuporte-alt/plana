-- 0017_pedido_em.sql: data do pedido em purchase_orders
-- Só aditivo e idempotente. NÃO aplicar no Supabase por aqui — deixar só o
-- arquivo no repo e aplicar no SQL Editor; o app funciona sem a coluna e
-- passa a gravar/exibir a data do pedido quando ela existir.
--
-- Por que existe: o pedido já tinha `prazo` (previsão de entrega) e
-- `recebido_em` (quando chegou), mas não tinha a data em que o pedido
-- foi feito ao fornecedor — sem ela não dá para calcular o prazo médio
-- real de entrega (recebido - pedido). `created_at` não serve: é quando
-- o registro entrou no sistema (na importação de NF, é a data da
-- importação, não a do pedido). A data do pedido é outra coisa e é
-- ela que alimenta a memória de prazos do fornecedor.
--
-- Backfill: para os pedidos antigos, a melhor aproximação disponível é
-- a data de criação do registro. Nas compras vindas de NF, a criação é
-- do dia da importação — que é o dia da NF, ou seja, o dia da compra.

alter table public.purchase_orders add column if not exists pedido_em date;
update public.purchase_orders set pedido_em = created_at::date where pedido_em is null;
comment on column public.purchase_orders.pedido_em is
  'Data em que o pedido foi feito ao fornecedor. Diferente de created_at (quando o registro entrou no sistema) e de prazo (previsão de entrega).';
create index if not exists purchase_orders_supplier_pedido_idx on public.purchase_orders(supplier_id, pedido_em);
