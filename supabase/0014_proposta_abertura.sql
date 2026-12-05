-- 0014_proposta_abertura.sql: aviso de abertura da proposta + aceite online
-- Só aditivo e idempotente. NÃO aplicar no Supabase por aqui — deixar só o
-- arquivo no repo e aplicar no SQL Editor; o app funciona sem as colunas e
-- passa a registrar/mostrar a abertura quando elas existirem.
--
-- O que já existia: a página pública /p/[token] já tinha o botão de aprovar
-- e a função approve_proposal (migration 0002) já grava o aceite em
-- quotes.data (aprovado_por/aprovado_em) e avança o projeto para Aprovado.
-- O que faltava era saber se o cliente abriu o link. Esta migration:
--  * viewed_at: primeira abertura do link (nunca inventada — null até abrir);
--  * view_count: total de aberturas (cada carregamento da página conta 1,
--    incluindo a prévia do próprio dono da empresa);
--  * register_proposal_view(t): registra a abertura. SECURITY DEFINER porque
--    a página pública é anônima e não pode atualizar quotes direto (RLS).
-- Sem a migration, o registro falha silenciosamente e a tela interna mostra
-- que o aviso ainda não está disponível, em vez de quebrar.

alter table public.quotes add column if not exists viewed_at timestamptz;
alter table public.quotes add column if not exists view_count int not null default 0;
create index if not exists quotes_viewed_idx on public.quotes(org_id, viewed_at);

create or replace function public.register_proposal_view(t uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.quotes
     set view_count = view_count + 1,
         viewed_at = coalesce(viewed_at, now())
   where share_token = t;
end $$;

grant execute on function public.register_proposal_view(uuid) to anon, authenticated;
