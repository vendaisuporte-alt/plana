-- 0021_cortecloud.sql: ponte CorteCloud v1 — ID do material no catálogo da central
-- Só aditivo: adiciona uma coluna que não existia. Seguro para rodar mais de uma vez.
--
-- Por que existe: a importação JSON do CorteCloud exige material.id — o id
-- do material no catálogo da central onde o serviço será produzido. A Plana
-- não tinha esse dado. O usuário cadastra o ID uma vez por material (tela
-- Materiais, campo "ID no CorteCloud") e a exportação do projeto
-- (src/lib/cortecloud.ts) usa esse ID; peça cujo material está sem ID não
-- entra no arquivo — a prévia lista a pendência em vez de gerar um JSON
-- que a importação rejeitaria.
--
-- Texto livre de propósito: o formato do ID é da central (número ou código);
-- a exportação manda número quando o cadastro é só dígitos e texto nos
-- demais casos, exatamente como cadastrado.
--
-- Nota de numeração: 0020 é a migration de custos fixos + NF (PR #48,
-- ainda não mergeado) — esta é 0021 para não colidir.

alter table materials add column if not exists cortecloud_id text;

comment on column materials.cortecloud_id is
  'ID do material no catálogo da central do CorteCloud (ponte de exportação JSON v1). Preenchido pelo usuário a partir do catálogo da central que ele usa.';
