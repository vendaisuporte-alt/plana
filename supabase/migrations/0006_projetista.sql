-- Projeto 3D salvo por projeto (um desenho por projeto).
create table designs(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade unique, data jsonb not null, updated_at timestamptz default now());
alter table designs enable row level security;
create policy designs_rw on designs for all using (is_member(org_id)) with check (is_member(org_id));
