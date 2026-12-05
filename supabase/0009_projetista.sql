-- 0009_projetista.sql: custos e acabamentos do Projetista por empresa
-- Só aditivo: cria uma tabela nova, não altera nada existente.
-- Seguro para rodar mais de uma vez.
--
-- Até aqui os valores do Projetista 3D (preço do m² dos acabamentos,
-- fita de borda, mão de obra, margem, RT, impostos, vendedor) viviam
-- fixos dentro de public/projetista.html, iguais para todas as empresas.
-- Esta tabela guarda o padrão da empresa, editável na tela do Projetista.
-- O app funciona sem ela (usa os padrões embutidos) até a migration ser
-- aplicada; depois de aplicada, a tela passa a ler e salvar aqui.
--
-- Formato de data (jsonb), com os mesmos padrões do projetista.html:
-- {
--   "acab": [{"nome": "Branco TX", "m2": 52, "tipo": "mel"},
--            {"nome": "Amadeirado", "m2": 78, "tipo": "wood"},
--            {"nome": "Laca ou PU", "m2": 210, "tipo": "laca"}],
--   "t": 15, "fita": 3, "mo": 12, "mod": 90,
--   "mg": 28, "rt": 8, "im": 6, "vd": 3
-- }
-- tipo: "mel" (melamina), "wood" (amadeirado) ou "laca" (laca/PU).

create table if not exists projetista_settings(
  org_id uuid primary key references orgs on delete cascade,
  data jsonb not null default '{}',
  updated_at timestamptz default now()
);

alter table projetista_settings enable row level security;

drop policy if exists projetista_settings_rw on projetista_settings;
create policy projetista_settings_rw on projetista_settings for all
  using (is_member(org_id)) with check (is_member(org_id));

grant select, insert, update, delete on projetista_settings to authenticated;
