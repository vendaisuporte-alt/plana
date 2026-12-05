-- 0012_nf.sql: leitura de nota fiscal alimentando os materiais
-- Só aditivo e idempotente. NÃO aplicada no Supabase — deixar só o arquivo
-- no repo e aplicar no SQL Editor antes de usar a leitura de NF em produção.
--
-- Por que existe: a leitura de NF cria materiais automaticamente quando o
-- item não casa com nenhum cadastrado (regra do usuário: nunca travar a
-- importação por item desconhecido). Esses materiais precisam ficar
-- marcados para revisão posterior — é a coluna materials.origin.
-- Sem esta migration, a rota /api/nf/confirmar continua funcionando (tenta
-- gravar com origin e, se a coluna não existir, grava sem ela), mas os
-- materiais criados da NF não ficam marcados para revisão.

alter table materials add column if not exists origin text not null default 'manual'
  check (origin in ('manual', 'nf', 'importacao'));
comment on column materials.origin is
  'manual: cadastrado à mão; nf: criado automaticamente a partir de uma nota fiscal (revisar depois); importacao: criado pela importação de projeto.';
create index if not exists materials_org_origin_idx on materials(org_id, origin);
