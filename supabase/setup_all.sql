create extension if not exists pgcrypto;
create table orgs(id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz default now());
create table memberships(org_id uuid references orgs on delete cascade, user_id uuid references auth.users on delete cascade,
  role text not null default 'vendedor' check (role in ('dono','vendedor','projetista','producao','montador')), primary key(org_id,user_id));
create function is_member(o uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from memberships where org_id=o and user_id=auth.uid()) $$;
create function create_org(n text) returns uuid language plpgsql security definer set search_path=public as
$$ declare o uuid; begin insert into orgs(name) values(n) returning id into o; insert into memberships values(o,auth.uid(),'dono'); return o; end $$;
create function ping() returns int language sql as 'select 1';

create table contacts(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  kind text default 'lead', name text not null, phone text, email text, source text, score int, notes text, created_at timestamptz default now());
create table projects(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  contact_id uuid references contacts, title text not null, stage text default 'lead', value numeric, due_date date, created_at timestamptz default now());
create table timeline_events(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete cascade, kind text, title text, data jsonb default '{}', created_by uuid default auth.uid(), created_at timestamptz default now());
create table rooms(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete cascade, name text, linear_m numeric, notes text);
create table price_tables(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  name text, data jsonb not null default '{}', active boolean default true);
create table quotes(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete cascade, version int default 1, status text default 'rascunho', total numeric, margin_pct numeric, data jsonb default '{}', created_at timestamptz default now());
create table change_orders(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete cascade, description text, amount numeric, days_impact int default 0, status text default 'pendente', created_at timestamptz default now());
create table imports(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete cascade, source text, filename text, unit text, rows int, warnings jsonb default '[]', created_at timestamptz default now());
create table parts(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete cascade, import_id uuid references imports on delete cascade,
  name text, module text, material text, thickness_mm numeric, length_mm numeric, width_mm numeric, qty int, edges text, raw jsonb);
create table cutting_plans(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete cascade, import_id uuid references imports on delete cascade,
  sheet_w int, sheet_h int, sheets int, utilization numeric, data jsonb, created_at timestamptz default now());
create table ai_jobs(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid references projects on delete set null, kind text, provider text, prompt text, input_path text, output_path text,
  status text default 'running', error text, created_by uuid default auth.uid(), created_at timestamptz default now());
create index on parts(project_id); create index on timeline_events(project_id);

alter table orgs enable row level security; alter table memberships enable row level security;
create policy orgs_r on orgs for select using (is_member(id));
create policy mem_r on memberships for select using (user_id=auth.uid() or is_member(org_id));
do $$ declare t text; begin
 foreach t in array array['contacts','projects','timeline_events','rooms','price_tables','quotes','change_orders','imports','parts','cutting_plans','ai_jobs'] loop
  execute format('alter table %I enable row level security',t);
  execute format('create policy %I on %I for all using (is_member(org_id)) with check (is_member(org_id))',t||'_rw',t);
 end loop; end $$;

insert into storage.buckets(id,name,public) values('project-files','project-files',false) on conflict do nothing;
create policy files_rw on storage.objects for all
  using (bucket_id='project-files' and is_member(((storage.foldername(name))[1])::uuid))
  with check (bucket_id='project-files' and is_member(((storage.foldername(name))[1])::uuid));
alter table quotes add column share_token uuid not null default gen_random_uuid();
create unique index on quotes(share_token);
-- Proposta pública: só quem tem o link (token) enxerga; expõe apenas título, empresa e valores.
create function get_proposal(t uuid) returns jsonb language sql stable security definer set search_path=public as
$$ select jsonb_build_object('title',p.title,'org',o.name,'total',q.total,'status',q.status,'data',q.data,'created_at',q.created_at)
   from quotes q join projects p on p.id=q.project_id join orgs o on o.id=q.org_id where q.share_token=t $$;
create function approve_proposal(t uuid, nome text) returns boolean language plpgsql security definer set search_path=public as $$
declare q quotes; begin
  select * into q from quotes where share_token=t and status='enviada'; if not found then return false; end if;
  update quotes set status='aprovada', data=data||jsonb_build_object('aprovado_por',nome,'aprovado_em',now()) where id=q.id;
  update projects set stage='aprovado' where id=q.project_id and stage in ('lead','visita','orcamento');
  insert into timeline_events(org_id,project_id,kind,title) values(q.org_id,q.project_id,'aprovacao','Proposta aprovada pelo cliente: '||nome);
  return true; end $$;
grant execute on function get_proposal(uuid), approve_proposal(uuid,text) to anon, authenticated;
create table measurements(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade, data jsonb not null default '{}', photos text[] default '{}',
  validated boolean default false, validated_by uuid, validated_at timestamptz, created_at timestamptz default now());
create unique index on measurements(project_id);
alter table measurements enable row level security;
create policy measurements_rw on measurements for all using (is_member(org_id)) with check (is_member(org_id));
create table contracts(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade, quote_id uuid references quotes, body text not null,
  status text default 'rascunho', share_token uuid not null default gen_random_uuid() unique, signed_by text, signed_at timestamptz, created_at timestamptz default now());
create table payments(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade, contract_id uuid references contracts on delete set null,
  descricao text, valor numeric, vencimento date, status text default 'pendente', pago_em timestamptz, created_at timestamptz default now());
create table purchase_orders(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade, item text, fornecedor text, qtd numeric, unidade text, custo numeric,
  prazo date, status text default 'a_comprar', recebido_em timestamptz, created_at timestamptz default now());
create table production_tasks(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade, etapa text, ordem int, status text default 'pendente', horas numeric default 0, updated_at timestamptz default now());
do $$ declare t text; begin foreach t in array array['contracts','payments','purchase_orders','production_tasks'] loop
  execute format('alter table %I enable row level security',t);
  execute format('create policy %I on %I for all using (is_member(org_id)) with check (is_member(org_id))',t||'_rw',t);
end loop; end $$;
create index on payments(project_id); create index on purchase_orders(project_id); create index on production_tasks(project_id);

create function get_contract(t uuid) returns jsonb language sql stable security definer set search_path=public as
$$ select jsonb_build_object('org',o.name,'title',p.title,'body',c.body,'status',c.status,'signed_by',c.signed_by,'signed_at',c.signed_at)
   from contracts c join projects p on p.id=c.project_id join orgs o on o.id=c.org_id where c.share_token=t $$;
create function sign_contract(t uuid, nome text) returns boolean language plpgsql security definer set search_path=public as $$
declare c contracts; begin
  select * into c from contracts where share_token=t and status='rascunho'; if not found then return false; end if;
  update contracts set status='assinado', signed_by=nome, signed_at=now() where id=c.id;
  insert into timeline_events(org_id,project_id,kind,title) values(c.org_id,c.project_id,'contrato','Contrato assinado pelo cliente: '||nome);
  return true; end $$;
grant execute on function get_contract(uuid), sign_contract(uuid,text) to anon, authenticated;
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
-- Projeto 3D salvo por projeto (um desenho por projeto).
create table designs(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade unique, data jsonb not null, updated_at timestamptz default now());
alter table designs enable row level security;
create policy designs_rw on designs for all using (is_member(org_id)) with check (is_member(org_id));

-- Permissões da API (sem isso: "permission denied for table ..."). O RLS continua isolando os dados por empresa.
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
