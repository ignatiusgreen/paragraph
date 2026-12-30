-- Finished projects: completed (archived) or cancelled (archived, stopped before it was done), and when.
alter table projects add column if not exists cancelled boolean not null default false;
alter table projects add column if not exists closed_at timestamptz;
