-- Personal projects: no client and no job number.
alter table projects add column if not exists personal boolean not null default false;
