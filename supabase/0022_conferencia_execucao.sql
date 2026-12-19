-- 0022 — conferência de execução: pendências de obra + checklist de
-- montagem por ambiente (aba Produção do projeto).
--
-- Só aditivo: duas tabelas novas, nenhuma coluna alterada. Seguro para
-- rodar mais de uma vez (if not exists / drop policy if exists).
-- O código funciona SEM esta migration: a conferência mostra um aviso
-- e o resto da aba Produção continua igual; com ela, recebimento com
-- divergência, pendências e checklist passam a valer.
--
-- Por que tabelas novas: production_tasks só tem etapa/ordem/status/
-- horas (sem ambiente, responsável, prazo, custo ou foto) e
-- timeline_events é registro append-only, não estado marcável.
-- Recebimento completo NÃO grava aqui — é só um evento na linha do
-- tempo (entrega normal sem burocracia); só a divergência vira linha
-- em pendencias_obra (origem 'fornecedor').
--
-- pendencias_obra.origem diferencia interna / fornecedor / adicional
-- do cliente ('cliente'). Adicional do cliente com custo_adicional
-- gera um change_orders pendente de aprovação (change_order_id liga os
-- dois) — o mesmo fluxo dos Aditivos da Visão geral.
-- foto_path é o caminho no bucket project-files
-- ({org_id}/{project_id}/execucao/...), como as fotos da visita.
--
-- checklist_montagem: uma linha por ambiente × item (peças/etiquetas,
-- ferragens/puxadores, pontos elétricos/hidráulicos, medidas, fotos
-- antes, conclusão — src/lib/execucao.ts). Gerado dos ambientes das
-- peças importadas (parts.module) ou do orçamento; o unique impede
-- duplicar ao gerar de novo. Concluir com pendências abertas é
-- permitido — a pendência continua registrada e visível.

create table if not exists pendencias_obra(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade,
  ambiente text,
  descricao text not null,
  origem text not null default 'interna' check (origem in ('interna','fornecedor','cliente')),
  responsavel text,
  prazo date,
  status text not null default 'aberta' check (status in ('aberta','em_andamento','resolvida','cancelada')),
  custo_adicional numeric check (custo_adicional is null or custo_adicional >= 0),
  foto_path text,
  change_order_id uuid references change_orders on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  resolvida_em timestamptz);
create index if not exists pendencias_obra_project_idx on pendencias_obra(project_id, status, prazo);
alter table pendencias_obra enable row level security;
drop policy if exists pendencias_obra_rw on pendencias_obra;
create policy pendencias_obra_rw on pendencias_obra for all using (is_member(org_id)) with check (is_member(org_id));

create table if not exists checklist_montagem(
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references orgs on delete cascade,
  project_id uuid not null references projects on delete cascade,
  ambiente text not null,
  item text not null,
  feito boolean not null default false,
  ordem int not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (project_id, ambiente, item));
create index if not exists checklist_montagem_project_idx on checklist_montagem(project_id, ambiente, ordem);
alter table checklist_montagem enable row level security;
drop policy if exists checklist_montagem_rw on checklist_montagem;
create policy checklist_montagem_rw on checklist_montagem for all using (is_member(org_id)) with check (is_member(org_id));
