-- 0016_entrega_planejada.sql: data de entrega planejada do projeto
-- Só aditivo e idempotente. NÃO aplicar no Supabase por aqui — deixar só o
-- arquivo no repo e aplicar no SQL Editor; o app funciona sem a coluna e
-- passa a gravar/exibir a data planejada quando ela existir.
--
-- Por que existe: o projeto já tinha `due_date` (entrega DESEJADA, a data
-- que o cliente pediu na criação). A entrega PLANEJADA é outra coisa: o
-- compromisso da marcenaria, definido por ela — e é a planejada que
-- alimenta o sinalizador de prazo (no prazo / em alerta / em atraso).
-- Sem a coluna, o formulário de novo projeto tenta gravar com a data e,
-- se o banco recusar, grava sem ela — a criação do projeto nunca trava
-- por causa disso. Na página do projeto, sem a coluna a edição mostra o
-- aviso de que a migration ainda não foi aplicada. Sem planejada, o
-- sinalizador usa a desejada e a tela diz que é a data do cliente.

alter table public.projects add column if not exists delivery_date date;
comment on column public.projects.delivery_date is
  'Data de entrega planejada (compromisso da marcenaria). Diferente de due_date, que é a entrega desejada pelo cliente.';
create index if not exists projects_org_delivery_idx on public.projects(org_id, delivery_date);
