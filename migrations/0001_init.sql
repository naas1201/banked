-- Banked schema. One owner, four tables, portable SQLite.
create table if not exists runs (
  id text primary key not null,
  date text not null check (date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  minutes integer not null check (minutes between 1 and 1440),
  km real check (km is null or (km >= 0 and km <= 200)),
  place_id text not null default '',
  note text not null default '',
  deleted integer not null default 0 check (deleted in (0, 1)),
  created_at integer not null,
  updated_at integer not null
);
create index if not exists runs_date on runs (date);
create index if not exists runs_updated on runs (updated_at);

create table if not exists places (
  id text primary key not null,
  country text not null,
  city text not null,
  deleted integer not null default 0 check (deleted in (0, 1)),
  created_at integer not null,
  updated_at integer not null
);
create index if not exists places_updated on places (updated_at);

create table if not exists rain_checks (
  date text primary key not null check (date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  reason text not null default '',
  deleted integer not null default 0 check (deleted in (0, 1)),
  created_at integer not null,
  updated_at integer not null
);
create index if not exists rain_updated on rain_checks (updated_at);

create table if not exists settings (
  key text primary key not null,
  value text not null,
  updated_at integer not null
);
create index if not exists settings_updated on settings (updated_at);
