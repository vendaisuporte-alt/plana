alter table orgs add column hora_custo numeric default 0;
alter table memberships add column email text;
create function is_owner(o uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from memberships where org_id=o and user_id=auth.uid() and role='dono') $$;
create policy orgs_u on orgs for update using (is_owner(id)) with check (is_owner(id));
create policy mem_d on memberships for delete using (is_owner(org_id) and user_id<>auth.uid());
create or replace function create_org(n text) returns uuid language plpgsql security definer set search_path=public as
$$ declare o uuid; begin insert into orgs(name) values(n) returning id into o;
   insert into memberships(org_id,user_id,role,email) values(o,auth.uid(),'dono',auth.jwt()->>'email'); return o; end $$;

create table invites(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  email text not null, role text not null default 'vendedor' check (role in ('dono','vendedor','projetista','producao','montador')),
  token uuid not null default gen_random_uuid() unique, accepted_at timestamptz, created_at timestamptz default now());
alter table invites enable row level security;
create policy inv_owner on invites for all using (is_owner(org_id)) with check (is_owner(org_id));
create function get_invite(t uuid) returns jsonb language sql stable security definer set search_path=public as
$$ select jsonb_build_object('org',o.name,'email',i.email,'role',i.role,'accepted',i.accepted_at is not null)
   from invites i join orgs o on o.id=i.org_id where i.token=t $$;
-- O convite só vale para o e-mail convidado (conferido no JWT do usuário logado).
create function accept_invite(t uuid) returns boolean language plpgsql security definer set search_path=public as $$
declare i invites; begin
  select * into i from invites where token=t and accepted_at is null; if not found then return false; end if;
  if lower(i.email)<>lower(coalesce(auth.jwt()->>'email','')) then return false; end if;
  insert into memberships(org_id,user_id,role,email) values(i.org_id,auth.uid(),i.role,i.email) on conflict (org_id,user_id) do nothing;
  update invites set accepted_at=now() where id=i.id; return true; end $$;
grant execute on function get_invite(uuid) to anon, authenticated;
grant execute on function accept_invite(uuid) to authenticated;
