-- 0018_cronograma_no_aceite.sql: o cronograma de pagamentos passa a
-- nascer NO ACEITE da proposta, não num clique manual depois.
-- Só aditivo e idempotente. NÃO aplicar no Supabase por aqui — deixar
-- só o arquivo no repo e aplicar no SQL Editor; o app funciona sem
-- ela e degrada com elegância (ver abaixo).
--
-- O que a migration traz:
--  * gerar_cronograma_aceite(org, projeto, total): insere as 5 linhas
--    do cronograma — entrada de 50% vencendo no dia do aceite e saldo
--    em 4 parcelas MENSAIS, no mesmo dia do mês — SOMENTE quando o
--    projeto ainda não tem nenhuma linha em payments. Nunca
--    sobrescreve nem regenera um cronograma existente (a decisão de
--    regenerar/substituir continua para depois).
--  * approve_proposal e choose_proposal_option passam a chamar essa
--    função no aceite. choose já atualizava projects.value com o preço
--    escolhido; approve passa a atualizar também (antes só mudava a
--    etapa — o valor ficava o da geração da proposta, que é o mesmo
--    número, mas o aceite é a fonte certa).
--
-- Regras (as mesmas de src/lib/cronograma.ts, espelhadas aqui):
--  - vencimento da entrada: data LOCAL do aceite, America/Sao_Paulo
--    ((now() at time zone 'America/Sao_Paulo')::date) — nunca UTC.
--    O bug da Parcela 1/4 em 05/01 num lugar e 06/01 no outro vinha
--    da geração em JS somando 30/60/90/120 dias com toISOString()
--    (UTC): 06/12 + 30 dias = 05/01, e depois das 21h locais o UTC já
--    era o dia seguinte (06/01). Parcela mensal é no mesmo dia do mês.
--  - valores: cada linha arredondada para 2 casas ANTES de somar e a
--    ÚLTIMA parcela absorve os centavos, para entrada + parcelas
--    somarem EXATAMENTE o total aceito (mesma regra do PR #41).
--  - forma padrão das linhas: 'Pix' (a mesma do botão manual).
--
-- Sem a migration aplicada, o aceite continua funcionando como antes
-- e o cronograma é gerado na primeira abertura da aba Contrato do
-- projeto (com o mesmo guarda: só quando ainda não existe) ou pelo
-- botão manual "Gerar cronograma de pagamentos" — nada trava.

create or replace function public.gerar_cronograma_aceite(p_org uuid, p_projeto uuid, p_total numeric)
returns void language plpgsql security definer set search_path = public as $$
declare
  base date := (now() at time zone 'America/Sao_Paulo')::date;
  entrada numeric := round(p_total / 2, 2);
  base_parc numeric := round(p_total / 8, 2);
  ultima numeric := round(p_total - entrada - base_parc * 3, 2);
begin
  if p_total is null or p_total <= 0 then return; end if;
  -- Só gera quando ainda não há cronograma: nunca sobrescreve.
  if exists (select 1 from payments where project_id = p_projeto) then return; end if;
  insert into payments (org_id, project_id, descricao, valor, vencimento, forma) values
    (p_org, p_projeto, 'Entrada (50%)', entrada, base, 'Pix'),
    (p_org, p_projeto, 'Parcela 1/4', base_parc, (base + interval '1 month')::date, 'Pix'),
    (p_org, p_projeto, 'Parcela 2/4', base_parc, (base + interval '2 months')::date, 'Pix'),
    (p_org, p_projeto, 'Parcela 3/4', base_parc, (base + interval '3 months')::date, 'Pix'),
    (p_org, p_projeto, 'Parcela 4/4', ultima, (base + interval '4 months')::date, 'Pix');
end $$;

-- Aceite simples (Opção A, com montagem): igual ao da migration 0002,
-- mais a atualização do valor do projeto e a geração do cronograma.
create or replace function public.approve_proposal(t uuid, nome text) returns boolean language plpgsql security definer set search_path=public as $$
declare q quotes; begin
  select * into q from quotes where share_token=t and status='enviada'; if not found then return false; end if;
  update quotes set status='aprovada', data=data||jsonb_build_object('aprovado_por',nome,'aprovado_em',now()) where id=q.id;
  update projects set stage='aprovado', value=q.total where id=q.project_id and stage in ('lead','visita','orcamento');
  perform public.gerar_cronograma_aceite(q.org_id, q.project_id, q.total);
  insert into timeline_events(org_id,project_id,kind,title) values(q.org_id,q.project_id,'aprovacao','Proposta aprovada pelo cliente: '||nome);
  return true; end $$;

-- Aceite com escolha de opção (A/B, com/sem montagem): igual ao da
-- migration 0015, mais a geração do cronograma com o preço escolhido.
create or replace function public.choose_proposal_option(t uuid, opcao text, com_montagem boolean, nome text) returns boolean
language plpgsql security definer set search_path = public as $$
declare q quotes; preco numeric; nome_opcao text;
begin
  select * into q from quotes where share_token = t and status = 'enviada';
  if not found then return false; end if;
  if opcao not in ('A', 'B') then return false; end if;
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
  perform public.gerar_cronograma_aceite(q.org_id, q.project_id, preco);
  insert into timeline_events(org_id, project_id, kind, title)
  values(q.org_id, q.project_id, 'aprovacao',
    'Proposta aprovada pelo cliente: ' || nome || ' (' || coalesce(nome_opcao, 'Opção ' || opcao) || ' · ' || case when com_montagem then 'com montagem' else 'sem montagem' end || ')');
  return true;
end $$;

grant execute on function public.approve_proposal(uuid, text) to anon, authenticated;
grant execute on function public.choose_proposal_option(uuid, text, boolean, text) to anon, authenticated;
