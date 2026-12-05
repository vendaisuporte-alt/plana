-- 0008_canais.sql: origem do cliente por canal + UTM + indicação
-- Só aditivo: não remove nem renomeia nada existente. Seguro para rodar mais de uma vez.
--
-- O campo do canal é contacts.source (já existe e já é usado pelo formulário
-- de novo projeto). As páginas da Gestão usavam `origem`/`note`, colunas que
-- nunca existiram no banco — por isso o cadastro de cliente falhava. O app
-- passa a usar `source`/`notes` (esta migration não precisa criar essas).
-- Novos campos: UTM do link que trouxe o cliente e quem o indicou.

alter table contacts add column if not exists utm_source text;
alter table contacts add column if not exists utm_medium text;
alter table contacts add column if not exists utm_campaign text;
alter table contacts add column if not exists indicado_por text;

-- Normalizar valores livres antigos de source para os rótulos canônicos
-- usados no app (ver CANAIS em src/lib/gestao.ts). O resto fica como está.
update contacts set source = 'Instagram' where source is not null and lower(btrim(source)) in ('instagram', 'insta', 'ig');
update contacts set source = 'TikTok' where source is not null and lower(btrim(source)) in ('tiktok', 'tik tok');
update contacts set source = 'Facebook' where source is not null and lower(btrim(source)) in ('facebook', 'face', 'fb');
update contacts set source = 'WhatsApp' where source is not null and lower(btrim(source)) in ('whatsapp', 'whats', 'zap');
update contacts set source = 'Indicação' where source is not null and lower(btrim(source)) in ('indicação', 'indicacao', 'indicado', 'indicada', 'boca a boca');
update contacts set source = 'Google' where source is not null and lower(btrim(source)) in ('google');
update contacts set source = 'Landing page' where source is not null and lower(btrim(source)) in ('landing page', 'landing', 'site');

create index if not exists contacts_org_source_idx on contacts(org_id, source);
