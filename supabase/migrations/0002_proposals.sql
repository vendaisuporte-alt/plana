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
