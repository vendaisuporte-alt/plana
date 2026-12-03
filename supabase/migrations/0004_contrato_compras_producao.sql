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
