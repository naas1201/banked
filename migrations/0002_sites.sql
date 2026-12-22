-- Jogging sites per city. Additive: existing runs keep site_id '' (city-level stamps).
create table if not exists sites (
  id text primary key not null,
  place_id text not null,
  name text not null,
  deleted integer not null default 0 check (deleted in (0, 1)),
  created_at integer not null,
  updated_at integer not null
);
create index if not exists sites_updated on sites (updated_at);
create index if not exists sites_place on sites (place_id);
alter table runs add column site_id text not null default '';
