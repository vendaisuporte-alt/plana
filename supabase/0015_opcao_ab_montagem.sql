-- 0015_opcao_ab_montagem.sql: opção A/B e variação com/sem montagem no
-- orçamento. Só aditivo e idempotente. NÃO aplicar no Supabase por aqui —
-- deixar só o arquivo no repo e aplicar no SQL Editor; o app funciona sem
-- ela e degrada com elegância.
--
-- O que a migration traz:
--  * orgs.desconto_sem_montagem: desconto % da venda sem montagem
--    (padrão 20, como o Nexo Express). Sem a coluna, o código usa 20.
--  * choose_proposal_option(t, opcao, com_montagem, nome): registra a
--    escolha do cliente na proposta pública. SECURITY DEFINER porque a
--    página pública é anônima e não pode atualizar quotes direto (RLS).
--    Valida o token e o status 'enviada', lê o preço da variante
--    escolhida em quotes.data.opcoes (ou o total atual quando a proposta
--    não tem opções), grava data.escolha, atualiza o total da proposta e
--    o valor do projeto para o preço escolhido, avança o projeto para
--    Aprovado e registra o evento na linha do tempo.
-- Sem a migration, a página pública cai para o aceite antigo
-- (approve_proposal, Opção A com montagem) e avisa que a escolha não foi
-- registrada — a proposta continua funcionando.

alter table public.orgs add column if not exists desconto_sem_montagem numeric default 20;

create or replace function public.choose_proposal_option(t uuid, opcao text, com_montagem boolean, nome text) returns boolean
language plpgsql security definer set search_path = public as $$
declare q quotes; preco numeric; nome_opcao text;
begin
  select * into q from quotes where share_token = t and status = 'enviada';
  if not found then return false; end if;
  if opcao not in ('A', 'B') then return false; end if;
  -- Preço da variante escolhida, gravado na proposta na hora de gerar.
  -- Sem opções (proposta antiga), a única variante é o total atual.
  select (o ->> 'nome'), case when com_montagem then (o ->> 'precoComMontagem')::numeric else (o ->> 'precoSemMontagem')::numeric end
    into nome_opcao, preco
    from jsonb_array_elements(coalesce(q.data -> 'opcoes', '[]'::jsonb)) o
   where o ->> 'id' = opcao;
  if preco is null then preco := q.total; nome_opcao := 'Opção A'; end if;
  update quotes set status = 'aprovada', total = preco,
    data = data || jsonb_build_object(
      'escolha', jsonb_build_object('opcao', opcao, 'comMontagem', com_montagem, 'por', nome, 'em', now()),
      'aprovado_por', nome, 'aprovado_em', now())
  where id = q.id;
  update projects set stage = 'aprovado', value = preco
   where id = q.project_id and stage in ('lead', 'visita', 'orcamento');
  insert into timeline_events(org_id, project_id, kind, title)
  values(q.org_id, q.project_id, 'aprovacao',
    'Proposta aprovada pelo cliente: ' || nome || ' (' || coalesce(nome_opcao, 'Opção ' || opcao) || ' · ' || case when com_montagem then 'com montagem' else 'sem montagem' end || ')');
  return true;
end $$;

grant execute on function public.choose_proposal_option(uuid, text, boolean, text) to anon, authenticated;
