-- 0013_projeto_nome.sql: nome/título opcional do projeto
-- Só aditivo e idempotente. NÃO aplicar no Supabase por aqui — deixar só o
-- arquivo no repo e aplicar no SQL Editor; o app funciona sem a coluna e
-- passa a gravar/exibir o nome quando ela existir.
--
-- Por que existe: o projeto era identificado só por cliente + ambiente
-- (projects.title é o ambiente, ex.: "Cozinha"). O nome opcional
-- (ex.: "Cozinha Planejada — Teste") aparece na lista, no funil e no
-- detalhe do projeto. Sem a coluna, o formulário de novo projeto tenta
-- gravar com o nome e, se o banco recusar, grava sem ele — a criação do
-- projeto nunca trava por causa disso.

alter table public.projects add column if not exists name text;
comment on column public.projects.name is
  'Nome/título opcional do projeto (ex.: "Cozinha Planejada — Teste"). title continua sendo o ambiente.';
create index if not exists projects_org_name_idx on public.projects(org_id, name);
