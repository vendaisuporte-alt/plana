create table measurements(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade, data jsonb not null default '{}', photos text[] default '{}',
  validated boolean default false, validated_by uuid, validated_at timestamptz, created_at timestamptz default now());
create unique index on measurements(project_id);
alter table measurements enable row level security;
create policy measurements_rw on measurements for all using (is_member(org_id)) with check (is_member(org_id));
