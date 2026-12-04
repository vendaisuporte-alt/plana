-- Correção do erro "permission denied for table ...".
-- O Supabase deixou de liberar automaticamente as tabelas novas do schema public para a API.
-- Aqui liberamos só para usuários logados (authenticated); o RLS continua separando os dados por empresa.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
-- Funções usadas pelo app e pelas regras de acesso (RLS).
grant execute on function public.is_member(uuid), public.create_org(text), public.ping() to authenticated;
grant execute on function public.ping() to anon;
do $$ begin
  if to_regprocedure('public.is_owner(uuid)') is not null then
    grant execute on function public.is_owner(uuid) to authenticated;
  end if;
end $$;
