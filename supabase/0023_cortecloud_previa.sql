-- Confirmação da prévia CorteCloud persistida por peça: lados de fita e
-- veio escolhidos pelo usuário sobrevivem a fechar/reabrir a prévia
-- (achado do teste de 19/12/2026). Sem dado novo obrigatório: peças
-- antigas ficam null e a prévia infere do arquivo original como antes.
alter table public.parts add column if not exists cortecloud_fitas jsonb;
alter table public.parts add column if not exists cortecloud_veio text;
