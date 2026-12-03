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
